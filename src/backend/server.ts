import { buildApp } from "./app.ts";
import { createContainer } from "./container.ts";

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 0 || port > 65_535) {
  console.error(`PORT must be an integer from 0 to 65535, got ${process.env.PORT}`);
  process.exit(1);
}

let app;
try {
  app = buildApp(createContainer(), { logger: true });
} catch (error) {
  console.error(`Cannot start: ${(error as Error).message}`);
  process.exit(1);
}

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  // Graceful: stop accepting connections, let in-flight requests finish, then exit.
  process.once(signal, () => {
    app.log.info({ signal }, "shutting down");
    app.close().then(
      () => process.exit(0),
      (error: unknown) => {
        app.log.error({ err: error }, "shutdown failed");
        process.exit(1);
      },
    );
  });
}

await app.listen({ port, host: "0.0.0.0" });
