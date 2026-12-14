<script lang="ts" setup>
import { refDebounced } from "@vueuse/core";

import {
	type MapQueryPosition as MapPosition,
	mapQueryPositions as positions,
} from "@/utils/map-query";
import {
	associationStrength,
	type ComparisonMatchMode,
	entryId,
	locationMatchRadius,
	matchKey,
	pairEntries,
} from "@/utils/variant-flow";

const t = useTranslations();
const datasetStore = useDatasetStore();
const colorStore = useColorStore();
const { byVariant, normaliseGroups } = useVariantGroups();
const { withoutNonAnswers } = useNonAnswers();

const { sidebars, storedGroups, allGroups, allVariants, updateSidebar, matchColors, swapMaps } =
	useMapSidebars({ split: true });

function activeVariants(position: MapPosition) {
	const selected = withoutNonAnswers(sidebars.value[position].selectedVariants);
	return selected.length > 0 ? selected : withoutNonAnswers(allVariants(position));
}

function comparisonSide(position: MapPosition) {
	return () => {
		const { question } = sidebars.value[position];
		const datasetId = datasetStore.datasetForMap(position);
		// Colours are resolved on the unscoped groups so they match the map,
		// even when only part of a group is selected.
		const colors = byVariant(allGroups(position), (group) =>
			colorStore.getColorForGroup(datasetId, question, group),
		);
		return {
			question,
			groups: normaliseGroups(storedGroups[position].value, activeVariants(position)),
			colors,
			datasetId,
		};
	};
}

const comparisonMatchMode = ref<ComparisonMatchMode>("location");
const comparisonMatchRadius = ref<number>(locationMatchRadius.default);
const debouncedMatchRadius = refDebounced(comparisonMatchRadius, 250);
const radiusText = computed(() => `${(comparisonMatchRadius.value / 1000).toFixed(1)} km`);
const idsAvailable = computed(() =>
	positions.every(
		(position) => datasetStore.datasetInfo(datasetStore.datasetForMap(position)).hasIds,
	),
);
const comparisonMatchItems = computed(() => [
	{
		label: idsAvailable.value
			? t("Comparison.match-by-id")
			: t("Comparison.match-by-id-unavailable"),
		value: "id",
		disabled: !idsAvailable.value,
	},
	{ label: t("Comparison.match-by-location"), value: "location" },
]);

function selectMatchMode(mode: unknown) {
	if (mode === "id" || mode === "location") comparisonMatchMode.value = mode;
}
watch(idsAvailable, (available) => {
	if (!available && comparisonMatchMode.value === "id") comparisonMatchMode.value = "location";
});

const { association, entryOverlap, flowHighlight, matchedEntries, variantFlowData } =
	usePhenomenonComparison(
		comparisonSide("left"),
		comparisonSide("right"),
		comparisonMatchMode,
		debouncedMatchRadius,
	);

function mapDataFor(position: MapPosition) {
	return useMapData(
		position,
		() => datasetStore.datasetForMap(position),
		() => sidebars.value[position].question,
		() => activeVariants(position),
	);
}

const leftMap = mapDataFor("left");
const rightMap = mapDataFor("right");

const jointMapData = computed(() =>
	pairEntries(leftMap.data.value, rightMap.data.value, (entry) =>
		matchKey(entry, comparisonMatchMode.value),
	)
		.map(({ left, right }) => ({
			...(left ?? right)!,
			color: left?.color ?? "",
			outlineColor: right?.color,
			fillId: left && entryId(left, datasetStore.datasetForMap("left")),
			outlineId: right && entryId(right, datasetStore.datasetForMap("right")),
			entries: [left, right].filter((entry) => entry !== undefined),
		}))
		.filter(
			({ fillId, outlineId }) =>
				(fillId !== undefined && matchedEntries.value.left.has(fillId)) ||
				(outlineId !== undefined && matchedEntries.value.right.has(outlineId)),
		),
);

const hoveredFlow = ref<{ source: string | undefined; target: string | undefined } | null>(null);
const mapHighlight = computed(() =>
	hoveredFlow.value ? flowHighlight(hoveredFlow.value.source, hoveredFlow.value.target) : undefined,
);

const { locale } = useI18n();

const comparisonStats = computed(() => {
	const { common, onlyLeft, onlyRight } = entryOverlap.value;
	const { cramersV, rows, columns } = association.value;
	return [
		{
			label: t("Comparison.common-entries"),
			value: common,
			detail: t("Comparison.only-left-right", {
				left: onlyLeft,
				leftPhenomenon: sidebars.value.left.question,
				right: onlyRight,
				rightPhenomenon: sidebars.value.right.question,
			}),
		},
		{
			label: t("Comparison.cramers-v"),
			tooltip: t("Comparison.cramers-v-tooltip"),
			value:
				(cramersV?.toLocaleString(locale.value, {
					minimumFractionDigits: 2,
					maximumFractionDigits: 2,
				}) ?? "–") +
				` · ${
					cramersV === undefined
						? t("Comparison.cramers-v-unavailable")
						: t(`Comparison.association-${associationStrength(cramersV)}`)
				}`,
		},
		{
			label: t("Comparison.variants"),
			value: `${String(rows)} → ${String(columns)}`,
			detail: t("Comparison.in-common-entries"),
		},
	];
});
</script>

