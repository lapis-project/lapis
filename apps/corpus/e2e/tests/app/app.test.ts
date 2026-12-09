import { expect, test } from "@playwright/test";

import { gotoPage } from "../../lib/navigation";

test.describe("Corpus app shell and navigation", () => {
	test("renders home, about, and transcripts routes via header navigation", async ({ page }) => {
		await gotoPage(page, "/de");
		await expect(page.getByText("welcome!")).toBeVisible();

		const mainNav = page.getByRole("navigation", { name: "Hauptnavigation" });
		await mainNav.getByRole("link", { name: "Über das Projekt" }).click();
		await expect(page).toHaveURL(/\/de\/about$/);
		await expect(page.getByText("About")).toBeVisible();

		await mainNav.getByRole("link", { name: "Transkripte" }).click();
		await expect(page).toHaveURL(/\/de\/transcripts$/);
		await expect(page.locator("main")).toContainText("Transkripte gefunden");
	});

	test("switches locale between German and English while preserving query params", async ({
		page,
	}) => {
		await gotoPage(page, "/de/transcripts?state=9");

		await page.getByRole("link", { name: "Zu Englisch wechseln" }).click();
		await expect(page).toHaveURL((url) => {
			return url.pathname === "/en/transcripts" && url.searchParams.get("state") === "9";
		});

		await expect(page.getByRole("navigation", { name: "Main", exact: true })).toBeVisible();
		await page.getByRole("link", { name: "Switch to German" }).click();
		await expect(page).toHaveURL((url) => {
			return url.pathname === "/de/transcripts" && url.searchParams.get("state") === "9";
		});
		await expect(page.getByRole("navigation", { name: "Hauptnavigation" })).toBeVisible();
	});

	test("toggles color scheme attribute on root html element", async ({ page }) => {
		await gotoPage(page, "/de");

		await page.getByRole("button", { name: "Farbschema ändern" }).click();
		await page.getByRole("menuitem", { name: "Dunkel" }).click();
		await expect(page.locator("html")).toHaveAttribute("data-ui-color-scheme", "dark");
		await gotoPage(page, "/de");
		await expect(page.locator("html")).toHaveAttribute("data-ui-color-scheme", "dark");

		await page.getByRole("button", { name: "Farbschema ändern" }).click();
		await page.getByRole("menuitem", { name: "Hell" }).click();
		await expect(page.locator("html")).toHaveAttribute("data-ui-color-scheme", "light");
	});

	test("returns to the localized home page from a missing route", async ({ page }) => {
		const response = await gotoPage(page, "/de/missing-corpus-page");
		expect(response?.status()).toBe(404);
		await expect(page.getByRole("heading", { name: "Seite nicht gefunden" })).toBeVisible();

		await page.getByRole("button", { name: "Zur Startseite" }).click();
		await expect(page).toHaveURL(/\/de\/?$/);
		await expect(page.getByText("welcome!")).toBeVisible();
	});
});
