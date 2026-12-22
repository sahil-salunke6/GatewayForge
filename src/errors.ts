/** Every error code the API can return (contracts/openapi.yaml `Error.error.code`, research.md R-3). */
export type ErrorCode =
  | "INVALID_BODY"
  | "UNSUPPORTED_FIELD"
  | "TITLE_REQUIRED"
  | "TITLE_NOT_TEXT"
  | "TITLE_TOO_LONG"
  | "TITLE_ALREADY_EXISTS"
  | "STORAGE_WRITE_FAILED"
  | "INTERNAL_ERROR";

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
