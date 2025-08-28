import { readdir, stat } from "fs/promises";
import path from "path";
import { isFontFile } from "./utils.js";
import { Logger } from "./logger.js";
import { FontDatabase } from "./database.js";



export interface DirectoryScanProgress {
  currentDirectory: string;
  processedDirectories: number;
  totalDirectoriesFound: number;
  queueLength: number;
  fontFilesFound: number;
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







  /**
   * Pure streaming scanner - yields font files one by one as they're found
   * No pre-scanning, no arrays, no memory accumulation - just pure streaming
   * This is the ONLY scanning method needed for the streaming approach
   */
  async* scanDirectoryStream(basePath: string, skipDirs: string[]): AsyncGenerator<{ fontFile: string; progress: DirectoryScanProgress }, void, unknown> {
    const directoryQueue: string[] = [basePath];
    let processedDirectories = 0;
    let totalDirectoriesFound = 1;
    let totalFontFilesFound = 0;

    await this.logger.info("🚀 Starting pure streaming scan (no pre-scanning, immediate processing)");

    while (directoryQueue.length > 0 && !this.shouldStop) {
      const currentDir = directoryQueue.shift()!;
      processedDirectories++;

      // Check if this directory was already completed (but never skip the root directory)
      if (currentDir !== basePath && skipDirs.includes(currentDir)) {
        await this.logger.info(`⏭️  Skipping already completed directory (${processedDirectories}/${totalDirectoriesFound}): ${path.basename(currentDir)}`);
        continue;
      }

      // Progress update every 10 directories
      if (processedDirectories % 10 === 0) {
        await this.logger.progress(`📂 Processing directories: ${processedDirectories}/${totalDirectoriesFound} (queue: ${directoryQueue.length})`);
      }

      // Mark directory as in progress
      this.db.updateProgress(currentDir, 'in_progress');

      try {
        const items = await readdir(currentDir);
        const subdirectories: string[] = [];
        const fontFilesInDir: string[] = [];

        // Process all items in current directory
        for (const item of items) {
          if (this.shouldStop) break;

          const fullPath = path.join(currentDir, item);

          try {
            const stats = await stat(fullPath);

            if (stats.isDirectory()) {
              if (!item.startsWith('.') && !this.isSystemDirectory(item)) {
                subdirectories.push(fullPath);
              }
            } else if (stats.isFile() && isFontFile(fullPath)) {
              fontFilesInDir.push(fullPath);
            }
          } catch (error) {
            await this.logger.warn(`Cannot access ${fullPath}: ${error}`);
          }
        }

        // Add subdirectories to queue
        if (subdirectories.length > 0) {
          directoryQueue.push(...subdirectories);
          totalDirectoriesFound += subdirectories.length;
          
          // Log discovery of subdirectories
          if (subdirectories.length > 5) {
            await this.logger.info(`📁 Found ${subdirectories.length} subdirectories in ${path.basename(currentDir)} (total queue: ${directoryQueue.length})`);
          }
        }

        // Yield font files as they're found (streaming!)
        for (const fontFile of fontFilesInDir) {
          totalFontFilesFound++;
          
          const progress: DirectoryScanProgress = {
            currentDirectory: currentDir,
            processedDirectories,
            totalDirectoriesFound,
            queueLength: directoryQueue.length,
            fontFilesFound: totalFontFilesFound
          };

          yield { fontFile, progress };
        }

        // Log font files found in this directory
        if (fontFilesInDir.length > 0) {
          await this.logger.info(`🎨 Found ${fontFilesInDir.length} font(s) in ${path.basename(currentDir)}: ${fontFilesInDir.map(f => path.basename(f)).slice(0, 3).join(', ')}${fontFilesInDir.length > 3 ? '...' : ''}`);
        }

        // Mark directory as completed
        this.db.updateProgress(currentDir, 'completed');

      } catch (error) {
        await this.logger.error(`Failed to scan directory ${currentDir}: ${error}`);
        this.db.updateProgress(currentDir, 'error');
      }
    }

    await this.logger.success(`🏁 Streaming scan complete: processed ${processedDirectories} directories, found ${totalFontFilesFound} font files`);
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

  async getDirectoryStats(dirPath: string, maxDepth: number = 3): Promise<{ totalDirs: number; totalFiles: number; estimated: boolean }> {
    let totalDirs = 0;
    let totalFiles = 0;
    let estimated = false;

    const scanLevel = async (currentPath: string, depth: number): Promise<void> => {
      if (depth > maxDepth) {
        estimated = true;
        return;
      }

      try {
        const items = await readdir(currentPath);
        const directories: string[] = [];
        
        // First pass: count files and collect directories
        for (const item of items) {
          const fullPath = path.join(currentPath, item);

          try {
            const stats = await stat(fullPath);

            if (stats.isDirectory()) {
              if (!item.startsWith('.') && !this.isSystemDirectory(item)) {
                totalDirs++;
                directories.push(fullPath);
              }
            } else if (stats.isFile() && isFontFile(fullPath)) {
              totalFiles++;
            }
          } catch (error) {
            // Skip inaccessible files/directories
          }
        }

        // Second pass: recursively scan directories (limited by depth)
        if (depth < maxDepth) {
          for (const dir of directories) {
            await scanLevel(dir, depth + 1);
          }
        } else if (directories.length > 0) {
          // At max depth, estimate remaining directories
          estimated = true;
          totalDirs += directories.length * 2; // Conservative estimate
        }

      } catch (error) {
        // Skip inaccessible directories
      }
    };

    await scanLevel(dirPath, 0);
    return { totalDirs, totalFiles, estimated };
  }
}
