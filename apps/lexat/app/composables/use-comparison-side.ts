import { getRegisterGroupOptions } from "@/assets/data/static-filter-data";
import type { SurveyResponse } from "@/types/feature-collection";
import { getComparisonAnswers, groupVariantsByInformant } from "@/utils/variant-flow";

interface ComparisonSelection {
	questionId?: number;
	registerGroupIds: Array<string>;
	variants: Array<string>;
}

export function useComparisonSide(side: "left" | "right", initialQuestionId?: number) {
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
			const responses =
				id === undefined
					? []
					: await $fetch<Array<Pick<SurveyResponse, "informants">>>("/questions", {
							baseURL: apiBaseUrl,
							query: { projectId: "1", phenomenonId: id },
							signal,
						});
			return { id, answers: getComparisonAnswers(responses) };
		},
		{ immediate: initialQuestionId !== undefined },
	);

	watch(questionId, (id) => {
		if (id === undefined) clear();
		else void execute();
	});

	const answers = computed(() => {
		const result = data.value;
		return result && result.id === questionId.value ? result.answers : [];
	});
	const collator = computed(() => new Intl.Collator(locale.value));

	const variantsByInformant = computed(() => {
		const registers = registerGroupOptions
			.filter(({ value }) => selection.value.registerGroupIds.includes(value))
			.flatMap(({ registers }) => registers);
		return groupVariantsByInformant(answers.value, registers);
	});
	const variantOptions = computed(() => {
		const variants = new Set<string>();
		for (const answers of variantsByInformant.value.values()) {
			for (const variant of answers) variants.add(variant);
		}
		return [...variants].toSorted(collator.value.compare);
	});

	function selectQuestion(id: number | null | undefined) {
		if (id != null && id !== questionId.value) {
			selection.value = { questionId: id, registerGroupIds: [], variants: [] };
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
		selectQuestion,
		selectRegisterGroups,
		retry: execute,
	});
}
