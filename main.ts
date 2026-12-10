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

import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { boardIssue, buildRadar, dataScript, parseSnapshot } from "./lib/model.ts";
import { buildDossier } from "./vendor/makefun-board.ts";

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
  return dir !== undefined && dir !== "" ? dir : "out";
}

function main(): void {
  const snapshot = parseSnapshot(readFileSync(inputPath(process.argv.slice(2)), "utf8"));
  const { board, radar } = buildRadar(snapshot);
  const problem = boardIssue(board, snapshot);
  if (problem !== null) throw new Error(`board rejected: ${problem}`);

  const out = outputDir();
  mkdirSync(join(out, "dashboard"), { recursive: true });
  mkdirSync(join(out, "screenshots"), { recursive: true });
  cpSync("dashboard", join(out, "dashboard"), { recursive: true });
  cpSync("screenshots", join(out, "screenshots"), { recursive: true });
  writeFileSync(join(out, "board.json"), JSON.stringify({ rows: board }) + "\n");
  writeFileSync(join(out, "data.js"), dataScript(radar));
  const dossier = buildDossier(out, { text_max_bytes: 65536 });
  writeFileSync(join(out, "dossier.json"), dossier);

  const covered = snapshot.watchlist.filter((slug) => board.some((row) => row.slug === slug)).length;
  console.log(`board: ${board.length} rows, watchlist ${covered}/${snapshot.watchlist.length}, dossier ${dossier.length} bytes -> ${out}/`);
}

main();
