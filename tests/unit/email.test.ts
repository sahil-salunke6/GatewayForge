import { afterEach, describe, expect, it, vi } from "vitest";
import { loadCordialConfig } from "../../src/email/cordial.config.js";
import { basicAuthHeader, isTimeout } from "../../src/email/cordial.repository.js";
import { validationError } from "../../src/email/email.schema.js";
import { redactCredential } from "../../src/email/email.service.js";
import { ApiError } from "../../src/errors.js";

const VALID_URL = "https://cordial.example.com/v2/automationtemplates/test_template/send";
const FAKE_KEY = "fake-key-for-tests";

afterEach(() => {
  vi.unstubAllEnvs();
});

function stubCordialEnv(url: string | undefined, apiKey: string | undefined): void {
  vi.stubEnv("CORDIAL_URL", url);
  vi.stubEnv("CORDIAL_API_KEY", apiKey);
}

/** Runs loadCordialConfig and returns the ApiError it throws. Fails the test if it does not throw one. */
function configError(): ApiError {
  try {
    loadCordialConfig();
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error("expected loadCordialConfig to throw");
}

describe("loadCordialConfig", () => {
  it.each([
    ["an https URL", VALID_URL],
    ["http to localhost", "http://localhost:4010/send"],
    ["http to 127.0.0.1", "http://127.0.0.1:4010/send"],
  ])("FR-013 SEC-008 accepts %s and returns both values as configured", (_label, url) => {
    stubCordialEnv(url, FAKE_KEY);

    expect(loadCordialConfig()).toEqual({ url, apiKey: FAKE_KEY });
  });

  it("FR-013 reads the environment on every call, not once at startup", () => {
    stubCordialEnv(undefined, undefined);
    expect(() => loadCordialConfig()).toThrow(ApiError);

    stubCordialEnv(VALID_URL, FAKE_KEY);
    expect(loadCordialConfig()).toEqual({ url: VALID_URL, apiKey: FAKE_KEY });
  });

  it.each([
    ["the URL is missing", undefined, FAKE_KEY],
    ["the URL is empty", "", FAKE_KEY],
    ["the URL is blank", "   ", FAKE_KEY],
    ["the key is missing", VALID_URL, undefined],
    ["the key is empty", VALID_URL, ""],
    ["the key is blank", VALID_URL, "   "],
    ["both are missing", undefined, undefined],
    ["the URL is malformed", "not-a-url", FAKE_KEY],
    ["the URL has another protocol", "ftp://cordial.example.com/send", FAKE_KEY],
    ["the URL contains a username", "https://user@cordial.example.com/send", FAKE_KEY],
    ["the URL contains a password", "https://user:secret@cordial.example.com/send", FAKE_KEY],
    ["the URL is http to another host", "http://cordial.example.com/send", FAKE_KEY],
    ["the URL is http to a localhost lookalike", "http://localhost.example.com/send", FAKE_KEY],
    ["the URL is http to a 127.0.0.1 lookalike", "http://127.0.0.1.example.com/send", FAKE_KEY],
    ["the URL hides its real host after an @", "http://127.0.0.1@cordial.example.com/send", FAKE_KEY],
  ])("FR-013 SEC-003 SEC-008 throws 500 CORDIAL_CONFIG_MISSING without revealing values when %s", (_label, url, apiKey) => {
    stubCordialEnv(url, apiKey);

    const error = configError();

    expect(error.statusCode).toBe(500);
    expect(error.code).toBe("CORDIAL_CONFIG_MISSING");
    expect(error.message).toContain("CORDIAL_URL");
    expect(error.message).toContain("CORDIAL_API_KEY");
    for (const value of [url, apiKey]) {
      if (value?.trim()) expect(error.message).not.toContain(value);
    }
  });
});

describe("basicAuthHeader", () => {
  it("SEC-005 encodes the key as the username with an empty password", () => {
    // Base64 of "fake-key-for-tests:", written out so the expected value does not repeat the code under test.
    expect(basicAuthHeader(FAKE_KEY)).toBe("Basic ZmFrZS1rZXktZm9yLXRlc3RzOg==");
  });
});

describe("validationError", () => {
  /** The parts of a validator error that the formatter may read, plus a message that must not be used. */
  const broken = (keyword: string, instancePath: string, params: Record<string, unknown> = {}) => [
    { keyword, instancePath, params, schemaPath: "#/unused", message: "raw validator text" },
  ];

  it.each([
    ["a missing root field", broken("required", "", { missingProperty: "to" }), "to is required"],
    ["a missing nested field", broken("required", "/to/extVars", { missingProperty: "fn" }), "to.extVars.fn is required"],
    ["an unknown root field", broken("additionalProperties", "", { additionalProperty: "cc" }), "cc is not allowed"],
    ["an unknown nested field", broken("additionalProperties", "/to/contact", { additionalProperty: "phone" }), "to.contact.phone is not allowed"],
    ["text expected", broken("type", "/to/extVars/fn", { type: "string" }), "to.extVars.fn must be text"],
    ["an object expected", broken("type", "/to/contact", { type: "object" }), "to.contact must be an object"],
    ["a body that is not an object", broken("type", "", { type: "object" }), "request body must be a JSON object"],
    ["a bad email", broken("format", "/to/contact/email", { format: "email" }), "to.contact.email must be a valid email address"],
    ["identifyBy of the wrong type", broken("type", "/identifyBy", { type: "array" }), 'identifyBy must be exactly ["email"]'],
    ["identifyBy with the wrong length", broken("minItems", "/identifyBy", { limit: 1 }), 'identifyBy must be exactly ["email"]'],
    ["identifyBy with a wrong item", broken("enum", "/identifyBy/0", { allowedValues: ["email"] }), 'identifyBy must be exactly ["email"]'],
    ["an identifyBy item of the wrong type", broken("type", "/identifyBy/0", { type: "string" }), 'identifyBy must be exactly ["email"]'],
    ["an unknown field whose name starts with identifyBy", broken("additionalProperties", "", { additionalProperty: "identifyByExtra" }), "identifyByExtra is not allowed"],
    ["another field whose name starts with identifyBy", broken("type", "/identifyByExtra", { type: "string" }), "identifyByExtra must be text"],
    ["a rule without its own message", broken("other", "/to/contact"), "to.contact is invalid"],
  ])("FR-003 SEC-004 names the field and the rule for %s", (_label, errors, message) => {
    expect(validationError(errors).message).toBe(message);
  });
});

describe("isTimeout", () => {
  /** What fetch throws when the connection fails: the reason is in the cause. */
  const fetchFailure = (code: string) =>
    new TypeError("fetch failed", { cause: Object.assign(new Error("reason"), { code }) });

  it.each([
    ["the 10-second limit", new DOMException("limit reached", "TimeoutError")],
    ["UND_ERR_CONNECT_TIMEOUT", fetchFailure("UND_ERR_CONNECT_TIMEOUT")],
    ["ETIMEDOUT", fetchFailure("ETIMEDOUT")],
  ])("FR-006 FR-007 %s is a timeout", (_label, error) => {
    expect(isTimeout(error)).toBe(true);
  });

  it.each([
    ["ECONNREFUSED", fetchFailure("ECONNREFUSED")],
    ["ENOTFOUND", fetchFailure("ENOTFOUND")],
    ["UND_ERR_SOCKET", fetchFailure("UND_ERR_SOCKET")],
    ["a failure without a cause", new TypeError("fetch failed")],
  ])("FR-006 %s is not a timeout", (_label, error) => {
    expect(isTimeout(error)).toBe(false);
  });
});

describe("redactCredential", () => {
  const ENCODED_KEY = "ZmFrZS1rZXktZm9yLXRlc3RzOg==";
  // Not valid UTF-8, so decoding to text and back would change these bytes.
  const RAW = Buffer.from([0xff, 0xfe, 0x00, 0xc3, 0x28, 0x80]);

  it("SEC-003 replaces every occurrence of the key and the encoded credential and keeps all other bytes", () => {
    const parts = (key: string, encoded: string) =>
      Buffer.concat([Buffer.from(key), RAW, Buffer.from(`Basic ${encoded}`), RAW, Buffer.from(key + key), RAW, Buffer.from(encoded)]);

    expect(redactCredential(parts(FAKE_KEY, ENCODED_KEY), FAKE_KEY)).toEqual(parts("[REDACTED]", "[REDACTED]"));
  });

  it.each([
    ["other bytes", RAW],
    ["part of the key", Buffer.from(FAKE_KEY.slice(0, -1))],
    ["nothing", Buffer.alloc(0)],
  ])("FR-005 SEC-003 returns the same buffer for a body with %s", (_label, body) => {
    expect(redactCredential(body, FAKE_KEY)).toBe(body);
  });
});
