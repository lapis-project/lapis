<script setup lang="ts">
import "maplibre-gl/dist/maplibre-gl.css";

import { HexagonLayer } from "@deck.gl/aggregation-layers";
import { Deck, WebMercatorViewport } from "@deck.gl/core";
import { MaskExtension } from "@deck.gl/extensions";
import {
	BitmapLayer,
	GeoJsonLayer,
	type GeoJsonLayerProps,
	LineLayer,
	PolygonLayer,
	ScatterplotLayer,
} from "@deck.gl/layers";
import { LayersIcon, MinusIcon, PlusIcon } from "@lucide/vue";
import { bbox, featureCollection, point, union, voronoi } from "@turf/turf";
import { Map as MaplibreMap, setWorkerUrl } from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";

import bundeslaenderJson from "#layers/ui/app/assets/data/bundeslaender.json";
import regionsJson from "#layers/ui/app/assets/data/dialektregionen-lexat21-optimized.geojson.json";
import MapTooltip, { type MapTooltipDetail } from "@/components/map-tooltip.vue";
import { hexagonRadius, type MapMode } from "@/utils/map-mode";

const regions = regionsJson as GeoJSON.FeatureCollection<GeoJSON.Polygon>;
const bundeslaender = bundeslaenderJson as GeoJSON.FeatureCollection<GeoJSON.Polygon>;
const border = union(regions);

type MapLayer = "none" | "regions" | "bundeslaender";

interface MapDataType {
	coordinates: [number, number];
	color: string;
	name: string;
	variants: Array<string>;
	outlineColor?: string;
	fillId?: string;
	outlineId?: string;
	entries?: Array<LocatedEntry>;
	details?: Array<MapTooltipDetail>;
}

interface MapLink {
	id: string;
	source: [number, number];
	target: [number, number];
	color: string;
}

interface MapProps {
	data: Array<MapDataType>;
	colors: Record<string, string>;
	links?: Array<MapLink>;
	controls?: boolean;
	highlight?:
		| {
				fill: Set<string>;
				/** None if left out, so all outlines fade. */
				outline?: Set<string>;
				links?: Set<string>;
				fillColor?: string;
				outlineColor?: string;
		  }
		| undefined;
}

const props = withDefaults(defineProps<MapProps>(), { controls: true });

const style = "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";

const INITIAL_VIEW_STATE = {
	longitude: 14.0,
	latitude: 47.5,
	zoom: 6,
	pitch: 0,
	bearing: 0,
};

const points = computed(() => props.data.map((entry) => point(entry.coordinates, entry)));

const mapMode = defineModel<MapMode>("mode", { default: "point" });
const radius = defineModel<number>("radius", { default: hexagonRadius.default });
const mapContainer = ref<HTMLDivElement | null>(null);
const deckCanvas = ref<HTMLCanvasElement | null>(null);

interface TooltipState {
	x: number;
	y: number;
	name?: string;
	variants?: Array<string>;
	entry?: LocatedEntry;
	entries?: Array<LocatedEntry>;
	details?: Array<MapTooltipDetail>;
}
const tooltip = ref<TooltipState | null>(null);

let map: MaplibreMap | null = null;
let deck: Deck | null = null;
let viewState: typeof INITIAL_VIEW_STATE = INITIAL_VIEW_STATE;

function zoomBy(delta: number) {
	viewState = { ...viewState, zoom: viewState.zoom + delta };
	deck?.setProps({ initialViewState: { ...viewState, transitionDuration: 200 } });
}

function fittedViewState() {
	const { clientWidth: width, clientHeight: height } = deckCanvas.value!;
	if (width === 0 || height === 0) return INITIAL_VIEW_STATE;
	const [west, south, east, north] = bbox(regions);
	const { longitude, latitude, zoom } = new WebMercatorViewport({ width, height }).fitBounds(
		[
			[west, south],
			[east, north],
		],
		{ padding: 16 },
	);
	return { ...INITIAL_VIEW_STATE, longitude, latitude, zoom };
}

const { getRegionColor, DEFAULT_REGION_COLOR } = useColorStore();

const FADED_ALPHA = 20;
const NO_IDS = new Set<string>();

