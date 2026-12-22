import { describe, expect, it } from "vitest";
import { newTask, validateCreateTaskBody, validateStoredTasks } from "../../src/task.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

describe("newTask", () => {
  it("FR-006 FR-007 FR-008 returns exactly id, title, createdAt and status, with a UUID id, an ISO createdAt and status Pending", () => {
    const task = newTask("x");

    expect(Object.keys(task).sort()).toEqual(["createdAt", "id", "status", "title"]);
    expect(task.id).toMatch(UUID);
    expect(task.title).toBe("x");
    expect(task.createdAt).toMatch(ISO_TIMESTAMP);
    expect(task.status).toBe("Pending");
  });

  it("FR-006 gives a different id on each call", () => {
    expect(newTask("x").id).not.toBe(newTask("x").id);
  });
});

describe("validateCreateTaskBody", () => {
  it("FR-002 trims the title", () => {
    expect(validateCreateTaskBody({ title: "  a  " })).toEqual({ ok: true, title: "a" });
  });

  it("FR-004 US1-4 accepts a 200-character title", () => {
    const title = "a".repeat(200);

    expect(validateCreateTaskBody({ title })).toEqual({ ok: true, title });
  });

  it("FR-004 US1-4 accepts an untrimmed title longer than 200 characters that trims to 200", () => {
    const trimmed = "a".repeat(200);

    expect(validateCreateTaskBody({ title: `  ${trimmed}  ` })).toEqual({ ok: true, title: trimmed });
  });

  it.each(["id", "createdAt", "status"])(
    "FR-009 FR-021 US1-5 rejects a client-supplied %s next to a valid title with UNSUPPORTED_FIELD naming the field",
    (field) => {
      const body = { title: "Buy groceries", [field]: "client value" };

      expect(validateCreateTaskBody(body)).toEqual({
        ok: false,
        code: "UNSUPPORTED_FIELD",
        message: expect.stringMatching(new RegExp(`\\b${field}\\b`)),
      });
    },
  );
});

describe("validateCreateTaskBody: remaining checks", () => {
  it("FR-003 FR-011 US2-1 rejects a body with no title property with TITLE_REQUIRED", () => {
    expect(validateCreateTaskBody({})).toEqual({
      ok: false,
      code: "TITLE_REQUIRED",
      message: "title is required",
    });
  });

  it.each([
    ["an empty title", ""],
    ["a whitespace-only title", "   "],
  ])("FR-003 US2-2 rejects %s with TITLE_REQUIRED", (_label, title) => {
    expect(validateCreateTaskBody({ title })).toEqual({
      ok: false,
      code: "TITLE_REQUIRED",
      message: "title is required",
    });
  });

  it("FR-004 FR-011 US2-3 SC-003 rejects a title of 201 characters after trimming with TITLE_TOO_LONG", () => {
    expect(validateCreateTaskBody({ title: `  ${"a".repeat(201)}  ` })).toEqual({
      ok: false,
      code: "TITLE_TOO_LONG",
      message: "title must be 200 characters or fewer",
    });
  });

  it("FR-004 counts length as .length: 100 emoji (.length 200) are accepted", () => {
    const title = "😀".repeat(100);

    expect(validateCreateTaskBody({ title })).toEqual({ ok: true, title });
  });

  it("FR-004 counts length as .length: 101 emoji (.length 202) are rejected with TITLE_TOO_LONG", () => {
    expect(validateCreateTaskBody({ title: "😀".repeat(101) })).toEqual({
      ok: false,
      code: "TITLE_TOO_LONG",
      message: "title must be 200 characters or fewer",
    });
  });

  it.each([
    ["a number", 42],
    ["an array", ["Buy groceries"]],
    ["null", null],
  ])("FR-003 US2-4 rejects %s as the title with TITLE_NOT_TEXT", (_label, title) => {
    expect(validateCreateTaskBody({ title })).toEqual({
      ok: false,
      code: "TITLE_NOT_TEXT",
      message: "title must be text",
    });
  });

  it.each([
    ["null", null],
    ["an array", []],
    ["a string", "x"],
    ["a number", 42],
    ["undefined", undefined],
  ])("FR-011 US2-5 rejects %s as the body with INVALID_BODY", (_label, body) => {
    expect(validateCreateTaskBody(body)).toEqual({
      ok: false,
      code: "INVALID_BODY",
      message: "request body must be a JSON object",
    });
  });

  it("FR-021 US2-7 rejects { title: \"ok\", priority: 1 } with UNSUPPORTED_FIELD naming priority", () => {
    expect(validateCreateTaskBody({ title: "ok", priority: 1 })).toEqual({
      ok: false,
      code: "UNSUPPORTED_FIELD",
      message: expect.stringMatching(/\bpriority\b/),
    });
  });

  it("FR-021 checks unsupported fields before the title (R-4): { priority: 1 } gives UNSUPPORTED_FIELD, not TITLE_REQUIRED", () => {
    expect(validateCreateTaskBody({ priority: 1 })).toEqual({
      ok: false,
      code: "UNSUPPORTED_FIELD",
      message: expect.stringMatching(/\bpriority\b/),
    });
  });
});

