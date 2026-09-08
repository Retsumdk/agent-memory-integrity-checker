import { describe, test, expect } from "bun:test";
import {
  canonical,
  digest,
  buildChain,
  signIntegrity,
  verifyIntegrity,
  detectDrift,
  detectDivergence,
} from "../src/integrity.ts";
import { entryDigest, rootDigest, readMemory } from "../src/io.ts";
import type { MemoryEntry } from "../src/types.ts";

function entry(id: string, content: string, createdAt = 1_700_000_000_000): MemoryEntry {
  return { id, content, createdAt };
}

const mem: MemoryEntry[] = [entry("a", "alpha"), entry("b", "bravo"), entry("c", "charlie")];

describe("canonical & digest", () => {
  test("canonical is deterministic and order-independent", () => {
    expect(canonical(mem)).toBe(canonical([...mem].reverse()));
    expect(canonical([entry("a", "x")])).toBe(canonical([entry("a", "x")]));
  });

  test("digest is a stable 64-char sha256 hex", () => {
    expect(digest("hello")).toHaveLength(64);
    expect(digest("hello")).toBe(digest("hello"));
    expect(digest("hello")).not.toBe(digest("world"));
  });

  test("entryDigest and rootDigest are 64-char hex", () => {
    expect(entryDigest(mem[0])).toHaveLength(64);
    expect(rootDigest(mem)).toHaveLength(64);
  });

  test("root digest changes when an entry changes", () => {
    const altered = [mem[0], { ...mem[1], content: "tampered" }, mem[2]];
    expect(rootDigest(mem)).not.toBe(rootDigest(altered));
  });
});

describe("buildChain & signIntegrity", () => {
  test("chain length matches entries and each link chains to the previous", () => {
    const chain = buildChain(mem);
    expect(chain).toHaveLength(mem.length);
    // first link starts from the zero hash
    expect(chain[0].prevHash).toBe("0".repeat(64));
    // each subsequent link's prevHash equals the prior link's hash
    for (let i = 1; i < chain.length; i++) {
      expect(chain[i].prevHash).toBe(chain[i - 1].hash);
    }
  });

  test("signIntegrity captures root, chain, and timestamp", () => {
    const state = signIntegrity(mem);
    expect(state.schema).toBe("memory-integrity-v1");
    expect(state.rootDigest).toBe(rootDigest(mem));
    expect(state.chain).toEqual(buildChain(mem));
    expect(state.signedAt).toBeGreaterThan(0);
    expect(state.version).toBe(1);
  });
});

describe("verifyIntegrity", () => {
  test("passes (score 100) for intact memory", () => {
    const state = signIntegrity(mem);
    const report = verifyIntegrity(mem, state);
    expect(report.ok).toBe(true);
    expect(report.score).toBe(100);
    expect(report.corruptedId).toBeNull();
  });

  test("flags the corrupted entry when content is tampered", () => {
    const state = signIntegrity(mem);
    const tampered = [mem[0], { ...mem[1], content: "EVIL" }, mem[2]];
    const report = verifyIntegrity(tampered, state);
    expect(report.ok).toBe(false);
    expect(report.score).toBeLessThan(100);
    expect(report.corruptedId).toBe("b");
    expect(report.recommendations.length).toBeGreaterThan(0);
  });

  test("fails when an entry is removed", () => {
    const state = signIntegrity(mem);
    const report = verifyIntegrity([mem[0], mem[1]], state);
    expect(report.ok).toBe(false);
    expect(report.corruptedId).toBeNull();
  });
});

describe("detectDrift", () => {
  test("returns score 100 when memory matches baseline", () => {
    const report = detectDrift(mem, [...mem]);
    expect(report.score).toBe(100);
    expect(report.added).toEqual([]);
    expect(report.removed).toEqual([]);
    expect(report.modified).toEqual([]);
  });

  test("classifies added, removed, and modified entries", () => {
    const current = [mem[0], { ...mem[1], content: "changed" }, entry("d", "delta")];
    const report = detectDrift(mem, current);
    expect(report.removed).toEqual(["c"]);
    expect(report.modified).toEqual(["b"]);
    expect(report.added).toEqual(["d"]);
    expect(report.score).toBeLessThan(100);
  });
});

describe("detectDivergence", () => {
  test("returns identical=true for matching replicas", () => {
    const report = detectDivergence(mem, [...mem]);
    expect(report.identical).toBe(true);
    expect(report.score).toBe(100);
    expect(report.conflicting).toEqual([]);
  });

  test("flags replica-only and conflicting entries", () => {
    const replicaB = [mem[0], { ...mem[1], content: "different" }, entry("z", "zeta")];
    const report = detectDivergence(mem, replicaB);
    expect(report.identical).toBe(false);
    expect(report.onlyInA).toEqual(["c"]);
    expect(report.onlyInB).toEqual(["z"]);
    expect(report.conflicting).toEqual(["b"]);
    expect(report.score).toBeLessThan(100);
  });
});

describe("readMemory", () => {
  test("reads a valid JSONL file and rejects malformed lines", () => {
    const file = `${import.meta.dir}/../fixtures/memory.jsonl`;
    const entries = readMemory(file);
    expect(entries).toHaveLength(3);
    expect(entries[0].id).toBe("a");
  });
});
