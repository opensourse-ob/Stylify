import { createHash, randomUUID } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

export const MAX_WEAR_PNG_BYTES = 12 * 1024 * 1024;
export const WEAR_PNG_WIDTH = 1024;
export const WEAR_PNG_HEIGHT = 1536;
export const DEFAULT_WEAR_PNG_ROOT = path.resolve(process.cwd(), "var", "wear-png");

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const TEMP_KEY_PATTERN = /^tmp\/[0-9a-f-]{36}\.png\.part$/;
const FINAL_KEY_PATTERN = /^sha256\/[0-9a-f]{64}\/wear\.png$/;
const CHECKSUM_PATTERN = /^[0-9a-f]{64}$/;

export type WearPngMetadata = Readonly<{
  checksum: string;
  width: number;
  height: number;
  byteSize: number;
  visiblePixelCount: number;
  transparentPixelCount: number;
  visiblePixelRatio: number;
  transparentPixelRatio: number;
}>;

export type StagedWearPng = Readonly<{
  temporaryKey: string;
  metadata: WearPngMetadata;
}>;

type StoredWearPngBase = Readonly<{
  storageKey: string;
  metadata: WearPngMetadata;
}>;

export type CreatedStoredWearPng = StoredWearPngBase & Readonly<{ disposition: "created" }>;
export type ExistingStoredWearPng = StoredWearPngBase & Readonly<{ disposition: "existing" }>;
export type StoredWearPng = CreatedStoredWearPng | ExistingStoredWearPng;
export type ReadWearPng = Readonly<{ bytes: Buffer; byteSize: number }>;

function storageError(code: string): Error {
  return new Error(code);
}

function resolveKey(root: string, key: string, pattern: RegExp) {
  if (path.isAbsolute(key) || !pattern.test(key)) throw storageError("INVALID_STORAGE_KEY");
  const candidate = path.resolve(root, key);
  const relative = path.relative(root, candidate);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw storageError("STORAGE_PATH_ESCAPES_ROOT");
  }
  return candidate;
}

async function requireRealDirectory(directory: string) {
  const stats = await fs.lstat(directory);
  if (stats.isSymbolicLink() || !stats.isDirectory()) throw storageError("UNSAFE_STORAGE_DIRECTORY");
  return fs.realpath(directory);
}

async function requireRegularFile(filePath: string) {
  const stats = await fs.lstat(filePath);
  if (stats.isSymbolicLink() || !stats.isFile()) throw storageError("UNSAFE_STORAGE_FILE");
}

async function initializeRoot(configuredRoot: string) {
  await fs.mkdir(configuredRoot, { recursive: true });
  const root = await requireRealDirectory(configuredRoot);
  const temporaryDirectory = path.join(root, "tmp");
  const contentDirectory = path.join(root, "sha256");
  await fs.mkdir(temporaryDirectory, { recursive: true });
  await fs.mkdir(contentDirectory, { recursive: true });
  await requireRealDirectory(temporaryDirectory);
  await requireRealDirectory(contentDirectory);
  return { root, temporaryDirectory, contentDirectory };
}

