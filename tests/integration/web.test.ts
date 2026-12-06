import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/backend/app.ts";
import { createContainer } from "../../src/backend/container.ts";

// A stand-in build, so this test does not depend on `npm run build:web` having run.
const webRoot = mkdtempSync(join(tmpdir(), "bond-web-"));
mkdirSync(join(webRoot, "assets"));
writeFileSync(join(webRoot, "index.html"), "<!doctype html><title>Bond pricing</title>");
writeFileSync(join(webRoot, "assets", "app.js"), "export {};");

let app: FastifyInstance;
beforeAll(() => {
  app = buildApp(createContainer(), { webRoot });
});
afterAll(async () => {
  await app.close();
  rmSync(webRoot, { recursive: true, force: true });
});

describe("web UI", () => {
  it("GET / serves the page as HTML", async () => {
    const res = await app.inject("/");
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toMatch(/^text\/html/);
    expect(res.body).toContain("Bond pricing");
  });

  it("serves the built assets", async () => {
    const res = await app.inject("/assets/app.js");
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toMatch(/javascript/);
  });

  it("API routes still win over the static files", async () => {
    expect((await app.inject("/health")).json()).toEqual({ status: "ok" });
    const bonds = await app.inject("/v1/bonds");
    expect(bonds.statusCode).toBe(200);
    expect(bonds.json().bonds.length).toBeGreaterThan(0);
  });

  it("an unknown path keeps the JSON error contract", async () => {
    const res = await app.inject("/v1/nope");
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
  });

  it("without a build, the API serves alone and / is a JSON 404", async () => {
    const apiOnly = buildApp(createContainer(), { webRoot: join(webRoot, "missing") });
    const res = await apiOnly.inject("/");
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
    expect((await apiOnly.inject("/health")).statusCode).toBe(200);
    await apiOnly.close();
  });
});
