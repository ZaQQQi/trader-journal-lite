type Props = {
  asset: string;
  size?: number;
};

function hue(asset: string): number {
  let h = 0;
  for (let i = 0; i < asset.length; i++) h = (h * 31 + asset.charCodeAt(i)) >>> 0;
  return h % 360;
}

export default function AssetAvatar({ asset, size = 28 }: Props) {
  const letters = asset.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || '?';
  const bg = `hsl(${hue(asset)} 42% 28%)`;
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-ink-100"
      style={{ width: size, height: size, background: bg }}
    >
      {letters}
    </span>
  );
}
