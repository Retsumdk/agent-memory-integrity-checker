import { createHash } from "node:crypto";
import { entryDigest, rootDigest } from "./io";
import type {
  ChainLink,
  DivergenceReport,
  DriftReport,
  IntegrityReport,
  IntegrityState,
  MemoryEntry,
} from "./types";

/** Canonical, order-independent, deterministic string form of a memory store. */
export function canonical(entries: MemoryEntry[]): string {
  const normalized = entries
    .map((entry) => ({ ...entry, tags: [...(entry.tags ?? [])].sort() }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return JSON.stringify(normalized);
}

/** SHA-256 hex digest of a string. */
export function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Build a signed hash chain over an ordered memory store. */
export function buildChain(entries: MemoryEntry[]): ChainLink[] {
  const chain: ChainLink[] = [];
  let prevHash = "0".repeat(64);
  for (let index = 0; index < entries.length; index++) {
    const entryHash = entryDigest(entries[index]);
    const hash = digest(`${prevHash}${entryHash}${index}`);
    chain.push({ index, prevHash, entryHash, hash });
    prevHash = hash;
  }
  return chain;
}

/** Produce a signed integrity state for a memory file. */
export function signIntegrity(entries: MemoryEntry[]): IntegrityState {
  return {
    schema: "memory-integrity-v1",
    rootDigest: rootDigest(entries),
    chain: buildChain(entries),
    signedAt: Date.now(),
    version: 1,
  };
}

/** Verify a memory file against a signed state, returning a scored report. */
export function verifyIntegrity(entries: MemoryEntry[], state: IntegrityState): IntegrityReport {
  const expected = state.rootDigest;
  const actual = rootDigest(entries);
  const ok = expected === actual;
  const recommendations: string[] = [];
  let corruptedId: string | null = null;

  if (ok) {
    recommendations.push("Memory is intact and matches the signed state.");
  } else {
    for (let index = 0; index < entries.length; index++) {
      const chainLink = state.chain.find((link) => link.index === index);
      if (chainLink && chainLink.entryHash !== entryDigest(entries[index])) {
        corruptedId = entries[index].id;
        break;
      }
    }
    if (corruptedId) {
      recommendations.push(`Entry "${corruptedId}" was modified since signing. Restore it from a trusted replica.`);
    } else {
      recommendations.push("Entry count or ordering changed since signing. Re-sign the state after a legitimate update.");
    }
    recommendations.push("Do not trust memory that fails integrity verification.");
  }

  const intact = entries.length - (corruptedId ? 1 : 0);
  const score = ok ? 100 : Math.max(0, Math.round((intact / Math.max(1, entries.length)) * 100));

  return {
    ok,
    score,
    entryCount: entries.length,
    rootDigest: actual,
    expectedDigest: expected,
    corruptedId,
    recommendations,
  };
}

/** Compare current memory to a baseline snapshot, scoring drift. */
export function detectDrift(baseline: MemoryEntry[], current: MemoryEntry[]): DriftReport {
  const baselineMap = new Map(baseline.map((entry) => [entry.id, entry]));
  const currentMap = new Map(current.map((entry) => [entry.id, entry]));

  const removed = baseline.filter((entry) => !currentMap.has(entry.id)).map((entry) => entry.id);
  const added = current.filter((entry) => !baselineMap.has(entry.id)).map((entry) => entry.id);
  const modified = current
    .filter((entry) => {
      const prior = baselineMap.get(entry.id);
      return prior !== undefined && entryDigest(entry) !== entryDigest(prior);
    })
    .map((entry) => entry.id);

  const changed = removed.length + added.length + modified.length;
  const total = Math.max(1, baseline.length + current.length);
  const driftRatio = changed / total;
  const score = Math.max(0, Math.round((1 - driftRatio) * 100));

  const recommendations: string[] = [];
  if (score >= 90) recommendations.push("Memory is stable — low drift detected.");
  else if (score >= 70) recommendations.push("Moderate drift detected. Review the changed entries for expected evolution.");
  else recommendations.push("High drift detected. Investigate whether this is intentional churn or memory loss.");

  return {
    score,
    baselineCount: baseline.length,
    currentCount: current.length,
    driftRatio,
    added,
    removed,
    modified,
    recommendations,
  };
}

/** Detect divergence between two replicas of a memory store. */
export function detectDivergence(a: MemoryEntry[], b: MemoryEntry[]): DivergenceReport {
  const mapA = new Map(a.map((entry) => [entry.id, entry]));
  const mapB = new Map(b.map((entry) => [entry.id, entry]));

  const onlyInA = a.filter((entry) => !mapB.has(entry.id)).map((entry) => entry.id);
  const onlyInB = b.filter((entry) => !mapA.has(entry.id)).map((entry) => entry.id);
  const conflicting = a
    .filter((entry) => {
      const other = mapB.get(entry.id);
      return other !== undefined && entryDigest(entry) !== entryDigest(other);
    })
    .map((entry) => entry.id);

  const identical = onlyInA.length === 0 && onlyInB.length === 0 && conflicting.length === 0;
  const total = Math.max(1, a.length + b.length);
  const diverged = onlyInA.length + onlyInB.length + conflicting.length;
  const score = Math.max(0, Math.round((1 - diverged / total) * 100));

  const recommendations: string[] = [];
  if (identical) recommendations.push("Replicas are identical — no divergence.");
  else if (score >= 80) recommendations.push("Minor divergence. Resolve conflicting entries before merging replicas.");
  else recommendations.push("Significant divergence. Reconcile replicas and re-establish a single source of truth.");

  return { score, identical, onlyInA, onlyInB, conflicting, recommendations };
}
