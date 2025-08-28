import { FontDatabase } from "./database.js";
import { Logger } from "./logger.js";

export class FontCLI {
  private db: FontDatabase;
  private logger: Logger;

  constructor(dbPath: string = "./fonts.db") {
    this.db = new FontDatabase(dbPath);
    this.logger = new Logger();
  }

  async showStats(): Promise<void> {
    const totalFonts = this.db.getFontCount();
    const fonts = this.db.getAllFonts();
    
    console.log("\n📊 Font Collection Statistics:");
    console.log("=".repeat(40));
    console.log(`Total fonts: ${totalFonts}`);
    
    if (totalFonts > 0) {
      const recentFonts = fonts.slice(0, 5);
      console.log("\n🕐 Recently added fonts:");
      recentFonts.forEach((font, index) => {
        console.log(`  ${index + 1}. ${font.filename}`);
        console.log(`     Original: ${font.original_path}`);
        console.log(`     Added: ${font.created_at}`);
        console.log();
      });
    }
  }

  async showProgress(): Promise<void> {
    const completed = this.db.getCompletedDirectories();
    const inProgress = this.db.getInProgressDirectories();
    
    console.log("\n📈 Scanning Progress:");
    console.log("=".repeat(40));
    console.log(`Completed directories: ${completed.length}`);
    console.log(`In-progress directories: ${inProgress.length}`);
    
    if (inProgress.length > 0) {
      console.log("\n🔄 In-progress directories:");
      inProgress.slice(0, 10).forEach(dir => {
        console.log(`  - ${dir}`);
      });
      if (inProgress.length > 10) {
        console.log(`  ... and ${inProgress.length - 10} more`);
      }
    }
    
    if (completed.length > 0) {
      console.log(`\n✅ Latest completed directories:`);
      completed.slice(0, 5).forEach(dir => {
        console.log(`  - ${dir}`);
      });
      if (completed.length > 5) {
        console.log(`  ... and ${completed.length - 5} more`);
      }
    }
  }

  async resetProgress(): Promise<void> {
    console.log("⚠️  Resetting scan progress...");
    this.db.resetProgress();
    console.log("✅ Scan progress has been reset. The next run will re-scan all directories.");
  }

  async resetRootProgress(rootPath: string): Promise<void> {
    console.log(`⚠️  Resetting progress for root directory: ${rootPath}`);
    
    // Get current progress to see what we're resetting
    const completed = this.db.getCompletedDirectories();
    const rootRelated = completed.filter(dir => dir === rootPath || dir.startsWith(rootPath + '/'));
    
    console.log(`Found ${rootRelated.length} directories to reset:`);
    rootRelated.slice(0, 10).forEach(dir => console.log(`  - ${dir}`));
    if (rootRelated.length > 10) {
      console.log(`  ... and ${rootRelated.length - 10} more`);
    }
    
    // For now, we'll do a full reset, but we could be more surgical here
    this.db.resetProgress();
    console.log("✅ Progress has been reset. The next run will re-scan all directories.");
    console.log("💡 Note: This reset all progress to ensure proper resumability.");
  }

  async findFont(searchTerm: string): Promise<void> {
    const fonts = this.db.getAllFonts();
    const matches = fonts.filter(font => 
      font.filename.toLowerCase().includes(searchTerm.toLowerCase()) ||
      font.original_path.toLowerCase().includes(searchTerm.toLowerCase())
    );
    
    console.log(`\n🔍 Search results for "${searchTerm}":`);
    console.log("=".repeat(40));
    
    if (matches.length === 0) {
      console.log("No matching fonts found.");
      return;
    }
    
    console.log(`Found ${matches.length} matching font(s):\n`);
    matches.forEach((font, index) => {
      console.log(`${index + 1}. ${font.filename}`);
      console.log(`   Original: ${font.original_path}`);
      console.log(`   Checksum: ${font.checksum?.substring(0, 16)}...`);
      console.log(`   Added: ${font.created_at}`);
      console.log();
    });
  }

  async checkDuplicates(): Promise<void> {
    console.log("\n🔍 Checking for potential duplicates...");
    console.log("=".repeat(40));
    
    const fonts = this.db.getAllFonts();
    const checksumGroups: Record<string, typeof fonts> = {};
    
    // Group fonts by checksum
    fonts.forEach(font => {
      if (font.checksum) {
        if (!checksumGroups[font.checksum]) {
          checksumGroups[font.checksum] = [];
        }
        checksumGroups[font.checksum]!.push(font);
      }
    });
    
    // Find groups with more than one font (should not happen with our logic, but good to check)
    const duplicateGroups = Object.entries(checksumGroups).filter(([_, group]) => group.length > 1);
    
    if (duplicateGroups.length === 0) {
      console.log("✅ No duplicate fonts found in database.");
    } else {
      console.log(`⚠️  Found ${duplicateGroups.length} groups of duplicate fonts:`);
      duplicateGroups.forEach(([checksum, group], index) => {
        console.log(`\nGroup ${index + 1} (checksum: ${checksum.substring(0, 16)}...):`);
        group.forEach(font => {
          console.log(`  - ${font.filename} (${font.original_path})`);
        });
      });
    }
  }

  close(): void {
    this.db.close();
  }
}

// CLI interface
if (import.meta.main) {
  const args = process.argv.slice(2);
  const command = args[0];
  
  const cli = new FontCLI();
  
  const showHelp = () => {
    console.log(`
🎨 Font Collection CLI

Usage: bun run src/cli.ts <command> [options]

Commands:
  stats      Show font collection statistics
  progress   Show scanning progress
  reset      Reset scanning progress (forces re-scan)
  search     Search for fonts by name or path
  duplicates Check for duplicate fonts
  help       Show this help message

Examples:
  bun run src/cli.ts stats
  bun run src/cli.ts search "Arial"
  bun run src/cli.ts progress
  bun run src/cli.ts reset
`);
  };
  
  (async () => {
    try {
      switch (command) {
        case 'stats':
          await cli.showStats();
          break;
        case 'progress':
          await cli.showProgress();
          break;
        case 'reset':
          await cli.resetProgress();
          break;
        case 'search':
          const searchTerm = args[1];
          if (!searchTerm) {
            console.log("❌ Please provide a search term. Example: bun run src/cli.ts search Arial");
            process.exit(1);
          }
          await cli.findFont(searchTerm);
          break;
        case 'duplicates':
          await cli.checkDuplicates();
          break;
        case 'help':
        default:
          showHelp();
          break;
      }
    } catch (error) {
      console.error("❌ Error:", error);
    } finally {
      cli.close();
    }
  })();
}
