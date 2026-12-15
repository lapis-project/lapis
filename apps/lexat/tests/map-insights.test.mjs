import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
	byGroup,
	byVariant,
	countEntriesByGroup,
	filterGroups,
	groupDisplayLabel,
	normaliseGroups,
	updateGroupVariants,
} from "../../ui/app/utils/variant-groups.ts";
import { getRegionalVariantDistribution } from "../../ui/app/utils/variant-percentages.ts";
import {
	countGroups,
	countRegisters,
	locatePoint,
	regionalCooccurrences,
	regionalDistributions,
	surveyAnswers,
} from "../app/utils/map-insights.ts";

const groups = normaliseGroups([], ["A", "B", "C"]);
const answers = [
	{ annotation: "A", response: "a", region: "West", bundesland: "Tirol" },
	{ annotation: "A", response: "a", region: "West", bundesland: "Tirol" },
	{ annotation: "B", response: "b", region: "West", bundesland: "Tirol" },
	{ annotation: "B", response: "b", region: "East", bundesland: "Tirol" },
	{ annotation: "C", response: "c", region: "East", bundesland: "Wien" },
	{ annotation: "A", response: "a" },
	{ annotation: "C", response: "c" },
];

await test("counts answers rather than locations or informants, including repeated answers", () => {
	const points = [
		{
			id: "place",
			lon: 11,
			lat: 47,
			informants: [
				{
					answers: [
						{ annotation: "A", response: "a" },
						{ annotation: "A", response: "a2" },
						{ annotation: "B", response: "b" },
					],
				},
			],
		},
	];
	const entries = surveyAnswers(points, () => ({ region: "West" }));
	assert.deepEqual(countGroups(entries, groups), { A: 2, B: 1 });
	assert.deepEqual(regionalDistributions(entries, "region", groups), [
		{ label: "West", total: 3, counts: { A: 2, B: 1 } },
	]);
	const merged = normaliseGroups([{ id: "", label: "Together", variants: ["A", "B"] }], ["A", "B"]);
	assert.deepEqual(countGroups(entries, merged), { "A,B": 3 });
	assert.equal(points[0].informants[0].answers[1].annotation, "A");
	assert.deepEqual(
		countGroups(
			entries.filter((entry) => entry.annotation === "B"),
			groups,
		),
		{ B: 1 },
	);
});

await test("counts register answers across locations and informants, including custom and missing registers", () => {
	const points = [
		{
			lon: 11,
			lat: 47,
			informants: [
				{
					answers: [
						{ annotation: "A", response: "a", variety: "Dialekt (Mundart)" },
						{ annotation: "A", response: "a2", variety: "Dialekt (Mundart)" },
						{ annotation: "A", response: "a", variety: "Ihr Hochdeutsch" },
					],
				},
				{
					answers: [
						{ annotation: "B", response: "b", variety: "Dialekt (Mundart)" },
						{ annotation: "B", response: "b2", variety: "Custom register" },
					],
				},
			],
		},
		{
			lon: 16,
			lat: 48,
			informants: [
				{
					answers: [
						{ annotation: "B", response: "b", variety: "Ihr Hochdeutsch" },
						{ annotation: "A", response: "a", variety: "" },
						{ annotation: "B", response: "b2", variety: "  " },
					],
				},
			],
		},
	];
	const entries = surveyAnswers(points, () => ({}));
	const counts = countRegisters(entries);
	assert.deepEqual(counts, {
		"Dialekt (Mundart)": 3,
		"Ihr Hochdeutsch": 2,
		"Custom register": 1,
		"": 2,
	});
	assert.equal(
		Object.values(counts).reduce((sum, count) => sum + count, 0),
		entries.length,
	);
	assert.deepEqual(countRegisters(entries.filter((entry) => entry.annotation === "A")), {
		"Dialekt (Mundart)": 2,
		"Ihr Hochdeutsch": 1,
		"": 1,
	});
	assert.deepEqual(countRegisters([]), {});
});

await test("cooccurrences use the selected geography and exclude unknown regions and selected variants", () => {
	assert.deepEqual(regionalCooccurrences(answers, ["A"], "region", groups), { B: 1 });
	assert.deepEqual(regionalCooccurrences(answers, ["A"], "bundesland", groups), { B: 2 });
	assert.deepEqual(regionalCooccurrences(answers, ["A", "B"], "region", groups), { C: 1 });
	assert.deepEqual(regionalCooccurrences([], ["A"], "region", groups), {});
	assert.deepEqual(regionalCooccurrences(answers, [], "region", groups), {});
	assert.deepEqual(regionalDistributions(answers, "region", groups), [
		{ label: "West", total: 3, counts: { A: 2, B: 1 } },
		{ label: "East", total: 2, counts: { B: 1, C: 1 } },
	]);
});

