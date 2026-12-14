<script lang="ts" setup>
import { watchDebounced } from "@vueuse/core";

import type { NetworkLink, NetworkNode } from "@/components/questionnaire-network-card.vue";
import { MAX_LINKS } from "@/composables/use-questionnaire-network";
import { useMapDataset } from "@/stores/use-dataset-store";
import { PILOT_DATASET_ID } from "@/utils/pilot-data";
import { agreement, agreementStep } from "@/utils/questionnaire-similarity";
import { spreadStacked } from "@/utils/spread-points";

const MAP_ID = "left";
/** Questionnaires without links, and groups beyond the palette. */
const NEUTRAL_COLOR = "#9ca3af";
/** In pixels, for the links with the most and the fewest common answers. */
const LINK_LENGTH = { min: 15, max: 40 };
/** In metres between neighbouring circles of the same place. */
const SPREAD_SPACING = 3000;

const t = useTranslations();
const { locale } = useI18n();
const datasetStore = useDatasetStore();
const colorStore = useColorStore();
const datasetId = useMapDataset(MAP_ID);
const hasIds = computed(() => datasetStore.datasetInfo(datasetId.value).hasIds);

const chosenAgreement = ref<number>();
const minAgreement = ref<number>();
const chosenMinCompared = ref<number>();
const minCompared = ref<number>();
const showLinksOnMap = ref(true);
const hideUnlinked = ref(true);

const { groups, links, overlap, questionnaires, statistics, steps, totalLinks } =
	useQuestionnaireNetwork(datasetId, MAP_ID, minAgreement, minCompared);

const sliderStep = computed({
	get() {
		return agreementStep(steps.value, chosenAgreement.value);
	},
	set(index) {
		chosenAgreement.value = steps.value.steps[index];
	},
});
const sliderMinCompared = computed({
	get() {
		return Math.min(chosenMinCompared.value ?? overlap.value.default, overlap.value.max);
	},
	set(value) {
		chosenMinCompared.value = value;
	},
});

watchDebounced(
	[chosenAgreement, chosenMinCompared],
	() => {
		minAgreement.value = chosenAgreement.value;
		minCompared.value = chosenMinCompared.value;
	},
	{ debounce: 250 },
);
watch(datasetId, () => {
	[chosenAgreement, minAgreement, chosenMinCompared, minCompared].forEach((setting) => {
		setting.value = undefined;
	});
});

const groupIndices = computed(() => {
	const byIndex = questionnaires.value.map((): number | undefined => undefined);
	groups.value.forEach((group, index) => {
		group.forEach((member) => {
			byIndex[member] = index;
		});
	});
	return byIndex;
});

const colors = computed(() =>
	groupIndices.value.map((group) =>
		group === undefined ? NEUTRAL_COLOR : (colorStore.palette[group] ?? NEUTRAL_COLOR),
	),
);

// Linked questionnaires are always in the same group.
const drawnLinks = computed(() =>
	links.value.map((link) => ({ ...link, color: colors.value[link.source]! })),
);

const commonRange = computed(() =>
	links.value.reduce(
		({ min, max }, { common }) => ({ min: Math.min(min, common), max: Math.max(max, common) }),
		{ min: Infinity, max: -Infinity },
	),
);

function linkLength(common: number) {
	const { min, max } = commonRange.value;
	const share = max > min ? (common - min) / (max - min) : 0.5;
	return LINK_LENGTH.max - share * (LINK_LENGTH.max - LINK_LENGTH.min);
}

const degrees = computed(() => {
	const byIndex = questionnaires.value.map(() => 0);
	links.value.forEach(({ source, target }) => {
		byIndex[source]!++;
		byIndex[target]!++;
	});
	return byIndex;
});

function isVisible(index: number) {
	return !hideUnlinked.value || degrees.value[index]! > 0;
}

function formatNumber(value: number | undefined, digits: number) {
	return (
		value?.toLocaleString(locale.value, {
			minimumFractionDigits: digits,
			maximumFractionDigits: digits,
		}) ?? "–"
	);
}

function formatAgreement(value: number | undefined) {
	return value?.toLocaleString(locale.value, { style: "percent", maximumFractionDigits: 0 }) ?? "–";
}

const networkNodes = computed<Array<NetworkNode>>(() =>
	questionnaires.value
		.map(({ id, entry }, index) => ({
			id,
			color: colors.value[index]!,
			tooltip: [
				entry.Ort,
				`${t("Network.questionnaire")} ${id}`,
				t("Network.links", degrees.value[index]!),
			],
		}))
		.filter((_, index) => isVisible(index)),
);

