import { expect, test } from "@playwright/test";

import {
	backendBaseUrl,
	type HitsPayload,
	mockBackendJson,
	resolveDetailFixture,
	waitForBackendGet,
	type WaveformPayload,
} from "../../lib/api";
import { gotoPage } from "../../lib/navigation";

test.describe("Transcript detail view, viewer controls, and audio/waveform", () => {
	test("renders transcript preview metadata, virtualized timeline, and token details dialog", async ({
		page,
		request,
	}) => {
		const target = await resolveDetailFixture(request);
		const meta = target.preview.metadata[0]!;

		await gotoPage(page, `/de/transcripts/${String(target.id)}`);

		await expect(page.locator("h1")).toHaveText(meta.transcript_name ?? "");
		if (meta.place_name) {
			await expect(page.locator("main")).toContainText(meta.place_name);
		}
		if (meta.survey_type_name) {
			await expect(page.locator("main")).toContainText(meta.survey_type_name);
		}

		const viewerContainer = page.locator("#eventViewContainer");
		await expect(viewerContainer).toBeVisible();
		await expect(viewerContainer.getByText("Zeitleiste").first()).toBeVisible();

		const firstRow = viewerContainer.locator('[data-row-index="0"]');
		await expect(firstRow).toBeVisible();

		// Open token details dialog from a non-empty token cell
		const firstToken = firstRow
			.locator("[data-highlighted-token]")
			.filter({ hasText: /\S+/ })
			.first();
		await expect(firstToken).toBeVisible();
		await firstToken.click();

		const dialog = page.getByRole("dialog");
		await expect(dialog).toBeVisible();
		await expect(dialog.getByText("Details")).toBeVisible();
		await expect(dialog).toContainText("Sprecher:");
		await expect(dialog).toContainText("Standardorthografische Transkription:");

		await page.keyboard.press("Escape");
		await expect(dialog).toBeHidden();
	});

	test("toggles lu/phon transcription tiers and speaker visibility", async ({ page, request }) => {
		const target = await resolveDetailFixture(request);
		const firstSpeaker = target.preview.unique_informant_ids[0]!;

		await gotoPage(page, `/de/transcripts/${String(target.id)}`);

		const firstRow = page.locator('#eventViewContainer [data-row-index="0"]');
		await expect(firstRow).toBeVisible();

		// Tiers lu and phon are off by default
		await expect(firstRow.getByText("lu", { exact: true })).toHaveCount(0);
		await expect(firstRow.getByText("phon", { exact: true })).toHaveCount(0);

		await page.locator("#show-lu").click();
		await expect(firstRow.getByText("lu", { exact: true }).first()).toBeVisible();

		await page.locator("#show-phon").click();
		await expect(firstRow.getByText("phon", { exact: true }).first()).toBeVisible();

		await page.locator("#show-lu").click();
		await page.locator("#show-phon").click();
		await expect(firstRow.getByText("lu", { exact: true })).toHaveCount(0);
		await expect(firstRow.getByText("phon", { exact: true })).toHaveCount(0);

		// Speaker visibility toggle
		const speakerHeaderCells = firstRow.locator(".bg-gray-200");
		const initialSpeakerCount = await speakerHeaderCells.count();
		expect(initialSpeakerCount).toBe(target.preview.unique_informant_ids.length);

		const speakerCheckbox = page.locator(`#speaker-${String(firstSpeaker)}`);
		await speakerCheckbox.click();
		await expect(speakerHeaderCells).toHaveCount(initialSpeakerCount - 1);

		await speakerCheckbox.click();
		await expect(speakerHeaderCells).toHaveCount(initialSpeakerCount);
	});

	test("loads the waveform and plays, pauses, stops, and seeks in streamed audio", async ({
		page,
		request,
	}) => {
		const target = await resolveDetailFixture(request, { requiresAudio: true });

		const waveformResponsePromise = waitForBackendGet(page, `/audio/waveform/${String(target.id)}`);
		await gotoPage(page, `/de/transcripts/${String(target.id)}`);

		const waveformResponse = await waveformResponsePromise;
		expect(waveformResponse.status()).toBe(200);
		const waveformJson = (await waveformResponse.json()) as WaveformPayload;
		expect(waveformJson.version).toBe(1);
		expect(waveformJson.duration).toBeGreaterThan(0);
		expect(waveformJson.channels.length).toBeGreaterThan(0);

		const waveformContainer = page.locator("#audioPlayer [data-status]");
		await expect(waveformContainer).toHaveAttribute("data-status", "ready", { timeout: 15_000 });

		const audioElement = page.locator("#audioPlayer audio");
		await expect(audioElement).toHaveAttribute(
			"src",
			`${backendBaseUrl}/audio/stream/${String(target.id)}`,
		);

		// Verify backend byte-range streaming contract used by HTMLAudioElement seeking
		const rangeResponse = await request.get(`${backendBaseUrl}/audio/stream/${String(target.id)}`, {
			headers: { Range: "bytes=0-1023" },
		});
		expect(rangeResponse.status()).toBe(206);
		expect(rangeResponse.headers()["accept-ranges"]).toBe("bytes");
		expect(rangeResponse.headers()["content-range"]).toMatch(/^bytes 0-1023\/\d+$/);
		const body = await rangeResponse.body();
		expect(body.byteLength).toBe(1024);

		const audioPlayer = page.locator("#audioPlayer");
		const currentTime = () => audioElement.evaluate((audio: HTMLAudioElement) => audio.currentTime);
		await expect(audioElement).toHaveJSProperty("paused", true);
		await audioPlayer.getByRole("button", { name: "Audio abspielen" }).click();
		await expect(audioElement).toHaveJSProperty("paused", false);
		await expect.poll(currentTime).toBeGreaterThan(0);

		await audioPlayer.getByRole("button", { name: "Wiedergabe pausieren" }).click();
		await expect(audioElement).toHaveJSProperty("paused", true);
		await expect.poll(currentTime).toBeGreaterThan(0);

		await audioPlayer.getByRole("button", { name: "Wiedergabe stoppen" }).click();
		await expect.poll(currentTime).toBe(0);
		await waveformContainer.locator('[part="wrapper"]').click({ position: { x: 60, y: 12 } });
		await expect.poll(currentTime).toBeGreaterThan(0);
		await expect(audioElement).toHaveJSProperty("paused", true);
	});

	test("handles missing audio/waveform gracefully without breaking transcript viewer", async ({
		page,
		request,
	}) => {
		const target = await resolveDetailFixture(request);
		const waveformPath = `/audio/waveform/${String(target.id)}`;
		await mockBackendJson(page, waveformPath, { error: "Waveform not found" }, 404);
		await mockBackendJson(
			page,
			`/audio/stream/${String(target.id)}`,
			{ error: "Audio not found" },
			404,
		);
		const waveformResponsePromise = waitForBackendGet(page, waveformPath);
		await gotoPage(page, `/de/transcripts/${String(target.id)}`);

		const waveformResponse = await waveformResponsePromise;
		expect(waveformResponse.status()).toBe(404);

		await expect(page.locator("#audioPlayer [data-status]")).toHaveAttribute(
			"data-status",
			"error",
		);
		const viewer = page.locator("#eventViewContainer");
		await expect(viewer).toBeVisible();
		await viewer.locator("[data-highlighted-token]").filter({ hasText: /\S+/ }).first().click();
		await expect(page.getByRole("dialog")).toBeVisible();
	});

	test("queries transcript-scoped KWIC hits from detail sidebar", async ({ page, request }) => {
		const target = await resolveDetailFixture(request);

		await gotoPage(page, `/de/transcripts/${String(target.id)}`);

		const kwicForm = page.locator("form").filter({ hasText: "Wortform" });
		await kwicForm.locator("input").nth(0).fill("und");

		const hitsPromise = waitForBackendGet(
			page,
			"/corpus/search/2/hits",
			(url) =>
				url.searchParams.get("word") === "und" &&
				url.searchParams.get("instance_id") === String(target.id),
		);
		await kwicForm.getByRole("button", { name: "Suchen" }).click();

		const hitsResponse = await hitsPromise;
		expect(hitsResponse.status()).toBe(200);
		const hitsPayload = (await hitsResponse.json()) as HitsPayload;

		await expect(page.getByText("KWIC-Treffer")).toBeVisible();

		if (hitsPayload.errors?.kwic == null && (hitsPayload.kwic?.concsize ?? 0) > 0) {
			await expect(
				page.locator('#eventViewContainer [data-highlighted-token="true"]').first(),
			).toBeVisible();
		}
	});

	test("moves between scoped concordance highlights and clears them with the search filter", async ({
		page,
		request,
	}) => {
		const { id, preview } = await resolveDetailFixture(request);
		const tokens = Object.values(preview.transcript_data.events).flat();
		const occurrences = new Map<string, number>();
		for (const token of tokens) {
			const word = token.ortho?.trim() ?? "";
			occurrences.set(word, (occurrences.get(word) ?? 0) + 1);
		}
		const words = Array.from(occurrences)
			.filter(([word, count]) => /^\p{L}+$/u.test(word) && count === 1)
			.slice(0, 2)
			.map(([word]) => word);
		expect(words, "Expected two distinct words in the transcript preview").toHaveLength(2);
		const query = words.join("|");
		const hitsParams = new URLSearchParams({ word: query, mode: "regex", instance_id: String(id) });

		await gotoPage(page, `/de/transcripts/${String(id)}`);
		await mockBackendJson(page, `/corpus/search/2/hits?${hitsParams.toString()}`, {
			kwic: {
				concsize: words.length,
				Lines: words.map((word) => ({
					Kwic: [
						{ str: word, token_id: tokens.find((token) => token.ortho?.trim() === word)!.token_id },
					],
				})),
			},
			matchesByTranscript: {},
		});

		const form = page.getByRole("tabpanel", { name: "Filter" }).locator("form");
		await form.getByRole("combobox").click();
		await page.getByRole("option", { name: "Regex", exact: true }).click();
		await form.getByRole("textbox").first().fill(query);
		await form.getByRole("button", { name: "Suchen" }).click();

		const current = page.locator('#eventViewContainer [data-current-highlighted-token="true"]');
		await expect(page.getByText("1/2", { exact: true })).toBeVisible();
		await expect(current).toHaveAttribute("data-highlight-target", "0");
		await expect(current).toHaveAttribute("data-highlighted-token", "true");
		const firstWord = (await current.innerText()).trim();
		expect(words).toContain(firstWord);

		await page.getByRole("button", { name: "Nächster Treffer" }).click();
		await expect(page.getByText("2/2", { exact: true })).toBeVisible();
		await expect(current).toHaveText(words.find((word) => word !== firstWord)!);
		await page.getByRole("button", { name: "Vorheriger Treffer" }).click();
		await expect(page.getByText("1/2", { exact: true })).toBeVisible();
		await expect(current).toHaveText(firstWord);

		await page.getByRole("button", { name: "Filter Wortform entfernen" }).click();
		await expect(page.getByText("KWIC-Treffer", { exact: true })).toBeHidden();
		await expect(current).toHaveCount(0);
		await expect(form.getByRole("textbox").first()).toHaveValue("");
	});
});
