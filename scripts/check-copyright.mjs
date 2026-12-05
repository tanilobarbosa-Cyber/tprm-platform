// Blocks the build if a repository file looks like it contains text copied from
// protected standards (ISO/IEC, AICPA SOC 2, CIS). We keep only reference IDs and
// our own wording. The phrases below are short, typical fragments of normative text:
// they are used here only as detectors.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", "docs"]);
const EXT = /\.(ts|tsx|js|mjs|sql|csv|md|py|json)$/;
const SELF = "scripts/check-copyright.mjs";

const PHRASES = [
  "shall be defined, approved by management",
  "shall be identified, documented and implemented",
  "shall be established and implemented to manage",
  "the organization shall",
  "information security requirements for mitigating the risks",
  "the entity implements logical access security software",
  "the entity selects and develops control activities",
  "the entity obtains or generates and uses relevant",
  "establish and maintain a process to",
  "establish and maintain an inventory of service providers",
  "processes and procedures should be defined and implemented",
];

const hits = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full);
    else if (EXT.test(name) && relative(ROOT, full) !== SELF && st.size < 2_000_000) {
      const text = readFileSync(full, "utf8").toLowerCase().replace(/\s+/g, " ");
      for (const p of PHRASES) if (text.includes(p)) hits.push(`${relative(ROOT, full)}: "${p}"`);
    }
  }
}
walk(ROOT);

if (hits.length) {
  console.error("Possível texto copiado de norma protegida. Use texto próprio e só o ID de referência:");
  for (const h of hits) console.error("  " + h);
  process.exit(1);
}
console.log("check-copyright: ok");
