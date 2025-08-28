import { Logger } from "./src/logger.js";
import { FontDatabase } from "./src/database.js";
import { FontScanner } from "./src/scanner.js";
import { FontProcessor } from "./src/processor.js";
import { stat } from "fs/promises";
import path from "path";

// Configuration
const SOURCE_DIRECTORY = "/Volumes/DESIGN/Jing Mac backup";
const TARGET_DIRECTORY = "./jerrylum-fonts-collection";
const DATABASE_PATH = "./fonts.db";
const LOG_PATH = "./font-collection.log";
const BATCH_SIZE = 5; // Process 5 files at a time to avoid overwhelming the system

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

    // Get estimated directory stats (optional - for progress indication)
    await logger.progress("📋 Analyzing directory structure...");
    const directoryStats = await scanner.getDirectoryStats(SOURCE_DIRECTORY);
    await logger.info(`📈 Found approximately ${directoryStats.totalDirs} directories and ${directoryStats.totalFiles} font files`);

    // Start scanning for font files
    const scanResult = await scanner.resumableScan();
    
    if (scanResult.totalFontFiles === 0) {
      await logger.info("🎯 No font files found to process.");
      await logger.info("Program completed successfully.");
      return;
    }

    await logger.info("\n" + "=".repeat(40) + " PROCESSING PHASE " + "=".repeat(40));

    // Get all font files that need to be processed
    await logger.progress("🔍 Getting list of font files to process...");
    const allFontFiles = await scanner.scanDirectory(SOURCE_DIRECTORY);
    const filteredFontFiles = allFontFiles.filter(file => 
      !db.fontExistsByPath(file)
    );

    if (filteredFontFiles.length === 0) {
      await logger.info("✅ All font files have already been processed!");
      await logger.info(`📊 Total fonts in database: ${db.getFontCount()}`);
      return;
    }

    await logger.info(`📋 Found ${filteredFontFiles.length} new font files to process`);

    // Process fonts in batches
    const processingResult = await processor.processFontBatch(filteredFontFiles, BATCH_SIZE);

    await logger.info("\n" + "=".repeat(40) + " SUMMARY " + "=".repeat(40));
    await logger.success("🎉 Font collection program completed!");
    await logger.info(`📊 Processing Summary:`);
    await logger.info(`   ✅ Processed: ${processingResult.processed} fonts`);
    await logger.info(`   ⏭️  Skipped: ${processingResult.skipped} fonts`);
    await logger.info(`   🔄 Duplicates: ${processingResult.duplicates} fonts`);
    await logger.info(`   ❌ Errors: ${processingResult.errors} fonts`);
    await logger.info(`📈 Total fonts in database: ${db.getFontCount()}`);
    await logger.info(`📁 Fonts copied to: ${TARGET_DIRECTORY}`);

    if (processingResult.errors > 0) {
      await logger.warn(`⚠️  ${processingResult.errors} files had processing errors. Check the log for details.`);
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