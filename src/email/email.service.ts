import type { FastifyBaseLogger } from "fastify";
import { ApiError, type ErrorCode } from "../errors.js";
import { loadCordialConfig } from "./cordial.config.js";
import { basicAuthHeader, postToCordial, type DownstreamResponse } from "./cordial.repository.js";
import { EMAIL_ERROR_CODE, HTTP_STATUS } from "./email.constants.js";
import type { EmailRequest } from "./email.schema.js";

/** The logged outcome of each gateway error (data-model.md "Email log entry"). */
const FAILURE_OUTCOME: Partial<Record<ErrorCode, string>> = {
  [EMAIL_ERROR_CODE.CONFIG_MISSING]: "config_missing",
  [EMAIL_ERROR_CODE.AUTH_FAILED]: "auth_failed",
  [EMAIL_ERROR_CODE.UNREACHABLE]: "unreachable",
  [EMAIL_ERROR_CODE.TIMEOUT]: "timeout",
};

/**
 * Sends one validated email request to Cordial and returns the answer to relay, or throws a gateway error.
 * Writes one log entry either way (FR-009), never with the payload, Cordial's body or the original error.
 */
export async function sendEmail(payload: EmailRequest, log: FastifyBaseLogger): Promise<DownstreamResponse> {
  const startedAt = performance.now();
  const durationMs = () => Math.round(performance.now() - startedAt);

  try {
    const config = loadCordialConfig();
    const response = await postToCordial(config, payload);
    const downstreamStatus = response.status;

    // The gateway's credentials were refused, which is not the caller's fault (FR-012).
    if (downstreamStatus === HTTP_STATUS.UNAUTHORIZED) {
      const error = new ApiError(HTTP_STATUS.BAD_GATEWAY, EMAIL_ERROR_CODE.AUTH_FAILED, "Cordial rejected the gateway's credentials");
      throw Object.assign(error, { downstreamStatus });
    }

    const body = redactCredential(response.body, config.apiKey);
    if (downstreamStatus >= 200 && downstreamStatus < 300) {
      log.info({ outcome: "success", downstreamStatus, durationMs: durationMs() }, "email request");
    } else {
      log.warn({ outcome: "downstream_error", downstreamStatus, durationMs: durationMs() }, "email request");
    }
    return { ...response, contentType: redactContentType(response.contentType, config.apiKey), body };
  } catch (error) {
    if (error instanceof ApiError) {
      const downstreamStatus = "downstreamStatus" in error ? error.downstreamStatus : undefined;
      log.warn(
        { outcome: FAILURE_OUTCOME[error.code], downstreamStatus, durationMs: durationMs(), errorCode: error.code },
        "email request",
      );
    }
    throw error;
  }
}

/**
 * Replaces each occurrence of the encoded credential or the key with a placeholder (SEC-003). Works on bytes,
 * because decoding to text would change any that are not valid UTF-8 (research.md R-7). Returns the same
 * buffer if there is nothing to replace.
 */
export function redactCredential(body: Buffer, apiKey: string, placeholder = "[REDACTED]"): Buffer {
  const encoded = basicAuthHeader(apiKey).slice("Basic ".length);
  return replaceBytes(replaceBytes(body, encoded, placeholder), apiKey, placeholder);
}

/**
 * Does the same for Cordial's content type. The placeholder has no brackets, which are not allowed there:
 * Fastify would replace the whole value. fetch reads header bytes as latin1, so this converts them back.
 */
function redactContentType(contentType: string | null, apiKey: string): string | null {
  if (contentType === null) return null;
  return redactCredential(Buffer.from(contentType, "latin1"), apiKey, "REDACTED").toString("latin1");
}

function replaceBytes(body: Buffer, secret: string, placeholder: string): Buffer {
  const target = Buffer.from(secret);
  const parts: Buffer[] = [];
  let start = 0;
  for (let found = body.indexOf(target); found !== -1; found = body.indexOf(target, start)) {
    parts.push(body.subarray(start, found), Buffer.from(placeholder));
    start = found + target.length;
  }
  return start === 0 ? body : Buffer.concat([...parts, body.subarray(start)]);
}
