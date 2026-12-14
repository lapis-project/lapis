import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getNoskeAuthHeaders } from "@/search/auth.ts";
import { requestCorpusTokenCount } from "@/search/corpusInfo.ts";
import { searchRequest } from "@/search/index.ts";
import { requestTranscriptMatches } from "@/search/transcriptMatches.ts";

const fetchMock = vi.fn<typeof fetch>();
const item = (id: number, frq = 1) => ({ Word: [{ n: `transcript_${id}` }], frq });
const page = (items = [item(7)], total = 1, lastpage = 1, concsize = total) => ({
	concsize,
	lastpage,
	Blocks: [{ total, Items: items }],
});
const respond = (body: unknown) => new Response(JSON.stringify(body));

beforeEach(() => {
	fetchMock.mockReset();
	vi.stubGlobal("fetch", fetchMock);
	vi.stubEnv("NOSKE_INTERNAL_URL", "https://noske.test/bonito/run.cgi/");
	vi.stubEnv("NOSKE_CORPUS_NAME", "configured-corpus");
	vi.stubEnv("NOSKE_USERNAME", "");
	vi.stubEnv("NOSKE_PASSWORD", "");
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
	vi.useRealTimers();
});

describe("Corpus transcript frequency lookup", () => {
	it("collects more than 1000 transcripts and posts identical CQL on every page", async () => {
		fetchMock.mockResolvedValueOnce(
			respond(
				page(
					Array.from({ length: 1000 }, (_, i) => item(i, 2)),
					1001,
					0,
					2016,
				),
			),
		);
		fetchMock.mockResolvedValueOnce(respond(page([item(1000, 16)], 1001, 1, 2016)));
		const cql = '[lc="kirche"] within <doc id="transcript_181"/>';
		const result = await requestTranscriptMatches(cql);
		expect(result.error).toBeNull();
		expect(result.data?.size).toBe(1001);
		expect(result.data?.get(1000)).toBe(16);
		expect(fetchMock).toHaveBeenCalledTimes(2);
		for (const [index, [url, init]] of fetchMock.mock.calls.entries()) {
			expect(url).toBe("https://noske.test/bonito/run.cgi/freqs");
			expect(init?.method).toBe("POST");
			expect(Object.fromEntries(init?.body as URLSearchParams)).toEqual({
				corpname: "configured-corpus",
				q: `q${cql}`,
				format: "json",
				fcrit: "doc.id 0",
				flimit: "1",
				fmaxitems: "1000",
				fpage: String(index + 1),
			});
			expect(init?.signal).toBe(fetchMock.mock.calls[0]?.[1]?.signal);
		}
	});

	it("accepts the verified zero-result response without a frequency block", async () => {
		fetchMock.mockResolvedValue(respond({ concsize: 0 }));
		expect(await requestTranscriptMatches('[lc="missing"]')).toEqual({
			data: new Map(),
			error: null,
		});
	});

	it("accepts non-negative integer frequencies", async () => {
		fetchMock.mockResolvedValue(respond(page([item(7, 0)], 1, 1, 0)));
		expect((await requestTranscriptMatches("query")).data).toEqual(new Map([[7, 0]]));
	});

	it.each([
		null,
		{},
		{ concsize: 1 },
		{ error: "Query failed", concsize: 0 },
		page([{ Word: [{ n: "prefix_transcript_7" }], frq: 1 }]),
		page([{ Word: [{ n: "transcript_7_suffix" }], frq: 1 }]),
		page([{ Word: [{ n: "transcript_9007199254740992" }], frq: 1 }]),
		page([item(7, -1)]),
		page([item(7, 1.5)]),
		page([item(7)], 2, 1),
		page([item(7)], 1, 0),
		page([item(7)], 1, 1, 2),
		page([item(7)], 1, 2),
		page([], 1, 0),
		page([item(7), item(7)], 2),
		{ concsize: 1, lastpage: 1, Blocks: [{ total: "1", Items: [item(7)] }] },
		{ concsize: 1, lastpage: 1, Blocks: [{ total: 1, Items: null }] },
	])("rejects malformed or incomplete frequency responses: %j", async (body) => {
		fetchMock.mockResolvedValue(respond(body));
		const result = await requestTranscriptMatches("query");
		expect(result.data).toBeNull();
		expect(result.error?.status).toBeNull();
		expect(result.error?.message).toBeTruthy();
	});

	it.each([
		page([item(7)], 2, 1), // Repeated page / duplicate ID.
		page([], 2, 0), // No progress.
		page([item(8)], 3, 1), // Changed total.
		page([item(8)], 2, 1, 3), // Changed concordance size.
		{ concsize: 0 }, // Empty response after a partial page.
	])("discards earlier pages when pagination fails: %j", async (secondPage) => {
		fetchMock.mockResolvedValueOnce(respond(page([item(7)], 2, 0)));
		fetchMock.mockResolvedValueOnce(respond(secondPage));
		const result = await requestTranscriptMatches("query");
		expect(result.data).toBeNull();
		expect(result.error).not.toBeNull();
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it("discards partial totals on HTTP failure", async () => {
		fetchMock.mockResolvedValueOnce(respond(page([item(7)], 2, 0)));
		fetchMock.mockResolvedValueOnce(
			new Response("failed", { status: 503, statusText: "Unavailable" }),
		);
		expect(await requestTranscriptMatches("query")).toEqual({
			data: null,
			error: { status: 503, message: "Unavailable" },
		});
	});

	it("handles network and JSON parsing failures", async () => {
		fetchMock.mockRejectedValueOnce(new Error("Network down"));
		expect((await requestTranscriptMatches("query")).error?.message).toBe("Network down");
		fetchMock.mockResolvedValueOnce(new Response("not JSON"));
		expect((await requestTranscriptMatches("query")).error).not.toBeNull();
	});

	it("bounds the entire lookup to 30 seconds including response body reads", async () => {
		vi.useFakeTimers();
		fetchMock.mockResolvedValueOnce(respond(page([item(7)], 2, 0)));
		const stalledResponse = new Response();
		vi.spyOn(stalledResponse, "json").mockImplementation(() => new Promise(() => {}));
		fetchMock.mockImplementationOnce(async () => {
			await new Promise((resolve) => setTimeout(resolve, 20_000));
			return stalledResponse;
		});
		const lookup = requestTranscriptMatches("query");
		await vi.advanceTimersByTimeAsync(29_999);
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(false);
		await vi.advanceTimersByTimeAsync(1);
		expect(await lookup).toEqual({
			data: null,
			error: { status: null, message: expect.stringContaining("timed out") },
		});
		expect(fetchMock.mock.calls[1]?.[1]?.signal?.aborted).toBe(true);
	});
});

describe("Corpus concordance transport", () => {
	it.each(["json", "xml"] as const)(
		"posts %s concordances using configured corpus and pagination",
		async (format) => {
			fetchMock.mockResolvedValue(new Response());
			const cql = '[lc="kirche"] within <doc id="transcript_181"/>';
			await searchRequest(cql, "3", "concordance", "doc.id,u.who", "25", format, "POST");
			const [url, init] = fetchMock.mock.calls[0]!;
			expect(url).toBe("https://noske.test/bonito/run.cgi/concordance");
			expect(init?.method).toBe("POST");
			expect(Object.fromEntries(init?.body as URLSearchParams)).toEqual({
				corpname: "configured-corpus",
				q: `q${cql}`,
				format,
				pagesize: "25",
				viewmode: "kwic",
				...(format === "json" ? { attrs: "word,phon,token_id", attr_allpos: "kw" } : {}),
				fromp: "3",
				structs: "doc,doc.id",
				refs: "doc.id,u.who",
			});
		},
	);

	it("retains GET transport for legacy callers", async () => {
		fetchMock.mockResolvedValue(new Response());
		await searchRequest('[lc="kirche"]', "1", "concordance", "", "50");
		const [url, init] = fetchMock.mock.calls[0]!;
		expect(init).toBeUndefined();
		const searchParams = new URL(url instanceof Request ? url.url : url).searchParams;
		expect(searchParams.get("q")).toBe('q[lc="kirche"]');
		expect(searchParams.get("attrs")).toBe("word,phon,token_id");
		expect(searchParams.get("attr_allpos")).toBe("kw");
	});

	it("sends HTTP Basic Auth headers on POST and GET when credentials are configured", async () => {
		vi.stubEnv("NOSKE_USERNAME", "corpus-user");
		vi.stubEnv("NOSKE_PASSWORD", "s3cr€t:pass");
		const expectedAuth = `Basic ${Buffer.from("corpus-user:s3cr€t:pass", "utf8").toString("base64")}`;

		fetchMock.mockResolvedValue(new Response());
		await searchRequest('[lc="kirche"]', "1", "concordance", "", "50", "json", "POST");
		await searchRequest('[lc="kirche"]', "1", "concordance", "", "50", "json", "GET");

		expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual({ Authorization: expectedAuth });
		expect(fetchMock.mock.calls[1]?.[1]?.headers).toEqual({ Authorization: expectedAuth });
	});

	it("sends HTTP Basic Auth headers on all paginated frequency requests", async () => {
		vi.stubEnv("NOSKE_USERNAME", "corpus-user");
		vi.stubEnv("NOSKE_PASSWORD", "secret-pass");
		const expectedAuth = `Basic ${Buffer.from("corpus-user:secret-pass", "utf8").toString("base64")}`;

		fetchMock.mockResolvedValueOnce(respond(page([item(1)], 2, 0, 2)));
		fetchMock.mockResolvedValueOnce(respond(page([item(2)], 2, 1, 2)));

		const result = await requestTranscriptMatches('[lc="kirche"]');
		expect(result.error).toBeNull();
		expect(result.data).toEqual(
			new Map([
				[1, 1],
				[2, 1],
			]),
		);
		expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual({ Authorization: expectedAuth });
		expect(fetchMock.mock.calls[1]?.[1]?.headers).toEqual({ Authorization: expectedAuth });
	});

	it("reports HTTP 401 when NoSketch Engine rejects credentials", async () => {
		vi.stubEnv("NOSKE_USERNAME", "corpus-user");
		vi.stubEnv("NOSKE_PASSWORD", "wrong-pass");
		fetchMock.mockResolvedValueOnce(
			new Response("Unauthorized", { status: 401, statusText: "Unauthorized" }),
		);

		expect(await requestTranscriptMatches('[lc="kirche"]')).toEqual({
			data: null,
			error: { status: 401, message: "Unauthorized" },
		});
	});

	it.each([
		["corpus-user", ""],
		["", "secret-pass"],
	])(
		"fails fast without calling fetch when credentials are incomplete (%s / %s)",
		async (username, password) => {
			vi.stubEnv("NOSKE_USERNAME", username);
			vi.stubEnv("NOSKE_PASSWORD", password);

			expect(() => getNoskeAuthHeaders()).toThrow(/NOSKE_USERNAME.*NOSKE_PASSWORD/);
			await expect(
				searchRequest('[lc="kirche"]', "1", "concordance", "", "50", "json", "POST"),
			).rejects.toThrow(/NOSKE_USERNAME.*NOSKE_PASSWORD/);

			const freqResult = await requestTranscriptMatches('[lc="kirche"]');
			expect(freqResult.data).toBeNull();
			expect(freqResult.error?.status).toBeNull();
			expect(freqResult.error?.message).toMatch(/NOSKE_USERNAME.*NOSKE_PASSWORD/);
			expect(fetchMock).not.toHaveBeenCalled();
		},
	);

	it("rejects usernames containing a colon without calling fetch", () => {
		vi.stubEnv("NOSKE_USERNAME", "bad:user");
		vi.stubEnv("NOSKE_PASSWORD", "secret-pass");

		expect(() => getNoskeAuthHeaders()).toThrow(/not allowed in HTTP Basic auth/);
		expect(fetchMock).not.toHaveBeenCalled();
	});
});

describe("Corpus info token count lookup", () => {
	it.each([
		["112345722", 112_345_722],
		[42_000, 42_000],
		["0", 0],
		[0, 0],
	])("parses whole-corpus tokencount=%j from corp_info", async (tokencount, expected) => {
		fetchMock.mockResolvedValueOnce(respond({ sizes: { tokencount } }));

		const result = await requestCorpusTokenCount();
		expect(result).toEqual({ data: expected, error: null });
		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0]!;
		expect(url).toBe(
			"https://noske.test/bonito/run.cgi/corp_info?corpname=configured-corpus&format=json",
		);
		expect(init?.headers).toBeUndefined();
		expect(init?.signal).toBeInstanceOf(AbortSignal);
	});

	it("normalizes NOSKE_INTERNAL_URL without trailing slash and sends Basic Auth headers", async () => {
		vi.stubEnv("NOSKE_INTERNAL_URL", "https://noske.test/bonito/run.cgi");
		vi.stubEnv("NOSKE_USERNAME", "corpus-user");
		vi.stubEnv("NOSKE_PASSWORD", "secret-pass");
		const expectedAuth = `Basic ${Buffer.from("corpus-user:secret-pass", "utf8").toString("base64")}`;

		fetchMock.mockResolvedValueOnce(respond({ sizes: { tokencount: "999" } }));

		const result = await requestCorpusTokenCount();
		expect(result).toEqual({ data: 999, error: null });
		const [url, init] = fetchMock.mock.calls[0]!;
		expect(url).toBe(
			"https://noske.test/bonito/run.cgi/corp_info?corpname=configured-corpus&format=json",
		);
		expect(init?.headers).toEqual({ Authorization: expectedAuth });
	});

	it("resolves subcorpus token counts by name or n when subcorpus is requested", async () => {
		fetchMock.mockResolvedValueOnce(
			respond({
				sizes: { tokencount: "1000000" },
				subcorpora: [
					{ n: "PP03", name: "PP03", tokens: 650_000 },
					{ n: "PP04", tokens: "250000" },
				],
			}),
		);

		const pp03 = await requestCorpusTokenCount({ subcorpus: "PP03" });
		expect(pp03).toEqual({ data: 650_000, error: null });
		expect(fetchMock.mock.calls[0]?.[0]).toBe(
			"https://noske.test/bonito/run.cgi/corp_info?corpname=configured-corpus&format=json&subcorpora=1",
		);

		fetchMock.mockResolvedValueOnce(
			respond({
				sizes: { tokencount: "1000000" },
				subcorpora: [{ n: "PP04", tokens: "250000" }],
			}),
		);
		expect(await requestCorpusTokenCount({ subcorpus: "PP04" })).toEqual({
			data: 250_000,
			error: null,
		});
	});

	it("returns null without error when the requested subcorpus is not defined", async () => {
		fetchMock.mockResolvedValueOnce(
			respond({
				sizes: { tokencount: "1000000" },
				subcorpora: [{ n: "PP03", tokens: 650_000 }],
			}),
		);

		expect(await requestCorpusTokenCount({ subcorpus: "PP02" })).toEqual({
			data: null,
			error: null,
		});
	});

	it.each([
		null,
		[],
		{},
		{ error: "Corpus not found" },
		{ sizes: {} },
		{ sizes: { tokencount: "-1" } },
		{ sizes: { tokencount: "12.5" } },
		{ sizes: { tokencount: "1,000" } },
		{ sizes: { tokencount: "9007199254740992" } },
		{ sizes: { tokencount: null } },
	])("rejects malformed corp_info responses: %j", async (body) => {
		fetchMock.mockResolvedValueOnce(respond(body));
		const result = await requestCorpusTokenCount();
		expect(result.data).toBeNull();
		expect(result.error?.status).toBeNull();
		expect(result.error?.message).toBeTruthy();
	});

	it.each([{ subcorpora: "bad" }, { subcorpora: [{ n: "PP03", tokens: "bad" }] }])(
		"rejects malformed subcorpora responses: %j",
		async (body) => {
			fetchMock.mockResolvedValueOnce(respond(body));
			const result = await requestCorpusTokenCount({ subcorpus: "PP03" });
			expect(result.data).toBeNull();
			expect(result.error?.status).toBeNull();
			expect(result.error?.message).toBeTruthy();
		},
	);

	it("reports HTTP errors, network errors, invalid JSON, and timeouts", async () => {
		fetchMock.mockResolvedValueOnce(
			new Response("Unauthorized", { status: 401, statusText: "Unauthorized" }),
		);
		expect(await requestCorpusTokenCount()).toEqual({
			data: null,
			error: { status: 401, message: "Unauthorized" },
		});

		fetchMock.mockRejectedValueOnce(new Error("Connection refused"));
		expect(await requestCorpusTokenCount()).toEqual({
			data: null,
			error: { status: null, message: "Connection refused" },
		});

		fetchMock.mockResolvedValueOnce(new Response("not-json"));
		expect((await requestCorpusTokenCount()).error).not.toBeNull();

		vi.useFakeTimers();
		fetchMock.mockImplementationOnce(() => new Promise(() => {}));
		const lookup = requestCorpusTokenCount({ timeoutMs: 5_000 });
		await vi.advanceTimersByTimeAsync(5_000);
		expect(await lookup).toEqual({
			data: null,
			error: { status: null, message: expect.stringContaining("timed out") },
		});
		expect(fetchMock.mock.calls.at(-1)?.[1]?.signal?.aborted).toBe(true);
	});
});
