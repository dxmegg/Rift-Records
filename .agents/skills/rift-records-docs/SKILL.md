---
name: rift-records-docs
description: Write, update, sync, or audit Rift Records documentation, including the README, released changelog, user guides, and technical docs. Use when documenting the Windows app or checking docs against its code or a specific release.
---

# Rift Records documentation

Write public user and contributor docs in English. Write technical docs in English or Polish as requested. Keep the wording concrete and technical. Preserve useful existing text, terminology, and document structure.

1. Establish the target. For installed-release behavior, confirm the published release and read the matching tag. For current development behavior, read the relevant working-tree files and state the revision or scope. `package.json` alone does not establish that a version shipped.
2. For a sync, run `git status --short`, `git diff --stat`, and `git diff --cached --stat`. Inspect the relevant diffs and untracked files. Use `git log --oneline <base>..HEAD` and `git diff <base> HEAD -- <paths>` for committed work. Choose the previous documented revision or release tag as the base. Follow renamed or removed features through their callers, UI and existing docs.
3. Verify every file name and path in the tree, every npm command against `package.json`, every IPC method and channel against `src/shared/api.ts`, `src/preload/index.ts` and `src/main/ipc-handlers.ts`, every SQLite table against schema and migrations, and every UI label against its renderer component and route. Use behavior in code and targeted tests as evidence. Flag gaps or untested behavior.
4. Update the requested docs, or report only findings for an audit. Give each finding its document location, contradicting source, and proposed correction. Keep development changes out of release notes until the release workflow authorizes its versioned entries.

- For README, CHANGELOG, and guides, use [public documentation](references/public-docs.md). README `Recent Changes` covers at most five released versions and uses `**(NEW)**`, `**(IMPROVED)**`, `**(CHANGED)**`, and `**(REMOVED)**` as appropriate. CHANGELOG entries use `## X.Y.Z (YYYY-MM-DD)` for releases, with existing published suffixes preserved. Omit an `Unreleased` section.
- For architecture, data, sources, jobs, scoring, or visuals, use the [technical source map](references/technical-docs.md) to find and verify the implementation.

## Public repository boundaries

- Keep API keys, tokens, passwords (including lobby passwords), Riot IDs in `name#tag` form, real player names, user-specific Windows paths, local SQLite data, and all mentions of private or ignored files and folders out of documentation. Use neutral placeholders and synthetic examples. Apply the same rule to logs, payloads, and screenshots used as evidence.
- Omit references to the retired Vercel deployment and the old Noxus theme. Use `DESIGN.md` for The Obsidian Archive and cross-check active renderer styles.
- Leave `docs/screenshots/` untouched unless the user explicitly requests screenshots. Keep `data/` read-only. Derive database documentation from source and tests.
- Never add Claude or Codex as co-author in files or commits. Require an explicit user instruction before `git commit`, `git push`, tagging, or publishing.

## Before handing off

- Review the diff for stale claims, broken paths or links, unverifiable promises, and private material.
- Check release eligibility, dates, heading and bullet format, and the five-version limit when relevant.
- Report changed files or audit findings. State the target version or revision and any verification still missing.
