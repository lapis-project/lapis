import assert from "node:assert/strict";
import test from "node:test";

import { variantFlowAssociation } from "../../ui/app/utils/variant-flow-association.ts";
import { getRegisterGroupOptions } from "../app/assets/data/static-filter-data.ts";
import {
	countVariantFlow,
	getComparisonAnswers,
	summarizeComparisonAnswers,
} from "../app/utils/variant-flow.ts";

function informant(informant_id, answers) {
	return {
		informant_id,
		answers: answers.map(([annotation, variety = "Dialect"]) => ({ annotation, variety })),
	};
}

const leftAnswers = getComparisonAnswers([
	{
		informants: [
			informant(1, [["A"], ["B", "Standard"], [" Keine Angabe "], [""]]),
			informant(2, [["A", "Standard"]]),
			informant(3, [["unmatched"]]),
		],
	},
	{
		informants: [informant(1, [["A"], ["A", "Standard"]])],
	},
]);
const rightAnswers = getComparisonAnswers([
	{
		informants: [
			informant(1, [["X"], ["Y", "Standard"]]),
			informant(2, [["Y", "Standard"]]),
			informant(4, [["unmatched"]]),
		],
	},
]);
const { variantsByInformant: left, countsByVariant } = summarizeComparisonAnswers(leftAnswers, []);
const { variantsByInformant: right } = summarizeComparisonAnswers(rightAnswers, []);

await test("counts repeated attestations and answers from unmatched informants by register", () => {
	assert.deepEqual(Object.fromEntries(countsByVariant), { A: 4, B: 1, unmatched: 1 });
	const dialect = summarizeComparisonAnswers(leftAnswers, ["Dialect"]);
	assert.deepEqual(Object.fromEntries(dialect.countsByVariant), { A: 2, unmatched: 1 });
});

await test("splits one unit per common informant across distinct pairs", () => {
	const { links, matchedInformants, onlyLeft, onlyRight } = countVariantFlow(left, right, [], []);
	assert.equal(matchedInformants, 2);
	assert.equal(onlyLeft, 1);
	assert.equal(onlyRight, 1);
	assert.deepEqual(links, [
		{ source: "A", target: "X", value: 0.25 },
		{ source: "A", target: "Y", value: 1.25 },
		{ source: "B", target: "X", value: 0.25 },
		{ source: "B", target: "Y", value: 0.25 },
	]);
	assert.equal(
		links.reduce((sum, link) => sum + link.value, 0),
		matchedInformants,
	);
});

await test("reports the observed variant counts and association from the fractional weights", () => {
	const { links } = countVariantFlow(left, right, [], []);
	const { rows, columns, cramersV } = variantFlowAssociation(links);
	assert.equal(rows, 2);
	assert.equal(columns, 2);
	assert.ok(Math.abs(cramersV - 1 / 3) < 1e-12);

	const oneLeftVariant = countVariantFlow(left, right, ["B"], []).links;
	assert.deepEqual(variantFlowAssociation(oneLeftVariant), {
		cramersV: undefined,
		rows: 1,
		columns: 2,
	});
});

await test("applies register and variant filters before calculating the split", () => {
	const { variantsByInformant: dialect } = summarizeComparisonAnswers(leftAnswers, ["Dialect"]);
	const { variantsByInformant: standard } = summarizeComparisonAnswers(rightAnswers, ["Standard"]);
	assert.deepEqual(countVariantFlow(dialect, standard, ["A"], ["Y"]), {
		links: [{ source: "A", target: "Y", value: 1 }],
		matchedInformants: 1,
		onlyLeft: 0,
		onlyRight: 1,
	});
	assert.deepEqual(countVariantFlow(dialect, standard, ["B"], ["Y"]), {
		links: [],
		matchedInformants: 0,
		onlyLeft: 0,
		onlyRight: 2,
	});
	assert.deepEqual(countVariantFlow(left, right, ["B"], []), {
		links: [
			{ source: "B", target: "X", value: 0.5 },
			{ source: "B", target: "Y", value: 0.5 },
		],
		matchedInformants: 1,
		onlyLeft: 0,
		onlyRight: 2,
	});
});

await test("expands both comparison register groups to their member registers", () => {
	const options = getRegisterGroupOptions(() => "All registers");
	assert.deepEqual(
		options.map(({ label }) => label),
		["Standardsprachliche Register", "Standardfernere Register"],
	);
	const [standard, nonstandard] = options;
	const answers = getComparisonAnswers([
		{
			informants: [
				informant(1, [
					["A", "Ihr Hochdeutsch"],
					["B", "Ihr österreichisches Hochdeutsch"],
					["C", "Ihr bestes Hochdeutsch"],
					["D", "Dialekt (Mundart)"],
					["E", "Umgangssprache (Alltagssprache)"],
					["F", "Standardfernere Register"],
					["G", "Sonstige"],
				]),
			],
		},
	]);
	assert.deepEqual(
		[...summarizeComparisonAnswers(answers, standard.registers).variantsByInformant.get(1)],
		["A", "B", "C"],
	);
	assert.deepEqual(
		[...summarizeComparisonAnswers(answers, nonstandard.registers).variantsByInformant.get(1)],
		["D", "E", "F"],
	);
});

await test("uses separate columns when comparing the same variant on both sides", () => {
	assert.deepEqual(countVariantFlow(left, left, ["A"], ["A"]), {
		links: [{ source: "A", target: "A", value: 2 }],
		matchedInformants: 2,
		onlyLeft: 0,
		onlyRight: 0,
	});
});
