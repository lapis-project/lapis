<script lang="ts" setup>
import "v-onboarding/dist/style.css";

import { keyByToMap } from "@acdh-oeaw/lib";
import { refDebounced } from "@vueuse/core";
import type { MapGeoJSONFeature } from "maplibre-gl";
import { useRoute, useRouter } from "nuxt/app";
import type {
	LocationQueryRaw,
	LocationQueryValue,
	RouteLocationNormalizedLoaded,
} from "vue-router";

import austriaGeoBoundaries from "#layers/ui/app/assets/data/austria-lexat21-optimized.geojson.json";
import dialectRegions from "#layers/ui/app/assets/data/dialektregionen-lexat21-optimized.geojson.json";
import {
	groupDisplayLabel,
	normaliseGroups,
	type VariantGroup,
} from "#layers/ui/app/utils/variant-groups";
import {
	getSortedVariants,
	processUniqueVariants,
} from "#layers/ui/app/utils/variant-percentages.ts";
import {
	basemapOptions,
	getRegisterOptions,
	regions,
	registerGroups,
	specialOrder,
	stateCapitalsList,
} from "@/assets/data/static-filter-data";
import type { TableColumn } from "@/components/data-table.vue";
import type StimulusDialog from "@/components/stimulus-dialog.vue";
import { DEFAULT_DATASET_ID } from "@/composables/use-dataset-store";
import { useMapColors } from "@/composables/use-map-colors";
import { useQuestions } from "@/composables/use-questions";
import type {
	RegionFeature,
	SurveyResponse,
	SurveyResponseProperty,
} from "@/types/feature-collection";
import type { LocationOption } from "@/types/location-option";
import type { GeoJsonFeature } from "@/utils/create-geojson-feature";
import {
	datasetQuestions,
	datasetResponses,
	matchesDatasetAge,
	resolveDatasetQuestion,
} from "@/utils/dataset";
import { countUniqueVariants } from "@/utils/variant-helper";

import CopyToClipboard from "./copy-to-clipboard.vue";

const t = useTranslations();
const router = useRouter();
const route = useRoute();
const env = useRuntimeConfig();
const localePath = useLocalePath();

const datasetStore = useDatasetStore();
const selectedDatasetId = ref(
	typeof route.query.dataset === "string" ? route.query.dataset : DEFAULT_DATASET_ID,
);
const customDataset = computed(() =>
	datasetStore.customDatasets.find((dataset) => dataset.id === selectedDatasetId.value),
);
const isCustomDataset = computed(() => customDataset.value !== undefined);
const datasetOptions = computed(() => [
	{ label: t("DatasetSwitcher.default-dataset"), value: DEFAULT_DATASET_ID },
	...datasetStore.customDatasets.map((dataset) => ({ label: dataset.name, value: dataset.id })),
]);
const registerOptions = computed(() => {
	if (!customDataset.value) return getRegisterOptions(t);
	return [
		{ label: t("MapsPage.selection.register.show-all"), value: "all", level: 0 },
		...[...new Set(customDataset.value.entries.map((entry) => entry.register))]
			.filter(Boolean)
			.map((label, index) => ({ label, value: `custom-${index}`, level: 1 })),
	];
});

const popover = ref<{ coordinates: [number, number]; entities: Array<SurveyResponse> } | null>(
	null,
);
const onboardingWrapper = ref<{ startOnboarding: () => void } | null>(null);

const { colors, specialColors, resetColors } = useMapColors();

const activeSurveyRounds = ref<Array<string>>(["1", "2"]);
const { questions, status: questionsStatus } = await useQuestions(() =>
	activeSurveyRounds.value.length === 1 ? activeSurveyRounds.value[0] : undefined,
);

const mappedQuestions = computed(() => {
	if (customDataset.value) return datasetQuestions(customDataset.value.entries);
	return (
		questions.value?.map((q) => ({
			id: q.id,
			value: q.id.toString(),
			label: q.phenomenon_name ?? "n/A",
		})) ?? null
	);
});

const activeAgeGroup = ref([0, 100]);
const activeLocations = ref<Array<LocationOption>>([]);
const changedColors = ref<Record<string, string>>({});
const debouncedActiveAgeGroup = refDebounced(activeAgeGroup, 250);
const activeBasemap = ref<string>("https://basemaps.cartocdn.com/gl/positron-gl-style/style.json");
const activeQuestion = ref<{ id: number; value: string; label: string } | undefined>(undefined);
const activeRegisters = ref<Array<string>>(["all"]);
const activeVariants = ref<Array<string>>(["all"]);
const mapExpanded = ref<boolean>(false);
const simplifiedView = ref<boolean>(false);
const showRegionNames = ref<boolean>(false);
const showRegions = ref<boolean>(true);
const showStateCapitals = ref<boolean>(true);
const showUrbanLocations = ref<boolean>(true);
const open = ref(false);
const sidebarOpen = ref(false);
const showVariantCounts = ref(false);
const showVariantPercentages = ref<boolean>(true);
const highlightedRegion = ref<string>("");

const activeQuestionId = computed(() => {
	return activeQuestion.value?.id || undefined;
	// return mappedQuestions.value?.find((q) => q.value === activeQuestion.value)?.id;
});

const stimulusDialogRef = ref<InstanceType<typeof StimulusDialog> | null>(null);

function handleShowImage() {
	if (isCustomDataset.value) return;
	stimulusDialogRef.value?.openDialog();
}

const surveyRoundOptions = computed(() => {
	const hasSingleSelection = activeSurveyRounds.value.length === 1;

	return [
		{
			value: "1",
			label: t("MapsPage.selection.survey.options.one"),
			disabled: hasSingleSelection && activeSurveyRounds.value.includes("1"),
		},
		{
			value: "2",
			label: t("MapsPage.selection.survey.options.two"),
			disabled: hasSingleSelection && activeSurveyRounds.value.includes("2"),
		},
	];
});

const updateActiveSurveyRounds = (selection: Array<string>) => {
	if (selection.length > 0) {
		activeSurveyRounds.value = selection;
	}
};

const apiQuestionId = computed(() => (isCustomDataset.value ? undefined : activeQuestionId.value));
const { data: questionData, execute: fetchQuestionData } = await useFetch<Array<SurveyResponse>>(
	"/questions",
	{
		immediate: false,
		watch: false,
		query: { phenomenonId: apiQuestionId, projectId: "1", surveyIds: activeSurveyRounds },
		baseURL: env.public.apiBaseUrl,
		method: "get",
	},
);

