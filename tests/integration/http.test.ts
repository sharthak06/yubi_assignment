import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/backend/app.ts";
import { createContainer } from "../../src/backend/container.ts";
import { term } from "../helpers.ts";

let app: FastifyInstance;
beforeAll(() => {
  app = buildApp(createContainer());
});
afterAll(() => app.close());

const price = (body: unknown) => app.inject({ method: "POST", url: "/v1/price", payload: body as object });
const quote = (q: object) => ({ termSheet: term(), quote: { settlementDate: "2024-07-01", ...q } });

describe("GET /health", () => {
  it("is ok", async () => {
    const res = await app.inject("/health");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: "ok" });
  });
});

describe("POST /v1/price", () => {
  it("prices from yield", async () => {
    const res = await price(quote({ yield: 0.07 }));
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.perHundred.clean).toBe("100.0000000000");
    expect(body).toHaveProperty("risk.modifiedDuration");
    expect(body.cashFlows.length).toBeGreaterThan(0);
  });

  it("solves yield from price", async () => {
    const res = await price({ ...quote({ cleanPrice: 100 }), engine: "fast" });
    expect(res.statusCode).toBe(200);
    expect(res.json().yield).toBeCloseTo(0.07, 10);
  });

  it("returns Z-spread and curve DV01 for price + curve", async () => {
    const res = await price({ termSheet: term({ currency: "USD" }), quote: { settlementDate: "2025-06-16", cleanPrice: 98.75, curveId: "USD-UST" } });
    expect(res.statusCode).toBe(200);
    expect(res.json().curve).toMatchObject({ curveId: "USD-UST", spread: expect.any(String), curveDv01: expect.any(String) });
  });

  it("prices on a curve with a spread", async () => {
    const res = await price(quote({ curveId: "INR-GSEC", spreadBps: 125 }));
    expect(res.statusCode).toBe(200);
    expect(res.json().curve.spread).toBe("0.0125000000");
  });

  it("returns one price impact per shift, in order", async () => {
    const res = await price({ ...quote({ yield: 0.07 }), shiftsBps: [-100, 50] });
    const impacts = res.json().priceImpacts;
    expect(impacts.map((p: { shiftBps: number }) => p.shiftBps)).toEqual([-100, 50]);
    expect(impacts[0]).toHaveProperty("estimated");
    expect(impacts[0]).toHaveProperty("exact");
  });

  it("reports the settlement date derived from a trade date", async () => {
    // Fri 2024-06-28 + T+1 skips the weekend
    const res = await price({ termSheet: term(), quote: { tradeDate: "2024-06-28", yield: 0.07 } });
    expect(res.json().settlementDate).toBe("2024-07-01");
  });

  it("400s with a field path for invalid input", async () => {
    const res = await price({ termSheet: term({ faceValue: -100 }), quote: { settlementDate: "2024-07-01", yield: 0.07 } });
    expect(res.statusCode).toBe(400);
    const { error } = res.json();
    expect(error.code).toBe("VALIDATION_ERROR");
    expect(error.details.map((d: { path: string }) => d.path)).toContain("termSheet.faceValue");
  });

  it("400s on malformed JSON, without a stack", async () => {
    const res = await app.inject({ method: "POST", url: "/v1/price", headers: { "content-type": "application/json" }, payload: "{ nope" });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("VALIDATION_ERROR");
    expect(res.body).not.toMatch(/at .*\.(ts|js)/);
  });

  it("422s when no yield fits the price", async () => {
    const res = await price(quote({ cleanPrice: 1e-9 }));
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe("NO_SOLUTION");
  });

  it("413s a 20 MB body and stays available", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/v1/price",
      headers: { "content-type": "application/json" },
      payload: `"${"x".repeat(20 * 1024 * 1024)}"`,
    });
    expect(res.statusCode).toBe(413);
    expect(res.json().error.code).toBe("PAYLOAD_TOO_LARGE");
    expect((await app.inject("/health")).statusCode).toBe(200);
  });
});

describe("POST /v1/price/batch", () => {
  it("isolates a bad item in its slot", async () => {
    const good = quote({ yield: 0.07 });
    const bad = { termSheet: term({ dayCount: "ACT/999" as never }), quote: good.quote };
    const res = await app.inject({ method: "POST", url: "/v1/price/batch", payload: { items: [good, bad, good] } });
    expect(res.statusCode).toBe(200);
    const items = res.json().items;
    expect(items.map((i: { ok: boolean }) => i.ok)).toEqual([true, false, true]);
    expect(items[1].error.details[0].path).toBe("termSheet.dayCount");
  });

  it("400s past the batch limit", async () => {
    const res = await app.inject({ method: "POST", url: "/v1/price/batch", payload: { items: Array(10_001).fill({}) } });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.details[0]).toEqual({ path: "items", message: "a batch holds at most 10000 items" });
  });
});

describe("stored bonds and curves", () => {
  it("lists bond ids", async () => {
    expect((await app.inject("/v1/bonds")).json().bonds).toContain("GSEC-2034");
  });

  it("returns a bond's term sheet and stored quote", async () => {
    const res = await app.inject("/v1/bonds/GSEC-2034");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ termSheet: { id: "GSEC-2034" }, quote: { bondId: "GSEC-2034", yield: 0.0695 } });
  });

  it("prices a stored bond with its stored quote", async () => {
    const res = await app.inject("/v1/bonds/GSEC-2034/analytics");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ bondId: "GSEC-2034", settlementDate: "2025-01-28", yield: "0.0695000000" });
  });

  it("404s an unknown bond with BOND_NOT_FOUND", async () => {
    for (const url of ["/v1/bonds/NOPE", "/v1/bonds/NOPE/analytics"]) {
      const res = await app.inject(url);
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("BOND_NOT_FOUND");
    }
  });

  it("lists curves with their pillars", async () => {
    const curves = (await app.inject("/v1/curves")).json().curves;
    expect(curves.map((c: { id: string }) => c.id)).toEqual(["INR-GSEC", "USD-UST"]);
    expect(curves[0]).toHaveProperty("currency");
    expect(curves[0].pillars.length).toBeGreaterThan(0);
  });

  it("answers an unknown route in the error contract", async () => {
    const res = await app.inject("/v1/nope");
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("NOT_FOUND");
  });
});

describe("unexpected failures", () => {
  it("500s with a generic message and no internals", async () => {
    const broken = buildApp({
      controllers: [{ register: (a) => a.get("/boom", async () => { throw new Error("secret at /srv/app/x.ts:1"); }) }],
    });
    const res = await broken.inject("/boom");
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred", details: [] } });
    await broken.close();
  });
});
