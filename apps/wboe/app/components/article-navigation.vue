<script setup lang="ts">
import { articlePath } from "#shared/utils/articles";

const props = defineProps<{ filename: string }>();
const { t } = useI18n();
const localePath = useLocalePath();
const {
	data: neighbours,
	status,
	refresh,
} = useLazyFetch("/api/article-navigation", {
	query: { filename: props.filename },
	server: false,
	retry: 0,
});
const term = ref("");
const query = refDebounced(term, 180);
const { data: matches, status: matchStatus } = useLazyAsyncData(
	"article-suggestions",
	(_app, { signal }) =>
		query.value.trim()
			? $fetch("/api/article-navigation", { query: { q: query.value }, signal, retry: 0 })
			: Promise.resolve([]),
	{ watch: [query], server: false },
);
const suggestions = computed(() => {
	const items = query.value.trim() ? matches.value : neighbours.value;
	return (
		items?.map(({ id, lemma, title, compounds, references }) => {
			const description = [
				compounds.length && t("ArticlesPage.compounds") + " " + compounds.slice(0, 4).join(" · "),
				references.length &&
					t("ArticlesPage.references") + " " + references.slice(0, 4).join(" · "),
			]
				.filter(Boolean)
				.join(" • ");
			return { label: lemma, id, title, description };
		}) ?? []
	);
});
const strip = useTemplateRef("strip");
useResizeObserver(strip, () => {
	if (!strip.value) return;
	const current = strip.value.querySelector<HTMLElement>('[aria-current="page"]');
	if (current)
		strip.value.scrollLeft =
			current.offsetLeft - (strip.value.clientWidth - current.clientWidth) / 2;
});
function scroll(direction: number) {
	if (strip.value)
		strip.value.scrollBy({ left: direction * strip.value.clientWidth * 0.8, behavior: "smooth" });
}
</script>

<template>
	<nav :aria-label="t('ArticlesPage.title')" class="mb-5 space-y-4 print:hidden">
		<div class="flex items-center gap-2">
			<UTooltip :text="t('ArticlesPage.title')">
				<UButton
					icon="i-lucide-list"
					:aria-label="t('ArticlesPage.title')"
					color="neutral"
					variant="outline"
					size="xl"
					:to="localePath('/articles')"
				/>
			</UTooltip>
			<UInputMenu
				v-model:search-term="term"
				:items="suggestions"
				value-key="id"
				:aria-label="t('ArticlesPage.search')"
				:placeholder="t('ArticlesPage.search')"
				:loading="status === 'idle' || status === 'pending' || matchStatus === 'pending'"
				ignore-filter
				class="article-font flex-1 min-w-0"
				size="xl"
				icon="i-lucide-search"
				@update:model-value="(id) => id && navigateTo(localePath(articlePath(id)))"
			>
				<template #item-label="{ item }"
					>{{ item.label }}
					<span v-if="item.title !== item.label" class="ml-2 text-muted">{{
						item.title
					}}</span></template
				>
				<template #empty>{{
					t(
						matchStatus === "pending"
							? "ArticlesPage.loading"
							: matchStatus === "error"
								? "ArticlesPage.loadError"
								: "ArticlesPage.empty",
					)
				}}</template>
			</UInputMenu>
		</div>
		<UAlert
			v-if="status === 'error'"
			color="warning"
			:title="t('ArticlesPage.loadError')"
			:actions="[{ label: t('ArticlesPage.retry'), onClick: () => refresh() }]"
		/>
		<div v-else-if="neighbours?.length" class="flex items-center gap-2">
			<UButton
				icon="i-lucide-chevron-left"
				:aria-label="t('ArticlesPage.previous')"
				color="neutral"
				variant="outline"
				class="rounded-full"
				@click="scroll(-1)"
			/>
			<div
				ref="strip"
				class="article-font relative flex flex-1 overflow-x-auto [scrollbar-width:none]"
			>
				<NuxtLink
					v-for="entry in neighbours"
					:key="entry.id"
					:to="localePath(articlePath(entry.id))"
					class="flex min-w-1/2 shrink-0 items-center justify-center px-2 sm:min-w-1/3 lg:min-w-1/5"
					no-prefetch
				>
					<span
						class="rounded px-3 py-1.5 text-sm uppercase tracking-widest hover:bg-elevated"
						:class="{ 'bg-accented font-bold': entry.id === filename }"
						>{{ entry.title }}</span
					>
				</NuxtLink>
			</div>
			<UButton
				icon="i-lucide-chevron-right"
				:aria-label="t('ArticlesPage.next')"
				color="neutral"
				variant="outline"
				class="rounded-full"
				@click="scroll(1)"
			/>
		</div>
		<USkeleton v-else class="h-9 w-full" />
	</nav>
</template>
