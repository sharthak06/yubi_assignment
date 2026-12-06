import type { FastifyInstance } from "fastify";
import type { Controller } from "../../container.ts";
import type { PricingService } from "./pricing.interface.ts";
import { parseBatchRequest, parsePriceRequest } from "./pricing.schema.ts";

export class PricingController implements Controller {
  private readonly pricing: PricingService;

  constructor(pricing: PricingService) {
    this.pricing = pricing;
  }

  register(app: FastifyInstance): void {
    app.post("/v1/price", async (req) => this.pricing.priceOne(parsePriceRequest(req.body)));
    // Always 200: item failures live in their slots, only a bad envelope fails the request.
    app.post("/v1/price/batch", async (req) => ({ items: this.pricing.priceBatch(parseBatchRequest(req.body)) }));
  }
}