watch(
	[activeQuestionId, activeSurveyRounds, isCustomDataset],
	() => {
		if (!isCustomDataset.value) void fetchQuestionData();
	},
	{ immediate: true, deep: true },
);

const entities = computed((): Array<RegionFeature> => {
	return dialectRegions.features;
});

const points = computed(() => {
	let features = customDataset.value
		? datasetResponses(customDataset.value.entries, activeQuestion.value?.label ?? "")
		: (questionData.value ?? []);

	features.forEach((f) => {
		if (Array.isArray(f.informants)) {
			// Filter out "Keine Angabe" answers in each coalesce entry
			f.informants.forEach((entry) => {
				entry.answers = entry.answers.filter(
					(answer) => answer.annotation.toLowerCase() !== "keine angabe",
				);
			});

			// Remove coalesce entries whose answers array is now empty
			f.informants = f.informants.filter((entry) => entry.answers.length > 0);
		}
		if (!isCustomDataset.value) f.id = `${f.plz.toString()}-${f.place_name}`;
	});

	// only entries with coordinates are considered valid points
	// let filteredFeatures = features.filter((f) => f.geometry.coordinates);

	if (!activeRegisters.value.includes("all")) {
		const activeRegisterLabels: Array<string> = [];
		for (const register of activeRegisters.value) {
			const label = registerOptions.value.find((r) => r.value === register)?.label;
			if (label) activeRegisterLabels.push(label);
		}

		features = features
			.map((feature) => {
				const filteredProperties = feature.informants
					.map((property) => {
						const filteredAnswers = property.answers.filter((answer) =>
							activeRegisterLabels.includes(answer.variety),
						);
						return { ...property, answers: filteredAnswers };
					})
					.filter((property) => property.answers.length > 0);

				return { ...feature, informants: filteredProperties };
			})
			.filter((feature) => feature.informants.length > 0);
	}

	return features;
});

/**
 * Reduce size of geojson payload, which has an impact on performance, because `maplibre-gl` will
 * serialize geojson features when sending them to the webworker.
 */
const features = computed(() => {
	return entities.value.map((entity) => {
		return createSimpleGeoJsonFeature(entity);
	});
});

const geoOutline = computed(() => {
	return austriaGeoBoundaries.features.map((entity) => {
		return createOutlineGeoJsonFeature(entity);
	});
});

const mappedColors = computed(() => {
	const colorMap: Record<string, string> = {};

	const tempColors = [...colors.value];

	uniqueVariants.value.forEach((u, i) => {
		// apply distinct colors for "irrelevant" and "sonstige"
		if (Object.keys(specialOrder).includes(u.anno)) {
			const specialColor = specialColors.value[u.anno];
			if (specialColor) {
				tempColors[i] = specialColor;
			}
		}
		const color = tempColors[i];

		if (color) {
			colorMap[u.anno] = color;
		}
	});
	for (const group of variantGroups.value) {
		const color = colorMap[group.variants[0] ?? ""];
		if (color)
			group.variants.forEach((variant) => {
				colorMap[variant] = color;
			});
	}
	return colorMap;
});

const filteredPoints = computed(() => {
	let filteredPoints = points.value;
	if (activeVariants.value.length && !activeVariants.value.includes("all")) {
		filteredPoints = filteredPoints
			.map((entry) => {
				const filteredCoalesce = entry.informants // Make sure this is referring to 'coalesce'
					.map((property) => {
						const filteredAnswers = property.answers.filter((answer) =>
							activeVariants.value.includes(answer.annotation),
						);
						return { ...property, answers: filteredAnswers };
					})
					.filter((property) => property.answers.length > 0);

				return { ...entry, informants: filteredCoalesce }; // Properly assign the filtered coalesce here
			})
			.filter((entry) => entry.informants.length > 0); // Filter out entries with no remaining coalesce properties
	}

	filteredPoints = filteredPoints
		.map((item) => {
			const filteredProperties = item.informants.filter((prop) => {
				if (isCustomDataset.value)
					return matchesDatasetAge(
						prop.age,
						debouncedActiveAgeGroup.value[0] ?? 0,
						debouncedActiveAgeGroup.value[1] ?? 100,
					);
				const ageBounds = prop.age.split("-");
				return (
					parseInt(ageBounds[0]!) >= (debouncedActiveAgeGroup.value[0] ?? 0) &&
					parseInt(ageBounds[1]!) < (debouncedActiveAgeGroup.value[1] ?? 100)
				);
			});

			return {
				...item,
				informants: filteredProperties,
			};
		})
		.filter((item) => item.informants.length > 0);

	let visibleLocationPoints = structuredClone(filteredPoints);
	if (!showStateCapitals.value) {
		visibleLocationPoints = visibleLocationPoints.filter(
			(p) => !stateCapitalsList.includes(p.place_name),
		);
	}
	if (!showUrbanLocations.value) {
		visibleLocationPoints = visibleLocationPoints.filter((p) =>
			stateCapitalsList.includes(p.place_name),
		);
	}
	if (activeLocations.value.length) {
		const activeLocationLabels = activeLocations.value.map((a) => a.label);
		visibleLocationPoints = visibleLocationPoints.filter((p) =>
			activeLocationLabels.includes(p.place_name),
		);
	}
	return visibleLocationPoints;
});

// const dataPoints = computed(() => {
// 	const geoJsonPoints = filteredPoints.value.map((entity) => {
// 		return createGeoJsonFeature(entity, mappedColors.value);
// 	});

// 	return geoJsonPoints.sort((a, b) => b.properties.answerCount! - a.properties.answerCount!);
// });

const dataPoints = computed(() => {
	const visibleLocationPoints = structuredClone(groupedPoints.value);
	const geoJsonPoints = visibleLocationPoints.map((entity) => {
		return createGeoJsonFeature(entity, groupedColors.value);
	});

	return geoJsonPoints.toSorted((a, b) => b.properties.answerCount! - a.properties.answerCount!);
});

// const stateCapitals = computed(() => {
// 	const stateCapitalPoints = filteredPoints.value.filter(p => stateCapitalsList.includes(p.placeName))
// 	return stateCapitalPoints.map((entity) => {
// 		return createGeoJsonFeature(entity, mappedColors.value);
// 	});
// })

const entitiesById = computed(() => {
	return keyByToMap(filteredPoints.value, (entity) => {
		return entity.id;
	});
});

const filteredUniqueVariants = computed(() =>
	processUniqueVariants(countUniqueVariants(groupedPoints.value), specialOrder),
);

const uniqueVariants = computed(() => {
	const countedUniqueVariants = countUniqueVariants(points.value);
	return getSortedVariants(countedUniqueVariants);
});

