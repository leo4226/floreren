---
name: verify
description: Check a change in Floreren before opening a PR - backend and frontend tests, the real page on phone and desktop, Dutch and English, and the live app after the merge. Use after any edit in this repository.
---

# Verify a change in Floreren

A PR with green checks goes live by itself, and nobody reads the diff in between. So check first, then open the PR.
Work in a worktree (`docs/agents/how-we-work.md` §4). Never test against the production database.

1. **While you work:** `npx vitest run <word>` in `frontend/`, `python -m pytest -q -k <word>` in `backend/`. Seconds.
2. **All tests, side by side** (about a minute in total):
   - `frontend/`: `npx tsc -b --force`, `npm run lint:i18n`, `npm test`, and `npm run build` (Vite rejects JSX that `tsc` lets
     through).
   - `backend/`: `python -m pytest -q`. A worktree without its own venv can borrow the main checkout's:
     `../../../backend/.venv/Scripts/python.exe`. The tests run on an in-memory database.
3. **A screen changed? Look at it.** After the build, in `frontend/`:
   `SHOTS=1 node tests/visual/layout-check.mjs` (30 s) opens the plants, photo round, calendar and settings pages at five
   widths, fails on anything cut off, and writes pictures to `tests/visual/shots/`. Read the pictures at 360, 393 and 1280:
   "nothing clipped" is not "it looks right".
   - Your page is not in the list? Add it to `ROUTES`, with fixtures: that guards it from then on.
   - The game changed? `node tests/visual/game-fit-check.mjs` (70 s).
   - "Executable doesn't exist"? Run `npx playwright install chromium` once.
   - This is Chromium. iPhones use WebKit, so sticky headers, `dvh` and safe areas can still differ: say so.
4. **Use it.** `npm run dev` from the repo root runs the app against Neon's `dev` branch (`backend/.env`). Click the thing you
   made, reload, go back, and try it with an empty list and a long name. Once in Dutch and once in English.
5. **A figure or a date changed?** Work it out a second way, from the source, and compare.
6. **A migration?** Ask Leon first. It must run twice without harm: CI checks that.
7. **Sign-in, roles, account deletion, someone else's data?** Test as a viewer, and as a member of another household: both must
   be refused. Ask a second, fresh agent to try to break it, and judge each finding against the code.
8. **After the merge:** `gh run list --workflow deploy.yml --limit 1` succeeded, `https://api.floreren.app/health/ready` answers
   200, and the new thing is really on floreren.app.

In the PR, say what you checked and what you saw. A step you skipped is named, not implied. Also name what would be hardest to
undo if it is wrong.
