import type { ZeroCurve } from "../../engine/types.ts";
import { parseWith } from "../../shared/common.schema.ts";
import { readJsonFile } from "../../shared/json-file.ts";
import type { CurveRepository } from "./curves.interface.ts";
import { curvesFileSchema } from "./curves.schema.ts";

export class JsonCurveRepository implements CurveRepository {
  private readonly curves: readonly ZeroCurve[];
  private readonly byId: ReadonlyMap<string, ZeroCurve>;

  constructor(path: string) {
    this.curves = readJsonFile(path, (raw) => parseWith(curvesFileSchema, raw));
    this.byId = new Map(this.curves.map((c) => [c.id, c]));
  }

  listCurves(): readonly ZeroCurve[] {
    return this.curves;
  }

  findCurve(id: string): ZeroCurve | undefined {
    return this.byId.get(id);
  }
}
