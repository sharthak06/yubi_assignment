import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { DEFAULT_DATA, createContainer } from "./container.ts";
import { ValidationError } from "./engine/errors.ts";

const USAGE = "usage: npm run batch -- [--terms FILE] [--quotes FILE] [--calendars FILE] [--curves FILE] [--out FILE]";

let flags;
try {
  flags = parseArgs({
    options: {
      terms: { type: "string", default: DEFAULT_DATA.termSheets },
      quotes: { type: "string", default: DEFAULT_DATA.quotes },
      calendars: { type: "string", default: DEFAULT_DATA.calendars },
      curves: { type: "string", default: DEFAULT_DATA.curves },
      out: { type: "string", default: "out/results.json" },
    },
    strict: true,
  }).values;
} catch (error) {
  console.error(`${(error as Error).message}\n${USAGE}`);
  process.exit(2);
}

const started = performance.now();
let container;
try {
  container = createContainer({ termSheets: flags.terms, quotes: flags.quotes, calendars: flags.calendars, curves: flags.curves });
} catch (error) {
  // Load failures (missing file, bad JSON, invalid content) name the file; nothing is written.
  console.error((error as Error).message);
  if (error instanceof ValidationError) for (const i of error.details) console.error(`  ${i.path}: ${i.message}`);
  process.exit(1);
}

const results = container.pricing.priceStoredQuotes();
const failed = results.filter((r) => !r.ok).length;

// Deterministic file: no timestamps or timings, input order kept, fixed key order from the service.
mkdirSync(dirname(flags.out), { recursive: true });
writeFileSync(flags.out, `${JSON.stringify({ results }, null, 2)}\n`);

const ms = performance.now() - started;
console.log(`priced ${results.length - failed}, failed ${failed}, total ${results.length} in ${ms.toFixed(0)} ms -> ${flags.out}`);
