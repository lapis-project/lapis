import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AgeBucketResult, StatData, StatProjectInfo } from "@/db/statRepository.ts";
import type { CorpusTokenCountResult } from "@/search/corpusInfo.ts";
import type { SpeakerSpeakingDurationEntry } from "@/service/transcriptService.ts";

const getProjectById = vi.fn<(_projectId: number) => Promise<StatProjectInfo | undefined>>();
const getAllStatData = vi.fn<(_projectId: number) => Promise<StatData>>();
const getAgeBuckets =
	vi.fn<(_projectId: number, _bucketBorders: ReadonlyArray<number>) => Promise<AgeBucketResult>>();
const getProjectTranscriptInstanceIds = vi.fn<(_projectId: number) => Promise<Array<number>>>();
const requestCorpusTokenCount =
	vi.fn<
		(_options?: { subcorpus?: string; timeoutMs?: number }) => Promise<CorpusTokenCountResult>
	>();
const getTotalAudioDuration = vi.fn<() => Promise<number | null>>();
const getSpeakerSpeakingDurations =
	vi.fn<
		(_instanceIds: ReadonlyArray<number>) => Promise<Array<SpeakerSpeakingDurationEntry> | null>
	>();

vi.mock("@/db/statRepository.ts", () => ({
	getAgeBuckets,
	getAllStatData,
	getProjectById,
	getProjectTranscriptInstanceIds,
}));

vi.mock("@/search/corpusInfo.ts", () => ({
	requestCorpusTokenCount,
}));

vi.mock("@/service/audioService.ts", () => ({
	getTotalAudioDuration,
}));

vi.mock("@/service/transcriptService.ts", () => ({
	getSpeakerSpeakingDurations,
}));

const { default: statistics } = await import("@/handler/statHandler.ts");

function makeStatData(overrides: Partial<StatData> = {}): StatData {
	return {
		gender: [
			{ gender: "divers", total: 40 },
			{ gender: "männlich", total: 1631 },
			{ gender: "weiblich", total: 2204 },
		],
		response: [{ total: 403629 }],
		place: [{ total: 915 }],
		phen: [{ total: 78 }],
		inf: [{ total: 3875 }],
		survey: [{ total: 2 }],
		survey_conducted: [
			{ round: 1, total: 1 },
			{ round: 2, total: 1 },
		],
		...overrides,
	};
}