<template>
	<AnalyticsPanel
		:description="t('SankeyPage.description')"
		:method="t('Comparison.statistics-description')"
		:title="t('SankeyPage.title')"
	>
		<div class="container mx-auto min-w-0 flex flex-col px-4 gap-5">
			<div class="flex gap-5 justify-center relative">
				<div class="relative flex flex-1 flex-col gap-5">
					<PhenomenonSelectionMin
						map-id="left"
						v-model:question="sidebars.left.question"
						v-model:variants="sidebars.left.selectedVariants"
						@toggle-sidebar="(question, variant) => updateSidebar('left', question, variant)"
					></PhenomenonSelectionMin>
				</div>
				<div class="my-auto">
					<UButton
						:aria-label="t('Comparison.swap')"
						icon="i-lucide-arrow-left-right"
						size="sm"
						@click="swapMaps"
					></UButton>
				</div>
				<div class="relative flex flex-1 flex-col gap-5">
					<PhenomenonSelectionMin
						map-id="right"
						v-model:question="sidebars.right.question"
						v-model:variants="sidebars.right.selectedVariants"
						@toggle-sidebar="(question, variant) => updateSidebar('right', question, variant)"
					></PhenomenonSelectionMin>
				</div>
			</div>

			<div
				:aria-label="t('AnalyticsLayout.settings')"
				class="w-full bg-card p-3.5 rounded-lg border-border border flex items-center gap-4"
				role="group"
			>
				<span id="pair-answers-by" class="text-muted-foreground text-sm font-semibold">{{
					t("Comparison.pair-answers-by")
				}}</span>
				<UToggleGroup
					aria-labelledby="pair-answers-by"
					:items="comparisonMatchItems"
					:model-value="comparisonMatchMode"
					variant="outline"
					@update:model-value="selectMatchMode"
				></UToggleGroup>
				<span class="text-muted-foreground text-xs"
					>{{ entryOverlap.common }} {{ t("Comparison.common-entries", 2) }}</span
				>
				<template v-if="comparisonMatchMode === 'location'">
					<div aria-hidden="true" class="my-1 self-stretch border-l border-border"></div>
					<span id="match-radius" class="text-sm font-semibold text-muted-foreground">{{
						t("MapsPage.controls.radius")
					}}</span>
					<USlider
						v-model="comparisonMatchRadius"
						aria-labelledby="match-radius"
						:aria-valuetext="radiusText"
						class="w-36"
						color="neutral"
						:max="locationMatchRadius.max"
						:min="locationMatchRadius.min"
						size="xs"
						:step="locationMatchRadius.step"
					/>
					<span aria-hidden="true" class="mr-2 font-normal text-sm">{{ radiusText }}</span>
				</template>
			</div>
			<div class="lg:flex-row flex-col flex gap-5">
				<section
					aria-labelledby="variant-flow-heading"
					class="min-w-0 rounded-lg border p-5 w-full"
				>
					<h2 id="variant-flow-heading" class="mb-1 text-sm font-semibold">
						{{ t("Comparison.variant-flow") }}
					</h2>
					<VariantFlowCard
						:data="variantFlowData"
						:left="sidebars.left.question"
						:right="sidebars.right.question"
						@hover-flow="hoveredFlow = $event"
					></VariantFlowCard>
				</section>
				<section
					aria-labelledby="joint-map-heading"
					class="flex min-w-0 w-full flex-col rounded-lg p-5 border"
				>
					<div class="flex justify-between">
						<h2 id="joint-map-heading" class="text-sm font-semibold mb-3">
							{{ t("Comparison.joint-map") }}
						</h2>
						<p class="text-muted-foreground text-xs self-end">
							{{ t("Comparison.fill", { phenomenon: sidebars.left.question }) }} ·
							{{ t("Comparison.outline", { phenomenon: sidebars.right.question }) }}
						</p>
					</div>
					<VisualisationContainer
						v-slot="{ height, width }"
						class="border min-h-0 flex-1 aspect-video lg:aspect-auto"
						:fullscreen="false"
					>
						<div v-if="height && width" class="w-full h-full">
							<GeoMap
								:colors="leftMap.variantColors.value"
								:controls="false"
								:data="jointMapData"
								:highlight="mapHighlight"
							></GeoMap>
						</div>
					</VisualisationContainer>
				</section>
			</div>
		</div>

		<template #statistics>
			<dl class="flex justify-between relative gap-5">
				<div v-for="stat in comparisonStats" :key="stat.label" class="rounded-lg p-3.5 flex-1">
					<dt class="text-muted-foreground text-xs flex items-center gap-1">
						{{ stat.label }}
						<InfoTooltip v-if="stat.tooltip" :text="stat.tooltip"></InfoTooltip>
					</dt>
					<dd class="font-semibold">{{ stat.value }}</dd>
					<dd v-if="stat.detail" class="text-xs text-muted-foreground">{{ stat.detail }}</dd>
				</div>
			</dl>
			<hr class="my-2" />
		</template>
	</AnalyticsPanel>
</template>