function highlightColor(
	color: string,
	id: string,
	ids: Set<string> | undefined,
	focusColor: string | undefined,
) {
	if (!ids) return hexToRgb(color, 220);
	return ids.has(id) ? hexToRgb(focusColor ?? color, 220) : hexToRgb(color, FADED_ALPHA);
}

function createScatterplotLayer(minimal = false) {
	return new ScatterplotLayer<GeoJSON.Feature<GeoJSON.Point>>({
		id: `ScatterplotLayer${minimal ? "minimal" : ""}`,
		data: points.value,
		getFillColor: (d) => {
			if (minimal) return [255, 255, 255];
			if (!d.properties?.color) return [0, 0, 0, 0];
			return highlightColor(
				d.properties.color,
				d.properties.fillId,
				props.highlight?.fill,
				props.highlight?.fillColor,
			);
		},
		getLineColor: (d) =>
			d.properties?.outlineColor
				? highlightColor(
						d.properties.outlineColor,
						d.properties.outlineId,
						props.highlight && (props.highlight.outline ?? NO_IDS),
						props.highlight?.outlineColor,
					)
				: [255, 255, 255, props.highlight ? FADED_ALPHA : 200],
		getLineWidth: (d) => (d.properties?.outlineColor ? 2 : 1),
		updateTriggers: {
			getFillColor: props.highlight,
			getLineColor: props.highlight,
		},
		getPosition: (d) => d.geometry.coordinates as [number, number],
		getRadius: minimal ? 100 : 2000,
		lineWidthUnits: "pixels",
		pickable: !minimal,
		radiusMaxPixels: Math.max(8, (3 * points.value.length) / 1000),
		radiusMinPixels: minimal ? 0 : Math.max(3, points.value.length / 1000),
		stroked: !minimal,
	});
}

const LINK_ALPHA = 90;

function createLinkLayer() {
	if (!props.links) return null;
	return new LineLayer<MapLink>({
		id: "LinkLayer",
		data: props.links,
		getSourcePosition: (d) => d.source,
		getTargetPosition: (d) => d.target,
		getColor: (d) => {
			const highlighted = props.highlight?.links;
			if (!highlighted) return hexToRgb(d.color, LINK_ALPHA);
			return hexToRgb(d.color, highlighted.has(d.id) ? 220 : FADED_ALPHA / 2);
		},
		getWidth: 1,
		widthUnits: "pixels",
		updateTriggers: { getColor: props.highlight },
	});
}

function createVoronoiLayer() {
	const features = featureCollection(points.value);
	const polygons = voronoi(features);

	return new PolygonLayer<(typeof polygons.features)[0]>({
		id: "VoronoiLayer",
		data: polygons.features.filter((e) => e !== undefined),
		getFillColor: (d) => hexToRgb(d.properties?.color, 180),
		filled: true,
		getPolygon: (d) => d.geometry.coordinates,
		lineWidthMinPixels: 1,
		getLineColor: [255, 255, 255, 150],
		pickable: true,
		extensions: [new MaskExtension()],
		//@ts-expect-error - unrecognized key "maskId"
		maskId: "bordermask",
	});
}

/** The most frequent variant among the points of a hexagon; ties go to the first one seen. */
function dominantVariant(points: Array<GeoJSON.Feature<GeoJSON.Point>>) {
	const counts = new Map<string, number>();
	for (const point of points) {
		for (const variant of (point.properties?.variants ?? []) as Array<string>) {
			counts.set(variant, (counts.get(variant) ?? 0) + 1);
		}
	}
	let dominant: string | undefined;
	let max = 0;
	counts.forEach((count, variant) => {
		if (count > max) {
			max = count;
			dominant = variant;
		}
	});
	return dominant;
}

const colorsArray = computed(() => Object.entries(props.colors));

const colorIndex = computed(() => {
	const indices = new Map<string, number>();
	colorsArray.value.forEach(([, color], index) => {
		if (!indices.has(color)) indices.set(color, index);
	});
	return indices;
});

function getDominantColorIndex(points: Array<GeoJSON.Feature<GeoJSON.Point>>) {
	const variant = dominantVariant(points);
	return colorIndex.value.get(props.colors[variant ?? ""] ?? "") ?? -1;
}