const groupsByQuestion = ref<Record<string, Array<VariantGroup>>>({});
const groupScope = computed(() =>
	JSON.stringify([selectedDatasetId.value, activeQuestion.value?.value]),
);
const variantGroups = computed({
	get: () =>
		normaliseGroups(
			groupsByQuestion.value[groupScope.value] ?? [],
			uniqueVariants.value.map((variant) => variant.anno),
		),
	set: (groups: Array<VariantGroup>) => {
		groupsByQuestion.value[groupScope.value] = groups;
	},
});
const groupIdsByVariant = computed(
	() =>
		new Map(
			variantGroups.value.flatMap((group) =>
				group.variants.map((variant) => [variant, group.id] as const),
			),
		),
);
const groupedColors = computed(() =>
	Object.fromEntries(
		variantGroups.value.map((group) => [
			group.id,
			mappedColors.value[group.variants[0] ?? ""] ?? "#777777",
		]),
	),
);
const groupLabels = computed(() =>
	Object.fromEntries(variantGroups.value.map((group) => [group.id, groupDisplayLabel(group)])),
);
const groupedPoints = computed(() =>
	filteredPoints.value.map((point) => ({
		...point,
		informants: point.informants.map((informant) => ({
			...informant,
			answers: informant.answers.map((answer) => ({
				...answer,
				annotation: groupIdsByVariant.value.get(answer.annotation) ?? answer.annotation,
			})),
		})),
	})),
);

const legendEntries = computed(() =>
	filteredUniqueVariants.value.map((variant) => ({
		id: variant.anno,
		label: groupLabels.value[variant.anno] ?? variant.anno,
		color: groupedColors.value[variant.anno],
		count: variant.count,
		percentage: variant.percentage,
		italic: !Object.keys(specialOrder).includes(variant.anno),
	})),
);

const uniqueVariantsOptions = computed<Array<{ label: string; value: string }>>(() => {
	const variantOptions = uniqueVariants.value
		.map((variant) => ({
			label: variant.anno,
			value: variant.anno,
		}))
		.toSorted((a, b) => {
			const priorityA = specialOrder[a.value] ?? 0;
			const priorityB = specialOrder[b.value] ?? 0;

			return priorityB - priorityA;
		});

	variantOptions.unshift({
		label: t("MapsPage.selection.register.show-all") || "Alle anzeigen",
		value: "all",
	});

	return variantOptions;
});

const updateActiveVariants = (selection: Array<string>) => {
	const wasAllSelected = activeVariants.value.includes("all");
	const isAllSelected = selection.includes("all");

	if (isAllSelected && !wasAllSelected) {
		// Selecting "all" replaces any individual variants.
		activeVariants.value = ["all"];
	} else if (isAllSelected) {
		// Selecting an individual variant while "all" is active makes it the new selection.
		activeVariants.value = selection.filter((variant) => variant !== "all");
	} else {
		// An empty selection has the same filter semantics as "all", so keep the state explicit.
		activeVariants.value = selection.length > 0 ? selection : ["all"];
	}
};

function onLayerClick(features: Array<MapGeoJSONFeature & Pick<GeoJsonFeature, "properties">>) {
	const entitiesMap = new Map<number, SurveyResponse>();
	for (const feature of features) {
		const entity = entitiesById.value.get(feature.properties.id);
		if (entity != null) {
			entitiesMap.set(feature.properties.id, entity);
		}
	}
	const entities = Array.from(entitiesMap.values());
	let coordinates = null;
	for (const entity of entities) {
		coordinates = [entity.lon, entity.lat];
	}
	if (coordinates) {
		popover.value = {
			coordinates: coordinates as [number, number],
			entities,
		};
	}
}

type OccurrenceCount = Record<
	string,
	{
		varieties: Record<string, number>;
		total: number; // sum of all variety counts for that annotation
		percentage?: string;
	}
>;

interface ProcessedItem {
	index: number;
	annotation: string;
	varieties: Record<string, number>;
	total: number;
	rawPercentage: number;
	floored: number;
	remainder: number;
	percentage?: string;
}

// TODO refactor with processUniqueVariants logic in mind
const countOccurrences = (properties: Array<SurveyResponseProperty>): OccurrenceCount => {
	const occurrenceCount = properties.reduce(
		(acc, prop) => {
			for (const { annotation, variety } of prop.answers) {
				acc[annotation] = acc[annotation] || {};
				acc[annotation][variety] = (acc[annotation][variety] || 0) + 1;
			}
			return acc;
		},
		{} as Record<string, Record<string, number>>,
	);

	const unsortedArray = Object.entries(occurrenceCount).map(([annotation, varieties]) => ({
		annotation,
		varieties,
		total: Object.values(varieties).reduce((sum, c) => sum + c, 0),
	}));

	unsortedArray.sort((a, b) => {
		const aOrder = specialOrder[a.annotation] ?? 0;
		const bOrder = specialOrder[b.annotation] ?? 0;
		// Higher specialOrder first
		if (aOrder !== bOrder) return bOrder - aOrder;
		// Then by total descending
		return b.total - a.total;
	});

	// If nothing in total, return empty
	const grandTotal = unsortedArray.reduce((sum, item) => sum + item.total, 0);
	if (grandTotal === 0) {
		return {};
	}

	// Largest-remainder method for integer percentages
	const processed: Array<ProcessedItem> = unsortedArray.map((item, index) => {
		const rawPercentage = (item.total / grandTotal) * 100;
		const floored = Math.floor(rawPercentage);
		return {
			...item,
			index,
			rawPercentage,
			floored,
			remainder: rawPercentage - floored,
		};
	});

	const totalFloored = processed.reduce((sum, p) => sum + p.floored, 0);
	let remainderToDistribute = 100 - totalFloored;

	processed.sort((a, b) => b.remainder - a.remainder);

	for (const item of processed) {
		if (remainderToDistribute <= 0) break;
		if (item.rawPercentage > 0) {
			item.floored++;
			remainderToDistribute--;
		}
	}

	processed.sort((a, b) => a.index - b.index);

	for (const item of processed) {
		// If raw is between 0 and 1, show "<1"
		if (item.rawPercentage > 0 && item.rawPercentage < 1) {
			item.percentage = "<1";
		} else {
			item.percentage = String(item.floored);
		}
	}

	const result: OccurrenceCount = {};
	for (const { annotation, varieties, total, percentage } of processed) {
		result[annotation] = { varieties, total, percentage: percentage! };
	}

	return result;
};

