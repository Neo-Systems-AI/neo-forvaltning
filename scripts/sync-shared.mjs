#!/usr/bin/env node
// De felles modulene i `shared/` kopieres inn i pluginene (`scripts/lib/`), fordi en plugin installeres alene og ikke
// kan lese utenfor sin egen mappe. Hva hver plugin får, avledes av importene: et skript i pluginen som importerer
// `./lib/<modul>.mjs` (eller en skill som kjører `scripts/lib/<modul>.mjs`), får modulen, og det modulen selv
// importerer fra `shared/`. `shared/` er kilden; kjør denne etter en endring der, og `check` stopper en kopi som har
// glidd, og en kopi ingen importerer.
//
// `neo-typer.json` i roten, kopien av Neos typer, følger samme regel: et skript som leser `lib/neo-typer.json`, får
// en kopi av fila i roten. Roten er kilden.
//
// Det samme gjelder et avsnitt i `docs/` som en skill må ha ordrett foran seg, fordi en skill ikke viser til en annen
// skill og agenten ikke alltid åpner dokumentet: skillen har en blokk
//
//   <!-- fra docs/<fil>.md#<anker>: kopiert med node scripts/sync-shared.mjs, endres der -->
//   …
//   <!-- slutt -->
//
// og innholdet er teksten under overskriften i pluginens docs/. Dokumentet er kilden; `check` stopper en blokk som har
// glidd.
//
//   node scripts/sync-shared.mjs [--root <dir>]
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, relative } from "node:path";

// Kopien av Neos typer: kilden står i roten, ikke i shared/.
export const TYPER = "neo-typer.json";
const kilden = (root, mod) => (mod === TYPER ? join(root, TYPER) : join(root, "shared", mod));

