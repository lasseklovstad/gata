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

- Serve the production build, with emails caught in `e2e-mailbox.jsonl` instead of sent:
  `pnpm build && NODE_ENV=production node --env-file=.env --import ./e2e/mailbox.mjs --import ./instrument.server.mjs ./server.mjs`
- Login only works over HTTPS or on localhost, because the cookies are `Secure`. To test from another device, use `tailscale serve --bg --https=8443 <port>`, not the plain IP. Check `tailscale serve status` first, and pick another HTTPS port if 8443 is taken. It can't be the app's own port. Never use `tailscale funnel`, which is public.
- Always run `pnpm db:test-users` before handing over. It gives `admin@gataersamla.no` and `medlem@gataersamla.no` the password `gata`, and creates them if they are missing. Run it again after e2e, which sets the longer passwords from `.env`.
- Give the user the URL and these logins.
- `serve config denied` means it needs root: ask the user to run the command with `sudo`.
- When the user is done: stop the server and run `tailscale serve --https=8443 off`.

# Writing tests

- Avoid mocks. Use the real thing: the real SQLite DB, a real browser, and `msw` for third-party APIs we can't call in tests.
- No tautological or phony tests. A test must be able to fail when the behavior in its name breaks; don't restate the implementation or assert on something unrelated.
- When a behavior is removed, don't assert that it's gone or add tests for its absence. Adjust the existing tests to the new behavior.
