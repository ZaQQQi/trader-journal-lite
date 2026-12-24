# Trader Journal Lite — Desktop (Electron)

Desktop shell for **Trader Journal Lite** in `desktop/`. Web dev in the repo root uses the same UI (`npm run dev`, port **5179**).

| | Path |
|---|------|
| **App data** | `%LOCALAPPDATA%\TraderJournalLite\` |
| **Packaged API/UI** | `http://127.0.0.1:5179` |
| **desktop:dev API** | `5189` (override `TJ_DESKTOP_API_PORT`) |
| **desktop:dev UI** | `5188` (Vite) |

## Quick start

From repo root:

```powershell
npm run desktop:sync
npm install --prefix desktop
npm run desktop:dev --prefix desktop
```

Installer (optional):

```powershell
npm run desktop:pack --prefix desktop
```

Auto-updates are **disabled** in Lite builds until a public release feed is configured.