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

const surveyRound = ref<"1" | "2">("1");
const surveyRoundOptions = computed(() => [
	{ value: "1" as const, label: t("MapsPage.selection.survey.options.one") },
	{ value: "2" as const, label: t("MapsPage.selection.survey.options.two") },
]);
const [roundOne, roundTwo] = await Promise.all([useQuestions("1"), useQuestions("2")]);
const activeQuestions = computed(() => (surveyRound.value === "1" ? roundOne : roundTwo));
const questionsStatus = computed(() => activeQuestions.value.status.value);
const phenomena = computed(() => {
	const byId = new Map<number, string>();
	for (const { id, phenomenon_name } of activeQuestions.value.questions.value ?? []) {
		if (phenomenon_name) byId.set(id, phenomenon_name);
	}
	return Array.from(byId, ([value, label]) => ({ value, label }));
});

function availableId(id: number) {
	return phenomena.value.find(({ value }) => value === id)?.value ?? phenomena.value[0]?.value;
}

const defaultPhenomenonIds = computed(() => {
	// OMA/GROSSMUTTER vs OPA/GROSSVATER, or FASCHIERTES/HACKFLEISCH vs KARFIOL/BLUMENKOHL.
	const preferred = surveyRound.value === "1" ? { left: 5, right: 6 } : { left: 122, right: 121 };
	return { left: availableId(preferred.left), right: availableId(preferred.right) };
});
const left = useComparisonSide("left", surveyRound, defaultPhenomenonIds.value.left);
const right = useComparisonSide("right", surveyRound, defaultPhenomenonIds.value.right);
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

function selectSurveyRound(round: typeof surveyRound.value) {
	if (round === surveyRound.value) return;
	surveyRound.value = round;
	for (const side of sides) side.resetSelection(defaultPhenomenonIds.value[side.side]);
}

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
		<fieldset role="radiogroup" aria-labelledby="comparison-survey-round-label" class="self-start">
			<legend id="comparison-survey-round-label" class="mb-1 text-sm font-medium">
				{{ t("ComparePage.survey-round") }}
			</legend>
			<div class="inline-flex -space-x-px">
				<label
					v-for="{ value, label } in surveyRoundOptions"
					:key="value"
					class="relative cursor-pointer border px-3 py-1.5 text-sm font-medium whitespace-nowrap first:rounded-s-lg last:rounded-e-lg has-focus-visible:z-20 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-inverted"
					:class="
						surveyRound === value
							? 'z-10 border-inverted bg-inverted text-inverted'
							: 'border-muted bg-default text-default hover:bg-elevated'
					"
				>
					<input
						type="radio"
						name="comparison-survey-round"
						:value="value"
						:checked="surveyRound === value"
						class="absolute inset-0 size-full cursor-pointer opacity-0"
						@change="selectSurveyRound(value)"
					/>
					{{ label }}
				</label>
			</div>
		</fieldset>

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

			<div class="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-5">
				<section
					aria-labelledby="variant-flow-heading"
					class="min-w-0 rounded-lg border border-muted p-4 sm:p-5"
				>
					<h2 id="variant-flow-heading" class="text-lg font-semibold">
						{{ t("ComparePage.variant-flow") }}
					</h2>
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

				<section
					aria-labelledby="attestation-counts-heading"
					class="min-w-0 rounded-lg border border-muted p-4 sm:p-5"
				>
					<h2 id="attestation-counts-heading" class="text-lg font-semibold">
						{{ t("ComparePage.attestation-counts") }}
					</h2>
					<div class="mt-4 grid grid-cols-2 gap-x-4 gap-y-2">
						<div
							v-for="side in sides"
							:key="side.side"
							class="row-span-2 grid min-w-0 grid-rows-subgrid"
						>
							<h3 class="text-sm font-semibold wrap-anywhere">
								{{
									(side.side === "left" ? leftLabel : rightLabel) || t(`ComparePage.${side.side}`)
								}}
							</h3>
							<p v-if="side.selection.questionId === undefined" class="text-sm text-muted">
								{{ t("ComparePage.select-phenomenon") }}
							</p>
							<p v-else-if="side.status === 'error'" class="text-sm text-error">
								{{ t("ComparePage.responses-error") }}
							</p>
							<p v-else-if="side.status !== 'success'" role="status" class="text-sm text-muted">
								{{ t("ComparePage.loading-responses") }}
							</p>
							<p v-else-if="side.attestationCounts.length === 0" class="text-sm text-muted">
								{{ t("ComparePage.no-attestations") }}
							</p>
							<dl v-else class="divide-y divide-muted border-t border-muted text-sm">
								<div
									v-for="[variant, count] in side.attestationCounts"
									:key="variant"
									class="flex items-baseline justify-between gap-2 py-1.5"
								>
									<dt class="min-w-0 wrap-anywhere">{{ variant }}</dt>
									<dd class="shrink-0 font-medium tabular-nums">{{ n(count) }}</dd>
								</div>
							</dl>
						</div>
					</div>
				</section>
			</div>
		</template>
	</MainContent>
</template>