const walk = (dir) => (existsSync(dir) ? readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)])) : []);
const imports = (file) => [...readFileSync(file, "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1]);

// Modulene en plugin trenger: det skriptene importerer fra lib/, og det de modulene importerer igjen.
export function needs(root, plugin) {
  const scripts = join(root, "plugins", plugin, "scripts");
  const want = new Set();
  const queue = [];
  for (const f of walk(scripts).filter((f) => f.endsWith(".mjs") && !relative(scripts, f).startsWith("lib/"))) {
    for (const spec of imports(f)) {
      const m = spec.match(/^(?:\.\/|\.\.\/)+lib\/([\w-]+\.mjs)$/);
      if (m) queue.push(m[1]);
    }
    if (readFileSync(f, "utf8").includes(`lib/${TYPER}`)) queue.push(TYPER);
  }
  for (const f of walk(join(root, "plugins", plugin, "skills")).filter((f) => f.endsWith(".md"))) {
    for (const [, mod] of readFileSync(f, "utf8").matchAll(/scripts\/lib\/([\w-]+\.mjs)/g)) queue.push(mod);
  }
  while (queue.length) {
    const mod = queue.shift();
    if (want.has(mod)) continue;
    want.add(mod);
    const src = join(root, "shared", mod);
    if (!existsSync(src)) continue;
    for (const spec of imports(src)) {
      const m = spec.match(/^\.\/([\w-]+\.mjs)$/);
      if (m) queue.push(m[1]);
    }
  }
  return [...want].sort();
}

// Kopiene: det som skal være der (`same` når den er lik shared/), det som mangler i shared/, og det ingen importerer.
export function plan(root) {
  const out = [];
  const plugins = existsSync(join(root, "plugins")) ? readdirSync(join(root, "plugins"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) : [];
  for (const p of plugins) {
    const lib = join(root, "plugins", p, "scripts", "lib");
    const want = needs(root, p);
    for (const mod of want) {
      const src = kilden(root, mod);
      const dst = join(lib, mod);
      if (!existsSync(src)) out.push({ plugin: p, mod, missing: true });
      else out.push({ plugin: p, mod, src, dst, same: existsSync(dst) && readFileSync(src, "utf8") === readFileSync(dst, "utf8") });
    }
    for (const f of existsSync(lib) ? readdirSync(lib) : []) if (!want.includes(f)) out.push({ plugin: p, mod: f, dst: join(lib, f), unused: true });
  }
  return out;
}

// Ankeret GitHub gir en overskrift.
const anker = (h) => h.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");

// Teksten under overskriften med ankeret, fram til neste overskrift på samme eller høyere nivå. Null når den mangler.
export function avsnitt(md, id) {
  const lines = md.split("\n");
  const i = lines.findIndex((l) => /^#{1,6}\s/.test(l) && anker(l.replace(/^#+\s+/, "")) === id);
  if (i < 0) return null;
  const nivaa = /^#+/.exec(lines[i])[0].length;
  const slutt = lines.findIndex((l, j) => j > i && new RegExp(`^#{1,${nivaa}}\\s`).test(l));
  return lines.slice(i + 1, slutt < 0 ? undefined : slutt).join("\n").trim();
}

const BLOKK = /(<!-- fra (docs\/[\w-]+\.md)#([^\s:]+):[^>]*-->\n)([\s\S]*?)(<!-- slutt -->)/g;

// Blokkene i skillene som er kopiert fra docs/ i samme plugin: `same` når blokken er lik avsnittet, `missing` når
// dokumentet eller overskriften ikke finnes. `text` er fila slik den skal være.
export function blokker(root) {
  const out = [];
  const plugins = existsSync(join(root, "plugins")) ? readdirSync(join(root, "plugins"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) : [];
  for (const p of plugins) {
    for (const file of walk(join(root, "plugins", p, "skills")).filter((f) => f.endsWith(".md"))) {
      const before = readFileSync(file, "utf8");
      for (const m of before.matchAll(BLOKK)) {
        const [, , doc, id, body] = m;
        const src = join(root, "plugins", p, doc);
        const want = existsSync(src) ? avsnitt(readFileSync(src, "utf8"), id) : null;
        if (want === null) out.push({ plugin: p, file, doc, id, missing: true });
        else out.push({ plugin: p, file, doc, id, same: body === `\n${want}\n\n`, want });
      }
    }
  }
  return out;
}

// Skriver blokkene som har glidd. Returnerer filene som ble endret.
export function skrivBlokker(root) {
  const endret = [];
  for (const file of [...new Set(blokker(root).filter((b) => !b.missing && !b.same).map((b) => b.file))]) {
    const p = relative(join(root, "plugins"), file).split("/")[0];
    const text = readFileSync(file, "utf8").replace(BLOKK, (alt, start, doc, id, _body, slutt) => {
      const src = join(root, "plugins", p, doc);
      const want = existsSync(src) ? avsnitt(readFileSync(src, "utf8"), id) : null;
      return want === null ? alt : `${start}\n${want}\n\n${slutt}`;
    });
    writeFileSync(file, text);
    endret.push(file);
  }
  return endret;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const root = args.includes("--root") ? args[args.indexOf("--root") + 1] : process.cwd();
  for (const i of plan(root)) {
    if (i.missing) console.log(`✗ plugins/${i.plugin} importerer lib/${i.mod}, som ikke finnes i ${i.mod === TYPER ? "roten" : "shared/"}`);
    else if (i.unused) {
      rmSync(i.dst);
      console.log(`fjernet: plugins/${i.plugin}/scripts/lib/${i.mod} (ingen importerer den)`);
    } else if (!i.same) {
      mkdirSync(join(i.dst, ".."), { recursive: true });
      copyFileSync(i.src, i.dst);
      console.log(`kopiert: ${i.mod === TYPER ? "" : "shared/"}${i.mod} → plugins/${i.plugin}`);
    }
  }
  for (const b of blokker(root).filter((x) => x.missing)) console.log(`✗ ${relative(root, b.file)} kopierer ${b.doc}#${b.id}, som ikke finnes i plugins/${b.plugin}`);
  for (const f of skrivBlokker(root)) console.log(`kopiert: avsnittene fra docs/ → ${relative(root, f)}`);
}
