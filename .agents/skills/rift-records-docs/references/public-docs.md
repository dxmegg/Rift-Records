# Public documentation

## README

Maintain the existing order and link to guides in `docs/` for longer workflows. Cover the Windows app, user-visible features, installation, startup troubleshooting, local storage and network use, contributor commands, and existing legal and license notices.

- Verify the installer name and availability in the published GitHub release. Check Windows packaging and settings in `package.json`, startup and diagnostics in `src/main/index.ts` and `src/main/diagnostics.ts`, and update behavior in `src/main/updater.ts`.
- For privacy and local storage, verify paths and settings in `src/main/paths.ts`, `src/main/storage.ts`, and `src/main/db/connection.ts`. Explain which steps need League or a network, which information stays on disk, and which outside services receive requests. Base guarantees on the relevant request, storage, and redaction code. Use environment-variable paths for user-facing examples.
- Check command names and prerequisites against `package.json` and `CLAUDE.md`. Distinguish the published installer from a local build artifact.
- In `Recent Changes` use the latest five released versions or fewer, newest first. Tag user-visible bullets according to their effect. Consolidate minor fixes when useful.

```markdown
## Recent Changes

**X.Y.Z**

- **(NEW)** <new user-visible feature>
- **(IMPROVED)** <improvement to an existing feature>
- **(CHANGED)** <change in existing behavior>
- **(REMOVED)** <removed behavior>
```

## CHANGELOG

Confirm the release tag and publication date. A version bump, commit, or local tag alone does not confirm publication. During an explicitly authorized release, draft the target entry as part of that workflow using its confirmed version and date. Preserve prior released sections. The parser in `src/shared/changelog.ts` expects dated headings and plain `- ` bullets. App display is in `src/renderer/pages/WhatsNew.tsx`. `scripts/check-versions.mjs` checks the shipped changelogs.

```markdown
## X.Y.Z (YYYY-MM-DD)

- <user-visible change and its effect>
```

## User guide in docs/

Use the outline below as needed for game modes, Live Game, Database Manager, backups, export/import, or quality grades. Reuse an existing guide if it owns the topic. `docs/live-game-data.md` is a starting point for Live Game. Recheck its claims in code for the intended version.

```markdown
# <Task or feature>

<What this helps the reader do>

## Before you start

<Version, required state, and any minimum data or account requirements>

## Steps

1. <Where to open the view and which labeled control to select>
2. <What to choose and what the app shows or saves>

## Limits and troubleshooting

<What may be missing, a likely cause, and a safe next step>
```

For destructive or long operations, state what changes, how backups or confirmations work, and what recovery options exist. Describe the actual UI entry point and expected feedback. Distinguish a database snapshot from a portable export. For quality grades, explain the metric, sample-size requirement, mode, and meaning of an ungraded value. Distinguish a tier assigned to a displayed value from a match rating.
