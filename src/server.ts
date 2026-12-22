import { buildApp } from "./app.js";

// Entry point (`npm start`, research.md R-10). The data file comes from TASKFLOW_DATA_FILE or the
// default, chosen in app.ts; no other environment variable or .env file is read.
try {
  const app = await buildApp({ logger: true });
  await app.listen({ host: "127.0.0.1", port: 3000 });
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
