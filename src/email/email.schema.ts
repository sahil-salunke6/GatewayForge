import type { FastifySchemaValidationError } from "fastify";
import { EMAIL_ERROR_CODE } from "./email.constants.js";

/** A validated email request, forwarded to Cordial unchanged (FR-004). */
export interface EmailRequest {
  to: {
    contact: { email: string };
    extVars: { fn: string; ln: string; version: string };
  };
  identifyBy: ["email"];
}

/** Validation rules for the request body (FR-002). Also shown in Swagger, so the two cannot differ. */
export const emailRequestSchema = {
  type: "object",
  required: ["to", "identifyBy"],
  additionalProperties: false,
  properties: {
    to: {
      type: "object",
      required: ["contact", "extVars"],
      additionalProperties: false,
      properties: {
        contact: {
          type: "object",
          required: ["email"],
          additionalProperties: false,
          properties: { email: { type: "string", format: "email" } },
        },
        extVars: {
          type: "object",
          required: ["fn", "ln", "version"],
          additionalProperties: false,
          properties: { fn: { type: "string" }, ln: { type: "string" }, version: { type: "string" } },
        },
      },
    },
    identifyBy: {
      type: "array",
      minItems: 1,
      maxItems: 1,
      items: { type: "string", enum: ["email"] },
    },
  },
};

/**
 * Turns the first broken rule into a message that names the field and the rule (FR-003). It never uses a
 * submitted value (SEC-004). The shared error handler adds the 400 status and the INVALID_BODY code.
 */
export function validationError(errors: FastifySchemaValidationError[]): Error {
  const [error] = errors;
  return new Error(error ? validationMessage(error) : "request body is invalid");
}

function validationMessage({ keyword, instancePath, params }: FastifySchemaValidationError): string {
  // "/to/extVars/fn" becomes "to.extVars.fn"; the body itself is "".
  const field = instancePath.slice(1).replaceAll("/", ".");
  const child = (name: unknown) => (field === "" ? String(name) : `${field}.${String(name)}`);

  if (keyword === "required") return `${child(params.missingProperty)} is required`;
  if (keyword === "additionalProperties") return `${child(params.additionalProperty)} is not allowed`;
  if (field === "") return "request body must be a JSON object";
  if (field === "identifyBy" || field.startsWith("identifyBy.")) return 'identifyBy must be exactly ["email"]';
  if (keyword === "format") return `${field} must be a valid email address`;
  if (keyword === "type") return `${field} must be ${params.type === "string" ? "text" : "an object"}`;
  return `${field} is invalid`;
}

const gatewayErrorSchema = {
  type: "object",
  required: ["error"],
  additionalProperties: false,
  properties: {
    error: {
      type: "object",
      required: ["code", "message"],
      additionalProperties: false,
      properties: {
        code: { type: "string", enum: ["INVALID_BODY", ...Object.values(EMAIL_ERROR_CODE)] },
        message: { type: "string" },
      },
    },
  },
};

/** A status that can come from the gateway or be relayed from Cordial. */
function gatewayOrRelayed(description: string) {
  return {
    description,
    content: {
      "application/json": {
        schema: { anyOf: [gatewayErrorSchema, { description: "Cordial's own error body" }] },
      },
    },
  };
}

/** The endpoint's Swagger entry (FR-010, contracts/openapi.yaml). It has no field for a credential (SEC-003). */
export const emailPathItem = {
  post: {
    summary: "Send an email request through Cordial",
    description:
      "Validates the request, forwards it unchanged to Cordial and relays the response. Replace " +
      "[RECIPIENT_EMAIL] before sending. A valid request may send a real email.",
    operationId: "sendEmail",
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: emailRequestSchema,
          example: {
            to: {
              contact: { email: "[RECIPIENT_EMAIL]" },
              extVars: { fn: "first-name", ln: "last-name", version: "test" },
            },
            identifyBy: ["email"],
          },
        },
      },
    },
    responses: {
      "400": gatewayOrRelayed(
        "Invalid request, code INVALID_BODY; Cordial is not called. Or a 400 relayed from Cordial.",
      ),
      "413": gatewayOrRelayed(
        "Body larger than 1 MiB, code INVALID_BODY; Cordial is not called. Or a 413 relayed from Cordial.",
      ),
      "415": gatewayOrRelayed(
        "Unsupported content type, code INVALID_BODY; Cordial is not called. Or a 415 relayed from Cordial.",
      ),
      "500": gatewayOrRelayed(
        "Cordial is not configured, code CORDIAL_CONFIG_MISSING. Or a 500 relayed from Cordial.",
      ),
      "502": gatewayOrRelayed(
        "Cordial rejected the gateway's credentials (CORDIAL_AUTH_FAILED) or could not be reached " +
          "(CORDIAL_UNREACHABLE, also returned when Cordial answers 407). Or a 502 relayed from Cordial.",
      ),
      "504": gatewayOrRelayed(
        "No complete response within 10 seconds (CORDIAL_TIMEOUT). Or a 504 relayed from Cordial.",
      ),
      default: {
        description:
          "Any other Cordial response, including success, relayed with its status, content type and body. A 401 or " +
          "407 from Cordial is not relayed; see 502. A missing content type is sent as application/octet-stream, " +
          "and a malformed one may be. The gateway's credential is redacted from the content type and body.",
      },
    },
  },
};