function createHexagonLayer() {
	return new HexagonLayer<GeoJSON.Feature<GeoJSON.Point>>({
		id: "HexagonLayer",
		data: points.value,
		gpuAggregation: false,
		coverage: 0.92,
		getPosition: (d) => d.geometry.coordinates as [number, number],
		radius: radius.value,
		elevationScale: 1,
		extruded: false,
		colorScaleType: "quantize",
		getColorValue: getDominantColorIndex,
		updateTriggers: { getColorValue: props.colors },
		colorDomain: [0, colorsArray.value.length - 1],
		colorRange: colorsArray.value.map(([_, c]) => hexToRgb(c, 180)),
		pickable: true,
		extensions: [new MaskExtension()],
		//@ts-expect-error - unrecognized key "maskId"
		maskId: "bordermask",
	});
}

const { result: krigingResult, computing: krigingComputing, run: runKriging } = useKriging();

const KRIGING_COLUMNS = 500;
const KRIGING_UPSAMPLE = 8;
const KRIGING_MAX_ALPHA = 200;

function updateKriging() {
	if (mapMode.value !== "kriging") return;
	const categories = [...new Set(Object.values(props.colors))];
	const samples = props.data.flatMap((entry) => {
		const colors = entry.variants
			.map((variant) => props.colors[variant])
			.filter((color) => color !== undefined);
		if (colors.length === 0) return [];
		return [
			{
				coordinates: entry.coordinates,
				shares: categories.map(
					(category) => colors.filter((color) => color === category).length / colors.length,
				),
			},
		];
	});
	runKriging({
		categories,
		samples,
		bounds: bbox(regions) as [number, number, number, number],
		columns: KRIGING_COLUMNS,
		upsample: KRIGING_UPSAMPLE,
		clip: border
			? ((border.geometry.type === "Polygon"
					? border.geometry.coordinates
					: border.geometry.coordinates.flat()) as Array<Array<[number, number]>>)
			: undefined,
	});
}

// Dominant variant colour per cell, faded by how clearly it beats the runner-up.
const krigingImage = computed(() => {
	const result = krigingResult.value;
	if (!result) return null;
	const palette = result.categories.map((color) => hexToRgb(color));
	const image = new ImageData(result.width, result.height);
	const { data } = image;
	result.dominant.forEach((category, pixel) => {
		const [r = 0, g = 0, b = 0] = palette[category] ?? [];
		data[pixel * 4] = r;
		data[pixel * 4 + 1] = g;
		data[pixel * 4 + 2] = b;
		data[pixel * 4 + 3] = KRIGING_MAX_ALPHA * (0.3 + 0.7 * result.margin[pixel]!);
	});
	return image;
});

function createKrigingLayer() {
	if (!krigingImage.value || !krigingResult.value) return null;
	return new BitmapLayer({
		id: "KrigingLayer",
		image: krigingImage.value,
		bounds: krigingResult.value.bounds,
		textureParameters: { minFilter: "linear", magFilter: "linear" },
		extensions: [new MaskExtension()],
		maskId: "bordermask",
	});
}

type RegionProperties = (typeof regions)["features"][0]["properties"];
export type RegionFeature = GeoJSON.Feature<GeoJSON.Polygon, RegionProperties>;
export type BundeslandFeature = (typeof bundeslaender)["features"][0];
const activeLayer = ref<MapLayer>("none");

function createRegionLayer<F extends GeoJSON.Feature<GeoJSON.Polygon>>(
	id: string,
	data: GeoJSON.FeatureCollection<GeoJSON.Polygon>,
	getName: (feature: F) => string,
) {
	const colorFor = (d: F) => getRegionColor(getName(d));

	const layerProps: GeoJsonLayerProps = {
		id,
		data,
		filled: true,
		stroked: true,
		lineWidthMinPixels: 1,
		getFillColor: (d) => hexToRgb(colorFor(d as F), 100),
		getLineColor: () => hexToRgb(DEFAULT_REGION_COLOR, 0),
	};

	return new GeoJsonLayer(layerProps);
}

function createRegionsLayer() {
	return createRegionLayer<RegionFeature>(
		"regionLayer",
		regions,
		(d) => d.properties?.Dialektregion_Name ?? "",
	);
}

function createBundeslaenderLayer() {
	return createRegionLayer<BundeslandFeature>(
		"bundeslaenderLayer",
		bundeslaender,
		(d) => d.properties?.name ?? "",
	);
}

function createOverlayLayers() {
	switch (activeLayer.value) {
		case "regions":
			return [createRegionsLayer()];
		case "bundeslaender":
			return [createBundeslaenderLayer()];
		default:
			return [];
	}
}

