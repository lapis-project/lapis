import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db/connect.ts", () => ({ db: {}, pool: {} }));

const { app } = await import("@/app.ts");
const { setServerReady } = await import("@/lib/readiness.ts");

describe("Kubernetes health probes", () => {
	beforeEach(() => {
		setServerReady(false);
	});

	afterEach(() => {
		setServerReady(false);
	});

	it("returns 200 on /livez and 503 on /readyz while starting, then 200 on /readyz once ready", async () => {
		const liveRes = await app.request("/livez");
		expect(liveRes.status).toBe(200);
		expect(liveRes.headers.get("Cache-Control")).toBe("no-store");
		expect(await liveRes.json()).toEqual({ status: "ok" });

		const startingRes = await app.request("/readyz");
		expect(startingRes.status).toBe(503);
		expect(startingRes.headers.get("Cache-Control")).toBe("no-store");
		expect(await startingRes.json()).toEqual({ status: "starting" });

		setServerReady(true);

		const readyRes = await app.request("/readyz");
		expect(readyRes.status).toBe(200);
		expect(readyRes.headers.get("Cache-Control")).toBe("no-store");
		expect(await readyRes.json()).toEqual({ status: "ready" });
	});

	it("keeps GET / unchanged", async () => {
		const rootRes = await app.request("/");
		expect(rootRes.status).toBe(201);
		expect(await rootRes.json()).toBe("OK");
	});
});
