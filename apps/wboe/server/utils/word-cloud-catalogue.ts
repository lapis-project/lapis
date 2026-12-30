import { fallbackArticleCount, fallbackWordCloudEntries } from "../data/word-cloud-entries";

const refreshInterval = 6 * 60 * 60 * 1000;
const retryInterval = 5 * 60 * 1000;

let catalogue = {
	entries: fallbackWordCloudEntries,
	count: fallbackArticleCount,
};
let refreshAfter = 0;

async function loadCatalogue(url: string) {
	const { articles, count } = await articleCatalogue(url);
	const entries = new Map<string, string>();
	for (const { lemma, id } of articles) {
		if (/^[\p{L}][\p{L}\p{M} -]{1,23}$/u.test(lemma) && !entries.has(lemma)) {
			entries.set(lemma, encodeURIComponent(id));
		}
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
