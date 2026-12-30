import { DomUtils, parseDocument } from "htmlparser2";

const loadHelp = defineCachedFunction(
	async (baseUrl: string, topic: string) => {
		const path =
			topic === "bibliographie"
				? "materialien/bibliographie"
				: topic === "vorwort" || topic === "autorinnen-und-autoren"
					? "wboe-artikelstruktur/" + topic
					: topic === "wboe-artikel"
						? topic
						: "wboe-artikel/" + topic;
		const url = `${baseUrl.replace(/\/+$/u, "")}/${path}/`;
		const html = await $fetch<string>(url, { responseType: "text", timeout: 10_000, retry: 0 });
		const content = DomUtils.getElementById("content", parseDocument(html));
		if (!content) throw createError({ statusCode: 502, statusMessage: "No article help found" });

		// Retain the editorial content without including CMS markup or scripts.
		const paragraphs = DomUtils.findAll(
			(node) => ["p", "li", "h2", "h3", "h4"].includes(node.name),
			content.children,
		)
			.map((node) => ({
				id: node.attribs.id,
				heading: node.name.startsWith("h"),
				text: DomUtils.textContent(node).trim(),
			}))
			.filter((item) => item.text);
		return { url, paragraphs };
	},
	{ name: "wboe-help", maxAge: 86400 },
);

export default defineEventHandler(async (event) => {
	const { topic, reference } = getQuery(event);
	if (typeof topic !== "string" || !/^[a-z-]{1,60}$/u.test(topic)) {
		throw createError({ statusCode: 400, statusMessage: "Invalid help topic" });
	}
	const { wboeCmsBaseUrl } = useRuntimeConfig(event);
	if (!wboeCmsBaseUrl) {
		throw createError({ statusCode: 503, statusMessage: "WBÖ article help unavailable" });
	}
	const { url, paragraphs } = await loadHelp(wboeCmsBaseUrl, topic);
	return {
		url: reference
			? url + "#" + encodeURIComponent(String(reference))
			: url.replace(/-short\/$/u, "/"),
		paragraphs: reference ? paragraphs.filter(({ id }) => id === reference) : paragraphs,
	};
});
