import type { FastifyInstance } from "fastify";
import { BondsController } from "./modules/bonds/bonds.controller.ts";
import type { BondService } from "./modules/bonds/bonds.interface.ts";
import { JsonBondRepository } from "./modules/bonds/bonds.repository.ts";
import { DefaultBondService } from "./modules/bonds/bonds.service.ts";
import { JsonCalendarRepository } from "./modules/calendars/calendars.repository.ts";
import { CurvesController } from "./modules/curves/curves.controller.ts";
import type { CurveService } from "./modules/curves/curves.interface.ts";
import { JsonCurveRepository } from "./modules/curves/curves.repository.ts";
import { DefaultCurveService } from "./modules/curves/curves.service.ts";
import { PricingController } from "./modules/pricing/pricing.controller.ts";
import type { PricingService } from "./modules/pricing/pricing.interface.ts";
import { DefaultPricingService } from "./modules/pricing/pricing.service.ts";

/** A controller adds its routes to the app; buildApp knows nothing else about it. */
export interface Controller {
  register(app: FastifyInstance): void;
}

export interface DataPaths {
  termSheets: string;
  quotes: string;
  calendars: string;
  curves: string;
}

/** Relative to the working directory: the npm scripts and the Docker image run from the repo root. */
export const DEFAULT_DATA: DataPaths = {
  termSheets: "data/term-sheets.json",
  quotes: "data/quotes.json",
  calendars: "data/calendars.json",
  curves: "data/curves.json",
};

export interface Container {
  bonds: BondService;
  curves: CurveService;
  pricing: PricingService;
  controllers: Controller[];
}

/** The only place repositories, services and controllers are created. Throws if a data file is missing or invalid. */
export function createContainer(paths: DataPaths = DEFAULT_DATA): Container {
  const bondRepository = new JsonBondRepository(paths.termSheets, paths.quotes);
  const curveRepository = new JsonCurveRepository(paths.curves);
  const calendarRepository = new JsonCalendarRepository(paths.calendars);

  const bonds = new DefaultBondService(bondRepository);
  const curves = new DefaultCurveService(curveRepository);
  const pricing = new DefaultPricingService(bonds, curveRepository, calendarRepository);

  return {
    bonds,
    curves,
    pricing,
    controllers: [new PricingController(pricing), new BondsController(bonds, pricing), new CurvesController(curves)],
  };
}
