import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LightMyRequestResponse } from "fastify";
import { buildApp } from "../../src/app.js";
import { cleanup, readBytes, tempDataFile, type TempDataFile } from "./helpers.js";

type App = Awaited<ReturnType<typeof buildApp>>;

const EMPTY_ARRAY = Buffer.from("[]");

let tmp: TempDataFile;
let app: App;

beforeEach(async () => {
  tmp = tempDataFile();
  app = await buildApp({ dataFile: tmp.file });
});

afterEach(async () => {
  await app.close();
  cleanup(tmp.dir);
});

/** Sends a raw request body with the given content type, so any JSON value can be the body. */
function postRaw(payload: string, contentType: string) {
  return app.inject({ method: "POST", url: "/tasks", payload, headers: { "content-type": contentType } });
}

function postJson(value: unknown) {
  return postRaw(JSON.stringify(value), "application/json");
}

/**
 * Status, the `{ error: { code, message } }` shape, the code and the message (SC-002, FR-011), and
 * FR-012 US2-6: the file still contains [] and the list is still empty. Pass a string for the app's own
 * messages (exact match) and a RegExp for Fastify's, whose wording may change between versions.
 */
async function expectRejected(
  response: LightMyRequestResponse,
  statusCode: number,
  code: string,
  message: string | RegExp,
) {
  expect(response.statusCode).toBe(statusCode);
  expect(response.json()).toEqual({
    error: { code, message: typeof message === "string" ? message : expect.stringMatching(message) },
  });
  expect(readBytes(tmp.file)).toEqual(EMPTY_ARRAY);
  expect((await app.inject({ method: "GET", url: "/tasks" })).json()).toEqual({ tasks: [] });
}

describe("POST /tasks: invalid title (each T019 case through HTTP)", () => {
  it("SC-002 FR-003 FR-011 US2-1 FR-012 US2-6 a body with no title property returns 400 TITLE_REQUIRED and saves nothing", async () => {
    await expectRejected(await postJson({}), 400, "TITLE_REQUIRED", "title is required");
  });

  it.each([
    ["an empty title", ""],
    ["a whitespace-only title", "   "],
  ])("SC-002 FR-003 US2-2 FR-012 US2-6 %s returns 400 TITLE_REQUIRED and saves nothing", async (_label, title) => {
    await expectRejected(await postJson({ title }), 400, "TITLE_REQUIRED", "title is required");
  });

  it.each([
    ["201 characters after trimming", `  ${"a".repeat(201)}  `],
    ["101 emoji (.length 202)", "😀".repeat(101)],
  ])("SC-002 FR-004 FR-011 US2-3 SC-003 FR-012 US2-6 a title of %s returns 400 TITLE_TOO_LONG and saves nothing", async (_label, title) => {
    await expectRejected(await postJson({ title }), 400, "TITLE_TOO_LONG", "title must be 200 characters or fewer");
  });

  it.each([
    ["a number", 42],
    ["an array", ["Buy groceries"]],
    ["null", null],
  ])("SC-002 FR-003 US2-4 FR-012 US2-6 %s as the title returns 400 TITLE_NOT_TEXT and saves nothing", async (_label, title) => {
    await expectRejected(await postJson({ title }), 400, "TITLE_NOT_TEXT", "title must be text");
  });
});

describe("POST /tasks: body is not a JSON object", () => {
  it.each([
    ["null", "null"],
    ["an array", "[]"],
    ["a string", '"x"'],
    ["a number", "42"],
  ])("SC-002 FR-011 US2-5 FR-012 US2-6 a JSON body that is %s returns 400 INVALID_BODY and saves nothing", async (_label, payload) => {
    await expectRejected(
      await postRaw(payload, "application/json"),
      400,
      "INVALID_BODY",
      "request body must be a JSON object",
    );
  });

  it("SC-002 FR-011 US2-5 FR-012 US2-6 a request with no body at all (undefined) returns 400 INVALID_BODY and saves nothing", async () => {
    await expectRejected(
      await app.inject({ method: "POST", url: "/tasks" }),
      400,
      "INVALID_BODY",
      "request body must be a JSON object",
    );
  });
});

describe("POST /tasks: unsupported fields", () => {
  it("SC-002 FR-021 US2-7 FR-012 US2-6 { title: \"ok\", priority: 1 } returns 400 UNSUPPORTED_FIELD and saves nothing", async () => {
    await expectRejected(
      await postJson({ title: "ok", priority: 1 }),
      400,
      "UNSUPPORTED_FIELD",
      'unsupported field(s): priority; only "title" is allowed',
    );
  });

  it("SC-002 FR-021 FR-012 US2-6 { priority: 1 } returns 400 UNSUPPORTED_FIELD, not TITLE_REQUIRED, and saves nothing", async () => {
    await expectRejected(
      await postJson({ priority: 1 }),
      400,
      "UNSUPPORTED_FIELD",
      'unsupported field(s): priority; only "title" is allowed',
    );
  });
});

describe("POST /tasks: requests Fastify rejects before the route (PQ-3)", () => {
  it("FR-011 US2-5 PQ-3 FR-012 US2-6 malformed JSON {bad returns 400 INVALID_BODY and saves nothing", async () => {
    await expectRejected(await postRaw("{bad", "application/json"), 400, "INVALID_BODY", /body.*not valid JSON/i);
  });

  it("FR-011 US2-5 PQ-3 FR-012 US2-6 an empty body with content-type application/json returns 400 INVALID_BODY and saves nothing", async () => {
    await expectRejected(await postRaw("", "application/json"), 400, "INVALID_BODY", /body.*cannot be empty/i);
  });

  it("FR-011 PQ-3 FR-012 US2-6 content-type application/xml returns 415 INVALID_BODY (Fastify's status kept) and saves nothing", async () => {
    await expectRejected(
      await postRaw("<task><title>Buy groceries</title></task>", "application/xml"),
      415,
      "INVALID_BODY",
      "content-type must be application/json",
    );
  });

  it("FR-011 PQ-3 FR-012 US2-6 a JSON body over Fastify's default 1 MiB limit returns 413 INVALID_BODY and saves nothing", async () => {
    const payload = JSON.stringify({ title: "a".repeat(1024 * 1024) });

    await expectRejected(await postRaw(payload, "application/json"), 413, "INVALID_BODY", /body.*too large/i);
  });
});
