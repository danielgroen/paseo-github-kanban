# paseo-github-kanban

A Paseo plugin: a kanban board on GitHub issues. See `README.md` for what it does and `DECISIONS.md` for why.
The main branch is `main`.

- `client/` runs in the app (React Native, also on phones), `server/` on the Paseo daemon, `shared/` in both.
- Checks: `npm run typecheck` and `npm test`. There is no build; Paseo bundles the source.
- Files in `shared/` that have a test can't import anything: Node runs them directly.
- A GitHub install has no `node_modules`: import only what Paseo provides (see `client/paseo-types.ts`).
- A push to `main` doesn't update an installed plugin; that takes `paseo plugin update paseo-github-kanban`.
