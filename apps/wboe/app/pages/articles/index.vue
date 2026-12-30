<script setup lang="ts">
import { articlePath } from "#shared/utils/articles";

const { t, n } = useI18n();
const localePath = useLocalePath();
const router = useRouter();
const route = useRoute();
useSeoMeta({ title: () => t("ArticlesPage.title") });

const filters = computed(() =>
	["retro", "current", "all"].map((value) => ({ value, label: t(`ArticlesPage.${value}`) })),
);
const filter = computed(() =>
	route.query.filter === "current" || route.query.filter === "retro" ? route.query.filter : "all",
);
const term = computed(() => (typeof route.query.q === "string" ? route.query.q.slice(0, 200) : ""));
const draft = ref(term.value);
function updateQuery(q: string, type: string, letter?: string) {
	void router.replace({
		query: { q: q || undefined, filter: type === "all" ? undefined : type, letter },
	});
}
watch(term, (value) => {
	draft.value = value;
});
watchDebounced(
	draft,
	(value) => {
		if (value.trim() !== term.value) updateQuery(value.trim(), filter.value);
	},
	{ debounce: 400 },
);

const { data, status, error, refresh } = useLazyFetch("/api/articles", {
	server: false,
	retry: 0,
	query: { initial: term, filter },
});
const loading = computed(() => status.value === "pending" || status.value === "idle");
const articles = computed(() => data.value ?? []);
const groups = computed(() => {
	const groups = new Map<string, typeof articles.value>();
	for (const item of articles.value) {
		const group = groups.get(item.initials);
		if (group) group.push(item);
		else groups.set(item.initials, [item]);
	}
	return Array.from(groups, ([initials, items]) => ({ initials, items })).toSorted((a, b) =>
		a.initials.localeCompare(b.initials, "de"),
	);
});
const letters = computed(() => {
	const counts = new Map<string, number>();
	for (const { initials, items } of groups.value) {
		const letter = initials.charAt(0);
		counts.set(letter, (counts.get(letter) ?? 0) + items.length);
	}
	return [
		{ value: "all", label: t("ArticlesPage.anyLetter"), count: articles.value.length },
		...Array.from(counts, ([value, count]) => ({ value, label: value, count })),
	];
});
const selected = computed(
	() => letters.value.find(({ value }) => value === route.query.letter)?.value ?? "all",
);
const filteredGroups = computed(() =>
	groups.value.filter(
		(group) => selected.value === "all" || group.initials.startsWith(selected.value),
	),
);
const visible = ref(3);
watch(filteredGroups, () => {
	visible.value = 3;
});
const controls = useTemplateRef("controls");
const { height } = useElementSize(controls, undefined, { box: "border-box" });
const sentinel = useTemplateRef("sentinel");
useIntersectionObserver(
	sentinel,
	([entry]) => {
		if (entry?.isIntersecting) visible.value += 3;
	},
	{ rootMargin: "300px" },
);
</script>

