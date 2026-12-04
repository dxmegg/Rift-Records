# Contributing

Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Reporting a bug

[Open an issue](https://github.com/dxmegg/Rift-Records/issues/new/choose) with the bug report form. Include:

- the app version and the steps that lead to the problem,
- what you expected and what happened,
- if it helps, the report from **Settings → Diagnostics** (**Copy report**) and `errors.log` from the logs folder (**Settings → Diagnostics → Logs** opens it).

Issues are public. Check what you paste: logs can contain player names, and the diagnostics report contains paths with your Windows user name.

## Ideas and questions

Use [Discussions](https://github.com/dxmegg/Rift-Records/discussions).

Security problems go elsewhere, see [SECURITY.md](SECURITY.md).

## Pull requests

Talk about the idea in Discussions first. A pull request that was not discussed may be declined.

Branch from `redesign` and target it.

## Running the app

Windows 10/11 (64-bit) with Node.js 24 (the version the checks run on):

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

## License

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE), like the rest of the project.
