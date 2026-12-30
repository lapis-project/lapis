import { articleSortKey, type ArticleSummary } from "#shared/utils/articles";

interface ArticleResult {
	title?: string;
	lemma?: string;
	xmlUrl?: string;
	status?: string;
	compositum?: string[];
	references?: { text: string }[];
}

interface ArticlePage {
	page: { totalElements: string | number; totalPages: string | number };
	results: ArticleResult | ArticleResult[] | null;
}

const collator = new Intl.Collator("de");

export async function fetchArticles(url: string, initial = "", filter = "all") {
	const status =
		filter === "retro"
			? "retro"
			: filter === "current"
				? "finished,proofed"
				: "finished,proofed,retro";
	const articles: ArticleSummary[] = [];
	const keys = new Map<string, string>();
	let pages = 1;
	let count = 0;
	for (let pageNr = 1; pageNr <= pages; pageNr++) {
		const response = await $fetch<ArticlePage>(url, {
			query: { status, initial: initial || undefined, pageSize: 10000, pageNr },
			timeout: 45_000,
			retry: 0,
		});
		if (pageNr === 1) {
			count = Number(response.page.totalElements);
			pages = Number(response.page.totalPages);
			if (!Number.isSafeInteger(count) || count < 0 || !Number.isSafeInteger(pages) || pages < 0) {
				throw new Error("Invalid WBÖ article catalogue pagination");
			}
		}

		const results = Array.isArray(response.results) ? response.results : [response.results];
		for (const item of results) {
			const title = item?.title?.trim();
			const match = item?.xmlUrl?.match(/\/articles\/([^/]+)\.xml((?:%23|#)[^/]+)?$/u);
			if (!title || !match || !item) continue;
			const id = decodeURIComponent(match[1] + (match[2] ?? ""));
			const key = articleSortKey(title) || title;
			keys.set(id, key);
			articles.push({
				id,
				title,
				lemma: item.lemma?.trim().normalize("NFC") || title,
				retro: item.status === "retro" || id.includes("#"),
				initials: key.slice(0, 1).toUpperCase() + key.slice(1, 2).toLowerCase(),
				compounds: item.compositum ?? [],
				references: item.references?.map(({ text }) => text) ?? [],
			});
		}
	}
	articles.sort((a, b) => collator.compare(keys.get(a.id) ?? a.title, keys.get(b.id) ?? b.title));
	return { articles, count };
}

// The homepage, index and neighbouring headwords share the same multi-page request.
export const articleCatalogue = defineCachedFunction((url: string) => fetchArticles(url), {
	name: "wboe-articles",
	maxAge: 6 * 60 * 60,
});
