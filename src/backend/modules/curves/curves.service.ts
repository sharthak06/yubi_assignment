import type { ZeroCurve } from "../../engine/types.ts";
import type { CurveRepository, CurveService } from "./curves.interface.ts";

export class DefaultCurveService implements CurveService {
  private readonly curves: CurveRepository;

  constructor(curves: CurveRepository) {
    this.curves = curves;
  }

  listCurves(): readonly ZeroCurve[] {
    return this.curves.listCurves();
  }
}