<template>
	<UContainer class="max-w-6xl py-6 sm:py-10">
		<h1 class="sr-only">{{ t("ArticlesPage.title") }}</h1>
		<div
			ref="controls"
			class="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-lg bg-default p-2 shadow-sm ring ring-default"
		>
			<UInput
				v-model="draft"
				class="min-w-0 flex-1"
				:aria-label="t('ArticlesPage.search')"
				:placeholder="t('ArticlesPage.search')"
				size="xl"
				variant="none"
				icon="i-lucide-search"
				:loading="loading"
				:maxlength="200"
				data-test="articles-search"
			>
				<template v-if="draft" #trailing>
					<UButton
						:aria-label="t('ArticlesPage.clear')"
						icon="i-lucide-x"
						variant="link"
						color="neutral"
						@click="draft = ''"
					/>
				</template>
			</UInput>
			<div
				class="order-last flex w-full items-center gap-1 border-default sm:justify-center lg:order-none lg:w-auto lg:border-l lg:pl-2"
				role="group"
				:aria-label="t('ArticlesPage.filter')"
				data-test="article-search-radio"
			>
				<UButton
					v-for="item in filters"
					:key="item.value"
					:data-test="'filter-' + item.value"
					:aria-label="item.label"
					:aria-pressed="item.value === filter"
					class="flex-1 justify-center sm:flex-none"
					:variant="item.value === filter ? 'soft' : 'ghost'"
					:color="item.value === filter ? 'primary' : 'neutral'"
					@click="updateQuery(draft.trim(), item.value)"
				>
					<span class="sm:hidden">{{ t(`ArticlesPage.${item.value}Short`) }}</span>
					<span class="hidden sm:inline">{{ item.label }}</span>
				</UButton>
			</div>
			<ArticleHelp topic="wboe-artikel" :label="t('ArticlesPage.title')" />
		</div>
		<div class="my-5 flex flex-wrap items-center justify-center gap-3 text-sm">
			<ArticleHelp topic="vorwort" :label="t('ArticlesPage.preface')" text-link />
			<span class="text-dimmed" aria-hidden="true">|</span>
			<ArticleHelp topic="autorinnen-und-autoren" :label="t('ArticlesPage.authors')" text-link />
		</div>
		<div v-if="loading" class="space-y-5" role="status">
			<span class="sr-only">{{ t("ArticlesPage.loading") }}</span>
			<USkeleton class="h-10 w-full" />
			<USkeleton v-for="i in 8" :key="i" class="h-6 w-40" />
		</div>
		<UAlert
			v-else-if="error"
			color="warning"
			:title="t('ArticlesPage.loadError')"
			:actions="[{ label: t('ArticlesPage.retry'), onClick: () => refresh() }]"
		/>
		<p v-else-if="!articles.length" class="py-8 text-center text-muted" role="status">
			{{ t("ArticlesPage.empty") }}
		</p>
		<template v-else>
			<div class="overflow-x-auto">
				<UTabs
					:model-value="selected"
					:content="false"
					:items="letters"
					variant="link"
					class="min-w-max"
					:ui="{ trigger: 'px-3' }"
					data-test="letter-group-tabs"
					@update:model-value="
						updateQuery(term, filter, $event === 'all' ? undefined : String($event))
					"
				>
					<template #default="{ item }"
						><span :data-test="'letter-group-' + item.label"
							>{{ item.label }} <small>({{ n(item.count) }})</small></span
						></template
					>
				</UTabs>
			</div>
			<section
				v-for="group in filteredGroups.slice(0, visible)"
				:key="group.initials"
				class="article-font"
				lang="de"
			>
				<h2
					:style="{ top: height + 'px' }"
					class="sticky border-b border-default bg-default px-4 py-3 font-bold text-muted"
				>
					{{ group.initials }}
				</h2>
				<ul>
					<li v-for="article in group.items" :key="article.id">
						<NuxtLink
							class="flex min-h-12 items-center gap-4 rounded-md px-4 py-2 hover:bg-elevated focus-visible:bg-elevated"
							:to="localePath(articlePath(article.id))"
							no-prefetch
						>
							<span>{{ article.title }}</span>
							<span v-if="article.hits" class="truncate text-sm text-muted">{{
								article.hits
							}}</span>
							<UTooltip v-if="article.retro" :text="t('ArticlesPage.retroItem')">
								<UIcon
									name="i-lucide-book-open"
									class="ml-auto size-5 shrink-0 text-muted"
									role="img"
									:aria-label="t('ArticlesPage.retroItem')"
								/>
							</UTooltip>
						</NuxtLink>
					</li>
				</ul>
			</section>
			<div
				v-if="visible < filteredGroups.length"
				:key="visible"
				ref="sentinel"
				class="py-4 text-center"
			>
				<UButton variant="ghost" :label="t('ArticlesPage.more')" @click="visible += 3" />
			</div>
		</template>
	</UContainer>
</template>
