#!/usr/bin/env node
// Tilstanden: hvor arbeidet står når trappa er grønn, lest av repoet og sandkassen, så /forvaltning:start velger vei
// uten å gjette. Bare lesing.
//
// Skriptet holder filene i <oppsettDir> mot filene Neo selv skriver for sandkassen (`GET /api/config/export`, med
// maskinklienten). En fil er det samme objektet når stien er den samme: Neo gir hver fil stien fra typen og nøkkelen.
// Innholdet sammenlignes ikke her; det gjør planen.
//
//   ny               repoet har ingen løsning og ingen filer i oppsettet. En ny kunde: forklar det sandkassen har, og
//                    legg fram veivalget
//   gjenoppbygging   oppsettet har filer sandkassen mangler. Sandkassen er tom, satt opp på nytt, eller bak repoet.
//                    Rekkefølgen: integrasjonene filene peker på, så plan og gjennomføring, så det som gjøres i Neo-UI
//   fortsett         sandkassen har alle filene i oppsettet, eller løsningen er ikke bygget ennå. Arbeidet fortsetter
//                    der det står
//
//   node tilstand.mjs [--json]
//
// Exit: 0 tilstanden er lest · 1 Neo kunne ikke leses · 2 feil bruk eller config.
import { existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "./lib/neo-config.mjs";
import { apiSettings, neoApi } from "./lib/neo-api.mjs";
import { oppsettDir, refsIn } from "./integrasjoner.mjs";
import { yamlFiles } from "./konfig.mjs";

export class Usage extends Error {}

export const NY = "ny";
export const GJENOPPBYGGING = "gjenoppbygging";
export const FORTSETT = "fortsett";

// Antallet per mappe (typen i Neo): «workflows 10, case-types 1».
const perMappe = (stier) => {
  const n = new Map();
  for (const s of stier) n.set(s.split("/")[0], (n.get(s.split("/")[0]) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([m, k]) => `${m} ${k}`).join(", ");
};

/**
 * Tilstanden, regnet ut av det som kommer inn. Ren.
 *
 * - `repo`: stiene til filene i oppsettet, relative til mappa (`workflows/inntak.yaml`);
 * - `neo`: stiene Neo skriver for sandkassen, på samme form;
 * - `losninger`: mappene i losninger/;
 * - `refs`: pekerne i oppsettet til integrasjoner og postbokser (refsIn);
 * - `environment`: det sandkassen har av integrasjoner og postbokser, eller null når det ikke er lest.
 */
export function tilstanden({ repo = [], neo = [], losninger = [], refs = [], environment = null }) {
  const iNeo = new Set(neo);
  const iRepo = new Set(repo);
  const mangler = repo.filter((p) => !iNeo.has(p)).sort();
  const bareINeo = neo.filter((p) => !iRepo.has(p)).sort();
  const tilstand = !repo.length ? (losninger.length ? FORTSETT : NY) : mangler.length ? GJENOPPBYGGING : FORTSETT;
  const finnes = environment ? new Set([...(environment.integrations ?? []), ...(environment.mailboxes ?? [])].map((x) => x.ref)) : null;
  const integrasjoner = refs.map((r) => ({ ref: r.ref, hva: r.kind === "integration" ? `${r.app} «${r.name}»` : `postboksen ${r.email} (${r.provider})`, system: r.system, files: r.files, iSandkassen: finnes ? finnes.has(r.ref) : null }));
  return { tilstand, repo: repo.length, neo: neo.length, losninger, mangler, bareINeo, integrasjoner };
}

const filene = (files) => (files.length > 3 ? `${files.slice(0, 3).join(", ")} og ${files.length - 3} til` : files.join(", "));

export function render(t, { miljo = "sandkasse", dir = "oppsett" } = {}) {
  const out = ["# Tilstanden", ""];
  out.push(`Repoet: ${t.repo} filer i ${dir}/${t.losninger.length ? `, og ${t.losninger.length === 1 ? "løsningen" : "løsningene"} ${t.losninger.join(", ")}` : ", og ingen løsning"}.`);
  out.push(`Sandkassen (${miljo}): ${t.neo ? `${t.neo} filer` : "tom"}.`, "");
  if (t.tilstand === NY) {
    out.push("Tilstand: ny. Repoet har ingen løsning og ingen filer i oppsettet.", "");
    out.push(t.neo ? `Neste: ta snapshotet, forklar det sandkassen har (${t.neo} filer), og legg fram veivalget.` : "Neste: ta snapshotet (sandkassen er tom), og legg fram veivalget.");
  } else if (t.tilstand === GJENOPPBYGGING) {
    out.push(`Tilstand: gjenoppbygging. Sandkassen mangler ${t.mangler.length} av ${t.repo} filer som står i ${dir}/ (${perMappe(t.mangler)}).${t.neo ? "" : " Den er tom: satt opp på nytt, eller aldri bygget."}`, "");
    out.push("Rekkefølgen:", "");
    if (t.integrasjoner.length) {
      out.push("1. Integrasjonene filene peker på. Planen kan ikke binde en flyt til en integrasjon som ikke finnes:");
      for (const i of t.integrasjoner) out.push(`   - ${i.hva}: ${i.iSandkassen === null ? "sandkassen er ikke lest" : i.iSandkassen ? "finnes i sandkassen" : "mangler i sandkassen"}. ${filene(i.files)} peker på den${i.system ? "" : ". Ingen plugin kjenner typen"}`);
      out.push("   Hva hver trenger, og neste steg: integrasjoner.mjs (/forvaltning:integrasjoner).");
    } else out.push(`1. Integrasjonene: ingen fil i ${dir}/ peker på en integrasjon eller en postboks, så det er ingen å sette opp først.`);
    out.push(`2. Plan og gjennomføring av ${dir}/ (/forvaltning:plan, så /forvaltning:gjennomfor).`);
    out.push("3. Det som gjøres i Neo-UI: stegene på kravene (blir: steg), og det ikke-med.md i snapshotet viser at Neo ikke skriver som fil.");
  } else {
    out.push(t.repo ? `Tilstand: fortsett. Sandkassen har alle ${t.repo} filene i ${dir}/.` : `Tilstand: fortsett. ${t.losninger.length === 1 ? "Løsningen" : "Løsningene"} ${t.losninger.join(", ")} har ingen filer i ${dir}/ ennå.`, "");
    out.push(t.repo ? "Neste: fortsett der arbeidet står: overleveringen i løsningens push/, og åpne PR-er. Planen viser om innholdet er likt." : "Neste: fortsett løypa der løsningen står: overleveringen i løsningens push/, og åpne PR-er.");
  }
  if (t.tilstand !== NY && t.bareINeo.length) out.push("", `Sandkassen har ${t.bareINeo.length} filer som ikke står i ${dir}/ (${perMappe(t.bareINeo)}). Det som er laget i Neo, er like gyldig: snapshotet viser dem.`);
  return out.join("\n");
}

const mapper = (dir) => (existsSync(dir) ? readdirSync(dir).filter((n) => statSync(join(dir, n)).isDirectory()).sort() : []);

export async function main(argv, { log = console.log, probe = {} } = {}) {
  const ukjent = argv.filter((a) => a !== "--json");
  if (ukjent.length) throw new Usage("Bruk: node tilstand.mjs [--json]");
  let root, data, miljo;
  try {
    ({ root, data, miljo } = load());
  } catch (e) {
    throw new Usage(e.message);
  }
  const dir = oppsettDir(data);
  const repo = existsSync(join(root, dir)) ? yamlFiles(join(root, dir)).map((p) => p.split("\\").join("/")).sort() : [];
  const api = probe.api ?? neoApi(apiSettings(data));
  const svar = await api.get("/api/config/export");
  if (svar?.ok !== true || !Array.isArray(svar.files)) throw new Error(`Neo kan ikke skrive oppsettet i ${miljo} som filer, så tilstanden kan ikke leses. Ta et snapshot (/forvaltning:snapshot): det sier hva som må rettes i Neo`);
  const environment = await api.get("/api/config/environment");
  const t = tilstanden({ repo, neo: svar.files.map((f) => f.path), losninger: mapper(join(root, "losninger")), refs: refsIn(root, dir, probe.manifester), environment });
  if (argv.includes("--json")) log(JSON.stringify({ miljo, ...t }, null, 2));
  else log(render(t, { miljo, dir }));
  return 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e) => {
      console.error(e.message);
      process.exit(e instanceof Usage ? 2 : 1);
    },
  );
}
