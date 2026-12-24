import { ApiError } from "../errors.js";
import type { CordialConfig } from "./cordial.config.js";
import { CORDIAL_TIMEOUT_MS, EMAIL_ERROR_CODE, HTTP_STATUS } from "./email.constants.js";
import type { EmailRequest } from "./email.schema.js";

/** Cordial's answer, as relayed to the caller (data-model.md "Downstream response"). */
export interface DownstreamResponse {
  status: number;
  /** Absent when Cordial sends none. */
  contentType: string | null;
  body: Buffer;
}

/** The Basic header for a key: the key is the username and the password is empty. Never stored (SEC-005). */
export function basicAuthHeader(apiKey: string): string {
  return `Basic ${Buffer.from(`${apiKey}:`).toString("base64")}`;
}

/**
 * Makes the one call to Cordial (FR-004). The body is read as bytes, so any content can be relayed. The time
 * limit covers the whole call, including reading the body (FR-007). Any failure becomes an ApiError that holds
 * none of the original error, plus Cordial's status if it had already arrived.
 */
export async function postToCordial(config: CordialConfig, payload: EmailRequest): Promise<DownstreamResponse> {
  const requestBody = Buffer.from(JSON.stringify(payload));
  let downstreamStatus: number | undefined;

  try {
    const response = await fetch(config.url, {
      method: "POST",
      headers: {
        authorization: basicAuthHeader(config.apiKey),
        "content-type": "application/json",
        "content-length": String(requestBody.length),
      },
      // A stream can be sent only once. Given text, fetch repeats a request that gets a 421 (FR-008).
      body: new Blob([requestBody]).stream(),
      // Node.js requires this for a stream. Spread, because the DOM type of these options does not list it.
      ...{ duplex: "half" },
      // Following a redirect would be a second call, possibly to another host.
      redirect: "manual",
      signal: AbortSignal.timeout(CORDIAL_TIMEOUT_MS),
    });
    downstreamStatus = response.status;

    return {
      status: response.status,
      contentType: response.headers.get("content-type"),
      body: Buffer.from(await response.arrayBuffer()),
    };
  } catch (error) {
    throw Object.assign(callFailure(error), { downstreamStatus });
  }
}

/** Maps a failed call to 504 or 502 (FR-006). */
function callFailure(error: unknown): ApiError {
  return isTimeout(error)
    ? new ApiError(
        HTTP_STATUS.GATEWAY_TIMEOUT,
        EMAIL_ERROR_CODE.TIMEOUT,
        "Cordial did not send a complete response in time; the email may still have been sent",
      )
    : new ApiError(
        HTTP_STATUS.BAD_GATEWAY,
        EMAIL_ERROR_CODE.UNREACHABLE,
        "Cordial could not be reached or its response could not be read",
      );
}

/** Whether a fetch failure is a timeout: our own limit, or Node.js giving up on connecting (research.md R-3). */
export function isTimeout(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === "TimeoutError") return true;
  const { cause } = error;
  return cause instanceof Error && "code" in cause && (cause.code === "UND_ERR_CONNECT_TIMEOUT" || cause.code === "ETIMEDOUT");
}
