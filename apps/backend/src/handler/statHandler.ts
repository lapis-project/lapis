import { log } from "@acdh-oeaw/lib";
import { Hono } from "hono";

import {
	type AgeBucketResult,
	getAgeBuckets,
	getAllStatData,
	getProjectById,
	getProjectTranscriptInstanceIds,
	type StatData,
	type StatProjectInfo,
} from "@/db/statRepository.ts";
import type { AppEnv } from "@/lib/context.ts";
import { type CorpusTokenCountResult, requestCorpusTokenCount } from "@/search/corpusInfo.ts";
import { getTotalAudioDuration } from "@/service/audioService.ts";
import {
	getSpeakerSpeakingDurations,
	getTranscriptDurationSummaryVersion,
	type SpeakerSpeakingDurationEntry,
} from "@/service/transcriptService.ts";

const DEFAULT_PROJECT_ID = 1;
const DIOE_PROJECT_ID = 2;
const DEFAULT_AGE_BUCKETS = [30, 50, 100] as const;
const MAX_AGE_BUCKETS = 50;

const PROJECT_STAT_CACHE_TTL_MS = 10 * 60 * 1000;
const DEGRADED_STAT_CACHE_TTL_MS = 60 * 1000;
const MAX_PROJECT_CACHE_ENTRIES = 50;
const MAX_AGE_BUCKET_CACHE_ENTRIES = 50;
const STAT_CACHE_CONTROL_HEADER = "public, max-age=300";

interface ProjectStatsPayload {
	data: StatData;
	tokens: number | null;
	audioDuration: number | null;
	speakerSpeakingDurations: Array<SpeakerSpeakingDurationEntry> | null;
	degraded: boolean;
}

interface CachedProjectStats extends ProjectStatsPayload {
	expiresAt: number;
	summaryVersion: number;
}

interface CachedAgeBucketResult {
	value: AgeBucketResult;
	expiresAt: number;
}

const projectStatCache = new Map<number, CachedProjectStats>();
const inFlightProjectStats = new Map<number, Promise<ProjectStatsPayload>>();
const ageBucketCache = new Map<string, CachedAgeBucketResult>();
const inFlightAgeBuckets = new Map<string, Promise<AgeBucketResult>>();

/** Clears all cached project statistics and age buckets (mainly for tests). */
export function clearStatCache(): void {
	projectStatCache.clear();
	inFlightProjectStats.clear();
	ageBucketCache.clear();
	inFlightAgeBuckets.clear();
}

function setBoundedLruEntry<K, V>(map: Map<K, V>, key: K, value: V, maxSize: number): void {
	if (map.has(key)) {
		map.delete(key);
	} else if (map.size >= maxSize) {
		const oldestKey = map.keys().next().value;
		if (oldestKey !== undefined) {
			map.delete(oldestKey);
		}
	}
	map.set(key, value);
}

function getFreshProjectStatsFromCache(projectId: number): ProjectStatsPayload | null {
	const cached = projectStatCache.get(projectId);
	if (!cached) {
		return null;
	}
	if (
		cached.expiresAt <= Date.now() ||
		cached.summaryVersion !== getTranscriptDurationSummaryVersion()
	) {
		projectStatCache.delete(projectId);
		return null;
	}
	// Refresh LRU position on hit.
	projectStatCache.delete(projectId);
	projectStatCache.set(projectId, cached);
	return cached;
}

async function computeProjectStats(project: StatProjectInfo): Promise<ProjectStatsPayload> {
	const summaryVersionAtStart = getTranscriptDurationSummaryVersion();
	const isDioeProject =
		project.id === DIOE_PROJECT_ID || project.main_project_id === DIOE_PROJECT_ID;

	const tokenCountPromise: Promise<CorpusTokenCountResult> =
		project.id === DIOE_PROJECT_ID
			? requestCorpusTokenCount()
			: project.main_project_id === DIOE_PROJECT_ID && project.project_name
				? requestCorpusTokenCount({ subcorpus: project.project_name })
				: Promise.resolve({ data: null, error: null });

	const audioDurationPromise: Promise<number | null> =
		project.id === DIOE_PROJECT_ID ? getTotalAudioDuration() : Promise.resolve(null);

	const speakerSpeakingDurationsPromise: Promise<Array<SpeakerSpeakingDurationEntry> | null> =
		isDioeProject
			? getProjectTranscriptInstanceIds(project.id).then((instanceIds) =>
					getSpeakerSpeakingDurations(instanceIds),
				)
			: Promise.resolve(null);

	const [data, tokenResult, audioDuration, speakerSpeakingDurations] = await Promise.all([
		getAllStatData(project.id),
		tokenCountPromise,
		audioDurationPromise,
		speakerSpeakingDurationsPromise,
	]);

	if (tokenResult.error) {
		log.warn(
			`Failed to fetch NoSketch token count for project ${String(project.id)}: ${tokenResult.error.message}`,
		);
	}

	const degraded =
		Boolean(tokenResult.error) ||
		(project.id === DIOE_PROJECT_ID && audioDuration === null) ||
		(isDioeProject && speakerSpeakingDurations === null);

	const payload: ProjectStatsPayload = {
		data,
		tokens: tokenResult.data,
		audioDuration,
		speakerSpeakingDurations,
		degraded,
	};

	const summaryVersionAfter = getTranscriptDurationSummaryVersion();
	if (summaryVersionAfter === summaryVersionAtStart || !isDioeProject) {
		const ttlMs = degraded ? DEGRADED_STAT_CACHE_TTL_MS : PROJECT_STAT_CACHE_TTL_MS;
		setBoundedLruEntry(
			projectStatCache,
			project.id,
			{
				...payload,
				expiresAt: Date.now() + ttlMs,
				summaryVersion: summaryVersionAfter,
			},
			MAX_PROJECT_CACHE_ENTRIES,
		);
	}

	return payload;
}

