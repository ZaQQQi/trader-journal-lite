import { memo } from 'react';
import { ExternalLink, Loader2, Send } from 'lucide-react';
import { formatTelegramAge, useTelegramFeed } from '@/useTelegramFeed';
import { safeHttpUrl } from '@/safeHttpUrl';
import type { TelegramPost } from '@/telegramTypes';

type Props = {
  channels: string[];
  enabled?: boolean;
};

function TelegramTickerItem({ post }: { post: TelegramPost }) {
  const label = post.channelTitle ?? `@${post.channel}`;
  const href = safeHttpUrl(post.url);
  const inner = (
    <>
      <span className="font-semibold text-accent">{label}</span>
      <span className="max-w-[min(42rem,70vw)] truncate">{post.text}</span>
      <span className="text-ink-600">{formatTelegramAge(post.publishedAt)}</span>
      {href ? <ExternalLink size={11} className="text-ink-600" /> : null}
      <span className="text-ink-700">|</span>
    </>
  );

  if (!href) {
    return (
      <span className="inline-flex shrink-0 items-center gap-2 px-4 text-xs text-ink-300">{inner}</span>
    );
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex shrink-0 items-center gap-2 px-4 text-xs text-ink-300 transition hover:text-ink-100"
    >
      {inner}
    </a>
  );
}

export default memo(function TelegramNewsTicker({ channels, enabled = true }: Props) {
  const active = enabled && channels.length > 0;
  const { items, loading, error } = useTelegramFeed(channels, active);

  if (!active) return null;
  if (!loading && items.length === 0 && !error) return null;

  const track = items.length > 0 ? [...items, ...items] : [];

  return (
    <div
      className="relative shrink-0 overflow-hidden border-b border-ink-800 bg-ink-900/80"
      aria-label="Новости Telegram"
    >
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-8 bg-gradient-to-r from-ink-900 to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-8 bg-gradient-to-l from-ink-900 to-transparent" />

      <div className="flex h-8 items-center">
        <div className="flex shrink-0 items-center gap-1.5 border-r border-ink-800 px-3 text-[10px] font-medium uppercase tracking-wide text-ink-500">
          {loading && items.length === 0 ? (
            <Loader2 size={11} className="animate-spin text-accent" />
          ) : (
            <Send size={11} className="text-accent" />
          )}
          <span className="hidden sm:inline">TG</span>
        </div>

        <div className="ticker-viewport min-w-0 flex-1 overflow-hidden">
          {loading && items.length === 0 ? (
            <div className="px-4 text-xs text-ink-500">Загрузка Telegram…</div>
          ) : error && items.length === 0 ? (
            <div className="px-4 text-xs text-ink-500">{error}</div>
          ) : (
            <div className="telegram-ticker-track ticker-track flex w-max items-center py-1.5">
              {track.map((post, i) => (
                <TelegramTickerItem key={`${post.id}-${i}`} post={post} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
