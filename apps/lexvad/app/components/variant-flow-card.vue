<script lang="ts" setup>
import { SankeyChart } from "echarts/charts";
import { TooltipComponent, GraphicComponent } from "echarts/components";
import { type ECElementEvent, use } from "echarts/core";
import { SVGRenderer } from "echarts/renderers";
import { ref, computed, onMounted, onBeforeUnmount } from "vue";
import VChart from "vue-echarts";

import type { VariantFlowLink, VariantFlowNode } from "~/composables/use-phenomenon-comparison";

use([SankeyChart, TooltipComponent, GraphicComponent, SVGRenderer]);

const t = useTranslations();

const props = defineProps<{
	left: string;
	right: string;
	data: Array<VariantFlowLink>;
}>();

const emit = defineEmits<{
	"hover-flow": [flow: { source: string | undefined; target: string | undefined } | null];
}>();

function onMouseOver({ dataType, data }: ECElementEvent) {
	if (dataType !== "edge" && dataType !== "node") return;
	const { sourceId, targetId } = data as { sourceId?: string; targetId?: string };
	emit("hover-flow", { source: sourceId, target: targetId });
}

const columnLabels = computed(() => [props.left, props.right]);

const chartData = computed(() => {
	const nodes = new Map<
		string,
		{
			name: string;
			text: string;
			sourceId: string | undefined;
			targetId: string | undefined;
			depth: number;
			itemStyle: { color?: string };
			label: { position: "left" | "right"; width: number };
		}
	>();
	function node(side: "left" | "right", { id, label, color }: VariantFlowNode) {
		const name = `${side}:${id}`;
		nodes.set(name, {
			name,
			text: label,
			sourceId: side === "left" ? id : undefined,
			targetId: side === "right" ? id : undefined,
			depth: side === "left" ? 0 : 1,
			itemStyle: { color },
			label: { position: side, width: labelWidth(side) },
		});
		return name;
	}
	const links = props.data.map((link) => ({
		source: node("left", link.source),
		target: node("right", link.target),
		value: link.value,
		sourceId: link.source.id,
		targetId: link.target.id,
		sourceLabel: link.source.label,
		targetLabel: link.target.label,
	}));
	const total = links.reduce((sum, link) => sum + link.value, 0);
	const sourceTotals = new Map<string, number>();
	links.forEach(({ source, value }) => {
		sourceTotals.set(source, (sourceTotals.get(source) ?? 0) + value);
	});
	return { nodes: [...nodes.values()], links, total, sourceTotals };
});

const dimensions = { LEFT: 120, RIGHT: 120, TOP: 50, BOTTOM: 20, NODE_WIDTH: 20 };
const LABEL_GAP = 5;

function labelWidth(side: "left" | "right") {
	return (side === "left" ? dimensions.LEFT : dimensions.RIGHT) - LABEL_GAP;
}

const container = useTemplateRef("container");
const width = ref(0);
const textStyle = ref({ fontFamily: "", color: "var(--foreground)" });
function readTextStyle() {
	if (!container.value) return;
	const { fontFamily, color } = getComputedStyle(container.value);
	textStyle.value = { fontFamily, color };
}

const colorMode = useColorMode();
watch(() => colorMode.value, readTextStyle, { flush: "post" });

let ro: ResizeObserver;
onMounted(() => {
	ro = new ResizeObserver(([e]) => (width.value = e?.contentRect.width ?? 0));
	readTextStyle();
	if (container.value) ro.observe(container.value);
});
onBeforeUnmount(() => ro?.disconnect());

function percentage(value: number, total: number) {
	return `${(total > 0 ? (value / total) * 100 : 0).toFixed(1)}%`;
}

function tooltip(
	dataType: string,
	data: { text?: string; source?: string; sourceLabel?: string; targetLabel?: string },
	value: number,
) {
	const { total, sourceTotals } = chartData.value;
	if (dataType !== "edge") return `${data.text}: ${percentage(value, total)}`;
	const share = percentage(value, sourceTotals.get(data.source!) ?? 0);
	return [
		`${data.sourceLabel} → ${data.targetLabel}`,
		t("Comparison.share-of-source-flow", { share, source: data.sourceLabel! }),
	].join("<br>");
}

const option = computed(() => {
	const columnPositions = [
		{
			x: LABEL_GAP,
			textAlign: "left",
			textAnchor: "start",
			width: labelWidth("left"),
		},
		{
			x: width.value - LABEL_GAP,
			textAlign: "right",
			textAnchor: "end",
			width: labelWidth("right"),
		},
	];
	return {
		tooltip: {
			trigger: "item",
			textStyle: { fontFamily: textStyle.value.fontFamily },
			formatter: ({
				dataType,
				data,
				value,
			}: {
				dataType: string;
				data: Parameters<typeof tooltip>[1];
				value: number;
			}) => tooltip(dataType, data, value),
		},
		graphic: columnLabels.value.map((text, d) => ({
			type: "text",
			x: columnPositions[d]?.x,
			y: dimensions.TOP - 15,
			style: {
				text,
				textAlign: columnPositions[d]?.textAlign,
				textAnchor: columnPositions[d]?.textAnchor,
				verticalAlign: "bottom",
				width: columnPositions[d]?.width,
				overflow: "break",
				fontWeight: "var(--font-weight-semibold)",
				fontSize: 12,
				fontFamily: textStyle.value.fontFamily,
				fill: textStyle.value.color,
			},
		})),
		series: [
			{
				type: "sankey",
				left: dimensions.LEFT,
				right: dimensions.RIGHT,
				top: dimensions.TOP,
				bottom: dimensions.BOTTOM,
				nodeWidth: dimensions.NODE_WIDTH,
				emphasis: { focus: "adjacency" },
				lineStyle: { color: "gradient", opacity: 0.4 },
				label: {
					formatter: ({ data }: { data: { text: string } }) => data.text,
					...textStyle.value,
					textBorderWidth: 0,
					overflow: "break",
				},
				data: chartData.value.nodes,
				links: chartData.value.links,
			},
		],
	};
});
</script>

<template>
	<div ref="container" :style="{ height: '400px', width: '100%' }">
		<VChart
			v-if="width"
			:init-options="{ renderer: 'svg' }"
			:option="option"
			autoresize
			@mouseout="emit('hover-flow', null)"
			@mouseover="onMouseOver"
		/>
	</div>
</template>
