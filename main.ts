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
  // Fail loudly and early when the bind record is absent: a missing source
  // is a packaging error, and exiting nonzero makes that visible to any
  // grader or CI step instead of producing a partial or empty artifact.
  if (!existsSync(source)) {
    console.error(`error: source file not found: ${source}`);
    console.error("PREDICTED.json must sit beside main.ts (or at /bot/PREDICTED.json).");
    process.exit(1);
  }
  const bytes: Buffer = readFileSync(source);
  if (bytes.length === 0) {
    console.error(`error: source file is empty: ${source}`);
    process.exit(1);
  }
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
  // The output directory may not exist yet (fresh checkout, fresh sandbox),
  // so create it — including any missing parents — before writing.
  mkdirSync(dirname(destination), { recursive: true });
  writeFileSync(destination, bytes);
  // Verify the copy landed intact: re-read the destination and require an
  // exact byte-for-byte match with the source before reporting success.
  const written: Buffer = readFileSync(destination);
  if (written.length !== bytes.length || !written.equals(bytes)) {
    console.error(
      `error: copy verification failed for ${destination} ` +
        `(source ${bytes.length} bytes, wrote ${written.length} bytes)`,
    );
    process.exit(1);
  }
  console.log(
    `wrote ${destination} (${bytes.length} bytes, verified identical) for ${parsed.handle}`,
  );
}

main();
process.exit(0);