async function getCachedProjectStats(project: StatProjectInfo): Promise<ProjectStatsPayload> {
	const cached = getFreshProjectStatsFromCache(project.id);
	if (cached) {
		return cached;
	}

	const existing = inFlightProjectStats.get(project.id);
	if (existing) {
		return await existing;
	}

	const promise = computeProjectStats(project).finally(() => {
		if (inFlightProjectStats.get(project.id) === promise) {
			inFlightProjectStats.delete(project.id);
		}
	});
	inFlightProjectStats.set(project.id, promise);
	return await promise;
}

async function getCachedAgeBuckets(
	projectId: number,
	parsedBuckets: ReadonlyArray<number>,
): Promise<AgeBucketResult> {
	const cacheKey = `${String(projectId)}:${parsedBuckets.join(",")}`;
	const cached = ageBucketCache.get(cacheKey);
	if (cached) {
		if (cached.expiresAt > Date.now()) {
			ageBucketCache.delete(cacheKey);
			ageBucketCache.set(cacheKey, cached);
			return cached.value;
		}
		ageBucketCache.delete(cacheKey);
	}

	const existing = inFlightAgeBuckets.get(cacheKey);
	if (existing) {
		return await existing;
	}

	const promise = getAgeBuckets(projectId, parsedBuckets)
		.then((value) => {
			setBoundedLruEntry(
				ageBucketCache,
				cacheKey,
				{
					value,
					expiresAt: Date.now() + PROJECT_STAT_CACHE_TTL_MS,
				},
				MAX_AGE_BUCKET_CACHE_ENTRIES,
			);
			return value;
		})
		.finally(() => {
			if (inFlightAgeBuckets.get(cacheKey) === promise) {
				inFlightAgeBuckets.delete(cacheKey);
			}
		});

	inFlightAgeBuckets.set(cacheKey, promise);
	return await promise;
}

function parseProjectId(rawProjectId: string | undefined): number | null {
	if (rawProjectId === undefined || rawProjectId.trim() === "") {
		return DEFAULT_PROJECT_ID;
	}
	const trimmed = rawProjectId.trim();
	if (!/^\d+$/.test(trimmed)) {
		return null;
	}
	const parsed = Number(trimmed);
	if (!Number.isSafeInteger(parsed) || parsed <= 0) {
		return null;
	}
	return parsed;
}

function parseBuckets(rawBuckets: string | undefined): Array<number> | null {
	if (rawBuckets === undefined || rawBuckets.trim() === "") {
		return [...DEFAULT_AGE_BUCKETS];
	}

	let parsed: unknown;
	try {
		parsed = JSON.parse(rawBuckets);
	} catch {
		return null;
	}

	if (!Array.isArray(parsed)) {
		return null;
	}
	if (parsed.length === 0) {
		return [...DEFAULT_AGE_BUCKETS];
	}
	if (parsed.length > MAX_AGE_BUCKETS) {
		return null;
	}

	const result: Array<number> = [];
	let previous = 0;
	for (const value of parsed) {
		if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= previous) {
			return null;
		}
		result.push(value);
		previous = value;
	}

	return result;
}

const statistics = new Hono<AppEnv>().get("/", async (c) => {
	const { projectId, buckets } = c.req.query();

	const projectIdParsed = parseProjectId(projectId);
	if (projectIdParsed === null) {
		return c.json({ error: "Invalid projectId parameter" }, 400);
	}

	const parsedBuckets = parseBuckets(buckets);
	if (parsedBuckets === null) {
		return c.json({ error: "Invalid buckets parameter" }, 400);
	}

	try {
		let projectStats = getFreshProjectStatsFromCache(projectIdParsed);
		let ageResult: AgeBucketResult;

		if (projectStats) {
			ageResult = await getCachedAgeBuckets(projectIdParsed, parsedBuckets);
		} else {
			const project = await getProjectById(projectIdParsed);
			if (!project) {
				return c.json({ error: "Project not found" }, 404);
			}

			[projectStats, ageResult] = await Promise.all([
				getCachedProjectStats(project),
				getCachedAgeBuckets(projectIdParsed, parsedBuckets),
			]);
		}

		c.header("Cache-Control", projectStats.degraded ? "no-store" : STAT_CACHE_CONTROL_HEADER);

		return c.json(
			{
				age: ageResult.buckets,
				age_unknown: ageResult.unknown,
				tokens: projectStats.tokens,
				audio_duration: projectStats.audioDuration,
				speaker_speaking_durations: projectStats.speakerSpeakingDurations,
				...projectStats.data,
			},
			200,
		);
	} catch (error) {
		log.error(`Failed to fetch statistics for project ${String(projectIdParsed)}:`, error);
		return c.json({ error: "Failed to fetch statistics" }, 500);
	}
});

export default statistics;

export type StatisticsType = typeof statistics;
