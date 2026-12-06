import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));

it("only container.ts creates repositories, services and controllers (ARCHITECTURE rule 5)", () => {
  const offenders = files("src/backend")
    .filter((f) => !f.endsWith("container.ts"))
    .filter((f) => /new \w+(Repository|Service|Controller)\(/.test(readFileSync(f, "utf8")));
  expect(offenders).toEqual([]);
});
