import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import type { Task } from "../../src/task.js";
import { cleanup, readBytes, tempDataFile, type TempDataFile } from "./helpers.js";

type App = Awaited<ReturnType<typeof buildApp>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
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

function postTask(body: unknown) {
  return app.inject({ method: "POST", url: "/tasks", payload: body as object });
}

function savedTasks(): Task[] {
  return JSON.parse(readFileSync(tmp.file, "utf8")) as Task[];
}

describe("POST /tasks: success", () => {
  it("FR-001 FR-006 FR-007 FR-008 FR-010 US1-1 SC-001 returns 201 with a UUID id, the title, an ISO createdAt, status Pending and no other property", async () => {
    const response = await postTask({ title: "Buy groceries" });

    expect(response.statusCode).toBe(201);
    const task = response.json<Task>();
    expect(Object.keys(task).sort()).toEqual(["createdAt", "id", "status", "title"]);
    expect(task.id).toMatch(UUID);
    expect(task.title).toBe("Buy groceries");
    expect(task.createdAt).toBe(new Date(task.createdAt).toISOString());
    expect(task.status).toBe("Pending");
  });

  it("FR-002 US1-2 stores and returns the trimmed title Call the bank for '  Call the bank  '", async () => {
    const response = await postTask({ title: "  Call the bank  " });

    expect(response.statusCode).toBe(201);
    expect(response.json<Task>().title).toBe("Call the bank");
    expect(savedTasks().map((task) => task.title)).toEqual(["Call the bank"]);
  });

  it("FR-004 US1-4 SC-003 accepts a 200-character title", async () => {
    const title = "a".repeat(200);

    const response = await postTask({ title });

    expect(response.statusCode).toBe(201);
    expect(response.json<Task>().title).toBe(title);
  });

  it("FR-018 saves the created task: after 201 the data file parses to an array containing the returned task", async () => {
    const response = await postTask({ title: "Buy groceries" });

    expect(response.statusCode).toBe(201);
    expect(savedTasks()).toContainEqual(response.json<Task>());
  });
});

describe("POST /tasks: duplicate title", () => {
  it("FR-005 US1-3 SC-010 rejects 'Buy groceries' and '  Buy groceries  ' with 409 TITLE_ALREADY_EXISTS and leaves the file unchanged; 'buy groceries' is accepted", async () => {
    expect((await postTask({ title: "Buy groceries" })).statusCode).toBe(201);
    const before = readBytes(tmp.file);

    for (const title of ["Buy groceries", "  Buy groceries  "]) {
      const response = await postTask({ title });

      expect(response.statusCode).toBe(409);
      expect(response.json()).toEqual({
        error: { code: "TITLE_ALREADY_EXISTS", message: expect.stringMatching(/already exists/) },
      });
      expect(readBytes(tmp.file)).toEqual(before);
    }

    expect((await postTask({ title: "buy groceries" })).statusCode).toBe(201);
  });
});

describe("POST /tasks: server-set and other unsupported fields", () => {
  it.each(["id", "createdAt", "status", "priority"])(
    "FR-009 FR-021 US1-5 rejects a body with %s with 400 UNSUPPORTED_FIELD and the file still contains []",
    async (field) => {
      const response = await postTask({ title: "Buy groceries", [field]: "client value" });

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({
        error: {
          code: "UNSUPPORTED_FIELD",
          message: `unsupported field(s): ${field}; only "title" is allowed`,
        },
      });
      expect(readBytes(tmp.file)).toEqual(EMPTY_ARRAY);
    },
  );
});

describe("POST /tasks: storage failure", () => {
  it("FR-013 US1-6 SC-006 returns 500 STORAGE_WRITE_FAILED, never 201, when the data file cannot be written", async () => {
    // After startup, replace the data file with a directory of the same name, so the write fails.
    rmSync(tmp.file);
    mkdirSync(tmp.file);

    const response = await postTask({ title: "Buy groceries" });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: { code: "STORAGE_WRITE_FAILED", message: expect.any(String) },
    });
  });
});

describe("POST /tasks: concurrent requests", () => {
  it("FR-022 US1-7 of two concurrent 'Write report' creates exactly one returns 201 and one 409, and the file has one such task", async () => {
    const responses = await Promise.all([
      postTask({ title: "Write report" }),
      postTask({ title: "Write report" }),
    ]);

    expect(responses.map((response) => response.statusCode).sort()).toEqual([201, 409]);
    expect(savedTasks().filter((task) => task.title === "Write report")).toHaveLength(1);
  });

  it("FR-022 FR-006 US1-8 SC-004 ten concurrent creates with different titles all return 201, and the file has ten tasks with distinct ids", async () => {
    const titles = Array.from({ length: 10 }, (_, index) => `Task ${index + 1}`);

    const responses = await Promise.all(titles.map((title) => postTask({ title })));

    expect(responses.map((response) => response.statusCode)).toEqual(Array(10).fill(201));
    const saved = savedTasks();
    expect(saved).toHaveLength(10);
    expect(new Set(saved.map((task) => task.id)).size).toBe(10);
    expect(saved.map((task) => task.title).sort()).toEqual([...titles].sort());
  });
});
