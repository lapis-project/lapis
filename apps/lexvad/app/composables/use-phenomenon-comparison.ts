import type { VariantGroup } from "#layers/ui/app/utils/variant-groups";
import {
	type ComparisonMatchMode,
	countEntryOverlap,
	countVariantFlow,
	entriesInFlow,
	entryId,
	locationMatchRadius,
	type MatchedEntry,
	matchKey,
	matchKeys,
	variantFlowAssociation,
} from "@/utils/variant-flow";

interface ComparisonSide {
	question: string;
	groups: Array<VariantGroup>;
	colors: Record<string, string>;
	datasetId: string;
}

export interface VariantFlowNode {
	id: string;
	label: string;
	color?: string;
}

export interface VariantFlowLink {
	source: VariantFlowNode;
	target: VariantFlowNode;
	value: number;
}

export function usePhenomenonComparison(
	left: MaybeRefOrGetter<ComparisonSide>,
	right: MaybeRefOrGetter<ComparisonSide>,
	matchBy: MaybeRefOrGetter<ComparisonMatchMode> = "id",
	/** Only used when matching by location. */
	matchRadius: MaybeRefOrGetter<number> = locationMatchRadius.default,
) {
	const { byGroup, byVariant, groupDisplayLabel } = useVariantGroups();
	const { filterDataByQuestionAndVariant: filterLeft } = useQuestions(
		() => toValue(left).datasetId,
	);
	const { filterDataByQuestionAndVariant: filterRight } = useQuestions(
		() => toValue(right).datasetId,
	);

	function entryGroups(side: ComparisonSide, filter: typeof filterLeft) {
		const ids = byVariant(side.groups, (group) => group.id);
		return filter(
			side.question,
			side.groups.flatMap((group) => group.variants),
		).map((entry) => ({
			entry,
			groups: new Set(entry.variants.map((variant) => ids[variant] ?? variant)),
		}));
	}

	function groupedEntries(
		side: ComparisonSide,
		filter: typeof filterLeft,
		mode: ComparisonMatchMode,
	): Array<MatchedEntry> {
		return entryGroups(side, filter).flatMap(({ entry, groups }) => {
			const key = matchKey(entry, mode);
			if (key === undefined) return [];
			return [{ id: entryId(entry, side.datasetId), key, groups }];
		});
	}

	function flowNodes(side: ComparisonSide): Record<string, VariantFlowNode> {
		return byGroup(side.groups, (group) => ({
			id: group.id,
			label: groupDisplayLabel(group),
			color: side.colors[group.variants[0] ?? ""] || undefined,
		}));
	}

	const leftEntries = computed(() => groupedEntries(toValue(left), filterLeft, toValue(matchBy)));
	const rightEntries = computed(() =>
		groupedEntries(toValue(right), filterRight, toValue(matchBy)),
	);

	const pairs = computed(() =>
		matchKeys(leftEntries.value, rightEntries.value, toValue(matchBy), toValue(matchRadius)),
	);

	const flowCounts = computed(() =>
		countVariantFlow(leftEntries.value, rightEntries.value, pairs.value),
	);

	const variantFlowData = computed<Array<VariantFlowLink>>(() => {
		const leftNodes = flowNodes(toValue(left));
		const rightNodes = flowNodes(toValue(right));

		return flowCounts.value.map(({ source, target, value }) => ({
			source: leftNodes[source] ?? { id: source, label: source },
			target: rightNodes[target] ?? { id: target, label: target },
			value,
		}));
	});

	const entryOverlap = computed(() =>
		countEntryOverlap(leftEntries.value, rightEntries.value, pairs.value),
	);

	const matchedEntries = computed(() =>
		entriesInFlow(leftEntries.value, rightEntries.value, pairs.value),
	);

	function variantCountsOf(side: ComparisonSide, filter: typeof filterLeft) {
		const nodes = flowNodes(side);
		const variants = byGroup(side.groups, (group) => group.variants);
		const counts = new Map<string, number>();
		entryGroups(side, filter).forEach(({ groups }) => {
			groups.forEach((group) => {
				if (group in nodes) counts.set(group, (counts.get(group) ?? 0) + 1);
			});
		});
		return [...counts]
			.map(([id, count]) => ({ ...nodes[id]!, variants: variants[id] ?? [], count }))
			.toSorted((a, b) => b.count - a.count || a.label.localeCompare(b.label));
	}

	const variantCounts = computed(() => ({
		left: variantCountsOf(toValue(left), filterLeft),
		right: variantCountsOf(toValue(right), filterRight),
	}));

	const association = computed(() => variantFlowAssociation(flowCounts.value));

	function flowHighlight(source: string | undefined, target: string | undefined) {
		const { left: fill, right: outline } = entriesInFlow(
			leftEntries.value,
			rightEntries.value,
			pairs.value,
			source,
			target,
		);
		return {
			fill,
			outline,
			fillColor: source === undefined ? undefined : flowNodes(toValue(left))[source]?.color,
			outlineColor: target === undefined ? undefined : flowNodes(toValue(right))[target]?.color,
		};
	}

	return {
		association,
		entryOverlap,
		flowHighlight,
		matchedEntries,
		variantCounts,
		variantFlowData,
	};
}
