# Contributing to HoleWatch

Thanks for helping. Bug reports, ideas, documentation fixes and code are all welcome.

## Report a bug or ask for a feature

[Open an issue](https://github.com/ammaraltahan/holewatch/issues/new/choose) and pick the matching form. For a bug, include:

- Your server type and version (Pi-hole v6.x or AdGuard Home v0.107.x) and how you reach it (LAN, Tailscale, HTTPS).
- Your phone, OS version and the HoleWatch version.
- What you did, what you expected and what happened. A screenshot helps. Please remove addresses and passwords first.

For security problems, don't open a public issue. Follow [SECURITY.md](SECURITY.md).

## Set up

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) to run the app (you don't need a Pi-hole or AdGuard Home: `npm run demo` starts a fake one), and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the code is organized.

## Send a pull request

1. Fork the repository and create a branch from the latest `main`. Use one branch per change.
2. Make your change. Keep it focused: one fix or feature per pull request is easier to review.
3. Run the checks:
   ```bash
   npm run typecheck
   npm test
   ```
4. Try the change in the app if it touches the UI or talks to a server, and say in the pull request which server and version you tried it with.
5. Open the pull request against `main` and fill in the template.

### Guidelines

- Follow the existing structure and style. TypeScript is strict; avoid `any`.
- Server code lives in `src/servers/<name>/`. Endpoints are plain RTK Query (`query` plus `transformResponse`); use `queryFn` with `fetchWithBQ` only for an operation that needs several requests.
- Shared features go through the shared contract in `src/servers/types.ts`, so every server provides them. Features only one service has live in that service's own slice.
- Add or update unit tests for parsing and validation logic.
- If a feature needs new server data, add it to `scripts/demo-server.mjs` too, so others can try it without a real server.
- Don't add analytics, tracking or any network request to a server other than the one the user added.
- Write commit messages that say what changed and why, in the imperative ("Add AdGuard rule parser").

## Code of conduct

By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

By contributing you agree that your contribution is released under the [MIT License](LICENSE).