function createMaskLayer() {
	if (!border) return;
	return new GeoJsonLayer({
		id: "bordermask",
		data: border,
		operation: "mask",
	});
}

function createLayers() {
	const overlayLayers = createOverlayLayers();
	switch (mapMode.value) {
		case "point":
			return [...overlayLayers, createLinkLayer(), createScatterplotLayer()];
		case "hexagon":
			return [createMaskLayer(), ...overlayLayers, createHexagonLayer()];
		case "voronoi":
			return [
				createMaskLayer(),
				...overlayLayers,
				createVoronoiLayer(),
				createScatterplotLayer(true),
			];
		case "kriging":
			return [
				createMaskLayer(),
				...overlayLayers,
				createKrigingLayer(),
				createScatterplotLayer(true),
			];
	}
}

function _joinEntries(entries: Array<GeoJSON.Feature>) {
	const reducedEntries = entries.reduce(
		(acc, current) => {
			Object.entries(current.properties as LocatedEntry).forEach((e) =>
				acc[e[0]]?.push(...String(e[1]!).split("; ")),
			);
			return acc;
		},
		Object.fromEntries(
			Object.entries(entries[0]?.properties ?? {}).map((e) => [e[0], [] as Array<string | number>]),
		),
	);
	return Object.fromEntries(
		Object.entries(reducedEntries).map((e) => [
			e[0],
			[...new Set(e[1].flat())].toSorted((a, b) => String(a).localeCompare(String(b))).join("; "),
		]),
	);
}

onMounted(() => {
	// Bundle MapLibre 6's worker and its shared module through Vite.
	setWorkerUrl(maplibreWorkerUrl);
	viewState = fittedViewState();

	map = new MaplibreMap({
		container: mapContainer.value!,
		style,
		center: [viewState.longitude, viewState.latitude],
		zoom: viewState.zoom,
		bearing: viewState.bearing,
		pitch: viewState.pitch,
		maxZoom: 20,
		interactive: false,
	});

	deck = new Deck({
		canvas: deckCanvas.value!,
		initialViewState: viewState,
		controller: true,
		onHover: ({ object, x, y }) => {
			if (!object) {
				tooltip.value = null;
				return;
			}
			if ("points" in object) {
				tooltip.value = {
					x,
					y,
					entry: _joinEntries(object.points) as unknown as LocatedEntry,
				};
			} else {
				tooltip.value = {
					x,
					y,
					entry: object.properties,
					entries: object.properties.entries,
					details: object.properties.details,
				};
			}
		},
		onViewStateChange: ({ viewState: next }) => {
			viewState = next as typeof INITIAL_VIEW_STATE;
			map?.jumpTo({
				center: [next.longitude, next.latitude],
				zoom: next.zoom,
				bearing: next.bearing,
				pitch: next.pitch,
			});
		},
		layers: createLayers(),
	});

	updateKriging();
});

watch(
	() => [props.data, props.links, props.highlight, radius.value, activeLayer.value, mapMode.value],
	() => {
		deck?.setProps({ layers: createLayers() });
	},
);

watch(() => [props.data, props.colors, mapMode.value], updateKriging);

watch(krigingImage, () => {
	deck?.setProps({ layers: createLayers() });
});

onBeforeUnmount(() => {
	const gl = deckCanvas.value?.getContext("webgl2");
	deck?.finalize();
	deck = null;
	gl?.getExtension("WEBGL_lose_context")?.loseContext();
	map?.remove();
	map = null;
});

const t = useTranslations();

const areaMapModeItems = [
	{ label: t("MapsPage.controls.point-map"), value: "point", icon: "i-lucide-map-pin" },
	{ label: t("MapsPage.controls.voronoi"), value: "voronoi", icon: "i-gis-polygon-o" },
	{
		label: t("MapsPage.controls.kriging"),
		value: "kriging",
		icon: "i-carbon-heat-map-02",
		tooltip: t("MapsPage.controls.kriging-tooltip"),
	},
	{ label: t("MapsPage.controls.hexagon"), value: "hexagon", icon: "i-lucide-hexagon" },
];

