import { mkdirSync, writeFileSync } from "node:fs";
import { createServer, get } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { Readable } from "node:stream";
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { startCordialStub, type CordialStub, type StubReply } from "./cordial-stub.js";
import { cleanup, tempDataFile, type TempDataFile } from "./helpers.js";

type App = Awaited<ReturnType<typeof buildApp>>;

/** One parsed log line. Only the fields these tests read are named. */
interface LogLine {
  reqId?: string;
  req?: Record<string, unknown>;
  res?: { statusCode?: number };
  responseTime?: number;
  msg?: string;
  err?: Record<string, unknown>;
  errorCode?: string;
  outcome?: string;
}

// Distinctive values, so finding one in the logs can only mean it leaked.
const CALLER_IP = "203.0.113.7";
const CALLER_HOST = "caller-host.example.com";
const RECIPIENT = "recipient@example.com";
const QUERY = `?email=${RECIPIENT}`;

let tmp: TempDataFile;
let app: App;
let logOutput: string[];

beforeEach(async () => {
  tmp = tempDataFile();
  logOutput = [];
  app = await buildApp({
    dataFile: tmp.file,
    logger: true,
    logStream: { write: (line) => void logOutput.push(line) },
  });
});

afterEach(async () => {
  await app.close();
  cleanup(tmp.dir);
});

function logLines(): LogLine[] {
  return logOutput.map((line) => JSON.parse(line) as LogLine);
}

function request(method: "GET" | "POST" | "DELETE", url: string, payload?: object) {
  return app.inject({
    method,
    url,
    remoteAddress: CALLER_IP,
    headers: { host: CALLER_HOST, authorization: "Basic ZmFrZS1jYWxsZXI6" },
    ...(payload && { payload }),
  });
}

/** Checks that nothing identifying the caller, and no query string, is in any captured line. */
function expectNoCallerDetails(): void {
  const output = logOutput.join("");
  expect(output).not.toBe("");
  for (const secret of [CALLER_IP, CALLER_HOST, RECIPIENT, encodeURIComponent(RECIPIENT), "?email", "ZmFrZS1jYWxsZXI6"]) {
    expect(output).not.toContain(secret);
  }
  for (const { req } of logLines()) {
    if (req) expect(Object.keys(req).sort()).toEqual(["method", "url"]);
  }
}

/** Checks the two standard lines of one request: same request ID, method, path, status and duration. */
function expectStandardLines(method: string, path: string, statusCode: number): void {
  const incoming = logLines().filter((line) => line.msg === "incoming request");
  expect(incoming).toHaveLength(1);
  expect(incoming[0]?.req).toEqual({ method, url: path });
  expect(incoming[0]?.reqId).toEqual(expect.any(String));

  const completed = logLines().filter((line) => line.msg === "request completed");
  expect(completed).toHaveLength(1);
  expect(completed[0]?.reqId).toBe(incoming[0]?.reqId);
  expect(completed[0]?.res?.statusCode).toBe(statusCode);
  expect(completed[0]?.responseTime).toEqual(expect.any(Number));
}

describe("request logs on every route", () => {
  it("SEC-004 SEC-007 SC-004 GET /tasks keeps the standard fields and drops caller details and the query string", async () => {
    const response = await request("GET", `/tasks${QUERY}`);

    expect(response.statusCode).toBe(200);
    expectStandardLines("GET", "/tasks", 200);
    expectNoCallerDetails();
  });

  it("SEC-004 SEC-007 POST /tasks does not log the request or response body", async () => {
    const response = await request("POST", "/tasks", { title: "private-title" });

    expect(response.statusCode).toBe(201);
    expectStandardLines("POST", "/tasks", 201);
    expectNoCallerDetails();
    expect(logOutput.join("")).not.toContain("private-title");
  });

  it("SEC-007 an invalid POST /tasks still has its standard lines", async () => {
    const response = await request("POST", "/tasks", { title: "" });

    expect(response.statusCode).toBe(400);
    expectStandardLines("POST", "/tasks", 400);
    expectNoCallerDetails();
  });

  it.each([
    ["GET", "/nope"],
    ["DELETE", "/tasks"],
  ] as const)("SEC-004 SEC-007 FR-011 %s %s logs the path only and keeps Fastify's default 404 response", async (method, path) => {
    const response = await request(method, `${path}${QUERY}`);

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      message: `Route ${method}:${path}${QUERY} not found`,
      error: "Not Found",
      statusCode: 404,
    });
    expectStandardLines(method, path, 404);
    expect(logLines().map((line) => line.msg)).toContain(`Route ${method}:${path} not found`);
    expectNoCallerDetails();
  });
});

