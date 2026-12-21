import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { prettyJSON } from "hono/pretty-json";

import {
	deleteSessionTokenCookie,
	setSessionTokenCookie,
	validateSession,
	verifyRequestOrigin,
} from "@/auth/auth.ts";
import { getUserById } from "@/db/authRepository.ts";
import articles from "@/handler/articleHandler.ts";
import audio from "@/handler/audioHandler.ts";
import auth from "@/handler/authHandler.ts";
import bibliography from "@/handler/bibHandler.ts";
import cms from "@/handler/cmsHandler.ts";
import corpus from "@/handler/corpusHandler.ts";
import media from "@/handler/mediaHandler.ts";
import questions from "@/handler/questionHandler.ts";
import statistics from "@/handler/statHandler.ts";
import user from "@/handler/userHandler.ts";
import type { AppContext, AppEnv } from "@/lib/context.ts";
import { isServerReady } from "@/lib/readiness.ts";

const app = new Hono<AppEnv>()

	.use(logger())
	.use(prettyJSON())

	// CORS Setup for the backend
	.use(
		"*",
		cors({
			origin: process.env.ALLOWED_ORIGINS
				? process.env.ALLOWED_ORIGINS.trim()
						.split(",")
						.map((el) => el.trim())
				: "",
			allowMethods: ["GET", "HEAD", "POST", "PUT", "DELETE"],
			allowHeaders: [
				"Content-Type",
				"Authorization",
				"If-Modified-Since",
				"If-None-Match",
				"Range",
				"X-Custom-Header",
				"Upgrade-Insecure-Requests",
			],
			exposeHeaders: ["Accept-Ranges", "Content-Range", "Content-Length", "ETag", "Last-Modified"],
			maxAge: 600,
			credentials: true,
		}),
	)
	.use("*", async (c: AppContext, next) => {
		if (c.req.method === "GET" || c.req.method === "HEAD") {
			return next();
		}
		const originHeader = c.req.header("Origin") ?? null;
		const hostHeader = c.req.header("Host") ?? null;

		if (
			!originHeader ||
			!hostHeader ||
			!verifyRequestOrigin(
				originHeader,
				process.env.ALLOWED_ORIGINS
					? process.env.ALLOWED_ORIGINS.trim()
							.split(",")
							.map((el) => el.trim())
					: [],
			)
		) {
			return c.body(null, 403);
		}
		return next();
	})
	.use("*", async (c: AppContext, next) => {
		const sessionId = getCookie(c, "auth_session");

		if (!sessionId) {
			c.set("user", null);
			c.set("session", null);
			return next();
		}

		const { session, user } = await validateSession(sessionId);

		if (session?.fresh) {
			setSessionTokenCookie(c, session.id, session.expiresAt);
		}

		if (!session) {
			deleteSessionTokenCookie(c);
			c.set("user", null);
			c.set("session", null);
			return next();
		}

		if (user) {
			const userObject = await getUserById(user.id satisfies number);
			c.set("role", userObject.role_name ?? "editor");
		}

		c.set("session", session);
		c.set("user", user);
		return next();
	})
	.get("/", (c: AppContext) => {
		return c.json("OK", 201);
	})
	.get("/livez", (c: AppContext) => {
		c.header("Cache-Control", "no-store");
		return c.json({ status: "ok" }, 200);
	})
	.get("/readyz", (c: AppContext) => {
		c.header("Cache-Control", "no-store");
		if (!isServerReady()) {
			return c.json({ status: "starting" }, 503);
		}
		return c.json({ status: "ready" }, 200);
	})
	.notFound((c: AppContext) => c.json({ message: "Not Found", ok: false }, 404))
	.route("/articles", articles)
	.route("/questions", questions)
	.route("/cms", cms)
	.route("/auth", auth)
	.route("/user", user)
	.route("/media", media)
	.route("/stat", statistics)
	.route("/audio", audio)
	.route("/corpus", corpus)
	.route("/bib", bibliography);

export { app };

export type AppType = typeof app;
