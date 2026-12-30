import { parseArticle } from "../../articles/parse";

export default defineEventHandler(async (event) => {
	const { wboeArticlesApiUrl } = useRuntimeConfig(event);
	const id = getRouterParam(event, "filename", { decode: true }) ?? "";
	if (!/^[\p{L}\p{M}\d_., ()-]{1,200}(?:#[\p{L}\p{M}\d_., ()-]{1,200})?$/u.test(id)) {
		throw createError({ statusCode: 400, statusMessage: "Invalid WBÖ filename" });
	}
	if (!wboeArticlesApiUrl)
		throw createError({ statusCode: 503, statusMessage: "WBÖ article service unavailable" });
	const [file, fragment] = id.split("#");
	const filename = `${file}.xml${fragment ? "#" + fragment : ""}`;
	const url = `${wboeArticlesApiUrl.replace(/\/$/u, "")}/${encodeURIComponent(filename)}`;
	try {
		const xml = await $fetch<string>(url, {
			headers: { Accept: "application/xml" },
			responseType: "text",
			timeout: 20_000,
			retry: 0,
		});
		const article = parseArticle(xml, Boolean(fragment));
		return { article };
	} catch (cause) {
		const missing = (cause as { statusCode?: number }).statusCode === 404;
		throw createError({
			statusCode: missing ? 404 : 502,
			statusMessage: missing ? "Article not found" : "Cannot load WBÖ article",
			cause,
		});
	}
});
