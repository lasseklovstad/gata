# Verifying a change

- Always: `pnpm typecheck` and `pnpm lint`. Server/DB logic: `pnpm test:ci <path>` (vitest against a real SQLite DB, don't mock it).
- Routes/UI: e2e against a production build (rebuild after every change, stop anything on :3000 first):
  `pnpm build && SKIP_SETUP=true NODE_ENV=production pnpm exec playwright test e2e/tests/<role>`
- Full e2e on a fresh DB: `pnpm build && rm -f sqlite.db *StorageState.json && NODE_ENV=production pnpm exec playwright test`

# Writing tests

- Avoid mocks. Use the real thing: the real SQLite DB, a real browser, and `msw` for third-party APIs we can't call in tests.
- No tautological or phony tests. A test must be able to fail when the behavior in its name breaks; don't restate the implementation or assert on something unrelated.
- When a behavior is removed, don't assert that it's gone or add tests for its absence. Adjust the existing tests to the new behavior.
