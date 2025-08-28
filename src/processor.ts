import { copyFile, mkdir, stat, unlink } from "fs/promises";
import path from "path";
import { calculateFileChecksum, sanitizeFilename, formatFileSize } from "./utils.js";
import { Logger } from "./logger.js";
import { FontDatabase } from "./database.js";

export interface ProcessingResult {
  processed: number;
  skipped: number;
  errors: number;
  duplicates: number;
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
    const tempFilePath = path.join(this.tempDirectory, sanitizedFilename);
    const targetFilePath = path.join(this.targetDirectory, sanitizedFilename);

    try {
      // Check if we already processed this file by path
      if (this.db.fontExistsByPath(fontPath)) {
        await this.logger.info(`⏭️  Skipping already processed file: ${filename}`);
        return 'skipped';
      }

      // Get file size for logging
      const stats = await stat(fontPath);
      const fileSize = formatFileSize(stats.size);

      await this.logger.progress(`🔄 Processing ${filename} (${fileSize})...`);

      // Step 1: Copy to temp directory first
      await copyFile(fontPath, tempFilePath);

      // Step 2: Calculate checksum
      const checksum = await calculateFileChecksum(tempFilePath);

      // Step 3: Check if font with this checksum already exists
      if (this.db.fontExistsByChecksum(checksum)) {
        await this.logger.info(`🔄 Duplicate found (checksum match): ${filename} - skipping`);
        // Clean up temp file
        await unlink(tempFilePath).catch(() => {});
        return 'duplicate';
      }

      // Step 4: Copy to target directory
      await this.ensureDirectoryExists(this.targetDirectory);
      await copyFile(tempFilePath, targetFilePath);

      // Step 5: Insert into database
      const inserted = this.db.insertFont({
        filename: sanitizedFilename,
        original_path: fontPath,
        checksum: checksum
      });

      if (inserted) {
        await this.logger.success(`✅ Processed ${filename} → ${sanitizedFilename}`);
        await this.logger.info(`   Original: ${fontPath}`);
        await this.logger.info(`   Checksum: ${checksum.substring(0, 16)}...`);
        
        // Clean up temp file
        await unlink(tempFilePath).catch(() => {});
        
        return 'processed';
      } else {
        await this.logger.warn(`⚠️  Failed to insert ${filename} into database (possible race condition)`);
        
        // Clean up both files
        await unlink(tempFilePath).catch(() => {});
        await unlink(targetFilePath).catch(() => {});
        
        return 'duplicate';
      }

    } catch (error) {
      await this.logger.error(`❌ Error processing ${filename}: ${error}`);
      
      // Clean up temp file if it exists
      await unlink(tempFilePath).catch(() => {});
      
      return 'error';
    }
  }

  async processFontBatch(fontPaths: string[], batchSize: number = 10): Promise<ProcessingResult> {
    const result: ProcessingResult = {
      processed: 0,
      skipped: 0,
      errors: 0,
      duplicates: 0
    };

    await this.logger.info(`📦 Starting batch processing of ${fontPaths.length} fonts (batch size: ${batchSize})`);

    for (let i = 0; i < fontPaths.length; i += batchSize) {
      const batch = fontPaths.slice(i, i + batchSize);
      const batchPromises = batch.map(async (fontPath) => {
        return await this.processFont(fontPath);
      });

      const batchResults = await Promise.all(batchPromises);

      // Update counters
      for (const batchResult of batchResults) {
        switch (batchResult) {
          case 'processed':
            result.processed++;
            break;
          case 'skipped':
            result.skipped++;
            break;
          case 'duplicate':
            result.duplicates++;
            break;
          case 'error':
            result.errors++;
            break;
        }
      }

      // Log progress
      const totalProcessed = i + batch.length;
      const percentComplete = ((totalProcessed / fontPaths.length) * 100).toFixed(1);
      await this.logger.progress(
        `📊 Progress: ${totalProcessed}/${fontPaths.length} (${percentComplete}%) | ` +
        `✅ ${result.processed} processed | ⏭️ ${result.skipped} skipped | ` +
        `🔄 ${result.duplicates} duplicates | ❌ ${result.errors} errors`
      );

      // Small delay between batches to prevent overwhelming the system
      if (i + batchSize < fontPaths.length) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }

    await this.logger.success(`🎉 Batch processing complete!`);
    await this.logger.info(`📈 Final stats: ${result.processed} processed, ${result.skipped} skipped, ${result.duplicates} duplicates, ${result.errors} errors`);

    return result;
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
