import { Logger } from "./src/logger.js";
import { FontDatabase } from "./src/database.js";
import { FontScanner } from "./src/scanner.js";
import { FontProcessor } from "./src/processor.js";
import { stat } from "fs/promises";
import path from "path";

// Configuration
const SOURCE_DIRECTORY = "/Volumes/DESIGN/Olam Mac backup";
const TARGET_DIRECTORY = "./jerrylum-fonts-collection";
const DATABASE_PATH = "./fonts.db";
const LOG_PATH = "./font-collection.log";
const BATCH_SIZE = 5; // Process 5 files at a time to avoid overwhelming the system
const SKIP_DIRECTORY_ANALYSIS = true; // Skip upfront directory analysis to start copying fonts immediately

async function checkSourceDirectory(sourcePath: string): Promise<boolean> {
  try {
    const stats = await stat(sourcePath);
    return stats.isDirectory();
  } catch (error) {
    return false;
  }
}

async function main() {
  console.log("🎨 Font Collection Program Starting...\n");

  // Initialize components
  const logger = new Logger(LOG_PATH);
  const db = new FontDatabase(DATABASE_PATH);
  const scanner = new FontScanner(SOURCE_DIRECTORY, TARGET_DIRECTORY, logger, db);
  const processor = new FontProcessor(TARGET_DIRECTORY, logger, db);

  try {
    await logger.info("=".repeat(80));
    await logger.info("🚀 Font Collection Program Started");
    await logger.info("=".repeat(80));

    // Check if source directory exists
    const sourceExists = await checkSourceDirectory(SOURCE_DIRECTORY);
    if (!sourceExists) {
      await logger.error(`❌ Source directory does not exist: ${SOURCE_DIRECTORY}`);
      await logger.error("Please check the path and try again.");
      process.exit(1);
    }

    await logger.info(`📁 Source Directory: ${SOURCE_DIRECTORY}`);
    await logger.info(`📦 Target Directory: ${TARGET_DIRECTORY}`);
    await logger.info(`🗄️  Database Path: ${DATABASE_PATH}`);
    await logger.info(`📝 Log File: ${LOG_PATH}`);

    // Show current database stats
    const currentFontCount = db.getFontCount();
    await logger.info(`📊 Current database contains ${currentFontCount} fonts`);

    // Check target directory
    const targetInfo = await processor.getTargetDirectoryInfo();
    if (targetInfo.exists) {
      await logger.info(`📂 Target directory exists`);
    } else {
      await logger.info(`📂 Target directory will be created`);
    }

    await logger.info("\n" + "=".repeat(40) + " SCANNING PHASE " + "=".repeat(40));

    // Optionally analyze directory structure for progress indication
    if (!SKIP_DIRECTORY_ANALYSIS) {
      await logger.progress("📋 Analyzing directory structure...");
      const directoryStats = await scanner.getDirectoryStats(SOURCE_DIRECTORY);
      const estimatedText = directoryStats.estimated ? " (estimated)" : "";
      await logger.info(`📈 Found approximately ${directoryStats.totalDirs} directories and ${directoryStats.totalFiles} font files${estimatedText}`);
    } else {
      await logger.info("⚡ Skipping directory analysis - starting font scan immediately for faster processing");
    }

    await logger.info("\n" + "=".repeat(40) + " STREAMING PROCESSING " + "=".repeat(40));
    await logger.info("🚀 Using pure streaming approach: find → copy → checksum → decide (no pre-scanning)");

    // Initialize counters for results
    let totalProcessed = 0;
    let totalSkipped = 0;
    let totalDuplicates = 0;
    let totalErrors = 0;

    // Get completed directories for resumability
    const completedDirectories = db.getCompletedDirectories();
    await logger.info(`Found ${completedDirectories.length} previously completed directories to skip`);

    // Reset any in-progress directories (they might have been interrupted)
    const inProgressDirs = db.getInProgressDirectories();
    if (inProgressDirs.length > 0) {
      await logger.info(`Resetting ${inProgressDirs.length} interrupted directories`);
      for (const dir of inProgressDirs) {
        db.updateProgress(dir, 'error');
      }
    }

    // Stream process fonts as they're found
    for await (const { fontFile, progress } of scanner.scanDirectoryStream(SOURCE_DIRECTORY, completedDirectories)) {
      // Skip if we've already processed this exact file path
      if (db.fontExistsByPath(fontFile)) {
        totalSkipped++;
        await logger.info(`⏭️  Already processed: ${path.basename(fontFile)}`);
        continue;
      }

      // Immediately process this font file
      const result = await processor.processFont(fontFile);
      
      switch (result) {
        case 'processed':
          totalProcessed++;
          break;
        case 'skipped':
          totalSkipped++;
          break;
        case 'duplicate':
          totalDuplicates++;
          break;
        case 'error':
          totalErrors++;
          break;
      }

      // Show live progress every 10 files
      const totalFiles = totalProcessed + totalSkipped + totalDuplicates + totalErrors;
      if (totalFiles % 10 === 0) {
        await logger.progress(
          `📊 Live Progress: ${totalFiles} files | ✅ ${totalProcessed} processed | ⏭️ ${totalSkipped} skipped | ` +
          `🔄 ${totalDuplicates} duplicates | ❌ ${totalErrors} errors | 📂 ${progress.processedDirectories}/${progress.totalDirectoriesFound} dirs`
        );
      }
    }

    // No scan results needed - we processed everything as we found it
    await logger.info(`🏁 Streaming completed: processed all accessible font files`);

    await logger.info("\n" + "=".repeat(40) + " SUMMARY " + "=".repeat(40));
    await logger.success("🎉 Font collection program completed!");
    await logger.info(`📊 Streaming Processing Summary:`);
    await logger.info(`   ✅ Processed: ${totalProcessed} fonts`);
    await logger.info(`   ⏭️  Skipped: ${totalSkipped} fonts`);
    await logger.info(`   🔄 Duplicates: ${totalDuplicates} fonts`);
    await logger.info(`   ❌ Errors: ${totalErrors} fonts`);
    await logger.info(`📈 Total fonts in database: ${db.getFontCount()}`);
    await logger.info(`📁 Fonts copied to: ${TARGET_DIRECTORY}`);

    if (totalErrors > 0) {
      await logger.warn(`⚠️  ${totalErrors} files had processing errors. Check the log for details.`);
    }

  } catch (error) {
    await logger.error(`💥 Unexpected error: ${error}`);
    await logger.error("Program terminated unexpectedly.");
    process.exit(1);
  } finally {
    // Cleanup
    db.close();
    await logger.info("🔒 Database connection closed.");
    await logger.info("=".repeat(80));
  }
}

// Handle graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n🛑 Received interrupt signal. Shutting down gracefully...');
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\n🛑 Received terminate signal. Shutting down gracefully...');
  process.exit(0);
});

// Start the program
if (import.meta.main) {
  main().catch(console.error);
}