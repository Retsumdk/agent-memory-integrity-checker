import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import type { MemoryEntry } from "./types";

/**
 * Canonical, deterministic string form of any JSON value. Object keys are
 * sorted so that semantically identical values always produce the same digest
 * regardless of key order.
 */
function canonicalValue(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalValue).join(",")}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalValue(record[key])}`).join(",")}}`;
}

/** SHA-256 hex digest of a single memory entry. */
export function entryDigest(entry: MemoryEntry): string {
  return createHash("sha256").update(canonicalValue(entry)).digest("hex");
}

/** SHA-256 hex digest of the full ordered memory store. */
export function rootDigest(entries: MemoryEntry[]): string {
  const joined = entries.map(entryDigest).join("\n");
  return createHash("sha256").update(joined).digest("hex");
}

/** Read and validate a JSONL memory file into an array of entries. */
export function readMemory(path: string): MemoryEntry[] {
  if (!existsSync(path)) throw new Error(`Memory file not found: ${path}`);
  const raw = readFileSync(path, "utf-8");
  const lines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return lines.map((line, index) => {
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      throw new Error(`Invalid JSON on line ${index + 1} of ${path}`);
    }
    if (!isMemoryEntry(value)) {
      throw new Error(`Invalid memory entry on line ${index + 1} of ${path}`);
    }
    return value;
  });
}

function isMemoryEntry(value: unknown): value is MemoryEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === "string" &&
    entry.id.length > 0 &&
    typeof entry.content === "string" &&
    typeof entry.createdAt === "number" &&
    Number.isFinite(entry.createdAt) &&
    (entry.updatedAt === undefined ||
      (typeof entry.updatedAt === "number" && Number.isFinite(entry.updatedAt))) &&
    (entry.tags === undefined ||
      (Array.isArray(entry.tags) && entry.tags.every((tag) => typeof tag === "string"))) &&
    (entry.version === undefined ||
      (typeof entry.version === "number" && Number.isInteger(entry.version)))
  );
}
