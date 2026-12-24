import sharp from 'sharp';

const input = process.argv[2];
const output = process.argv[3];

if (!input || !output) {
  console.error('Usage: node photo-bw-portrait.mjs <input> <output>');
  process.exit(1);
}

const meta = await sharp(input).metadata();
const width = meta.width ?? 768;
const height = meta.height ?? 1024;

const base = await sharp(input)
  .rotate()
  .removeAlpha()
  .median(3)
  .linear(1.02, -18)
  .modulate({ brightness: 0.92, saturation: 0.85 })
  .greyscale()
  .linear(1.18, -28)
  .gamma(1.35)
  .sharpen({ sigma: 0.75, m1: 0.35, m2: 0.2, x1: 2, y2: 10, y3: 18 })
  .resize({
    width: width * 2,
    height: height * 2,
    kernel: sharp.kernel.lanczos3,
  })
  .sharpen({ sigma: 0.45, m1: 0.18, m2: 0.1 })
  .png()
  .toBuffer();

const vignetteSvg = `
<svg width="${width * 2}" height="${height * 2}">
  <defs>
    <radialGradient id="v" cx="50%" cy="42%" r="72%">
      <stop offset="35%" stop-color="white"/>
      <stop offset="100%" stop-color="black"/>
    </radialGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#v)"/>
</svg>`;

let pipeline = sharp(base).composite([
  {
    input: Buffer.from(vignetteSvg),
    blend: 'multiply',
  },
]);

const ext = output.toLowerCase();
if (ext.endsWith('.png')) {
  await pipeline.png({ compressionLevel: 6, adaptiveFiltering: true }).toFile(output);
} else {
  await pipeline.jpeg({ quality: 98, mozjpeg: true, chromaSubsampling: '4:4:4' }).toFile(output);
}

const outMeta = await sharp(output).metadata();
console.log(JSON.stringify({ input, output, width: outMeta.width, height: outMeta.height }));
