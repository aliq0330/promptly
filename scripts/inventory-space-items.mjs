#!/usr/bin/env node
// Envanter (docs/history/518-*, Faz 0c): migration'lardan her işlevin SON tanımını çıkarır ve verilen kalıplara dokunanları listeler.
// Gerçek kaynak canlı `pg_proc`tur; bu betik depodaki "son tanımı" gösterir (düşürülmüş işlevi `drop function` ile eler) ve CI'da bilgilendiricidir.
//   node scripts/inventory-space-items.mjs                       # space_items içerik + ekip sütunları
//   node scripts/inventory-space-items.mjs --pattern 'team_file_id|team_project_id'   # kendi kalıbın
//   node scripts/inventory-space-items.mjs --json
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "supabase", "migrations");
const args = process.argv.slice(2);
const json = args.includes("--json");
const pi = args.indexOf("--pattern");
const pattern = new RegExp(pi >= 0 ? args[pi + 1] : "\\bspace_items\\b|file_item_id|team_area_main|team_board_group_id|team_board_position|team_creator_id|team_access_mode", "i");

/** İşlev adı → { file, body } (en son tanım kazanır). */
const defs = new Map();
const FN = /create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?("?[a-z_0-9]+"?)\s*\(/gi;
const DROP = /drop\s+function\s+(?:if\s+exists\s+)?(?:public\.)?("?[a-z_0-9]+"?)\s*\(/gi;

for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
  const sql = readFileSync(join(dir, file), "utf8");
  const events = [];
  for (const m of sql.matchAll(FN)) events.push({ at: m.index, kind: "def", name: m[1].replace(/"/g, "").toLowerCase() });
  for (const m of sql.matchAll(DROP)) events.push({ at: m.index, kind: "drop", name: m[1].replace(/"/g, "").toLowerCase() });
  events.sort((a, b) => a.at - b.at);
  events.forEach((ev, i) => {
    if (ev.kind === "drop") { defs.delete(ev.name); return; }
    const end = i + 1 < events.length ? events[i + 1].at : sql.length;
    // Aynı ad için aşırı yüklemeler tek girişte birleşir (imza ayırt edilmez); gövdeler art arda eklenir.
    const prev = defs.get(ev.name);
    defs.set(ev.name, { file, body: (prev && prev.file === file ? prev.body : "") + sql.slice(ev.at, end) });
  });
}

const hits = [...defs.entries()]
  .filter(([, d]) => pattern.test(d.body))
  .map(([name, d]) => ({ name, file: d.file, matches: [...new Set([...d.body.matchAll(new RegExp(pattern.source, "gi"))].map((m) => m[0].toLowerCase()))].sort() }))
  .sort((a, b) => a.name.localeCompare(b.name));

if (json) {
  console.log(JSON.stringify(hits, null, 2));
} else {
  console.log(`# ${hits.length} işlev kalıba dokunuyor (/${pattern.source}/i); kaynak: depodaki son tanım`);
  for (const h of hits) console.log(`${h.name.padEnd(46)} ${h.file.slice(0, 14)}  ${h.matches.join(", ")}`);
}
