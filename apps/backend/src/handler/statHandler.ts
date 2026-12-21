import { log } from "@acdh-oeaw/lib";
import { Hono } from "hono";

import {
	getAgeBuckets,
	getAllStatData,
	getProjectById,
	getProjectTranscriptInstanceIds,
} from "@/db/statRepository.ts";
import type { AppEnv } from "@/lib/context.ts";
import { type CorpusTokenCountResult, requestCorpusTokenCount } from "@/search/corpusInfo.ts";
import { getTotalAudioDuration } from "@/service/audioService.ts";
import {
	getSpeakerSpeakingDurations,
	type SpeakerSpeakingDurationEntry,
} from "@/service/transcriptService.ts";

const DEFAULT_PROJECT_ID = 1;
const DIOE_PROJECT_ID = 2;
const DEFAULT_AGE_BUCKETS = [30, 50, 100] as const;
const MAX_AGE_BUCKETS = 50;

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
		const project = await getProjectById(projectIdParsed);
		if (!project) {
			return c.json({ error: "Project not found" }, 404);
		}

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
				? getProjectTranscriptInstanceIds(projectIdParsed).then((instanceIds) =>
						getSpeakerSpeakingDurations(instanceIds),
					)
				: Promise.resolve(null);

		const [data, ageResult, tokenResult, audioDuration, speakerSpeakingDurations] =
			await Promise.all([
				getAllStatData(projectIdParsed),
				getAgeBuckets(projectIdParsed, parsedBuckets),
				tokenCountPromise,
				audioDurationPromise,
				speakerSpeakingDurationsPromise,
			]);

		if (tokenResult.error) {
			log.warn(
				`Failed to fetch NoSketch token count for project ${String(projectIdParsed)}: ${tokenResult.error.message}`,
			);
		}

		return c.json(
			{
				age: ageResult.buckets,
				age_unknown: ageResult.unknown,
				tokens: tokenResult.data,
				audio_duration: audioDuration,
				speaker_speaking_durations: speakerSpeakingDurations,
				...data,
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
