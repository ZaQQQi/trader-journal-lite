# QA checklist (desktop parity)

Baseline — текущий journal (версия в корневом `package.json`). Automated subset: `npm run qa` → `docs/QA-AUTOMATED-RESULTS.md`.

**Legend:** `[auto]` = covered by `npm run qa` · `[manual]` = проверить в UI

## Профиль / vault `[manual]`

- [ ] Регистрация, код восстановления
- [ ] Вход / lock / unlock (PIN **4 цифры**)
- [ ] Автосохранение при закрытии
- [ ] Emergency ZIP export / import
- [ ] Restore из JSON backup

## Journal `[manual]`

- [ ] CRUD сделок, CSV import
- [ ] HL / Aster sync (если настроено)
- [ ] Live positions и цены на экране journal

## Spot / Portfolio `[manual]`

- [ ] Spot CRUD, portfolio sync, delete dialog
- [ ] Portfolio holdings, CSV

## UI / navigation `[manual]`

- [ ] Все экраны sidebar
- [ ] MultiCharts (в окне + отдельное окно)
- [ ] **Telegram ticker** (не удалять / не ломать)
- [ ] Settings, Data storage modal

## Security

- [x] `[auto]` GET `/api/journal` без token → 401
- [x] `[auto]` PIN strip в migration browser filter
- [ ] `[manual]` Emergency export без PIN в browser snapshot

## Desktop-specific

- [x] `[auto]` vendor test + build green
- [x] `[auto]` Setup.exe + unpacked layout
- [ ] `[manual]` Запуск установленного .exe без Node в PATH
- [ ] `[manual]` Tray icon, quit
- [ ] `[manual]` Мигратор: journal data видны после `migrate:apply`

## Sign-off

| | Дата | OK |
|---|------|-----|
| Automated (`npm run qa`) | 2026-08-23 | 12/12 ✅ |
| Manual (Di) | | |
