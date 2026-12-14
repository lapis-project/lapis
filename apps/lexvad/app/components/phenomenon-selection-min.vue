<script setup lang="ts">
const props = defineProps<{
	mapId: string;
}>();
const t = useTranslations();
const emit = defineEmits<{
	"toggle-sidebar": [question: string | null, variant: string | undefined];
}>();

const datasetId = useMapDataset(props.mapId);
const datasetStore = useDatasetStore();
const activeQuestion = defineModel<string>("question", { default: "Gießkanne" });
const activeVariants = defineModel<Array<string>>("variants", { default: () => [] });

const { allQuestions, uniqueVariants } = useMapData(
	props.mapId,
	datasetId,
	activeQuestion,
	activeVariants,
);

const { isIgnored, withoutNonAnswers } = useNonAnswers();
const selectableVariants = computed(() =>
	uniqueVariants.value.filter(({ value }) => !isIgnored(value)),
);
const selectedVariants = computed({
	get() {
		return withoutNonAnswers(activeVariants.value);
	},
	set(variants) {
		activeVariants.value = variants;
	},
});

const questionId = useId();
const variantsId = useId();

const mappedQuestions = computed(() => {
	return allQuestions.value.map((q) => ({ label: q, value: q }));
});
</script>
<template>
	<div class="min-w-0 rounded-lg border p-5">
		<DatasetSwitcher
			v-if="datasetStore.hasCustomDatasets"
			class="mb-5 border-b border-muted pb-5"
			:map-id="mapId"
		></DatasetSwitcher>
		<div class="flex max-w-full flex-wrap items-end gap-5">
			<div class="min-w-48 flex-1">
				<div class="mb-1 ml-1 flex gap-1 text-sm font-semibold text-muted-foreground">
					<label :for="questionId">{{ t("MapsPage.selection.variable.title") }}</label>
					<InfoTooltip :text="t('MapsPage.selection.variable.tooltip')"></InfoTooltip>
				</div>
				<USelectMenu
					v-if="mappedQuestions?.length"
					:id="questionId"
					v-model="activeQuestion"
					class="w-full"
					data-testid="questions"
					:items="mappedQuestions"
					:placeholder="
						t('Combobox.button', { placeholder: t('MapsPage.selection.variable.placeholder') })
					"
					:search-input="{
						placeholder: t('Combobox.search', {
							placeholder: t('MapsPage.selection.variable.placeholder'),
						}),
					}"
					value-key="value"
					variant="outline"
				>
					<template #empty>
						{{ t("Combobox.empty", { placeholder: t("MapsPage.selection.variable.placeholder") }) }}
					</template>
				</USelectMenu>
			</div>
			<div class="min-w-48 flex-1">
				<div class="mb-1 ml-1 flex gap-1 text-sm font-semibold text-muted-foreground">
					<label :for="variantsId">{{ t("MapsPage.selection.variants.title") }}</label>
					<InfoTooltip :text="t('MapsPage.selection.variants.tooltip')"></InfoTooltip>
				</div>
				<USelectMenu
					:id="variantsId"
					v-model="selectedVariants"
					class="w-full"
					data-testid="variants"
					:items="selectableVariants"
					multiple
					:placeholder="
						t('Combobox.button', { placeholder: t('MapsPage.selection.variants.placeholder') })
					"
					:search-input="false"
					value-key="value"
					variant="outline"
					clear
				/>
			</div>
		</div>
	</div>
</template>