describe("request targets that are not a plain path", () => {
  // inject() always sends a plain path, so these use a real request to the app on a free local port.
  it.each([
    ["GET", "/tasks", 200],
    ["GET", "/nope", 404],
  ])("SEC-004 SEC-007 %s with a full URL to %s logs the path only", async (method, path, statusCode) => {
    await app.listen({ host: "127.0.0.1", port: 0 });
    const { port } = app.server.address() as AddressInfo;
    logOutput.length = 0;

    const status = await new Promise((resolve, reject) => {
      const target = `http://${CALLER_HOST}${path}${QUERY}`;
      get({ host: "127.0.0.1", port, path: target, agent: false }, (response) => {
        response.resume().on("end", () => resolve(response.statusCode));
      }).on("error", reject);
    });

    expect(status).toBe(statusCode);
    await vi.waitFor(() => expectStandardLines(method, path, statusCode));
    expectNoCallerDetails();
  });

  it("SEC-004 SEC-007 text after a # is dropped like a query string", () => {
    app.log.info({ req: { method: "GET", url: `/tasks#email=${RECIPIENT}` } }, "incoming request");

    expect(logLines()[0]?.req).toEqual({ method: "GET", url: "/tasks" });
    expectNoCallerDetails();
  });
});

describe("Fastify's own error lines", () => {
  it("SEC-004 SEC-007 a route that replies twice is logged with its path only", async () => {
    app.get("/test/replies-twice", async (_request, reply) => {
      reply.send({ reply: 1 });
      reply.send({ reply: 2 });
      return reply;
    });

    await request("GET", `/test/replies-twice${QUERY}`);

    expect(logLines().map((line) => line.msg)).toContain("reply already sent for GET:/test/replies-twice");
    expectNoCallerDetails();
  });

  it("SEC-004 SEC-007 a route that sends raw headers before replying is logged with its path only", async () => {
    app.get("/test/raw-headers", (_request, reply) => {
      reply.raw.writeHead(200);
      reply.send({ reply: 1 });
    });

    // Fastify cannot complete this response, so the injected request itself may fail.
    await request("GET", `/test/raw-headers${QUERY}`).catch(() => undefined);

    expect(logLines().map((line) => line.msg)).toContain("headers already sent for GET:/test/raw-headers");
    expectNoCallerDetails();
  });

  it("SEC-004 SEC-007 an unexpected error is logged without caller details", async () => {
    app.get("/test/throws", async () => {
      throw new Error("unexpected failure");
    });

    const response = await request("GET", `/test/throws${QUERY}`);

    expect(response.statusCode).toBe(500);
    expectStandardLines("GET", "/test/throws", 500);
    expectNoCallerDetails();
  });
});

// Every part an exception could leak from uses its own value, so a failure shows where it came from.
const SENSITIVE = {
  url: "https://leaked-host.example.com/v2/send",
  query: "token=leaked-query-value",
  address: "198.51.100.23",
  recipient: "leaked-recipient@example.com",
  header: "Basic bGVha2VkLWtleTo=",
  property: "leaked-property-value",
  cause: "leaked-cause-value",
  name: "leaked name value",
  code: "leaked code value",
  keyLikeCode: "leakedKey1234567890abcdef",
  upperCaseCode: "LEAKED_UPPERCASE_VALUE",
};

/** An error with sensitive values in its message, stack, cause and extra properties. */
function sensitiveError(labels: { name?: string; code?: string } = {}): Error {
  const message = `POST ${SENSITIVE.url}?${SENSITIVE.query} to ${SENSITIVE.address} for ${SENSITIVE.recipient} with ${SENSITIVE.header}`;
  const error = new Error(message, { cause: new Error(SENSITIVE.cause) });
  return Object.assign(error, { responseBody: SENSITIVE.property }, labels);
}

