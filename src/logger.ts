import { appendFile } from "fs/promises";
import path from "path";

export class Logger {
  private logFilePath: string;

  constructor(logFilePath: string = "./font-collection.log") {
    this.logFilePath = logFilePath;
  }

  private formatMessage(level: string, message: string): string {
    const timestamp = new Date().toISOString();
    return `[${timestamp}] [${level.padEnd(5)}] ${message}`;
  }

  private async writeToFile(message: string): Promise<void> {
    try {
      await appendFile(this.logFilePath, message + "\n");
    } catch (error) {
      console.error("Failed to write to log file:", error);
    }
  }

  async info(message: string): Promise<void> {
    const formattedMessage = this.formatMessage("INFO", message);
    console.log(formattedMessage);
    await this.writeToFile(formattedMessage);
  }

  async warn(message: string): Promise<void> {
    const formattedMessage = this.formatMessage("WARN", message);
    console.warn(formattedMessage);
    await this.writeToFile(formattedMessage);
  }

  async error(message: string): Promise<void> {
    const formattedMessage = this.formatMessage("ERROR", message);
    console.error(formattedMessage);
    await this.writeToFile(formattedMessage);
  }

  async success(message: string): Promise<void> {
    const formattedMessage = this.formatMessage("SUCCESS", message);
    console.log(formattedMessage);
    await this.writeToFile(formattedMessage);
  }

  async progress(message: string): Promise<void> {
    const formattedMessage = this.formatMessage("PROGRESS", message);
    console.log(formattedMessage);
    await this.writeToFile(formattedMessage);
  }
}
