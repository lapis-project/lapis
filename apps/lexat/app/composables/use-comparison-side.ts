import { getRegisterGroupOptions } from "@/assets/data/static-filter-data";
import type { SurveyResponse } from "@/types/feature-collection";
import { getComparisonAnswers, summarizeComparisonAnswers } from "@/utils/variant-flow";

interface ComparisonSelection {
	questionId?: number;
	registerGroupIds: Array<string>;
	variants: Array<string>;
}

export function useComparisonSide(
	side: "left" | "right",
	surveyRound: Readonly<Ref<string>>,
	initialQuestionId?: number,
) {
	const { apiBaseUrl } = useRuntimeConfig().public;
	const { locale } = useI18n();
	const registerGroupOptions = getRegisterGroupOptions(useTranslations());
	const selection = ref<ComparisonSelection>({
		questionId: initialQuestionId,
		registerGroupIds: [],
		variants: [],
	});
	const questionId = computed(() => selection.value.questionId);
	const requestKey = `comparison-responses-${side}-${useId()}`;

	const { data, status, execute, clear } = useLazyAsyncData(
		requestKey,
		async (_nuxtApp, { signal }) => {
			const id = questionId.value;
			const round = surveyRound.value;
			const responses =
				id === undefined
					? []
					: await $fetch<Array<Pick<SurveyResponse, "informants">>>("/questions", {
							baseURL: apiBaseUrl,
							query: { projectId: "1", phenomenonId: id, surveyIds: round },
							signal,
						});
			return { id, round, answers: getComparisonAnswers(responses) };
		},
		{ immediate: initialQuestionId !== undefined },
	);

	watch([questionId, surveyRound], ([id]) => {
		if (id === undefined) clear();
		else void execute();
	});

	const answers = computed(() => {
		const result = data.value;
		return result && result.id === questionId.value && result.round === surveyRound.value
			? result.answers
			: [];
	});
	const collator = computed(() => new Intl.Collator(locale.value));

	const summary = computed(() => {
		const registers = registerGroupOptions
			.filter(({ value }) => selection.value.registerGroupIds.includes(value))
			.flatMap(({ registers }) => registers);
		return summarizeComparisonAnswers(answers.value, registers);
	});
	const variantsByInformant = computed(() => summary.value.variantsByInformant);
	const variantOptions = computed(() =>
		[...summary.value.countsByVariant.keys()].toSorted(collator.value.compare),
	);
	const attestationCounts = computed(() => {
		const selected = new Set(selection.value.variants);
		return [...summary.value.countsByVariant]
			.filter(([variant]) => selected.size === 0 || selected.has(variant))
			.toSorted(([a, aCount], [b, bCount]) => bCount - aCount || collator.value.compare(a, b));
	});

	function resetSelection(id?: number) {
		selection.value = { questionId: id, registerGroupIds: [], variants: [] };
	}

	function selectQuestion(id: number | null | undefined) {
		if (id != null && id !== questionId.value) {
			resetSelection(id);
		}
	}

	function selectRegisterGroups(groupIds: Array<string>) {
		selection.value.registerGroupIds = groupIds;
		const available = new Set(variantOptions.value);
		selection.value.variants = selection.value.variants.filter((variant) => available.has(variant));
	}

	return reactive({
		side,
		selection,
		status,
		registerGroupOptions,
		variantOptions,
		variantsByInformant,
		attestationCounts,
		resetSelection,
		selectQuestion,
		selectRegisterGroups,
		retry: execute,
	});
}
