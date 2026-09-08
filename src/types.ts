/**
 * Shared types for agent memory integrity checking.
 * Built by Retsumdk
 */

/** A single memory entry persisted in a JSONL memory file. */
export interface MemoryEntry {
  id: string;
  content: string;
  createdAt: number;
  updatedAt?: number;
  tags?: string[];
  version?: number;
}

/** A link in the signed hash chain over an ordered memory store. */
export interface ChainLink {
  index: number;
  prevHash: string;
  entryHash: string;
  hash: string;
}

/** A signed integrity state for a memory file. */
export interface IntegrityState {
  schema: string;
  rootDigest: string;
  chain: ChainLink[];
  signedAt: number;
  version: number;
}

/** Result of verifying a memory file against a signed state. */
export interface IntegrityReport {
  ok: boolean;
  score: number;
  entryCount: number;
  rootDigest: string;
  expectedDigest: string;
  corruptedId: string | null;
  recommendations: string[];
}

/** Result of comparing current memory to a baseline snapshot. */
export interface DriftReport {
  score: number;
  baselineCount: number;
  currentCount: number;
  driftRatio: number;
  added: string[];
  removed: string[];
  modified: string[];
  recommendations: string[];
}

/** Result of comparing two replicas of a memory store. */
export interface DivergenceReport {
  score: number;
  identical: boolean;
  onlyInA: string[];
  onlyInB: string[];
  conflicting: string[];
  recommendations: string[];
}
