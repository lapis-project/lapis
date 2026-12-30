<script setup lang="ts">
import type { DictionaryArticle, SectionName } from "#shared/types/article";

definePageMeta({ key: (route) => route.path });
const { t } = useI18n();
const localePath = useLocalePath();
const filename = String(useRoute().params.filename);
const { data, error, refresh, status } = await useFetch<{ article: DictionaryArticle | null }>(
	`/api/articles/${encodeURIComponent(filename)}`,
);
const article = computed(() => data.value?.article);
const title = computed(
	() => article.value?.lemmas.map(({ title }) => title).join(", ") || filename,
);
const retro = computed(() => article.value?.kind === "retro");
const expanded = ref<SectionName[]>(["bedeutung"]);
const all = computed(() => article.value?.sections.map(({ name }) => name) ?? []);
const allOpen = computed(() => all.value.every((name) => expanded.value.includes(name)));
function toggle(name: SectionName, open: boolean) {
	expanded.value = open ? [...expanded.value, name] : expanded.value.filter((key) => key !== name);
}
function printArticle() {
	const previous = document.title;
	document.title = "wboe_" + title.value;
	window.print();
	document.title = previous;
}
useSeoMeta({ title: () => title.value + " – " + t("ArticlesPage.title") });
if (import.meta.server && error.value) setResponseStatus(error.value.statusCode ?? 502);
</script>

<template>
	<UContainer class="max-w-6xl py-6 sm:py-10">
		<ArticleNavigation :filename="filename" />
		<UAlert
			v-if="error"
			:title="t(error.statusCode === 404 ? 'ArticlesPage.missing' : 'ArticlesPage.articleError')"
			color="warning"
			:actions="[{ label: t('ArticlesPage.retry'), onClick: () => refresh() }]"
		/>
		<USkeleton v-else-if="status === 'pending'" class="h-52 w-full" />
		<p v-else-if="!article" class="py-12 text-center text-muted">
			{{ t("ArticlesPage.unavailable", { filename }) }}
		</p>
		<article v-else class="article-font wrap-anywhere">
			<div class="flex items-center justify-between gap-2">
				<h1 lang="de" class="text-[2.5rem] leading-tight text-highlighted">
					<template v-for="(lemma, i) in article.lemmas" :key="i">
						<span v-if="i">, </span>
						<NuxtLink
							v-if="lemma.collection"
							:id="lemma.id ? 'tei-' + lemma.id : undefined"
							:to="{
								path: localePath('/db'),
								query: { type: 'collection', collection_ids: lemma.collection },
							}"
							class="hover:underline"
							:title="t('ArticlesPage.collection', { value: lemma.collection })"
							>{{ lemma.title
							}}<UIcon name="i-lucide-database" class="ml-1 size-4 text-muted print:hidden"
						/></NuxtLink>
						<span v-else :id="lemma.id ? 'tei-' + lemma.id : undefined">{{ lemma.title }}</span>
					</template>
				</h1>
				<ArticleHelp
					:topic="retro ? 'lemma-retro' : 'lemma-short'"
					:label="t('ArticlesPage.lemma')"
				/>
			</div>
			<div class="mb-3 flex flex-wrap items-end justify-between gap-2">
				<ArticleText lang="de" :parts="article.grammar" />
				<div class="ml-auto flex flex-wrap items-center gap-1 print:hidden">
					<UButton
						v-if="all.length"
						size="sm"
						color="neutral"
						variant="ghost"
						class="uppercase"
						:label="t(allOpen ? 'ArticlesPage.collapse' : 'ArticlesPage.expand')"
						@click="expanded = allOpen ? [] : all"
					/>
					<UButton
						size="sm"
						color="neutral"
						variant="ghost"
						label="PDF/PRINT"
						@click="printArticle"
					/>
					<ArticleXml :xml="article.xml" :filename="filename" />
					<ArticleHelp
						:topic="retro ? 'grammatische-angaben-retro' : 'grammatische-angaben-short'"
						:label="t('ArticlesPage.grammar')"
					/>
				</div>
			</div>
			<div
				class="divide-y divide-default rounded-md bg-default shadow-sm ring ring-default print:divide-none print:shadow-none print:ring-0"
			>
				<ArticleText
					v-if="article.body.length"
					:parts="article.body"
					class="p-4"
					:class="{ retro: retro }"
					lang="de"
				/>
				<div v-for="section in article.sections" :key="section.name" class="relative">
					<UCollapsible
						:open="expanded.includes(section.name)"
						:unmount-on-hide="false"
						:ui="{ content: 'article-panel' }"
						@update:open="toggle(section.name, $event)"
					>
						<button
							type="button"
							class="flex w-full cursor-pointer items-center justify-between rounded-md px-4 py-4 font-bold hover:bg-elevated/50 sm:px-6 print:px-0"
						>
							{{ t("ArticlesPage." + section.name) }}
							<UIcon
								name="i-lucide-chevron-down"
								class="size-5 text-muted print:hidden"
								:class="{ 'rotate-180': expanded.includes(section.name) }"
							/>
						</button>
						<template #content>
							<div class="px-4 pb-5 pt-1 sm:px-6 print:px-0">
								<template v-if="section.overview">
									<h3 class="mb-2 font-bold">{{ t("ArticlesPage.overview") }}</h3>
									<UTooltip
										v-if="article.noteInitials"
										:text="article.noteAuthor || article.noteInitials"
										><span class="float-right ms-3">{{ article.noteInitials }}</span></UTooltip
									>
									<ArticleText lang="de" :parts="section.overview" class="mb-5" />
								</template>
								<h3
									v-if="section.name === 'lautung' && section.content.length"
									class="mb-2 font-bold"
								>
									{{ t("ArticlesPage.examples") }}
								</h3>
								<ArticleText lang="de" :parts="section.content" />
							</div>
						</template>
					</UCollapsible>
					<div class="absolute top-3 right-12 sm:right-14 print:hidden">
						<ArticleHelp
							:topic="section.name + '-short'"
							:label="t('ArticlesPage.' + section.name)"
						/>
					</div>
				</div>
			</div>
			<p class="p-4 text-right">
				<UTooltip :text="article.author" :disabled="retro || !article.author"
					><span>{{ article.initials || article.author }}</span></UTooltip
				>
			</p>
			<ArticleQuotation :article="article" :filename="filename" />
		</article>
	</UContainer>
