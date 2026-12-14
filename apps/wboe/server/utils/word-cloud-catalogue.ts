import { fallbackArticleCount, fallbackWordCloudEntries } from "../data/word-cloud-entries";

interface ArticlePage {
	page: { totalElements: string | number; totalPages: string | number };
	results: ArticleResult | ArticleResult[];
}

interface ArticleResult {
	lemma?: string;
	xmlUrl?: string;
}

const refreshInterval = 6 * 60 * 60 * 1000;
const retryInterval = 5 * 60 * 1000;

let catalogue = {
	entries: fallbackWordCloudEntries,
	count: fallbackArticleCount,
};
let refreshAfter = 0;

function fetchArticlePage(url: string, pageNr: number) {
	return $fetch<ArticlePage>(url, {
		query: { status: "finished,proofed,retro", pageSize: 6000, pageNr },
		timeout: 45_000,
		retry: 0,
	});
}

function addHeadwords(entries: Map<string, string>, page: ArticlePage) {
	const articles = Array.isArray(page.results) ? page.results : [page.results];
	for (const article of articles) {
		const lemma = article.lemma?.trim().normalize("NFC");
		if (!lemma || !/^[\p{L}][\p{L}\p{M} -]{1,23}$/u.test(lemma) || !article.xmlUrl) continue;
		if (!URL.canParse(article.xmlUrl)) continue;

		const pathname = new URL(article.xmlUrl).pathname;
		const match = /\/articles\/([^/]+)\.xml(%23[^/]+)?$/u.exec(pathname);
		if (match && !entries.has(lemma)) entries.set(lemma, `${match[1]}${match[2] ?? ""}`);
	}
}

async function loadCatalogue(url: string) {
	const first = await fetchArticlePage(url, 1);
	const count = Number(first.page.totalElements);
	const pages = Number(first.page.totalPages);
	if (!Number.isSafeInteger(count) || count < 1 || !Number.isSafeInteger(pages) || pages < 1) {
		throw new Error("Invalid WBÖ article catalogue pagination");
	}

	const entries = new Map<string, string>();
	addHeadwords(entries, first);
	for (let page = 2; page <= pages; page++) {
		addHeadwords(entries, await fetchArticlePage(url, page));
	}
	if (entries.size < 25) throw new Error("WBÖ article catalogue contains too few usable headwords");

	return { entries: Array.from(entries), count };
}

export function getWordCloudCatalogue() {
	return catalogue;
}

export function refreshWordCloudCatalogue(url: string) {
	if (Date.now() < refreshAfter) return undefined;

	// Keep serving the last good catalogue and allow only one refresh at a time.
	refreshAfter = Number.POSITIVE_INFINITY;
	return loadCatalogue(url).then(
		(updated) => {
			catalogue = updated;
			refreshAfter = Date.now() + refreshInterval;
		},
		(error: unknown) => {
			refreshAfter = Date.now() + retryInterval;
			console.warn("Unable to refresh the WBÖ word cloud catalogue", error);
		},
	);
}
