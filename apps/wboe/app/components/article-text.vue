<script lang="ts" setup>
import type { VNodeChild } from "vue";

import { ArticleHelp, NuxtLink, UIcon } from "#components";
import type { ArticlePart } from "#shared/types/article";
import { articlePath } from "#shared/utils/articles";

const props = defineProps<{ parts: ArticlePart[] }>();
const localePath = useLocalePath();
const { t } = useI18n();

// Only create known elements and attributes. Text and TEI attributes are
// untrusted, even when they came from the dictionary service.
function render(part: ArticlePart): VNodeChild {
	if (typeof part === "string") return part;
	const { id, style, link, help, children } = part;
	const content = () => children.map(render);
	if (link) {
		const { type, value } = link;
		if (type === "bibliography")
			return h(
				ArticleHelp,
				{ topic: "bibliographie", reference: value, label: t("ArticlesPage.bibliography") },
				content,
			);
		if (type === "anchor")
			return h("a", { href: "#tei-" + value, class: "hover:underline" }, content());
		const to =
			type === "article"
				? localePath(articlePath(value))
				: {
						path: localePath("/db"),
						query:
							type === "place"
								? { q: `Sigle1,${value},`, fuzzy: "false" }
								: { type: "collection", collection_ids: value },
					};
		const title =
			type === "place"
				? t("ArticlesPage.place", { value })
				: type === "collection"
					? t("ArticlesPage.collection", { value })
					: undefined;
		return h(
			NuxtLink,
			{
				to,
				prefetch: false,
				title,
				"aria-label": children.length ? undefined : title,
				class: [
					"hover:underline underline-offset-2",
					type === "place" && "text-muted",
					type === "collection" && "text-primary",
				],
			},
			() =>
				children.length
					? content()
					: h(UIcon, {
							name: "i-lucide-database",
							class: "size-3.5 align-middle text-muted print:hidden",
						}),
		);
	}
	if (style === "break") return h("br");
	const nodes = content();
	if (help)
		nodes.unshift(
			h(ArticleHelp, { topic: help, class: "float-right", label: t("ArticlesPage.help") }),
		);
	return h("span", { class: style, id: id ? "tei-" + id : undefined }, nodes);
}

const Content = () => props.parts.map(render);
</script>

<template>
	<div class="tei-text"><Content /></div>
</template>