async function findExistingRoot(configuredRoot: string) {
  try {
    const root = await requireRealDirectory(configuredRoot);
    await requireRealDirectory(path.join(root, "sha256"));
    return root;
  } catch (error) {
    if (["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) return null;
    throw error;
  }
}

export async function validateWearPngBytes(bytes: Buffer): Promise<WearPngMetadata> {
  if (!Buffer.isBuffer(bytes)) throw storageError("WEAR_PNG_BUFFER_REQUIRED");
  if (bytes.length === 0 || bytes.length > MAX_WEAR_PNG_BYTES) {
    throw storageError("WEAR_PNG_SIZE_INVALID");
  }
  if (bytes.length < PNG_SIGNATURE.length || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw storageError("WEAR_PNG_FORMAT_INVALID");
  }

  let metadata: sharp.Metadata;
  let pixels: Buffer;
  let info: sharp.OutputInfo;
  try {
    const image = sharp(bytes, { failOn: "error", limitInputPixels: WEAR_PNG_WIDTH * WEAR_PNG_HEIGHT });
    metadata = await image.metadata();
    ({ data: pixels, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true }));
  } catch {
    throw storageError("WEAR_PNG_DECODE_FAILED");
  }
  if (metadata.format !== "png") throw storageError("WEAR_PNG_FORMAT_INVALID");
  if (info.width !== WEAR_PNG_WIDTH || info.height !== WEAR_PNG_HEIGHT) {
    throw storageError("WEAR_PNG_DIMENSIONS_INVALID");
  }
  if (info.channels !== 4 || pixels.length !== info.width * info.height * 4) {
    throw storageError("WEAR_PNG_RGBA_INVALID");
  }

  let visiblePixelCount = 0;
  let transparentPixelCount = 0;
  for (let index = 3; index < pixels.length; index += 4) {
    if (pixels[index] === 0) transparentPixelCount += 1;
    else visiblePixelCount += 1;
  }
  const pixelCount = info.width * info.height;
  const visiblePixelRatio = visiblePixelCount / pixelCount;
  const transparentPixelRatio = transparentPixelCount / pixelCount;
  if (transparentPixelRatio < 0.05) throw storageError("WEAR_PNG_TRANSPARENCY_INSUFFICIENT");
  if (visiblePixelRatio < 0.01) throw storageError("WEAR_PNG_VISIBLE_CONTENT_INSUFFICIENT");

  return {
    checksum: createHash("sha256").update(bytes).digest("hex"),
    width: info.width,
    height: info.height,
    byteSize: bytes.length,
    visiblePixelCount,
    transparentPixelCount,
    visiblePixelRatio,
    transparentPixelRatio,
  };
}

export function createWearPngStorage(configuredRoot = DEFAULT_WEAR_PNG_ROOT) {
  async function stage(bytes: Buffer): Promise<StagedWearPng> {
    const metadata = await validateWearPngBytes(bytes);
    const { root, temporaryDirectory } = await initializeRoot(configuredRoot);
    const temporaryKey = `tmp/${randomUUID()}.png.part`;
    const temporaryPath = resolveKey(root, temporaryKey, TEMP_KEY_PATTERN);
    if (path.dirname(temporaryPath) !== temporaryDirectory) throw storageError("UNSAFE_STORAGE_DIRECTORY");
    await fs.writeFile(temporaryPath, bytes, { flag: "wx", mode: 0o600 });
    return { temporaryKey, metadata };
  }

  async function finalize(staged: StagedWearPng): Promise<StoredWearPng> {
    const { root, contentDirectory } = await initializeRoot(configuredRoot);
    const temporaryPath = resolveKey(root, staged.temporaryKey, TEMP_KEY_PATTERN);
    const storageKey = `sha256/${staged.metadata.checksum}/wear.png`;
    const finalPath = resolveKey(root, storageKey, FINAL_KEY_PATTERN);
    const checksumDirectory = path.dirname(finalPath);
    if (path.dirname(checksumDirectory) !== contentDirectory) throw storageError("UNSAFE_STORAGE_DIRECTORY");
    await requireRegularFile(temporaryPath);
    const temporaryChecksum = createHash("sha256").update(await fs.readFile(temporaryPath)).digest("hex");
    if (temporaryChecksum !== staged.metadata.checksum) throw storageError("WEAR_PNG_TEMPORARY_MISMATCH");

    try {
      await fs.mkdir(checksumDirectory);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      await requireRealDirectory(checksumDirectory);
      let existing: Buffer;
      try {
        await requireRegularFile(finalPath);
        existing = await fs.readFile(finalPath);
      } catch {
        throw storageError("WEAR_PNG_FINALIZE_COLLISION");
      }
      const existingChecksum = createHash("sha256").update(existing).digest("hex");
      if (existingChecksum !== staged.metadata.checksum) throw storageError("WEAR_PNG_FINALIZE_COLLISION");
      await fs.unlink(temporaryPath).catch(() => {});
      return { storageKey, metadata: staged.metadata, disposition: "existing" };
    }

    try {
      await fs.rename(temporaryPath, finalPath);
    } catch (error) {
      await fs.rmdir(checksumDirectory).catch(() => {});
      throw error;
    }
    return { storageKey, metadata: staged.metadata, disposition: "created" };
  }

  async function removeTemporary(temporaryKey: string) {
    const { root } = await initializeRoot(configuredRoot);
    const temporaryPath = resolveKey(root, temporaryKey, TEMP_KEY_PATTERN);
    try {
      await requireRegularFile(temporaryPath);
      await fs.unlink(temporaryPath);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
      throw error;
    }
  }

  async function rollbackFinalized(stored: StoredWearPng) {
    if (stored.disposition === "existing") return false;
    const { root } = await initializeRoot(configuredRoot);
    const finalPath = resolveKey(root, stored.storageKey, FINAL_KEY_PATTERN);
    const checksumDirectory = path.dirname(finalPath);
    try {
      await requireRealDirectory(checksumDirectory);
      await requireRegularFile(finalPath);
      await fs.unlink(finalPath);
      await fs.rmdir(checksumDirectory).catch(() => {});
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
      throw error;
    }
  }

  async function readFinalized(checksum: string): Promise<ReadWearPng | null> {
    if (!CHECKSUM_PATTERN.test(checksum)) throw storageError("INVALID_WEAR_PNG_CHECKSUM");
    const root = await findExistingRoot(configuredRoot);
    if (!root) return null;
    const storageKey = `sha256/${checksum}/wear.png`;
    const finalPath = resolveKey(root, storageKey, FINAL_KEY_PATTERN);
    try {
      await requireRealDirectory(path.dirname(finalPath));
      const handle = await fs.open(finalPath, fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW);
      try {
        const stats = await handle.stat();
        if (!stats.isFile()) throw storageError("UNSAFE_STORAGE_FILE");
        const bytes = await handle.readFile();
        if (createHash("sha256").update(bytes).digest("hex") !== checksum) {
          throw storageError("WEAR_PNG_FINALIZED_CHECKSUM_MISMATCH");
        }
        return { bytes, byteSize: stats.size };
      } finally {
        await handle.close();
      }
    } catch (error) {
      if (["ENOENT", "ELOOP", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) return null;
      throw error;
    }
  }

  return { stage, finalize, removeTemporary, rollbackFinalized, readFinalized };
}
