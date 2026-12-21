import { randomUUID } from "node:crypto";
import type { Dirent } from "node:fs";
import * as fs from "node:fs/promises";
import * as path from "node:path";

import { log } from "@acdh-oeaw/lib";

import { DATA_DIR } from "@/config/config.ts";

export const SPEAKER_DURATIONS_FILENAME = "speaker-durations.json";
export const SPEAKER_DURATIONS_VERSION = 1 as const;

const TRANSCRIPT_DIRECTORY = path.resolve(DATA_DIR);
const TRANSCRIPT_READ_BATCH_SIZE = 4;
const NEGATIVE_CACHE_TTL_MS = 60_000;
const INTEGER_PART_PATTERN = /^\d+$/;
const SECONDS_PART_PATTERN = /^\d+(?:\.\d+)?$/;
const NUMERIC_TRANSCRIPT_FILENAME_PATTERN = /^\d+\.json$/;
const NON_SPEECH_ANNOTATION_PATTERN = /^\(\(.*\)\)$/;

/** Speaking time summary for a single speaker in transcript JSON files. */
export interface SpeakerSpeakingDurationEntry {
	/**
	 * Transcript JSON `ID_Inf_id` (upstream DiÖ speaker ID, including interviewers), not
	 * `lapis_dev.informant.id`.
	 */
	speaker_id: number;
	/** Total speaking duration in seconds, rounded to 3 decimal places. */
	seconds: number;
}

/** Precomputed per-transcript speaking seconds written by `generateTranscriptSpeakerDurations`. */
export interface TranscriptSpeakerDurationsData {
	version: typeof SPEAKER_DURATIONS_VERSION;
	transcripts: Record<string, Record<string, number>>;
}

export interface GenerateTranscriptDurationsResult {
	outputPath: string;
	transcriptCount: number;
	skippedCount: number;
}

type ParsedDurationSummary = ReadonlyMap<number, ReadonlyMap<number, number>>;

interface CachedDurationSummary {
	data: ParsedDurationSummary | null;
	expiresAt: number;
}

const summaryCache = new Map<string, CachedDurationSummary>();
const inFlightLoads = new Map<string, Promise<ParsedDurationSummary | null>>();
const inFlightGenerations = new Map<string, Promise<void>>();
let summaryVersion = 0;

/** Monotonic version bumped whenever the cached transcript duration summary changes. */
export function getTranscriptDurationSummaryVersion(): number {
	return summaryVersion;
}

/** Returns the path to the precomputed speaker-durations summary file for a transcript directory. */
export function getSpeakerDurationsPath(transcriptDirectory = TRANSCRIPT_DIRECTORY): string {
	return path.join(path.resolve(transcriptDirectory), SPEAKER_DURATIONS_FILENAME);
}

/** Clears the cached speaker-durations summary (mainly for tests). */
export function clearTranscriptDurationCache(): void {
	summaryCache.clear();
	inFlightLoads.clear();
	inFlightGenerations.clear();
	summaryVersion += 1;
}

