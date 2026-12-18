import { createHash } from 'node:crypto';
import { mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import OpenAI, { toFile } from 'openai';
import sharp from 'sharp';

const width = 1024;
const height = 1536;
const repo = await realpath(fileURLToPath(new URL('../../', import.meta.url)));
const photoTypes = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

const prompt = [
  "Use the first image as the fixed base avatar and the second image as the reference for the person's head and face.",
  'Preserve recognizable facial identity, face shape and proportions, expression, skin details, and existing makeup as closely as possible.',
  'Do not beautify, retouch, stylize, add makeup, or invent hairstyle details or hair length. Preserve the visible hair color and texture. Keep hair away from the face and behind both shoulders.',
  'Connect the head naturally to the template neck. Keep the shoulders, body, clothing, pose, background, scale, and framing unchanged as closely as possible.',
].join('\n\n');

function isWithin(directory, file) {
  const relative = path.relative(directory, file);
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

async function readPrivateFile(file) {
  if (!path.isAbsolute(file ?? '')) throw new Error('Supply absolute paths for private inputs.');
  const resolved = await realpath(file);
  if (isWithin(repo, resolved)) throw new Error('Keep experiment inputs outside the Stylify repository.');
  return readFile(resolved);
}

async function readVerifiedPng(entry) {
  const bytes = await readPrivateFile(entry?.path);
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (digest !== entry.sha256) throw new Error('The registered template or mask checksum did not match.');
  const metadata = await sharp(bytes).metadata();
  if (metadata.format !== 'png' || metadata.width !== width || metadata.height !== height) {
    throw new Error('The template and mask must be native 1024 × 1536 PNGs.');
  }
  return { bytes, metadata };
}

async function prepare(preset, photoPath) {
  if (!['rectangle', 'apple', 'pear'].includes(preset)) {
    throw new Error('This experiment accepts only Rectangle, Apple, or Pear.');
  }
  const registry = JSON.parse(await readPrivateFile(process.env.STYLIFY_TEMPLATE_AVATAR_REGISTRY));
  const approved = registry[preset];
  if (!approved?.template || !approved?.mask) throw new Error('This preset has no registered template and mask.');
  const [template, mask, photo] = await Promise.all([
    readVerifiedPng(approved.template),
    readVerifiedPng(approved.mask),
    readPrivateFile(photoPath),
  ]);
  if (!mask.metadata.hasAlpha) throw new Error('The mask must have an alpha channel.');
  const { channels } = await sharp(mask.bytes).stats();
  if (channels[3].min !== 0 || channels[3].max !== 255) {
    throw new Error('The mask must contain both editable and protected pixels.');
  }
  const format = (await sharp(photo).metadata()).format;
  const photoType = photoTypes[format];
  if (!photoType) throw new Error('Use a JPEG, PNG, or WebP reference photo.');
  return { template: template.bytes, mask: mask.bytes, photo, photoType, format };
}

async function main() {
  if (process.env.STYLIFY_ENABLE_TEMPLATE_AVATAR_EXPERIMENT !== 'true') {
    throw new Error('The template avatar experiment is disabled.');
  }
  const [mode, preset, photoPath, ...extra] = process.argv.slice(2);
  if (!['--check', '--request'].includes(mode) || !preset || !photoPath || extra.length) {
    throw new Error('Usage: templateAvatarReview.mjs (--check | --request) PRESET PHOTO_PATH');
  }
  const input = await prepare(preset, photoPath);
  if (mode === '--check') {
    console.log('Input checks passed. No API request was sent.');
    return;
  }

  const temp = await realpath(tmpdir());
  if (isWithin(repo, temp)) throw new Error('Use a temporary directory outside the Stylify repository.');
  const folder = await mkdtemp(path.join(temp, 'stylify-avatar-review-'));
  const client = new OpenAI({ maxRetries: 0 });
  const result = await client.images.edit({
    model: 'gpt-image-2',
    image: [
      await toFile(input.template, 'template.png', { type: 'image/png' }),
      await toFile(input.photo, 'reference.' + input.format, { type: input.photoType }),
    ],
    mask: await toFile(input.mask, 'head-mask.png', { type: 'image/png' }),
    prompt,
    size: '1024x1536',
    quality: 'high',
    output_format: 'png',
    n: 1,
  });
  const encoded = result.data?.[0]?.b64_json;
  if (!encoded) throw new Error('The request returned no image.');
  const png = Buffer.from(encoded, 'base64');
  const metadata = await sharp(png).metadata();
  if (metadata.format !== 'png' || metadata.width !== width || metadata.height !== height) {
    throw new Error('The result does not match the expected native PNG canvas.');
  }
  const output = path.join(folder, 'raw-review.png');
  await writeFile(output, png, { mode: 0o600, flag: 'wx' });
  console.log('Raw candidate for review: ' + output);
}

await main().catch((error) => {
  // API errors can include request details. Keep private inputs out of logs.
  console.error(error instanceof OpenAI.APIError
    ? 'The image edit request failed. No retry was sent.'
    : error?.code ? 'A local experiment input or output could not be accessed.' : error.message);
  process.exitCode = 1;
});
