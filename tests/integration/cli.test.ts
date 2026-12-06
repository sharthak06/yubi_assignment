import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/backend/app.ts";
import { createContainer } from "../../src/backend/container.ts";

const dir = mkdtempSync(join(tmpdir(), "bond-cli-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const cli = (...args: string[]) => spawnSync(process.execPath, ["src/backend/cli.ts", ...args], { encoding: "utf8" });

describe("CLI batch run", () => {
  const out1 = join(dir, "a", "results.json");
  const run1 = cli("--out", out1);

  it("prices the sample data, writes results and prints a summary", () => {
    expect(run1.status).toBe(0);
    expect(run1.stdout).toMatch(/^priced 9, failed 1, total 10 in \d+ ms -> /);
    const { results } = JSON.parse(readFileSync(out1, "utf8"));
    expect(results).toHaveLength(10);
    expect(results.at(-1)).toMatchObject({ bondId: "USD-ZERO-2027", ok: false, error: { code: "VALIDATION_ERROR" } });
  });

  it("writes byte-identical output on a second run", () => {
    const out2 = join(dir, "b", "results.json");
    expect(cli("--out", out2).status).toBe(0);
    expect(readFileSync(out2)).toEqual(readFileSync(out1));
  });

  it("exits non-zero, names a missing file and writes nothing", () => {
    const out = join(dir, "missing", "results.json");
    const run = cli("--terms", join(dir, "nope.json"), "--out", out);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("nope.json: file not found");
    expect(existsSync(out)).toBe(false);
  });

  it("rejects an unknown flag with usage", () => {
    const run = cli("--bogus");
    expect(run.status).toBe(2);
    expect(run.stderr).toContain("usage:");
  });

  it("gives the same numbers as POST /v1/price for a sample bond", async () => {
    const container = createContainer();
    const app = buildApp(container);
    const { termSheet, quote } = container.bonds.getBond("GSEC-2034");
    const { bondId: _, ...q } = quote!;
    const res = await app.inject({ method: "POST", url: "/v1/price", payload: { termSheet, quote: q } });
    await app.close();
    const fromCli = JSON.parse(readFileSync(out1, "utf8")).results.find((r: { bondId: string }) => r.bondId === "GSEC-2034");
    expect(res.json()).toEqual(fromCli.result);
  });
});
