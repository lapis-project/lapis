<script setup lang="ts">
import type { DictionaryArticle } from "#shared/types/article";
import { articlePath } from "#shared/utils/articles";
const props = defineProps<{ article: DictionaryArticle; filename: string }>();
const { t } = useI18n();
const { copy, copied } = useClipboard({ legacy: true });
const origin = useRequestURL().origin;
const url = computed(() => origin + articlePath(props.filename));
const accessDate = useState("article-access-date", () =>
	new Intl.DateTimeFormat("de-AT", {
		day: "2-digit",
		month: "2-digit",
		year: "numeric",
		timeZone: "Europe/Vienna",
	}).format(new Date()),
);
const retro = computed(() => props.article.kind === "retro");
const years: Record<string, string> = {
	"1": "1970",
	"2": "1976",
	"3": "1983",
	"4": "1998",
	"5": "2015",
};
const title = computed(() => props.article.lemmas.map(({ title }) => title).join(", "));
const byline = computed(() => {
	const { author, published } = props.article;
	if (retro.value) return author ? author + ": " : "";
	const names = author.split(" ");
	const surname = names.pop();
	return `${surname}${names.length ? ", " + names.join(" ") : ""} (${published.split("-").toReversed().join(".")}): `;
});
const details = computed(() => {
	const { kind, noteAuthor, citeNote } = props.article;
	const note = citeNote && noteAuthor ? `Mit einem Lautungsüberblick von ${noteAuthor}. ` : "";
	return (
		". " +
		(retro.value ? "" : note + kind + ". ") +
		"In: Wörterbuch der bairischen Mundarten in Österreich (WBÖ). Publiziert über das Lexikalische Informationssystem Österreich (LIÖ). URL: "
	);
});
const source = computed(() => {
	const { volume, page } = props.article;
	const access = ` [Zugriff: ${accessDate.value}]`;
	if (!retro.value) return access + ".";
	const publication = volume
		? ` Bd. ${volume}. Herausgegeben im Auftrag der Österreichischen Akademie der Wissenschaften von der Kommission zur Schaffung des Österreichisch-Bayerischen Wörterbuches und zur Erforschung unserer Mundarten. Wien: Kommissionsverlag der Österreichischen Akademie der Wissenschaften. ${years[volume] ? years[volume] + ". " : ""}S. ${page}`
		: "";
	return (
		access + ` (Originalquelle: Wörterbuch der bairischen Mundarten in Österreich.${publication}).`
	);
});
</script>

<template>
	<div
		v-if="retro || (article.author && article.published)"
		class="mx-auto mt-3 flex max-w-4xl flex-col items-center gap-6 sm:flex-row"
	>
		<div
			class="flex-1 rounded-md bg-[#e1eff4] p-4 text-neutral-800 dark:bg-sky-950 dark:text-neutral-100"
		>
			<div class="mb-1 flex items-center gap-2">
				<h2 class="font-bold">{{ t("ArticlesPage.citation") }}</h2>
				<UTooltip :text="t(copied ? 'ArticlesPage.copied' : 'ArticlesPage.copy')">
					<UButton
						size="sm"
						variant="ghost"
						color="neutral"
						:icon="copied ? 'i-lucide-check' : 'i-lucide-copy'"
						:aria-label="t('ArticlesPage.copy')"
						class="print:hidden"
						@click="copy(byline + title + details + url + source)"
					/>
				</UTooltip>
			</div>
			<p lang="de" class="wrap-anywhere">
				{{ byline }}<span :class="{ italic: !retro }">{{ title }}</span>{{ details
				}}<a :href="url" class="underline">{{ url }}</a>{{ source }}
			</p>
		</div>
		<div v-if="retro" class="w-44 shrink-0 text-center">
			<p class="mb-3 text-sm">{{ t("ArticlesPage.collaboration") }}</p>
			<LazySvgoOeaw
				class="mx-auto h-16 max-w-full"
				role="img"
				aria-label="Österreichische Akademie der Wissenschaften"
			/>
		</div>
	</div>
</template>
