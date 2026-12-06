import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiFetch, CONNECTION_MESSAGE, errorFrom, toFieldErrors } from "../../../src/frontend/shared/api-client.ts";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

afterEach(() => vi.unstubAllGlobals());

describe("error mapping", () => {
  it("turns the API's details into one message per field, the first one winning", () => {
    expect(
      toFieldErrors([
        { path: "termSheet.faceValue", message: "must be positive" },
        { path: "termSheet.faceValue", message: "second" },
        { path: "quote.yield", message: "required" },
      ]),
    ).toEqual({ "termSheet.faceValue": "must be positive", "quote.yield": "required" });
  });

  it("reads the {error:{code,message,details}} contract", () => {
    const e = errorFrom(400, { error: { code: "VALIDATION_ERROR", message: "Input validation failed", details: [{ path: "quote.yield", message: "bad" }] } });
    expect(e).toMatchObject({ code: "VALIDATION_ERROR", status: 400, message: "Input validation failed", fieldErrors: { "quote.yield": "bad" } });
  });

  it("falls back to the status when the body is not the contract", () => {
    expect(errorFrom(502, null)).toMatchObject({ code: "HTTP_502", status: 502, fieldErrors: {} });
    expect(errorFrom(500, { error: "oops" })).toMatchObject({ code: "HTTP_500" });
  });
});

describe("apiFetch", () => {
  it("GETs without a body and POSTs JSON", async () => {
    const fetch = vi.fn(async () => json(200, { ok: 1 }));
    vi.stubGlobal("fetch", fetch);
    await apiFetch("/v1/bonds");
    await apiFetch("/v1/price", { body: { a: 1 } });
    expect(fetch.mock.calls[0]).toMatchObject(["/v1/bonds", { method: "GET", body: undefined }]);
    expect(fetch.mock.calls[1]).toMatchObject(["/v1/price", { method: "POST", body: '{"a":1}', headers: { "content-type": "application/json" } }]);
  });

  it("throws the mapped error for 422 NO_SOLUTION", async () => {
    vi.stubGlobal("fetch", async () => json(422, { error: { code: "NO_SOLUTION", message: "No yield", details: [] } }));
    await expect(apiFetch("/v1/price", { body: {} })).rejects.toMatchObject({ code: "NO_SOLUTION", status: 422 });
  });

  it("reports an unreachable server as a connection error", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    const error = await apiFetch("/v1/bonds").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: "CONNECTION", status: 0, message: CONNECTION_MESSAGE });
  });

  it("lets an abort through untouched", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new DOMException("aborted", "AbortError");
    });
    await expect(apiFetch("/v1/bonds")).rejects.toMatchObject({ name: "AbortError" });
  });

  it("rejects a 200 whose body is not JSON", async () => {
    vi.stubGlobal("fetch", async () => new Response("<html>", { status: 200 }));
    await expect(apiFetch("/v1/bonds")).rejects.toMatchObject({ code: "BAD_RESPONSE" });
  });
});
