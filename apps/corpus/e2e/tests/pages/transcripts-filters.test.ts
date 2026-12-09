import { expect, test } from "@playwright/test";

import {
	fetchBackendJson,
	type FiltersPayload,
	type PlaceItem,
	type SearchPayload,
	waitForBackendGet,
} from "../../lib/api";
import { gotoPage } from "../../lib/navigation";

test.describe("Transcripts overview filters and backend search", () => {
	test("populates project, setting, location, and state dropdowns from backend endpoints", async ({
		page,
		request,
	}) => {
		const [filters, places] = await Promise.all([
			fetchBackendJson<FiltersPayload>(request, "/corpus/filters"),
			fetchBackendJson<Array<PlaceItem>>(request, "/corpus/place/2"),
		]);

		expect(filters.projects.length).toBeGreaterThan(0);
		expect(filters.settings.length).toBeGreaterThan(0);
		expect(filters.states).toHaveLength(9);
		expect(places.length).toBeGreaterThan(0);

		await gotoPage(page, "/de/transcripts");

		const sortedProjects = filters.projects
			.filter((item) => item.name != null)
			.toSorted((a, b) => a.name!.localeCompare(b.name!, "de"));
		const project = sortedProjects[0]!;
		await page.locator("#context").click();
		const projectSearch = waitForBackendGet(
			page,
			"/corpus/search/2",
			(url) => url.searchParams.get("projects") === String(project.id),
		);
		await page.getByRole("option", { name: project.name!, exact: true }).click();
		expect((await projectSearch).ok()).toBe(true);
		await expect(page).toHaveURL((url) => url.searchParams.get("projects") === String(project.id));
		await page.getByRole("button", { name: "Filter Projekt entfernen" }).click();
		await expect(page).toHaveURL((url) => !url.searchParams.has("projects"));

		const sortedSettings = filters.settings
			.filter((item) => item.name != null)
			.toSorted((a, b) => a.name!.localeCompare(b.name!, "de"));
		await page.locator("#setting").click();
		await expect(
			page.getByRole("option", { name: sortedSettings[0]!.name!, exact: true }),
		).toBeVisible();
		await page.keyboard.press("Escape");

		const sortedPlaces = places
			.filter((item) => item.place_name != null)
			.toSorted((a, b) => a.place_name!.localeCompare(b.place_name!, "de"));
		await page.locator("#location").click();
		await expect(
			page.getByRole("option", { name: sortedPlaces[0]!.place_name!, exact: true }),
		).toBeVisible();
		await page.keyboard.press("Escape");

		await page.locator("#state").click();
		for (const state of filters.states) {
			await expect(page.getByRole("option", { name: state.name, exact: true })).toBeVisible();
		}
		await page.keyboard.press("Escape");
	});

	test("filters transcripts by transcript_name and instance_id against /corpus/search/2", async ({
		page,
		request,
	}) => {
		const baseline = await fetchBackendJson<SearchPayload>(
			request,
			"/corpus/search/2?has_bkms=false",
		);
		const target = baseline.transcripts.find(
			(item) => item.transcript_name != null && item.transcript_name.length > 0,
		)!;
		expect(target).toBeDefined();

		await gotoPage(page, "/de/transcripts");

		const byNameResponsePromise = waitForBackendGet(
			page,
			"/corpus/search/2",
			(url) => url.searchParams.get("transcript_name") === target.transcript_name,
		);
		await page.locator("#name-input").fill(target.transcript_name!);
		const byNameResponse = await byNameResponsePromise;
		expect(byNameResponse.status()).toBe(200);
		const byNamePayload = (await byNameResponse.json()) as SearchPayload;

		await expect(page).toHaveURL(
			(url) => url.searchParams.get("transcript_name") === target.transcript_name,
		);
		await expect(page.locator("main")).toContainText(
			`${String(byNamePayload.transcripts.length)} Transkripte gefunden`,
		);
		await expect(
			page.locator(`a[href*="/de/transcripts/${String(target.instance_id)}"]`),
		).toContainText(target.transcript_name!);

		// Clear transcript_name (restores cached baseline state) before filtering by exact instance_id
		await page.locator("#name-input").fill("");
		await expect(page).toHaveURL((url) => !url.searchParams.has("transcript_name"));
		await expect(page.locator("main")).toContainText(
			`${String(baseline.transcripts.length)} Transkripte gefunden`,
		);

		const byIdResponsePromise = waitForBackendGet(
			page,
			"/corpus/search/2",
			(url) => url.searchParams.get("instance_id") === String(target.instance_id),
		);
		await page.locator("#id-input").fill(String(target.instance_id));
		const byIdResponse = await byIdResponsePromise;
		expect(byIdResponse.status()).toBe(200);
		const byIdPayload = (await byIdResponse.json()) as SearchPayload;

		expect(byIdPayload.transcripts.map((item) => item.instance_id)).toEqual([target.instance_id]);
		await expect(page.locator("main")).toContainText("1 Transkripte gefunden");
	});

	test("shows an empty result for an unknown transcript ID and recovers when cleared", async ({
		page,
		request,
	}) => {
		const baseline = await fetchBackendJson<SearchPayload>(
			request,
			"/corpus/search/2?has_bkms=false",
		);
		expect(baseline.transcripts.length).toBeGreaterThan(0);
		const unknownId = String(Math.max(...baseline.transcripts.map((item) => item.instance_id)) + 1);
		await gotoPage(page, "/de/transcripts");

		const searchPromise = waitForBackendGet(
			page,
			"/corpus/search/2",
			(url) => url.searchParams.get("instance_id") === unknownId,
		);
		const idInput = page.getByRole("textbox", { name: "Transkript ID" });
		await idInput.fill(unknownId);
		const searchResponse = await searchPromise;
		expect(searchResponse.ok()).toBe(true);
		const payload = (await searchResponse.json()) as SearchPayload;
		expect(payload.transcripts).toEqual([]);

		const emptyState = page.getByText("Keine Ergebnisse vorhanden.", { exact: true });
		await expect(emptyState).toBeVisible();
		await expect(page.getByText("0 Transkripte gefunden", { exact: true })).toBeVisible();

		await page.getByRole("button", { name: "Filter Transkript ID entfernen" }).click();
		await expect(page).toHaveURL((url) => !url.searchParams.has("instance_id"));
		await expect(idInput).toHaveValue("");
		await expect(emptyState).toBeHidden();
		await expect(
			page.getByText(`${String(baseline.transcripts.length)} Transkripte gefunden`, {
				exact: true,
			}),
		).toBeVisible();
	});

	test("filters by place and shows only transcripts from the selected location", async ({
		page,
		request,
	}) => {
		const [baseline, places] = await Promise.all([
			fetchBackendJson<SearchPayload>(request, "/corpus/search/2?has_bkms=false"),
			fetchBackendJson<Array<PlaceItem>>(request, "/corpus/place/2"),
		]);
		const place = places.find(
			(item) =>
				item.place_name &&
				places.filter((other) => other.place_name === item.place_name).length === 1 &&
				baseline.transcripts.some((transcript) => transcript.place_id === item.id),
		);
		if (!place?.place_name) throw new Error("Expected a corpus location with transcripts");
		const placeId = String(place.id);

		await gotoPage(page, "/de/transcripts");
		await page.locator("#location").click();
		const searchPromise = waitForBackendGet(
			page,
			"/corpus/search/2",
			(url) => url.searchParams.get("locations") === placeId,
		);
		await page.getByRole("option", { name: place.place_name, exact: true }).click();
		const searchResponse = await searchPromise;
		expect(searchResponse.ok()).toBe(true);
		const { transcripts } = (await searchResponse.json()) as SearchPayload;
		expect(transcripts.length).toBeGreaterThan(0);
		for (const transcript of transcripts) {
			expect(transcript.place_id).toBe(place.id);
		}

		await expect(page).toHaveURL((url) => url.searchParams.get("locations") === placeId);
		await expect(page.getByRole("button", { name: "Filter Ort entfernen" })).toBeVisible();
		const resultLinks = page.getByRole("main").locator('a[href^="/de/transcripts/"]');
		await expect(resultLinks).toHaveCount(transcripts.length);
		await expect(resultLinks).toHaveText(
			transcripts.map((item) => item.transcript_name ?? `Transcript ${String(item.instance_id)}`),
		);
	});

	test("applies metadata, state, demographic, and repertoire filters and clears filter badges", async ({
		page,
		request,
	}) => {
		const filters = await fetchBackendJson<FiltersPayload>(request, "/corpus/filters");
		const interviewSetting =
			filters.settings.find((item) => item.name === "Interview") ??
			filters.settings.find((item) => item.name != null)!;

		await gotoPage(page, "/de/transcripts");

		// 1. Setting filter
		const settingResponsePromise = waitForBackendGet(
			page,
			"/corpus/search/2",
			(url) => url.searchParams.get("settings") === String(interviewSetting.id),
		);
		await page.locator("#setting").click();
		await page.getByRole("option", { name: interviewSetting.name!, exact: true }).click();
		const settingResponse = await settingResponsePromise;
		expect(settingResponse.status()).toBe(200);
		const settingPayload = (await settingResponse.json()) as SearchPayload;
		await expect(page.locator("main")).toContainText(
			`${String(settingPayload.transcripts.length)} Transkripte gefunden`,
		);

		// 2. Austrian state filter (Burgenland -> id 1)
		const stateResponsePromise = waitForBackendGet(
			page,
			"/corpus/search/2",
			(url) => url.searchParams.get("state") === "1",
		);
		await page.locator("#state").click();
		await page.getByRole("option", { name: "Burgenland", exact: true }).click();
		const stateResponse = await stateResponsePromise;
		expect(stateResponse.status()).toBe(200);
		const statePayload = (await stateResponse.json()) as SearchPayload;
		await expect(page.locator("main")).toContainText(
			`${String(statePayload.transcripts.length)} Transkripte gefunden`,
		);

		// 3. Age group filter (18-35 -> age_lower=18&age_upper=35)
		const ageResponsePromise = waitForBackendGet(
			page,
			"/corpus/search/2",
			(url) =>
				url.searchParams.get("age_lower") === "18" && url.searchParams.get("age_upper") === "35",
		);
		await page.locator("#age").click();
		await page.getByRole("option", { name: "18-35", exact: true }).click();
		const ageResponse = await ageResponsePromise;
		expect(ageResponse.status()).toBe(200);

		// 4. Gender filter
		const genderResponsePromise = waitForBackendGet(
			page,
			"/corpus/search/2",
			(url) => url.searchParams.get("gender") === "männlich",
		);
		await page.locator("#gender").click();
		await page.getByRole("option", { name: "Männlich", exact: true }).click();
		const genderResponse = await genderResponsePromise;
		expect(genderResponse.status()).toBe(200);

		// 5. Repertoire checkboxes (standard_competence & has_bkms)
		const competenceResponsePromise = waitForBackendGet(
			page,
			"/corpus/search/2",
			(url) => url.searchParams.get("standard_competence") === "1",
		);
		await page.locator("#competence-enabled").click();
		const competenceResponse = await competenceResponsePromise;
		expect(competenceResponse.status()).toBe(200);
		const slider = page.getByRole("slider");
		await expect(slider).toHaveAttribute("aria-valuenow", "1");
		const sliderResponsePromise = waitForBackendGet(
			page,
			"/corpus/search/2",
			(url) => url.searchParams.get("standard_competence") === "2",
		);
		await slider.press("ArrowRight");
		expect((await sliderResponsePromise).ok()).toBe(true);
		await expect(slider).toHaveAttribute("aria-valuenow", "2");

		const bkmsResponsePromise = waitForBackendGet(
			page,
			"/corpus/search/2",
			(url) => url.searchParams.get("has_bkms") === "true",
		);
		await page.locator("#bkms-enabled").click();
		const bkmsResponse = await bkmsResponsePromise;
		expect(bkmsResponse.status()).toBe(200);

		// Verify active filter badges and individual removal
		const removeBkmsButton = page.getByRole("button", { name: "Filter BKMS entfernen" });
		await expect(removeBkmsButton).toBeVisible();
		await removeBkmsButton.click();
		await expect(removeBkmsButton).toBeHidden();
		await expect(page).toHaveURL((url) => !url.searchParams.has("has_bkms"));

		const removeAgeButton = page.getByRole("button", { name: "Filter Altersgruppe entfernen" });
		await removeAgeButton.click();
		await expect(page).toHaveURL(
			(url) =>
				!url.searchParams.has("age_lower") &&
				!url.searchParams.has("age_upper") &&
				url.searchParams.get("state") === "1",
		);
		await expect(page.locator("#age")).toHaveText("Altersgruppe wählen...");

		// Clear all active filters
		await page.getByRole("button", { name: "Alle löschen" }).click();
		await expect(page).toHaveURL((url) => url.search === "");
	});

	test("adds and removes a transcript bookmark and persists both changes across reload", async ({
		page,
		request,
	}) => {
		const baseline = await fetchBackendJson<SearchPayload>(
			request,
			"/corpus/search/2?has_bkms=false",
		);
		const target = baseline.transcripts[0]!;

		await gotoPage(page, `/de/transcripts?instance_id=${String(target.instance_id)}`);
		const cardLink = page.locator(`a[href*="/de/transcripts/${String(target.instance_id)}"]`);
		await expect(cardLink).toBeVisible();

		const cardHeader = cardLink.locator("..");
		const bookmarkButton = cardHeader.locator("button").last();
		await expect(bookmarkButton.locator("svg")).toHaveAttribute("fill", "none");

		await bookmarkButton.click();
		await expect(bookmarkButton.locator("svg")).toHaveAttribute("fill", "black");

		const stored = await page.evaluate(() => localStorage.getItem("transcript-bookmarks"));
		expect(JSON.parse(stored ?? "[]")).toContain(String(target.instance_id));

		const url = `/de/transcripts?instance_id=${String(target.instance_id)}`;
		await gotoPage(page, url);
		await expect(bookmarkButton.locator("svg")).toHaveAttribute("fill", "black");

		await bookmarkButton.click();
		await expect(bookmarkButton.locator("svg")).toHaveAttribute("fill", "none");
		await gotoPage(page, url);
		await expect(bookmarkButton.locator("svg")).toHaveAttribute("fill", "none");
		const afterRemoval = await page.evaluate(() => localStorage.getItem("transcript-bookmarks"));
		expect(JSON.parse(afterRemoval ?? "[]")).toEqual([]);
	});
});
