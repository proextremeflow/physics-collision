# Security

- The game is a static page with no server component, no accounts, no telemetry and no network requests at runtime. The built file sets a Content-Security-Policy that blocks remote scripts and connections.
- Dependencies are pinned (`package.json`, `package-lock.json`); run `npm audit` before releases.
- `tools/serve.mjs` binds to 127.0.0.1 only, serves `dist/` read-only and rejects path traversal.
- Report vulnerabilities privately to the repository owner (GitHub security advisories), not in public issues.
