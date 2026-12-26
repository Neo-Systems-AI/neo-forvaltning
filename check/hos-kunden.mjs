// Lista kunden jobber fra: menneskestegene i integrasjoner/<system>/hos-kunden.md samlet på tvers av systemene, per miljø
// i Neo, med det som kan gjøres nå, det som venter, og lenken til oppskriften. Integrasjonene er per miljø, så lista sier
// alltid hvilket miljø den gjelder. Stegene agenten gjør (gjor: agent), står ikke her; et steg uten gjor står her, så
// ingenting kunden må gjøre, faller ut. Et steg som ikke gjelder i miljøet, står ikke i lista for det. Lages ved behov
// og committes ikke; kilden er oppgavene.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { anchor } from "./les.mjs";
import { GJELDER_IKKE, iMiljo, MILJOER, readConfig, tasks, unnagjort } from "./struktur.mjs";

// Oppskriftene står i docs/ i pluginene, i repoet til markedsplassen pluginene kommer fra (.claude/settings.json).
export function recipeBase(root) {
  const file = join(root, ".claude/settings.json");
  const repo = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")).extraKnownMarketplaces?.["neo-forvaltning"]?.source?.repo : undefined;
  if (!repo) throw new Error(".claude/settings.json sier ikke hvilket repo markedsplassen neo-forvaltning er i (extraKnownMarketplaces), så lista kan ikke lenke til oppskriftene");
  return `https://github.com/${repo}/blob/main/docs/README.md`;
}

const cell = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");

const stor = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// Lista for ett miljø: det som kan gjøres nå, det som venter, og hvor mye som er ferdig.
function forMiljoet(alle, env, base) {
  const steg = alle.map((t) => ({ ...t, m: iMiljo(t.fields, env) }));
  const status = new Map(steg.map((t) => [t.ref, t.m.status]));
  const all = steg.filter((t) => t.fields.gjor !== "agent" && t.m.status !== GJELDER_IKKE);
  const open = all.filter((t) => t.m.status !== "ferdig");
  const waiting = (t) => t.etter.filter((e) => !unnagjort(status.get(e)));
  const now = open.filter((t) => !waiting(t).length);
  const later = open.filter((t) => waiting(t).length);
  const row = (t, extra = []) => `| ${t.system} | [${cell(t.title || t.id)}](integrasjoner/${t.system}/hos-kunden.md#${anchor(`${t.id} ${t.title}`)}) | ${cell(t.m.status)} | ${cell(t.fields.hvem)} | ${extra.map((x) => `${cell(x)} | `).join("")}[${t.system}](${base}) |`;
  const out = [`## ${stor(env)}`, ""];
  const uten = [...new Set(steg.filter((t) => t.m.utenMiljo).map((t) => t.file))];
  if (uten.length) out.push(`Stegene i ${uten.join(", ")} sier ikke hvilket miljø statusen gjelder. Den står her som den står i fila, til stegene har \`miljo\`.`, "");
  if (!all.length) return [...out, `Ingen integrasjoner har oppgaver kunden selv gjør i ${env}.`, ""];
  out.push("### Nå", "");
  if (now.length) out.push("| System | Oppgaven | Status | Hvem | Oppskriften |", "|---|---|---|---|---|", ...now.map((t) => row(t)), "");
  else out.push("Ingenting kan gjøres nå: alt som står igjen, venter på noe annet.", "");
  if (later.length) out.push("### Senere", "", "| System | Oppgaven | Status | Hvem | Venter på | Oppskriften |", "|---|---|---|---|---|---|", ...later.map((t) => row(t, [waiting(t).join(", ")])), "");
  out.push("### Ferdig", "", `${all.length - open.length} av ${all.length} oppgaver er ferdige i ${env}.`, "");
  return out;
}

// Lista for miljøene i Neo (neo.environments i config-fila), eller for det ene som er sagt.
export function render(root, { miljo } = {}) {
  const base = recipeBase(root);
  const envs = readConfig(root).envs;
  const miljoer = envs.length ? envs : MILJOER;
  if (miljo !== undefined && !miljoer.includes(miljo)) throw new Error(`«${miljo}» er ikke et miljø i Neo. Miljøene: ${miljoer.join(", ")}`);
  const alle = tasks(root).filter((t) => !t.error);
  const out = ["# Det kunden må gjøre", "", "Oppgavene kunden selv gjør for at Neo skal kobles til systemene, samlet fra `integrasjoner/*/hos-kunden.md`, per miljø i Neo. Det agenten gjør, står ikke her.", ""];
  for (const env of miljo ? [miljo] : miljoer) out.push(...forMiljoet(alle, env, base));
  return out.join("\n");
}
