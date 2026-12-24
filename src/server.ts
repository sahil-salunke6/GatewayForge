import { buildApp } from "./app.js";
import { safeError } from "./errors.js";

// Entry point (`npm start`, research.md R-10). The data file comes from TASKFLOW_DATA_FILE or the
// default, chosen in app.ts. A .env file in the working directory is loaded first if there is one;
// variables already set in the environment take priority over it (002 research.md R-4).
//
// If startup fails, only the step, error type and error code are printed: an exception's own text can contain
// file contents, paths or settings (002 SEC-007).
let step = "reading .env";
try {
  loadEnvFileIfPresent();
  step = "loading the task data file (TASKFLOW_DATA_FILE, or data/tasks.json) or building the application";
  const app = await buildApp({ logger: true });
  step = "opening port 3000";
  await app.listen({ host: "127.0.0.1", port: 3000 });
} catch (error) {
  const { type, code } = safeError(error);
  console.error(`Startup failed while ${step}: ${code ? `${type} ${code}` : type}`);
  process.exitCode = 1;
}

/** Loads .env. A missing file is normal; any other problem, such as an unreadable file, stops startup. */
function loadEnvFileIfPresent(): void {
  try {
    process.loadEnvFile();
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
  }
}
