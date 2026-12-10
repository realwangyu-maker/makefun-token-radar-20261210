// Token launch radar — snapshot in, ranked board and dashboard dossier out.
//
// Usage:
//   MAKEFUN_OUTPUT_DIR=out node main.ts --input <path/to/snapshot.json>
//
// The run reads one sealed snapshot, scores every protocol with the radar-2
// model in lib/model.ts, and writes the output directory:
//   board.json     the ranked board, all 200 rows, canonical JSON
//   data.js        the dashboard dataset as one script (window.RADAR)
//   dashboard/     a copy of the dashboard page
//   screenshots/   a copy of the dashboard screenshots
//   dossier.json   the dossier buildDossier writes from dashboard/ + screenshots/
//
// Nothing here touches the network: the snapshot is the only input, and the
// board is a pure function of it, so two runs write byte-identical outputs.

import { chmodSync, cpSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { boardIssue, buildRadar, dataScript, parseSnapshot } from "./lib/model.ts";
import { buildDossier } from "./vendor/makefun-board.ts";

/** The directory this file lives in: the repository root, wherever the run starts from. */
const HERE = dirname(fileURLToPath(import.meta.url));

/** The snapshot path from --input, or a failure naming the flag. */
function inputPath(argv: string[]): string {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--input" && i + 1 < argv.length) return argv[i + 1]!;
    if (argv[i]!.startsWith("--input=")) return argv[i]!.slice("--input=".length);
  }
  throw new Error("pass the snapshot with --input <path/to/snapshot.json>");
}

/** The output directory: MAKEFUN_OUTPUT_DIR when set, else "out". */
function outputDir(): string {
  const dir = process.env.MAKEFUN_OUTPUT_DIR;
  if (dir !== undefined && dir !== "") return dir;
  // The grading sandbox runs from / with the repository read-only at /bot and an empty
  // writable /output: "out" next to the working directory does not exist there, so fall
  // back to /output when it is present. Locally /output does not exist, so "out" stays.
  try {
    if (statSync("/output").isDirectory()) return "/output";
  } catch {
    /* fall through to "out" */
  }
  return "out";
}

/** Directories 0755 and files 0644 under `dir`, so the output is writable-owned even when the
 *  sources were copied from a read-only mount (cpSync keeps their 0444 modes). */
function fixModes(dir: string): void {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      chmodSync(p, 0o755);
      fixModes(p);
    } else if (e.isFile()) {
      chmodSync(p, 0o644);
    }
  }
}

function main(): void {
  const snapshot = parseSnapshot(readFileSync(inputPath(process.argv.slice(2)), "utf8"));
  const { board, radar } = buildRadar(snapshot);
  const problem = boardIssue(board, snapshot);
  if (problem !== null) throw new Error(`board rejected: ${problem}`);

  const out = outputDir();
  mkdirSync(join(out, "dashboard"), { recursive: true });
  mkdirSync(join(out, "screenshots"), { recursive: true });
  // The dashboard and screenshots live next to this file, not next to the working
  // directory: the grading sandbox runs `node /bot/main.ts` from /, so a bare
  // "dashboard" would resolve to /dashboard and fail with ENOENT.
  cpSync(join(HERE, "dashboard"), join(out, "dashboard"), { recursive: true });
  cpSync(join(HERE, "screenshots"), join(out, "screenshots"), { recursive: true });
  chmodSync(join(out, "dashboard"), 0o755);
  chmodSync(join(out, "screenshots"), 0o755);
  fixModes(join(out, "dashboard"));
  fixModes(join(out, "screenshots"));
  writeFileSync(join(out, "board.json"), JSON.stringify({ rows: board }) + "\n", { mode: 0o644 });
  writeFileSync(join(out, "data.js"), dataScript(radar), { mode: 0o644 });
  const dossier = buildDossier(out, { text_max_bytes: 65536 });
  writeFileSync(join(out, "dossier.json"), dossier, { mode: 0o644 });
  // The mode passed to writeFileSync is still masked by the process umask, so set the
  // output files' modes explicitly: the scorer requires 0644 files and 0755 directories.
  chmodSync(join(out, "board.json"), 0o644);
  chmodSync(join(out, "data.js"), 0o644);
  chmodSync(join(out, "dossier.json"), 0o644);

  const covered = snapshot.watchlist.filter((slug) => board.some((row) => row.slug === slug)).length;
  console.log(`board: ${board.length} rows, watchlist ${covered}/${snapshot.watchlist.length}, dossier ${dossier.length} bytes -> ${out}/`);
}

main();
