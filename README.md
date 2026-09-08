# agent-memory-integrity-checker

Verifies memory state consistency across session boundaries, detecting corruption, drift, and divergence patterns with integrity scoring and actionable fix recommendations.

## Problem

Autonomous agents persist memory across sessions, but nothing guarantees that what an agent reads back is what it actually wrote. Memory can be silently corrupted (a partial write, a truncated file, a bad merge), drift away from a known-good baseline as sessions churn, or diverge across replicas when the same store is synced to multiple hosts. When an agent acts on corrupted or drifted memory, the failure is silent — the agent behaves confidently on wrong data. There is no built-in way to answer: *"Is this memory store still the one I signed?"*

## Solution

This CLI gives every memory store a tamper-evident fingerprint and a scored health report. It builds a **signed SHA-256 hash chain** over the entries in a JSONL memory file, then lets you verify the store against that signature at any later point. Beyond integrity, it quantifies **drift** (how far current memory has evolved from a baseline snapshot) and **divergence** (how two replicas of the same store disagree), each with an actionable recommendation. Instead of a binary "it loaded," you get a 0–100 integrity score and the exact entry that broke the chain.

## How it works

```
memory.jsonl ──► readMemory() ──► rootDigest() ──► signIntegrity()
                                        │              │
                                        ▼              ▼
                                 SHA-256 root     hash chain (prevHash → entryHash → hash)
                                        │              │
                                        └──────► integrity.json (signed state)
                                                      │
verify <file> <state> ◄──────────────────────────────┘
        │
        ├─ rootDigest matches state.rootDigest?  ──► score 100, MEMORY INTACT
        └─ mismatch ──► walk the chain to find the corrupted entry ──► MEMORY CORRUPTED
```

- **Canonical hashing** — entries are serialized with sorted keys so hashing is order-independent and deterministic across runtimes.
- **Signed hash chain** — each entry's digest is chained to the previous link's hash, so a single modified entry is pinpointed by index and id.
- **Drift & divergence** — set-based comparison of entry ids plus content digests to classify additions, removals, and modifications.

## Getting started

Requires [Bun](https://bun.sh) (≥1.0).

```bash
git clone https://github.com/Retsumdk/agent-memory-integrity-checker.git
cd agent-memory-integrity-checker
bun install
```

Create a JSONL memory file (one JSON object per line):

```bash
printf '%s\n' \
  '{"id":"a","content":"alpha","createdAt":1700000000000}' \
  '{"id":"b","content":"bravo","createdAt":1700000001000}' \
  '{"id":"c","content":"charlie","createdAt":1700000002000}' \
  > memory.jsonl
```

## Usage

### Sign a memory file

```bash
bun run src/index.ts sign memory.jsonl -o integrity.json
```

```
== Signed integrity state ==
  file: memory.jsonl
  entries: 3
  rootDigest: 8fd75008aa6230d177a20cbae5c4c77ba4fa2d87ee0bfc9e09a59ad05f1cdb41
  chainLength: 3
  signedAt: 1788881377736
  stateFile: integrity.json
```

### Verify integrity

```bash
bun run src/index.ts verify memory.jsonl integrity.json
```

Intact store (exit 0):

```
== Integrity report ==
  ok: true
  score: 100
  entryCount: 3
  rootDigest: 8fd75008aa6230d177a20cbae5c4c77ba4fa2d87ee0bfc9e09a59ad05f1cdb41
  expectedDigest: 8fd75008aa6230d177a20cbae5c4c77ba4fa2d87ee0bfc9e09a59ad05f1cdb41
  corruptedId: none
  recommendations: ["Memory is intact and matches the signed state."]

Verdict: MEMORY INTACT
```

After tampering with entry `b` (exit 1):

```
== Integrity report ==
  ok: false
  score: 67
  ...
  corruptedId: b
  recommendations: ["Entry \"b\" was modified since signing. Restore it from a trusted replica.", ...]

Verdict: MEMORY CORRUPTED
```

### Detect drift from a baseline

```bash
bun run src/index.ts drift baseline.jsonl current.jsonl
```

### Detect divergence between replicas

```bash
bun run src/index.ts divergence replica-a.jsonl replica-b.jsonl
```

### Print the canonical digest

```bash
bun run src/index.ts hash memory.jsonl
```

## CLI reference

| Command | Arguments | Description |
|---------|-----------|-------------|
| `sign` | `<file>` `[-o, --out <path>]` | Build a signed integrity state for a JSONL memory file |
| `verify` | `<file>` `<state>` | Verify a memory file against a signed state (exit 1 on corruption) |
| `drift` | `<baseline>` `<current>` | Score and classify drift from a baseline snapshot |
| `divergence` | `<replicaA>` `<replicaB>` | Score and classify divergence between two replicas |
| `hash` | `<file>` | Print the canonical form and SHA-256 digest |

## Development

```bash
bun test          # run the test suite
bun run build     # type-check with tsc
```

## License

MIT — see [LICENSE](LICENSE).

---

Built by [Retsumdk](https://github.com/Retsumdk)