describe("validateStoredTasks", () => {
  // Letters, not digits, in ids and titles, so the only number in an error message is the index.
  const storedTask = (name: string) => ({
    id: `id-${name}`,
    title: `Task ${name}`,
    createdAt: "2026-12-21T10:15:30.123Z",
    status: "Pending",
  });
  const valid = storedTask("a");

  /** Rejection means throwing (research.md R-7). Checks the function exists, so a missing one fails. */
  function expectRejected(value: unknown) {
    expect(validateStoredTasks).toBeTypeOf("function");
    expect(() => validateStoredTasks(value)).toThrow();
  }

  it("FR-025 accepts an empty array", () => {
    expect(validateStoredTasks([])).toEqual([]);
  });

  it("FR-025 accepts a valid array and returns it", () => {
    const tasks = [storedTask("a"), storedTask("b")];

    expect(validateStoredTasks(tasks)).toEqual(tasks);
  });

  it("FR-025 rule 7 accepts titles that differ only in case", () => {
    const tasks = [{ ...storedTask("a"), title: "Buy groceries" }, { ...storedTask("b"), title: "buy groceries" }];

    expect(validateStoredTasks(tasks)).toEqual(tasks);
  });

  it.each([
    ["an object", {}],
    ["null", null],
    ["a string", "[]"],
    ["a number", 42],
  ])("FR-024 FR-025 rejects a root that is %s, not an array", (_label, value) => {
    expectRejected(value);
  });

  it.each([
    ["null", null],
    ["a string", "Task a"],
    ["a number", 42],
    ["an array", [valid]],
  ])("FR-025 rule 1 rejects an entry that is %s, not an object", (_label, entry) => {
    expectRejected([entry]);
  });

  it.each(["id", "title", "createdAt", "status"])("FR-025 rule 1 rejects an entry missing %s", (property) => {
    const { [property as keyof typeof valid]: _removed, ...entry } = valid;

    expectRejected([entry]);
  });

  it("FR-025 rule 1 rejects an entry with an extra property", () => {
    expectRejected([{ ...valid, priority: "high" }]);
  });

  it.each([
    ["an empty id", ""],
    ["a non-string id", 42],
  ])("FR-025 rule 2 rejects %s", (_label, id) => {
    expectRejected([{ ...valid, id }]);
  });

  it.each([
    ["a title with leading whitespace", " Task a"],
    ["a title with trailing whitespace", "Task a "],
    ["an empty title", ""],
    ["a 201-character title", "a".repeat(201)],
    ["a non-string title", 42],
  ])("FR-025 rule 3 rejects %s", (_label, title) => {
    expectRejected([{ ...valid, title }]);
  });

  it.each([
    ["without milliseconds", "2026-12-21T10:15:30Z"],
    ["a date only", "2026-12-21"],
    ["a number", 1797883987990],
  ])("FR-025 rule 4 rejects a createdAt not in the form YYYY-MM-DDTHH:mm:ss.sssZ: %s", (_label, createdAt) => {
    expectRejected([{ ...valid, createdAt }]);
  });

  it("FR-025 rule 4 rejects a createdAt in the right form that cannot be parsed (2026-13-45T99:99:99.999Z)", () => {
    expectRejected([{ ...valid, createdAt: "2026-13-45T99:99:99.999Z" }]);
  });

  it.each(["Done", "pending", ""])("FR-025 rule 5 rejects status %j", (status) => {
    expectRejected([{ ...valid, status }]);
  });

  it("FR-025 rule 6 rejects two entries with the same id", () => {
    expectRejected([storedTask("a"), { ...storedTask("b"), id: "id-a" }]);
  });

  it("FR-025 rule 7 rejects two entries with the same title", () => {
    expectRejected([storedTask("a"), { ...storedTask("b"), title: "Task a" }]);
  });

  it("FR-025 names the index of the invalid entry in the error message", () => {
    const tasks = ["a", "b", "c", "d", "e"].map(storedTask);
    tasks.push({ ...storedTask("f"), id: "" }); // index 5

    expect(validateStoredTasks).toBeTypeOf("function");
    expect(() => validateStoredTasks(tasks)).toThrow(/\b5\b/);
  });
});
