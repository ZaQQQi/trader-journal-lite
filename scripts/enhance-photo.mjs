import sharp from 'sharp';

const input = process.argv[2];
const output = process.argv[3];
const strength = process.argv[4] ?? 'hq';

if (!input || !output) {
  console.error('Usage: node enhance-photo.mjs <input> <output> [soft|lift|hq]');
  process.exit(1);
}

const image = sharp(input);
const meta = await image.metadata();
const width = meta.width ?? 768;
const height = meta.height ?? 1024;

let pipeline = image.rotate().removeAlpha();

if (strength === 'hq') {
  pipeline = pipeline
    .median(3)
    .linear(1.14, -22)
    .modulate({ brightness: 1.06, saturation: 1.05 })
    .recomb([
      [1.02, 0.01, 0],
      [0.01, 1.0, 0],
      [0, 0.01, 0.98],
    ])
    .sharpen({ sigma: 0.9, m1: 0.45, m2: 0.3, x1: 2, y2: 10, y3: 20 })
    .resize({
      width: width * 2,
      height: height * 2,
      kernel: sharp.kernel.lanczos3,
    })
    .sharpen({ sigma: 0.7, m1: 0.25, m2: 0.15, x1: 2, y2: 8, y3: 16 });
} else if (strength === 'lift') {
  pipeline = pipeline
    .linear(1.12, -18)
    .modulate({ brightness: 1.07, saturation: 1.04 })
    .recomb([
      [1.015, 0.008, 0],
      [0.008, 1.0, 0],
      [0, 0.008, 0.985],
    ])
    .sharpen({ sigma: 0.5, m1: 0.35, m2: 0.2 });
} else {
  pipeline = pipeline
    .linear(1.06, -10)
    .modulate({ brightness: 1.05, saturation: 1.05 })
    .recomb([
      [1.02, 0.01, 0],
      [0.01, 1.0, 0],
      [0, 0.01, 0.98],
    ])
    .sharpen({ sigma: 0.6, m1: 0.4, m2: 0.25 });
}

const ext = output.toLowerCase();
if (ext.endsWith('.png')) {
  await pipeline.png({ compressionLevel: 6, adaptiveFiltering: true }).toFile(output);
} else {
  await pipeline.jpeg({ quality: 98, mozjpeg: true, chromaSubsampling: '4:4:4' }).toFile(output);
}

const outMeta = await sharp(output).metadata();
console.log(
  JSON.stringify({
    input,
    output,
    mode: strength,
    width: outMeta.width,
    height: outMeta.height,
  }),
);
