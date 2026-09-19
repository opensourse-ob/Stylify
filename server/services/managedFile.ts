import fs from "node:fs/promises";
import path from "node:path";

export function resolveManagedFile(
  storedPath: string,
  managedDirectory: string,
  publicPrefix: string
) {
  if (!storedPath.startsWith(`${publicPrefix}/`)) return null;

  const relativePath = storedPath.slice(publicPrefix.length + 1);
  const root = path.resolve(managedDirectory);
  const candidate = path.resolve(root, relativePath);
  const relative = path.relative(root, candidate);

  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) return null;
  return candidate;
}

export async function removeManagedFile(
  storedPath: string,
  managedDirectory: string,
  publicPrefix: string,
  unlink: (filePath: string) => Promise<void> = fs.unlink
) {
  const candidate = resolveManagedFile(storedPath, managedDirectory, publicPrefix);
  if (!candidate) return false;

  try {
    await unlink(candidate);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

export async function removeFileWithinDirectory(
  filePath: string,
  managedDirectory: string,
  unlink: (filePath: string) => Promise<void> = fs.unlink
) {
  const root = path.resolve(managedDirectory);
  const candidate = path.resolve(filePath);
  const relative = path.relative(root, candidate);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) return false;
  try {
    await unlink(candidate);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}
