# Accounts, sessions and pushes

Read this before touching sign-in, sessions, roles, account deletion or push notifications. Changes to auth or permissions
need Leon's yes first (`how-we-work.md` §2).

JWT-based auth (`jose` library, `sub=account_id`). Accounts belong to one Household. A real garden's coordinates live only in the database (`maps.lat`/`lon`). The repo is public: in code, tests and docs use the generic city-centre point 52.3731°N 4.8926°E, never a real address or location.

- **Sessions end on a password change.** Tokens carry the account's `session_version` (claim `sv`, absent = 0); a reset or change bumps it and every older token gets 401. `/auth/change-password` returns a fresh token for the device that made the change.
- **Deleting an account keeps the household's history.** Since migration 0080 every FK to `users`/`accounts` has a delete rule: history (`care_log.done_by`, garden logs, …) is set NULL and shown as "former member"; per-account rows (reset links, invites, games) cascade. Use `services/account_deletion.py`.
- **Members can sign out everywhere and delete their own account** (Settings → You). `POST /auth/logout-all` bumps `session_version` (this device too). `POST /auth/delete-account` re-checks the password; an owner gets 409 `owner_has_members` while anyone else is in the household (there is no ownership transfer yet), and the last member takes the household with them via `delete_household_if_empty` in `services/account_deletion.py` (shared with the admin delete).
- **A viewer's own settings are theirs.** Password, sessions, account deletion, UI language, notification prefs and push subscriptions use `get_current_account`, not `require_editor`; they only write the caller's own rows. Name/avatar stay editor-gated because the household sees them.
- **Pushes stop where a session ends.** Signing out releases this browser's subscription (`releasePush` in `utils/push.ts`); signing out everywhere, a reset and a password change delete the account's `push_subscriptions` rows, except the device that made the change (`push_endpoint`). The Settings toggle asks the server whether the browser's subscription is this account's: the browser alone can't tell.
- **Care pushes are tracked per account** in `care_push_deliveries` (migration 0081), not on the shared schedule: each member is told once per due date, whatever the others got. `care_schedules.notified_for_due` is no longer used by the dispatch.
