import Fastify, { type FastifyInstance } from "fastify";
import { ApiError, errorBody } from "./errors.js";
import { validateCreateTaskBody } from "./task.js";
import { loadTaskStore } from "./task-store.js";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { resolve } from "node:path";

export interface BuildAppOptions {
  /** Data file to use. When omitted: TASKFLOW_DATA_FILE if non-empty, else data/tasks.json (FR-032, PQ-5). */
  dataFile?: string;
  /** Turns on Fastify's logger. Default false; src/server.ts passes true. */
  logger?: boolean;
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

  const app = Fastify({ logger: options.logger ?? false });

  // Serve the existing OpenAPI specification through Swagger UI.
  await app.register(swagger, {
    mode: "static",
    specification: {
      path: resolve(
        process.cwd(),
        "specs/001-task-create-list/contracts/openapi.yaml"
      ),
      baseDir: resolve(
        process.cwd(),
      "specs/001-task-create-list/contracts"
      ),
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
  // message are sent; stack traces and file paths stay in the log. Unknown routes never reach it:
  // they keep Fastify's default 404 (C-035).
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
    request.log.error(error);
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