describe("exceptions in the logs", () => {
  function expectNothingSensitive(): void {
    const output = logOutput.join("");
    expect(output).not.toBe("");
    for (const value of Object.values(SENSITIVE)) expect(output).not.toContain(value);
    expect(output.toLowerCase()).not.toContain("leaked");
    // No stack trace, so no source paths either.
    expect(output).not.toMatch(/"stack"|\\n\s+at /);
  }

  it("SEC-003 SEC-004 SEC-007 FR-011 an unexpected exception is logged with safe codes only, and the response is unchanged", async () => {
    app.get("/test/throws-sensitive", async () => {
      throw sensitiveError({ code: "ECONNREFUSED" });
    });

    const response = await request("GET", "/test/throws-sensitive");

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: { code: "INTERNAL_ERROR", message: "an unexpected error occurred" },
    });
    const logged = logLines().filter((line) => line.errorCode !== undefined);
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({
      reqId: expect.any(String),
      errorCode: "INTERNAL_ERROR",
      err: { type: "Error", code: "ECONNREFUSED" },
      msg: "unexpected error",
    });
    expectStandardLines("GET", "/test/throws-sensitive", 500);
    expectNothingSensitive();
  });

  it("SEC-004 SEC-007 an error name or code that is not a plain identifier is left out", async () => {
    app.get("/test/throws-labels", async () => {
      throw sensitiveError({ name: SENSITIVE.name, code: SENSITIVE.code });
    });

    await request("GET", "/test/throws-labels");

    expectNothingSensitive();
  });

  it.each([
    ["a string", () => SENSITIVE.recipient],
    ["a plain object", () => ({ detail: SENSITIVE.property, message: SENSITIVE.url })],
  ])("SEC-004 SEC-007 FR-011 throwing %s logs none of its contents", async (_label, thrown) => {
    app.get("/test/throws-other", async () => {
      throw thrown();
    });

    const response = await request("GET", "/test/throws-other");

    expect(response.statusCode).toBe(500);
    expect(response.json().error.code).toBe("INTERNAL_ERROR");
    expect(logLines().map((line) => line.msg)).toContain("unexpected error");
    expectNothingSensitive();
  });

  it("SEC-004 SEC-007 an error raised after the reply was sent is logged safely by Fastify", async () => {
    app.get("/test/throws-late", async (_request, reply) => {
      reply.send({ ok: true });
      throw sensitiveError();
    });

    await request("GET", "/test/throws-late");

    expect(logLines().some((line) => line.err !== undefined)).toBe(true);
    expectNothingSensitive();
  });

  it("SEC-004 SEC-007 a response stream that fails partway is logged safely by Fastify", async () => {
    app.get("/test/stream-fails", (_request, reply) => {
      const body = new Readable({ read() {} });
      body.push("first part");
      setImmediate(() => body.destroy(sensitiveError()));
      reply.send(body);
    });

    // The response is cut off, so the injected request itself may fail.
    await request("GET", "/test/stream-fails").catch(() => undefined);

    expect(logLines().some((line) => line.err !== undefined)).toBe(true);
    expectNothingSensitive();
  });

  // The remaining ways Fastify, or a plugin, passes an error to the logger.
  it.each([
    ["the error alone", (error: Error) => app.log.error(error)],
    ["the error and its message", (error: Error) => app.log.error(error, error.message)],
    ["an err field alone", (error: Error) => app.log.error({ err: error })],
    ["an err field and the error's message", (error: Error) => app.log.error({ err: error }, error.message)],
    ["a request's child logger", (error: Error) => app.log.child({ reqId: "req-x" }).error(error)],
  ])("SEC-004 SEC-007 logging %s writes no exception details", (_label, log) => {
    log(sensitiveError({ code: "ECONNRESET" }));

    expect(logLines()).toHaveLength(1);
    expect(logLines()[0]).toMatchObject({ err: { type: "Error", code: "ECONNRESET" }, msg: "unexpected error" });
    expectNothingSensitive();
  });

  it.each([
    ["an err field", (error: Error, message: string) => app.log.error({ err: error }, message)],
    ["the error itself", (error: Error, message: string) => app.log.error(error, message)],
    ["an error under another field name", (error: Error, message: string) => app.log.error({ failure: error }, message)],
    ["an error as a format argument", (error: Error, message: string) => app.log.error(`${message} %s`, error)],
    ["a format argument beside an err field", (error: Error, message: string) => app.log.error({ err: error }, "failed: %s", message)],
  ])("SEC-004 SEC-007 a separate explicit message is replaced when the entry has %s", (_label, log) => {
    const explicit = "could not reach leaked-explicit-message.example.com";

    log(sensitiveError({ code: "ECONNRESET" }), explicit);

    expect(logLines()).toHaveLength(1);
    expect(logLines()[0]?.msg).toBe("unexpected error");
    expect(logOutput.join("")).toContain("ECONNRESET");
    expectNothingSensitive();
  });

  it.each([
    ["an err field", (error: Error) => ({ err: error })],
    ["an error under another field name", (error: Error) => ({ failure: error })],
  ])("SEC-003 SEC-004 SEC-007 other fields logged beside %s are dropped", async (_label, exception) => {
    app.get("/test/logs-fields", async (request) => {
      request.log.error(
        {
          ...exception(sensitiveError({ code: "ECONNRESET" })),
          authorization: SENSITIVE.header,
          recipient: SENSITIVE.recipient,
          requestBody: { to: { contact: { email: SENSITIVE.recipient } } },
          responseBody: SENSITIVE.property,
          note: SENSITIVE.address,
        },
        "sending failed",
      );
      return {};
    });

    await request("GET", "/test/logs-fields");

    const logged = logLines().filter((line) => line.err !== undefined);
    expect(logged).toHaveLength(1);
    // The whole line: the logger's own fields, the request ID, the safe exception and the fixed message.
    expect(logged[0]).toEqual({
      level: 50,
      time: expect.any(Number),
      pid: expect.any(Number),
      hostname: expect.any(String),
      reqId: expect.any(String),
      err: { type: "Error", code: "ECONNRESET" },
      msg: "unexpected error",
    });
    expectNothingSensitive();
  });

  it("SEC-007 the approved diagnostic fields are kept beside an exception", () => {
    app.log.error({
      err: sensitiveError(),
      errorCode: "INTERNAL_ERROR",
      statusCode: 500,
      responseTime: 12.5,
      req: { method: "GET", url: `/tasks?${SENSITIVE.query}`, headers: { authorization: SENSITIVE.header } },
      res: { statusCode: 500, body: SENSITIVE.property },
    });

    expect(logLines()[0]).toMatchObject({
      err: { type: "Error" },
      errorCode: "INTERNAL_ERROR",
      statusCode: 500,
      responseTime: 12.5,
      req: { method: "GET", url: "/tasks" },
      res: { statusCode: 500 },
      msg: "unexpected error",
    });
    expectNothingSensitive();
  });

  it("SEC-003 SEC-007 an approved field with an unexpected value is dropped", () => {
    app.log.error({
      err: sensitiveError(),
      errorCode: SENSITIVE.keyLikeCode,
      statusCode: SENSITIVE.property,
      responseTime: { value: SENSITIVE.property },
    });

    expect(Object.keys(logLines()[0] ?? {}).sort()).toEqual(["err", "hostname", "level", "msg", "pid", "time"]);
    expectNothingSensitive();
  });

  it.each([
    ["an exception", () => ({ err: sensitiveError() })],
    ["no exception", () => ({})],
  ])("SEC-003 SEC-004 SEC-007 req and res are reduced to safe values, whatever is supplied, on a line with %s", (_label, extra) => {
    const unsafe = { secret: SENSITIVE.property };
    const supplied: [req: unknown, res: unknown][] = [
      [
        { method: "GET", url: "/tasks", headers: { authorization: SENSITIVE.header }, body: unsafe },
        { statusCode: 500, headers: unsafe, body: SENSITIVE.property },
      ],
      [{ method: unsafe, url: unsafe }, { statusCode: unsafe }],
      [{ method: SENSITIVE.upperCaseCode, url: SENSITIVE.recipient }, { statusCode: SENSITIVE.property }],
      [{ method: "GET", url: `https://user:${SENSITIVE.keyLikeCode}@leaked-host.example.com/tasks` }, { statusCode: 5551234567 }],
      [SENSITIVE.property, SENSITIVE.property],
      [null, null],
    ];

    for (const [req, res] of supplied) app.log.error({ ...extra(), req, res });

    const unknown = { method: "unknown", url: "unknown" };
    expect(logLines().map(({ req, res }) => ({ req, res }))).toEqual([
      { req: { method: "GET", url: "/tasks" }, res: { statusCode: 500 } },
      { req: unknown, res: {} },
      { req: unknown, res: {} },
      { req: { method: "GET", url: "/tasks" }, res: {} },
      { req: unknown, res: {} },
      { req: unknown, res: {} },
    ]);
    expectNothingSensitive();
  });

  it("SEC-003 SEC-007 only known gateway error codes are kept", () => {
    const known = ["INVALID_BODY", "STORAGE_WRITE_FAILED", "INTERNAL_ERROR", "CORDIAL_CONFIG_MISSING", "CORDIAL_TIMEOUT"];
    const unknown = [SENSITIVE.upperCaseCode, "INTERNAL_ERROR_2", "internal_error", "toString", ["INTERNAL_ERROR"]];

    for (const errorCode of [...known, ...unknown]) app.log.error({ err: sensitiveError(), errorCode });

    expect(logLines().map((line) => line.errorCode)).toEqual([...known, ...unknown.map(() => undefined)]);
    expectNothingSensitive();
  });

  it.each([
    ["an error whose cause has its own cause", () => new Error(SENSITIVE.url, { cause: sensitiveError() })],
    ["several errors in one", () => new AggregateError([sensitiveError()], SENSITIVE.url)],
    ["an error held in another error's property", () => Object.assign(new Error("x"), { details: { inner: sensitiveError() } })],
    ["an object that contains an error", () => ({ details: { inner: sensitiveError() } })],
  ])("SEC-004 SEC-007 throwing %s logs nothing from the nested exception", async (_label, thrown) => {
    app.get("/test/throws-nested", async () => {
      throw thrown();
    });

    await request("GET", "/test/throws-nested");

    expect(logLines().filter((line) => line.errorCode === "INTERNAL_ERROR")).toHaveLength(1);
    expectNothingSensitive();
  });

  it("SEC-007 a message logged without an exception is kept", () => {
    app.log.info({ outcome: "ok" }, "ordinary message");

    expect(logLines()[0]).toMatchObject({ outcome: "ok", msg: "ordinary message" });
  });

  it.each([
    // Calling Cordial.
    "ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET",
    // Starting the application.
    "EADDRINUSE", "EACCES", "EPERM", "EISDIR",
    // The application's own codes.
    "STORAGE_WRITE_FAILED", "CORDIAL_TIMEOUT",
  ])("SEC-007 the known exception code %s is kept", (code) => {
    app.log.error(sensitiveError({ code }));

    expect(logLines()[0]?.err).toEqual({ type: "Error", code });
    expectNothingSensitive();
  });

  it.each([
    ["an arbitrary uppercase value", "ARBITRARY_SECRET"],
    ["another uppercase value", SENSITIVE.upperCaseCode],
    ["a value that starts like a network code", "ECONNREFUSED_SECRET"],
    ["a lower-case network code", "econnrefused"],
    ["a real code this application does not need", "ERR_INVALID_ARG_TYPE"],
    ["a built-in property name", "constructor"],
  ])("SEC-003 SEC-007 an exception code that is %s is dropped", (_label, code) => {
    app.log.error(sensitiveError({ code }));

    expect(logLines()[0]?.err).toEqual({ type: "Error" });
    expect(logOutput.join("")).not.toContain(code);
    expectNothingSensitive();
  });

  it("SEC-003 SEC-007 an exception code that is not text is dropped", () => {
    app.log.error(Object.assign(new Error("x"), { code: ["ECONNREFUSED", SENSITIVE.property] }));

    expect(logLines()[0]?.err).toEqual({ type: "Error" });
    expectNothingSensitive();
  });

  it("SEC-007 a known exception type is kept and any other name is logged as Error", () => {
    app.log.error(new TypeError("x"));
    app.log.error(new DOMException("x", "TimeoutError"));
    app.log.error(sensitiveError({ name: "LeakedSecretError" }));

    expect(logLines().map((line) => line.err)).toEqual([{ type: "TypeError" }, { type: "TimeoutError" }, { type: "Error" }]);
    expectNothingSensitive();
  });

  it("SEC-003 SEC-007 a code or name that looks like a key, not an error code, is left out", () => {
    app.log.error(sensitiveError({ name: SENSITIVE.keyLikeCode, code: SENSITIVE.keyLikeCode }));

    expect(logLines()[0]?.err).toEqual({ type: "Error" });
    expectNothingSensitive();
  });
});

