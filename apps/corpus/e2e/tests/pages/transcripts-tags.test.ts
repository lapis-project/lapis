import { expect, test } from "@playwright/test";

import { gotoPage } from "../../lib/navigation";

test("moves an available tag into and out of the annotation builder", async ({ page }) => {
	await gotoPage(page, "/de/transcripts");
	await page.getByRole("tab", { name: "Tags", exact: true }).click();
	const builder = page.getByRole("tabpanel", { name: "Tags", exact: true });
	await expect(builder.getByText("Keine Tags verfügbar.")).toBeVisible();

	await builder.getByRole("combobox").click();
	await page.getByRole("option", { name: "ADJST", exact: true }).click();

	const availableTag = builder.locator("#tags").getByText("ADJK", { exact: true });
	const emptyAnnotation = builder.getByText("Tag hinzufügen...", { exact: true });
	const annotation = emptyAnnotation.locator("..");
	await availableTag.dragTo(annotation);
	await expect(availableTag).toHaveCount(0);
	await expect(emptyAnnotation).toHaveCount(0);

	const selectedTag = builder.getByText("ADJK", { exact: true });
	await expect(selectedTag).toBeVisible();
	await selectedTag.locator("..").getByRole("button").click();
	await expect(emptyAnnotation).toBeVisible();
	await expect(availableTag).toBeVisible();
});
