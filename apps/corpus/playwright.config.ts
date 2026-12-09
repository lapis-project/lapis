import { existsSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";

import { defineConfig, devices } from "@playwright/test";
import { config as loadEnv } from "dotenv";

for (const fileName of [".env.dev.local", ".env.test.local", ".env.local", ".env.test", ".env"]) {
	const filePath = join(import.meta.dirname, fileName);
	if (existsSync(filePath)) {
		loadEnv({ path: filePath, quiet: true });
	}
}

const isCI = Boolean(process.env.CI);
const isMac = os.platform() === "darwin";

const frontendPort = Number(process.env.FRONTEND_PORT ?? 3000);
const backendPort = Number(process.env.BACKEND_PORT ?? (isMac ? 5001 : 5000));

const frontendBaseUrl =
	process.env.NUXT_PUBLIC_APP_BASE_URL ?? `http://localhost:${String(frontendPort)}`;
const backendBaseUrl =
	process.env.NUXT_PUBLIC_API_BASE_URL ?? `http://localhost:${String(backendPort)}`;
const usePreviewServer = isCI || process.env.PLAYWRIGHT_USE_PREVIEW === "true";

export default defineConfig({
	testDir: "./e2e",
	snapshotDir: "./e2e/snapshots",
	timeout: 60_000,
	expect: {
		timeout: 15_000,
	},
	fullyParallel: false,
	forbidOnly: isCI,
	retries: isCI ? 2 : 0,
	maxFailures: 10,
	// Use a single worker against `nuxt dev` to avoid concurrent Vite optimizeDeps invalidations.
	workers: usePreviewServer && !isCI ? 2 : 1,
	reporter: isCI
		? [["github"], ["html", { outputFolder: "playwright-report" }]]
		: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
	use: {
		baseURL: frontendBaseUrl,
		trace: "on-first-retry",
	},
	projects: [
		{
			name: "setup",
			testMatch: "global.setup.ts",
		},
		{
			name: "chromium",
			use: { ...devices["Desktop Chrome"] },
			dependencies: ["setup"],
		},
	],
	webServer: [
		{
			name: "Hono",
			command: isCI ? "pnpm -w dev-test:backend" : "pnpm -w dev:backend",
			url: backendBaseUrl,
			env: { BACKEND_PORT: String(backendPort) },
			reuseExistingServer: !isCI,
			timeout: 60_000,
		},
		{
			name: "Corpus",
			command: isCI ? "pnpm start-test" : usePreviewServer ? "pnpm start" : "pnpm dev",
			url: `${frontendBaseUrl}/de`,
			reuseExistingServer: !isCI,
			timeout: 120_000,
		},
	],
});
