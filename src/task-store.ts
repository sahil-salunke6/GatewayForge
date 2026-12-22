import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { ApiError } from "./errors.js";
import { newTask, validateStoredTasks, type Task } from "./task.js";

/**
 * The task collection: one JSON file plus its contents held in memory in file (creation) order.
 * Created only by `loadTaskStore`.
 */
export class TaskStore {
  readonly #dataFile: string;
  #tasks: Task[];

  constructor(dataFile: string, tasks: Task[]) {
    this.#dataFile = dataFile;
    this.#tasks = tasks;
  }

  /**
   * Creates, saves and returns a task for an already validated, trimmed title (research.md R-6, R-8).
   *
   * Plain synchronous code with no `await` (PQ-2): Node.js runs it to the end before any other
   * request's code runs, so two concurrent creates cannot both pass the duplicate check (FR-022).
   * Memory changes only after the file write succeeds (FR-018, FR-013).
   */
  create(title: string): Task {
    // data-model.md check 7 (FR-005): exact, case-sensitive match against saved titles.
    if (this.#tasks.some((task) => task.title === title)) {
      throw new ApiError(409, "TITLE_ALREADY_EXISTS", `a task with title "${title}" already exists`);
    }

    const task = newTask(title);
    const next = [...this.#tasks, task];

    try {
      writeFileSync(this.#dataFile, JSON.stringify(next, null, 2));
    } catch {
      throw new ApiError(500, "STORAGE_WRITE_FAILED", "the task could not be saved");
    }

    this.#tasks = next;
    return task;
  }

  /**
   * All tasks, newest first (FR-016, research.md R-9). Returns a reversed copy, so the in-memory
   * array keeps creation order; nothing is sorted by timestamp and nothing is written.
   */
  list(): Task[] {
    return this.#tasks.toReversed();
  }
}

/**
 * Loads the store from `dataFile` at startup (FR-023, FR-024, research.md R-6). Synchronous
 * `node:fs` calls only (PQ-2).
 *
 * - Missing file: its parent folder is created if needed and the file is created containing `[]`.
 * - Unreadable file, invalid JSON, a root that is not an array, or any entry breaking an FR-025
 *   rule: throws, and the file is not written.
 */
export function loadTaskStore(dataFile: string): TaskStore {
  mkdirSync(dirname(dataFile), { recursive: true });

  let text: string;
  try {
    text = readFileSync(dataFile, "utf8");
  } catch (error) {
    if (!isMissingFileError(error)) throw error;
    // "wx" fails if the file exists, so an existing file is never overwritten.
    writeFileSync(dataFile, "[]", { flag: "wx" });
    text = "[]";
  }

  const parsed: unknown = JSON.parse(text);

  // FR-025 (research.md R-7): the root must be an array and every entry a valid Task. The rules
  // live in validateStoredTasks; the file name is added here so the startup error says which file.
  let tasks: Task[];
  try {
    tasks = validateStoredTasks(parsed);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Data file ${dataFile} is invalid: ${reason}`, { cause: error });
  }

  return new TaskStore(dataFile, tasks);
}

function isMissingFileError(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
