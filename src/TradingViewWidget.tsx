import { memo, useEffect, useMemo, useRef } from 'react';
import type { AppTheme } from '@/preferencesStorage';
import { useDeferredMount } from '@/useDeferredMount';
import { fixLegacyTvSymbol, toTradingViewSymbol } from '@/chartTvSymbol';

const TV_EMBED_HOST = 'https://s.tradingview.com';

function tvWidgetTheme(theme: AppTheme): 'dark' | 'light' {
  return theme === 'win98' ? 'light' : 'dark';
}

function normalizeTvWidgetSymbol(symbol: string): string {
  const trimmed = symbol.trim();
  if (!trimmed) return '';
  if (trimmed.includes(':')) return fixLegacyTvSymbol(trimmed);
  return fixLegacyTvSymbol(toTradingViewSymbol(trimmed));
}

function buildAdvancedChartIframeSrc(options: {
  symbol: string;
  interval: string;
  theme: 'dark' | 'light';
  locale: string;
  drawingTools?: boolean;
  compact?: boolean;
}): string {
  const { symbol, interval, theme, locale, drawingTools = true, compact = false } = options;
  const settings: Record<string, unknown> = {
    autosize: true,
    width: '100%',
    height: '100%',
    symbol,
    interval,
    timezone: 'Etc/UTC',
    theme,
    style: '1',
    enable_publishing: false,
    allow_symbol_change: false,
    hide_side_toolbar: !drawingTools,
    hide_top_toolbar: true,
    save_image: false,
    calendar: false,
    withdateranges: false,
    hide_legend: compact,
    hide_logo: true,
    hide_volume: false,
    copyrightStyles: {
      parent: {
        fontSize: '0px',
        color: 'transparent',
        opacity: '0',
        display: 'none',
        visibility: 'hidden',
        height: '0px',
        width: '0px',
      },
      content: {
        fontSize: '0px',
        color: 'transparent',
        opacity: '0',
        display: 'none',
      },
    },
    disabled_features: [
      'header_interval_dialog_button',
      ...(drawingTools ? [] : (['left_toolbar'] as const)),
      'control_bar',
      'header_undo_redo',
      'timeframes_toolbar',
      'header_symbol_search',
      'symbol_search_hot_key',
      'header_chart_type',
      'header_compare',
      'display_market_status',
      'edit_buttons_in_legend',
      ...(compact
        ? ([
            'create_volume_indicator_by_default',
            'countdown',
            'popup_hints',
            'header_settings',
            'header_indicators',
            'legend_context_menu',
          ] as const)
        : []),
    ],
    support_host: 'https://www.tradingview.com',
    backgroundColor: '#000000',
    gridColor: '#1f1f1f',
    utm_source: 'trader-journal',
    utm_medium: 'widget_new',
    utm_campaign: 'advanced-chart',
  };

  const url = new URL(`${TV_EMBED_HOST}/embed-widget/advanced-chart/`);
  url.searchParams.set('locale', locale);
  url.searchParams.set('symbol', symbol);
  url.hash = encodeURIComponent(JSON.stringify(settings));
  return url.toString();
}

function disposeTradingViewFrame(frame: HTMLIFrameElement): void {
  frame.src = 'about:blank';
  try {
    frame.contentWindow?.stop?.();
  } catch {
    /* cross-origin */
  }
  frame.remove();
}

type Props = {
  symbol: string;
  interval?: string;
  appTheme: AppTheme;
  locale?: 'ru' | 'en';
  className?: string;
  deferMount?: boolean;
  /** Stagger iframe load across tiles (ms). */
  mountDelayMs?: number;
  fill?: boolean;
  slotId?: string;
  /** false — iframe не создаётся (экономия RAM). */
  active?: boolean;
  /** Облегчённый режим для multi-grid (меньше UI TradingView). */
  compact?: boolean;
  /** Боковая панель рисования (только в текущей сессии, без сохранения). */
  drawingTools?: boolean;
};

function TradingViewWidgetInner({
  symbol,
  interval = '60',
  appTheme,
  locale = 'ru',
  className,
  fill = false,
  slotId = '0',
  drawingTools = true,
  compact = false,
  active = true,
}: Props) {
  const tvSymbol = normalizeTvWidgetSymbol(symbol);
  const storageSlotId = slotId.trim() || '0';
  const fallbackHeight = 220;
  const containerRef = useRef<HTMLDivElement>(null);

  const iframeSrc = useMemo(() => {
    if (!tvSymbol) return '';
    return buildAdvancedChartIframeSrc({
      symbol: tvSymbol,
      interval,
      theme: tvWidgetTheme(appTheme),
      locale,
      drawingTools,
      compact,
    });
  }, [tvSymbol, interval, appTheme, locale, drawingTools, compact]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !iframeSrc || !tvSymbol || !active) return;

    const frame = document.createElement('iframe');
    frame.setAttribute('data-tv-slot', storageSlotId);
    frame.title = `TradingView ${tvSymbol}`;
    frame.className = 'block h-full w-full overflow-hidden rounded-lg border-0 bg-ink-950';
    frame.setAttribute('allowfullscreen', 'true');
    frame.setAttribute('scrolling', 'no');
    frame.referrerPolicy = 'no-referrer-when-downgrade';
    frame.allow = 'fullscreen';
    frame.loading = 'lazy';
    frame.src = iframeSrc;
    container.replaceChildren(frame);

    return () => {
      disposeTradingViewFrame(frame);
      if (container.isConnected) {
        container.replaceChildren();
      }
    };
  }, [iframeSrc, storageSlotId, tvSymbol, active]);

  if (!tvSymbol) {
    return (
      <div
        className={`flex items-center justify-center rounded-lg border border-ink-800 bg-ink-950 text-xs text-ink-500 ${className ?? ''}`}
        style={{ minHeight: fallbackHeight }}
      >
        —
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`overflow-hidden rounded-lg bg-ink-950 ${className ?? ''}`}
      style={
        fill
          ? { height: '100%', minHeight: 180 }
          : { height: fallbackHeight, minHeight: 180 }
      }
      data-tv-slot={storageSlotId}
      data-tv-symbol={tvSymbol}
    />
  );
}

export default memo(function TradingViewWidget({
  deferMount = true,
  mountDelayMs = 0,
  active = true,
  ...props
}: Props) {
  const ready = useDeferredMount(deferMount && active ? mountDelayMs : 0);
  if (!active) {
    return (
      <div
        className={`flex min-h-[180px] items-center justify-center rounded-lg border border-dashed border-ink-800 bg-ink-950/80 text-xs text-ink-500 ${props.className ?? ''}`}
      >
        …
      </div>
    );
  }
  if (deferMount && !ready) {
    return (
      <div
        className={`flex min-h-[180px] items-center justify-center rounded-lg border border-ink-800 bg-ink-950 text-xs text-ink-500 ${props.className ?? ''}`}
      >
        …
      </div>
    );
  }
  return <TradingViewWidgetInner {...props} />;
});

export { normalizeTvWidgetSymbol };
