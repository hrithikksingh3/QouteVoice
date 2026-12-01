import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** Always test against the current SQL files, even when vitest is started directly (not through `npm test`). */
export default function setup() {
  execFileSync(process.execPath, [fileURLToPath(new URL("../../../scripts/embed-migrations.mjs", import.meta.url))], { stdio: "ignore" });
}
