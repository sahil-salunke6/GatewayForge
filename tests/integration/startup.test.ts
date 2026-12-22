import { mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { cleanup, readBytes, tempDataFile, type TempDataFile } from "./helpers.js";

type App = Awaited<ReturnType<typeof buildApp>>;

const EMPTY_ARRAY = Buffer.from("[]");

let tmp: TempDataFile;
let apps: App[];
let originalCwd: string;

/** Builds the app and remembers it so afterEach can close it. */
async function build(...args: Parameters<typeof buildApp>): Promise<App> {
  const app = await buildApp(...args);
  apps.push(app);
  return app;
}

beforeEach(() => {
  tmp = tempDataFile();
  apps = [];
  originalCwd = process.cwd();
});

afterEach(async () => {
  for (const app of apps) await app.close();
  vi.unstubAllEnvs();
  // Leave the temp directory before removing it (Windows cannot remove the current directory).
  process.chdir(originalCwd);
  cleanup(tmp.dir);
});

describe("startup: missing data file", () => {
  it("FR-023 US3-7 creates the missing file containing exactly [] and its missing parent folder", async () => {
    const file = join(tmp.dir, "missing-folder", "tasks.json");

    await build({ dataFile: file });

    expect(readBytes(file)).toEqual(EMPTY_ARRAY);
  });
});

describe("startup: unusable data file", () => {
  it("FR-024 US3-8 rejects when the data-file path is a directory (unreadable) and leaves the directory unchanged", async () => {
    mkdirSync(tmp.file);

    await expect(buildApp({ dataFile: tmp.file })).rejects.toThrow();

    expect(statSync(tmp.file).isDirectory()).toBe(true);
    expect(readdirSync(tmp.file)).toEqual([]);
  });

  it("FR-024 US3-8 rejects when the file is not valid JSON ({bad) and leaves the file unchanged byte for byte", async () => {
    writeFileSync(tmp.file, "{bad");
    const before = readBytes(tmp.file);

    await expect(buildApp({ dataFile: tmp.file })).rejects.toThrow();

    expect(readBytes(tmp.file)).toEqual(before);
  });

  it("FR-024 US3-8 rejects when the JSON root is not an array ({}) and leaves the file unchanged byte for byte", async () => {
    writeFileSync(tmp.file, "{}");
    const before = readBytes(tmp.file);

    await expect(buildApp({ dataFile: tmp.file })).rejects.toThrow();

    expect(readBytes(tmp.file)).toEqual(before);
  });
});

describe("startup: invalid stored tasks", () => {
  const storedTask = (name: string) => ({
    id: `id-${name}`,
    title: `Task ${name}`,
    createdAt: "2026-12-21T10:15:30.123Z",
    status: "Pending",
  });

  it.each([
    ["one invalid entry (status \"Done\")", [storedTask("a"), { ...storedTask("b"), status: "Done" }]],
    ["two entries sharing a title", [storedTask("a"), { ...storedTask("b"), title: "Task a" }]],
    ["two entries sharing an id", [storedTask("a"), { ...storedTask("b"), id: "id-a" }]],
  ])("FR-024 FR-025 US3-9 rejects a valid JSON array with %s and leaves the file unchanged byte for byte", async (_label, entries) => {
    writeFileSync(tmp.file, JSON.stringify(entries, null, 2));
    const before = readBytes(tmp.file);

    // Reported as a word, not the app object: if startup wrongly succeeds, the test fails with
    // "started" and afterEach closes that app.
    const outcome = await buildApp({ dataFile: tmp.file }).then(
      (app) => {
        apps.push(app);
        return "started";
      },
      () => "rejected",
    );

    expect(outcome).toBe("rejected");
    expect(readBytes(tmp.file)).toEqual(before);
  });
});

describe("startup: TASKFLOW_DATA_FILE override", () => {
  it("FR-032 US3-10 creates the file named by TASKFLOW_DATA_FILE containing [] when no dataFile option is given", async () => {
    vi.stubEnv("TASKFLOW_DATA_FILE", tmp.file);

    await build();

    expect(readBytes(tmp.file)).toEqual(EMPTY_ARRAY);
  });

  it("FR-032 US3-10 rejects when the file named by TASKFLOW_DATA_FILE contains {} and leaves it unchanged", async () => {
    vi.stubEnv("TASKFLOW_DATA_FILE", tmp.file);
    writeFileSync(tmp.file, "{}");
    const before = readBytes(tmp.file);

    await expect(buildApp()).rejects.toThrow();

    expect(readBytes(tmp.file)).toEqual(before);
  });
});

describe("startup: default data file", () => {
  it("FR-032 PQ-5 uses data/tasks.json under the working directory when TASKFLOW_DATA_FILE is unset", async () => {
    vi.stubEnv("TASKFLOW_DATA_FILE", undefined);
    process.chdir(tmp.dir);

    await build();

    expect(readBytes(join(tmp.dir, "data", "tasks.json"))).toEqual(EMPTY_ARRAY);
  });

  it('FR-032 PQ-5 treats an empty TASKFLOW_DATA_FILE ("") as unset and uses data/tasks.json under the working directory', async () => {
    vi.stubEnv("TASKFLOW_DATA_FILE", "");
    process.chdir(tmp.dir);

    await build();

    expect(readBytes(join(tmp.dir, "data", "tasks.json"))).toEqual(EMPTY_ARRAY);
  });
});
