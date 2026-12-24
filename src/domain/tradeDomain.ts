import { type Trade, migrateTrade } from '@/types';

/**
 * Парсинг сырых данных сделок с применением миграций.
 */
export function parseTrades(raw: string): Trade[] {
  try {
    const parsed = JSON.parse(raw) as Partial<Trade>[];
    if (!Array.isArray(parsed)) return [];
    // Используем migrateTrade для каждого элемента, приводя его к правильному виду.
    // migrateTrade ожидает Partial<Trade> & { id: string }
    return parsed.map((p) => {
      const item = p as Partial<Trade> & { id: string };
      return migrateTrade(item);
    });
  } catch {
    return [];
  }
}

/**
 * Подготовка сделок перед сохранением (например, сортировка).
 */
export function prepareTradesBeforeSave(trades: Trade[]): Trade[] {
  // В текущей реализации storage.ts не было подготовки,
  // но теперь мы можем легко добавить её здесь (например, сортировку по времени).
  return trades;
}
