import { Database } from "bun:sqlite";
import path from "path";

export interface FontRecord {
  id?: number;
  filename: string;
  original_path: string;
  checksum: string;
  created_at?: string;
}

export interface ProgressRecord {
  id?: number;
  directory_path: string;
  status: 'completed' | 'in_progress' | 'error';
  last_updated?: string;
}

export class FontDatabase {
  private db: Database;

  constructor(dbPath: string = "./fonts.db") {
    this.db = new Database(dbPath);
    this.initDatabase();
  }

  private initDatabase() {
    // Create fonts table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS fonts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        filename TEXT NOT NULL,
        original_path TEXT NOT NULL UNIQUE,
        checksum TEXT NOT NULL UNIQUE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Create progress tracking table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS scan_progress (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        directory_path TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL CHECK (status IN ('completed', 'in_progress', 'error')),
        last_updated DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Create indices for better performance
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_fonts_checksum ON fonts(checksum);
      CREATE INDEX IF NOT EXISTS idx_fonts_original_path ON fonts(original_path);
      CREATE INDEX IF NOT EXISTS idx_progress_path ON scan_progress(directory_path);
    `);
  }

  // Font operations
  insertFont(font: Omit<FontRecord, 'id' | 'created_at'>): boolean {
    try {
      const stmt = this.db.prepare(`
        INSERT INTO fonts (filename, original_path, checksum)
        VALUES (?, ?, ?)
      `);
      stmt.run(font.filename, font.original_path, font.checksum);
      return true;
    } catch (error) {
      // Font already exists (checksum or path duplicate)
      return false;
    }
  }

  fontExistsByChecksum(checksum: string): boolean {
    const stmt = this.db.prepare("SELECT 1 FROM fonts WHERE checksum = ?");
    return stmt.get(checksum) !== null;
  }

  fontExistsByPath(originalPath: string): boolean {
    const stmt = this.db.prepare("SELECT 1 FROM fonts WHERE original_path = ?");
    return stmt.get(originalPath) !== null;
  }

  getFontByFilename(filename: string): FontRecord | null {
    const stmt = this.db.prepare("SELECT * FROM fonts WHERE filename = ?");
    return stmt.get(filename) as FontRecord | null;
  }

  getAllFonts(): FontRecord[] {
    const stmt = this.db.prepare("SELECT * FROM fonts ORDER BY created_at DESC");
    return stmt.all() as FontRecord[];
  }

  getFontCount(): number {
    const stmt = this.db.prepare("SELECT COUNT(*) as count FROM fonts");
    const result = stmt.get() as { count: number };
    return result.count;
  }

  // Progress tracking operations
  updateProgress(directoryPath: string, status: ProgressRecord['status']) {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO scan_progress (directory_path, status, last_updated)
      VALUES (?, ?, CURRENT_TIMESTAMP)
    `);
    stmt.run(directoryPath, status);
  }

  getProgress(directoryPath: string): ProgressRecord | null {
    const stmt = this.db.prepare("SELECT * FROM scan_progress WHERE directory_path = ?");
    return stmt.get(directoryPath) as ProgressRecord | null;
  }

  getCompletedDirectories(): string[] {
    const stmt = this.db.prepare("SELECT directory_path FROM scan_progress WHERE status = 'completed'");
    const results = stmt.all() as { directory_path: string }[];
    return results.map(r => r.directory_path);
  }

  getInProgressDirectories(): string[] {
    const stmt = this.db.prepare("SELECT directory_path FROM scan_progress WHERE status = 'in_progress'");
    const results = stmt.all() as { directory_path: string }[];
    return results.map(r => r.directory_path);
  }

  resetProgress() {
    this.db.exec("DELETE FROM scan_progress");
  }

  close() {
    this.db.close();
  }
}
