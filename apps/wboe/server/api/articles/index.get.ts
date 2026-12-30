import { articleMatches, articleSearchKey } from "#shared/utils/articles";

export default defineEventHandler(async (event) => {
	const { wboeArticlesApiUrl } = useRuntimeConfig(event);
	const { initial, filter } = getQuery(event);
	if (!wboeArticlesApiUrl) {
		throw createError({ statusCode: 503, statusMessage: "WBÖ article service unavailable" });
	}
	const term = typeof initial === "string" ? initial.trim().slice(0, 200) : "";
	const key = articleSearchKey(term);
	try {
		const { articles } = term
			? await fetchArticles(wboeArticlesApiUrl, term, typeof filter === "string" ? filter : "all")
			: await articleCatalogue(wboeArticlesApiUrl);
		setResponseHeader(event, "Cache-Control", "public, max-age=300");
		return articles
			.filter(({ retro }) => (filter === "current" ? !retro : filter === "retro" ? retro : true))
			.map((article) => {
				const { id, title, initials, retro } = article;
				const { lemmas, compounds, references } = key
					? articleMatches(article, key)
					: { lemmas: [], compounds: [], references: [] };
				const hits = [...lemmas, ...compounds, ...references];
				return {
					id,
					title,
					initials,
					retro,
					hits: hits.length
						? hits.slice(0, 3).join(" • ") + (hits.length > 3 ? " …" : "")
						: undefined,
				};
			});
	} catch (cause) {
		throw createError({ statusCode: 502, statusMessage: "Cannot load WBÖ articles", cause });
	}
});
