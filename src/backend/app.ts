import { existsSync } from "node:fs";
import { resolve } from "node:path";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance } from "fastify";
import type { Container } from "./container.ts";
import { handleError, handleNotFound } from "./shared/error-handler.ts";

export const BODY_LIMIT = 10 * 1024 * 1024;

/** Where `npm run build:web` writes the UI, relative to the repo root like DEFAULT_DATA. */
export const DEFAULT_WEB_ROOT = "dist/frontend";

/** Builds the HTTP app without listening, so tests drive it with `inject`. */
export function buildApp(container: Pick<Container, "controllers">, options: { logger?: boolean; webRoot?: string } = {}): FastifyInstance {
  const app = Fastify({ bodyLimit: BODY_LIMIT, logger: options.logger ?? false });
  app.setErrorHandler(handleError);
  app.setNotFoundHandler(handleNotFound);
  app.get("/health", async () => ({ status: "ok" }));
  for (const controller of container.controllers) controller.register(app);
  // The UI is optional: before `npm run build:web` the API still serves. Specific routes beat the static wildcard.
  const webRoot = resolve(options.webRoot ?? DEFAULT_WEB_ROOT);
  if (existsSync(webRoot)) app.register(fastifyStatic, { root: webRoot });
  return app;
}