</template>

<style>
.tei-text {
	line-height: 1.5;

	.line,
	.new-line::before {
		display: block;
	}

	.new-line::before {
		content: "";
	}

	.definition {
		letter-spacing: 1pt;
	}

	.numbered {
		position: relative;
		display: block;
		margin-left: 2rem;
	}

	.number {
		margin-right: 0.5rem;
	}

	.numbered > .number {
		position: absolute;
		left: -2rem;
		font-weight: 700;
	}

	[id] {
		scroll-margin-top: 6rem;
	}
}

.retro {
	.heading {
		display: block;
		margin: 1rem -1rem 0.25rem;
		padding: 1rem 1rem 0;
		border-top: 1px solid var(--ui-border);
		font-weight: 700;
		font-size: 1.1rem;
	}

	.heading.first {
		margin-top: 0;
		padding-top: 0;
		border: none;
	}

	.intro {
		margin-bottom: 1rem;
	}

	.numbered {
		margin-block: 0.5rem;
	}

	.spaced {
		letter-spacing: 0.15rem;
	}

	.normal-spacing {
		letter-spacing: normal;
	}

	.compound {
		margin-right: 2rem;
	}
}

@media print {
	body:has(.article-panel, .article-font) :is(header, footer) {
		display: none;
	}

	#main-content:has(.article-font) {
		overflow: visible;
	}

	.article-panel {
		content-visibility: visible !important;
		display: block !important;
		overflow: visible !important;
		height: auto !important;
		animation: none !important;
	}
}
</style>
