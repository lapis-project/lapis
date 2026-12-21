import { lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { log } from "@acdh-oeaw/lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("node:fs/promises", async (importOriginal) => {
	const actual = await importOriginal<typeof import("node:fs/promises")>();
	return {
		...actual,
		lstat: vi.fn(actual.lstat),
		readFile: vi.fn(actual.readFile),
	};
});

const {
	clearTranscriptDurationCache,
	computeTranscriptDurationsSeconds,
	generateTranscriptSpeakerDurations,
	getSpeakerDurationsPath,
	getSpeakerSpeakingDurations,
	SPEAKER_DURATIONS_VERSION,
	warmTranscriptDurationCache,
} = await import("@/service/transcriptService.ts");

describe("Transcript service speaker speaking durations", () => {
	let tempDir: string;
	let jsonDir: string;

	beforeEach(async () => {
		clearTranscriptDurationCache();
		vi.clearAllMocks();
		tempDir = await mkdtemp(path.join(tmpdir(), "lapis-transcript-durations-"));
		jsonDir = path.join(tempDir, "json");
		await mkdir(jsonDir, { recursive: true });
	});

	afterEach(async () => {
		clearTranscriptDurationCache();
		vi.restoreAllMocks();
		await rm(tempDir, { recursive: true, force: true });
	});

	it("precomputes deduplicated merged durations and sums speaking seconds across transcripts", async () => {
		await writeFile(
			path.join(jsonDir, "100.json"),
			JSON.stringify({
				transcript_data: [
					{ ID_Inf_id: 20, start_time: "0:00:00", end_time: "0:30:00", ortho: "hallo" },
					{ ID_Inf_id: 20, start_time: "0:00:00", end_time: "0:30:00", ortho: "welt" },
					{ ID_Inf_id: 20, start_time: "0:29:59", end_time: "1:00:00", ortho: "nochmal" },
					{ ID_Inf_id: 10, start_time: "0:00:10", end_time: "0:30:10", ortho: "servus" },
				],
			}),
		);
		await writeFile(
			path.join(jsonDir, "101.json"),
			JSON.stringify({
				transcript_data: [
					{ ID_Inf_id: 10, start_time: "0:00:00", end_time: "0:15:00", ortho: "ja" },
				],
			}),
		);

		const generated = await generateTranscriptSpeakerDurations(tempDir);
		expect(generated).toEqual({
			outputPath: getSpeakerDurationsPath(tempDir),
			transcriptCount: 2,
			skippedCount: 0,
		});

		const persisted = JSON.parse(await readFile(generated.outputPath, "utf8")) as unknown;
		expect(persisted).toEqual({
			version: SPEAKER_DURATIONS_VERSION,
			transcripts: {
				"100": { "10": 1800, "20": 3600 },
				"101": { "10": 900 },
			},
		});

		const result = await getSpeakerSpeakingDurations([100, 101, 100], tempDir);
		expect(result).toEqual([
			{ speaker_id: 10, seconds: 2700 },
			{ speaker_id: 20, seconds: 3600 },
		]);
	});

	it("excludes ((...)) pause and non-speech annotations while keeping real speech and empty-ortho tokens", () => {
		const durations = computeTranscriptDurationsSeconds([
			// Pure timed pause -> excluded
			{ ID_Inf_id: 1, start_time: "0:00:00", end_time: "0:00:09.300000", ortho: "((9,3s))" },
			// Pure laughter -> excluded
			{ ID_Inf_id: 1, start_time: "0:00:10", end_time: "0:00:15", ortho: "((lachen))" },
			// Non-speech stored only in text_in_ortho -> excluded
			{
				ID_Inf_id: 1,
				start_time: "0:00:16",
				end_time: "0:00:20",
				ortho: "",
				text_in_ortho: "((hustet))",
			},
			// Mixed interval with both ((lachen)) and a real spoken word -> kept (10s)
			{ ID_Inf_id: 1, start_time: "0:00:20", end_time: "0:00:30", ortho: "((lachen))" },
			{ ID_Inf_id: 1, start_time: "0:00:20", end_time: "0:00:30", ortho: "genau" },
			// Uncertain speech in single parens -> kept (5s)
			{ ID_Inf_id: 1, start_time: "0:00:35", end_time: "0:00:40", ortho: "(ja)" },
			// Token with null ortho / empty text_in_ortho -> kept (20s)
			{ ID_Inf_id: 2, start_time: "0:00:00", end_time: "0:00:20", ortho: null, text_in_ortho: "" },
		]);

		expect(durations.get(1)).toBe(15);
		expect(durations.get(2)).toBe(20);
	});

	it("rejects out-of-range timestamps, invalid tokens, corrupt files, non-numeric names, and symlinks during generation", async () => {
		const outsideFile = path.join(tempDir, "outside.json");
		await writeFile(
			outsideFile,
			JSON.stringify({
				transcript_data: [
					{ ID_Inf_id: 99, start_time: "0:00:00", end_time: "1:00:00", ortho: "leaked" },
				],
			}),
		);
		await symlink(outsideFile, path.join(jsonDir, "500.json"));

		await writeFile(
			path.join(jsonDir, "1.json"),
			JSON.stringify({
				transcript_data: [
					{ ID_Inf_id: 5, start_time: "0:00:00", end_time: "0:15:00", ortho: "ok" },
					{ ID_Inf_id: 5, start_time: "0:20:00", end_time: "0:10:00", ortho: "reversed" },
					{ ID_Inf_id: 5, start_time: "0:75:00", end_time: "0:76:00", ortho: "bad-min" },
					{ ID_Inf_id: 5, start_time: "0:00:65", end_time: "0:01:00", ortho: "bad-sec" },
					{ ID_Inf_id: -3, start_time: "0:00:00", end_time: "0:10:00", ortho: "neg-id" },
					{ ID_Inf_id: "5", start_time: "0:00:00", end_time: "1:00:00", ortho: "str-id" },
					null,
				],
			}),
		);
		await writeFile(path.join(jsonDir, "2.json"), "{not-json");
		await writeFile(path.join(jsonDir, "3.json"), JSON.stringify({ transcript_data: "invalid" }));
		await writeFile(path.join(jsonDir, "README.json"), "{ignored");
		await writeFile(path.join(jsonDir, "-1.json"), "{ignored");
		await mkdir(path.join(jsonDir, "40.json"));

		const generated = await generateTranscriptSpeakerDurations(tempDir);
		expect(generated.transcriptCount).toBe(1);
		expect(generated.skippedCount).toBe(2);

		expect(await getSpeakerSpeakingDurations([1, 2, 3, 500, 999], tempDir)).toEqual([
			{ speaker_id: 5, seconds: 900 },
		]);
	});

	it("rejects a symlinked json directory during generation", async () => {
		const externalDir = await mkdtemp(path.join(tmpdir(), "lapis-external-json-"));
		try {
			await rm(jsonDir, { recursive: true, force: true });
			await symlink(externalDir, jsonDir);
			await expect(generateTranscriptSpeakerDurations(tempDir)).rejects.toThrow(
				"not a regular directory",
			);
		} finally {
			await rm(externalDir, { recursive: true, force: true });
		}
	});

	it("preserves sub-second speakers and merges contained and touching intervals with millisecond precision", async () => {
		await writeFile(
			path.join(jsonDir, "50.json"),
			JSON.stringify({
				transcript_data: [
					// Short speaker (0.348s) must not round down to 0
					{ ID_Inf_id: 61, start_time: "0:00:01.000000", end_time: "0:00:01.348000", ortho: "ja" },
					// Fractional seconds: 3.6s
					{ ID_Inf_id: 1, start_time: "0:00:01.259000", end_time: "0:00:04.859000", ortho: "a" },
					// Contained/nested interval: [0..100] + [20..50] -> 100s
					{ ID_Inf_id: 2, start_time: "0:00:00", end_time: "0:01:40", ortho: "b" },
					{ ID_Inf_id: 2, start_time: "0:00:20", end_time: "0:00:50", ortho: "c" },
					// Exact touching intervals: [0..10] + [10..20] -> 20s
					{ ID_Inf_id: 3, start_time: "0:00:00", end_time: "0:00:10", ortho: "d" },
					{ ID_Inf_id: 3, start_time: "0:00:10", end_time: "0:00:20", ortho: "e" },
				],
			}),
		);

		await generateTranscriptSpeakerDurations(tempDir);
		expect(await getSpeakerSpeakingDurations([50], tempDir)).toEqual([
			{ speaker_id: 1, seconds: 3.6 },
			{ speaker_id: 2, seconds: 100 },
			{ speaker_id: 3, seconds: 20 },
			{ speaker_id: 61, seconds: 0.348 },
		]);
	});

	it("loads speaker-durations.json once and performs zero filesystem calls on subsequent requests", async () => {
		await writeFile(
			path.join(jsonDir, "10.json"),
			JSON.stringify({
				transcript_data: [
					{ ID_Inf_id: 7, start_time: "0:00:00", end_time: "0:30:00", ortho: "ja" },
				],
			}),
		);
		await generateTranscriptSpeakerDurations(tempDir);

		vi.mocked(readFile).mockClear();
		vi.mocked(lstat).mockClear();

		await warmTranscriptDurationCache(tempDir);
		expect(readFile).toHaveBeenCalledTimes(1);
		expect(lstat).toHaveBeenCalledTimes(1);

		expect(await getSpeakerSpeakingDurations([10], tempDir)).toEqual([
			{ speaker_id: 7, seconds: 1800 },
		]);
		expect(await getSpeakerSpeakingDurations([10], tempDir)).toEqual([
			{ speaker_id: 7, seconds: 1800 },
		]);
		expect(readFile).toHaveBeenCalledTimes(1);
		expect(lstat).toHaveBeenCalledTimes(1);
	});

	it("coalesces concurrent startup warmup and request reads into a single file read", async () => {
		await writeFile(
			path.join(jsonDir, "10.json"),
			JSON.stringify({
				transcript_data: [
					{ ID_Inf_id: 7, start_time: "0:00:00", end_time: "0:30:00", ortho: "ja" },
				],
			}),
		);
		const { outputPath } = await generateTranscriptSpeakerDurations(tempDir);
		const summaryPayload = await readFile(outputPath, "utf8");
		vi.mocked(readFile).mockClear();

		let releaseRead!: () => void;
		const readStarted = new Promise<void>((resolve) => {
			vi.mocked(readFile).mockImplementationOnce(async () => {
				resolve();
				await new Promise<void>((unblock) => {
					releaseRead = unblock;
				});
				return summaryPayload;
			});
		});

		const warmup = warmTranscriptDurationCache(tempDir);
		await readStarted;
		const requestA = getSpeakerSpeakingDurations([10], tempDir);
		const requestB = getSpeakerSpeakingDurations([10], tempDir);
		releaseRead();

		const [, resultA, resultB] = await Promise.all([warmup, requestA, requestB]);
		expect(resultA).toEqual([{ speaker_id: 7, seconds: 1800 }]);
		expect(resultB).toEqual([{ speaker_id: 7, seconds: 1800 }]);
		expect(readFile).toHaveBeenCalledTimes(1);
	});

	it("negatively caches missing, corrupt, or schema-invalid summary files without log spam", async () => {
		const warnSpy = vi.spyOn(log, "warn").mockImplementation(() => {});
		const missingDir = path.join(tempDir, "does-not-exist");

		vi.mocked(lstat).mockClear();
		expect(await getSpeakerSpeakingDurations([1], missingDir)).toBeNull();
		expect(await getSpeakerSpeakingDurations([1], missingDir)).toBeNull();
		expect(lstat).toHaveBeenCalledTimes(1);
		expect(warnSpy).toHaveBeenCalledTimes(1);

		const invalidPayloads = [
			"{corrupt-json",
			JSON.stringify({ version: 99, transcripts: {} }),
			JSON.stringify({ version: SPEAKER_DURATIONS_VERSION, transcripts: [] }),
			JSON.stringify({ version: SPEAKER_DURATIONS_VERSION, transcripts: { bad: { "1": 10 } } }),
			JSON.stringify({ version: SPEAKER_DURATIONS_VERSION, transcripts: { "1": { "2": -5 } } }),
		];

		for (const payload of invalidPayloads) {
			clearTranscriptDurationCache();
			warnSpy.mockClear();
			vi.mocked(readFile).mockClear();
			await writeFile(getSpeakerDurationsPath(tempDir), payload);
			expect(await getSpeakerSpeakingDurations([1], tempDir)).toBeNull();
			expect(await getSpeakerSpeakingDurations([1], tempDir)).toBeNull();
			expect(readFile).toHaveBeenCalledTimes(1);
			expect(warnSpy).toHaveBeenCalledTimes(1);
		}
	});

	it("rejects symlinked speaker-durations.json files and invalid instanceIds", async () => {
		const outsideSummary = path.join(tempDir, "outside-summary.json");
		await writeFile(
			outsideSummary,
			JSON.stringify({ version: SPEAKER_DURATIONS_VERSION, transcripts: { "10": { "4": 1800 } } }),
		);
		await symlink(outsideSummary, getSpeakerDurationsPath(tempDir));

		expect(await getSpeakerSpeakingDurations([10], tempDir)).toBeNull();
		expect(await getSpeakerSpeakingDurations([], path.join(tempDir, "does-not-exist"))).toEqual([]);

		clearTranscriptDurationCache();
		await rm(getSpeakerDurationsPath(tempDir));
		await writeFile(
			getSpeakerDurationsPath(tempDir),
			JSON.stringify({ version: SPEAKER_DURATIONS_VERSION, transcripts: { "10": { "4": 1800 } } }),
		);
		expect(await getSpeakerSpeakingDurations([-1, 1.5, Number.NaN, 10], tempDir)).toEqual([
			{ speaker_id: 4, seconds: 1800 },
		]);
	});

	it("auto-generates speaker-durations.json once on startup warmup when missing and degrades cleanly on failure", async () => {
		await writeFile(
			path.join(jsonDir, "10.json"),
			JSON.stringify({
				transcript_data: [
					{ ID_Inf_id: 7, start_time: "0:00:00", end_time: "0:10:00", ortho: "hallo" },
					{ ID_Inf_id: 7, start_time: "0:10:00", end_time: "0:15:00", ortho: "((5,0s))" },
				],
			}),
		);

		vi.mocked(readFile).mockClear();
		await warmTranscriptDurationCache(tempDir);

		// Subsequent request reads from memory with zero extra file reads.
		const readsAfterWarm = vi.mocked(readFile).mock.calls.length;
		expect(await getSpeakerSpeakingDurations([10], tempDir)).toEqual([
			{ speaker_id: 7, seconds: 600 },
		]);
		expect(readFile).toHaveBeenCalledTimes(readsAfterWarm);

		// A fresh startup sees the persisted summary and does not re-parse raw transcripts.
		clearTranscriptDurationCache();
		vi.mocked(readFile).mockClear();
		await warmTranscriptDurationCache(tempDir);
		expect(readFile).toHaveBeenCalledTimes(1);
		expect(await getSpeakerSpeakingDurations([10], tempDir)).toEqual([
			{ speaker_id: 7, seconds: 600 },
		]);

		// Missing transcript directory degrades cleanly without throwing.
		const missingDir = path.join(tempDir, "no-transcripts");
		await expect(warmTranscriptDurationCache(missingDir)).resolves.toBeUndefined();
		expect(await getSpeakerSpeakingDurations([10], missingDir)).toBeNull();
	});
});
