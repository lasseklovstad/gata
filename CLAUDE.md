# Verifying a change

- Always: `pnpm typecheck` and `pnpm lint`. Server/DB logic: `pnpm test:ci <path>` (vitest against a real SQLite DB, don't mock it).
- Routes/UI: e2e against a production build (rebuild after every change, stop anything on :3000 first):
  `pnpm build && SKIP_SETUP=true NODE_ENV=production pnpm exec playwright test e2e/tests/<role>`
- Full e2e on a fresh DB: `pnpm build && rm -f sqlite.db *StorageState.json && NODE_ENV=production pnpm exec playwright test`
- Known red: `admin/eventMessages.spec.ts` › "Should create new event only visible to organizers".
