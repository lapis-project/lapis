import { getNoskeAuthHeaders } from "@/search/auth.ts";
import type { NoSketchError } from "@/search/transcriptMatches.ts";

export type CorpusTokenCountResult = {
	data: number | null;
	error: NoSketchError | null;
};

type CorpInfoSubcorpus = {
	n?: unknown;
	name?: unknown;
	tokens?: unknown;
};

type CorpInfoResponse = {
	error?: string;
	sizes?: {
		tokencount?: unknown;
	};
	subcorpora?: Array<CorpInfoSubcorpus>;
};

const DEFAULT_CORP_INFO_TIMEOUT_MS = 10_000;

const parseNonNegativeInteger = (value: unknown): number | null => {
	if (typeof value === "number") {
		return Number.isSafeInteger(value) && value >= 0 ? value : null;
	}
	if (typeof value === "string") {
		const trimmed = value.trim();
		if (!/^\d+$/.test(trimmed)) {
			return null;
		}
		const parsed = Number(trimmed);
		return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
	}
	return null;
};

/** Fetch total token count from NoSketch Engine's `corp_info` endpoint. */
export async function requestCorpusTokenCount(options?: {
	subcorpus?: string;
	timeoutMs?: number;
}): Promise<CorpusTokenCountResult> {
	const controller = new AbortController();
	const timeoutMs = options?.timeoutMs ?? DEFAULT_CORP_INFO_TIMEOUT_MS;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_resolve, reject) => {
		timer = setTimeout(() => {
			reject(new Error("NoSketch corpus info lookup timed out"));
			controller.abort();
		}, timeoutMs);
	});

	const fetchInfo = async (): Promise<CorpusTokenCountResult> => {
		const baseUrl = process.env.NOSKE_INTERNAL_URL ?? "http://localhost:8080/bonito/run.cgi/";
		const normalizedBaseUrl = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
		const corpus = process.env.NOSKE_CORPUS_NAME ?? "dioedbcorpus";
		const headers = getNoskeAuthHeaders();

		const params = new URLSearchParams({
			corpname: corpus,
			format: "json",
		});
		if (options?.subcorpus) {
			params.set("subcorpora", "1");
		}

		controller.signal.throwIfAborted();
		const response = await fetch(`${normalizedBaseUrl}corp_info?${params.toString()}`, {
			signal: controller.signal,
			...(headers ? { headers } : {}),
		});
		if (!response.ok) {
			return {
				data: null,
				error: {
					status: response.status,
					message: response.statusText || "NoSketch corpus info request failed",
				},
			};
		}

		const data = (await response.json()) as CorpInfoResponse | null;
		if (!data || typeof data !== "object" || Array.isArray(data) || data.error) {
			throw new Error(data?.error || "Invalid NoSketch corpus info response");
		}

		if (options?.subcorpus) {
			if (data.subcorpora !== undefined && !Array.isArray(data.subcorpora)) {
				throw new Error("Invalid NoSketch subcorpora response");
			}
			const subcorpus = data.subcorpora?.find(
				(entry) =>
					entry !== null &&
					typeof entry === "object" &&
					(entry.name === options.subcorpus || entry.n === options.subcorpus),
			);
			if (!subcorpus) {
				return { data: null, error: null };
			}
			const subcorpusTokens = parseNonNegativeInteger(subcorpus.tokens);
			if (subcorpusTokens === null) {
				throw new Error("Invalid NoSketch subcorpus token count");
			}
			return { data: subcorpusTokens, error: null };
		}

		const tokenCount = parseNonNegativeInteger(data.sizes?.tokencount);
		if (tokenCount === null) {
			throw new Error("Invalid NoSketch corpus token count");
		}
		return { data: tokenCount, error: null };
	};

	try {
		return await Promise.race([fetchInfo(), timeout]);
	} catch (error) {
		return {
			data: null,
			error: {
				status: null,
				message: error instanceof Error ? error.message : "NoSketch corpus info request failed",
			},
		};
	} finally {
		clearTimeout(timer);
	}
}
