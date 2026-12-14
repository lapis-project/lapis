import { connectedComponents } from "@/utils/connected-components";
import type { LocatedEntry } from "@/utils/dataset";
import { isPilotCopy, PILOT_DATASET_ID } from "@/utils/pilot-data";
import {
	agreementStep,
	agreementSteps,
	overlapRange,
	type QuestionnaireAnswers,
	similarityStatistics,
	similarPairs,
} from "@/utils/questionnaire-similarity";

interface Questionnaire extends QuestionnaireAnswers {
	id: string;
	entry: LocatedEntry;
}

export const MAX_LINKS = 50000;

export function useQuestionnaireNetwork(
	datasetId: MaybeRefOrGetter<string>,
	mapId: string,
	minAgreement: MaybeRefOrGetter<number | undefined>,
	minCompared: MaybeRefOrGetter<number | undefined>,
) {
	const { byVariant, normaliseGroups } = useVariantGroups();
	const { getGroupsForMap } = useVariantGroupStore();
	const { isIgnored } = useNonAnswers();
	const { allQuestions, filterDataByQuestionAndVariant } = useQuestions(datasetId);

	const questionnaires = computed<Array<Questionnaire>>(() => {
		const isPilot = toValue(datasetId) === PILOT_DATASET_ID;
		const byId = new Map<string, Questionnaire>();
		allQuestions.value.forEach((question) => {
			const entries = filterDataByQuestionAndVariant(question).filter(
				(entry) => entry.Id !== undefined && !(isPilot && isPilotCopy(entry)),
			);
			const groups = byVariant(
				normaliseGroups(
					getGroupsForMap(mapId, question),
					entries.flatMap((entry) => entry.variants),
				),
				(group) => group.id,
			);
			entries.forEach((entry) => {
				const id = entry.Id!;
				const questionnaire = byId.get(id) ?? { id, entry, answers: new Map() };
				byId.set(id, questionnaire);
				entry.variants.forEach((variant) => {
					if (variant === "" || isIgnored(variant)) return;
					const answer = questionnaire.answers.get(question) ?? new Set<string>();
					questionnaire.answers.set(question, answer.add(groups[variant] ?? variant));
				});
			});
		});
		return [...byId.values()];
	});

	const overlap = computed(() => overlapRange(questionnaires.value));

	const effectiveMinCompared = computed(() =>
		Math.min(toValue(minCompared) ?? overlap.value.default, overlap.value.max),
	);

	const statistics = computed(() =>
		similarityStatistics(questionnaires.value, effectiveMinCompared.value),
	);

	const steps = computed(() =>
		agreementSteps(statistics.value.pairsByAgreement, questionnaires.value.length, MAX_LINKS),
	);

	const pairs = computed(() =>
		similarPairs(
			questionnaires.value,
			effectiveMinCompared.value,
			steps.value.steps[agreementStep(steps.value, toValue(minAgreement))]!,
			MAX_LINKS,
		),
	);

	const links = computed(() =>
		pairs.value.links.map((pair) => ({
			...pair,
			id: `${String(pair.source)}-${String(pair.target)}`,
		})),
	);
	const totalLinks = computed(() => pairs.value.total);

	const groups = computed(() => connectedComponents(questionnaires.value.length, links.value));

	return { groups, links, overlap, questionnaires, statistics, steps, totalLinks };
}
