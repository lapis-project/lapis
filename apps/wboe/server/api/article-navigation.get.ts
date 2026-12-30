import { articleMatches, articleSearchKey, type ArticleSummary } from "#shared/utils/articles";

export default defineEventHandler(async (event) => {
	const { wboeArticlesApiUrl } = useRuntimeConfig(event);
	const { filename, q } = getQuery(event);
	if (!wboeArticlesApiUrl)
		throw createError({ statusCode: 503, statusMessage: "WBÖ article service unavailable" });
	const { articles } = await articleCatalogue(wboeArticlesApiUrl);
	const key = typeof q === "string" ? articleSearchKey(q.slice(0, 200)) : "";
	setResponseHeader(event, "Cache-Control", "public, max-age=300");
	if (!key) {
		const index = articles.findIndex(({ id }) => id === filename);
		const start = Math.max(0, Math.min(index - 26, articles.length - 53));
		return articles.slice(start, start + 53);
	}

	// Limit the menu, but always put headword matches ahead of compounds.
	const primary: ArticleSummary[] = [];
	const secondary: ArticleSummary[] = [];
	for (const item of articles) {
		const { lemmas, compounds, references } = articleMatches(item, key);
		const headword = articleSearchKey(item.title);
		if (!lemmas.length && !headword.includes(key) && !compounds.length && !references.length)
			continue;
		const group =
			headword.startsWith(key) || articleSearchKey(item.lemma).startsWith(key)
				? primary
				: secondary;
		if (group.length < 60) group.push({ ...item, compounds, references });
		if (primary.length === 60) break;
	}
	return [...primary, ...secondary].slice(0, 60);
});