function parseNonNegativeSafeIntegerKey(value: string): number | null {
	if (!INTEGER_PART_PATTERN.test(value)) {
		return null;
	}
	const parsed = Number(value);
	return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function parseTranscriptTimeToSeconds(value: string): number {
	const parts = value.split(":");
	if (parts.length !== 3) {
		return Number.NaN;
	}

	const [hoursPart, minutesPart, secondsPart] = parts;
	if (
		!hoursPart ||
		!minutesPart ||
		!secondsPart ||
		!INTEGER_PART_PATTERN.test(hoursPart) ||
		!INTEGER_PART_PATTERN.test(minutesPart) ||
		!SECONDS_PART_PATTERN.test(secondsPart)
	) {
		return Number.NaN;
	}

	const hours = Number(hoursPart);
	const minutes = Number(minutesPart);
	const seconds = Number(secondsPart);
	if (minutes >= 60 || seconds >= 60) {
		return Number.NaN;
	}

	const totalSeconds = hours * 3600 + minutes * 60 + seconds;
	return Number.isFinite(totalSeconds) ? totalSeconds : Number.NaN;
}

function isNonSpeechToken(token: { ortho?: unknown; text_in_ortho?: unknown }): boolean {
	const text =
		typeof token.ortho === "string" && token.ortho.trim() !== ""
			? token.ortho.trim()
			: typeof token.text_in_ortho === "string"
				? token.text_in_ortho.trim()
				: "";
	return NON_SPEECH_ANNOTATION_PATTERN.test(text);
}

function mergeIntervalDurationsSeconds(intervals: Array<[number, number]>): number {
	if (intervals.length === 0) {
		return 0;
	}

	intervals.sort((left, right) => left[0] - right[0] || left[1] - right[1]);

	let totalSeconds = 0;
	let currentStart = intervals[0]![0];
	let currentEnd = intervals[0]![1];

	for (let index = 1; index < intervals.length; index++) {
		const [start, end] = intervals[index]!;
		if (start <= currentEnd) {
			if (end > currentEnd) {
				currentEnd = end;
			}
		} else {
			totalSeconds += currentEnd - currentStart;
			currentStart = start;
			currentEnd = end;
		}
	}

	totalSeconds += currentEnd - currentStart;
	return Math.round(totalSeconds * 1_000_000) / 1_000_000;
}

/**
 * Computes speaking durations (in seconds) per speaker (`ID_Inf_id`) for a single transcript's
 * token list, excluding `((...))` non-speech annotations and merging overlapping intervals.
 */
export function computeTranscriptDurationsSeconds(
	tokens: ReadonlyArray<unknown>,
): Map<number, number> {
	const intervalsBySpeaker = new Map<number, Array<[number, number]>>();
	const seenIntervalsBySpeaker = new Map<number, Set<string>>();

	for (const rawToken of tokens) {
		if (!rawToken || typeof rawToken !== "object") {
			continue;
		}

		const token = rawToken as {
			ID_Inf_id?: unknown;
			start_time?: unknown;
			end_time?: unknown;
			ortho?: unknown;
			text_in_ortho?: unknown;
		};

		if (
			typeof token.ID_Inf_id !== "number" ||
			!Number.isSafeInteger(token.ID_Inf_id) ||
			token.ID_Inf_id < 0 ||
			typeof token.start_time !== "string" ||
			typeof token.end_time !== "string"
		) {
			continue;
		}

		if (isNonSpeechToken(token)) {
			continue;
		}

		let seenIntervals = seenIntervalsBySpeaker.get(token.ID_Inf_id);
		if (!seenIntervals) {
			seenIntervals = new Set<string>();
			seenIntervalsBySpeaker.set(token.ID_Inf_id, seenIntervals);
		}

		const intervalKey = `${token.start_time}|${token.end_time}`;
		if (seenIntervals.has(intervalKey)) {
			continue;
		}
		seenIntervals.add(intervalKey);

		const startSeconds = parseTranscriptTimeToSeconds(token.start_time);
		const endSeconds = parseTranscriptTimeToSeconds(token.end_time);
		if (
			!Number.isFinite(startSeconds) ||
			!Number.isFinite(endSeconds) ||
			endSeconds <= startSeconds
		) {
			continue;
		}

		let intervals = intervalsBySpeaker.get(token.ID_Inf_id);
		if (!intervals) {
			intervals = [];
			intervalsBySpeaker.set(token.ID_Inf_id, intervals);
		}
		intervals.push([startSeconds, endSeconds]);
	}

	const durationsSecondsBySpeaker = new Map<number, number>();
	for (const [speakerId, intervals] of intervalsBySpeaker) {
		durationsSecondsBySpeaker.set(speakerId, mergeIntervalDurationsSeconds(intervals));
	}
	return durationsSecondsBySpeaker;
}

function isEnoentError(error: unknown): boolean {
	return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseTranscriptDurationSummary(raw: unknown): ParsedDurationSummary | null {
	if (!isPlainRecord(raw) || raw.version !== SPEAKER_DURATIONS_VERSION) {
		return null;
	}
	if (!isPlainRecord(raw.transcripts)) {
		return null;
	}

	const summary = new Map<number, ReadonlyMap<number, number>>();
	for (const [rawInstanceId, rawSpeakers] of Object.entries(raw.transcripts)) {
		const instanceId = parseNonNegativeSafeIntegerKey(rawInstanceId);
		if (instanceId === null || !isPlainRecord(rawSpeakers)) {
			return null;
		}

		const speakers = new Map<number, number>();
		for (const [rawSpeakerId, rawSeconds] of Object.entries(rawSpeakers)) {
			const speakerId = parseNonNegativeSafeIntegerKey(rawSpeakerId);
			if (
				speakerId === null ||
				typeof rawSeconds !== "number" ||
				!Number.isFinite(rawSeconds) ||
				rawSeconds < 0
			) {
				return null;
			}
			speakers.set(speakerId, rawSeconds);
		}
		summary.set(instanceId, speakers);
	}

	return summary;
}

async function writeAtomically(filePath: string, contents: string): Promise<void> {
	const temporaryPath = path.join(
		path.dirname(filePath),
		`.${path.basename(filePath)}.${String(process.pid)}.${randomUUID()}.tmp`,
	);
	try {
		await fs.writeFile(temporaryPath, contents, { encoding: "utf8", flag: "wx" });
		await fs.rename(temporaryPath, filePath);
	} catch (error) {
		await fs.rm(temporaryPath, { force: true });
		throw error;
	}
}

async function readSingleTranscriptDurations(
	filePath: string,
): Promise<Map<number, number> | null> {
	try {
		const fileStat = await fs.lstat(filePath);
		if (!fileStat.isFile()) {
			log.warn(`Skipping non-regular transcript file ${filePath}`);
			return null;
		}

		const content = await fs.readFile(filePath, "utf8");
		const parsed = JSON.parse(content) as { transcript_data?: unknown } | null;
		if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.transcript_data)) {
			log.warn(`Invalid transcript data in file ${filePath}`);
			return null;
		}
		return computeTranscriptDurationsSeconds(parsed.transcript_data);
	} catch (error) {
		log.warn(`Failed to read or parse transcript file ${filePath}:`, error);
		return null;
	}
}

