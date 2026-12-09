<script lang="ts" setup>
import { SankeyChart, type SankeySeriesOption } from "echarts/charts";
import { TooltipComponent, type TooltipComponentOption } from "echarts/components";
import { type ComposeOption, format, use } from "echarts/core";
import { SVGRenderer } from "echarts/renderers";
import VChart from "vue-echarts";

import type { VariantFlowLink } from "@/utils/variant-flow";

use([SankeyChart, TooltipComponent, SVGRenderer]);

const props = defineProps<{
	links: Array<VariantFlowLink>;
	matchedInformants: number;
}>();

const t = useTranslations();
const { locale } = useI18n();
const { colors } = useMapColors();
const colorMode = useColorMode();
const reducedMotion = usePreferredReducedMotion();
const chart = useTemplateRef("chart");
const { width } = useElementSize(chart);
const labelWidth = computed(() => Math.min(Math.floor(width.value * 0.26), 150));
const percentages = computed(
	() => new Intl.NumberFormat(locale.value, { style: "percent", maximumSignificantDigits: 3 }),
);

function variantLabel(name: string) {
	return name.slice(name.indexOf(":") + 1);
}

const chartData = computed(() => {
	const sourceTotals = new Map<string, number>();
	const links = props.links.map(({ source, target, value }) => {
		sourceTotals.set(source, (sourceTotals.get(source) ?? 0) + value);
		return { source: `left:${source}`, target: `right:${target}`, value };
	});
	const sources = [...sourceTotals.keys()];
	const targets = [...new Set(props.links.map(({ target }) => target))];
	const variants = [...new Set([...sources, ...targets])].toSorted();
	const colorByVariant = new Map(
		variants.map((variant, index) => [variant, colors.value[index % colors.value.length]]),
	);
	const nodes: NonNullable<SankeySeriesOption["data"]> = [
		...sources.map((variant) => ({
			name: `left:${variant}`,
			depth: 0,
			itemStyle: { color: colorByVariant.get(variant) },
			label: { position: "left" as const },
		})),
		...targets.map((variant) => ({
			name: `right:${variant}`,
			depth: 1,
			itemStyle: { color: colorByVariant.get(variant) },
			label: { position: "right" as const },
		})),
	];
	return { nodes, links, sourceTotals };
});

const option = computed<ComposeOption<SankeySeriesOption | TooltipComponentOption>>(() => ({
	animation: reducedMotion.value === "no-preference",
	textStyle: { fontFamily: "Inter, system-ui, sans-serif" },
	tooltip: {
		trigger: "item",
		confine: true,
		formatter: (params) => {
			if (Array.isArray(params) || typeof params.value !== "number") return "";
			const { source, target } = params.data as { source?: string; target?: string };
			if (source && target) {
				const variant = variantLabel(source);
				const sourceTotal = chartData.value.sourceTotals.get(variant);
				if (!sourceTotal) return "";
				const label = `${variant} → ${variantLabel(target)}`;
				const share = percentages.value.format(params.value / sourceTotal);
				const detail = t("ComparePage.source-flow-share", { share, variant });
				return `${format.encodeHTML(label)}<br>${format.encodeHTML(detail)}`;
			}
			const share = percentages.value.format(params.value / props.matchedInformants);
			return `${format.encodeHTML(variantLabel(params.name))}<br>${share}`;
		},
	},
	series: [
		{
			type: "sankey",
			left: labelWidth.value + 8,
			right: labelWidth.value + 8,
			top: 8,
			bottom: 20,
			nodeWidth: 20,
			nodeGap: 16,
			draggable: false,
			emphasis: { focus: "adjacency" },
			lineStyle: { color: "gradient", opacity: 0.4 },
			label: {
				color: colorMode.value === "dark" ? "#d4d4d8" : "#404040",
				formatter: ({ name }) => variantLabel(name),
				fontSize: 12,
				overflow: "truncate",
				width: labelWidth.value,
			},
			data: chartData.value.nodes,
			links: chartData.value.links,
		},
	],
}));
</script>

<template>
	<div ref="chart" class="h-full w-full">
		<VChart
			v-if="width > 0"
			class="h-full w-full"
			:init-options="{ renderer: 'svg' }"
			:option="option"
			autoresize
		/>
	</div>
</template>