const getEntityOccurrences = (entity: SurveyResponse) => {
	return countOccurrences(entity.informants ?? []);
};

const getEntityTotal = (entity: SurveyResponse) => {
	const occurrences = getEntityOccurrences(entity);
	return Object.values(occurrences).reduce((sum, item) => sum + item.total, 0);
};

const numberOfInformants = computed(() => {
	return filteredPoints.value.reduce((count, obj) => {
		return count + obj.informants.length;
	}, 0);
});

type LocationCount = { location: string; variant: string; count: number; register: string };
type RegisterCount = { variant: string; countDia: number; countSt: number; totalCount: number };
type PlaceCoordinates = Pick<SurveyResponse, "lon" | "lat"> & { location: string };

const locationCountsByCoordinates = computed(() => {
	const rows = new Map<string, LocationCount & PlaceCoordinates>();
	for (const { place_name: location, lon, lat, informants } of filteredPoints.value) {
		for (const { answers } of informants) {
			for (const { annotation: variant, variety: register } of answers) {
				const key = JSON.stringify([location, lon, lat, variant, register]);
				const row = rows.get(key);
				if (row) row.count += 1;
				else rows.set(key, { location, variant, count: 1, register, lon, lat });
			}
		}
	}
	return [...rows.values()];
});

const tableData = computed(() => {
	const rows = new Map<string, LocationCount>();
	for (const { location, variant, count, register } of locationCountsByCoordinates.value) {
		const key = JSON.stringify([location, variant, register]);
		const row = rows.get(key);
		if (row) row.count += count;
		else rows.set(key, { location, variant, count, register });
	}
	return [...rows.values()];
});

const registerCountsByLocation = computed(() => {
	const rows = new Map<string, RegisterCount & PlaceCoordinates>();
	for (const {
		location,
		variant,
		count,
		register,
		lon,
		lat,
	} of locationCountsByCoordinates.value) {
		const key = JSON.stringify([location, lon, lat, variant]);
		let row = rows.get(key);
		if (!row) {
			row = { variant, countDia: 0, countSt: 0, totalCount: 0, location, lon, lat };
			rows.set(key, row);
		}
		if (registerGroups[0]?.values.includes(register)) row.countDia += count;
		if (registerGroups[1]?.values.includes(register)) row.countSt += count;
		row.totalCount = row.countDia + row.countSt;
	}
	return [...rows.values()];
});

const tableDataForRegisters = computed(() => {
	const rows = new Map<string, RegisterCount>();
	for (const { variant, countDia, countSt, totalCount } of registerCountsByLocation.value) {
		const row = rows.get(variant);
		if (row) {
			row.countDia += countDia;
			row.countSt += countSt;
			row.totalCount += totalCount;
		} else {
			rows.set(variant, { variant, countDia, countSt, totalCount });
		}
	}
	return [...rows.values()];
});

const fullRoute = computed(() => {
	return env.public.appBaseUrl + route.fullPath;
});

const columnsLocations = ref<Array<TableColumn>>([
	{
		label: t("MapsPage.table.locations.location.header"),
		value: "location",
		sortable: true,
		footer: t("MapsPage.table.locations.location.footer"),
	},
	{ label: t("MapsPage.table.locations.variant"), value: "variant", sortable: true },
	{ label: t("MapsPage.table.locations.count"), value: "count", sortable: true, sum: true },
	{
		label: t("MapsPage.table.locations.register.header"),
		value: "register",
		sortable: true,
		footer: t("MapsPage.table.locations.register.footer"),
	},
]);

const columnsRegisters = ref<Array<TableColumn>>([
	{
		label: t("MapsPage.table.registers.variant.header"),
		value: "variant",
		sortable: true,
		footer: t("MapsPage.table.registers.variant.footer"),
	},
	{ label: t("MapsPage.table.registers.countDia"), value: "countDia", sortable: true, sum: true },
	{ label: t("MapsPage.table.registers.countSt"), value: "countSt", sortable: true, sum: true },
	{
		label: t("MapsPage.table.registers.totalCount"),
		value: "totalCount",
		sortable: true,
		sum: true,
	},
]);

const coordinateColumns = [
	{ label: t("DataTable.longitude"), value: "lon" },
	{ label: t("DataTable.latitude"), value: "lat" },
];

const downloadFileName = computed(() => {
	const name = `${customDataset.value?.name ?? ""} ${activeQuestion.value?.label ?? ""}`
		.normalize("NFKD")
		.toLowerCase()
		.replace(/\p{M}/gu, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-/, "")
		.slice(0, 100)
		.replace(/-$/, "");
	return `lexat21-map-${name || activeQuestionId.value || "data"}`;
});

const locationDownload = computed(() => ({
	data: locationCountsByCoordinates.value,
	columns: [...columnsLocations.value, ...coordinateColumns],
	fileName: `${downloadFileName.value}-locations`,
}));

const registerDownload = computed(() => ({
	data: registerCountsByLocation.value,
	columns: [
		...columnsRegisters.value,
		{ label: t("MapsPage.table.locations.location.header"), value: "location" },
		...coordinateColumns,
	],
	fileName: `${downloadFileName.value}-registers`,
}));

const getQueryArray = (
	route: RouteLocationNormalizedLoaded,
	key: string,
): Array<LocationQueryValue> => {
	const value = route.query[key];
	if (Array.isArray(value)) return value;
	if (typeof value === "string") return [value];
	return [];
};

const updateUrlParams = async () => {
	const queryObject: LocationQueryRaw = {};
	Object.entries(route.query).forEach(([key, value]) => {
		if (!["a", "q", "r", "v", "c", "sv", "sr", "dataset"].includes(key)) {
			queryObject[key] = value;
		}
	});
	if (selectedDatasetId.value !== DEFAULT_DATASET_ID) queryObject.dataset = selectedDatasetId.value;
	if (!isCustomDataset.value && activeSurveyRounds.value.length > 0) {
		queryObject.sr = activeSurveyRounds.value;
	}
	if (activeAgeGroup.value.length > 0) {
		queryObject.a = activeAgeGroup.value.toString();
	}
	if (activeQuestion.value) {
		queryObject.q = activeQuestion.value.value;
	}
	if (activeRegisters.value.length > 0) {
		queryObject.r = activeRegisters.value;
	}
	if (activeVariants.value.length > 0) {
		queryObject.v = activeVariants.value;
	}
	queryObject.sv = simplifiedView.value.toString();

	const colors = Object.values(changedColors.value);
	if (colors.length > 0) {
		queryObject.c = colors;
	}
	await router.replace({
		query: queryObject,
	});
};