/**
 * Scans `<transcriptDirectory>/json` for numeric `<id>.json` files, computes speaking seconds per
 * speaker (excluding `((...))` non-speech events), and atomically writes
 * `<transcriptDirectory>/speaker-durations.json`.
 */
export async function generateTranscriptSpeakerDurations(
	transcriptDirectory = TRANSCRIPT_DIRECTORY,
): Promise<GenerateTranscriptDurationsResult> {
	const resolvedDirectory = path.resolve(transcriptDirectory);
	const jsonDirectory = path.join(resolvedDirectory, "json");
	const dirStat = await fs.lstat(jsonDirectory);
	if (!dirStat.isDirectory()) {
		throw new Error(`Transcript JSON path is not a regular directory: ${jsonDirectory}`);
	}

	const entries: Array<Dirent> = await fs.readdir(jsonDirectory, { withFileTypes: true });
	const transcriptFiles = entries
		.flatMap((entry) => {
			if (!entry.isFile() || !NUMERIC_TRANSCRIPT_FILENAME_PATTERN.test(entry.name)) {
				return [];
			}
			const id = parseNonNegativeSafeIntegerKey(entry.name.slice(0, -".json".length));
			if (id === null) {
				return [];
			}
			return [{ id, filePath: path.join(jsonDirectory, entry.name) }];
		})
		.toSorted((left, right) => left.id - right.id);

	const transcripts: Record<string, Record<string, number>> = {};
	let transcriptCount = 0;
	let skippedCount = 0;

	for (let index = 0; index < transcriptFiles.length; index += TRANSCRIPT_READ_BATCH_SIZE) {
		const batch = transcriptFiles.slice(index, index + TRANSCRIPT_READ_BATCH_SIZE);
		const results = await Promise.all(
			batch.map(async ({ id, filePath }) => ({
				id,
				durations: await readSingleTranscriptDurations(filePath),
			})),
		);

		for (const { id, durations } of results) {
			if (!durations) {
				skippedCount += 1;
				continue;
			}
			const speakerEntries: Record<string, number> = {};
			for (const [speakerId, seconds] of [...durations.entries()].toSorted(
				([leftId], [rightId]) => leftId - rightId,
			)) {
				speakerEntries[String(speakerId)] = seconds;
			}
			transcripts[String(id)] = speakerEntries;
			transcriptCount += 1;
		}

		if (index + TRANSCRIPT_READ_BATCH_SIZE < transcriptFiles.length) {
			await new Promise<void>((resolve) => {
				setImmediate(resolve);
			});
		}
	}

	const outputPath = getSpeakerDurationsPath(resolvedDirectory);
	const payload: TranscriptSpeakerDurationsData = {
		version: SPEAKER_DURATIONS_VERSION,
		transcripts,
	};
	await writeAtomically(outputPath, `${JSON.stringify(payload)}\n`);

	// Refresh in-memory cache if this directory was previously loaded in the same process.
	summaryCache.delete(outputPath);
	summaryVersion += 1;

	return { outputPath, transcriptCount, skippedCount };
}

