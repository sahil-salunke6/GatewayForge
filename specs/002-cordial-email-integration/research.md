# Research: Cordial Email Integration

**Feature**: `002-cordial-email-integration` | **Date**: 2026-12-24 | **Constitution**: v2.0.0

Items marked *(tested)* were confirmed by experiment with the installed versions (Node.js 24.16.0, Fastify 5.12.10, `@fastify/swagger` 9.10.0), outside the repository's source.

## R-1 Strict validation

- **Decision**: Set Fastify's `ajv.customOptions` to `removeAdditional: false` and `coerceTypes: false` when the app is created.
- **Rationale**: The defaults remove unknown fields and convert types. With these options, `5` for `fn`, `"email"` for `identifyBy`, and unknown fields are all rejected *(tested)*. The setting is app-wide, but no task route has a Fastify schema, so TaskFlow is unaffected.
- **Alternatives**: A separate validator for the email route only. Rejected: it needs `ajv` as a direct dependency.

## R-2 Validation messages

- **Decision**: Use the route's `schemaErrorFormatter` option to build a message from the field path and the broken rule. Keep the code `INVALID_BODY`.
- **Rationale**: Fastify's default message for an unknown field is only "must NOT have additional properties", which breaks FR-003. The name is available to the formatter *(tested)*. The existing error handler already turns the result into the application's error shape.
- **Alternatives**: Changing the shared error handler. Rejected: it would touch TaskFlow.

**Malformed JSON** never reaches the formatter, because Fastify parses the body before validating it. Its parser raises `FST_ERR_CTP_INVALID_JSON_BODY` (or `FST_ERR_CTP_EMPTY_JSON_BODY`) with status 400 and a fixed message that repeats none of the body *(tested)*. The existing `isClientError` branch of the error handler converts it to `INVALID_BODY`; TaskFlow's own tests already prove this for `/tasks`. Unsupported content types (415) and bodies over 1 MiB (413) take the same path and keep their status *(tested)*. `text/plain` is parsed as text, so it fails validation with a 400.

## R-3 HTTP client

- **Decision**: Built-in `fetch`, with `redirect: "manual"` and `AbortSignal.timeout(10_000)`. Read the body as bytes.
- **Rationale**: Empty, HTML and redirect responses relay correctly, a dropped connection is not retried, and the time limit also covers a body that stalls partway *(tested)*. `fetch` decompresses compressed bodies, so the caller gets the plain content.
- **Headers**: Only the content type is relayed. With gzip and redacted bodies, Fastify's calculated `Content-Length` matched the bytes sent, and no `Content-Encoding` or `ETag` leaked through *(tested)*. Fastify adds `application/octet-stream` when there is no content type, and leaves a valid one unchanged *(tested)*.
- **Malformed content type (exception to FR-005 approved by the owner, 2026-12-24)**: This is separate from a missing one. If Cordial sends a content type that is not valid, such as `garbage` or `text/plain; a=b==`, Fastify 5.12.10 treats it as absent when sending the reply and labels the body `application/octet-stream` *(tested)*. The status and body are still relayed. Avoiding this would mean bypassing Fastify's reply handling, which is not justified for this POC.
- **Damaged responses**: A connection dropped mid-body and invalid gzip data both raise errors, so both become 502 *(tested)*. **Limit**: gzip data cut short inside an otherwise complete response raises no error, and `fetch` returns the readable part *(tested)*. Detecting it would mean replacing `fetch`, which is not justified for this POC.
- **407 is not relayed (exception to FR-005 approved by the owner, 2026-12-24)**: `fetch` receives a 407 and then discards it. Its source (undici 7.25.0, bundled with Node.js 24.16.0) returns a network error for every 407, because it treats the status as a login request from a proxy, even when the server itself sent it. The error has no status, headers, body or code, and no standard `fetch` option or proxy setting changed this *(tested)*. The caller therefore gets 502 `CORDIAL_UNREACHABLE`, after one call and no retry, and the log entry has no `downstreamStatus`. Relaying it would need another HTTP client, a new dependency or undici internals, none of which is justified for this POC.
- **Error mapping**: An error named `TimeoutError`, or with the cause code `UND_ERR_CONNECT_TIMEOUT` or `ETIMEDOUT`, is a timeout (504). Any other failure is a connection failure (502). Against an address that never answers, the 10-second limit fired after 10.0 s; without it, Node raised `UND_ERR_CONNECT_TIMEOUT` after 10.6 s *(tested)*. The two are close enough that both must be handled.
- **Alternatives**: `node:http`/`node:https`. Rejected: more code for the same result.

## R-4 Configuration

- **Decision**: Load `.env` in `server.ts` with `process.loadEnvFile()`, ignoring only "file not found". Read the two variables on each email request.
- **Rationale**: Built in. Variables already set in the environment take priority over the file. Tests that run `server.ts` do so from a temporary folder, so they cannot pick up real credentials.
- **HTTPS rule (owner decision, 2026-12-24)**: Require `https:`, or `http:` with a parsed hostname of exactly `localhost` or `127.0.0.1`. Checking the parsed hostname, not the text, defeats lookalikes such as `http://localhost.evil.com` and `http://127.0.0.1@evil.com` *(tested)*.
- **Note**: A `TASKFLOW_DATA_FILE` line in `.env` would now also take effect.
- **Alternatives**: `dotenv` (a dependency); the `--env-file-if-exists` flag in `npm start` (does not apply when the server is started another way).

