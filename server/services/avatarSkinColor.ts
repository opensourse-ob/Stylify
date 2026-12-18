import sharp from "sharp";

type Lab = [number, number, number];
export type FacePoint = [number, number];
export type FaceSamples = { eyes: [FacePoint, FacePoint]; mouth: FacePoint };

const clamp = (value: number, minimum: number, maximum: number) => Math.max(minimum, Math.min(maximum, value));
const linear = (byte: number) => {
  const value = byte / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};
const srgb = (value: number) => Math.round(255 * clamp(
  value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055, 0, 1,
));
const threshold = 6 / 29;
const labCurve = (value: number) => value > threshold ** 3
  ? Math.cbrt(value) : value / (3 * threshold ** 2) + 4 / 29;
const inverseLabCurve = (value: number) => value > threshold
  ? value ** 3 : 3 * threshold ** 2 * (value - 4 / 29);

function toLab(buffer: Buffer, offset: number): Lab {
  const r = linear(buffer[offset]);
  const g = linear(buffer[offset + 1]);
  const b = linear(buffer[offset + 2]);
  const x = labCurve((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
  const y = labCurve(0.2126729 * r + 0.7151522 * g + 0.0721750 * b);
  const z = labCurve((0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

function toRgb([l, a, b]: Lab) {
  const yCurve = (l + 16) / 116;
  const x = 0.95047 * inverseLabCurve(yCurve + a / 500);
  const y = inverseLabCurve(yCurve);
  const z = 1.08883 * inverseLabCurve(yCurve - b / 200);
  return [
    srgb(3.2404542 * x - 1.5371385 * y - 0.4985314 * z),
    srgb(-0.9692660 * x + 1.8760108 * y + 0.0415560 * z),
    srgb(0.0556434 * x - 0.2040259 * y + 1.0572252 * z),
  ];
}

function median(values: number[]) {
  const ordered = values.sort((a, b) => a - b);
  return (ordered[Math.floor((ordered.length - 1) / 2)] + ordered[Math.floor(ordered.length / 2)]) / 2;
}

function measurePatches(
  image: Buffer, width: number, height: number, points: readonly (readonly [number, number])[], radius: number,
  mask?: Buffer,
): Lab | null {
  const medians: Lab[] = [];
  for (const [x, y] of points) {
    if (![x, y].every(Number.isFinite) || x < radius || y < radius
      || x >= width - radius - 1 || y >= height - radius - 1) return null;
    const samples: Lab[] = [];
    for (let row = Math.round(y) - radius; row <= Math.round(y) + radius; row++) {
      for (let col = Math.round(x) - radius; col <= Math.round(x) + radius; col++) {
        const pixel = row * width + col;
        const offset = pixel * 4;
        if (image[offset + 3] !== 255 || (mask && mask[pixel] < 200)) continue;
        const lab = toLab(image, offset);
        // Reject severe clipping and strong color outliers, without selecting a target skin tone.
        if (lab[0] >= 12 && lab[0] <= 96 && Math.abs(lab[1]) < 45 && Math.abs(lab[2]) < 55) {
          samples.push(lab);
        }
      }
    }
    if (samples.length < (2 * radius + 1) ** 2 * 0.7) return null;
    const center = [0, 1, 2].map(channel => median(samples.map(sample => sample[channel]))) as Lab;
    if (median(samples.map(sample => Math.hypot(...sample.map((value, i) => value - center[i])))) > 7) {
      return null;
    }
    medians.push(center);
  }
  const first = medians[0];
  if (medians.some(sample => Math.hypot(...sample.map((value, i) => value - first[i])) > 18)) return null;
  return [0, 1, 2].map(channel => median(medians.map(sample => sample[channel]))) as Lab;
}

export async function readSkinMask(bytes: Buffer, width: number, height: number) {
  const image = sharp(bytes);
  const metadata = await image.metadata();
  if (metadata.format !== "png" || metadata.width !== width || metadata.height !== height
    || metadata.channels !== 1 || metadata.depth !== "uchar") {
    throw new Error("Skin mask must be a native-size, 8-bit grayscale PNG.");
  }
  return image.greyscale().raw().toBuffer();
}

export function matchAvatarSkin(
  base: Buffer, donor: Buffer, mask: Buffer, width: number, height: number,
  face: FaceSamples | null, neck: readonly (readonly [number, number])[],
) {
  if (mask.length !== width * height || !mask.includes(0) || !mask.includes(255)) {
    return { status: "invalid-mask" } as const;
  }
  for (let pixel = 0; pixel < mask.length; pixel++) {
    if (mask[pixel] && base[pixel * 4 + 3] !== 255) return { status: "invalid-mask" } as const;
  }
  if (!face) return { status: "unreliable-sample" } as const;
  const [left, right] = [...face.eyes].sort((a, b) => a[0] - b[0]);
  const eyeSpan = right[0] - left[0];
  if (eyeSpan < 20 || Math.abs(left[1] - right[1]) > eyeSpan * 0.22) {
    return { status: "unreliable-sample" } as const;
  }
  const cheeks: FacePoint[] = [left, right].map(([x, y], i) => [
    x + (i === 0 ? -1 : 1) * eyeSpan * 0.14,
    y + (face.mouth[1] - y) * 0.49,
  ]);
  const target = measurePatches(donor, width, height, cheeks, clamp(Math.round(eyeSpan / 12), 3, 7));
  const source = measurePatches(base, width, height, neck, 4, mask);
  if (!target || !source) return { status: "unreliable-sample" } as const;
  const delta: Lab = [
    clamp(target[0] - source[0], -4, 4),
    clamp(target[1] - source[1], -12, 12),
    clamp(target[2] - source[2], -12, 12),
  ];
  for (let pixel = 0; pixel < mask.length; pixel++) {
    const weight = mask[pixel] / 255;
    if (!weight) continue;
    const offset = pixel * 4;
    const lab = toLab(base, offset);
    const rgb = toRgb(lab.map((value, channel) => value + weight * delta[channel]) as Lab);
    for (let channel = 0; channel < 3; channel++) base[offset + channel] = rgb[channel];
  }
  return { status: "applied", delta } as const;
}