async function readTranscriptDurationSummary(
	summaryPath: string,
	existingStat?: Awaited<ReturnType<typeof fs.lstat>>,
): Promise<ParsedDurationSummary | null> {
	try {
		const stat = existingStat ?? (await fs.lstat(summaryPath));
		if (!stat.isFile()) {
			log.warn(`Precomputed transcript durations path is not a regular file: ${summaryPath}`);
			summaryCache.set(summaryPath, {
				data: null,
				expiresAt: Date.now() + NEGATIVE_CACHE_TTL_MS,
			});
			return null;
		}

		const content = await fs.readFile(summaryPath, "utf8");
		const parsed = parseTranscriptDurationSummary(JSON.parse(content));
		if (!parsed) {
			log.warn(
				`Invalid precomputed transcript durations file ${summaryPath}. Regenerate with: pnpm -F backend generate:transcript-durations`,
			);
			summaryCache.set(summaryPath, {
				data: null,
				expiresAt: Date.now() + NEGATIVE_CACHE_TTL_MS,
			});
			return null;
		}

		summaryCache.set(summaryPath, {
			data: parsed,
			expiresAt: Number.POSITIVE_INFINITY,
		});
		return parsed;
	} catch (error) {
		if (isEnoentError(error)) {
			log.warn(
				`Precomputed transcript durations file not found: ${summaryPath}. Generate it with: pnpm -F backend generate:transcript-durations`,
			);
		} else {
			log.warn(`Failed to load precomputed transcript durations file ${summaryPath}:`, error);
		}
		summaryCache.set(summaryPath, {
			data: null,
			expiresAt: Date.now() + NEGATIVE_CACHE_TTL_MS,
		});
		return null;
	}
}

async function loadTranscriptDurationSummary(
	transcriptDirectory: string,
	existingStat?: Awaited<ReturnType<typeof fs.lstat>>,
): Promise<ParsedDurationSummary | null> {
	const summaryPath = getSpeakerDurationsPath(transcriptDirectory);
	const cached = summaryCache.get(summaryPath);
	if (cached && cached.expiresAt > Date.now()) {
		return cached.data;
	}

	const existingLoad = inFlightLoads.get(summaryPath);
	if (existingLoad) {
		return await existingLoad;
	}

	const loadPromise = readTranscriptDurationSummary(summaryPath, existingStat).finally(() => {
		if (inFlightLoads.get(summaryPath) === loadPromise) {
			inFlightLoads.delete(summaryPath);
		}
	});
	inFlightLoads.set(summaryPath, loadPromise);
	return await loadPromise;
}

