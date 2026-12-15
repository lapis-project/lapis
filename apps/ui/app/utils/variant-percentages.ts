export const getSortedVariants = (
	variants: Map<string, number>,
	specialSortOrder?: Record<string, number>,
) => {
	// Convert the Map entries to an array
	const unsortedVariants = Array.from(variants.entries()).map(([anno, count]) => ({ anno, count }));

	// Apply special sort order if provided
	const sortedVariants = unsortedVariants.toSorted((a, b) => {
		// If special order exists, use it to sort
		if (specialSortOrder) {
			const aSpecialOrder = specialSortOrder[a.anno] ?? 0;
			const bSpecialOrder = specialSortOrder[b.anno] ?? 0;

			// First, sort by the special order if it exists
			if (aSpecialOrder !== bSpecialOrder) {
				return bSpecialOrder - aSpecialOrder; // Higher special order first
			}
		}

		// If special orders are equal, sort by the count in descending order
		return b.count - a.count;
	});

	return sortedVariants;
};

interface ProcessedVariant {
	anno: string;
	count: number;
	rawPercentage: number; // exact value (e.g. 12.34)
	floored: number; // Math.floor(rawPercentage)
	remainder: number; // rawPercentage - floored
}

export const getPercentagesByKey = (counts: Record<string, number>) =>
	new Map(
		processUniqueVariants(new Map(Object.entries(counts))).map(({ anno, percentage }) => [
			anno,
			percentage,
		]),
	);

export function getRegionalVariantDistribution(
	regions: Array<{ label: string; counts: Record<string, number> }>,
	groupId: string,
) {
	return regions
		.flatMap(({ label, counts }) => {
			const count = Object.hasOwn(counts, groupId) ? (counts[groupId] ?? 0) : 0;
			if (count === 0) return [];

			const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
			return [
				{
					label,
					count,
					value: count / total,
					percentage: getPercentagesByKey(counts).get(groupId) ?? "0",
				},
			];
		})
		.toSorted((a, b) => b.count - a.count);
}

// Utilizes largest remainder method https://www.polyas.com/election-glossary/hare-niemeyer
export const processUniqueVariants = (
	countedUniqueVariants: Map<string, number>,
	specialSortOrder?: Record<string, number>,
): Array<{ anno: string; count: number; percentage: string }> => {
	const total = Array.from(countedUniqueVariants.values()).reduce((sum, count) => sum + count, 0);

	// If there are no points, early return.
	if (total === 0) {
		return [];
	}

	const sortedVariants = getSortedVariants(countedUniqueVariants, specialSortOrder);

	// Step 1: Compute the raw percentages and also the floored value
	const processed: Array<ProcessedVariant> = sortedVariants.map(({ anno, count }) => {
		const rawPercentage = (count / total) * 100;
		const floored = Math.floor(rawPercentage);
		const remainder = rawPercentage - floored;
		return { anno, count, rawPercentage, floored, remainder };
	});

	// Step 2: Compute the initial total and the remainder to distribute
	const totalFloored = processed.reduce((sum, variant) => sum + variant.floored, 0);
	let remainderToDistribute = 100 - totalFloored;

	// Step 3: Distribute the remaining percentage points using the largest remainder method
	// Sort by remainder descending. (If equal, preserve the original sorted order)
	const sortedByRemainder = [...processed].toSorted((a, b) => b.remainder - a.remainder);

	for (const variant of sortedByRemainder) {
		if (remainderToDistribute <= 0) {
			break;
		}
		// Only add if the variant has a nonzero raw percentage
		if (variant.rawPercentage > 0) {
			variant.floored += 1;
			remainderToDistribute--;
		}
	}

	// Step 4: Format the result:
	// If the original raw percentage is > 0 but less than 1, we display "<1".
	// Otherwise, we display the (possibly incremented) floored value.
	return processed.map(({ anno, count, rawPercentage, floored }) => ({
		anno,
		count,
		percentage: rawPercentage > 0 && rawPercentage < 1 ? "<1" : floored.toString(),
	}));
};
