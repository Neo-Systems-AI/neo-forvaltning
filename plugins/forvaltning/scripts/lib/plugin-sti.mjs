#!/usr/bin/env node
// Mappa en plugin er installert i, slik Claude Code selv sier det (`installPath` i `claude plugin list --json`).
//
//   node lib/plugin-sti.mjs <plugin>             mappa pluginen er installert i, for dette repoet
//   node lib/plugin-sti.mjs <plugin> <sti>       en fil eller mappe i pluginen, for eksempel README.md
//   node lib/plugin-sti.mjs <plugin> --json      installasjonen som gjelder: { plugin, versjon, scope, sti }
//
// En plugin kan ligge i flere versjoner på maskinen: en eldre i hurtiglageret, en for et annet repo, en for personen.
// Mappene sier ikke hvilken som gjelder, og den siste i en sortert liste er ikke den nyeste (0.9.0 står etter 0.13.5).
// Skriptet velger installasjonen som gjelder repoet det kjøres i, i rekkefølgen Claude Code selv bruker når den samme
// pluginen står i flere scope: managed, så local, så project, så user (code.claude.com/docs/en/plugins/loading.md,
// «Find where a plugin is enabled»). Står flere igjen i samme scope, gjelder den nyeste versjonen.
// Agenten bruker stien herfra når den leser en skill, en oppskrift eller et skript i en annen plugin, eller i en plugin
// som nettopp er installert eller oppdatert. Hver plugin som viser til en annen, har en kopi i scripts/lib/.
//
// Bare lesing. Exit: 0 stien er skrevet ut · 1 pluginen er ikke installert for repoet, eller stien finnes ikke i den ·
// 2 feil bruk.

import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { basename, dirname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { repoRoot } from "./neo-config.mjs";

export class Usage extends Error {}

export const MARKET = "neo-forvaltning";

const ekte = (p) => {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
};

// Mappene som er repoet: roten, og hovedrepoet når roten er et worktree. En plugin installert i prosjektet står på
// hovedrepoet, og gjelder i hvert worktree av det.
export function rotene(root) {
  const ut = [root];
  try {
    const felles = execFileSync("git", ["-C", root, "rev-parse", "--path-format=absolute", "--git-common-dir"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    if (basename(felles) === ".git") ut.push(dirname(felles));
  } catch {}
  return [...new Set(ut.map(ekte))];
}

// Installasjonene som gjelder repoet: for personen (user, managed), og for repoet (project, local).
export function installasjoner(liste, roots) {
  const her = new Set((Array.isArray(roots) ? roots : [roots]).map(ekte));
  return (liste ?? []).filter((x) => String(x.id).endsWith(`@${MARKET}`) && (["user", "managed"].includes(x.scope) || (["project", "local"].includes(x.scope) && x.projectPath && her.has(ekte(x.projectPath)))));
}

// Rekkefølgen mellom scopene: det høyeste gjelder når pluginen står i flere. Et scope skriptet ikke kjenner, står sist.
export const SCOPE = ["managed", "local", "project", "user"];
export const rang = (x) => (SCOPE.includes(x.scope) ? SCOPE.indexOf(x.scope) : SCOPE.length);

// Versjonene som tall, del for del: 0.13.5 er nyere enn 0.9.0. Positivt når a er nyere enn b.
const nyere = (a, b) => {
  const [x, y] = [a, b].map((v) => String(v ?? "").split(".").map((n) => Number.parseInt(n, 10) || 0));
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
};

/**
 * Installasjonen av pluginen som gjelder repoet. Ren.
 *
 * - `liste`: det `claude plugin list --json` gir;
 * - `roots`: mappene som er repoet (rotene);
 * - `finnes`: om en mappe finnes (for testene).
 */
export function installasjonen({ liste, plugin, roots, finnes = existsSync }) {
  const mine = installasjoner(liste, roots)
    .filter((x) => x.id === `${plugin}@${MARKET}` && x.enabled !== false && typeof x.installPath === "string")
    .sort((a, b) => rang(a) - rang(b) || nyere(b.version, a.version));
  if (!mine.length) return { feil: `${plugin}@${MARKET} er ikke installert for dette repoet. Installer den med «claude plugin install ${plugin}@${MARKET} --scope project», og kjør på nytt` };
  const x = mine[0];
  if (!finnes(x.installPath)) return { feil: `${plugin}@${MARKET} ${x.version} står i installasjonslista, men mappa ${x.installPath} finnes ikke. Installer pluginen på nytt («claude plugin install ${plugin}@${MARKET} --scope ${["user", "project", "local"].includes(x.scope) ? x.scope : "project"}»)` };
  return { plugin, versjon: x.version, scope: x.scope, sti: x.installPath, andre: mine.slice(1).map((y) => ({ versjon: y.version, scope: y.scope })) };
}

// En sti under pluginen: relativ, og innenfor mappa.
export function under(sti, del) {
  const n = normalize(del);
  if (n.startsWith(sep) || n === ".." || n.startsWith(`..${sep}`)) throw new Usage(`«${del}» er ikke en sti under pluginen`);
  return join(sti, n);
}

export function main(argv, { log = console.log, probe = {} } = {}) {
  const json = argv.includes("--json");
  const [plugin, del, ...flere] = argv.filter((a) => a !== "--json");
  if (!plugin || plugin.startsWith("--") || flere.length || (del && json)) throw new Usage("Bruk: node lib/plugin-sti.mjs <plugin> [<sti under pluginen> | --json]");
  let liste;
  try {
    liste = (probe.liste ?? (() => JSON.parse(execFileSync("claude", ["plugin", "list", "--json"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 30_000 }))))();
  } catch (e) {
    throw new Error(`claude plugin list svarte ikke: ${String(e.stderr || e.message).split("\n")[0]}. Sjekk at Claude Code er installert og oppdatert`);
  }
  const r = installasjonen({ liste, plugin, roots: probe.roots ?? rotene(repoRoot()), finnes: probe.finnes });
  if (r.feil) throw new Error(r.feil);
  if (json) {
    log(JSON.stringify(r, null, 2));
    return 0;
  }
  const sti = del ? under(r.sti, del) : r.sti;
  if (del && !(probe.finnes ?? existsSync)(sti)) throw new Error(`${del} finnes ikke i ${plugin} ${r.versjon} (${r.sti})`);
  log(sti);
  return 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    process.exit(main(process.argv.slice(2)));
  } catch (e) {
    console.error(e.message);
    process.exit(e instanceof Usage ? 2 : 1);
  }
}