const layerItems = computed(() =>
	(
		[
			{ value: "none", icon: "i-lucide-eye-off" },
			{ value: "regions", icon: "i-lucide-shapes" },
			{ value: "bundeslaender", icon: "i-lucide-map" },
		] as const
	).map((item) => ({
		label: t(`MapsPage.controls.layers.${item.value}`),
		icon: item.icon,
		type: "checkbox" as const,
		checked: activeLayer.value === item.value,
		onUpdateChecked() {
			activeLayer.value = item.value;
		},
	})),
);
</script>

<template>
	<div class="relative size-full">
		<div
			v-if="controls"
			class="absolute top-4 left-1/2 h-12 z-20 bg-card py-4 px-0.5 border border-border rounded-lg flex gap-2 text-xs -translate-x-1/2 items-center shadow-lg"
		>
			<UTabs
				v-model="mapMode"
				class="w-fit"
				color="neutral"
				:content="false"
				:items="areaMapModeItems"
				:ui="{
					list: 'bg-card rounded-lg p-1',
					indicator: 'bg-foreground text-background',
					trigger:
						'px-4 py-2 whitespace-nowrap data-[state=inactive]:text-muted-foreground data-[state=active]:text-background text-xs',
				}"
				variant="pill"
			>
				<template #default="{ item }">
					<UTooltip
						v-if="item.tooltip"
						:content="{ side: 'bottom' }"
						:text="item.tooltip"
						:ui="{ content: 'h-auto max-w-xs', text: 'whitespace-normal' }"
					>
						<span>{{ item.label }}</span>
					</UTooltip>
					<template v-else>{{ item.label }}</template>
				</template>
			</UTabs>
			<template v-if="mapMode === 'hexagon'">
				<USeparator orientation="vertical"></USeparator>
				<span class="uppercase text-muted-foreground font-semibold">{{
					t("MapsPage.controls.radius")
				}}</span>
				<USlider
					v-model="radius"
					class="w-36"
					color="neutral"
					:max="hexagonRadius.max"
					:min="hexagonRadius.min"
					size="xs"
					:step="hexagonRadius.step"
				>
				</USlider>
				<span class="text-muted-foreground mr-4">{{ (radius / 1000).toFixed(1) }} km</span>
			</template>
			<UIcon
				v-if="mapMode === 'kriging' && krigingComputing"
				class="size-4 mr-3 animate-spin text-muted-foreground"
				name="i-lucide-loader-circle"
			/>
		</div>
		<div class="absolute top-4 left-4 z-20 flex gap-4 flex-col">
			<div class="bg-card border border-border rounded-lg text-xs shadow-lg flex flex-col">
				<UButton
					class="rounded-b-none aspect-square justify-center"
					color="neutral"
					variant="outline"
					@click="zoomBy(1)"
				>
					<PlusIcon class="size-4"></PlusIcon>
					<span class="sr-only">{{ t("MapsPage.controls.zoom-in") }}</span>
				</UButton>
				<UButton
					class="rounded-t-none aspect-square justify-center"
					color="neutral"
					variant="outline"
					@click="zoomBy(-1)"
				>
					<MinusIcon class="size-4"></MinusIcon>
					<span class="sr-only">{{ t("MapsPage.controls.zoom-out") }}</span>
				</UButton>
			</div>
			<UDropdownMenu
				:content="{ align: 'start', side: 'right' }"
				:items="layerItems"
				:modal="false"
			>
				<button
					class="bg-background hover:bg-elevated p-3 border border-border rounded-lg text-xs shadow-lg"
					:class="{ 'text-background bg-foreground hover:bg-foreground': activeLayer !== 'none' }"
					type="button"
				>
					<span class="sr-only">{{ t("MapsPage.controls.toggle-layers") }}</span>
					<LayersIcon class="size-4"></LayersIcon>
				</button>
			</UDropdownMenu>
		</div>

		<div ref="mapContainer" class="size-full absolute inset-0"></div>
		<canvas ref="deckCanvas" class="size-full absolute inset-0"></canvas>

		<MapTooltip
			v-if="tooltip"
			class="absolute z-30 pointer-events-none max-w-xs -translate-x-1/2 -translate-y-[calc(100%+12px)]"
			:details="tooltip.details"
			:entries="tooltip.entries"
			:entry="tooltip.entry"
			:style="{ left: `${tooltip.x}px`, top: `${tooltip.y}px` }"
		/>
	</div>
</template>
