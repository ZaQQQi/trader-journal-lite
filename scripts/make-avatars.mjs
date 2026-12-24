import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const input = process.argv[2];
const outDir = process.argv[3] ?? 'public/avatars';

if (!input) {
  console.error('Usage: node make-avatars.mjs <input> [outDir]');
  process.exit(1);
}

await mkdir(outDir, { recursive: true });

const meta = await sharp(input).metadata();
const width = meta.width ?? 682;
const height = meta.height ?? 1024;

const enhanced = sharp(input)
  .rotate()
  .removeAlpha()
  .median(2)
  .linear(1.08, -12)
  .modulate({ brightness: 1.04, saturation: 1.03 })
  .sharpen({ sigma: 0.6, m1: 0.35, m2: 0.2 });

/** Telegram — tight face + shoulders, 512×512 (app crops to circle). */
const tgSize = Math.round(width * 0.72);
const tgLeft = Math.round((width - tgSize) / 2);
const tgTop = Math.round(height * 0.04);

const tgPath = path.join(outDir, 'avatar-telegram.jpg');
await enhanced
  .clone()
  .extract({ left: tgLeft, top: tgTop, width: tgSize, height: tgSize })
  .resize(512, 512, { kernel: sharp.kernel.lanczos3 })
  .sharpen({ sigma: 0.35, m1: 0.2, m2: 0.1 })
  .jpeg({ quality: 95, mozjpeg: true, chromaSubsampling: '4:4:4' })
  .toFile(tgPath);

/** VK — wider crop with phone and upper body, 512×512. */
const vkSize = Math.min(width, Math.round(width * 0.95));
const vkLeft = Math.round((width - vkSize) / 2);
const vkTop = Math.round(height * 0.015);

const vkPath = path.join(outDir, 'avatar-vk.jpg');
await enhanced
  .clone()
  .extract({ left: vkLeft, top: vkTop, width: vkSize, height: vkSize })
  .resize(512, 512, { kernel: sharp.kernel.lanczos3 })
  .sharpen({ sigma: 0.35, m1: 0.2, m2: 0.1 })
  .jpeg({ quality: 95, mozjpeg: true, chromaSubsampling: '4:4:4' })
  .toFile(vkPath);

/** Preview: how Telegram circle crop looks. */
const circleSvg = `
<svg width="512" height="512">
  <circle cx="256" cy="256" r="256" fill="white"/>
</svg>`;

const tgPreviewPath = path.join(outDir, 'avatar-telegram-preview.png');
await sharp(tgPath)
  .composite([{ input: Buffer.from(circleSvg), blend: 'dest-in' }])
  .png()
  .toFile(tgPreviewPath);

console.log(
  JSON.stringify({
    input,
    outDir,
    telegram: tgPath,
    vk: vkPath,
    telegramPreview: tgPreviewPath,
    source: { width, height },
    crops: {
      telegram: { left: tgLeft, top: tgTop, size: tgSize },
      vk: { left: vkLeft, top: vkTop, size: vkSize },
    },
  }),
);
