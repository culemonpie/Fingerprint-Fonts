# 🎨 Font Collection Program

A comprehensive TypeScript program built with Bun that automatically scans directories for font files (.otf and .ttf), detects duplicates using checksums, and organizes them into a flat collection structure with full resumability support.

## ✨ Features

- **Streaming Processing**: Find → Copy → Checksum → Decide approach for immediate results
- **Recursive Directory Scanning**: Scans all subdirectories starting from a specified root directory
- **Duplicate Detection**: Uses SHA-256 checksums to identify and skip duplicate fonts
- **Resumable Operation**: Can be safely interrupted and resumed without reprocessing files
- **Progress Tracking**: Maintains scanning progress in SQLite database for resumability
- **Comprehensive Logging**: Logs to both console and file with detailed progress information
- **Memory Efficient**: No temporary files, no large arrays - processes one file at a time
- **Immediate Feedback**: See results as files are processed in real-time
- **CLI Management**: Includes command-line tools for database management and statistics

## 🚀 Quick Start

### Installation

```bash
# Clone or navigate to the project directory
cd fingerprint-fonts

# Install dependencies (uses Bun's built-in SQLite, no external deps needed)
bun install
```

### Configuration

Edit the configuration constants in `index.ts`:

```typescript
const SOURCE_DIRECTORY = "/Volumes/DESIGN/Jing Mac backup"; // Your source directory
const TARGET_DIRECTORY = "./jerrylums-fonts-collection";      // Where fonts will be copied
const DATABASE_PATH = "./fonts.db";                          // SQLite database file
const LOG_PATH = "./font-collection.log";                   // Log file
const BATCH_SIZE = 5;                                       // Files per batch
const SKIP_DIRECTORY_ANALYSIS = true;                       // Skip upfront analysis for faster start
```

### Running the Program

```bash
# Start the font collection process
bun run start

# Or run with auto-reload during development
bun run dev
```

## 📊 CLI Management

The program includes a comprehensive CLI for managing your font collection:

### View Statistics
```bash
bun run stats
```
Shows total fonts collected, recently added fonts, and database statistics.

### Check Progress
```bash
bun run progress
```
Displays scanning progress, completed directories, and any interrupted scans.

### Search Fonts
```bash
bun run search "Arial"
bun run search "Bold"
```
Find fonts by name or original path.

### Check for Duplicates
```bash
bun run duplicates
```
Verify database integrity and check for any duplicate entries.

### Reset Progress
```bash
bun run reset
```
Clear scanning progress to force a complete re-scan on next run.

### Full CLI Help
```bash
bun run cli help
```

## 🏗️ How It Works

### 1. Scanning Phase
- Recursively scans the source directory for .otf and .ttf files
- Skips system directories (`.git`, `node_modules`, etc.)
- Tracks progress per directory in SQLite database
- Can resume from interruption by skipping completed directories

### 2. Streaming Processing Phase
- **Find one font file** during directory scanning
- **Copy directly to target directory** (no temp files needed)
- **Calculate checksum from target file**
- **Check for duplicates** against database
- **If duplicate: delete target file immediately**
- **If unique: keep file and record in database**
- **Repeat for next font found** (streaming approach)

### 3. Database Schema

**fonts table:**
- `id`: Auto-increment primary key
- `filename`: Sanitized filename in target directory
- `original_path`: Full path to original file location
- `checksum`: SHA-256 hash for duplicate detection
- `created_at`: Timestamp of when font was processed

**scan_progress table:**
- `id`: Auto-increment primary key  
- `directory_path`: Path to directory being tracked
- `status`: 'completed', 'in_progress', or 'error'
- `last_updated`: Timestamp of last status change

## 🔄 Resumability

The program is designed to handle interruptions gracefully:

- **Directory-level progress tracking**: Each directory's completion status is saved
- **Duplicate path detection**: Won't reprocess files that are already in database
- **Checksum verification**: Ensures no duplicate fonts even across different source paths
- **Atomic operations**: Database transactions ensure consistency

If the program is interrupted:
1. On restart, it will skip any directories marked as 'completed'
2. Reset any directories marked as 'in_progress' (they may have been interrupted)
3. Continue from where it left off

## 📁 File Organization

```
fingerprint-fonts/
├── index.ts                 # Main program entry point
├── src/
│   ├── database.ts         # SQLite database operations
│   ├── logger.ts           # Console and file logging
│   ├── scanner.ts          # Directory scanning logic
│   ├── processor.ts        # Font processing and copying
│   ├── utils.ts            # Utility functions (checksum, etc.)
│   └── cli.ts              # Command-line interface
├── jerrylums-fonts-collection/ # Target directory for fonts
├── fonts.db                # SQLite database (created automatically)
├── font-collection.log     # Log file (created automatically)
└── package.json
```

## 🛡️ Error Handling

- **Graceful degradation**: Continues processing other files if individual files fail
- **Detailed logging**: All errors are logged with context
- **Progress preservation**: Database state is maintained even during errors
- **Signal handling**: Responds to CTRL+C and other termination signals gracefully

## 🔧 Advanced Configuration

### Custom Batch Size
Adjust `BATCH_SIZE` in `index.ts` based on your system:
- Lower values (1-3): Better for slower systems or large files
- Higher values (10-20): Faster processing on powerful systems

### Skip Directory Analysis
Set `SKIP_DIRECTORY_ANALYSIS = true` to skip upfront directory scanning:
- **Recommended for old/slow drives**: Avoids long delays before copying starts
- **Recommended for large directory structures**: Gets to actual font copying faster
- **Trade-off**: No progress estimates, but much faster startup time

### Custom File Extensions
Modify the `isFontFile()` function in `src/utils.ts` to support additional font formats:

```typescript
export function isFontFile(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  return ['.otf', '.ttf', '.woff', '.woff2'].includes(ext);
}
```

## 📈 Performance

- **Streaming Architecture**: Processes files immediately as they're found
- **Zero Memory Accumulation**: No large arrays or temporary files
- **Immediate Results**: Start seeing fonts copied within seconds
- **Perfect for Old Drives**: Optimized for slow/failing hardware
- **SQLite Optimization**: Proper indexing for instant duplicate detection
- **Atomic Operations**: Each file operation is isolated and safe

## 🐛 Troubleshooting

### "Source directory does not exist"
- Verify the `SOURCE_DIRECTORY` path is correct and accessible
- Check that any external drives are mounted

### "Permission denied" errors
- Ensure read permissions for source directory
- Ensure write permissions for target directory and `/tmp`

### Database locked errors
- Only run one instance of the program at a time
- If persistent, delete `fonts.db` and restart (you'll lose progress tracking)

### High memory usage
- Reduce `BATCH_SIZE` in configuration
- Check for extremely large font files that might need special handling

## 📝 License

This project is private and intended for personal font collection management.

---

Built with ❤️ using [Bun](https://bun.sh) and TypeScript.
