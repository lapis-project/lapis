<script setup lang="ts">
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { useI18n } from "vue-i18n";

import statesJson from "../assets/data/bundeslaender.json";
import regionsJson from "../assets/data/dialektregionen-lexat21-optimized.geojson.json";
import { getPercentagesByKey } from "../utils/variant-percentages";

const props = defineProps<{
	counts: Record<string, number>;
	color: string;
	formatCount: (count: number) => string;
}>();
const mode = defineModel<"region" | "bundesland">("mode", { required: true });

const { t } = useI18n();
const regions = regionsJson.features as Array<Feature<Polygon | MultiPolygon>>;
const states = statesJson.features as Array<Feature<Polygon | MultiPolygon>>;
const modeItems = computed(() => [
	{ label: t("VariantDistributionCard.dialectal-region"), value: "region" as const },
	{ label: t("VariantDistributionCard.state"), value: "bundesland" as const },
]);

const distribution = computed(() => {
	const total = Object.values(props.counts).reduce((sum, count) => sum + count, 0);
	const percentages = getPercentagesByKey(props.counts);
	return Object.entries(props.counts)
		.toSorted((a, b) => b[1] - a[1])
		.map(([label, count]) => ({
			label,
			count,
			value: total > 0 ? count / total : 0,
			percentage: percentages.get(label) ?? "0",
		}));
});
const heatMapData = computed(() =>
	Object.fromEntries(distribution.value.map((entry) => [entry.label, entry.value])),
);
</script>

<template>
	<div class="rounded-lg p-3.5 border border-default">
		<div class="uppercase font-semibold text-muted text-xs mb-2.5 flex items-center gap-1">
			{{ t("VariantDistributionCard.title") }}
			<USelect
				v-model="mode"
				:items="modeItems"
				size="sm"
				:aria-label="t('VariantDistributionCard.title')"
			/>
		</div>
		<SimpleHeatMap
			class="w-full h-52"
			:features="mode === 'region' ? regions : states"
			:name-key="mode === 'region' ? 'Dialektregion_Name' : 'name'"
			:data="heatMapData"
			:color="color"
			default-fill-color="var(--ui-bg-muted)"
		/>
		<VariantBar
			v-for="entry in distribution"
			:key="entry.label"
			:percentage="entry.percentage"
			:secondary="formatCount(entry.count)"
			:value="entry.value"
		>
			<template #label><span>{{ entry.label }}</span></template>
		</VariantBar>
	</div>
</template>
