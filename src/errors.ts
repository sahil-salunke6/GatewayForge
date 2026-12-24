import { EMAIL_ERROR_CODE } from "./email/email.constants.js";

/** Every error code the API can return (contracts/openapi.yaml `Error.error.code`, research.md R-3). */
const ERROR_CODES = [
  "INVALID_BODY",
  "UNSUPPORTED_FIELD",
  "TITLE_REQUIRED",
  "TITLE_NOT_TEXT",
  "TITLE_TOO_LONG",
  "TITLE_ALREADY_EXISTS",
  "STORAGE_WRITE_FAILED",
  "INTERNAL_ERROR",
  ...Object.values(EMAIL_ERROR_CODE),
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** Whether a value is one of the codes above. Used to keep any other text out of the logs (002 SEC-007). */
export function isErrorCode(value: unknown): value is ErrorCode {
  return ERROR_CODES.some((code) => code === value);
}

/** The JSON body of every application error response. */
export interface ErrorBody {
  error: {
    code: ErrorCode;
    message: string;
  };
}

/** An error the application throws on purpose; the error handler sends it with its own status and code. */
export class ApiError extends Error {
  readonly statusCode: number;
  readonly code: ErrorCode;

  constructor(statusCode: number, code: ErrorCode, message: string) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

/** Builds the error response body `{ error: { code, message } }`. */
export function errorBody(code: ErrorCode, message: string): ErrorBody {
  return { error: { code, message } };
}

/** The exception types that may be logged. Any other name is logged as "Error". */
const KNOWN_ERROR_TYPES: unknown[] = [
  "Error",
  "TypeError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "AggregateError",
  "TimeoutError",
  "FastifyError",
  "ApiError",
];

/** The Node.js and network codes that may be logged, besides the application's own ERROR_CODES. */
const KNOWN_SYSTEM_CODES: unknown[] = [
  // Calling Cordial (002 research.md R-3).
  "ECONNREFUSED",
  "ECONNRESET",
  "ENOTFOUND",
  "ETIMEDOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_SOCKET",
  // Starting the application: port in use, or a data file or .env that cannot be used.
  "EADDRINUSE",
  "EACCES",
  "EPERM",
  "EISDIR",
];

/**
 * The only parts of an exception that may be logged or printed: its type and code, and only if they are listed
 * above. Everything else, including an unknown code, is dropped, because any of it could contain URLs,
 * addresses, credentials or personal data (002 SEC-007).
 */
export function safeError(error: unknown): { type: string; code?: string } {
  if (!(error instanceof Error)) return { type: "unknown" };
  const type = KNOWN_ERROR_TYPES.includes(error.name) ? error.name : "Error";
  const code = "code" in error ? error.code : undefined;
  return isErrorCode(code) || isKnownSystemCode(code) ? { type, code } : { type };
}

function isKnownSystemCode(value: unknown): value is string {
  return KNOWN_SYSTEM_CODES.includes(value);
}
