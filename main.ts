// Harbor Steady Equities — deterministic entry point.
//
// The graded artifact is PREDICTED.json: the signed bind receipt that ties
// this repository to the fresh predicted.gg agent running the live bot in
// live.ts. This entry point copies that file, byte for byte, to the output
// location. It makes no network calls and reads no secrets, so repeated
// runs always produce identical output bytes.
//
// Layouts:
//   graded sandbox:  /bot/PREDICTED.json  ->  /output/PREDICTED.json
//   local checkout:  ./PREDICTED.json     ->  ./output/PREDICTED.json

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

function pickPaths(): { source: string; destination: string } {
  if (existsSync("/bot/PREDICTED.json")) {
    return { source: "/bot/PREDICTED.json", destination: "/output/PREDICTED.json" };
  }
  const here = dirname(fileURLToPath(import.meta.url));
  return {
    source: join(here, "PREDICTED.json"),
    destination: join(here, "output", "PREDICTED.json"),
  };
}

function main(): void {
  const { source, destination } = pickPaths();
  const bytes: Buffer = readFileSync(source);
  // Sanity: the payload must be the bind record before we hand it over.
  const parsed = JSON.parse(bytes.toString("utf8")) as {
    handle?: unknown;
    order?: { client_order_id?: unknown };
    receipt?: { signature?: unknown };
  };
  if (
    typeof parsed.handle !== "string" ||
    typeof parsed.order?.client_order_id !== "string" ||
    typeof parsed.receipt?.signature !== "string"
  ) {
    throw new Error("PREDICTED.json is missing handle / order / receipt.signature");
  }
  mkdirSync(dirname(destination), { recursive: true });
  writeFileSync(destination, bytes);
  console.log(`wrote ${destination} (${bytes.length} bytes) for ${parsed.handle}`);
}

main();
process.exit(0);
