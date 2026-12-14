import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { getTotalAudioDuration } from "@/service/audioService.ts";

describe("Audio service total duration", () => {
	let tempDir: string;

	beforeEach(async () => {
		tempDir = await mkdtemp(path.join(tmpdir(), "lapis-audio-duration-"));
	});

	afterEach(async () => {
		await rm(tempDir, { recursive: true, force: true });
	});

	it("sums durations across root and nested waveform files and ignores non-waveform files", async () => {
		await mkdir(path.join(tempDir, "int03"), { recursive: true });
		await mkdir(path.join(tempDir, "ai04", "nested"), { recursive: true });

		await writeFile(
			path.join(tempDir, "a.ogg.waveform.json"),
			JSON.stringify({ version: 1, duration: 120.1234, channels: [[0], [0]] }),
		);
		await writeFile(
			path.join(tempDir, "int03", "b.ogg.waveform.json"),
			JSON.stringify({ version: 1, duration: 30.2, channels: [[0], [0]] }),
		);
		// Forces fallback JSON.parse because `duration` appears after >256 bytes of channel data.
		await writeFile(
			path.join(tempDir, "ai04", "nested", "c.mp3.waveform.json"),
			JSON.stringify({
				channels: [Array.from({ length: 100 }, () => 0.123456), [0]],
				duration: 49.6766,
				version: 1,
			}),
		);
		// Non-waveform files should be ignored.
		await writeFile(path.join(tempDir, "a.ogg"), "audio-bytes");
		await writeFile(path.join(tempDir, "metadata.json"), JSON.stringify({ duration: 9999 }));

		expect(await getTotalAudioDuration(tempDir)).toBe(200);
	});

	it("skips corrupt or invalid waveform files while summing valid ones", async () => {
		await writeFile(
			path.join(tempDir, "valid.ogg.waveform.json"),
			JSON.stringify({ version: 1, duration: 42.5, channels: [[0], [0]] }),
		);
		await writeFile(path.join(tempDir, "corrupt.ogg.waveform.json"), "{not-json");
		await writeFile(
			path.join(tempDir, "negative.ogg.waveform.json"),
			JSON.stringify({ version: 1, duration: -10, channels: [[0], [0]] }),
		);
		await writeFile(
			path.join(tempDir, "missing.ogg.waveform.json"),
			JSON.stringify({ version: 1, channels: [[0], [0]] }),
		);

		expect(await getTotalAudioDuration(tempDir)).toBe(42.5);
	});

	it("returns 0 when the audio directory exists but has no waveform files", async () => {
		expect(await getTotalAudioDuration(tempDir)).toBe(0);
	});

	it("returns null when the audio directory does not exist", async () => {
		expect(await getTotalAudioDuration(path.join(tempDir, "does-not-exist"))).toBeNull();
	});
});
