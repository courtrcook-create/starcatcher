// Bundles Starcatcher into dist/starcatcher.js: one file that runs on plain Node 20+, no TypeScript tooling needed.
// Used by the npm package and the Claude Desktop extension.
import { build } from "esbuild";
const { version } = JSON.parse((await import("node:fs")).readFileSync("package.json", "utf8"));
import { copyFileSync, mkdirSync, chmodSync, readFileSync, writeFileSync } from "node:fs";

mkdirSync("dist", { recursive: true });
await build({
  entryPoints: ["src/cli.ts"],
  outfile: "dist/starcatcher.js",
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  define: { __STARCATCHER_VERSION__: JSON.stringify(version) },
  logLevel: "warning",
});
// esbuild keeps the source's tsx shebang. The bundle is plain JavaScript, so point it at node.
const out = readFileSync("dist/starcatcher.js", "utf8").replace(/^#!.*\n/, "");
writeFileSync("dist/starcatcher.js", `#!/usr/bin/env node\n${out}`);
copyFileSync("src/prompt.md", "dist/prompt.md");   // the sourcing agent reads it from next to itself
chmodSync("dist/starcatcher.js", 0o755);
console.log("✦ built dist/starcatcher.js");
