import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { startCordialStub, type CordialStub } from "./cordial-stub.js";
import { cleanup, tempDataFile, type TempDataFile } from "./helpers.js";

type App = Awaited<ReturnType<typeof buildApp>>;

const ENDPOINT = "/api/v1/email/send";
const CORDIAL_PATH = "/v2/automationtemplates/test_template/send";
const FAKE_KEY = "fake-key-for-tests";
const ENCODED_KEY = Buffer.from(`${FAKE_KEY}:`).toString("base64");

let tmp: TempDataFile;
let stub: CordialStub;
let app: App;

beforeEach(async () => {
  tmp = tempDataFile();
  stub = await startCordialStub();
  vi.stubEnv("CORDIAL_URL", stub.url + CORDIAL_PATH);
  vi.stubEnv("CORDIAL_API_KEY", FAKE_KEY);
  app = await buildApp({ dataFile: tmp.file });
});

afterEach(async () => {
  await app.close();
  await stub.close();
  vi.unstubAllEnvs();
  cleanup(tmp.dir);
});

/** The owner's sample payload with a reserved address. */
function validPayload(extVars: Partial<Record<"fn" | "ln" | "version", string>> = {}) {
  return {
    to: {
      contact: { email: "recipient@example.com" },
      extVars: { fn: "first-name", ln: "last-name", version: "test", ...extVars },
    },
    identifyBy: ["email"],
  };
}

function send(payload: object, headers: Record<string, string> = {}) {
  return app.inject({ method: "POST", url: ENDPOINT, payload, headers });
}

describe("forwarding a valid request", () => {
  it("FR-001 FR-004 SEC-005 US1-1 makes exactly one authenticated POST to the configured URL", async () => {
    await send(validPayload());

    expect(stub.requests).toHaveLength(1);
    expect(stub.requests[0]?.method).toBe("POST");
    expect(stub.requests[0]?.url).toBe(CORDIAL_PATH);
    expect(stub.requests[0]?.headers.authorization).toBe(`Basic ${ENCODED_KEY}`);
    expect(stub.requests[0]?.headers["content-type"]).toBe("application/json");
  });

  it.each([
    ["the sample payload", validPayload()],
    ["an empty ln", validPayload({ ln: "" })],
    ["accented and non-Latin characters", validPayload({ fn: "Zoë Åsa", ln: "名前 🙂" })],
    ["surrounding spaces", validPayload({ fn: "  first  ", ln: "\tlast\n" })],
    ["text that looks like other types", validPayload({ fn: "5", ln: "null", version: "true" })],
  ])("FR-004 US1-2 forwards %s unchanged", async (_label, payload) => {
    const response = await send(payload);

    expect(response.statusCode).toBe(200);
    expect(stub.requests).toHaveLength(1);
    expect(JSON.parse(stub.requests[0]?.body.toString("utf8") ?? "")).toEqual(payload);
  });

  it("FR-004 sends exactly the bytes of the JSON payload, with a matching Content-Length", async () => {
    // Characters of two, three and four bytes, so a length counted in characters would be wrong.
    const text = JSON.stringify(validPayload({ fn: "Zoë", ln: "名前 🙂" }));

    await app.inject({ method: "POST", url: ENDPOINT, payload: text, headers: { "content-type": "application/json" } });

    expect(stub.requests).toHaveLength(1);
    expect(stub.requests[0]?.body).toEqual(Buffer.from(text));
    expect(stub.requests[0]?.headers["content-type"]).toBe("application/json");
    expect(stub.requests[0]?.headers["content-length"]).toBe(String(Buffer.byteLength(text)));
    expect(stub.requests[0]?.headers).not.toHaveProperty("transfer-encoding");
  });

  it("FR-004 SEC-003 does not pass the caller's own headers on to Cordial", async () => {
    await send(validPayload(), { authorization: "Basic Y2FsbGVyOg==", cookie: "session=caller", "x-caller": "caller" });

    expect(stub.requests[0]?.headers.authorization).toBe(`Basic ${ENCODED_KEY}`);
    expect(stub.requests[0]?.headers).not.toHaveProperty("cookie");
    expect(stub.requests[0]?.headers).not.toHaveProperty("x-caller");
  });
});