describe("startup failures (src/server.ts)", () => {
  let originalCwd: string;
  let printed: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    originalCwd = process.cwd();
    // A temporary working directory, so a developer's real .env and task file are never read.
    process.chdir(tmp.dir);
    vi.stubEnv("TASKFLOW_DATA_FILE", undefined);
    vi.resetModules();
    printed = vi.spyOn(console, "error").mockImplementation(() => undefined);
    process.exitCode = undefined;
  });

  afterEach(() => {
    process.exitCode = undefined;
    process.chdir(originalCwd);
    vi.doUnmock("../../src/app.js");
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  /** Runs the entry point with `buildApp` replaced, so no port is opened. */
  async function startWith(buildAppStub: () => Promise<unknown>): Promise<void> {
    vi.doMock("../../src/app.js", () => ({ buildApp: buildAppStub }));
    await import("../../src/server.js");
  }

  /** Checks for exactly one printed line, and exit code 1. */
  function expectOnlyLine(line: string): void {
    expect(printed.mock.calls).toEqual([[line]]);
    expect(process.exitCode).toBe(1);
  }

  const BUILD_STEP = "loading the task data file (TASKFLOW_DATA_FILE, or data/tasks.json) or building the application";

  it("SEC-003 SEC-004 SEC-007 an exception while building the app prints its step, type and code only", async () => {
    await startWith(async () => {
      throw sensitiveError({ code: "EACCES" });
    });

    expectOnlyLine(`Startup failed while ${BUILD_STEP}: Error EACCES`);
  });

  it("SEC-007 a failure to listen is told apart from a failure to build", async () => {
    await startWith(async () => ({
      listen: async () => {
        throw sensitiveError({ code: "EADDRINUSE" });
      },
    }));

    expectOnlyLine("Startup failed while opening port 3000: Error EADDRINUSE");
  });

  it("SEC-004 SEC-007 a thrown value that is not an error prints none of its contents", async () => {
    await startWith(async () => {
      throw SENSITIVE.recipient;
    });

    expectOnlyLine(`Startup failed while ${BUILD_STEP}: unknown`);
  });

  it("SEC-004 SEC-007 FR-011 a corrupt task file stops startup without printing its contents or path", async () => {
    mkdirSync(join(tmp.dir, "data"));
    writeFileSync(join(tmp.dir, "data", "tasks.json"), "leaked-task-title");

    await import("../../src/server.js");

    expectOnlyLine(`Startup failed while ${BUILD_STEP}: SyntaxError`);
  });

  it("SEC-007 an unreadable .env stops startup before the app is built", async () => {
    mkdirSync(join(tmp.dir, ".env"));
    const build = vi.fn(async () => ({ listen: async () => undefined }));

    await startWith(build);

    expect(printed.mock.calls).toEqual([[expect.stringMatching(/^Startup failed while reading \.env: [A-Za-z]*Error( [A-Z][A-Z0-9_]*)?$/)]]);
    expect(process.exitCode).toBe(1);
    expect(build).not.toHaveBeenCalled();
  });

  it("FR-011 FR-013 a normal start without .env prints no error and listens on 127.0.0.1:3000", async () => {
    const listen = vi.fn(async () => undefined);

    await startWith(async () => ({ listen }));

    expect(listen).toHaveBeenCalledExactlyOnceWith({ host: "127.0.0.1", port: 3000 });
    expect(printed).not.toHaveBeenCalled();
    expect(process.exitCode).toBeUndefined();
  });
});