## R-5 Swagger

- **Decision**: Use the `postProcessor` option of `@fastify/swagger` to add the email path in memory.
- **Rationale**: Both sets of endpoints appear at `/docs`, and feature 001's file is untouched *(tested)*.
- **Alternatives**: Editing feature 001's file (mixes features); generating documentation from routes (would mean adding schemas to TaskFlow); a second document (endpoints would not appear together).

## R-6 Logging

- **Decision**: Two small parts in `app.ts`: a request serializer that writes only the method and the path without its query string, and a `LogController` subclass that overrides `routeNotFound`, `replyAlreadySent` and `headersAlreadySent`.
- **Rationale**: The serializer covers request lines, but those three Fastify messages contain the full URL. With both parts, requests carrying `?email=...` to `/tasks`, unknown routes and failing routes left no query value, IP or host in the logs, and all 110 TaskFlow tests passed *(tested)*.
- **Exceptions (owner decision, 2026-12-24)**: Messages, stacks, causes and extra properties can hold URLs, addresses or personal data. A `logMethod` hook keeps only the type and code, and only when they are on fixed lists in `errors.ts` (the application's own codes plus the ten network, port and file codes this POC needs; an unknown code is dropped and an unknown type becomes `Error`), and replaces `msg` on every line containing an exception, even if another message was supplied. Other fields on such a line are dropped unless they are on a short approved list: the four that Fastify's own error lines use (`req`, `res`, `responseTime`, `statusCode`) and our `errorCode`. An approved list was chosen over a list of forbidden names, which would miss new ones. `errorCode` must be in the list of known codes in `errors.ts`.
- **Full URLs in requests**: HTTP allows `GET http://host/path`, and Fastify reports that text as the URL, so the host is removed as well as the query string. Text after `#` is dropped too, as the router ignores it.
- **Limitation, nested exceptions**: The hook finds an exception that is passed directly or is a top-level field, not one deeper in another field, such as `{ context: { error } }`. This cannot expose data in this POC because no logger call does that. All calls in `src/` and in the installed Fastify version (5.12.10) were checked: each passes the exception directly or as `err`, and the only other objects are `req` and `res`, which the serializers reduce. The installed plugins make no logger calls with an exception. An exception nested inside a thrown value is covered, because the whole value is replaced. The only child-logger field is the generated request ID. Check again when upgrading Fastify or adding a logger call. An `err` serializer was rejected: it cannot change `msg`. Doing this in the logger covers Fastify's own error lines too. `server.ts` applies the same rule to startup failures and names the failed step. **Trade-off**: a log line no longer shows where an unexpected error was thrown, Fastify's own descriptions on error lines are replaced, and a startup failure no longer names the invalid task entry.
- **`hostname`**: This is the server's own name, added by Pino from `os.hostname()`. It is not the request's `Host` header, which is not logged.
- **404 response**: Unchanged. Fastify's default 404 still repeats the URL to the caller who sent it (feature 001, C-035), but not in the logs.
- **Malformed URLs** such as `/%zz` get Fastify's own 400 and are not logged at all. This is existing behaviour.
- **Test support**: Fastify's logger writes straight to standard output, so `buildApp` gets an optional `logStream` for tests to capture it.
- **Alternatives**: A custom 404 handler (would replace the default 404 response); rewriting each finished log line (fragile); turning off request logs (loses diagnostics).

## R-7 Credential in a downstream body

- **Decision**: If Cordial's body contains the key or its encoded form, replace it with `[REDACTED]` by searching the bytes (`Buffer.indexOf`), encoded form first. Otherwise relay the original buffer.
- **Content type (owner decision, 2026-12-24)**: The same search is applied to Cordial's `Content-Type`, the only header relayed. The replacement there is `REDACTED` without brackets: an unquoted bracket is not valid in this header, and Fastify replaces an invalid value with `application/octet-stream` *(tested)*.
- **Rationale**: Satisfies SEC-003 and changes nothing else. Decoding to text and back would corrupt bytes that are not valid UTF-8; the byte search kept them intact *(tested)*.
- **Alternatives**: `body.toString().replaceAll()`. Rejected for that reason.

## R-8 Failing TaskFlow tests (PQ-1, PQ-2)

- **Finding**: `npm test` currently reports 4 failures out of 220. These are 2 tests, each run from `tests/` and again from compiled copies in `dist/`. Both are `FR-032 PQ-5` default data file tests in `startup.test.ts`.
- **Cause**: `app.ts` finds feature 001's OpenAPI file through `process.cwd()` on every build, and those tests change the current directory first.
- **Decision (approved by the owner, 2026-12-24)**: Read `process.cwd()` once when the module loads, and run tests from `tests/` only.
- **Evidence**: With both changes, all 110 existing tests passed *(tested)*.
- **Alternatives**: A path relative to the source file. Rejected: `src/` and `dist/src/` are at different depths.

## R-9 Dependencies

- **Decision**: Add none.
- **Rejected**: Axios (`fetch` is built in), `dotenv` (built in), direct `ajv` or `ajv-formats` (Fastify includes them), `nock` or `msw` (`node:http` makes a real stub).
- **Owner approval (Principle V)**: `@fastify/swagger` and `@fastify/swagger-ui` were added before this feature without a recorded approval. **The project owner approved both on 2026-12-24 as runtime dependencies (PQ-3 in plan.md).** This closes CC-5.