describe("Statistics Handler", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		getProjectById.mockResolvedValue({ id: 1, project_name: "LexAT", main_project_id: null });
		getAllStatData.mockResolvedValue(makeStatData());
		getAgeBuckets.mockResolvedValue({
			buckets: {
				bucket_0_30: 1560,
				bucket_30_50: 1458,
				bucket_50_100: 857,
			},
			unknown: 0,
		});
		requestCorpusTokenCount.mockResolvedValue({ data: null, error: null });
		getTotalAudioDuration.mockResolvedValue(null);
		getProjectTranscriptInstanceIds.mockResolvedValue([]);
		getSpeakerSpeakingDurations.mockResolvedValue([]);
	});

	it("defaults to LexAT (projectId=1) and default age buckets without calling NoSketch", async () => {
		const res = await statistics.request("/");
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({
			age: {
				bucket_0_30: 1560,
				bucket_30_50: 1458,
				bucket_50_100: 857,
			},
			age_unknown: 0,
			tokens: null,
			audio_duration: null,
			speaker_speaking_durations: null,
			...makeStatData(),
		});
		expect(getProjectById).toHaveBeenCalledWith(1);
		expect(getAllStatData).toHaveBeenCalledWith(1);
		expect(getAgeBuckets).toHaveBeenCalledWith(1, [30, 50, 100]);
		expect(requestCorpusTokenCount).not.toHaveBeenCalled();
		expect(getTotalAudioDuration).not.toHaveBeenCalled();
		expect(getProjectTranscriptInstanceIds).not.toHaveBeenCalled();
		expect(getSpeakerSpeakingDurations).not.toHaveBeenCalled();
	});

	it("returns DiÖ statistics with NoSketch corpus token count, audio duration, and unknown ages", async () => {
		const dioeData = makeStatData({
			gender: [
				{ gender: "männlich", total: 164 },
				{ gender: "weiblich", total: 228 },
			],
			response: [{ total: 0 }],
			place: [{ total: 25 }],
			phen: [{ total: 0 }],
			inf: [{ total: 392 }],
			survey: [{ total: 11 }],
			survey_conducted: [{ round: 10, total: 2 }],
		});
		getProjectById.mockResolvedValue({ id: 2, project_name: "DiÖ", main_project_id: null });
		getAllStatData.mockResolvedValue(dioeData);
		getAgeBuckets.mockResolvedValue({
			buckets: {
				bucket_0_30: 153,
				bucket_30_50: 57,
				bucket_50_100: 148,
			},
			unknown: 34,
		});
		requestCorpusTokenCount.mockResolvedValue({ data: 2_450_000, error: null });
		getTotalAudioDuration.mockResolvedValue(535_395.059);
		getProjectTranscriptInstanceIds.mockResolvedValue([100, 101]);
		getSpeakerSpeakingDurations.mockResolvedValue([
			{ speaker_id: 164, seconds: 5400 },
			{ speaker_id: 618, seconds: 2700.125 },
		]);

		const res = await statistics.request("/?projectId=2");
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({
			age: {
				bucket_0_30: 153,
				bucket_30_50: 57,
				bucket_50_100: 148,
			},
			age_unknown: 34,
			tokens: 2_450_000,
			audio_duration: 535_395.059,
			speaker_speaking_durations: [
				{ speaker_id: 164, seconds: 5400 },
				{ speaker_id: 618, seconds: 2700.125 },
			],
			...dioeData,
		});
		expect(requestCorpusTokenCount).toHaveBeenCalledWith();
		expect(getTotalAudioDuration).toHaveBeenCalledTimes(1);
		expect(getProjectTranscriptInstanceIds).toHaveBeenCalledWith(2);
		expect(getSpeakerSpeakingDurations).toHaveBeenCalledWith([100, 101]);
	});

	it("queries NoSketch subcorpus token counts for DiÖ subprojects without scanning AUDIO_DIR", async () => {
		const pp03Data = makeStatData({
			gender: [
				{ gender: "männlich", total: 164 },
				{ gender: "weiblich", total: 228 },
			],
			response: [{ total: 0 }],
			place: [{ total: 25 }],
			phen: [{ total: 0 }],
			inf: [{ total: 392 }],
			survey: [{ total: 10 }],
			survey_conducted: [],
		});
		getProjectById.mockResolvedValue({ id: 4, project_name: "PP03", main_project_id: 2 });
		getAllStatData.mockResolvedValue(pp03Data);
		getAgeBuckets.mockResolvedValue({
			buckets: { bucket_0_30: 153, bucket_30_50: 57, bucket_50_100: 148 },
			unknown: 34,
		});
		requestCorpusTokenCount.mockResolvedValue({ data: 810_000, error: null });
		getProjectTranscriptInstanceIds.mockResolvedValue([200]);
		getSpeakerSpeakingDurations.mockResolvedValue([{ speaker_id: 164, seconds: 1800 }]);

		const res = await statistics.request("/?projectId=4");
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({
			tokens: 810_000,
			audio_duration: null,
			speaker_speaking_durations: [{ speaker_id: 164, seconds: 1800 }],
			inf: [{ total: 392 }],
			survey: [{ total: 10 }],
		});
		expect(requestCorpusTokenCount).toHaveBeenCalledWith({ subcorpus: "PP03" });
		expect(getTotalAudioDuration).not.toHaveBeenCalled();
		expect(getProjectTranscriptInstanceIds).toHaveBeenCalledWith(4);
		expect(getSpeakerSpeakingDurations).toHaveBeenCalledWith([200]);
	});

	it("handles empty DiÖ subprojects cleanly with zero counts and empty arrays", async () => {
		const emptyData = makeStatData({
			gender: [],
			response: [{ total: 0 }],
			place: [{ total: 0 }],
			phen: [{ total: 0 }],
			inf: [{ total: 0 }],
			survey: [{ total: 0 }],
			survey_conducted: [],
		});
		getProjectById.mockResolvedValue({ id: 3, project_name: "PP02", main_project_id: 2 });
		getAllStatData.mockResolvedValue(emptyData);
		getAgeBuckets.mockResolvedValue({
			buckets: { bucket_0_30: 0, bucket_30_50: 0, bucket_50_100: 0 },
			unknown: 0,
		});
		requestCorpusTokenCount.mockResolvedValue({ data: null, error: null });
		getProjectTranscriptInstanceIds.mockResolvedValue([]);
		getSpeakerSpeakingDurations.mockResolvedValue([]);

		const res = await statistics.request("/?projectId=3");
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({
			age: { bucket_0_30: 0, bucket_30_50: 0, bucket_50_100: 0 },
			age_unknown: 0,
			tokens: null,
			audio_duration: null,
			speaker_speaking_durations: [],
			...emptyData,
		});
		expect(requestCorpusTokenCount).toHaveBeenCalledWith({ subcorpus: "PP02" });
		expect(getTotalAudioDuration).not.toHaveBeenCalled();
		expect(getProjectTranscriptInstanceIds).toHaveBeenCalledWith(3);
		expect(getSpeakerSpeakingDurations).toHaveBeenCalledWith([]);
	});

	it("degrades gracefully with tokens=null when NoSketch Engine fails", async () => {
		getProjectById.mockResolvedValue({ id: 2, project_name: "DiÖ", main_project_id: null });
		requestCorpusTokenCount.mockResolvedValue({
			data: null,
			error: { status: 503, message: "Service Unavailable" },
		});

		const res = await statistics.request("/?projectId=2");
		expect(res.status).toBe(200);
		const body = await res.json();
		expect(body.tokens).toBeNull();
		expect(body.inf).toEqual([{ total: 3875 }]);
	});

	it("degrades gracefully with speaker_speaking_durations=null when transcript summary is unavailable", async () => {
		getProjectById.mockResolvedValue({ id: 2, project_name: "DiÖ", main_project_id: null });
		getProjectTranscriptInstanceIds.mockResolvedValue([100]);
		getSpeakerSpeakingDurations.mockResolvedValue(null);

		const res = await statistics.request("/?projectId=2");
		expect(res.status).toBe(200);
		const body = await res.json();
		expect(body.speaker_speaking_durations).toBeNull();
		expect(body.inf).toEqual([{ total: 3875 }]);
	});

	it("supports custom age buckets and falls back to defaults for an empty buckets array", async () => {
		getAgeBuckets.mockResolvedValueOnce({
			buckets: { bucket_0_25: 10, bucket_25_65: 20, bucket_65_100: 5 },
			unknown: 1,
		});
		const customRes = await statistics.request("/?projectId=1&buckets=[25,65,100]");
		expect(customRes.status).toBe(200);
		expect(getAgeBuckets).toHaveBeenLastCalledWith(1, [25, 65, 100]);

		const emptyRes = await statistics.request("/?projectId=1&buckets=[]");
		expect(emptyRes.status).toBe(200);
		expect(getAgeBuckets).toHaveBeenLastCalledWith(1, [30, 50, 100]);
	});

	it.each(["0", "-1", "abc", "1.5", "2abc"])("returns 400 for invalid projectId=%s", async (id) => {
		const res = await statistics.request(`/?projectId=${encodeURIComponent(id)}`);
		expect(res.status).toBe(400);
		expect(await res.json()).toEqual({ error: "Invalid projectId parameter" });
		expect(getProjectById).not.toHaveBeenCalled();
	});

	it.each([
		"not-json",
		"{}",
		'["30"]',
		"[0,50]",
		"[-10,50]",
		"[30.5,50]",
		"[50,30]",
		"[30,30]",
		JSON.stringify(Array.from({ length: 51 }, (_, i) => i + 1)),
	])("returns 400 for invalid buckets=%s", async (buckets) => {
		const res = await statistics.request(`/?projectId=1&buckets=${encodeURIComponent(buckets)}`);
		expect(res.status).toBe(400);
		expect(await res.json()).toEqual({ error: "Invalid buckets parameter" });
		expect(getProjectById).not.toHaveBeenCalled();
	});

	it("returns 404 when the requested project does not exist", async () => {
		getProjectById.mockResolvedValue(undefined);
		const res = await statistics.request("/?projectId=999");
		expect(res.status).toBe(404);
		expect(await res.json()).toEqual({ error: "Project not found" });
		expect(getAllStatData).not.toHaveBeenCalled();
		expect(requestCorpusTokenCount).not.toHaveBeenCalled();
	});

	it("returns 500 when the database query throws", async () => {
		getAllStatData.mockRejectedValue(new Error("DB down"));
		const res = await statistics.request("/?projectId=1");
		expect(res.status).toBe(500);
		expect(await res.json()).toEqual({ error: "Failed to fetch statistics" });
	});
});
