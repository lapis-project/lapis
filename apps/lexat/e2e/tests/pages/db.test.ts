import fs from "node:fs/promises";

import { expect, test } from "@playwright/test";

import { downloadCsv } from "../../lib/download";
import { gotoPage } from "../../lib/navigation";

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => {
		localStorage.setItem(
			"db-onboarding",
			JSON.stringify({ finishedAt: "2025-05-20T12:12:39.122Z" }),
		);
	});
});

test("DB navigation loads the default question with one table request", async ({ page }) => {
	await gotoPage(page, "/de");
	let tableRequests = 0;
	page.on("request", (request) => {
		if (
			request.method() === "GET" &&
			new URL(request.url()).pathname.includes("/questions/table/")
		) {
			tableRequests += 1;
		}
	});
	await page.getByRole("link", { name: "Belegdatenbank", exact: true }).click();
	await expect(page).toHaveURL(
		(url) => url.pathname === "/de/db" && url.searchParams.get("q") === "11",
	);
	const questions = page.getByTestId("questions");
	await expect(questions).toContainText("AUGENLID/LID");

	const results = page.locator("main").getByText(/^\d+\s+Ergebnisse$/);
	await expect(results).toHaveText(/5806\s+Ergebnisse/);

	await expect(page.locator("tbody").getByRole("row")).toHaveCount(100);
	expect(tableRequests).toBe(1);
});

test.describe("DB page functionality", () => {
	test.beforeEach(async ({ page }) => {
		await gotoPage(page, "/de/db");
	});

	test("page filters", async ({ page }) => {
		// change the question
		await page.getByTestId("questions").click();
		await page.getByRole("option", { name: /DOTTER\/EIGELB/ }).click();

		await expect(page).toHaveURL((url) => {
			const p = new URL(url).searchParams;
			return (
				p.get("a") === "0,100" &&
				p.get("q") === "44" &&
				p.get("r") === "all" &&
				p.get("v") === "all"
			);
		});

		const results = page.locator("main").getByText(/^\d+\s+Ergebnisse$/);
		await expect(results).toHaveText(/5919\s+Ergebnisse/);

		// change the register
		await page.getByTestId("registers").click();
		await page.getByRole("treeitem", { name: /Ihr Hochdeutsch/ }).click();

		await expect(page).toHaveURL((url) => {
			const p = new URL(url).searchParams;
			return (
				p.get("a") === "0,100" && p.get("q") === "44" && p.get("r") === "4" && p.get("v") === "all"
			);
		});

		await expect(results).toHaveText(/417\s+Ergebnisse/);

		// change the variant
		await page.getByTestId("variants").click();
		await page.getByRole("option", { name: /Dotter/ }).click();
		await page.keyboard.press("Escape");

		await expect(page).toHaveURL((url) => {
			const p = new URL(url).searchParams;
			return (
				p.get("a") === "0,100" &&
				p.get("q") === "44" &&
				p.get("r") === "4" &&
				p.get("v") === "Dotter"
			);
		});
		await expect(results).toHaveText(/166\s+Ergebnisse/);

		await gotoPage(page, page.url());
		await expect(results).toHaveText(/166\s+Ergebnisse/);

		await page.getByTestId("reset").click();
		const questions = page.getByTestId("questions");
		await expect(questions).not.toContainText("DOTTER/EIGELB");
		await expect(results).toHaveText(/^0\s+Ergebnisse$/);
	});

	test("age slider", async ({ page }) => {
		await expect(page.getByRole("slider").first()).toBeHidden();
		await page.getByTestId("advanced").click();
		await expect(page.getByTestId("advanced")).toHaveAttribute("aria-expanded", "true");
		// move the lower‑bound thumb from 0 to 10
		const thumb = page.getByRole("slider").first();

		await thumb.focus();
		await thumb.press("Home");
		await thumb.press("ArrowRight"); // +5
		await thumb.press("ArrowRight");

		await expect(page).toHaveURL((url) => {
			const p = new URL(url).searchParams;
			return (
				p.get("a") === "10,100" &&
				p.get("q") === "11" &&
				p.get("r") === "all" &&
				p.get("v") === "all"
			);
		});

		const results = page.locator("main").getByText(/^\d+\s+Ergebnisse$/);
		await expect(results).toHaveText(/5800\s+Ergebnisse/);
	});

	test("register groups select their children and collapse to show all", async ({ page }) => {
		const registers = page.getByTestId("registers");
		await registers.click();

		await page.getByRole("treeitem", { name: "Standardsprachliche Register" }).click();
		await expect(page).toHaveURL((url) => {
			return url.searchParams.getAll("r").join(",") === "1,4,5,6";
		});
		await expect(registers).toContainText("Standardsprachliche Register");

		await page.getByRole("treeitem", { name: "Standardfernere Register" }).click();
		await expect(page).toHaveURL((url) => url.searchParams.get("r") === "all");
		await expect(registers).toContainText("Alle anzeigen");
	});

	test("opening variants closes the register menu", async ({ page }) => {
		await page.getByTestId("registers").click();
		await expect(
			page.getByRole("treeitem", { name: "Standardsprachliche Register" }),
		).toBeVisible();

		await page.getByTestId("variants").click();

		await expect(page.getByRole("option").first()).toBeVisible();
		await expect(page.getByRole("treeitem", { name: "Standardsprachliche Register" })).toBeHidden();
	});

	test("rows per page", async ({ page }) => {
		const rowsSelect = page.getByTestId("rows-per-page");
		await expect(rowsSelect).toHaveText(/100/);
		await rowsSelect.click();
		await page.getByRole("option", { name: /250/ }).click();
		await expect(rowsSelect).toHaveText(/250/);
	});

	test("csv download", async ({ page }, testInfo) => {
		await expect(page.getByRole("columnheader")).toHaveCount(6);
		await expect(page.locator("tbody tr").first().getByRole("cell")).toHaveCount(6);

		const download = await downloadCsv(
			page,
			page.getByRole("button", { name: /Als CSV herunterladen/i }),
		);
		const suggested = download.suggestedFilename();
		expect(suggested).toMatch(/^db-augenlid_lid-\d{8}\.csv$/);

		const filePath = testInfo.outputPath(suggested);
		await download.saveAs(filePath);

		const csv = await fs.readFile(filePath, "utf8");
		const rows = csv.split("\n");
		expect(rows).toHaveLength(5807); // header (1) + items (5806)
		expect(rows[0]).toBe("Informant,Antwort,Variante,Register,Ort,Alter,Längengrad,Breitengrad");
		expect(rows[1]).toMatch(/,\d+(?:\.\d+)?,\d+(?:\.\d+)?$/);
	});

	// TODO
	// test("citation suggestion", async ({ page }) => {
	// 	// open popover and check url & date in citation
	// });
});
