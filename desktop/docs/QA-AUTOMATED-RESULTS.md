# QA automated results

Generated: 2026-08-23T19:34:45.578Z

| Check | Result | Detail |
|-------|--------|--------|
| vendor/ present | ✅ |  |
| vendor/dist/index.html | ✅ |  |
| dist-electron/main.cjs | ✅ |  |
| release Setup.exe | ❌ | run npm run desktop:pack |
| win-unpacked resources/vendor/dist | ❌ |  |
| vendor paths → app-data | ✅ |  |
| API token in app dir root | ✅ |  |
| vendor npm test | ✅ | 124 passed |
| vendor npm run build | ✅ |  |
| migrate:dry-run exits 0 | ✅ |  |
| GET /api/journal without token → 401 | ❌ | The requested module 'electron' does not provide an export named 'app' |
| PIN stripped in browser migration filter | ✅ |  |

## Manual checklist

See [QA-CHECKLIST.md](./QA-CHECKLIST.md) for UI/profile flows (PIN, HL sync, MultiCharts, tray, …).

Command: `npm run qa`
