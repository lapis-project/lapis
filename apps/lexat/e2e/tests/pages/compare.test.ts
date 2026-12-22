import { expect, test } from "@playwright/test";

import { gotoPage } from "../../lib/navigation";

test.describe("server-rendered comparison", () => {
	test.use({ javaScriptEnabled: false });

	test("reserves space for the Sankey before the chart mounts", async ({ page }) => {
		await page.goto("/de/compare");
		const plot = page.getByRole("img", { name: "OMA/GROSSMUTTER → OPA/GROSSVATER" });
		await expect(plot).toBeVisible();
		await expect(plot).toHaveCSS("height", "400px");
		const counts = page.getByRole("region", { name: "Belegzahlen" });
		await expect(counts.getByRole("heading", { level: 3 })).toHaveText([
			"OMA/GROSSMUTTER",
			"OPA/GROSSVATER",
		]);
		await expect(counts.getByRole("term").filter({ hasText: /^Großmutter$/ })).toBeVisible();
		await expect(counts.getByRole("term").filter({ hasText: /^Großvater$/ })).toBeVisible();
	});
});

test("switches both comparison selections to the chosen survey round", async ({ page }) => {
	await gotoPage(page, "/en/compare");
	const surveyRounds = page.getByRole("radiogroup", { name: "Survey round" });
	const roundOne = surveyRounds.getByRole("radio", { name: "Round 1" });
	const roundTwo = surveyRounds.getByRole("radio", { name: "Round 2" });
	await expect(roundOne).toBeChecked();

	const left = page.getByRole("group", { name: "Left selection" });
	const right = page.getByRole("group", { name: "Right selection" });
	const leftPhenomenon = left.getByRole("button", { name: "Phenomenon", exact: true });
	const rightPhenomenon = right.getByRole("button", { name: "Phenomenon", exact: true });
	const leftRegister = left.getByRole("button", { name: "Register", exact: true });
	const rightVariants = right.getByRole("button", { name: "Variants", exact: true });

	await leftPhenomenon.click();
	await page.getByRole("option", { name: "ZUSAMMENKEHREN/KEHREN", exact: true }).click();
	await leftRegister.click();
	await page.getByRole("option", { name: "Standardsprachliche Register", exact: true }).click();
	await page.keyboard.press("Escape");
	await rightVariants.click();
	await page.getByRole("option", { name: "Großvater", exact: true }).click();
	await page.keyboard.press("Escape");

	const responseSurveyIds: Array<string | null> = [];
	page.on("request", (request) => {
		const url = new URL(request.url());
		if (url.pathname === "/questions" && url.searchParams.has("phenomenonId")) {
			responseSurveyIds.push(url.searchParams.get("surveyIds"));
		}
	});

	await roundTwo.click();
	await expect(roundTwo).toBeChecked();
	const roundTwoLeft = "FASCHIERTES/HACKFLEISCH";
	const roundTwoRight = "KARFIOL/BLUMENKOHL";
	await expect(leftPhenomenon).toHaveText(roundTwoLeft);
	await expect(rightPhenomenon).toHaveText(roundTwoRight);
	await expect(leftRegister).toHaveText("All registers");
	await expect(rightVariants).toHaveText("All variants");
	await expect(page.getByRole("img", { name: `${roundTwoLeft} → ${roundTwoRight}` })).toBeVisible();
	expect(responseSurveyIds).toEqual(["2", "2"]);

	await leftPhenomenon.click();
	await expect(page.getByRole("option", { name: roundTwoLeft })).toBeVisible();
	await expect(page.getByRole("option", { name: "OPA/GROSSVATER", exact: true })).toHaveCount(0);
	await page.keyboard.press("Escape");

	await roundTwo.press("ArrowLeft");
	await expect(roundOne).toBeChecked();
	await expect(leftPhenomenon).toHaveText("OMA/GROSSMUTTER");
	await expect(rightPhenomenon).toHaveText("OPA/GROSSVATER");
	await expect(page.getByRole("img", { name: "OMA/GROSSMUTTER → OPA/GROSSVATER" })).toBeVisible();
	expect(responseSurveyIds).toEqual(["2", "2", "1", "1"]);
});

test("keeps the Sankey and comparison filters working across locale changes", async ({ page }) => {
	await gotoPage(page, "/en/compare");
	await expect(
		page.getByRole("img", { name: "OMA/GROSSMUTTER → OPA/GROSSVATER" }).locator("svg"),
	).toBeVisible();

	await page.getByRole("link", { name: "Switch to German" }).click();
	await expect(page).toHaveURL("/de/compare");
	await expect(page).toHaveTitle(/Vergleichsansicht/);
	const counts = page.getByRole("region", { name: "Belegzahlen" });
	const leftGerman = page.getByRole("group", { name: "Linke Auswahl" });
	await leftGerman.getByRole("button", { name: "Phänomen", exact: true }).click();
	await page.getByRole("option", { name: "ZUSAMMENKEHREN/KEHREN", exact: true }).first().click();

	const chart = page
		.getByRole("img", { name: "ZUSAMMENKEHREN/KEHREN → OPA/GROSSVATER", exact: true })
		.locator("svg");
	await expect(chart).toBeVisible();
	const leftCounts = counts.getByRole("heading", { name: "ZUSAMMENKEHREN/KEHREN" }).locator("..");
	const rightCounts = counts.getByRole("heading", { name: "OPA/GROSSVATER" }).locator("..");
	const unfilteredCounts = await leftCounts.getByRole("definition").allTextContents();
	expect(unfilteredCounts.length).toBeGreaterThan(0);
	await leftGerman.getByRole("button", { name: "Register", exact: true }).click();
	await page.getByRole("option", { name: "Standardsprachliche Register", exact: true }).click();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("listbox")).toHaveCount(0);
	await expect
		.poll(() => leftCounts.getByRole("definition").allTextContents())
		.not.toEqual(unfilteredCounts);

	const rightGerman = page.getByRole("group", { name: "Rechte Auswahl" });
	await rightGerman.getByRole("button", { name: "Varianten", exact: true }).click();
	await page.getByRole("option", { name: "Großvater", exact: true }).click();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("listbox")).toHaveCount(0);
	await expect(rightCounts.getByRole("term")).toHaveText(["Großvater"]);
	await expect(chart).toBeVisible();

	await page.getByRole("link", { name: "Zu Englisch wechseln" }).click();
	await expect(page).toHaveURL("/en/compare");
	await expect(page).toHaveTitle(/Comparison view/);
	await expect(chart).toBeVisible();
	const leftEnglish = page.getByRole("group", { name: "Left selection" });
	await expect(leftEnglish.getByRole("button", { name: "Phenomenon", exact: true })).toHaveText(
		"ZUSAMMENKEHREN/KEHREN",
	);
	await expect(leftEnglish.getByRole("button", { name: "Register", exact: true })).toHaveText(
		"Standardsprachliche Register",
	);
	const rightEnglish = page.getByRole("group", { name: "Right selection" });
	await expect(rightEnglish.getByRole("button", { name: "Variants", exact: true })).toHaveText(
		"Großvater",
	);
});
