import type { FastifyInstance } from "fastify";
import type { Controller } from "../../container.ts";
import type { CurveService } from "./curves.interface.ts";

export class CurvesController implements Controller {
  private readonly curves: CurveService;

  constructor(curves: CurveService) {
    this.curves = curves;
  }

  register(app: FastifyInstance): void {
    app.get("/v1/curves", async () => ({ curves: this.curves.listCurves() }));
  }
}
