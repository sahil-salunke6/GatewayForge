import { randomUUID } from "node:crypto";
import type { ErrorCode } from "./errors.js";

/** Longest allowed title, counted as trimmed JavaScript `.length` (UTF-16 code units) (FR-004, C-022). */
export const MAX_TITLE_LENGTH = 200;

/**
 * A saved task (data-model.md). Exactly these four properties, in memory, in the data file and in
 * responses.
 */
export type Task = {
  /** Set by the system with `crypto.randomUUID()` (FR-006). */
  id: string;
  /** Trimmed, `.length` 1 to MAX_TITLE_LENGTH, unique and case-sensitive (FR-002, FR-004, FR-005). */
  title: string;
  /** Set by the system with `new Date().toISOString()`, e.g. `2026-12-21T10:15:30.123Z` (FR-007). */
  createdAt: string;
  /** Always `"Pending"` in this feature (FR-008). */
  status: "Pending";
};

/**
 * Builds a new task for an already validated, trimmed title (research.md R-5). The id, timestamp
 * and status are always set here, never taken from the client (FR-009).
 */
export function newTask(title: string): Task {
  return {
    id: randomUUID(),
    title,
    createdAt: new Date().toISOString(),
    status: "Pending",
  };
}

/** Result of validating a create request body: the trimmed title, or the error to send. */
export type CreateTaskBodyResult =
  | { ok: true; title: string }
  | { ok: false; code: ErrorCode; message: string };

/**
 * Validates the body of `POST /tasks` (data-model.md § Create request, research.md R-4).
 * Checks run in the order below; the first failure decides the result. Pure: no HTTP, Fastify or
 * file system. The duplicate-title check (data-model.md check 7) runs in TaskStore.create.
 */
export function validateCreateTaskBody(body: unknown): CreateTaskBodyResult {
  // Check 1 (FR-011): the body is a JSON object, not null, an array, a string or a number.
  if (!isRecord(body)) {
    return fail("INVALID_BODY", "request body must be a JSON object");
  }

  // Check 2 (FR-009, FR-021): any property other than `title` is rejected, naming all of them.
  const unsupported = Object.keys(body).filter((field) => field !== "title");
  if (unsupported.length > 0) {
    return fail("UNSUPPORTED_FIELD", `unsupported field(s): ${unsupported.join(", ")}; only "title" is allowed`);
  }

  // Check 3 (FR-003): `title` is present. `"title": null` counts as present and fails check 4.
  if (!Object.hasOwn(body, "title")) {
    return fail("TITLE_REQUIRED", "title is required");
  }

  // Check 4 (FR-003): `title` is a string.
  const { title } = body;
  if (typeof title !== "string") {
    return fail("TITLE_NOT_TEXT", "title must be text");
  }

  // Check 5 (FR-002, FR-003): not empty after trimming.
  const trimmed = title.trim();
  if (trimmed.length === 0) {
    return fail("TITLE_REQUIRED", "title is required");
  }

  // Check 6 (FR-004, C-022): JavaScript `.length` (UTF-16 code units) after trimming.
  if (trimmed.length > MAX_TITLE_LENGTH) {
    return fail("TITLE_TOO_LONG", `title must be ${MAX_TITLE_LENGTH} characters or fewer`);
  }

  return { ok: true, title: trimmed };
}

const STORED_TASK_KEYS = ["createdAt", "id", "status", "title"];
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/**
 * Validates the parsed contents of the data file at startup (FR-024, FR-025, research.md R-7).
 * Returns the tasks, in file order, or throws an error naming the zero-based index of the first
 * invalid entry and the rule it breaks. Entries are never repaired. Pure: no file system.
 */
export function validateStoredTasks(value: unknown): Task[] {
  if (!Array.isArray(value)) {
    throw new Error("stored tasks must be a JSON array");
  }

  const ids = new Set<string>();
  const titles = new Set<string>();
  return value.map((entry: unknown, index) => {
    const task = validateStoredTask(entry, index);
    // Rule 6: no two entries share an id.
    if (ids.has(task.id)) {
      throw invalidEntry(index, `id "${task.id}" is used by an earlier entry (FR-025 rule 6)`);
    }
    // Rule 7: no two entries share a title (exact, case-sensitive).
    if (titles.has(task.title)) {
      throw invalidEntry(index, `title "${task.title}" is used by an earlier entry (FR-025 rule 7)`);
    }
    ids.add(task.id);
    titles.add(task.title);
    return task;
  });
}

/** FR-025 rules 1–5 for one entry. */
function validateStoredTask(entry: unknown, index: number): Task {
  // Rule 1: an object with exactly the four Task properties.
  if (!isRecord(entry)) {
    throw invalidEntry(index, "must be a JSON object (FR-025 rule 1)");
  }
  const keys = Object.keys(entry).sort();
  if (keys.length !== STORED_TASK_KEYS.length || keys.some((key, i) => key !== STORED_TASK_KEYS[i])) {
    throw invalidEntry(index, "must have exactly the properties id, title, createdAt and status (FR-025 rule 1)");
  }

  const { id, title, createdAt, status } = entry;

  // Rule 2: id is a non-empty string.
  if (typeof id !== "string" || id.length === 0) {
    throw invalidEntry(index, "id must be a non-empty string (FR-025 rule 2)");
  }

  // Rule 3: title is already trimmed, with a `.length` of 1 to MAX_TITLE_LENGTH.
  if (typeof title !== "string" || title !== title.trim() || title.length === 0 || title.length > MAX_TITLE_LENGTH) {
    throw invalidEntry(
      index,
      `title must be text with no leading or trailing whitespace and 1 to ${MAX_TITLE_LENGTH} characters (FR-025 rule 3)`,
    );
  }

  // Rule 4: basic ISO timestamp check only: the exact form, and parseable by Date.parse.
  if (typeof createdAt !== "string" || !ISO_TIMESTAMP.test(createdAt) || Number.isNaN(Date.parse(createdAt))) {
    throw invalidEntry(index, "createdAt must be a timestamp in the form YYYY-MM-DDTHH:mm:ss.sssZ (FR-025 rule 4)");
  }

  // Rule 5: status is exactly "Pending".
  if (status !== "Pending") {
    throw invalidEntry(index, 'status must be "Pending" (FR-025 rule 5)');
  }

  return { id, title, createdAt, status };
}

function invalidEntry(index: number, problem: string): Error {
  return new Error(`stored task at index ${index}: ${problem}`);
}

function fail(code: ErrorCode, message: string): CreateTaskBodyResult {
  return { ok: false, code, message };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