describe("relaying Cordial's response", () => {
  it.each([
    ["JSON", 200, "application/json", '{ "success" : true, "id": "abc" }'],
    ["JSON with a charset", 202, "application/json; charset=utf-8", '{"queued":"é"}'],
    ["plain text", 201, "text/plain", "accepted"],
  ])("FR-005 US1-3 relays %s with its status, content type and exact body", async (_label, status, contentType, body) => {
    stub.replyWith({ kind: "respond", status, headers: { "content-type": contentType }, body });

    const response = await send(validPayload());

    expect(response.statusCode).toBe(status);
    expect(response.headers["content-type"]).toBe(contentType);
    expect(response.rawPayload).toEqual(Buffer.from(body));
  });

  it("FR-005 SEC-003 relays no other Cordial header", async () => {
    stub.replyWith({
      kind: "respond",
      status: 200,
      headers: { "content-type": "application/json", "set-cookie": "a=b", etag: '"1"', "x-cordial": "internal" },
      body: "{}",
    });

    const response = await send(validPayload());

    expect(response.statusCode).toBe(200);
    for (const name of ["set-cookie", "etag", "x-cordial", "authorization"]) {
      expect(response.headers).not.toHaveProperty(name);
    }
  });
});

describe("rejecting an invalid request", () => {
  /** The sample payload with one change made to a fresh copy. */
  function changed(change: (payload: any) => void): object {
    const payload = validPayload();
    change(payload);
    return payload;
  }

  /** Checks for a 400 in the application's error shape with this exact message, and that Cordial was not called. */
  function expectRejected(response: Awaited<ReturnType<typeof send>>, message: string): void {
    expect(response.json()).toEqual({ error: { code: "INVALID_BODY", message } });
    expect(response.statusCode).toBe(400);
    expect(stub.requests).toHaveLength(0);
  }

  it.each([
    ["to", changed((p) => delete p.to)],
    ["to.contact", changed((p) => delete p.to.contact)],
    ["to.contact.email", changed((p) => delete p.to.contact.email)],
    ["to.extVars", changed((p) => delete p.to.extVars)],
    ["to.extVars.fn", changed((p) => delete p.to.extVars.fn)],
    ["to.extVars.ln", changed((p) => delete p.to.extVars.ln)],
    ["to.extVars.version", changed((p) => delete p.to.extVars.version)],
    ["identifyBy", changed((p) => delete p.identifyBy)],
  ])("FR-002 FR-003 US2-1 rejects a request without %s", async (field, payload) => {
    expectRejected(await send(payload), `${field} is required`);
  });

  it.each([
    ["cc", changed((p) => (p.cc = "submitted-value"))],
    ["identifyByExtra", changed((p) => (p.identifyByExtra = ["email"]))],
    ["identifyBy2", changed((p) => (p.identifyBy2 = "submitted-value"))],
    ["to.bcc", changed((p) => (p.to.bcc = "submitted-value"))],
    ["to.contact.phone", changed((p) => (p.to.contact.phone = "submitted-value"))],
    ["to.extVars.extra", changed((p) => (p.to.extVars.extra = "submitted-value"))],
  ])("FR-002 FR-003 SEC-004 US2-2 rejects the unknown field %s instead of removing it", async (field, payload) => {
    expectRejected(await send(payload), `${field} is not allowed`);
  });

  it.each([
    ["a number for fn", changed((p) => (p.to.extVars.fn = 5)), "to.extVars.fn must be text"],
    ["true for ln", changed((p) => (p.to.extVars.ln = true)), "to.extVars.ln must be text"],
    ["null for version", changed((p) => (p.to.extVars.version = null)), "to.extVars.version must be text"],
    ["a list for fn", changed((p) => (p.to.extVars.fn = ["first-name"])), "to.extVars.fn must be text"],
    ["a number for email", changed((p) => (p.to.contact.email = 5)), "to.contact.email must be text"],
    ["text for to", changed((p) => (p.to = "submitted-value")), "to must be an object"],
    ["null for to.contact", changed((p) => (p.to.contact = null)), "to.contact must be an object"],
    ["a list for to.extVars", changed((p) => (p.to.extVars = [])), "to.extVars must be an object"],
    ["a list as the body", [validPayload()], "request body must be a JSON object"],
  ])("FR-002 FR-003 SEC-004 US2-3 rejects %s instead of converting it", async (_label, payload, message) => {
    expectRejected(await send(payload), message);
  });

  it.each([
    ["the text email", "email"],
    ["an empty list", []],
    ["another identifier", ["phone"]],
    ["email twice", ["email", "email"]],
    ["email and another identifier", ["email", "phone"]],
    ["different capitals", ["Email"]],
    ["a number in the list", [5]],
    ["null", null],
  ])("FR-002 FR-003 US2-4 rejects %s for identifyBy", async (_label, identifyBy) => {
    expectRejected(await send({ ...validPayload(), identifyBy }), 'identifyBy must be exactly ["email"]');
  });

  it.each([
    ["text without an @", "submitted-value"],
    ["an empty address", ""],
    ["an address with spaces around it", " recipient@example.com "],
    ["two addresses", "recipient@example.com,other@example.com"],
    ["the unedited Swagger placeholder", "[RECIPIENT_EMAIL]"],
  ])("FR-002 FR-003 SEC-004 US2-1 rejects %s as the email", async (_label, email) => {
    expectRejected(
      await send(changed((p) => (p.to.contact.email = email))),
      "to.contact.email must be a valid email address",
    );
  });

  it("FR-010 US2-4 rejects the Swagger example until its placeholder is replaced", async () => {
    const { paths } = (await app.inject({ method: "GET", url: "/docs/json" })).json();
    const { example } = paths[ENDPOINT].post.requestBody.content["application/json"];

    expectRejected(await send(example), "to.contact.email must be a valid email address");
  });

  it("FR-003 FR-013 an invalid request gets the 400 even when Cordial is not configured", async () => {
    vi.stubEnv("CORDIAL_URL", undefined);
    vi.stubEnv("CORDIAL_API_KEY", undefined);

    expectRejected(await send(changed((p) => delete p.identifyBy)), "identifyBy is required");
  });

  it.each([
    ["the JSON value null", { payload: "null", headers: { "content-type": "application/json" } }],
    ["no body at all", {}],
    ["plain text", { payload: "submitted-value", headers: { "content-type": "text/plain" } }],
  ])("FR-003 SEC-004 US2-5 rejects %s", async (_label, request) => {
    expectRejected(await app.inject({ method: "POST", url: ENDPOINT, ...request }), "request body must be a JSON object");
  });

  // Existing behaviour: Fastify's own parsing errors, shaped by the shared error handler (research.md R-2).
  it.each([
    ["malformed JSON", 400, "application/json", '{"to": submitted-value'],
    ["an empty JSON body", 400, "application/json", ""],
    ["an unsupported content type", 415, "application/xml", "<to>submitted-value</to>"],
    ["a body over 1 MiB", 413, "application/json", JSON.stringify(validPayload({ fn: "submitted-value".repeat(80_000) }))],
  ])("FR-003 SEC-004 US2-5 US2-6 rejects %s with %i INVALID_BODY without calling Cordial", async (_label, status, contentType, payload) => {
    const response = await app.inject({ method: "POST", url: ENDPOINT, payload, headers: { "content-type": contentType } });

    expect(response.statusCode).toBe(status);
    expect(response.json()).toEqual({ error: { code: "INVALID_BODY", message: expect.any(String) } });
    expect(response.payload).not.toContain("submitted-value");
    expect(stub.requests).toHaveLength(0);
  });

  it("FR-004 a valid request is still forwarded after an invalid one", async () => {
    await send(changed((p) => delete p.to));
    const response = await send(validPayload());

    expect(response.statusCode).toBe(200);
    expect(stub.requests).toHaveLength(1);
  });
});

