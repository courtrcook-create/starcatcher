// Builds starcatcher.mcpb, the one-click Claude Desktop extension.
// Everything it needs is inside: the bundled server, the demo, the portal and the art. No Node setup for the user.
import { execSync } from "node:child_process";
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const run = (c) => execSync(c, { stdio: "inherit" });
run("node scripts/build.mjs");

const out = "build/extension";
rmSync("build", { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// Keep the extension's version in step with the package.
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const manifest = JSON.parse(readFileSync("extension/manifest.json", "utf8"));
writeFileSync(`${out}/manifest.json`, JSON.stringify({ ...manifest, version }, null, 2));

cpSync("extension/icon.png", `${out}/icon.png`);
cpSync("dist", `${out}/dist`, { recursive: true });
cpSync("examples", `${out}/examples`, { recursive: true });
cpSync("src/portal", `${out}/src/portal`, { recursive: true });
cpSync("src/cli.ts", `${out}/src/cli.ts`);            // the CLI reads its own help text from here
cpSync("assets/poses", `${out}/assets/poses`, { recursive: true });
cpSync("LICENSE", `${out}/LICENSE`);
cpSync("DATA.md", `${out}/DATA.md`);

run(`npx -y @anthropic-ai/mcpb pack ${out} starcatcher.mcpb`);
console.log("✦ starcatcher.mcpb is ready. Attach it to a GitHub release for a one-click download.");
