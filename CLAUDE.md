# Verifying a change

Work the **verification ladder** from the cheapest rung up. Stop climbing once a rung fully covers what you changed. A change is done when the narrowest rung that covers it is green and `pnpm typecheck` + `pnpm lint` are green too.

| Rung | Command | Time | Covers |
|---|---|---|---|
| 1. Unit | `pnpm test:ci <path>` | ~3 s | Server logic and DB queries (`app/**/*.test.ts`) |
| 2. Static | `pnpm typecheck`, `pnpm lint` | ~10 s each | Every change |
| 3. E2E slice | see below | ~30 s per folder | Routes, forms, loaders and actions, roles |
| 4. E2E full | see below | ~1.5 min | Auth, member/role setup, before handing off |

## Bugs: go red first

Reproduce the bug on the lowest rung that can show it, watch it go **red**, fix it, and watch the same check go **green**. If the bug is in DB or server logic, write a vitest test next to the module (as `app/.server/db/pushSubscriptions.test.ts` does). If it only shows up in the browser, write an e2e spec under the matching `e2e/tests/<role>/` folder.

## Unit tests (vitest)

Tests run against a real SQLite file (`sqlite_test.db`) that is migrated on import and emptied before each test, apart from the two seeded roles (`tests/vitestSetup.ts`). Insert the rows your test needs and don't mock the DB.

## E2E (Playwright)

E2E runs against a **production build**. In dev mode, Vite builds each module the first time it's requested, so pages load slowly. Tests then click `useFetcher` buttons (such as "Legg til" on `/members`) before React has finished loading, the clicks are lost, and the test fails for no reason in the code.

Full run, on a fresh database. This logs in the three Auth0 test users and writes `*StorageState.json`:

```bash
pnpm build && rm -f sqlite.db *StorageState.json
NODE_ENV=production pnpm exec playwright test
```

Slice, which reuses the database and logins from the last full run:

```bash
pnpm build
SKIP_SETUP=true NODE_ENV=production pnpm exec playwright test e2e/tests/member
```

- Rebuild after every code change: e2e serves `build/`, not your source.
- Playwright reuses any server already listening on :3000 (`reuseExistingServer`). Stop `pnpm dev` or an old production server first, or the tests run against stale or dev-mode code.
- Rerunning the setup project on a database that has been used before fails, because the member has already been added. Either use `SKIP_SETUP=true` or delete `sqlite.db` and do a full run.
- To look at a page as a logged-in user from your own Playwright script, load `adminStorageState.json`, `memberStorageState.json` or `nonMemberStorageState.json` as the browser context's `storageState`.
- Known red: `e2e/tests/admin/eventMessages.spec.ts` › "Should create new event only visible to organizers" fails before any change. Treat it as a baseline failure, not a regression you caused.

`.env` must have `MAKE_FIRST_USER_ADMIN=true`, and `PLAYWRIGHT_BASE_URL` and `AUTH0_CALLBACK` must point at `http://localhost:3000`, so the first test login becomes admin.
