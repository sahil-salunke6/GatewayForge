import { ApiError } from "../errors.js";
import { EMAIL_ERROR_CODE, HTTP_STATUS } from "./email.constants.js";

export interface CordialConfig {
  /** Complete endpoint URL, including the template name (C-010). */
  url: string;
  apiKey: string;
}

/** The only hosts that may be called over plain HTTP, for local stub testing (SEC-008). */
const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

/**
 * Reads the Cordial settings from the environment. Called for each email request, so the application
 * starts without them (FR-013). Throws a 500 ApiError if either is missing or not allowed; the message
 * names the variables, never their values (SEC-003).
 */
export function loadCordialConfig(): CordialConfig {
  const url = process.env.CORDIAL_URL ?? "";
  const apiKey = process.env.CORDIAL_API_KEY ?? "";

  if (!isAllowedUrl(url) || apiKey.trim() === "") {
    throw new ApiError(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      EMAIL_ERROR_CODE.CONFIG_MISSING,
      "email sending is not configured: CORDIAL_URL must be an https URL and CORDIAL_API_KEY must be set",
    );
  }
  return { url, apiKey };
}

/** SEC-008: https, or http to a local host. Checks the parsed host, so lookalike URLs are rejected. */
function isAllowedUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const { protocol, hostname, username, password } = new URL(value);
  if (username !== "" || password !== "") return false;
  return protocol === "https:" || (protocol === "http:" && LOCAL_HOSTS.includes(hostname));
}
