import { mkdirSync, rmSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import type { Task } from "../../src/task.js";
import { cleanup, tempDataFile, type TempDataFile } from "./helpers.js";

type App = Awaited<ReturnType<typeof buildApp>>;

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

/** Creates a task through POST /tasks and returns it; fails the test if the create did not succeed. */
async function createTask(title: string): Promise<Task> {
  const response = await app.inject({ method: "POST", url: "/tasks", payload: { title } });
  expect(response.statusCode).toBe(201);
  return response.json<Task>();
}

function listTasks() {
  return app.inject({ method: "GET", url: "/tasks" });
}

/** GET /tasks, asserting 200 and the `{ tasks: [...] }` shape; returns the tasks. */
async function listedTasks(): Promise<Task[]> {
  const response = await listTasks();
  expect(response.statusCode).toBe(200);
  const body = response.json<{ tasks: Task[] }>();
  expect(Object.keys(body)).toEqual(["tasks"]);
  return body.tasks;
}

describe("GET /tasks: contents", () => {
  it("FR-017 US3-1 SC-007 returns 200 { tasks: [] } when no task exists", async () => {
    const response = await listTasks();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ tasks: [] });
  });

  it("FR-014 FR-015 US3-2 returns all three tasks, each with exactly id, title, createdAt and status", async () => {
    const created = [await createTask("A"), await createTask("B"), await createTask("C")];

    const tasks = await listedTasks();

    expect(tasks).toHaveLength(3);
    for (const task of tasks) {
      expect(Object.keys(task).sort()).toEqual(["createdAt", "id", "status", "title"]);
    }
    expect([...tasks].sort((a, b) => a.title.localeCompare(b.title))).toEqual(created);
  });

  it("FR-014 US3-6 returns a task created by one request to a separate request, with the same details", async () => {
    const created = await createTask("Buy groceries");

    expect(await listedTasks()).toEqual([created]);
  });
});

describe("GET /tasks: order", () => {
  it("FR-016 US3-3 SC-009 lists tasks created as A, B, C in the order C, B, A", async () => {
    await createTask("A");
    await createTask("B");
    await createTask("C");

    expect((await listedTasks()).map((task) => task.title)).toEqual(["C", "B", "A"]);
  });

  it("FR-016 US3-4 lists a just-created task first", async () => {
    await createTask("A");
    await createTask("B");
    const latest = await createTask("Just created");

    expect((await listedTasks())[0]).toEqual(latest);
  });
});

describe("GET /tasks: persistence", () => {
  it("FR-019 FR-016 US3-5 SC-005 after closing the app and building it again on the same file, lists the same tasks with the same fields in the same order", async () => {
    await createTask("A");
    await createTask("B");
    await createTask("C");
    const before = await listedTasks();

    await app.close();
    app = await buildApp({ dataFile: tmp.file });

    expect(await listedTasks()).toEqual(before);
    expect(before.map((task) => task.title)).toEqual(["C", "B", "A"]);
  });
});

describe("GET /tasks: failed creates leave the list unchanged", () => {
  it("FR-012 US2-6 after a rejected create, the list equals the list before it", async () => {
    await createTask("Buy groceries");
    const before = await listedTasks();

    const rejected = await app.inject({ method: "POST", url: "/tasks", payload: { title: "" } });

    expect(rejected.statusCode).toBe(400);
    expect(await listedTasks()).toEqual(before);
  });

  it("FR-013 US1-6 SC-006 after a failed write, the task is not in the list", async () => {
    const saved = await createTask("Buy groceries");
    // Replace the data file with a directory of the same name, so the next write fails.
    rmSync(tmp.file);
    mkdirSync(tmp.file);

    const failed = await app.inject({ method: "POST", url: "/tasks", payload: { title: "Lost task" } });

    expect(failed.statusCode).toBe(500);
    expect(failed.json()).toEqual({ error: { code: "STORAGE_WRITE_FAILED", message: expect.any(String) } });
    expect(await listedTasks()).toEqual([saved]);
  });
});

describe("unsupported operations", () => {
  it.each([
    ["DELETE", "/tasks"],
    ["PUT", "/tasks/123"],
    ["PATCH", "/tasks"],
  ] as const)(
    "FR-020 SC-008 %s %s returns Fastify's default 404 and leaves the list unchanged",
    async (method, url) => {
      await createTask("Buy groceries");
      await createTask("Call the bank");
      const before = await listedTasks();

      const response = await app.inject({ method, url, payload: { title: "Changed" } });

      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({
        message: `Route ${method}:${url} not found`,
        error: "Not Found",
        statusCode: 404,
      });
      expect(await listedTasks()).toEqual(before);
    },
  );
});
