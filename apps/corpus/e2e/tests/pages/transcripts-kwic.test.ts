import { expect, test } from "@playwright/test";

import {
	fetchBackendJson,
	type HitsPayload,
	mockBackendJson,
	type SearchPayload,
	waitForBackendGet,
} from "../../lib/api";
import { gotoPage } from "../../lib/navigation";

test.describe("Transcripts KWIC lexical search integration", () => {
	test("sends Word, Lemma, POS, and Regex mode to /corpus/search/2 and updates filter badges", async ({
		page,
	}) => {
		await gotoPage(page, "/de/transcripts");

		const kwicForm = page.locator("form").filter({ hasText: "Wortform" });
		const submitButton = kwicForm.getByRole("button", { name: "Suchen" });
		await expect(submitButton).toBeDisabled();

		const inputs = kwicForm.locator("input");
		await inputs.nth(0).fill("und");
		await inputs.nth(1).fill("und");
		await inputs.nth(2).fill("CCONJ");

		await kwicForm.getByRole("combobox").click();
		await page.getByRole("option", { name: "Regex", exact: true }).click();
		await expect(submitButton).toBeEnabled();

		const searchResponsePromise = waitForBackendGet(
			page,
			"/corpus/search/2",
			(url) =>
				url.searchParams.get("word") === "und" &&
				url.searchParams.get("lemma") === "und" &&
				url.searchParams.get("pos") === "CCONJ" &&
				url.searchParams.get("mode") === "regex",
		);
		await submitButton.click();

		const searchResponse = await searchResponsePromise;
		expect(searchResponse.status()).toBe(200);
		const payload = (await searchResponse.json()) as SearchPayload;
		expect(Array.isArray(payload.transcripts)).toBe(true);
		expect(payload).toHaveProperty("matchesByTranscript");
		expect(payload).toHaveProperty("errors");

		await expect(page).toHaveURL((url) => {
			return (
				url.searchParams.get("word") === "und" &&
				url.searchParams.get("lemma") === "und" &&
				url.searchParams.get("pos") === "CCONJ" &&
				url.searchParams.get("mode") === "regex"
			);
		});

		await expect(page.locator("main")).toContainText("KWIC Treffer");
		await expect(page.getByRole("button", { name: "Filter Wortform entfernen" })).toBeVisible();
		await expect(page.getByRole("button", { name: "Filter Lemma entfernen" })).toBeVisible();
		await expect(page.getByRole("button", { name: "Filter POS entfernen" })).toBeVisible();
	});

	test("combines Austrian state metadata filter with lexical search on /corpus/search/2", async ({
		page,
	}) => {
		await gotoPage(page, "/de/transcripts?state=1");

		const kwicForm = page.locator("form").filter({ hasText: "Wortform" });
		await kwicForm.locator("input").nth(0).fill("Haus");

		const combinedSearchPromise = waitForBackendGet(
			page,
			"/corpus/search/2",
			(url) => url.searchParams.get("state") === "1" && url.searchParams.get("word") === "Haus",
		);
		await kwicForm.getByRole("button", { name: "Suchen" }).click();

		const response = await combinedSearchPromise;
		expect(response.status()).toBe(200);
	});

	test("expands and collapses a transcript's concordance and copies the full line", async ({
		page,
		context,
	}) => {
		await gotoPage(page, "/de/transcripts?state=1");
		await context.grantPermissions(["clipboard-read", "clipboard-write"]);

		const transcript = { instance_id: 101, transcript_name: "Concordance transcript" };
		const line = {
			Tbl_refs: ["transcript_101"],
			toknum: 42,
			Left: [{ strc: "das" }],
			Kwic: [{ str: "Haus" }],
			Right: [{ str: "dort" }],
		};
		await mockBackendJson(page, "/corpus/search/2?state=1&word=Haus", {
			transcripts: [transcript],
			matchesByTranscript: {
				"101": { transcript, hitCount: 1 },
			},
			totalHits: 1,
			transcriptMatchesComplete: true,
			errors: { transcriptMatches: null },
		});
		await mockBackendJson(page, "/corpus/search/2/hits?state=1&word=Haus&instance_id=101", {
			kwic: { Lines: [line], concsize: 1 },
			xml: null,
			matchesByTranscript: { "101": { lines: [line], xmlHits: [] } },
			errors: { kwic: null, xml: null },
		});

		const form = page.getByRole("tabpanel", { name: "Word / Lemma / POS" }).locator("form");
		await form.getByRole("textbox").first().fill("Haus");
		await form.getByRole("button", { name: "Suchen" }).click();

		const transcriptLink = page.getByRole("link", { name: transcript.transcript_name });
		await expect(transcriptLink).toBeVisible();
		const detailUrl = new URL((await transcriptLink.getAttribute("href"))!, page.url());
		expect(detailUrl.pathname).toBe("/de/transcripts/101");
		expect(detailUrl.searchParams.get("word")).toBe("Haus");
		expect(detailUrl.searchParams.has("state")).toBe(false);

		const hitsResponse = waitForBackendGet(
			page,
			"/corpus/search/2/hits",
			(url) => url.searchParams.get("instance_id") === "101",
		);
		await page.getByRole("button", { name: "Mehr", exact: true }).click();
		expect((await hitsResponse).ok()).toBe(true);
		await expect(page.getByText("das", { exact: true })).toBeVisible();
		await expect(page.getByText("Haus", { exact: true })).toBeVisible();
		await expect(page.getByText("dort", { exact: true })).toBeVisible();

		const copyButton = page.getByRole("button", { name: "KWIC-Zeile kopieren" });
		await copyButton.click();
		await page.getByRole("menuitem", { name: "Plain Text" }).click();
		await expect
			.poll(() => page.evaluate(() => navigator.clipboard.readText()))
			.toBe("das Haus dort");

		await page.getByRole("button", { name: "Weniger", exact: true }).click();
		await expect(copyButton).toBeHidden();
		await page.getByRole("button", { name: "Mehr", exact: true }).click();
		await expect(copyButton).toBeVisible();
	});

	test("expands live NoSketch concordance lines and forwards KWIC params to detail route", async ({
		page,
		request,
	}) => {
		const probe = await fetchBackendJson<SearchPayload>(
			request,
			"/corpus/search/2?word=und&has_bkms=false",
		);
		const upstreamError = probe.errors?.transcriptMatches;
		test.skip(
			upstreamError != null && upstreamError.status === null,
			`NoSketch Engine upstream is currently unreachable (${upstreamError?.message ?? "unknown error"})`,
		);
		expect(
			upstreamError,
			`NoSketch Engine returned HTTP ${String(upstreamError?.status)}: ${upstreamError?.message ?? ""}`,
		).toBeNull();
		expect(probe.totalHits ?? 0).toBeGreaterThan(0);

		await gotoPage(page, "/de/transcripts");
		const kwicForm = page.locator("form").filter({ hasText: "Wortform" });
		await kwicForm.locator("input").nth(0).fill("und");

		const searchPromise = waitForBackendGet(
			page,
			"/corpus/search/2",
			(url) => url.searchParams.get("word") === "und",
		);
		await kwicForm.getByRole("button", { name: "Suchen" }).click();
		const searchResponse = await searchPromise;
		expect(searchResponse.status()).toBe(200);
		const searchPayload = (await searchResponse.json()) as SearchPayload;
		expect(searchPayload.totalHits ?? 0).toBeGreaterThan(0);

		await expect(page.locator("main")).toContainText(`(${String(searchPayload.totalHits)})`);

		const expandButton = page.getByRole("button", { name: "Mehr" }).first();
		await expect(expandButton).toBeVisible();

		const hitsPromise = waitForBackendGet(
			page,
			"/corpus/search/2/hits",
			(url) => url.searchParams.get("word") === "und" && url.searchParams.has("instance_id"),
		);
		await expandButton.click();

		const hitsResponse = await hitsPromise;
		expect(hitsResponse.status()).toBe(200);
		const hitsPayload = (await hitsResponse.json()) as HitsPayload;
		expect((hitsPayload.kwic?.Lines ?? []).length).toBeGreaterThan(0);

		await expect(page.getByText("Linker Kontext").first()).toBeVisible();
		await expect(page.getByText("Rechter Kontext").first()).toBeVisible();

		const firstTranscriptLink = page.locator('a[href*="/de/transcripts/"]').first();
		await firstTranscriptLink.click();
		await expect(page).toHaveURL(
			(url) =>
				/^\/de\/transcripts\/\d+$/.test(url.pathname) && url.searchParams.get("word") === "und",
		);
	});
});
