import type { FastifyInstance } from "fastify";
import { EMAIL_SEND_PATH } from "./email.constants.js";
import { sendEmailController } from "./email.controller.js";
import { emailRequestSchema, validationError, type EmailRequest } from "./email.schema.js";

/** Registers the email endpoint. Fastify validates the body before the controller runs (FR-001, FR-003). */
export function registerEmailRoutes(app: FastifyInstance): void {
  app.post<{ Body: EmailRequest }>(
    EMAIL_SEND_PATH,
    { schema: { body: emailRequestSchema }, schemaErrorFormatter: validationError },
    sendEmailController,
  );
}