/**
 * Pre-loads `<transcriptDirectory>/speaker-durations.json` into memory so the first `/stat` request
 * avoids any disk I/O. If the summary file does not exist yet (`ENOENT`), generates it once from
 * `<transcriptDirectory>/json` and loads the result.
 */
export async function warmTranscriptDurationCache(
	transcriptDirectory = TRANSCRIPT_DIRECTORY,
): Promise<void> {
	const resolvedDirectory = path.resolve(transcriptDirectory);
	const summaryPath = getSpeakerDurationsPath(resolvedDirectory);

	let existingStat: Awaited<ReturnType<typeof fs.lstat>> | undefined;
	let summaryMissing = false;
	try {
		existingStat = await fs.lstat(summaryPath);
	} catch (error) {
		if (isEnoentError(error)) {
			summaryMissing = true;
		}
	}

	if (summaryMissing) {
		const existingGeneration = inFlightGenerations.get(summaryPath);
		if (existingGeneration) {
			await existingGeneration;
			return;
		}

		const generationPromise = (async () => {
			try {
				log.info(
					`Precomputed transcript durations not found at ${summaryPath}; generating once from ${path.join(resolvedDirectory, "json")}...`,
				);
				const result = await generateTranscriptSpeakerDurations(resolvedDirectory);
				log.info(
					`Generated precomputed transcript durations (${String(result.transcriptCount)} processed, ${String(result.skippedCount)} skipped) at ${result.outputPath}`,
				);
				await loadTranscriptDurationSummary(resolvedDirectory);
			} catch (error) {
				log.warn(
					`Could not auto-generate precomputed transcript durations at ${summaryPath}:`,
					error,
				);
				summaryCache.set(summaryPath, {
					data: null,
					expiresAt: Date.now() + NEGATIVE_CACHE_TTL_MS,
				});
			}
		})().finally(() => {
			if (inFlightGenerations.get(summaryPath) === generationPromise) {
				inFlightGenerations.delete(summaryPath);
			}
		});

		inFlightGenerations.set(summaryPath, generationPromise);
		await generationPromise;
		return;
	}

	await loadTranscriptDurationSummary(resolvedDirectory, existingStat);
}

/**
 * Aggregates speaking durations in seconds per speaker (`ID_Inf_id`) across the given transcript
 * instance IDs from the precomputed `<transcriptDirectory>/speaker-durations.json` summary.
 */
export async function getSpeakerSpeakingDurations(
	instanceIds: ReadonlyArray<number>,
	transcriptDirectory = TRANSCRIPT_DIRECTORY,
): Promise<Array<SpeakerSpeakingDurationEntry> | null> {
	if (instanceIds.length === 0) {
		return [];
	}

	const summary = await loadTranscriptDurationSummary(transcriptDirectory);
	if (!summary) {
		return null;
	}

	const seenIds = new Set<number>();
	const totalSecondsBySpeaker = new Map<number, number>();
	for (const id of instanceIds) {
		if (!Number.isSafeInteger(id) || id < 0) {
			log.warn(`Skipping invalid transcript instance ID: ${String(id)}`);
			continue;
		}
		if (seenIds.has(id)) {
			continue;
		}
		seenIds.add(id);

		const fileDurations = summary.get(id);
		if (!fileDurations) {
			continue;
		}
		for (const [speakerId, seconds] of fileDurations) {
			totalSecondsBySpeaker.set(speakerId, (totalSecondsBySpeaker.get(speakerId) ?? 0) + seconds);
		}
	}

	return [...totalSecondsBySpeaker.entries()]
		.toSorted(([leftId], [rightId]) => leftId - rightId)
		.map(([speaker_id, seconds]) => ({
			speaker_id,
			seconds: Math.round(seconds * 1000) / 1000,
		}));
}
