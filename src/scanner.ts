import { readdir, stat } from "fs/promises";
import path from "path";
import { isFontFile } from "./utils.js";
import { Logger } from "./logger.js";
import { FontDatabase } from "./database.js";

export interface ScanResult {
  totalDirectories: number;
  totalFontFiles: number;
  processedFiles: number;
  skippedFiles: number;
  errorFiles: number;
}

export class FontScanner {
  private logger: Logger;
  private db: FontDatabase;
  private basePath: string;
  private targetPath: string;
  private shouldStop: boolean = false;

  constructor(basePath: string, targetPath: string, logger: Logger, db: FontDatabase) {
    this.basePath = basePath;
    this.targetPath = targetPath;
    this.logger = logger;
    this.db = db;
  }

  async scanDirectory(directoryPath: string): Promise<string[]> {
    const fontFiles: string[] = [];
    
    try {
      const items = await readdir(directoryPath);
      
      for (const item of items) {
        if (this.shouldStop) break;
        
        const fullPath = path.join(directoryPath, item);
        
        try {
          const stats = await stat(fullPath);
          
          if (stats.isDirectory()) {
            // Skip hidden directories and system directories
            if (!item.startsWith('.') && !this.isSystemDirectory(item)) {
              const subFiles = await this.scanDirectory(fullPath);
              fontFiles.push(...subFiles);
            }
          } else if (stats.isFile() && isFontFile(fullPath)) {
            fontFiles.push(fullPath);
          }
        } catch (error) {
          await this.logger.warn(`Cannot access ${fullPath}: ${error}`);
        }
      }
      
      // Mark this directory as completed
      this.db.updateProgress(directoryPath, 'completed');
      
    } catch (error) {
      await this.logger.error(`Failed to scan directory ${directoryPath}: ${error}`);
      this.db.updateProgress(directoryPath, 'error');
    }
    
    return fontFiles;
  }

  async resumableScan(): Promise<ScanResult> {
    const result: ScanResult = {
      totalDirectories: 0,
      totalFontFiles: 0,
      processedFiles: 0,
      skippedFiles: 0,
      errorFiles: 0
    };

    await this.logger.info(`Starting resumable scan of ${this.basePath}`);

    // Check if we have any completed directories to skip
    const completedDirectories = this.db.getCompletedDirectories();
    await this.logger.info(`Found ${completedDirectories.length} previously completed directories`);

    // Reset any in-progress directories (they might have been interrupted)
    const inProgressDirs = this.db.getInProgressDirectories();
    for (const dir of inProgressDirs) {
      this.db.updateProgress(dir, 'error');
    }

    // Start scanning
    const allFontFiles = await this.scanDirectoryRecursive(this.basePath, completedDirectories);
    result.totalFontFiles = allFontFiles.length;

    await this.logger.info(`Found ${allFontFiles.length} font files to process`);

    return result;
  }

  private async scanDirectoryRecursive(dirPath: string, skipDirs: string[]): Promise<string[]> {
    // Check if this directory was already completed
    if (skipDirs.includes(dirPath)) {
      await this.logger.info(`Skipping already completed directory: ${dirPath}`);
      return [];
    }

    // Mark directory as in progress
    this.db.updateProgress(dirPath, 'in_progress');

    const fontFiles: string[] = [];

    try {
      const items = await readdir(dirPath);

      for (const item of items) {
        if (this.shouldStop) break;

        const fullPath = path.join(dirPath, item);

        try {
          const stats = await stat(fullPath);

          if (stats.isDirectory()) {
            if (!item.startsWith('.') && !this.isSystemDirectory(item)) {
              const subFiles = await this.scanDirectoryRecursive(fullPath, skipDirs);
              fontFiles.push(...subFiles);
            }
          } else if (stats.isFile() && isFontFile(fullPath)) {
            fontFiles.push(fullPath);
          }
        } catch (error) {
          await this.logger.warn(`Cannot access ${fullPath}: ${error}`);
        }
      }

      // Mark directory as completed
      this.db.updateProgress(dirPath, 'completed');

    } catch (error) {
      await this.logger.error(`Failed to scan directory ${dirPath}: ${error}`);
      this.db.updateProgress(dirPath, 'error');
    }

    return fontFiles;
  }

  private isSystemDirectory(dirname: string): boolean {
    const systemDirs = [
      'System Volume Information',
      '$RECYCLE.BIN',
      '.Spotlight-V100',
      '.fseventsd',
      '.Trashes',
      '.TemporaryItems',
      'lost+found',
      'node_modules',
      '.git',
      '.svn',
      '.DS_Store'
    ];
    
    return systemDirs.includes(dirname);
  }

  stop(): void {
    this.shouldStop = true;
  }

  async getDirectoryStats(dirPath: string): Promise<{ totalDirs: number; totalFiles: number }> {
    let totalDirs = 0;
    let totalFiles = 0;

    try {
      const items = await readdir(dirPath);

      for (const item of items) {
        const fullPath = path.join(dirPath, item);

        try {
          const stats = await stat(fullPath);

          if (stats.isDirectory()) {
            if (!item.startsWith('.') && !this.isSystemDirectory(item)) {
              totalDirs++;
              const subStats = await this.getDirectoryStats(fullPath);
              totalDirs += subStats.totalDirs;
              totalFiles += subStats.totalFiles;
            }
          } else if (stats.isFile() && isFontFile(fullPath)) {
            totalFiles++;
          }
        } catch (error) {
          // Skip inaccessible files/directories
        }
      }
    } catch (error) {
      // Skip inaccessible directories
    }

    return { totalDirs, totalFiles };
  }
}
