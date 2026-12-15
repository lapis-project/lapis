import { afterEach, expect, test, vi } from "vitest";
import { computed, toValue } from "vue";

import { countEntriesByGroup, normaliseGroups } from "../../ui/app/utils/variant-groups";
import { getRegionalVariantDistribution } from "../../ui/app/utils/variant-percentages";
import { useQuestions } from "../app/composables/use-questions";

afterEach(() => vi.unstubAllGlobals());

test("regional shares count each group once per place, including places with multiple groups", () => {
	const entries = [
		{ Item: "Q", region: "West", bundesland: "Tirol", Benennungsvariante: "A; A2; B" },
		{ Item: "Q", region: "West", bundesland: "Tirol", Benennungsvariante: "B" },
		{ Item: "Q", region: "East", bundesland: "Wien", Benennungsvariante: "A2" },
		{ Item: "Q", bundesland: "Wien", Benennungsvariante: "B" },
		{ Item: "Other", region: "West", bundesland: "Tirol", Benennungsvariante: "B" },
	];
	vi.stubGlobal("computed", computed);
	vi.stubGlobal("toValue", toValue);
	vi.stubGlobal("useDatasetStore", () => ({ entriesFor: () => entries }));
	vi.stubGlobal("useVariantGroups", () => ({ countEntriesByGroup }));

	const { getRegionalDistributions } = useQuestions("dataset");
	const groups = normaliseGroups([{ variants: ["A", "A2"] }], ["A", "A2", "B"]);
	const regionCounts = getRegionalDistributions("Q", "region", groups);
	expect(regionCounts).toEqual([
		{ label: "West", counts: { "A,A2": 1, B: 2 } },
		{ label: "East", counts: { "A,A2": 1 } },
	]);
	expect(getRegionalVariantDistribution(regionCounts, "A,A2")).toEqual([
		{ label: "West", count: 1, value: 1 / 3, percentage: "33" },
		{ label: "East", count: 1, value: 1, percentage: "100" },
	]);

	const stateCounts = getRegionalDistributions("Q", "bundesland", groups);
	expect(getRegionalVariantDistribution(stateCounts, "A,A2")).toEqual([
		{ label: "Tirol", count: 1, value: 1 / 3, percentage: "33" },
		{ label: "Wien", count: 1, value: 1 / 2, percentage: "50" },
	]);
});