const resetSelection = async (omit?: Array<"age" | "question" | "register" | "survey">) => {
	if (!omit?.includes("age")) {
		activeAgeGroup.value = [0, 100];
	}
	if (!omit?.includes("question")) {
		activeQuestion.value = undefined;
	}
	if (!omit?.includes("register")) {
		activeRegisters.value = ["all"];
	}
	activeVariants.value = ["all"];
	activeLocations.value = [];
	popover.value = null;
	changedColors.value = {};
	if (!omit?.includes("survey")) {
		activeSurveyRounds.value = ["1", "2"];
	}
	await updateUrlParams();
};

const fallbackQuestion = {
	id: 11,
	value: "11",
	label: "AUGENLID",
};

// Serialize the random seed so server rendering and hydration choose the same question.
const initialQuestionSeed = useState(`map-initial-question-${useId()}`, () => Math.random());

const initializeFromUrl = () => {
	if (selectedDatasetId.value !== DEFAULT_DATASET_ID && !customDataset.value) return false;
	// flag to track if we generated local state
	let requiresUrlUpdate = false;

	const ageParams = getQueryArray(route, "a");
	if (ageParams.length > 0 && ageParams[0]) {
		activeAgeGroup.value = ageParams[0].split(",").map(Number);
	}

	const questionParam = route.query.q;
	if (isCustomDataset.value) {
		activeQuestion.value = resolveDatasetQuestion(mappedQuestions.value ?? [], questionParam);
		requiresUrlUpdate = activeQuestion.value?.value !== questionParam;
	} else if (typeof questionParam === "string" && questionParam !== "") {
		activeQuestion.value =
			mappedQuestions.value?.find((m) => m.value === questionParam) ?? fallbackQuestion;
	} else if (mappedQuestions.value && mappedQuestions.value.length > 0) {
		// Pick a random question if none is specified in the URL
		const randomIndex = Math.floor(initialQuestionSeed.value * mappedQuestions.value.length);
		const randomQuestion = mappedQuestions.value[randomIndex];

		if (randomQuestion) {
			activeQuestion.value = randomQuestion;
			requiresUrlUpdate = true; // flag that we need to sync this new random state to the URL
		}
	}

	const surveyParams = getQueryArray(route, "sr");
	if (surveyParams.length > 0) {
		const params = surveyParams.map(String);
		activeSurveyRounds.value = params;
	} else {
		activeSurveyRounds.value = ["1", "2"];
	}

	const registerParams = getQueryArray(route, "r");
	if (registerParams.length > 0) {
		activeRegisters.value = registerParams.map(String);
	}
	const variantParams = getQueryArray(route, "v");
	if (variantParams.length > 0) {
		activeVariants.value = variantParams.map(String);
	}
	const simplifiedViewParam = route.query.sv;
	if (typeof simplifiedViewParam === "string") {
		simplifiedView.value = simplifiedViewParam !== "false";
	}

	const colorParams = getQueryArray(route, "c");
	if (colorParams.length > 0) {
		colorParams.forEach((entry) => {
			if (entry) {
				// split string into index, hexcode and optional key for special colors
				const [index, hexCode, key] = entry.split("-");
				if (index && hexCode) {
					if (key === "i") {
						specialColors.value.irrelevant = hexCode;
					} else if (key === "s") {
						specialColors.value.sonstige = hexCode;
					} else {
						colors.value[Number(index)] = hexCode;
					}
					changedColors.value[index] = `${index}-${hexCode}${key ? `-${key}` : ""}`;
				}
			}
		});
	}

	// Wait until hydration finishes before changing the URL.
	return requiresUrlUpdate;
};

const setAgeGroup = (newValues: Array<number>) => {
	activeAgeGroup.value = newValues;
};

const handleColorUpdate = (index: number, newColor: string) => {
	let key = Object.keys(mappedColors.value)[index];
	if (key === "irrelevant") {
		specialColors.value.irrelevant = newColor;
		key = "i";
	} else if (key === "sonstige") {
		specialColors.value.sonstige = newColor;
		key = "s";
	} else {
		colors.value[index] = newColor;
		key = undefined;
	}
	// keep track of every color change to save them in url params
	changedColors.value[index] = `${index}-${newColor}${key ? `-${key}` : ""}`;
	updateUrlParams();
};

const capitalsOnly = computed(() => Boolean(showStateCapitals.value && !showUrbanLocations.value));

const postAlias = computed(() => {
	if (isCustomDataset.value) return undefined;
	return questions.value?.find((q) => q.id === activeQuestionId.value)?.post_alias;
});

const needsInitialUrlUpdate = initializeFromUrl();
onMounted(() => {
	if (needsInitialUrlUpdate) void updateUrlParams();
});

const highlightRegion = (regionName: string) => {
	highlightedRegion.value = regionName;
};

const goToArticlePage = async (): Promise<void> => {
	if (postAlias.value) {
		window.open(postAlias.value, "_blank");
	}
};

const goToDbPage = async (): Promise<void> => {
	await navigateTo({
		path: localePath("/db"),
		query: route.query,
	});
};

// ONBOARDING
const steps = [
	{
		attachTo: { element: "#welcome" },
		content: {
			title: "Onboarding.Map-Onboarding.welcome.title",
			description: "Onboarding.Map-Onboarding.welcome.description",
		},
	},
	{
		attachTo: { element: "#phenomenon" },
		content: {
			title: "Onboarding.Map-Onboarding.phenomenon.title",
			description: "Onboarding.Map-Onboarding.phenomenon.description",
		},
	},
	{
		attachTo: { element: "#register" },
		content: {
			title: "Onboarding.Map-Onboarding.register.title",
			description: "Onboarding.Map-Onboarding.register.description",
		},
	},
	{
		attachTo: { element: "#reset" },
		content: {
			title: "Onboarding.Map-Onboarding.reset.title",
			description: "Onboarding.Map-Onboarding.reset.description",
		},
	},
	{
		attachTo: { element: "#advanced" },
		content: {
			title: "Onboarding.Map-Onboarding.advanced.title",
			description: "Onboarding.Map-Onboarding.advanced.description",
		},
	},
	{
		attachTo: { element: "#about" },
		content: {
			title: "Onboarding.Map-Onboarding.about.title",
			description: "Onboarding.Map-Onboarding.about.description",
		},
	},
];

const activeLocationOptions = computed(() => {
	return Array.from(new Set(points.value.map((point) => point.place_name)))
		.toSorted((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }))
		.map((location) => ({ value: location, label: location }));
});