describe("Cordial failures", () => {
  const ENDPOINT = "/api/v1/email/send";
  const FAKE_KEY = "fake-key-for-tests";
  const ENCODED_KEY = Buffer.from(`${FAKE_KEY}:`).toString("base64");
  const REQUEST_TEXT = "private-request-text";
  const RESPONSE_TEXT = "private-response-text";
  // Not valid UTF-8, so decoding to text and back would change these bytes.
  const RAW = Buffer.from([0xff, 0xfe, 0x00, 0xc3, 0x28, 0x80]);

  let stub: CordialStub;
  /** Milliseconds passed to each AbortSignal.timeout call. */
  let limits: number[];
  /** Used instead of the requested limit when set, so that the timeout tests are fast. */
  let shortLimit: number | undefined;

  beforeEach(async () => {
    stub = await startCordialStub();
    configureCordial();
    limits = [];
    shortLimit = undefined;
    const originalTimeout = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, "timeout").mockImplementation((milliseconds) => {
      limits.push(milliseconds);
      return originalTimeout(shortLimit ?? milliseconds);
    });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    await stub.close();
  });

  function configureCordial(url = stub.url): void {
    vi.stubEnv("CORDIAL_URL", `${url}/send`);
    vi.stubEnv("CORDIAL_API_KEY", FAKE_KEY);
  }

  function send() {
    return request("POST", `${ENDPOINT}${QUERY}`, {
      to: { contact: { email: RECIPIENT }, extVars: { fn: REQUEST_TEXT, ln: "last-name", version: "test" } },
      identifyBy: ["email"],
    });
  }

  function respond(status: number, body: string | Buffer, headers: Record<string, string> = { "content-type": "text/plain" }): void {
    stub.replyWith({ kind: "respond", status, headers, body });
  }

  describe("relayed responses", () => {
    it.each([400, 403, 404, 500, 503])("FR-005 FR-008 US3-1 relays a %i unchanged after one call", async (status) => {
      const body = '{ "error" : "from Cordial" }';
      respond(status, body, { "content-type": "application/problem+json" });

      const response = await send();

      expect(response.statusCode).toBe(status);
      expect(response.headers["content-type"]).toBe("application/problem+json");
      expect(response.rawPayload).toEqual(Buffer.from(body));
      expect(stub.requests).toHaveLength(1);
    });

    // If followed, a 302 would become a GET and a 307 would send the same POST again.
    it.each([302, 307])("FR-005 FR-008 SEC-003 relays a %i redirect without following it", async (status) => {
      respond(status, "moved", { "content-type": "text/plain", location: `${stub.url}/elsewhere` });

      const response = await send();

      expect(response.statusCode).toBe(status);
      expect(response.payload).toBe("moved");
      expect(response.headers).not.toHaveProperty("location");
      expect(stub.requests).toHaveLength(1);
    });

    // fetch itself repeats a request that gets a 421, if it is able to send the body again.
    it("FR-004 FR-005 FR-008 relays a 421 without sending the request again", async () => {
      respond(421, "misdirected");

      const response = await send();

      expect(response.statusCode).toBe(421);
      expect(response.payload).toBe("misdirected");
      expect(stub.requests).toHaveLength(1);
    });

    it.each([
      ["an empty success body", 200, ""],
      ["an empty error body", 500, ""],
      ["an HTML error page", 503, "<h1>Unavailable</h1>"],
    ])("FR-005 relays %s as received", async (_label, status, body) => {
      respond(status, body, { "content-type": "text/html" });

      const response = await send();

      expect(response.statusCode).toBe(status);
      expect(response.headers["content-type"]).toBe("text/html");
      expect(response.payload).toBe(body);
    });

    it("FR-005 labels a response without a content type as application/octet-stream", async () => {
      respond(200, RAW, {});

      const response = await send();

      expect(response.headers["content-type"]).toBe("application/octet-stream");
      expect(response.rawPayload).toEqual(RAW);
    });

    // The approved exception to FR-005: Fastify replaces a content type that is present but not valid.
    it("FR-005 SEC-003 SEC-004 labels a malformed content type as application/octet-stream and keeps the status and body", async () => {
      const body = Buffer.concat([Buffer.from(RESPONSE_TEXT), RAW]);
      respond(403, body, { "content-type": `malformed ${FAKE_KEY} ${ENCODED_KEY}` });

      const response = await send();

      expect(response.statusCode).toBe(403);
      expect(response.headers["content-type"]).toBe("application/octet-stream");
      expect(response.rawPayload).toEqual(body);
      expectNothingPrivate(JSON.stringify(response.headers));
      expectNothingPrivate(logOutput.join(""));
    });

    const bodyWith = (key: string, encoded: string) =>
      Buffer.concat([RAW, Buffer.from(`key=${key} header=Basic ${encoded} again=${key}`), RAW]);
    const LEAKING = bodyWith(FAKE_KEY, ENCODED_KEY);
    const REDACTED = bodyWith("[REDACTED]", "[REDACTED]");

    it.each([
      ["a gzip body, decompressed", true, RAW, RAW],
      ["a plain body with only the credential replaced", false, LEAKING, REDACTED],
      ["a gzip body with only the credential replaced", true, LEAKING, REDACTED],
    ])("FR-005 SEC-003 relays %s, with matching headers", async (_label, gzip, body, expected) => {
      respond(200, gzip ? gzipSync(body) : body, {
        "content-type": "application/x-test",
        etag: '"1"',
        ...(gzip && { "content-encoding": "gzip" }),
      });

      const response = await send();

      expect(response.statusCode).toBe(200);
      expect(response.rawPayload).toEqual(expected);
      expect(response.headers["content-type"]).toBe("application/x-test");
      expect(response.headers["content-length"]).toBe(String(expected.length));
      expect(response.headers).not.toHaveProperty("content-encoding");
      expect(response.headers).not.toHaveProperty("etag");
    });
  });

  describe("credential in Cordial's content type", () => {
    it.each([
      ["the key", `text/plain; note=${FAKE_KEY}`, "text/plain; note=REDACTED"],
      ["the encoded credential", `text/plain; note="Basic ${ENCODED_KEY}"`, 'text/plain; note="Basic REDACTED"'],
      ["both, more than once", `text/${FAKE_KEY}; a=${ENCODED_KEY}; b=${FAKE_KEY}`, "text/REDACTED; a=REDACTED; b=REDACTED"],
    ])("SEC-003 FR-005 replaces only %s", async (_label, contentType, expected) => {
      respond(200, "accepted", { "content-type": contentType });

      const response = await send();

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toBe(expected);
      expect(response.payload).toBe("accepted");
      expectNothingPrivate(logOutput.join(""));
    });

    it("FR-005 SEC-003 leaves any other content type exactly as received", async () => {
      const contentType = 'Text/Plain;  Charset="UTF-8"; note=fake-key';
      respond(200, "accepted", { "content-type": contentType });

      expect((await send()).headers["content-type"]).toBe(contentType);
    });
  });

  interface Failure {
    label: string;
    cause: () => unknown;
    status: number;
    code: string;
    outcome: string;
    /** Requests that reach the stub. */
    calls: number;
    /** Cordial's status, if it sent one before the failure. */
    downstreamStatus?: number;
  }

  const unreachable = { status: 502, code: "CORDIAL_UNREACHABLE", outcome: "unreachable" };
  const FAILURES: Failure[] = [
    {
      label: "a 401",
      cause: () => respond(401, `${RESPONSE_TEXT} ${FAKE_KEY} ${ENCODED_KEY}`),
      status: 502,
      code: "CORDIAL_AUTH_FAILED",
      outcome: "auth_failed",
      calls: 1,
      downstreamStatus: 401,
    },
    {
      // The approved exception to FR-005: fetch discards a 407, so its status cannot be relayed or logged.
      label: "a 407",
      cause: () => respond(407, `${RESPONSE_TEXT} ${FAKE_KEY} ${ENCODED_KEY}`),
      ...unreachable,
      calls: 1,
    },
    {
      label: "a refused connection",
      cause: async () => {
        // Nothing listens on the port of a stub that has been closed.
        const closed = await startCordialStub();
        await closed.close();
        configureCordial(closed.url);
      },
      ...unreachable,
      calls: 0,
    },
    {
      label: "a connection dropped before replying",
      cause: () => stub.replyWith({ kind: "drop" }),
      ...unreachable,
      calls: 1,
    },
    {
      label: "a connection dropped partway through the body",
      cause: () => stub.replyWith({ kind: "dropMidBody" }),
      ...unreachable,
      calls: 1,
      downstreamStatus: 200,
    },
    {
      label: "invalid gzip data",
      cause: () => respond(200, RESPONSE_TEXT, { "content-type": "text/plain", "content-encoding": "gzip" }),
      ...unreachable,
      calls: 1,
      downstreamStatus: 200,
    },
    {
      label: "a body that stalls past the limit",
      cause: () => {
        stub.replyWith({ kind: "stall" });
        shortLimit = 200;
      },
      status: 504,
      code: "CORDIAL_TIMEOUT",
      outcome: "timeout",
      calls: 1,
      downstreamStatus: 200,
    },
    {
      label: "missing configuration",
      cause: () => vi.stubEnv("CORDIAL_API_KEY", undefined),
      status: 500,
      code: "CORDIAL_CONFIG_MISSING",
      outcome: "config_missing",
      calls: 0,
    },
  ];

  /** Checks a gateway error or the logs for credentials, submitted values, Cordial's body and addresses. */
  function expectNothingPrivate(text: string): void {
    for (const secret of [FAKE_KEY, ENCODED_KEY, REQUEST_TEXT, RESPONSE_TEXT, RECIPIENT, "127.0.0.1", "partial"]) {
      expect(text).not.toContain(secret);
    }
  }

  describe("gateway errors", () => {
    it.each(FAILURES)(
      "FR-006 FR-008 FR-012 FR-013 SEC-003 SEC-004 US3-2 to US3-6 $label gives $status $code without a retry, and later requests succeed",
      async ({ cause, status, code, calls }) => {
        await cause();

        const response = await send();

        expect(response.json()).toEqual({ error: { code, message: expect.any(String) } });
        expect(response.statusCode).toBe(status);
        expect(response.headers["content-type"]).toContain("application/json");
        expectNothingPrivate(response.payload);
        expect(stub.requests).toHaveLength(calls);
        expect((await request("GET", "/tasks")).statusCode).toBe(200);

        // Cordial works again.
        configureCordial();
        shortLimit = undefined;
        respond(200, "accepted");
        const next = await send();

        expect(next.statusCode).toBe(200);
        expect(next.payload).toBe("accepted");
        // Only one more request, so the failed one was not retried in the meantime either.
        expect(stub.requests).toHaveLength(calls + 1);
      },
    );

    it("FR-007 US3-4 sets a limit of exactly 10 seconds, once per call", async () => {
      await send();

      expect(limits).toEqual([10_000]);
    });

    // The limit is for the complete response, so data that keeps arriving must not extend it.
    it("FR-007 US3-4 a body that keeps trickling past the limit gives 504 CORDIAL_TIMEOUT", async () => {
      let calls = 0;
      const trickling = createServer((_request, response) => {
        calls += 1;
        response.writeHead(200, { "content-type": "text/plain" });
        const timer = setInterval(() => response.write("x"), 20);
        response.on("close", () => clearInterval(timer));
      });
      await new Promise<void>((resolve) => trickling.listen(0, "127.0.0.1", resolve));
      const { port } = trickling.address() as AddressInfo;
      configureCordial(`http://127.0.0.1:${port}`);
      shortLimit = 200;

      try {
        const response = await send();

        expect(response.statusCode).toBe(504);
        expect(response.json().error.code).toBe("CORDIAL_TIMEOUT");
        expect(calls).toBe(1);
      } finally {
        trickling.closeAllConnections();
        await new Promise((resolve) => trickling.close(resolve));
      }
    });
  });

  describe("logs", () => {
    /** Checks every field of the one email entry, and the standard lines of the same request. */
    function expectOneEntry(level: number, fields: Record<string, unknown>, status: number): void {
      expect(logLines().filter((line) => line.outcome !== undefined)).toEqual([
        {
          level,
          time: expect.any(Number),
          pid: expect.any(Number),
          hostname: expect.any(String),
          reqId: logLines()[0]?.reqId,
          durationMs: expect.any(Number),
          msg: expect.any(String),
          ...fields,
        },
      ]);
      // The two standard lines and the entry, so the failure is not logged a second time.
      expect(logLines()).toHaveLength(3);
      expectStandardLines("POST", ENDPOINT, status);
      expectNoCallerDetails();
      expectNothingPrivate(logOutput.join(""));
    }

    const INFO = 30;
    const WARN = 40;

    it.each([
      ["a success", 200, INFO, "success"],
      ["a success other than 200", 202, INFO, "success"],
      ["a redirect", 302, WARN, "downstream_error"],
      ["a relayed 4xx", 403, WARN, "downstream_error"],
      ["a relayed 5xx", 503, WARN, "downstream_error"],
    ])("FR-009 SEC-003 SEC-004 SEC-007 US3-7 logs %s once, with safe fields only", async (_label, status, level, outcome) => {
      respond(status, `${RESPONSE_TEXT} ${FAKE_KEY} ${ENCODED_KEY}`);

      await send();

      expectOneEntry(level, { outcome, downstreamStatus: status }, status);
    });

    it.each(FAILURES)(
      "FR-009 SEC-003 SEC-004 SEC-007 US3-7 logs $label once, with safe fields only",
      async ({ cause, status, code, outcome, downstreamStatus }) => {
        await cause();

        await send();

        expectOneEntry(WARN, { outcome, errorCode: code, ...(downstreamStatus && { downstreamStatus }) }, status);
      },
    );

    it("FR-009 SEC-004 SEC-007 US3-7 an invalid request has its standard lines but no email entry", async () => {
      const response = await request("POST", `${ENDPOINT}${QUERY}`, { to: { contact: { email: RECIPIENT } }, [REQUEST_TEXT]: 1 });

      expect(response.statusCode).toBe(400);
      expect(logLines()).toHaveLength(2);
      expectStandardLines("POST", ENDPOINT, 400);
      expectNoCallerDetails();
      expectNothingPrivate(logOutput.join(""));
    });
  });
});
