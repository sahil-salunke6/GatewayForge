# Data Model: Cordial Email Integration

Nothing is stored. These are the shapes that pass through the gateway.

## Email request

Validation rules are in [spec.md](./spec.md) FR-002; the full schema is in [contracts/openapi.yaml](./contracts/openapi.yaml).

| Field | Type |
|-------|------|
| `to.contact.email` | string, email format |
| `to.extVars.fn`, `to.extVars.ln`, `to.extVars.version` | string, may be empty |
| `identifyBy` | array, exactly `["email"]` |

Validation reports the first broken rule only.

## Cordial configuration

| Field | Source | Valid when |
|-------|--------|------------|
| `url` | `CORDIAL_URL` | A valid `https` URL, or `http` for host `localhost` or `127.0.0.1` only; no username or password |
| `apiKey` | `CORDIAL_API_KEY` | Not blank |

If either is invalid, the configuration counts as missing.

## Downstream response

| Field | Type |
|-------|------|
| `status` | number |
| `contentType` | string, or absent (the caller then sees `application/octet-stream`); redacted if it contains the credential. If it is malformed, Fastify may send `application/octet-stream` instead |
| `body` | bytes, may be empty; decompressed, and redacted if it contains the credential |

## Email log entry

One per validated request.

| Field | Value |
|-------|-------|
| `outcome` | `success` (2xx), `downstream_error` (other relayed status), `auth_failed`, `unreachable`, `timeout` or `config_missing` |
| `downstreamStatus` | Cordial's status, when there is one |
| `durationMs` | number |
| `errorCode` | the gateway error code, for gateway errors only |

Successes are logged at `info`, everything else at `warn`.

## Gateway errors

These use the existing shape, `{ "error": { "code", "message" } }`.

| Code | Status | New |
|------|--------|-----|
| `INVALID_BODY` | 400 (or Fastify's own 413 or 415) | No |
| `CORDIAL_CONFIG_MISSING` | 500 | Yes |
| `CORDIAL_AUTH_FAILED` | 502 | Yes |
| `CORDIAL_UNREACHABLE` | 502 | Yes |
| `CORDIAL_TIMEOUT` | 504 | Yes |
