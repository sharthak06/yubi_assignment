import { readFileSync } from "node:fs";
import { ValidationError } from "../engine/errors.ts";

/**
 * Read a JSON file and validate it with `parse` (a schema parser from a *.schema.ts file).
 * Every failure names the file, and nothing partial is returned.
 */
export function readJsonFile<T>(path: string, parse: (raw: unknown) => T): T {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (e) {
    const reason = (e as NodeJS.ErrnoException).code === "ENOENT" ? "file not found" : (e as Error).message;
    throw new Error(`Cannot read ${path}: ${reason}`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new Error(`Invalid JSON in ${path}: ${(e as Error).message}`);
  }
  try {
    return parse(raw);
  } catch (e) {
    if (e instanceof ValidationError) throw new ValidationError(e.details, `Invalid data in ${path}`);
    throw e;
  }
}
