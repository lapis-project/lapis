import type { SurveyResponse } from "@/types/feature-collection";

interface ComparisonAnswer {
	informantId: number;
	register: string;
	variant: string;
}

type InformantVariants = ReadonlyMap<number, ReadonlySet<string>>;

export interface VariantFlowLink {
	source: string;
	target: string;
	value: number;
}

export function getComparisonAnswers(
	responses: ReadonlyArray<Pick<SurveyResponse, "informants">>,
): Array<ComparisonAnswer> {
	const answers: Array<ComparisonAnswer> = [];
	for (const { informants } of responses) {
		for (const { informant_id, answers: informantAnswers } of informants) {
			for (const { annotation, variety } of informantAnswers) {
				const variant = annotation.trim();
				if (variant && variant.toLowerCase() !== "keine angabe") {
					answers.push({ informantId: informant_id, variant, register: variety.trim() });
				}
			}
		}
	}
	return answers;
}

export function summarizeComparisonAnswers(
	answers: ReadonlyArray<ComparisonAnswer>,
	registers: ReadonlyArray<string>,
) {
	const selectedRegisters = new Set(registers);
	const variantsByInformant = new Map<number, Set<string>>();
	const countsByVariant = new Map<string, number>();

	for (const { informantId, register, variant } of answers) {
		if (selectedRegisters.size > 0 && !selectedRegisters.has(register)) continue;
		const variants = variantsByInformant.get(informantId) ?? new Set<string>();
		variants.add(variant);
		variantsByInformant.set(informantId, variants);
		countsByVariant.set(variant, (countsByVariant.get(variant) ?? 0) + 1);
	}
	return { variantsByInformant, countsByVariant };
}

function filterInformantVariants(
	answers: InformantVariants,
	selection: ReadonlyArray<string>,
): InformantVariants {
	const selected = new Set(selection);
	const filtered = new Map<number, ReadonlySet<string>>();
	for (const [informantId, variants] of answers) {
		const matches =
			selected.size === 0
				? variants
				: new Set([...variants].filter((variant) => selected.has(variant)));
		if (matches.size > 0) filtered.set(informantId, matches);
	}
	return filtered;
}

export function countVariantFlow(
	left: InformantVariants,
	right: InformantVariants,
	leftSelection: ReadonlyArray<string>,
	rightSelection: ReadonlyArray<string>,
) {
	const leftAnswers = filterInformantVariants(left, leftSelection);
	const rightAnswers = filterInformantVariants(right, rightSelection);
	const weights = new Map<string, Map<string, number>>();
	let matchedInformants = 0;

	for (const [informantId, sources] of leftAnswers) {
		const targets = rightAnswers.get(informantId);
		if (!targets) continue;

		matchedInformants += 1;
		// Split one informant's weight equally across their distinct pairs after filtering.
		const share = 1 / (sources.size * targets.size);
		for (const source of sources) {
			const outgoing = weights.get(source) ?? new Map<string, number>();
			for (const target of targets) {
				outgoing.set(target, (outgoing.get(target) ?? 0) + share);
			}
			weights.set(source, outgoing);
		}
	}

	const links: Array<VariantFlowLink> = Array.from(weights).flatMap(([source, outgoing]) =>
		Array.from(outgoing, ([target, value]) => ({ source, target, value })),
	);
	return {
		links,
		matchedInformants,
		onlyLeft: leftAnswers.size - matchedInformants,
		onlyRight: rightAnswers.size - matchedInformants,
	};
}
