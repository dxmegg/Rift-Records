---
name: release
description: Release a new version of Rift Records - changelog, README, version bump, local installer build, tag and GitHub release. Use only when the user asks for a release.
argument-hint: "[version, e.g. 1.5.0]"
disable-model-invocation: true
---

# Release Rift Records

Talk to the user in Polish. Write commit messages, CHANGELOG, README and release notes in English.
Never add any Claude credit to commits, tags or release notes.
Stop at the first failed command and report it.

## 1. Prepare

- Release preparation belongs to the main Coding checkout on `redesign`, not to the Codex `codex` worktree. If this skill is invoked in Codex, stop and ask for the handoff instead of changing branches.
- `git status` must be clean before building, so the installer holds only committed code. Ask what to do with uncommitted changes.
- Version: use the argument; without one, propose one from the changes and ask.
- Read what changed: `git log --reverse <last tag>..HEAD`, and the diffs where a message is not clear.

## 2. Write the notes

- `CHANGELOG.md`: add `## X.Y.Z (YYYY-MM-DD)` on top, plain bullets about what a user notices. Never an "Unreleased" section. The app shows this file in its What's new tab.
- `README.md`, "Recent Changes": add the version, keep the last 5 only. Tags: **(NEW)**, **(IMPROVED)**, **(CHANGED)**, **(REMOVED)**; small fixes as one "Various small fixes" line.
- Fix other README text the changes made wrong.
- Screenshots: do not take or change any unless the user mentions them.

Show the user the version and both texts and wait for a yes. That yes covers preparing the release only; commit, push, merge and publish still require their own explicit commands.

## 3. Check, bump, build

Quit the dev app first: `npm run rebuild` cannot replace a native module in use. Restarting or closing the app mid-game is fine (project rule), so no need to ask.

```powershell
npm version X.Y.Z --no-git-tag-version
```

```powershell
node --no-warnings scripts/check-postgame.mjs && npm run check:scores && node --no-warnings scripts/check-versions.mjs
```

```powershell
npm run rebuild && npx electron-vite build && npx electron-builder --win --publish never
```

`npm version` runs typecheck, lint, format check and a build first (`preversion`). Run any other `scripts/check-*.mjs` that covers what changed.

The result is `dist/Rift Records Setup.exe` (unsigned). Check that its time is from this build.

## 4. Publish

- Commit `package.json`, `package-lock.json`, `CHANGELOG.md`, `README.md` as `chore — release: vX.Y.Z`.
- Tag `vX.Y.Z` (lightweight) only when the user explicitly asks for tagging.
- Push `redesign`, the tag, or `main` only after a separate explicit push/merge command. If a push is rejected, stop and ask; never force.
- If the release depends on unreleased ladder server changes (`../rift-ladder`), the server goes first: export the D1 database, apply migrations, deploy the Worker and site (each on the user's command). The server rejects what it does not know yet, so matches sent by a newer app would be lost.
- Write the new CHANGELOG section to a file in the scratchpad, then:

```powershell
gh release create vX.Y.Z "dist/Rift Records Setup.exe" --verify-tag --title "vX.Y.Z" --notes-file <notes file>
```

`--verify-tag` stops the release when the tag is not pushed yet; without it `gh` would put the tag on `main`.

Attach exactly one `.exe`: the app's updater takes the first one. Do not wait for GitHub Actions.

Then merge `redesign` into `main`, so `main` does not stay behind the release. Ask first unless the user already ordered the merge. No branch switch, no PR:

```powershell
git fetch origin
git diff --quiet (git merge-base origin/main origin/redesign) origin/main
```

Earlier merge commits live only on `main`, so compare files, not commits. If the second command fails (exit code 1), `main` has its own changes: stop and ask. Otherwise:

```powershell
$c = git commit-tree "origin/redesign^{tree}" -p origin/main -p origin/redesign -m "chore — merge redesign into main"
git push origin "${c}:refs/heads/main"
git fetch origin main:main
```

## 5. Verify and report

- `gh release view vX.Y.Z --json name,assets,url` shows one asset, `Rift.Records.Setup.exe`.
- Delete the notes file.
- Report the release link and what was not tried (installing, updating from the previous version).

## Gotchas

- A rejected push means someone pushed meanwhile: `git pull --rebase`, then check whether the incoming commit makes the notes or docs stale before pushing again.
- A launched app can die silently in the background: confirm it is actually running, and show the last log lines if not.
