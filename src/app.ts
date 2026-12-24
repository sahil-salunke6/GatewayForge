import Fastify, { LogController, type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import { EMAIL_SEND_PATH } from "./email/email.constants.js";
import { registerEmailRoutes } from "./email/email.router.js";
import { emailPathItem } from "./email/email.schema.js";
import { ApiError, errorBody, isErrorCode, safeError } from "./errors.js";
import { validateCreateTaskBody } from "./task.js";
import { loadTaskStore } from "./task-store.js";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { METHODS } from "node:http";
import { resolve } from "node:path";

/**
 * Project folder, read once when this module loads, so that a later change of working directory does not
 * affect where the OpenAPI file is found (002 plan.md PQ-1).
 */
const PROJECT_ROOT = process.cwd();

/**
 * The path of a request URL. Drops the query string or fragment, which could contain personal data, and the
 * scheme and host, which are present when a client sends a full URL (002 SEC-004, SEC-007).
 */
function pathOf(url: unknown): string {
  if (typeof url !== "string") return "unknown";
  const path = url.replace(/[?#].*$/s, "").replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, "");
  return path.startsWith("/") ? path : "unknown";
}

/** What the logs keep of a request: a real HTTP method and the path, whatever object was supplied. */
function safeRequest(request: unknown): { method: string; url: string } {
  const { method, url } = (request ?? {}) as Record<string, unknown>;
  return { method: typeof method === "string" && METHODS.includes(method) ? method : "unknown", url: pathOf(url) };
}

/** What the logs keep of a response: a real HTTP status, whatever object was supplied. */
function safeResponse(response: unknown): { statusCode?: number } {
  const { statusCode } = (response ?? {}) as Record<string, unknown>;
  return typeof statusCode === "number" && statusCode >= 100 && statusCode <= 599 ? { statusCode } : {};
}

/** The message of every log line that contains an exception. */
const UNEXPECTED_ERROR = "unexpected error";

/**
 * The only fields that may stay beside an exception in a log line (002 SEC-007). The logger passes `req` and
 * `res` through safeRequest and safeResponse. The others are kept only if they are numbers or a known code.
 */
function safeDiagnostics(fields: Record<string, unknown>): Record<string, unknown> {
  const { req, res, responseTime, statusCode, errorCode } = fields;
  return {
    ...(req !== undefined && { req }),
    ...(res !== undefined && { res }),
    ...(typeof responseTime === "number" && { responseTime }),
    ...(typeof statusCode === "number" && { statusCode }),
    ...(isErrorCode(errorCode) && { errorCode }),
  };
}

/**
 * Makes the arguments of one log call safe. If they contain an exception, only its safeError form and the
 * safeDiagnostics fields are logged, always with the same message. Calls without an exception are unchanged.
 *
 * Finds an exception passed directly or as a top-level field, which is how every current call passes it, not
 * one nested deeper. New code must log an exception as `err` (002 research.md R-6).
 */
function safeLogArguments(args: unknown[]): unknown[] {
  const [first, ...rest] = args;
  const fields: Record<string, unknown> =
    first instanceof Error ? { err: first } : typeof first === "object" && first !== null ? { ...first } : {};
  const exception = fields.err ?? [...Object.values(fields), ...rest].find((value) => value instanceof Error);
  if (exception === undefined && !("err" in fields)) return args;
  return [{ ...safeDiagnostics(fields), err: safeError(exception) }, UNEXPECTED_ERROR];
}

/**
 * Keeps query strings out of the three log messages in which Fastify writes the full URL itself (002
 * SEC-007, research.md R-6). Changes log lines only, never responses.
 */
class SafeLogController extends LogController {
  override routeNotFound(request: FastifyRequest): void {
    request.log.info(`Route ${request.method}:${pathOf(request.raw.url)} not found`);
  }

  override replyAlreadySent(_error: Error, request: FastifyRequest, reply: FastifyReply): void {
    reply.log.warn(`reply already sent for ${request.method}:${pathOf(request.raw.url)}`);
  }

  override headersAlreadySent(_error: Error, request: FastifyRequest, reply: FastifyReply): void {
    reply.log.warn(`headers already sent for ${request.method}:${pathOf(request.raw.url)}`);
  }
}

export interface BuildAppOptions {
  /** Data file to use. When omitted: TASKFLOW_DATA_FILE if non-empty, else data/tasks.json (FR-032, PQ-5). */
  dataFile?: string;
  /** Turns on Fastify's logger. Default false; src/server.ts passes true. */
  logger?: boolean;
  /** Where log lines go when `logger` is on. Default standard output; tests use this to read the logs. */
  logStream?: { write(line: string): void };
}

/**
 * Builds the application without listening (research.md R-10). Loads the task store first, so a
 * startup error (FR-023, FR-024) rejects the returned promise and no Fastify instance is created.
 */
export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  // `||`, not `??`: an empty TASKFLOW_DATA_FILE counts as unset (PQ-5). A relative path resolves
  // against the working directory, as node:fs does.
  const dataFile = options.dataFile ?? (process.env.TASKFLOW_DATA_FILE || "data/tasks.json");
  const store = loadTaskStore(dataFile);

  const app = Fastify({
    // Log the method and path only, and no exception details: no caller IP, port, host, query string,
    // exception message or stack trace (002 SEC-007).
    logger: options.logger
      ? {
          serializers: { req: safeRequest, res: safeResponse },
          hooks: {
            logMethod(args, method) {
              method.apply(this, safeLogArguments(args) as typeof args);
            },
          },
          ...(options.logStream && { stream: options.logStream }),
        }
      : false,
    logController: new SafeLogController(),
    // Reject unknown fields and wrong types instead of removing or converting them (002 FR-003). Applies only to
    // routes with a Fastify schema; the task routes have none.
    ajv: { customOptions: { removeAdditional: false, coerceTypes: false } },
  });

  // Serve the existing OpenAPI specification through Swagger UI.
  await app.register(swagger, {
    mode: "static",
    specification: {
      path: resolve(
        PROJECT_ROOT,
        "specs/001-task-create-list/contracts/openapi.yaml"
      ),
      baseDir: resolve(
        PROJECT_ROOT,
      "specs/001-task-create-list/contracts"
      ),
      // Add the email endpoint to the loaded document; feature 001's file is not changed (002 research.md R-5).
      postProcessor(document) {
        Object.assign(document, { paths: { ...document.paths, [EMAIL_SEND_PATH]: emailPathItem } });
        return document;
      },
    },
  });

  await app.register(swaggerUi, {
    routePrefix: "/docs",
    uiConfig: {
      docExpansion: "list",
      deepLinking: true,
    },
  });

  // The one application error handler (research.md R-11). Only the code and a fixed or deliberate
  // message are sent. The log gets the exception's type and code only (002 SEC-007).
  // Unknown routes never reach it: they keep Fastify's default 404 (C-035).
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ApiError) {
      return reply.status(error.statusCode).send(errorBody(error.code, error.message));
    }
    // Fastify's own request errors (malformed or empty JSON 400, unsupported media type 415, body
    // too large 413): keep Fastify's status, use the application error shape (PQ-3, research.md R-3).
    if (isClientError(error)) {
      // Fastify's 415 message names neither the input nor the rule (SC-002, FR-011), so replace it.
      const message = error.statusCode === 415 ? "content-type must be application/json" : error.message;
      return reply.status(error.statusCode).send(errorBody("INVALID_BODY", message));
    }
    request.log.error({ errorCode: "INTERNAL_ERROR", err: error }, UNEXPECTED_ERROR);
    return reply.status(500).send(errorBody("INTERNAL_ERROR", "an unexpected error occurred"));
  });

  // Create a task (FR-001, FR-010). Validation, saving and error responses live in task.ts,
  // task-store.ts and the error handler above; this route only connects them.
  app.post("/tasks", async (request, reply) => {
    const result = validateCreateTaskBody(request.body);
    if (!result.ok) {
      throw new ApiError(400, result.code, result.message);
    }
    return reply.status(201).send(store.create(result.title));
  });

  // List all tasks, newest first (FR-014 to FR-017). The order comes from store.list().
  app.get("/tasks", async () => {
    return { tasks: store.list() };
  });

  // Send an email through Cordial (feature 002).
  registerEmailRoutes(app);

  return app;
}

/** An Error carrying a 4xx `statusCode`, as Fastify's own request errors do. */
function isClientError(error: unknown): error is Error & { statusCode: number } {
  return (
    error instanceof Error &&
    "statusCode" in error &&
    typeof error.statusCode === "number" &&
    error.statusCode >= 400 &&
    error.statusCode < 500
  );
}
