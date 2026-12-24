// Fixed values only. Anything that differs between environments belongs in cordial.config.ts (002 C-005).

/** Path of the email endpoint (FR-001). */
export const EMAIL_SEND_PATH = "/api/v1/email/send";

/** Longest wait for Cordial's complete response, in milliseconds (FR-007). */
export const CORDIAL_TIMEOUT_MS = 10_000;

/** HTTP statuses this feature checks for or returns. */
export const HTTP_STATUS = {
  UNAUTHORIZED: 401,
  INTERNAL_SERVER_ERROR: 500,
  BAD_GATEWAY: 502,
  GATEWAY_TIMEOUT: 504,
} as const;

/** Error codes added by this feature (data-model.md "Gateway errors"). */
export const EMAIL_ERROR_CODE = {
  CONFIG_MISSING: "CORDIAL_CONFIG_MISSING",
  AUTH_FAILED: "CORDIAL_AUTH_FAILED",
  UNREACHABLE: "CORDIAL_UNREACHABLE",
  TIMEOUT: "CORDIAL_TIMEOUT",
} as const;

export type EmailErrorCode = (typeof EMAIL_ERROR_CODE)[keyof typeof EMAIL_ERROR_CODE];
