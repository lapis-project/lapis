import { expect, test } from "@playwright/test";

import { gotoPage } from "../../lib/navigation";

test.describe("server-rendered comparison", () => {
	test.use({ javaScriptEnabled: false });

	test("reserves space for the Sankey before the chart mounts", async ({ page }) => {
		await page.goto("/de/compare");
		const plot = page.getByRole("img", { name: "AUGENLID/LID → AUGENLID/LID" });
		await expect(plot).toBeVisible();
		await expect(plot).toHaveCSS("height", "400px");
	});
});

test("keeps the Sankey and comparison filters working across locale changes", async ({ page }) => {
	await gotoPage(page, "/en/compare");
	await expect(
		page.getByRole("img", { name: "AUGENLID/LID → AUGENLID/LID" }).locator("svg"),
	).toBeVisible();

	await page.getByRole("link", { name: "Switch to German" }).click();
	await expect(page).toHaveURL("/de/compare");
	await expect(page).toHaveTitle(/Vergleichsansicht/);
	const leftGerman = page.getByRole("group", { name: "Linke Auswahl" });
	await leftGerman.getByRole("button", { name: "Phänomen", exact: true }).click();
	await page.getByRole("option", { name: "ZUSAMMENKEHREN/KEHREN", exact: true }).first().click();

	const chart = page
		.getByRole("img", { name: "ZUSAMMENKEHREN/KEHREN → AUGENLID/LID", exact: true })
		.locator("svg");
	await expect(chart).toBeVisible();
	await leftGerman.getByRole("button", { name: "Register", exact: true }).click();
	await page.getByRole("option", { name: "Standardsprachliche Register", exact: true }).click();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("listbox")).toHaveCount(0);

	const rightGerman = page.getByRole("group", { name: "Rechte Auswahl" });
	await rightGerman.getByRole("button", { name: "Varianten", exact: true }).click();
	await page.getByRole("option", { name: "Augenlid", exact: true }).click();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("listbox")).toHaveCount(0);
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
		"Augenlid",
	);
});
