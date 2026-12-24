# Trader Journal Lite

**Версия:** 1.0.0-lite · **Лицензия:** [PolyForm Noncommercial 1.0.0](LICENSE)

Локальный торговый журнал для учёта сделок, spot-позиций и портфеля. Данные хранятся **только на вашем компьютере** (`%LOCALAPPDATA%\TraderJournalLite`). Исходный код открыт, чтобы вы могли **проверить**, что приложение не отправляет журнал, ключи и профили на сторонние сервера втайне. Публичные API (котировки, календарь и т.п.) используются только там, где это явно нужно интерфейсу.

> Бесплатно для личного некоммерческого использования. Коммерческое использование и перепродажа запрещены лицензией.

## Lite и Pro

| Возможность | Lite (этот репозиторий) | Trader Journal Pro |
|-------------|-------------------------|-------------------|
| Хранение данных | 100 % локально | 100 % локально |
| Дашборд | 4 открытых блока; остальные 17 — превью с замком | Все **21** блок мозаики |
| Журнал / Spot | До **10** сделок каждый | Без лимита |
| Мультиграфики | Сетка **1–2** | Сетка **4–10** |
| Календарь, портфель, рынки, анализ, аналитика | ✓ | ✓ |
| Ценовые алерты | До **2** правил | Без лимита |
| Блокнот | До **3** записей | Без лимита |
| Демо-данные | Встроенная загрузка при пустом журнале | — |
| Синхронизация кошельков и бирж | Заглушка Pro | Hyperliquid, Aster, импорт бирж |
| MonitorDash, Whale Monitor | Заглушка Pro | ✓ |
| Paper-боты, Telegram-наблюдение | Заглушка Pro | ✓ |
| Мини-виджет сделок (Windows) | — | ✓ |

Пункты меню с бейджем **PRO** открывают экран «доступно в Pro» — без скрытого Pro-кода в Lite-сборке.

## Быстрый старт из исходников

Требуется **Node.js 20+** и npm.

```powershell
git clone https://github.com/ZaQQQi/trader-journal-lite.git
cd trader-journal-lite
npm install
npm run dev
```

Приложение откроется в браузере на **http://127.0.0.1:5179**. Профиль защищается локальным PIN/паролем; данные лежат в `%LOCALAPPDATA%\TraderJournalLite`.

Полезные команды:

```powershell
npm test              # unit-тесты
npm run build         # production-сборка UI
npm run desktop:sync  # синхронизировать UI/server в desktop/vendor
npm run desktop:dev   # Electron desktop:dev (API 5189, UI 5188)
```

Подробнее про desktop-контур: [desktop/README.md](desktop/README.md).

## Установщик Windows (.exe)

Готовый установщик публикуется в **Releases** (раздел релизов репозитория). После установки приложение слушает **127.0.0.1:5179** и использует ту же папку данных `TraderJournalLite`.

**Windows SmartScreen:** бинарь не подписан дорогим EV-сертификатом (типично для инди-софта). Windows может показать предупреждение «Неизвестный издатель». Это ожидаемо: скачивайте только с официального релиза, при необходимости нажмите «Подробнее» → «Выполнить в любом случае». Мы не просим отключать защиту системы.

Сборка установщика у себя (опционально):

```powershell
npm run desktop:sync
npm install --prefix desktop
npm run desktop:pack --prefix desktop
```

Артефакт: `desktop/release/`.

## Скриншоты

### Дашборд Lite (демо-данные)
![Trader Journal Lite — Dashboard](docs/screenshots/dashboard.png)

### Журнал сделок
![Trader Journal Lite — Trade Journal](docs/screenshots/journal.png)

### Мультиграфики (сетка 1–2 в Lite, 4–10 в Pro)
![Trader Journal Lite — MultiCharts](docs/screenshots/multicharts.png)

### Превью Pro: Мультиграфики (сетка на 10 графиков)
![Trader Journal Pro Preview — MultiCharts 10](docs/screenshots/multicharts-pro.png)

### Превью Pro: MonitorDash (аналитика кошелька Hyperliquid)
![Trader Journal Pro Preview — MonitorDash](docs/screenshots/pro-preview.png)

## Структура и изоляция

- **Lite** не использует папку и порт полной версии Pro (`TraderJournal`, `:5175`).
- Секреты API (если вы их добавите сами) остаются в локальном хранилище профиля; в репозитории нет `.env` с ключами.

## Лицензия

Исходный код под [PolyForm Noncommercial License 1.0.0](LICENSE): проверка, обучение, личное хобби — можно; продажа продукта, SaaS и коммерческая перепродажа — нельзя. Полный текст — в файле `LICENSE`.

---

## English (short)

**Trader Journal Lite** is a local-first trading journal (trades, spot, portfolio). Data stays on your PC under `%LOCALAPPDATA%\TraderJournalLite`. Source is open so you can audit behavior—no hidden exfiltration of journals or keys. Public market APIs are used only where the UI needs quotes/calendar data.

- **Run from source:** `npm install` → `npm run dev` → http://127.0.0.1:5179  
- **Lite limits:** dashboard 4 blocks, 10 journal/spot rows, multi-charts 1–2, 2 alerts, 3 notepad entries, demo trades. Pro unlocks full dashboard, wallet/exchange sync, bots, whale tools, widgets.  
- **License:** PolyForm Noncommercial 1.0.0 — free personal use; no commercial use or resale.  
- **Windows installer:** see Releases; SmartScreen may warn on unsigned indie builds—download only from official releases.