import { DATA_DIR } from "@/config/config.ts";
import { generateTranscriptSpeakerDurations } from "@/service/transcriptService.ts";

const unknownArguments = process.argv.slice(2).filter((argument) => argument !== "--");
if (unknownArguments.length > 0) {
	console.error(`Unknown argument(s): ${unknownArguments.join(", ")}`);
	process.exitCode = 1;
} else {
	const result = await generateTranscriptSpeakerDurations(DATA_DIR);
	process.stdout.write(
		`Transcript speaker durations complete: ${String(result.transcriptCount)} transcripts processed, ${String(result.skippedCount)} skipped -> ${result.outputPath}\n`,
	);
}
