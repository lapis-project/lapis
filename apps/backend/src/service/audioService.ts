import * as fs from "node:fs";
import * as path from "node:path";

import { log } from "@acdh-oeaw/lib";

import { AUDIO_DIR } from "@/config/config.ts";
import { getAudioLocationByInstanceId } from "@/db/audioRepository.ts";

const AUDIO_EXTENSIONS = [
	{ extension: ".ogg", mimeType: "audio/ogg" },
	{ extension: ".mp3", mimeType: "audio/mpeg" },
] as const;
const AUDIO_DIRECTORY = path.resolve(AUDIO_DIR);
const WAVEFORM_SUFFIX = ".waveform.json";
const WAVEFORM_HEADER_BYTES = 256;
const WAVEFORM_READ_BATCH_SIZE = 16;
const HEADER_DURATION_PATTERN =
	/^\s*\{\s*(?:"version"\s*:\s*\d+\s*,\s*)?"duration"\s*:\s*(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s*[,}]/;

export interface AudioFile {
	path: string;
	mimeType: "audio/ogg" | "audio/mpeg";
	stat: fs.Stats;
}

export interface WaveformFile {
	path: string;
	stat: fs.Stats;
}

function isPathInsideAudioDirectory(filePath: string): boolean {
	const relativePath = path.relative(AUDIO_DIRECTORY, filePath);
	return (
		relativePath !== ".." &&
		!relativePath.startsWith(`..${path.sep}`) &&
		!path.isAbsolute(relativePath)
	);
}

async function findAudioFile(folder: string, filename: string): Promise<AudioFile | null> {
	const audioFolder = path.resolve(AUDIO_DIRECTORY, folder);
	if (!isPathInsideAudioDirectory(audioFolder) || path.basename(filename) !== filename) {
		log.warn(`Invalid audio location from database: ${folder}/${filename}`);
		return null;
	}

	for (const { extension, mimeType } of AUDIO_EXTENSIONS) {
		const audioPath = path.join(audioFolder, `${filename}${extension}`);
		try {
			const stat = await fs.promises.stat(audioPath);
			if (stat.isFile()) return { path: audioPath, mimeType, stat };
		} catch {
			// This extension does not exist or is not readable. Try the next one.
		}
	}

	return null;
}

/** Resolves a transcript's database-controlled audio path without allowing traversal. */
export async function resolveAudioFileForInstanceId(instanceId: number): Promise<AudioFile | null> {
	if (!Number.isSafeInteger(instanceId) || instanceId < 0) return null;

	const audioLocation = await getAudioLocationByInstanceId(instanceId);
	if (!audioLocation?.audio_link || !audioLocation.comment) return null;
	return findAudioFile(audioLocation.audio_link, audioLocation.comment);
}

/** Resolves a current waveform sidecar for a transcript's audio file. */
export async function resolveWaveformFileForInstanceId(
	instanceId: number,
): Promise<WaveformFile | null> {
	const audioFile = await resolveAudioFileForInstanceId(instanceId);
	if (!audioFile) return null;

	const waveformPath = `${audioFile.path}${WAVEFORM_SUFFIX}`;
	try {
		const stat = await fs.promises.stat(waveformPath);
		if (!stat.isFile() || stat.mtimeMs < audioFile.stat.mtimeMs) return null;
		return { path: waveformPath, stat };
	} catch {
		return null;
	}
}

async function collectWaveformPaths(directory: string, results: Array<string>): Promise<void> {
	const entries = await fs.promises.opendir(directory);
	for await (const entry of entries) {
		const entryPath = path.join(directory, entry.name);
		if (entry.isDirectory()) {
			try {
				await collectWaveformPaths(entryPath, results);
			} catch (error) {
				log.warn(`Failed to scan waveform subdirectory ${entryPath}:`, error);
			}
		} else if (entry.isFile() && entry.name.endsWith(WAVEFORM_SUFFIX)) {
			results.push(entryPath);
		}
	}
}

async function readWaveformDuration(filePath: string): Promise<number | null> {
	let fileHandle: fs.promises.FileHandle | undefined;
	let header = "";
	try {
		fileHandle = await fs.promises.open(filePath, "r");
		const buffer = Buffer.alloc(WAVEFORM_HEADER_BYTES);
		const { bytesRead } = await fileHandle.read(buffer, 0, WAVEFORM_HEADER_BYTES, 0);
		header = buffer.toString("utf8", 0, bytesRead);
	} catch (error) {
		log.warn(`Failed to read waveform file ${filePath}:`, error);
		return null;
	} finally {
		await fileHandle?.close();
	}

	const headerMatch = HEADER_DURATION_PATTERN.exec(header);
	if (headerMatch?.[1] !== undefined) {
		const duration = Number(headerMatch[1]);
		if (Number.isFinite(duration) && duration >= 0) {
			return duration;
		}
		log.warn(`Invalid duration in waveform file ${filePath}`);
		return null;
	}

	try {
		const parsed = JSON.parse(await fs.promises.readFile(filePath, "utf8")) as {
			duration?: unknown;
		} | null;
		if (
			typeof parsed?.duration === "number" &&
			Number.isFinite(parsed.duration) &&
			parsed.duration >= 0
		) {
			return parsed.duration;
		}
		log.warn(`Invalid duration in waveform file ${filePath}`);
		return null;
	} catch (error) {
		log.warn(`Failed to parse waveform file ${filePath}:`, error);
		return null;
	}
}

/** Sums the `duration` (in seconds) of all `.waveform.json` files inside `AUDIO_DIR`. */
export async function getTotalAudioDuration(
	audioDirectory = AUDIO_DIRECTORY,
): Promise<number | null> {
	const resolvedDirectory = path.resolve(audioDirectory);
	const waveformPaths: Array<string> = [];
	try {
		await collectWaveformPaths(resolvedDirectory, waveformPaths);
	} catch (error) {
		log.warn(`Failed to scan audio directory ${resolvedDirectory}:`, error);
		return null;
	}

	let totalDuration = 0;
	for (let index = 0; index < waveformPaths.length; index += WAVEFORM_READ_BATCH_SIZE) {
		const batch = waveformPaths.slice(index, index + WAVEFORM_READ_BATCH_SIZE);
		const durations = await Promise.all(batch.map((filePath) => readWaveformDuration(filePath)));
		for (const duration of durations) {
			if (duration !== null) {
				totalDuration += duration;
			}
		}
	}

	return Math.round(totalDuration * 1000) / 1000;
}