await test("variant distribution uses the total of each region or state", () => {
	const regionalCounts = regionalDistributions(answers, "region", groups);
	assert.deepEqual(getRegionalVariantDistribution(regionalCounts, "B"), [
		{ label: "West", count: 1, value: 1 / 3, percentage: "33" },
		{ label: "East", count: 1, value: 1 / 2, percentage: "50" },
	]);
	assert.deepEqual(getRegionalVariantDistribution(regionalCounts, "A"), [
		{ label: "West", count: 2, value: 2 / 3, percentage: "67" },
	]);

	const stateCounts = regionalDistributions(answers, "bundesland", groups);
	assert.deepEqual(getRegionalVariantDistribution(stateCounts, "C"), [
		{ label: "Wien", count: 1, value: 1, percentage: "100" },
	]);
	assert.deepEqual(getRegionalVariantDistribution(stateCounts, ""), []);
	assert.deepEqual(getRegionalVariantDistribution([], "A"), []);
});

await test("normalises groups after filtering, ungrouping, and changing phenomena without duplicate membership", () => {
	const input = [
		{ id: "", label: "First", variants: ["A", "B", "removed"] },
		{ id: "", label: "Second", variants: ["B", "C"] },
	];
	const normalised = normaliseGroups(input, ["A", "B", "C", "D"]);
	assert.deepEqual(
		normalised.map((group) => group.variants),
		[["A", "B"], ["C"], ["D"]],
	);
	assert.deepEqual(
		normaliseGroups(
			normalised.filter((group) => group.id !== "A,B"),
			["A", "B", "C", "D"],
		)
			.flatMap((group) => group.variants)
			.toSorted(),
		["A", "B", "C", "D"],
	);
	assert.deepEqual(
		normaliseGroups(input, ["New"]).map((group) => group.variants),
		[["New"]],
	);
});

await test("shows only visible variants while preserving group identities and stored membership", () => {
	const stored = normaliseGroups(
		[{ label: "Together", variants: ["A", "B", "C"] }],
		["A", "B", "C", "D"],
	);
	const original = structuredClone(stored);
	const shown = filterGroups(stored, ["A", "C"]);
	assert.deepEqual(shown, [{ id: "A,B,C", label: "Together", variants: ["A", "C"] }]);
	assert.deepEqual(stored, original);
	assert.deepEqual(filterGroups(stored, []), []);
	assert.deepEqual(filterGroups(stored, ["A", "B", "C", "D"]), stored);
});

await test("dragging visible variants preserves hidden members regardless of update order", () => {
	const stored = normaliseGroups(
		[{ variants: ["A", "B", "C"] }, { variants: ["D", "E"] }],
		["A", "B", "C", "D", "E"],
	);
	const [source, target] = filterGroups(stored, ["A", "C", "D"]);
	for (const targetFirst of [false, true]) {
		const next = targetFirst
			? updateGroupVariants(updateGroupVariants(stored, target, ["D", "C"]), source, ["A"])
			: updateGroupVariants(updateGroupVariants(stored, source, ["A"]), target, ["D", "C"]);
		assert.deepEqual(
			next.map((group) => group.variants),
			[
				["A", "B"],
				["D", "E", "C"],
			],
		);
	}
	assert.deepEqual(stored[0].variants, ["A", "B", "C"]);
	assert.deepEqual(stored[1].variants, ["D", "E"]);
});

await test("ungrouping visible variants retains hidden members and restores visible singletons", () => {
	const stored = normaliseGroups(
		[{ label: "Together", variants: ["A", "B", "C", "D"] }],
		["A", "B", "C", "D"],
	);
	const [shown] = filterGroups(stored, ["A", "C"]);
	const next = normaliseGroups(updateGroupVariants(stored, shown, []), ["A", "B", "C", "D"]);
	assert.deepEqual(
		next.map((group) => group.variants),
		[["B", "D"], ["A"], ["C"]],
	);
	assert.equal(next[0].label, "Together");
});

await test("locates real Austrian points in both boundary datasets and leaves foreign points unassigned", () => {
	const regions = JSON.parse(
		readFileSync(
			new URL(
				"../../ui/app/assets/data/dialektregionen-lexat21-optimized.geojson.json",
				import.meta.url,
			),
		),
	).features;
	const states = JSON.parse(
		readFileSync(new URL("../../ui/app/assets/data/bundeslaender.json", import.meta.url)),
	).features;
	assert.equal(locatePoint([16.3738, 48.2082], states, "name"), "Wien");
	assert.equal(locatePoint([11.4041, 47.2692], states, "name"), "Tirol");
	assert.equal(locatePoint([16.3738, 48.2082], regions, "Dialektregion_Name"), "Ostmittelbairisch");
	assert.equal(locatePoint([0, 0], regions, "Dialektregion_Name"), undefined);
	assert.equal(locatePoint([0, 0], states, "name"), undefined);
});

await test("restores groups without ids and counts each location once per group", () => {
	const restored = normaliseGroups(
		[{ label: "Together", variants: ["A", "B", "removed"] }, { variants: ["B", "C"] }],
		["A", "B", "C", "D"],
	);
	assert.deepEqual(byGroup(restored, groupDisplayLabel), {
		"A,B": "Together",
		C: "C",
		D: "D",
	});
	assert.deepEqual(
		byVariant(restored, (group) => group.id),
		{
			A: "A,B",
			B: "A,B",
			C: "C",
			D: "D",
		},
	);
	assert.deepEqual(
		countEntriesByGroup(
			[{ variants: ["A", "A", "B", "C"] }, { variants: ["B"] }, { variants: [] }],
			restored,
		),
		{ "A,B": 2, C: 1 },
	);
});
