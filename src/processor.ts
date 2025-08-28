import { copyFile, mkdir, stat, unlink, readFile } from "fs/promises";
import path from "path";
import { calculateFileChecksum, calculateBufferChecksum, sanitizeFilename, formatFileSize } from "./utils.js";
import { Logger } from "./logger.js";
import { FontDatabase } from "./database.js";

export interface ProcessingResult {
  processed: number;
  skipped: number;
  errors: number;
  duplicates: number;
}

export interface FontProcessResult {
  status: 'processed' | 'skipped' | 'duplicate' | 'error';
  filename?: string;
}

export class FontProcessor {
  private logger: Logger;
  private db: FontDatabase;
  private targetDirectory: string;
  private tempDirectory: string;

  constructor(targetDirectory: string, logger: Logger, db: FontDatabase) {
    this.targetDirectory = targetDirectory;
    this.tempDirectory = "/tmp";
    this.logger = logger;
    this.db = db;
  }

  async ensureDirectoryExists(dirPath: string): Promise<void> {
    try {
      await stat(dirPath);
    } catch (error) {
      await mkdir(dirPath, { recursive: true });
    }
  }

  async processFont(fontPath: string): Promise<'processed' | 'skipped' | 'duplicate' | 'error'> {
    const filename = path.basename(fontPath);
    const sanitizedFilename = sanitizeFilename(filename);

    try {
      // Check if we already processed this file by path
      if (this.db.fontExistsByPath(fontPath)) {
        await this.logger.info(`⏭️  Already processed: ${filename}`);
        return 'skipped';
      }

      // Step 1: Obtain file buffer and calculate checksum
      const fileBuffer = await readFile(fontPath);
      const checksum = calculateBufferChecksum(fileBuffer);

      // Get file size for logging
      const fileSize = formatFileSize(fileBuffer.length);
      await this.logger.progress(`🔄 Processing ${filename} (${fileSize})...`);

      // Step 2: Check if font with this checksum already exists
      if (this.db.fontExistsByChecksum(checksum)) {
        await this.logger.info(`🔄 Duplicate found (checksum match): ${filename}`);
        return 'duplicate';
      }

      // Step 3: Determine target filename, handle filename collisions
      let targetFilename = sanitizedFilename;
      const existingFont = this.db.getFontByFilename(sanitizedFilename);
      
      if (existingFont && existingFont.checksum !== checksum) {
        // Same filename but different checksum - add checksum prefix
        const checksumPrefix = checksum.substring(0, 8);
        const ext = path.extname(sanitizedFilename);
        const nameWithoutExt = path.basename(sanitizedFilename, ext);
        targetFilename = `${checksumPrefix}_${nameWithoutExt}${ext}`;
        
        await this.logger.info(`🔄 Filename collision detected, using checksum prefix: ${targetFilename}`);
      }

      const targetFilePath = path.join(this.targetDirectory, targetFilename);

      // Step 4: Copy file to target directory
      await copyFile(fontPath, targetFilePath);

      // Step 5: Insert into database
      const inserted = this.db.insertFont({
        filename: targetFilename,
        original_path: fontPath,
        checksum: checksum
      });

      if (inserted) {
        await this.logger.success(`✅ Kept ${filename} → ${targetFilename}`);
        await this.logger.info(`   Original: ${fontPath}`);
        await this.logger.info(`   Checksum: ${checksum.substring(0, 16)}...`);
        
        return 'processed';
      } else {
        await this.logger.warn(`⚠️  Database insert failed for ${filename} (race condition) - removing copy`);
        
        // Clean up target file since we couldn't insert it
        await unlink(targetFilePath).catch(() => {});
        
        return 'error';
      }

    } catch (error) {
      await this.logger.error(`❌ Error processing ${filename}: ${error}`);
      
      // Clean up target file if it exists
      const targetFilePath = path.join(this.targetDirectory, sanitizedFilename);
      await unlink(targetFilePath).catch(() => {});
      
      return 'error';
    }
  }

  async getTargetDirectoryInfo(): Promise<{ exists: boolean; count: number }> {
    try {
      const stats = await stat(this.targetDirectory);
      if (stats.isDirectory()) {
        // Count existing files in target directory
        // This is a simple implementation - you could make it more sophisticated
        return { exists: true, count: 0 }; // We'll let the database track the actual count
      }
    } catch (error) {
      // Directory doesn't exist
    }
    
    return { exists: false, count: 0 };
  }
}
