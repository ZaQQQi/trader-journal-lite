import sharp from 'sharp';

const input = process.argv[2];
const output = process.argv[3];

if (!input || !output) {
  console.error('Usage: node photo-bw.mjs <input> <output>');
  process.exit(1);
}

const meta = await sharp(input).metadata();
const width = meta.width ?? 768;
const height = meta.height ?? 1024;

let pipeline = sharp(input)
  .rotate()
  .removeAlpha()
  .median(3)
  .linear(1.1, -14)
  .modulate({ brightness: 1.04 })
  .greyscale()
  .recomb([
    [0.38, 0.5, 0.12],
    [0.38, 0.5, 0.12],
    [0.38, 0.5, 0.12],
  ])
  .linear(1.08, -8)
  .sharpen({ sigma: 0.85, m1: 0.4, m2: 0.25, x1: 2, y2: 10, y3: 18 })
  .resize({
    width: width * 2,
    height: height * 2,
    kernel: sharp.kernel.lanczos3,
  })
  .sharpen({ sigma: 0.55, m1: 0.2, m2: 0.12 });

const ext = output.toLowerCase();
if (ext.endsWith('.png')) {
  await pipeline.png({ compressionLevel: 6, adaptiveFiltering: true }).toFile(output);
} else {
  await pipeline.jpeg({ quality: 98, mozjpeg: true, chromaSubsampling: '4:4:4' }).toFile(output);
}

const outMeta = await sharp(output).metadata();
console.log(JSON.stringify({ input, output, width: outMeta.width, height: outMeta.height }));
