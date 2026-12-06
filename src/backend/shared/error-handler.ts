import type { FastifyError, FastifyReply, FastifyRequest } from "fastify";
import { DomainError, type FieldIssue } from "../engine/errors.ts";

const DOMAIN_STATUS: Readonly<Record<string, number>> = { VALIDATION_ERROR: 400, BOND_NOT_FOUND: 404, NO_SOLUTION: 422 };

function send(reply: FastifyReply, status: number, code: string, message: string, details: FieldIssue[] = []): FastifyReply {
  return reply.status(status).send({ error: { code, message, details } });
}

/**
 * The one place errors become HTTP responses, always as {"error":{"code","message","details"}} (design D9).
 * Domain errors carry their own code; Fastify's own request errors keep their 4xx status; anything else
 * is a bug, logged with its stack and answered with a generic 500.
 */
export function handleError(error: FastifyError | Error, request: FastifyRequest, reply: FastifyReply): FastifyReply {
  if (error instanceof DomainError) return send(reply, DOMAIN_STATUS[error.code] ?? 500, error.code, error.message, error.details);

  const { code, statusCode } = error as FastifyError;
  if (code === "FST_ERR_CTP_BODY_TOO_LARGE") return send(reply, 413, "PAYLOAD_TOO_LARGE", "Request body exceeds the 10 MB limit");
  if (code === "FST_ERR_CTP_INVALID_JSON_BODY" || code === "FST_ERR_CTP_EMPTY_JSON_BODY") {
    return send(reply, 400, "VALIDATION_ERROR", "Request body is not valid JSON", [{ path: "(root)", message: "malformed JSON" }]);
  }
  if (code === "FST_ERR_CTP_INVALID_MEDIA_TYPE") return send(reply, 415, "UNSUPPORTED_MEDIA_TYPE", "Send the body as application/json");
  if (statusCode !== undefined && statusCode >= 400 && statusCode < 500) return send(reply, 400, "VALIDATION_ERROR", error.message);

  request.log.error({ err: error }, "unhandled error");
  return send(reply, 500, "INTERNAL_ERROR", "An unexpected error occurred");
}

export function handleNotFound(request: FastifyRequest, reply: FastifyReply): FastifyReply {
  return send(reply, 404, "NOT_FOUND", `No route for ${request.method} ${request.url.split("?")[0]}`);
}
