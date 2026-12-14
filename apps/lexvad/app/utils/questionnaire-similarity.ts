export interface QuestionnaireAnswers {
	/** The variant groups named for each phenomenon. */
	answers: Map<string, Set<string>>;
}

/** Two questionnaires, as indices into the list they were compared in. */
export interface QuestionnairePair {
	source: number;
	target: number;
	/** Phenomena for which both name at least one common variant group. */
	common: number;
	/** Phenomena that both have an answer to; never 0. */
	compared: number;
}

/** The share of compared phenomena with a common answer. */
export function agreement({ common, compared }: Pick<QuestionnairePair, "common" | "compared">) {
	return common / compared;
}

/** The agreement in hundredths, rounded down. */
function agreementBin({ common, compared }: QuestionnairePair) {
	return Math.floor((common * 100) / compared);
}

/**
 * How many phenomena two questionnaires can be required to have both answered. The default is half
 * as many as the most complete one has answered, as agreement on just a few says little.
 */
export function overlapRange(questionnaires: Array<QuestionnaireAnswers>) {
	const max = Math.max(
		1,
		questionnaires.reduce((most, { answers }) => Math.max(most, answers.size), 0),
	);
	return { min: 1, max, default: Math.ceil(max / 2) };
}

/**
 * Visits all pairs with at least `minCompared` (and at least 1) compared phenomena. Looks answers
 * up by variant group, so only questionnaires that agree are counted.
 */
function forEachPair(
	questionnaires: Array<QuestionnaireAnswers>,
	minCompared: number,
	visit: (pair: QuestionnairePair) => void,
) {
	const answered = new Map<string, Array<number>>();
	const named = new Map<string, Map<string, Array<number>>>();
	questionnaires.forEach(({ answers }, index) => {
		answers.forEach((groups, item) => {
			if (!answered.has(item)) answered.set(item, []);
			answered.get(item)!.push(index);
			if (!named.has(item)) named.set(item, new Map());
			const byGroup = named.get(item)!;
			groups.forEach((group) => {
				if (!byGroup.has(group)) byGroup.set(group, []);
				byGroup.get(group)!.push(index);
			});
		});
	});

	const common = new Uint16Array(questionnaires.length);
	const compared = new Uint16Array(questionnaires.length);
	// The last phenomenon counted as common, so several common variants still count once.
	const lastCommon = new Int32Array(questionnaires.length);

	questionnaires.forEach(({ answers }, source) => {
		common.fill(0);
		compared.fill(0);
		lastCommon.fill(-1);
		let itemIndex = 0;
		answers.forEach((groups, item) => {
			for (const target of answered.get(item)!) compared[target]!++;
			groups.forEach((group) => {
				for (const target of named.get(item)!.get(group)!) {
					if (lastCommon[target] === itemIndex) continue;
					lastCommon[target] = itemIndex;
					common[target]!++;
				}
			});
			itemIndex++;
		});
		for (let target = source + 1; target < questionnaires.length; target++) {
			if (compared[target]! < minCompared) continue;
			visit({ source, target, common: common[target]!, compared: compared[target]! });
		}
	});
}

export interface SimilarityStatistics {
	/** The number of pairs by their agreement in hundredths, rounded down. */
	pairsByAgreement: Array<number>;
	/** Comparable pairs, which the means are based on. */
	pairs: number;
	meanCommon: number | undefined;
	meanCompared: number | undefined;
	meanAgreement: number | undefined;
}

export function similarityStatistics(
	questionnaires: Array<QuestionnaireAnswers>,
	minCompared: number,
): SimilarityStatistics {
	const pairsByAgreement = Array.from({ length: 101 }, () => 0);
	let pairs = 0;
	let commonSum = 0;
	let comparedSum = 0;
	let agreementSum = 0;
	forEachPair(questionnaires, minCompared, (pair) => {
		pairs++;
		pairsByAgreement[agreementBin(pair)]!++;
		commonSum += pair.common;
		comparedSum += pair.compared;
		agreementSum += agreement(pair);
	});
	function mean(sum: number) {
		return pairs > 0 ? sum / pairs : undefined;
	}
	return {
		pairsByAgreement,
		pairs,
		meanCommon: mean(commonSum),
		meanCompared: mean(comparedSum),
		meanAgreement: mean(agreementSum),
	};
}

/**
 * The pairs with an agreement of at least `minAgreement`. If there are more than `limit`, `links`
 * holds the most similar ones, preferring those with more compared phenomena.
 */
export function similarPairs(
	questionnaires: Array<QuestionnaireAnswers>,
	minCompared: number,
	minAgreement: number,
	limit: number,
): { links: Array<QuestionnairePair>; total: number } {
	const minBin = Math.round(minAgreement * 100);
	const pairs: Array<QuestionnairePair> = [];
	forEachPair(questionnaires, minCompared, (pair) => {
		if (agreementBin(pair) >= minBin) pairs.push(pair);
	});
	if (pairs.length <= limit) return { links: pairs, total: pairs.length };
	const links = pairs
		.toSorted((a, b) => agreement(b) - agreement(a) || b.compared - a.compared)
		.slice(0, limit);
	return { links, total: pairs.length };
}

export interface AgreementSteps {
	/** Loosest first. */
	steps: Array<number>;
	/** Index into the steps. */
	default: number;
}

/**
 * The minimum agreements to choose from: those that add links, from full agreement down to the
 * first one that exceeds `limit`. The default is the strictest one that gives as many links as
 * there are questionnaires, or else the loosest one within the limit.
 */
export function agreementSteps(
	pairsByAgreement: Array<number>,
	questionnaires: number,
	limit: number,
): AgreementSteps {
	const strictestFirst: Array<number> = [];
	let preferred: number | undefined;
	let withinLimit = 0;
	let links = 0;
	// Questionnaires without any agreement have nothing in common.
	for (let bin = 100; bin > 0; bin--) {
		const count = pairsByAgreement[bin] ?? 0;
		if (count === 0) continue;
		links += count;
		strictestFirst.push(bin / 100);
		if (links > limit) break;
		withinLimit = strictestFirst.length - 1;
		if (links >= questionnaires) preferred ??= withinLimit;
	}
	if (strictestFirst.length === 0) return { steps: [1], default: 0 };
	const last = strictestFirst.length - 1;
	return { steps: strictestFirst.toReversed(), default: last - (preferred ?? withinLimit) };
}

/** The index of the loosest step within the chosen agreement, or else of the strictest one. */
export function agreementStep(agreements: AgreementSteps, chosen: number | undefined) {
	if (chosen === undefined) return agreements.default;
	const index = agreements.steps.findIndex((step) => step >= chosen);
	return index === -1 ? agreements.steps.length - 1 : index;
}
