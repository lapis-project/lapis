<script lang="ts" setup>
import {
	associationStrength,
	variantFlowAssociation,
} from "#layers/ui/app/utils/variant-flow-association";
import { countVariantFlow } from "@/utils/variant-flow";

// Keep the comparison selections and chart mounted when only the locale changes.
definePageMeta({ key: "compare" });

const t = useTranslations();
const { n } = useI18n();

usePageMetadata({
	title: computed(() => t("ComparePage.title")),
});

const { questions, status: questionsStatus } = await useQuestions();
const phenomena = computed(() => {
	const byId = new Map<number, string>();
	for (const { id, phenomenon_name } of questions.value ?? []) {
		if (phenomenon_name) byId.set(id, phenomenon_name);
	}
	return Array.from(byId, ([value, label]) => ({ value, label }));
});

const defaultPhenomenonId =
	phenomena.value.find(({ value }) => value === 11)?.value ?? phenomena.value[0]?.value;
const left = useComparisonSide("left", defaultPhenomenonId);
const right = useComparisonSide("right", defaultPhenomenonId);
const sides = [left, right];
const selectedSides = computed(() =>
	sides.filter(({ selection }) => selection.questionId !== undefined),
);
const loading = computed(() =>
	selectedSides.value.some(({ status }) => status === "idle" || status === "pending"),
);
const failedSides = computed(() => selectedSides.value.filter(({ status }) => status === "error"));
const leftLabel = computed(
	() => phenomena.value.find(({ value }) => value === left.selection.questionId)?.label ?? "",
);
const rightLabel = computed(
	() => phenomena.value.find(({ value }) => value === right.selection.questionId)?.label ?? "",
);
const flow = computed(() =>
	countVariantFlow(
		left.variantsByInformant,
		right.variantsByInformant,
		left.selection.variants,
		right.selection.variants,
	),
);
const association = computed(() => variantFlowAssociation(flow.value.links));
const plotHeight = computed(() => {
	const { rows, columns } = association.value;
	return Math.max(400, Math.max(rows, columns) * 24);
});
const comparisonStats = computed(() => {
	const { matchedInformants, onlyLeft, onlyRight } = flow.value;
	const { cramersV, rows, columns } = association.value;
	return [
		{
			label: t("ComparePage.common-entries"),
			value: n(matchedInformants),
			detail: t("ComparePage.only-left-right", { left: n(onlyLeft), right: n(onlyRight) }),
		},
		{
			label: t("ComparePage.cramers-v"),
			tooltip: t("ComparePage.cramers-v-tooltip"),
			value:
				cramersV === undefined
					? "–"
					: n(cramersV, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
			detail:
				cramersV === undefined
					? t("ComparePage.cramers-v-unavailable")
					: t(`ComparePage.association-${associationStrength(cramersV)}`),
		},
		{
			label: t("MapsPage.selection.variants.title"),
			value: `${n(rows)} → ${n(columns)}`,
			detail: t("ComparePage.in-common-entries"),
		},
	];
});

function swapSelections() {
	[left.selection, right.selection] = [right.selection, left.selection];
}

function retryFailedSelections() {
	for (const side of failedSides.value) void side.retry();
}
</script>

<template>
	<MainContent class="container flex min-w-0 flex-col gap-6 py-8">
		<PageTitle class="sr-only">{{ t("ComparePage.title") }}</PageTitle>

		<p v-if="questionsStatus === 'error'" role="alert" class="text-error">
			{{ t("ComparePage.phenomena-error") }}
		</p>
		<p v-else-if="questionsStatus === 'pending'" role="status" class="text-muted">
			{{ t("ComparePage.loading-phenomena") }}
		</p>
		<p v-else-if="phenomena.length === 0" class="text-muted">
			{{ t("ComparePage.no-phenomena") }}
		</p>
		<template v-else>
			<div
				class="grid grid-cols-1 items-center gap-3 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
			>
				<template v-for="side in sides" :key="side.side">
					<fieldset class="min-w-0 rounded-lg border border-muted px-4 pb-4">
						<legend class="px-1 text-sm font-semibold">
							{{ t(`ComparePage.${side.side}`) }}
						</legend>
						<div class="mt-1 grid gap-3 sm:grid-cols-2">
							<UFormField
								class="min-w-0 sm:col-span-2"
								:label="t('MapsPage.selection.variable.title')"
							>
								<USelectMenu
									:model-value="side.selection.questionId"
									:items="phenomena"
									:placeholder="t('ComparePage.select-phenomenon')"
									class="w-full"
									value-key="value"
									@update:model-value="side.selectQuestion"
								/>
							</UFormField>
							<UFormField class="min-w-0" :label="t('MapsPage.selection.register.title')">
								<USelectMenu
									:model-value="side.selection.registerGroupIds"
									:items="side.registerGroupOptions"
									:placeholder="t('ComparePage.all-registers')"
									:disabled="side.status !== 'success'"
									:search-input="false"
									class="w-full"
									value-key="value"
									clear
									multiple
									@update:model-value="side.selectRegisterGroups"
								/>
							</UFormField>
							<UFormField class="min-w-0" :label="t('MapsPage.selection.variants.title')">
								<USelectMenu
									v-model="side.selection.variants"
									:items="side.variantOptions"
									:placeholder="t('ComparePage.all-variants')"
									:disabled="side.status !== 'success' || side.variantOptions.length === 0"
									class="w-full"
									clear
									multiple
								/>
							</UFormField>
						</div>
					</fieldset>
					<UButton
						v-if="side.side === 'left'"
						icon="i-lucide-arrow-left-right"
						color="neutral"
						variant="outline"
						class="justify-self-center"
						:aria-label="t('ComparePage.swap')"
						:disabled="selectedSides.length === 0"
						@click="swapSelections"
					/>
				</template>
			</div>

			<dl
				v-if="!failedSides.length && selectedSides.length === sides.length"
				class="grid gap-3 md:grid-cols-3 lg:gap-5"
				aria-live="polite"
				:aria-busy="loading"
			>
				<div
					v-for="stat in comparisonStats"
					:key="stat.label"
					class="min-w-0 rounded-lg border border-muted bg-elevated/50 px-3.5 py-3"
				>
					<dt class="flex items-center gap-1 text-xs font-semibold text-muted uppercase">
						{{ stat.label }}
						<UTooltip
							v-if="stat.tooltip"
							:content="{ side: 'top' }"
							:text="stat.tooltip"
							:ui="{ content: 'h-auto max-w-72 py-1.5 whitespace-normal' }"
						>
							<button
								type="button"
								class="inline-flex cursor-help rounded-sm"
								:aria-label="t('ComparePage.cramers-v-help')"
							>
								<UIcon name="i-lucide-info" class="size-4" aria-hidden="true" />
							</button>
						</UTooltip>
					</dt>
					<template v-if="loading">
						<dd class="flex h-7 items-center" aria-hidden="true">
							<USkeleton class="h-4 w-12" />
						</dd>
						<dd class="flex h-4 items-center" aria-hidden="true">
							<USkeleton class="h-2.5 w-28" />
						</dd>
					</template>
					<template v-else>
						<dd class="text-lg font-bold tabular-nums">{{ stat.value }}</dd>
						<dd class="text-xs text-muted">{{ stat.detail }}</dd>
					</template>
				</div>
			</dl>

			<section class="min-w-0 rounded-lg border border-muted p-4 sm:p-5">
				<h2 class="text-lg font-semibold">{{ t("ComparePage.variant-flow") }}</h2>
				<div v-if="failedSides.length > 0" class="mt-2 flex flex-wrap items-center gap-3">
					<p role="alert" class="text-error">{{ t("ComparePage.responses-error") }}</p>
					<UButton color="neutral" size="sm" variant="outline" @click="retryFailedSelections">
						{{ t("ComparePage.retry") }}
					</UButton>
				</div>
				<p v-else-if="selectedSides.length < sides.length" class="mt-2 text-muted">
					{{ t("ComparePage.select-both") }}
				</p>
				<p v-else-if="!loading && flow.links.length === 0" role="status" class="mt-2 text-muted">
					{{ t("ComparePage.no-matches") }}
				</p>
				<template v-else>
					<p class="mt-2 text-sm text-muted">{{ t("ComparePage.weighting") }}</p>
					<figure class="mt-5 w-full min-w-0">
						<figcaption class="mb-2 grid grid-cols-2 gap-4 text-sm font-semibold wrap-anywhere">
							<p>{{ leftLabel }}</p>
							<p class="text-right">{{ rightLabel }}</p>
						</figcaption>
						<div
							class="w-full overflow-hidden"
							:style="{ height: `${plotHeight}px` }"
							:role="loading ? undefined : 'img'"
							:aria-label="loading ? undefined : `${leftLabel} → ${rightLabel}`"
						>
							<div
								v-if="loading"
								role="status"
								class="grid h-full place-items-center rounded-md bg-elevated/50"
							>
								<p class="text-sm text-muted">{{ t("ComparePage.loading-responses") }}</p>
							</div>
							<VariantFlowCard
								v-else
								:links="flow.links"
								:matched-informants="flow.matchedInformants"
							/>
						</div>
					</figure>
				</template>
			</section>
		</template>
	</MainContent>
</template>
