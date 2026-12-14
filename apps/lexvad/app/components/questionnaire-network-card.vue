<script lang="ts" setup>
import { useElementSize } from "@vueuse/core";
import { GraphChart } from "echarts/charts";
import { TooltipComponent } from "echarts/components";
import { type ECElementEvent, format, use } from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import VChart from "vue-echarts";

use([GraphChart, TooltipComponent, CanvasRenderer]);

export interface NetworkNode {
	id: string;
	color: string;
	/** Lines of plain text. */
	tooltip: Array<string>;
}

export interface NetworkLink {
	id: string;
	source: string;
	target: string;
	color: string;
	/** The length the layout aims for, in pixels. */
	length: number;
	tooltip: Array<string>;
}

const props = defineProps<{
	nodes: Array<NetworkNode>;
	links: Array<NetworkLink>;
}>();

const emit = defineEmits<{
	hover: [target: { node?: string; link?: string } | null];
}>();

function onMouseOver({ dataType, data }: ECElementEvent) {
	const { id } = data as { id: string };
	if (dataType === "node") emit("hover", { node: id });
	else if (dataType === "edge") emit("hover", { link: id });
}

const container = useTemplateRef("container");
const { width } = useElementSize(container);

const LINK_OPACITY = 0.4;

// ECharts maps the values of the links to this range, the highest value to the shortest length.
const edgeLength = computed(() =>
	props.links.reduce(
		([min, max], { length }): [number, number] => [Math.min(min, length), Math.max(max, length)],
		[Infinity, -Infinity] as [number, number],
	),
);

const option = computed(() => ({
	tooltip: {
		trigger: "item",
		confine: true,
		extraCssText: "font-family: inherit;",
		formatter: ({ data }: { data: { lines: Array<string> } }) =>
			data.lines.map((line) => format.encodeHTML(line)).join("<br>"),
	},
	series: [
		{
			type: "graph",
			layout: "force",
			roam: true,
			symbolSize: 9,
			force: { repulsion: 40, edgeLength: edgeLength.value, gravity: 0.25, initLayout: "circular" },
			emphasis: {
				focus: "adjacency",
				label: { show: false },
				lineStyle: { opacity: LINK_OPACITY, width: 2 },
			},
			data: props.nodes.map(({ id, color, tooltip }) => ({
				id,
				name: id,
				itemStyle: { color },
				lines: tooltip,
			})),
			links: props.links.map(({ color, length, tooltip, ...link }) => ({
				...link,
				value: -length,
				lineStyle: { color, opacity: LINK_OPACITY },
				lines: tooltip,
			})),
		},
	],
}));
</script>

<template>
	<div ref="container" :style="{ height: '500px', width: '100%' }">
		<VChart
			v-if="width"
			:init-options="{ renderer: 'canvas' }"
			:option="option"
			autoresize
			@mouseout="emit('hover', null)"
			@mouseover="onMouseOver"
		/>
	</div>
</template>
