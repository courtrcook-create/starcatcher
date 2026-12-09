// Points the Claude plugin at the current package version, so the directory listing runs the release
// that was just published. The release job runs this after publishing to npm.
import { readFileSync, writeFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const manifest = "plugin/.claude-plugin/plugin.json";
const mcp = "plugin/.mcp.json";

const m = JSON.parse(readFileSync(manifest, "utf8"));
m.version = version;
writeFileSync(manifest, JSON.stringify(m, null, 2) + "\n");

const s = JSON.parse(readFileSync(mcp, "utf8"));
s.mcpServers.starcatcher.args = s.mcpServers.starcatcher.args.map((a) => (a.startsWith("starcatcher@") ? `starcatcher@${version}` : a));
writeFileSync(mcp, JSON.stringify(s, null, 2) + "\n");
console.log(`✦ plugin now runs starcatcher@${version}`);