const onOnboardingFinished = () => {
	const timestamp = new Date().toISOString();
	localStorage.setItem("map-onboarding", JSON.stringify({ finishedAt: timestamp }));
};

onMounted(() => {
	const onboardingData = localStorage.getItem("map-onboarding");

	if (!onboardingData && selectedDatasetId.value === DEFAULT_DATASET_ID) {
		onboardingWrapper.value?.startOnboarding();
	} else if (onboardingData) {
		const { finishedAt } = JSON.parse(onboardingData);
		// eslint-disable-next-line no-console
		console.info("Onboarding completed at:", finishedAt);
	}
});

const resetOnboarding = () => {
	localStorage.removeItem("map-onboarding");
	onboardingWrapper.value?.startOnboarding();
};

watch([questions, questionsStatus], ([availableQuestions, status]) => {
	// Keep the selection while loading or on failure; only validate against a successful response.
	if (isCustomDataset.value || status !== "success" || !availableQuestions || !activeQuestion.value)
		return;

	if (!availableQuestions.some((question) => question.id === activeQuestion.value?.id)) {
		activeQuestion.value = undefined;
	}
});

watch(
	() => route.query.dataset,
	(id) => {
		selectedDatasetId.value = typeof id === "string" ? id : DEFAULT_DATASET_ID;
	},
);

let restoringDataset = false;
watch(customDataset, async (dataset, previous) => {
	// Browser storage arrives after hydration. Preserve the link's phenomenon and filters.
	if (dataset && !previous && route.query.dataset === dataset.id) {
		restoringDataset = true;
		const needsUrlUpdate = initializeFromUrl();
		await nextTick();
		if (needsUrlUpdate) await updateUrlParams();
		restoringDataset = false;
		return;
	}
	activeQuestion.value = mappedQuestions.value?.[0];
	await resetSelection(["question"]);
	resetColors();
});

function selectDataset(id: string) {
	selectedDatasetId.value = id;
}

watch(activeQuestion, async () => {
	if (restoringDataset) return;
	await resetSelection(["question", "survey"]);
	resetColors();
});

watch(
	activeSurveyRounds,
	async (selection, previousSelection) => {
		if (restoringDataset) return;
		if (selection.length < previousSelection.length) {
			showStateCapitals.value = true;
			showUrbanLocations.value = true;
			resetColors();
			await resetSelection(["survey"]);
		} else {
			popover.value = null;
			await updateUrlParams();
		}
	},
	{ deep: true },
);

watch(
	activeVariants,
	() => {
		popover.value = null;
	},
	{
		deep: true,
	},
);

watch(activeAgeGroup, async () => {
	popover.value = null;
	await updateUrlParams();
});

watch(simplifiedView, async () => {
	popover.value = null;
	await updateUrlParams();
});

watch(
	activeRegisters,
	async () => {
		if (restoringDataset) return;
		await resetSelection(["age", "question", "register", "survey"]);
	},
	{
		deep: true,
	},
);

watch(
	activeVariants,
	() => {
		if (!restoringDataset) void updateUrlParams();
	},
	{
		deep: true,
	},
);
</script>

