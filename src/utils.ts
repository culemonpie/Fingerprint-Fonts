import { createHash } from "crypto";
import { readFile } from "fs/promises";
import path from "path";

/**
 * Calculate SHA-256 checksum of a file
 */
export async function calculateFileChecksum(filePath: string): Promise<string> {
  try {
    const fileBuffer = await readFile(filePath);
    const hash = createHash('sha256');
    hash.update(fileBuffer);
    return hash.digest('hex');
  } catch (error) {
    throw new Error(`Failed to calculate checksum for ${filePath}: ${error}`);
  }
}

/**
 * Calculate SHA-256 checksum from buffer
 */
export function calculateBufferChecksum(buffer: Buffer): string {
  const hash = createHash('sha256');
  hash.update(buffer);
  return hash.digest('hex');
}

/**
 * Check if a file is a font file based on its extension
 */
export function isFontFile(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  return ext === '.otf' || ext === '.ttf';
}

/**
 * Sanitize filename for safe copying
 */
export function sanitizeFilename(filename: string): string {
  // Replace invalid characters with underscores
  return filename.replace(/[<>:"/\\|?*]/g, '_');
}

/**
 * Get relative path from base directory
 */
export function getRelativePath(fullPath: string, basePath: string): string {
  return path.relative(basePath, fullPath);
}

/**
 * Format file size in human readable format
 */
export function formatFileSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = bytes;
  let unitIndex = 0;
  
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }
  
  return `${size.toFixed(1)} ${units[unitIndex]}`;
}

/**
 * Sleep for specified milliseconds
 */
export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
