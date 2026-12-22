import { mkdir, readFile, readdir, rename, stat, unlink, utimes, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

function cacheDirectory(): string | null {
  const configured = process.env.NOTION_TUI_CACHE_DIR?.trim();
  if (configured?.toLowerCase() === "off") return null;
  if (configured) {
    if (configured === "~") return homedir();
    if (configured.startsWith("~/")) return join(homedir(), configured.slice(2));
    return resolve(configured);
  }
  return join(homedir(), ".cache", "notion-tui");
}

function cachePath(key: string): string | null {
  const directory = cacheDirectory();
  if (!directory) return null;
  const filename = Buffer.from(key).toString("hex");
  return join(directory, `${filename}.json`);
}

export async function readCache<T>(key: string): Promise<{ value: T; savedAt: string } | null> {
  const path = cachePath(key);
  if (!path) return null;
  try {
    const content = JSON.parse(await readFile(path, "utf8")) as { key?: string; value: T; savedAt: string };
    if (content.key !== undefined && content.key !== key) {
      throw new Error(`Cache entry key mismatch for ${key}`);
    }
    const now = new Date();
    await utimes(path, now, now).catch(() => undefined);
    return content;
  } catch (cause) {
    if (isMissingFile(cause) || cause instanceof SyntaxError) return null;
    throw cause;
  }
}

export async function writeCache<T>(key: string, value: T): Promise<void> {
  const path = cachePath(key);
  if (!path) return;
  const directory = join(path, "..");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const temporaryPath = join(directory, `.notion-tui-tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  try {
    await writeFile(temporaryPath, JSON.stringify({ key, value, savedAt: new Date().toISOString() }), {
      mode: 0o600,
      flag: "wx",
    });
    await rename(temporaryPath, path);
  } catch (cause) {
    await unlink(temporaryPath).catch(() => undefined);
    throw cause;
  }
}

export async function pruneCache(maxAgeDays = 90): Promise<number> {
  const directory = cacheDirectory();
  if (!directory) return 0;
  const cutoff = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;
  let removed = 0;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(directory, entry.name);
    let modified: number;
    try {
      modified = (await stat(path)).mtimeMs;
    } catch {
      continue;
    }
    if (modified > cutoff) continue;
    const isTemporary = entry.name.startsWith(".notion-tui-tmp-");
    const isCacheEntry = await isOwnedCacheEntry(directory, entry.name);
    if (!isTemporary && !isCacheEntry) continue;
    await unlink(path);
    removed++;
  }
  return removed;
}

async function isOwnedCacheEntry(directory: string, filename: string): Promise<boolean> {
  if (!filename.endsWith(".json")) return false;
  try {
    const record = JSON.parse(await readFile(join(directory, filename), "utf8")) as { key?: unknown };
    return typeof record.key === "string" &&
      `${Buffer.from(record.key).toString("hex")}.json` === filename;
  } catch {
    return false;
  }
}

export function isOfflineError(cause: unknown): boolean {
  if (typeof cause !== "object" || cause === null) return false;
  const error = cause as { status?: unknown; code?: unknown; name?: unknown; cause?: unknown };
  if (typeof error.status === "number") return error.status >= 500;
  if (error.name === "TimeoutError") return true;
  if (error.name === "AbortError") return false;
  if (typeof error.code === "string" && [
    "ECONNREFUSED",
    "ECONNRESET",
    "ENOTFOUND",
    "EAI_AGAIN",
    "ETIMEDOUT",
    "ENETUNREACH",
    "EHOSTUNREACH",
    "UND_ERR_CONNECT_TIMEOUT",
    "UND_ERR_HEADERS_TIMEOUT",
    "UND_ERR_SOCKET",
  ].includes(error.code)) return true;
  if (cause instanceof TypeError && error.cause !== undefined) {
    return isOfflineError(error.cause);
  }
  return false;
}

function isMissingFile(cause: unknown): boolean {
  return typeof cause === "object" && cause !== null && "code" in cause && cause.code === "ENOENT";
}
