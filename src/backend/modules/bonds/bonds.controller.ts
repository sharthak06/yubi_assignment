import type { FastifyInstance } from "fastify";
import type { Controller } from "../../container.ts";
import type { PricingService } from "../pricing/pricing.interface.ts";
import type { BondService } from "./bonds.interface.ts";

type ById = { Params: { id: string } };

export class BondsController implements Controller {
  private readonly bonds: BondService;
  private readonly pricing: PricingService;

  constructor(bonds: BondService, pricing: PricingService) {
    this.bonds = bonds;
    this.pricing = pricing;
  }

  register(app: FastifyInstance): void {
    app.get("/v1/bonds", async () => ({ bonds: this.bonds.listBonds() }));
    app.get<ById>("/v1/bonds/:id", async (req) => this.bonds.getBond(req.params.id));
    app.get<ById>("/v1/bonds/:id/analytics", async (req) => this.pricing.analyticsForBond(req.params.id));
  }
}
