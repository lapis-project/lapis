import { getWordCloudCatalogue, refreshWordCloudCatalogue } from "../utils/word-cloud-catalogue";
import { layoutWordCloud } from "../utils/word-cloud-layout";

export default defineEventHandler((event) => {
	const { wboeArticlesApiUrl } = useRuntimeConfig(event);
	if (wboeArticlesApiUrl && !import.meta.prerender) {
		const refresh = refreshWordCloudCatalogue(wboeArticlesApiUrl);
		if (refresh) event.waitUntil(refresh);
	}

	setResponseHeader(event, "Cache-Control", "no-store");
	const { entries, count } = getWordCloudCatalogue();
	const remaining = [...entries];
	const words = Array.from({ length: Math.min(25, remaining.length) }, () => {
		const [entry] = remaining.splice(Math.floor(Math.random() * remaining.length), 1);
		return entry;
	}).filter((entry) => entry !== undefined);

	return { count, words: layoutWordCloud(words) };
});
