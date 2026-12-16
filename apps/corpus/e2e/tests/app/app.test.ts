import { expect, test } from "@playwright/test";

import { gotoPage } from "../../lib/navigation";

test.describe("Corpus app shell and navigation", () => {
	test("renders home, about, and transcripts routes via header navigation", async ({ page }) => {
		await gotoPage(page, "/de");
		await expect(
			page.getByRole("heading", { level: 1, name: "Linguistisches Interface für Verbale Inhalte" }),
		).toBeVisible();

		const mainNav = page.getByRole("navigation", { name: "Hauptnavigation" });
		await mainNav.getByRole("link", { name: "Über das Projekt" }).click();
		await expect(page).toHaveURL(/\/de\/about$/);
		await expect(page.getByText("About")).toBeVisible();

		await mainNav.getByRole("link", { name: "Transkripte" }).click();
		await expect(page).toHaveURL(/\/de\/transcripts$/);
		await expect(page.locator("main")).toContainText("Transkripte gefunden");
	});

	test("loads the homepage statistics only when the reader approaches them", async ({ page }) => {
		const releaseStatistics = Promise.withResolvers<void>();
		let statisticsRequests = 0;
		await page.emulateMedia({ reducedMotion: "reduce" });
		await page.route(
			(url) => url.pathname.endsWith("/stat"),
			async (route) => {
				statisticsRequests += 1;
				await releaseStatistics.promise;
				await route.fulfill({
					json: { audio_duration: 19332 },
					headers: {
						"access-control-allow-origin": new URL(page.url()).origin,
						"access-control-allow-credentials": "true",
					},
				});
			},
		);

		const statistics = page.locator("#statistics");
		try {
			await gotoPage(page, "/de");
			await expect(page.getByRole("heading", { name: /Transkripte lesen/ })).toBeVisible();
			await expect(statistics).toHaveAttribute("aria-busy", "false");
			expect(statisticsRequests).toBe(0);

			await statistics.getByText("Aufgezeichnete Gesprächsminuten").scrollIntoViewIfNeeded();
			await expect(statistics).toHaveAttribute("aria-busy", "true");
			await expect(statistics.getByText("–", { exact: true }).first()).toBeVisible();
		} finally {
			releaseStatistics.resolve();
		}

		await expect(statistics.getByText("19.332", { exact: true })).toBeVisible();
		expect(statisticsRequests).toBe(1);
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

	test("switches color schemes and persists the selection across reloads", async ({ page }) => {
		await gotoPage(page, "/de");

		await page.getByRole("button", { name: "Farbschema ändern" }).click();
		await page.getByRole("menuitem", { name: "Dunkel" }).click();
		await expect(page.locator("html")).toHaveClass(/\bdark\b/);
		await gotoPage(page, "/de");
		await expect(page.locator("html")).toHaveClass(/\bdark\b/);

		await page.getByRole("button", { name: "Farbschema ändern" }).click();
		await page.getByRole("menuitem", { name: "Hell" }).click();
		await expect(page.locator("html")).toHaveClass(/\blight\b/);
	});

	test("returns to the localized home page from a missing route", async ({ page }) => {
		const response = await gotoPage(page, "/de/missing-corpus-page");
		expect(response?.status()).toBe(404);
		await expect(page.getByRole("heading", { name: "Seite nicht gefunden" })).toBeVisible();

		await page.getByRole("button", { name: "Zur Startseite" }).click();
		await expect(page).toHaveURL(/\/de\/?$/);
		await expect(
			page.getByRole("heading", { level: 1, name: "Linguistisches Interface für Verbale Inhalte" }),
		).toBeVisible();
	});
});
