import fs from "node:fs/promises";

import { expect, test } from "@playwright/test";

import { parseDelimitedText } from "@/utils/tabular-data";

import { downloadCsv } from "../../lib/download";
import { gotoPage } from "../../lib/navigation";

test.use({
	baseURL: "http://localhost:3000",
	storageState: {
		cookies: [],
		origins: [
			{
				origin: "http://localhost:3000", // ⬅️  no path
				localStorage: [
					{
						name: "map-onboarding",
						value: JSON.stringify({ finishedAt: "2025-05-20T12:12:39.122Z" }),
					},
				],
			},
		],
	},
});

test.describe("Maps page functionality", () => {
	test.beforeEach(async ({ page }) => {
		// stop external map/tiles from slowing the test
		await page.route(
			/^https:\/\/[^/]*(?:cartocdn\.com|openstreetmap\.org|maplibre\.org)\//,
			(route) => route.fulfill({ status: 204 }),
		);

		// Use a fixed question, then exercise the empty state through the reset control.
		await gotoPage(page, "/de/maps?q=11");
		await page.getByTestId("reset").click();
		await expect(page.getByTestId("questions")).toHaveText("Phänomen");
	});

	test("page filters, url params and element visibility", async ({ page, context }) => {
		await context.grantPermissions(["clipboard-read", "clipboard-write"], {
			origin: "http://localhost:3000",
		});

		const questions = page.getByTestId("questions");
		await expect(questions).toHaveText("Phänomen");

		const copyUrl = page.getByRole("button", { name: /^URL kopier(en|t)$/ });
		const expectCopiedUrl = async () => {
			await copyUrl.click();
			await expect(copyUrl).toHaveText("URL kopiert");
			await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
		};
		await expect(copyUrl).toHaveText("URL kopieren");
		await expectCopiedUrl();

		await expect(page.getByTestId("dataLegend")).toBeHidden();
		await expect(page.getByTestId("regionLegend")).toBeVisible();
		await expect(page.getByTestId("variantLegend")).toBeHidden();

		await expect(page.getByTestId("resetOnboarding")).toBeVisible();
		await expect(page.getByTestId("goToDbPage")).toBeHidden();

		await questions.click();
		await page.getByRole("option", { name: /AUGENLID\/LID/ }).click();

		await expect(page).toHaveURL((url) => {
			const p = new URL(url).searchParams;
			return (
				p.get("a") === "0,100" &&
				p.get("q") === "11" &&
				p.get("r") === "all" &&
				p.get("v") === "all" &&
				p.get("sv") === "false"
			);
		});
		await expectCopiedUrl();

		await expect(page.getByTestId("datapoints")).toContainText("Ortspunkte: 538");
		await expect(page.getByTestId("informants")).toContainText("Antwortende: 1918");

		const locationTable = page.getByTestId("locationTable");
		await expect(locationTable).toBeVisible();
		await expect(locationTable.getByRole("row")).toHaveCount(1477);

		const variantTable = page.getByTestId("variantTable");
		await expect(variantTable).toBeVisible();
		await expect(variantTable.getByRole("row")).toHaveCount(8);

		await expect(page.getByTestId("dataLegend")).toBeVisible();
		await expect(page.getByTestId("regionLegend")).toBeVisible();
		await expect(page.getByTestId("variantLegend")).toBeVisible();

		await expect(page.getByTestId("resetOnboarding")).toBeVisible();
		await expect(page.getByTestId("goToDbPage")).toBeVisible();

		// change the register
		const registers = page.getByTestId("registers");
		await registers.click();
		await page.getByRole("treeitem", { name: /Ihr Hochdeutsch/ }).click();

		await expect(page).toHaveURL((url) => {
			const p = new URL(url).searchParams;
			return (
				p.get("a") === "0,100" &&
				p.get("q") === "11" &&
				p.get("r") === "4" &&
				p.get("v") === "all" &&
				p.get("sv") === "false"
			);
		});
		await expectCopiedUrl();

		await expect(page.getByTestId("datapoints")).toContainText("Ortspunkte: 165");
		await expect(page.getByTestId("informants")).toContainText("Antwortende: 368");

		await expect(locationTable.getByRole("row", { includeHidden: true })).toHaveCount(188);
		await expect(variantTable.getByRole("row", { includeHidden: true })).toHaveCount(6);

		// change the variant
		const variants = page.getByTestId("variants");
		await variants.click();
		await page.getByRole("option", { name: /Augenlid/ }).click();
		await page.keyboard.press("Escape");

		await expect(page).toHaveURL((url) => {
			const p = new URL(url).searchParams;
			return (
				p.get("a") === "0,100" &&
				p.get("q") === "11" &&
				p.get("r") === "4" &&
				p.get("v") === "Augenlid" &&
				p.get("sv") === "false"
			);
		});
		await expectCopiedUrl();

		await expect(page.getByTestId("datapoints")).toContainText("Ortspunkte: 131");
		await expect(page.getByTestId("informants")).toContainText("Antwortende: 271");

		await expect(locationTable.getByRole("row", { includeHidden: true })).toHaveCount(132);
		await expect(variantTable.getByRole("row", { includeHidden: true })).toHaveCount(3);

		await page.getByTestId("reset").click();
		await expect(questions).toHaveText("Phänomen");
		await expect(registers).toContainText("Alle anzeigen");
		await expect(variants).toContainText("Alle anzeigen");
		await expect(locationTable).toBeHidden();
		await expect(variantTable).toBeHidden();
		await expect(page.getByTestId("dataLegend")).toBeHidden();
		await expect(page.getByTestId("regionLegend")).toBeVisible();
		await expect(page.getByTestId("variantLegend")).toBeHidden();
		await expect(page.getByTestId("resetOnboarding")).toBeVisible();
		await expect(page.getByTestId("goToDbPage")).toBeHidden();
	});

	test("age slider", async ({ page }) => {
		const advancedFilters = page.getByRole("button", { name: "Toggle advanced filters" });
		await expect(page.getByRole("slider").first()).toBeHidden();
		await advancedFilters.click();
		await expect(advancedFilters).toHaveAttribute("aria-expanded", "true");

		// move the lower‑bound thumb from 0 to 10
		const thumb = page.getByRole("slider").first();
		await expect(thumb).toBeVisible();

		await thumb.focus();
		await thumb.press("Home");
		await thumb.press("ArrowRight"); // +5
		await thumb.press("ArrowRight");

		await expect(page).toHaveURL((url) => {
			const p = new URL(url).searchParams;
			return (
				p.get("a") === "10,100" &&
				p.get("r") === "all" &&
				p.get("v") === "all" &&
				p.get("sv") === "false"
			);
		});
	});

	test("csv download", async ({ page }, testInfo) => {
		const questions = page.getByTestId("questions");

		await questions.click();
		const surveyResponse = page.waitForResponse((response) => {
			const url = new URL(response.url());
			return url.pathname.endsWith("/questions") && url.searchParams.get("phenomenonId") === "11";
		});
		await page.getByRole("option", { name: /AUGENLID\/LID/ }).click();
		const places: Array<{ place_name: string; lon: number; lat: number }> = await (
			await surveyResponse
		).json();
		const coordinates = new Set(
			places.map(({ place_name, lon, lat }) => JSON.stringify([place_name, lon, lat])),
		);

		for (const [tableId, filePattern, columns, countColumn, countFooterIndex] of [
			[
				"locationTable",
				/^lexat21-map-augenlid-lid-locations-\d{8}\.csv$/,
				["Ort", "Variante", "Anzahl", "Register"],
				"Anzahl",
				2,
			],
			[
				"variantTable",
				/^lexat21-map-augenlid-lid-registers-\d{8}\.csv$/,
				["Variante", "Dialekt+UG", "Standard", "Gesamt", "Ort"],
				"Gesamt",
				3,
			],
		] as const) {
			const table = page.getByTestId(tableId);
			await expect(table.getByRole("columnheader")).toHaveCount(4);
			await expect(table.locator("tbody tr").first().getByRole("cell")).toHaveCount(4);

			const download = await downloadCsv(
				page,
				table.getByRole("button", { name: /Als CSV herunterladen/i }),
			);
			const fileName = download.suggestedFilename();
			expect(fileName).toMatch(filePattern);
			const filePath = testInfo.outputPath(fileName);
			await download.saveAs(filePath);
			const csv = parseDelimitedText(await fs.readFile(filePath, "utf8"));
			expect(csv.columns).toEqual([...columns, "Längengrad", "Breitengrad"]);

			const csvTotal = csv.rows.reduce((total, row) => total + Number(row[countColumn]), 0);
			const displayedTotal = await table.locator("tfoot td").nth(countFooterIndex).innerText();
			expect(csvTotal).toBe(Number(displayedTotal));
			expect(
				csv.rows.filter((row) => {
					const lon = row.Längengrad;
					const lat = row.Breitengrad;
					return (
						!lon || !lat || !coordinates.has(JSON.stringify([row.Ort, Number(lon), Number(lat)]))
					);
				}),
			).toHaveLength(0);
		}
	});

	test("reset onboarding", async ({ page }) => {
		const resetOnboarding = page.getByTestId("resetOnboarding");
		await expect(resetOnboarding).toBeVisible();
		await resetOnboarding.click();
		const onboardingStep = page.getByTestId("onboardingStep");
		await expect(onboardingStep.getByRole("heading", { name: "Hallo!" })).toBeVisible();
		await onboardingStep.getByRole("button", { name: "Weiter" }).click();
		await expect(onboardingStep.getByRole("heading", { name: "Phänomenauswahl" })).toBeVisible();
		await expect(onboardingStep.getByRole("button", { name: "Zurück" })).toBeVisible();
		await onboardingStep.getByRole("button", { name: "Weiter" }).click();
		await expect(onboardingStep.getByRole("heading", { name: "Weitere Filter" })).toBeVisible();
		await expect(onboardingStep.getByRole("button", { name: "Zurück" })).toBeVisible();
		await onboardingStep.getByRole("button", { name: "Weiter" }).click();
		await expect(
			onboardingStep.getByRole("heading", { name: "Filter zurücksetzen" }),
		).toBeVisible();
		await expect(onboardingStep.getByRole("button", { name: "Zurück" })).toBeVisible();
		await onboardingStep.getByRole("button", { name: "Weiter" }).click();
		await expect(
			onboardingStep.getByRole("heading", { name: "Erweiterte Funktionen" }),
		).toBeVisible();
		await expect(onboardingStep.getByRole("button", { name: "Zurück" })).toBeVisible();
		await onboardingStep.getByRole("button", { name: "Weiter" }).click();
		await expect(onboardingStep.getByRole("heading", { name: "Mehr erfahren" })).toBeVisible();
		await expect(onboardingStep.getByRole("button", { name: "Zurück" })).toBeVisible();
		await onboardingStep.getByRole("button", { name: "Los gehts!" }).click();

		// check if localStorage entry was set after onboarding is finished
		const item = await page.evaluate(() => window.localStorage.getItem("map-onboarding"));
		expect(item).not.toBeNull();
	});
});
