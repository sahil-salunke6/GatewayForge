# Quickstart: Cordial Email Integration

How to check the feature once it is implemented. Run from the repository root with Node.js 24.

## 1. Automated checks (no Cordial account needed)

```sh
npm install
npm run typecheck
npm test
```

Expected: no type errors, and every test passes, including all existing TaskFlow tests.

## 2. Without Cordial configuration

With no `.env` file and neither Cordial variable set:

```sh
npm run build
npm start
```

| Check at `http://127.0.0.1:3000/docs` | Expected |
|---------------------------------------|----------|
| Open the page | Task endpoints and `POST /api/v1/email/send` are listed |
| `GET /tasks` | 200 |
| Send the email example unedited | 400 `INVALID_BODY`, naming `to.contact.email` |
| Send it with `recipient@example.com` | 500 `CORDIAL_CONFIG_MISSING` |

Also open `http://127.0.0.1:3000/nope?email=recipient@example.com`: it returns 404. The terminal's request lines show no IP address, host or query string.

## 3. Failure check without contacting Cordial

Use `CORDIAL_URL=http://127.0.0.1:59999/` (nothing listens there) and `CORDIAL_API_KEY=fake-key`:

- **No `.env` file yet**: create one with these values. This also checks that `.env` is loaded.
- **`.env` already exists**: do not overwrite it. Set both variables in the terminal instead; they take priority over the file.

Restart, and send the example with `recipient@example.com`.

Expected: 502 `CORDIAL_UNREACHABLE`, and `GET /tasks` still works.

## 4. Live test: blocked by OQ-7

**Do not run this until the project owner has confirmed whether the template sends real emails and which recipient is safe, and every task in tasks.md is complete.**

Then put the real URL and key in `.env`, which is git-ignored, restart, and send the example with the approved recipient. Expected: Cordial's own status and body. After a timeout, check with Cordial before resending, because the email may already have been sent.
