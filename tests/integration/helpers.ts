import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface TempDataFile {
  /** Fresh, empty directory created for one test. */
  dir: string;
  /** Path of `tasks.json` inside `dir`. The file itself is not created. */
  file: string;
}

/** Creates a fresh temporary directory and returns it with the path of a `tasks.json` inside it. */
export function tempDataFile(): TempDataFile {
  const dir = mkdtempSync(join(tmpdir(), "taskflow-"));
  return { dir, file: join(dir, "tasks.json") };
}

/** Removes a directory made by `tempDataFile()` and everything in it. Does nothing if it is already gone. */
export function cleanup(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
}

/** Returns a file's raw bytes, for asserting that a file was left unchanged. */
export function readBytes(path: string): Buffer {
  return readFileSync(path);
}