const networkLinks = computed<Array<NetworkLink>>(() =>
	drawnLinks.value.map((link) => {
		const source = questionnaires.value[link.source]!;
		const target = questionnaires.value[link.target]!;
		return {
			id: link.id,
			source: source.id,
			target: target.id,
			color: link.color,
			length: linkLength(link.common),
			tooltip: [
				`${source.entry.Ort} – ${target.entry.Ort}`,
				t("Network.common-of-compared", { common: link.common, compared: link.compared }),
				`${t("Network.questionnaire-agreement")}: ${formatAgreement(agreement(link))}`,
			],
		};
	}),
);

/** Questionnaires of the same place are spread around it, sorted by group. */
const positions = computed(() => {
	const located = questionnaires.value.map(({ entry }): [number, number] => [
		Number(entry.Longitude),
		Number(entry.Latitude),
	]);
	const visible = located.flatMap((_, index) => (isVisible(index) ? [index] : []));
	const { coordinates, stacks } = spreadStacked(
		visible.map((index) => ({
			coordinates: located[index]!,
			order: groupIndices.value[index] ?? groups.value.length,
		})),
		SPREAD_SPACING,
	);
	visible.forEach((index, position) => {
		located[index] = coordinates[position]!;
	});
	return { coordinates: located, stacks };
});

function coordinates(index: number): [number, number] {
	return positions.value.coordinates[index]!;
}

const mapData = computed(() =>
	questionnaires.value
		.map(({ id, entry }, index) => ({
			...entry,
			coordinates: coordinates(index),
			color: colors.value[index]!,
			name: entry.Ort,
			variants: [],
			fillId: id,
			details: [
				{ label: t("Network.questionnaire"), value: id },
				{ label: t("Network.link-count"), value: String(degrees.value[index]!) },
			],
		}))
		.filter((_, index) => isVisible(index)),
);

const mapLinks = computed(() =>
	showLinksOnMap.value
		? drawnLinks.value.map((link) => ({
				id: link.id,
				source: coordinates(link.source),
				target: coordinates(link.target),
				color: link.color,
			}))
		: undefined,
);

const hovered = ref<{ node?: string; link?: string } | null>(null);
const mapHighlight = computed(() => {
	if (!hovered.value) return undefined;
	const { node, link } = hovered.value;
	const active = networkLinks.value.filter(
		({ id, source, target }) => id === link || source === node || target === node,
	);
	const fill = new Set(active.flatMap(({ source, target }) => [source, target]));
	if (node !== undefined) fill.add(node);
	return { fill, links: new Set(active.map(({ id }) => id)) };
});
// Stale ids would fade the whole map.
watch([questionnaires, links, hideUnlinked], () => {
	hovered.value = null;
});

const method = computed(() =>
	[
		t("Network.statistics-description", { max: formatNumber(MAX_LINKS, 0) }),
		[
			t("Network.groups-description"),
			...(datasetId.value === PILOT_DATASET_ID ? [t("Network.pilot-note")] : []),
		].join(" "),
	].join("\n"),
);

const networkStats = computed(() => {
	const { meanCommon, meanCompared, meanAgreement, pairs } = statistics.value;
	return [
		{
			label: t("Network.questionnaires"),
			value: formatNumber(questionnaires.value.length, 0),
			detail: t("Network.unlinked", {
				n: degrees.value.filter((degree) => degree === 0).length,
			}),
		},
		{
			label: t("Network.link-count"),
			value: formatNumber(totalLinks.value, 0),
			detail: t("Network.of-pairs", { pairs: formatNumber(pairs, 0) }),
		},
		{
			label: t("Network.groups"),
			value: formatNumber(groups.value.length, 0),
			detail: t("Network.largest-group", { n: groups.value[0]?.length ?? 0 }),
		},
		{
			label: t("Network.mean-agreement"),
			value: formatAgreement(meanAgreement),
			detail: t("Network.mean-common", {
				common: formatNumber(meanCommon, 1),
				compared: formatNumber(meanCompared, 1),
			}),
		},
	];
});
</script>

