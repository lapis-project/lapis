interface WeightedVariantPair {
	source: string;
	target: string;
	value: number;
}

export interface Association {
	/** Undefined unless both sides have at least two groups. */
	cramersV: number | undefined;
	rows: number;
	columns: number;
}

/** Cramér's V for a contingency table with one weight per observed variant pair. */
export function variantFlowAssociation(flows: ReadonlyArray<WeightedVariantPair>): Association {
	const rowTotals = new Map<string, number>();
	const columnTotals = new Map<string, number>();
	flows.forEach(({ source, target, value }) => {
		rowTotals.set(source, (rowTotals.get(source) ?? 0) + value);
		columnTotals.set(target, (columnTotals.get(target) ?? 0) + value);
	});

	const rows = rowTotals.size;
	const columns = columnTotals.size;
	const degrees = Math.min(rows, columns) - 1;
	if (degrees < 1) return { cramersV: undefined, rows, columns };

	const total = [...rowTotals.values()].reduce((sum, value) => sum + value, 0);
	const phiSquared =
		flows.reduce(
			(sum, { source, target, value }) =>
				sum + (value * value) / (rowTotals.get(source)! * columnTotals.get(target)!),
			0,
		) - 1;
	const cramersV =
		total > 0 ? Math.min(1, Math.sqrt(Math.max(0, phiSquared) / degrees)) : undefined;
	return { cramersV, rows, columns };
}

/** Cohen's conventional thresholds, which strictly apply to tables with one degree of freedom. */
export function associationStrength(cramersV: number): "weak" | "medium" | "strong" {
	if (cramersV < 0.3) return "weak";
	return cramersV < 0.5 ? "medium" : "strong";
}
