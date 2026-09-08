#!/usr/bin/env bun
/**
 * agent-memory-integrity-checker
 *
 * Verifies memory state consistency across session boundaries, detecting
 * corruption, drift, and divergence patterns with integrity scoring and
 * actionable fix recommendations.
 *
 * Built by Retsumdk
 */

import { Command } from "commander";
import { readFileSync, writeFileSync } from "node:fs";
import { readMemory } from "./io";
import {
  canonical,
  digest,
  signIntegrity,
  verifyIntegrity,
  detectDrift,
  detectDivergence,
} from "./integrity";
import type { IntegrityState, MemoryEntry } from "./types";

function printReport(title: string, body: Record<string, unknown>) {
  console.log(`\n== ${title} ==`);
  for (const [key, value] of Object.entries(body)) {
    const rendered = Array.isArray(value) ? JSON.stringify(value) : String(value);
    console.log(`  ${key}: ${rendered}`);
  }
}

const program = new Command();
program
  .name("agent-memory-integrity-checker")
  .description(
    "Verifies memory state consistency across session boundaries, detecting corruption, drift, and divergence patterns with integrity scoring and actionable fix recommendations",
  )
  .version("1.0.0");

program
  .command("sign")
  .description("Build a signed integrity state for a JSONL memory file")
  .argument("<file>", "Path to JSONL memory file")
  .option("-o, --out <path>", "Output path for the signed state", "integrity.json")
  .action((file: string, opts: { out: string }) => {
    const entries = readMemory(file);
    const state = signIntegrity(entries);
    writeFileSync(opts.out, JSON.stringify(state, null, 2), "utf-8");
    printReport("Signed integrity state", {
      file,
      entries: entries.length,
      rootDigest: state.rootDigest,
      chainLength: state.chain.length,
      signedAt: state.signedAt,
      stateFile: opts.out,
    });
  });

program
  .command("verify")
  .description("Verify a JSONL memory file against a signed integrity state")
  .argument("<file>", "Path to JSONL memory file")
  .argument("<state>", "Path to signed integrity state JSON")
  .action((file: string, stateFile: string) => {
    const entries = readMemory(file);
    const state = JSON.parse(readFileSync(stateFile, "utf-8")) as IntegrityState;
    const report = verifyIntegrity(entries, state);
    printReport("Integrity report", {
      ok: report.ok,
      score: report.score,
      entryCount: report.entryCount,
      rootDigest: report.rootDigest,
      expectedDigest: report.expectedDigest,
      corruptedId: report.corruptedId ?? "none",
      recommendations: report.recommendations,
    });
    if (!report.ok) {
      console.log("\nVerdict: MEMORY CORRUPTED");
      process.exit(1);
    }
    console.log("\nVerdict: MEMORY INTACT");
  });

program
  .command("drift")
  .description("Compare current memory to a baseline snapshot")
  .argument("<baseline>", "Path to baseline JSONL memory file")
  .argument("<current>", "Path to current JSONL memory file")
  .action((baseline: string, current: string) => {
    const report = detectDrift(readMemory(baseline), readMemory(current));
    printReport("Drift report", {
      score: report.score,
      baselineCount: report.baselineCount,
      currentCount: report.currentCount,
      driftRatio: report.driftRatio.toFixed(3),
      added: report.added,
      removed: report.removed,
      modified: report.modified,
      recommendations: report.recommendations,
    });
  });

program
  .command("divergence")
  .description("Detect divergence between two replicas of a memory store")
  .argument("<replicaA>", "Path to replica A JSONL memory file")
  .argument("<replicaB>", "Path to replica B JSONL memory file")
  .action((a: string, b: string) => {
    const report = detectDivergence(readMemory(a), readMemory(b));
    printReport("Divergence report", {
      score: report.score,
      identical: report.identical,
      onlyInA: report.onlyInA,
      onlyInB: report.onlyInB,
      conflicting: report.conflicting,
      recommendations: report.recommendations,
    });
  });

program
  .command("hash")
  .description("Print the canonical digest of a memory file")
  .argument("<file>", "Path to JSONL memory file")
  .action((file: string) => {
    const entries = readMemory(file);
    console.log(`canonical: ${canonical(entries)}`);
    console.log(`sha256:    ${digest(canonical(entries))}`);
  });

program.parse(process.argv);
