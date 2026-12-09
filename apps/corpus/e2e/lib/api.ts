import { type APIRequestContext, expect, type Page, type Response } from "@playwright/test";

export const backendBaseUrl = process.env.NUXT_PUBLIC_API_BASE_URL ?? "http://localhost:5000";

export interface FilterItem {
	id: number;
	name: string | null;
	category: string;
}

export interface FiltersPayload {
	settings: Array<FilterItem>;
	projects: Array<FilterItem>;
	states: Array<{ id: number; name: string }>;
}

export interface PlaceItem {
	id: number;
	place_name: string | null;
	plz?: number | null;
	lat?: number | null;
	lon?: number | null;
}

export interface SearchTranscriptItem {
	instance_id: number;
	transcript_name: string | null;
	place_id?: number | null;
	place_name?: string | null;
	survey_type_id?: number | null;
	survey_type_name?: string | null;
	project_name?: string | null;
}

export interface SearchPayload {
	transcripts: Array<SearchTranscriptItem>;
	matchesByTranscript: Record<
		string,
		{
			transcript: SearchTranscriptItem | null;
			hitCount: number | null;
		}
	>;
	totalHits: number | null;
	transcriptMatchesComplete?: boolean;
	errors?: {
		transcriptMatches?: { status: number | null; message: string } | null;
	};
}

export interface HitsPayload {
	kwic: {
		Lines?: Array<{
			toknum?: number;
			Left?: Array<{ str?: string; strc?: string }>;
			Kwic?: Array<{ str?: string }>;
			Right?: Array<{ str?: string; strc?: string }>;
		}>;
		concsize?: number | null;
	} | null;
	matchesByTranscript: Record<
		string,
		{
			lines: Array<unknown>;
			xmlHits: Array<{ refs: string; content: string }>;
		}
	>;
	errors?: {
		kwic?: { status: number | null; message: string } | null;
		xml?: { status: number | null; message: string } | null;
	};
}

export interface PreviewPayload {
	unique_informant_ids: Array<number>;
	metadata: Array<{
		transcript_id: number;
		transcript_name: string | null;
		place_name: string | null;
		survey_type_name: string | null;
	}>;
	transcript_data: {
		events: Record<
			string,
			Array<{
				token_id: number;
				ortho: string;
				text_in_ortho: string;
				phon: string | null;
				start_time: string;
				end_time: string;
			}>
		>;
	};
}

export interface WaveformPayload {
	version: number;
	duration: number;
	channels: Array<Array<number>>;
}

export interface DetailFixture {
	id: number;
	preview: PreviewPayload;
}

export async function fetchBackendJson<T>(request: APIRequestContext, path: string): Promise<T> {
	const response = await request.get(`${backendBaseUrl}${path}`);
	expect(response.ok(), `Expected ${path} to succeed, got ${String(response.status())}`).toBe(true);
	return (await response.json()) as T;
}

export function waitForBackendGet(
	page: Page,
	pathname: string,
	predicate?: (url: URL) => boolean,
): Promise<Response> {
	const backendOrigin = new URL(backendBaseUrl).origin;
	return page.waitForResponse((response) => {
		if (response.request().method() !== "GET") return false;
		const parsed = new URL(response.url());
		if (parsed.origin !== backendOrigin || parsed.pathname !== pathname) {
			return false;
		}
		return predicate ? predicate(parsed) : true;
	});
}

export async function mockBackendJson(page: Page, path: string, json: unknown, status = 200) {
	const endpoint = new URL(path, backendBaseUrl);
	const params = Array.from(endpoint.searchParams);
	await page.route(
		(url) =>
			url.origin === endpoint.origin &&
			url.pathname === endpoint.pathname &&
			params.every(([key, value]) => url.searchParams.get(key) === value),
		async (route) => {
			const origin = route.request().headers()["origin"] ?? new URL(page.url()).origin;
			await route.fulfill({
				status,
				json,
				headers: {
					"access-control-allow-origin": origin,
					"access-control-allow-credentials": "true",
				},
			});
		},
	);
}

export async function resolveDetailFixture(
	request: APIRequestContext,
	{ requiresAudio = false } = {},
): Promise<DetailFixture> {
	const search = await fetchBackendJson<SearchPayload>(request, "/corpus/search/2?has_bkms=false");

	for (const candidate of search.transcripts.slice(0, 30)) {
		const id = candidate.instance_id;
		const previewRes = await request.get(`${backendBaseUrl}/corpus/preview/${String(id)}`);
		if (!previewRes.ok()) continue;

		const preview = (await previewRes.json()) as PreviewPayload;
		if (preview.unique_informant_ids.length === 0) continue;
		if (!requiresAudio) return { id, preview };

		const [waveRes, audioRes] = await Promise.all([
			request.get(`${backendBaseUrl}/audio/waveform/${String(id)}`),
			request.head(`${backendBaseUrl}/audio/stream/${String(id)}`),
		]);

		if (waveRes.ok() && audioRes.ok()) return { id, preview };
	}

	throw new Error(
		requiresAudio
			? "Expected a transcript with preview data, waveform, and streamable audio"
			: "Expected a transcript preview with at least one speaker",
	);
}
