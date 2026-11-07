export type WearPngSourceMetadata = Readonly<{
  filename: string;
  width: number;
  height: number;
  byteSize: number;
  sha256: string;
  visiblePixelCount: number;
  transparentPixelCount: number;
  visiblePixelRatio: number;
  transparentPixelRatio: number;
}>;

export type WearPngValidationResult =
  | Readonly<{ status: "valid"; metadata: WearPngSourceMetadata; error: null }>
  | Readonly<{ status: "invalid"; metadata: Partial<WearPngSourceMetadata>; error: string }>;

export type WearPngInput = Blob & Readonly<{ name: string; type: string }>;

type DecodedRgba = Readonly<{
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
}>;

type ValidationDependencies = Readonly<{
  decode: (file: Blob) => Promise<DecodedRgba>;
  digest: (bytes: ArrayBuffer) => Promise<ArrayBuffer>;
}>;

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10] as const;

export function hasPngSignature(bytes: ArrayBuffer) {
  const view = new Uint8Array(bytes);
  return PNG_SIGNATURE.every((value, index) => view[index] === value);
}

export function analyzeAlphaPixels(pixels: Uint8ClampedArray) {
  if (pixels.length === 0 || pixels.length % 4 !== 0) {
    throw new Error("Decoded RGBA data has an invalid length.");
  }
  let visiblePixelCount = 0;
  let transparentPixelCount = 0;
  for (let index = 3; index < pixels.length; index += 4) {
    if (pixels[index] === 0) transparentPixelCount += 1;
    else visiblePixelCount += 1;
  }
  const pixelCount = pixels.length / 4;
  return {
    visiblePixelCount,
    transparentPixelCount,
    visiblePixelRatio: visiblePixelCount / pixelCount,
    transparentPixelRatio: transparentPixelCount / pixelCount,
  };
}

export function validateAlphaCoverage(alpha: ReturnType<typeof analyzeAlphaPixels>) {
  if (alpha.visiblePixelRatio < 0.01) return "Visible garment coverage must be at least 1%.";
  if (alpha.transparentPixelRatio < 0.05) return "Transparent background coverage must be at least 5%.";
  return null;
}

function toLowerHex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes), (value) => value.toString(16).padStart(2, "0")).join("");
}

async function decodeRgba(file: Blob): Promise<DecodedRgba> {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Canvas pixel decoding is unavailable.");
    context.drawImage(bitmap, 0, 0);
    return {
      width: bitmap.width,
      height: bitmap.height,
      pixels: context.getImageData(0, 0, bitmap.width, bitmap.height).data,
    };
  } finally {
    bitmap.close();
  }
}

const browserDependencies: ValidationDependencies = {
  decode: decodeRgba,
  digest: (bytes) => crypto.subtle.digest("SHA-256", bytes),
};

export async function validateWearPng(
  file: WearPngInput,
  dependencies: ValidationDependencies = browserDependencies,
): Promise<WearPngValidationResult> {
  const base = { filename: file.name, byteSize: file.size };
  if (file.type !== "image/png" || !file.name.toLowerCase().endsWith(".png")) {
    return { status: "invalid", metadata: base, error: "Select a PNG file." };
  }

  let bytes: ArrayBuffer;
  try {
    bytes = await file.arrayBuffer();
  } catch {
    return { status: "invalid", metadata: base, error: "PNG bytes could not be read." };
  }
  if (!hasPngSignature(bytes)) {
    return { status: "invalid", metadata: base, error: "File does not contain a valid PNG signature." };
  }

  try {
    const [decoded, digest] = await Promise.all([
      dependencies.decode(file),
      dependencies.digest(bytes),
    ]);
    const dimensions = { width: decoded.width, height: decoded.height };
    const sha256 = toLowerHex(digest);
    if (decoded.width !== 1024 || decoded.height !== 1536) {
      return {
        status: "invalid",
        metadata: { ...base, ...dimensions, sha256 },
        error: "Image must be exactly 1024×1536 pixels.",
      };
    }
    if (decoded.pixels.length !== decoded.width * decoded.height * 4) {
      throw new Error("Decoded RGBA data has an invalid length.");
    }
    const alpha = analyzeAlphaPixels(decoded.pixels);
    const metadata = { ...base, ...dimensions, sha256, ...alpha };
    const alphaError = validateAlphaCoverage(alpha);
    if (alphaError) return { status: "invalid", metadata, error: alphaError };
    return { status: "valid", metadata, error: null };
  } catch {
    return { status: "invalid", metadata: base, error: "PNG could not be decoded." };
  }
}
