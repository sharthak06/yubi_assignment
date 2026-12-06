import type { ZeroCurve } from "../../engine/types.ts";

export interface CurveRepository {
  listCurves(): readonly ZeroCurve[];
  findCurve(id: string): ZeroCurve | undefined;
}

export interface CurveService {
  listCurves(): readonly ZeroCurve[];
}