<template>
	<div class="flex min-w-0">
		<div class="container @container relative min-w-0 flex-1 flex flex-col gap-5">
			<div v-if="datasetStore.customDatasets.length" class="flex flex-wrap items-center gap-3">
				<label for="map-dataset" class="text-sm font-semibold">{{
					t("DatasetSwitcher.label")
				}}</label>
				<USelect
					id="map-dataset"
					data-testid="dataset"
					:model-value="customDataset?.id ?? DEFAULT_DATASET_ID"
					:items="datasetOptions"
					class="min-w-64"
					@update:model-value="selectDataset"
				/>
				<UBadge v-if="isCustomDataset" color="warning" variant="subtle">{{
					t("DatasetSwitcher.custom-badge")
				}}</UBadge>
			</div>
			<p v-if="isCustomDataset" class="text-sm text-muted-foreground">
				{{ t("DatasetSwitcher.local-hint") }}
			</p>
			<div id="welcome">
				<div class="flex gap-2">
					<div class="min-w-0 grow rounded-lg border border-muted p-5">
						<div class="grid grid-cols-2 @4xl:grid-cols-4 gap-5">
							<div v-if="!isCustomDataset" id="surveyround">
								<div class="mb-1 ml-1 text-sm font-semibold align-center flex gap-1 items-center">
									{{ t("MapsPage.selection.survey.title") }}
									<UTooltip
										:content="{ side: 'top' }"
										:delay-duration="0"
										:text="t('MapsPage.selection.variable.tooltip')"
									>
										<UIcon name="i-lucide-info" class="size-4" />
									</UTooltip>
								</div>
								<USelect
									data-testid="survey"
									:disabled="isCustomDataset"
									:items="surveyRoundOptions"
									:model-value="activeSurveyRounds"
									multiple
									size="lg"
									class="w-full"
									@update:model-value="updateActiveSurveyRounds"
								/>
							</div>
							<div id="phenomenon">
								<div class="mb-1 ml-1 text-sm font-semibold flex gap-1 items-center">
									{{ t("MapsPage.selection.variable.title") }}
									<UTooltip
										:content="{ side: 'top' }"
										:delay-duration="0"
										:text="t('MapsPage.selection.variable.tooltip')"
									>
										<UIcon name="i-lucide-info" class="size-4" />
									</UTooltip>
								</div>
								<USelectMenu
									v-if="mappedQuestions?.length"
									v-model="activeQuestion"
									data-testid="questions"
									:items="mappedQuestions"
									size="lg"
									:placeholder="t('MapsPage.selection.variable.placeholder')"
									class="w-full"
								/>
							</div>
							<div id="register" class="[&>button]:w-full">
								<div class="mb-1 ml-1 text-sm font-semibold flex gap-1 items-center">
									{{ t("MapsPage.selection.register.title") }}
									<UTooltip
										:content="{ side: 'top' }"
										:delay-duration="0"
										arrow
										:text="t('MapsPage.selection.register.tooltip')"
									>
										<UIcon name="i-lucide-info" class="size-4" />
									</UTooltip>
								</div>
								<RegisterSelect
									v-model="activeRegisters"
									data-testid="registers"
									:options="registerOptions"
									:placeholder="t('MapsPage.selection.register.placeholder')"
								/>
							</div>
							<div id="variant">
								<div class="mb-1 ml-1 text-sm font-semibold flex gap-1 items-center">
									{{ t("MapsPage.selection.variants.title") }}
									<UTooltip
										:content="{ side: 'top' }"
										:delay-duration="0"
										arrow
										:text="t('MapsPage.selection.variants.tooltip')"
									>
										<UIcon name="i-lucide-info" class="size-4" />
									</UTooltip>
								</div>
								<USelect
									data-testid="variants"
									:model-value="activeVariants"
									multiple
									size="lg"
									:items="uniqueVariantsOptions"
									:placeholder="t('MapsPage.selection.variants.placeholder')"
									class="w-full"
									@update:model-value="updateActiveVariants"
								/>
							</div>
						</div>
						<UCollapsible v-model:open="open">
							<template #content>
								<hr class="mt-5 border-muted" />
								<div class="mt-4 grid grid-cols-2 @6xl:grid-cols-4 gap-5">
									<div id="age-group">
										<div class="ml-1 flex gap-1 text-sm font-semibold">
											{{ t("MapsPage.selection.age.title") }}
										</div>
										<div class="max-w-64 pl-1">
											<DualRangeSlider
												accessibility-label="Age Group"
												:max="100"
												:min="0"
												:step="5"
												:value="activeAgeGroup"
												@update:value="setAgeGroup"
											/>
										</div>
									</div>
									<div class="">
										<div class="mb-1 ml-1 text-sm font-semibold">
											{{ t("MapsPage.selection.display-options") }}
										</div>
										<div class="mb-2 flex w-64 items-center gap-2 rounded border border-muted p-2">
											<UCheckbox id="showData" v-model="simplifiedView" />
											<label
												class="flex items-center gap-1 text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
												for="showData"
											>
												{{ t("MapsPage.selection.simplified-view.label") }}
												<UTooltip
													:content="{ side: 'top' }"
													:delay-duration="0"
													arrow
													:text="t('MapsPage.selection.simplified-view.tooltip')"
												>
													<UIcon name="i-lucide-info" class="size-4" />
												</UTooltip>
											</label>
										</div>
										<div class="mb-2 flex w-64 items-center gap-2 rounded border border-muted p-2">
											<UCheckbox id="showRegions" v-model="showRegions" />
											<label
												class="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
												for="showRegions"
											>
												{{ t("MapsPage.selection.show-regions") }}
											</label>
										</div>
										<USelect
											v-model="activeBasemap"
											:items="basemapOptions"
											:placeholder="t('MapsPage.selection.basemap.placeholder')"
											size="lg"
											class="w-64"
										/>
									</div>
									<div class="">
										<label class="mb-1 ml-1 block text-sm font-semibold" for="location-filter">
											{{ t("MapsPage.selection.filter-locations") }}
										</label>
										<div class="mb-2 flex w-64 items-center gap-2 rounded border border-muted p-2">
											<UCheckbox id="showStateCapitals" v-model="showStateCapitals" />
											<label
												class="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
												for="showStateCapitals"
											>
												{{ t("MapsPage.selection.show-state-capitals") }}
											</label>
										</div>
										<div class="mb-2 flex w-64 items-center gap-2 rounded border border-muted p-2">
											<UCheckbox id="showUrbanLocations" v-model="showUrbanLocations" />
											<label
												class="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
												for="showUrbanLocations"
											>
												{{ t("MapsPage.selection.show-urban-locations") }}
											</label>
										</div>
										<LocationSearch
											v-if="filteredPoints?.length"
											id="location-filter"
											v-model="activeLocations"
											:options="activeLocationOptions"
											:placeholder="t('MapsPage.selection.locations')"
										/>
									</div>
									<div
										v-if="mappedColors && Object.values(mappedColors).length"
										class="col-span-1 text-sm font-semibold"
									>
										<div class="mb-1 ml-1 text-sm font-semibold">
											{{ t("MapsPage.selection.legend") }}
										</div>

										<div class="mb-2 flex w-64 items-center gap-2 rounded border border-muted p-2">
											<UCheckbox id="showVariantPercentages" v-model="showVariantPercentages" />
											<label
												class="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
												for="showVariantPercentages"
											>
												{{ t("MapsPage.selection.show-variant-percentages") }}
											</label>
										</div>
										<div class="mb-2 flex w-64 items-center gap-2 rounded border border-muted p-2">
											<UCheckbox id="showVariantCounts" v-model="showVariantCounts" />
											<label
												class="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
												for="showVariantCounts"
											>
												{{ t("MapsPage.selection.show-variant-counts") }}
											</label>
										</div>
										<div class="flex flex-wrap gap-2">
											<ColorPicker
												v-for="(color, index) in Object.values(mappedColors)"
												:key="index"
												:model-value="Object.values(mappedColors)[index]"
												@update:model-value="handleColorUpdate(index, $event)"
											/>
										</div>
									</div>
								</div>
							</template>
						</UCollapsible>
					</div>
					<div class="grid content-start gap-2">
						<UButton
							id="reset"
							data-testid="reset"
							size="lg"
							color="neutral"
							variant="outline"
							icon="i-lucide-rotate-ccw"
							@click="resetSelection()"
						/>
						<UButton
							id="advanced"
							aria-label="Toggle advanced filters"
							:aria-expanded="open"
							size="lg"
							color="neutral"
							variant="outline"
							square
							@click="open = !open"
						>
							<UIcon
								name="i-lucide-chevron-down"
								class="size-5 transition-transform"
								:class="{ 'rotate-180': open }"
							/>
						</UButton>
					</div>
				</div>
			</div>
			<VisualisationContainer
				v-slot="{ height, width }"
				class="border border-muted"
				:class="{ 'h-[600px]': !mapExpanded }"
				:fullscreen="mapExpanded"
			>
				<MapLegend
					v-if="legendEntries.length"
					id="variantLegend"
					class="absolute bottom-12 right-0 z-10 mr-2"
					:data="legendEntries"
					:show-counts="showVariantCounts"
					:show-percentages="showVariantPercentages"
					:title="t('MapsPage.selection.legend')"
					:truncate-labels="false"
				/>
				<div
					v-if="features.length"
					id="regionLegend"
					class="absolute bottom-2 left-28 z-10 mr-2 rounded-md border border-default bg-default p-3 text-xs text-default shadow-md"
					data-testid="regionLegend"
				>
					<ul class="gap-4 flex">
						<li
							v-for="region in regions.map((r) => ({ ...r, name: t(`Regions.${r.name}`) }))"
							:key="region.id"
							class="flex items-center gap-2 cursor-default hover:underline"
							role="button"
							tabindex="0"
							@blur="highlightRegion('')"
							@focus="highlightRegion(region.name)"
							@mouseout="highlightRegion('')"
							@mouseover="highlightRegion(region.name)"
						>
							<svg aria-hidden="true" class="size-3 shrink-0" viewBox="0 0 12 12">
								<circle
									cx="6"
									cy="6"
									:fill="region.color"
									r="5"
									stroke="currentColor"
									stroke-width="1"
								/>
							</svg>
							<span class="font-normal">{{ region.name }}</span>
						</li>
					</ul>
				</div>
				<div id="expand" class="absolute right-2 top-2 z-10">
					<UButton
						aria-label="Fullscreen"
						size="xl"
						variant="outline"
						color="neutral"
						:icon="!mapExpanded ? 'i-lucide-fullscreen' : 'i-lucide-minimize-2'"
						@click="mapExpanded = !mapExpanded"
					/>
				</div>
				<div v-if="stimulusDialogRef?.hasImage" class="absolute top-14 right-2 z-10">
					<UButton
						size="xl"
						square
						:title="t('MapsPage.show-stimulus')"
						variant="outline"
						icon="i-lucide-image"
						color="neutral"
						@click="handleShowImage"
					>
						<span class="sr-only">Show Phenomenon Image</span>
					</UButton>
				</div>
				<div
					v-if="filteredPoints?.length && numberOfInformants"
					id="dataLegend"
					class="absolute bottom-16 left-0 z-10 ml-2 rounded-md border border-default bg-default p-3 text-xs text-default shadow-md"
					data-testid="dataLegend"
				>
					<!-- html2canvas captures SVG icons, but does not support Nuxt Icon's CSS masks. -->
					<div class="space-y-1">
						<div class="flex items-center gap-2" data-testid="datapoints">
							<UIcon name="i-lucide-map-pin" mode="svg" class="size-3 shrink-0" />
							<span class="font-normal">
								{{ t("MapsPage.map.datapoints") }}: {{ filteredPoints.length }}
							</span>
						</div>
						<div class="flex items-center gap-2" data-testid="informants">
							<UIcon name="i-lucide-user" mode="svg" class="size-3 shrink-0" />
							<span class="font-normal">
								{{ t("MapsPage.map.informants") }}: {{ numberOfInformants }}
							</span>
						</div>
					</div>
				</div>
				<GeoMap
					v-if="height && width"
					:basemap="activeBasemap"
					:capitals-only="capitalsOnly"
					:features="features"
					:geo-outline="geoOutline"
					:height="height"
					:highlighted-region="highlightedRegion"
					:locations="dataPoints"
					:show-region-names="showRegionNames"
					:show-regions="showRegions"
					:simplified-view="simplifiedView"
					:width="width"
					@layer-click="onLayerClick"
				>
					<GeoMapPopup
						v-if="popover !== null"
						:coordinates="popover.coordinates"
						@close="popover = null"
					>
						<article class="grid w-58 gap-1">
							<div v-for="entity in popover.entities" :key="entity.id">
								<p>
									<strong>{{ entity.place_name }}</strong>, {{ entity.plz }} ({{
										getEntityTotal(entity)
									}})
								</p>
								<ul>
									<li v-for="(value, key) in getEntityOccurrences(entity)" :key="key">
										<details :name="key">
											<summary>
												<div class="inline-flex items-center gap-1 align-top">
													<svg height="12" width="12">
														<circle
															cx="6"
															cy="6"
															:fill="mappedColors[key]"
															r="5"
															stroke="black"
															stroke-width="1"
														/>
													</svg>
													<span
														:class="{
															italic: !Object.keys(specialOrder).includes(key),
														}"
													>
														{{ key }}</span
													>
													({{ showVariantPercentages ? `${value.percentage}%` : value.total }})
												</div>
											</summary>
											<p v-for="(v, k) in value.varieties" :key="k" class="">- {{ k }}: {{ v }}</p>
										</details>
									</li>
								</ul>
							</div>
						</article>
					</GeoMapPopup>
				</GeoMap>
			</VisualisationContainer>
			<div class="flex w-full items-start justify-between gap-8">
				<div class="flex gap-3">
					<CopyToClipboard
						:text="fullRoute"
						:copy-label="t('Clipboard.copy-url')"
						:copied-label="t('Clipboard.copied-url')"
					/>
					<UButton
						v-if="stimulusDialogRef?.hasImage"
						id="showStimulus"
						variant="outline"
						size="lg"
						icon="i-lucide-image"
						@click="handleShowImage"
					>
						{{ t("DbPage.show-stimulus") }}
					</UButton>
				</div>
				<div class="flex flex-wrap justify-end gap-3">
					<UButton
						v-if="postAlias"
						data-testid="goToArticlePage"
						icon="i-lucide-file-text"
						size="lg"
						@click="goToArticlePage"
						>{{ t("MapsPage.go-to-article") }}</UButton
					>
					<UButton
						v-if="activeQuestionId && !isCustomDataset"
						data-testid="goToDbPage"
						icon="i-lucide-database"
						size="lg"
						@click="goToDbPage"
						>{{ t("MapsPage.go-to-db") }}</UButton
					>
					<UButton
						v-else
						data-testid="resetOnboarding"
						variant="outline"
						icon="i-lucide-circle-help"
						size="lg"
						@click="resetOnboarding"
					>
						{{ t("MapsPage.help") }}</UButton
					>
					<UButton
						class="gap-2 p-2"
						variant="outline"
						icon="i-lucide-microscope"
						data-testid="open-sidebar"
						:aria-expanded="sidebarOpen"
						@click="sidebarOpen = !sidebarOpen"
					>
						{{ t("MapsPage.controls.open-sidebar") }}
					</UButton>
				</div>
			</div>
			<DataTable
				v-if="tableData.length"
				:columns="columnsLocations"
				:data="tableData"
				:csv="locationDownload"
				data-testid="locationTable"
			></DataTable>
			<DataTable
				v-if="!isCustomDataset && tableDataForRegisters.length"
				:columns="columnsRegisters"
				:data="tableDataForRegisters"
				:csv="registerDownload"
				data-testid="variantTable"
			></DataTable>
			<OnboardingWrapper
				ref="onboardingWrapper"
				:steps="steps"
				@finished-onboarding="onOnboardingFinished"
			>
			</OnboardingWrapper>
		</div>
		<AppSidebar
			v-model:open="sidebarOpen"
			v-model:groups="variantGroups"
			:active-question="activeQuestion?.label ?? ''"
			:active-variants="activeVariants"
			:points="filteredPoints"
			:colors="mappedColors"
		/>
	</div>
	<StimulusDialog
		v-if="!isCustomDataset"
		ref="stimulusDialogRef"
		:phenomenon-id="activeQuestionId"
	/>
</template>
