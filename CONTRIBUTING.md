# Contributing

## Reporting a bug or suggesting a feature

Use [Discussions](https://github.com/dxmegg/Rift-Records/discussions). For a bug, include:

- the app version and the steps that lead to the problem,
- what you expected and what happened,
- if it helps, the report from **Settings → Diagnostics** (**Copy report**) and `errors.log` from the logs folder.

Discussions are public. Check what you paste: logs can contain player names, and the diagnostics report contains paths with your Windows user name.

Security problems go elsewhere, see [SECURITY.md](SECURITY.md).

## Pull requests

Talk about the idea in Discussions first. A pull request that was not discussed may be declined.

Branch from `redesign` and target it.

## Running the app

Windows 10/11 (64-bit) with Node.js:

```
npm install
npm run rebuild
npm run dev
```

## Before opening a pull request

```
npm test
npm run typecheck
npm run lint
npm run format:check
```

`npm run format` fixes formatting. Write code, comments and commit messages in English; commit messages look like `fix — what changed`.