describe("Swagger documentation", () => {
  async function documentation() {
    const response = await app.inject({ method: "GET", url: "/docs/json" });
    expect(response.statusCode).toBe(200);
    return { text: response.payload, document: response.json() };
  }

  it("FR-010 FR-011 US1-4 lists the email endpoint beside both task operations", async () => {
    const { document } = await documentation();

    expect(Object.keys(document.paths).sort()).toEqual([ENDPOINT, "/tasks"]);
    expect(Object.keys(document.paths[ENDPOINT])).toEqual(["post"]);
    expect(document.paths["/tasks"].post.operationId).toBe("createTask");
    expect(document.paths["/tasks"].get.operationId).toBe("listTasks");
    expect(document.info.title).toBe("TaskFlow API");
  });

  it("FR-010 SEC-006 US1-4 shows the sample payload with the recipient placeholder", async () => {
    const { document } = await documentation();
    const content = document.paths[ENDPOINT].post.requestBody.content["application/json"];

    expect(content.example).toEqual({
      to: {
        contact: { email: "[RECIPIENT_EMAIL]" },
        extVars: { fn: "first-name", ln: "last-name", version: "test" },
      },
      identifyBy: ["email"],
    });
    expect(content.schema.required).toEqual(["to", "identifyBy"]);
    expect(content.schema.additionalProperties).toBe(false);
  });

  it("FR-010 US1-4 describes every gateway error and the relayed response", async () => {
    const { document } = await documentation();

    expect(Object.keys(document.paths[ENDPOINT].post.responses).sort()).toEqual([
      "400", "413", "415", "500", "502", "504", "default",
    ]);
  });

  it("SEC-001 SEC-003 US1-4 has no credential field and contains neither the key nor the configured URL", async () => {
    const { text, document } = await documentation();

    expect(document.components).not.toHaveProperty("securitySchemes");
    expect(document).not.toHaveProperty("security");
    expect(document.paths[ENDPOINT].post).not.toHaveProperty("security");
    for (const secret of [FAKE_KEY, ENCODED_KEY, stub.url, CORDIAL_PATH, "cordial.io"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("FR-010 the Swagger page is still served at /docs", async () => {
    const response = await app.inject({ method: "GET", url: "/docs/" });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("text/html");
  });
});