<template>
	<AnalyticsPanel
		:description="t('NetworkPage.description')"
		:method="method"
		:title="t('NetworkPage.title')"
	>
		<div class="container mx-auto min-w-0 flex flex-col px-4 gap-5">
			<DatasetSwitcher
				v-if="datasetStore.hasCustomDatasets"
				class="rounded-lg border p-5"
				:map-id="MAP_ID"
			></DatasetSwitcher>

			<UAlert
				v-if="!hasIds"
				color="warning"
				icon="i-lucide-triangle-alert"
				:title="t('Network.no-ids')"
				variant="subtle"
			></UAlert>
			<template v-else>
				<div
					:aria-label="t('AnalyticsLayout.settings')"
					class="w-full bg-card p-3.5 rounded-lg border-border border flex flex-wrap items-center gap-4"
					role="group"
				>
					<span id="min-agreement" class="text-sm font-semibold text-muted-foreground">{{
						t("Network.questionnaire-agreement")
					}}</span>
					<USlider
						v-if="steps.steps.length > 1"
						v-model="sliderStep"
						aria-labelledby="min-agreement min-agreement-value"
						class="w-36"
						color="neutral"
						:max="steps.steps.length - 1"
						:min="0"
						size="xs"
					/>
					<span id="min-agreement-value" class="text-sm">{{
						t("Network.min-agreement-value", { value: formatAgreement(steps.steps[sliderStep]) })
					}}</span>
					<span class="text-muted-foreground text-xs">{{ t("Network.links", totalLinks) }}</span>
					<div aria-hidden="true" class="my-1 self-stretch border-l border-border"></div>
					<span id="min-compared" class="text-sm font-semibold text-muted-foreground">{{
						t("Network.min-compared")
					}}</span>
					<USlider
						v-if="overlap.max > overlap.min"
						v-model="sliderMinCompared"
						aria-labelledby="min-compared min-compared-value"
						class="w-36"
						color="neutral"
						:max="overlap.max"
						:min="overlap.min"
						size="xs"
					/>
					<span id="min-compared-value" class="text-sm">{{
						t("Network.min-compared-value", { n: sliderMinCompared, total: overlap.max })
					}}</span>
					<div aria-hidden="true" class="my-1 self-stretch border-l border-border"></div>
					<USwitch
						v-model="showLinksOnMap"
						color="neutral"
						:label="t('Network.links-on-map')"
						size="sm"
					/>
					<USwitch
						v-model="hideUnlinked"
						color="neutral"
						:label="t('Network.hide-unlinked')"
						size="sm"
					/>
				</div>
				<UAlert
					v-if="totalLinks > links.length"
					color="warning"
					icon="i-lucide-triangle-alert"
					:title="
						t('Network.truncated', {
							shown: formatNumber(links.length, 0),
							total: formatNumber(totalLinks, 0),
						})
					"
					variant="subtle"
				></UAlert>
				<div class="lg:flex-row flex-col flex gap-5">
					<section aria-labelledby="network-heading" class="min-w-0 rounded-lg border p-5 w-full">
						<h2 id="network-heading" class="mb-1 text-sm font-semibold">
							{{ t("Network.network") }}
						</h2>
						<QuestionnaireNetworkCard
							:links="networkLinks"
							:nodes="networkNodes"
							@hover="hovered = $event"
						></QuestionnaireNetworkCard>
					</section>
					<section
						aria-labelledby="network-map-heading"
						class="flex min-w-0 w-full flex-col rounded-lg p-5 border"
					>
						<div class="flex justify-between gap-4">
							<h2 id="network-map-heading" class="text-sm font-semibold mb-3">
								{{ t("Network.map") }}
							</h2>
							<p class="text-muted-foreground text-xs self-end">
								{{ t("Network.color-legend") }}
								<template v-if="!hideUnlinked">· {{ t("Network.color-legend-unlinked") }}</template>
								<template v-if="positions.stacks > 0"> · {{ t("Network.spread-legend") }}</template>
							</p>
						</div>
						<VisualisationContainer
							v-slot="{ height, width }"
							class="border min-h-0 flex-1 aspect-video lg:aspect-auto"
							:fullscreen="false"
						>
							<div v-if="height && width" class="w-full h-full">
								<GeoMap
									:colors="{}"
									:controls="false"
									:data="mapData"
									:highlight="mapHighlight"
									:links="mapLinks"
								></GeoMap>
							</div>
						</VisualisationContainer>
					</section>
				</div>
			</template>
		</div>

		<template v-if="hasIds" #statistics>
			<dl class="flex flex-wrap justify-between relative gap-5">
				<div v-for="stat in networkStats" :key="stat.label" class="rounded-lg p-3.5 flex-1">
					<dt class="text-muted-foreground text-xs">{{ stat.label }}</dt>
					<dd class="font-semibold">{{ stat.value }}</dd>
					<dd class="text-xs text-muted-foreground">{{ stat.detail }}</dd>
				</div>
			</dl>
			<hr class="my-2" />
		</template>
	</AnalyticsPanel>
</template>
