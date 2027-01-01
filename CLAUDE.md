# Starting a new task

Work in a new worktree with its own branch from the latest `main`, so other checkouts are left alone. From the main checkout:

```sh
git fetch origin
git worktree add --no-track -b <branch> ../gata-<name> origin/main
cd ../gata-<name> && pnpm install --frozen-lockfile
```

- No `pnpm` on the PATH? Use `corepack pnpm`.
- `.env` is not included. To run the app or e2e, copy it from another checkout or start from `.env.example`.
- If port 3000 is taken by something you didn't start, set `PORT` and `PLAYWRIGHT_BASE_URL` to a free port instead of stopping it.
- When the branch is merged: `git worktree remove ../gata-<name>`.

# Verifying a change

- Always: `pnpm typecheck` and `pnpm lint`. Server/DB logic: `pnpm test:ci <path>` (vitest against a real SQLite DB, don't mock it).
- Routes/UI: e2e against a production build (rebuild after every change, and stop your own old server first):
  `pnpm build && SKIP_SETUP=true NODE_ENV=production pnpm exec playwright test e2e/tests/<role>`
- Full e2e on a fresh DB: `pnpm build && rm -f sqlite.db *StorageState.json && NODE_ENV=production pnpm exec playwright test`

# Letting the user test the app

- Serve the production build on the Tailscale IP, with emails caught in `e2e-mailbox.jsonl` instead of sent:
  `pnpm build && TAILNET_IP=$(tailscale ip -4) PORT=<port> NODE_ENV=production node --env-file=.env --import ./e2e/tailnet.mjs --import ./e2e/mailbox.mjs --import ./instrument.server.mjs ./server.mjs`
- The URL is `http://<tailscale ip>:<port>`. Only devices on the tailnet can open it, and Tailscale encrypts the traffic. Pick a port that is free.
- `e2e/tailnet.mjs` is needed: without it, login fails because the cookies are `Secure`, and the app is open to every network the machine is on.
- Installing the app and push notifications need HTTPS, so they can't be tested this way. Never use `tailscale funnel`, which is public.
- Always run `pnpm db:test-users` before handing over. It gives `admin@gataersamla.no` and `medlem@gataersamla.no` the password `gata`, and creates them if they are missing. Run it again after e2e, which sets the longer passwords from `.env`.
- Give the user the URL and these logins.
- When the user is done: stop the server.

# Writing tests

- Avoid mocks. Use the real thing: the real SQLite DB, a real browser, and `msw` for third-party APIs we can't call in tests.
- Don't test edge cases in e2e. Cover them with unit or integration tests, and only use e2e for an edge case that can't be tested there at all.
- No tautological or phony tests. A test must be able to fail when the behavior in its name breaks; don't restate the implementation or assert on something unrelated.
- Never add a test for something that was removed, e.g. that a column is gone from the response. Otherwise we end up with tests mostly about features that no longer exist. Delete the tests of the removed feature, and adjust the others to the new behavior.
