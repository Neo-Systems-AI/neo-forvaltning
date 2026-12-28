#!/usr/bin/env node
// Nullstiller bevisene for ett miljø i Neo: statusen og beviset på oppgavene hos kunden og på stegene på kravene.
//
//   node nullstill-bevis.mjs            viser hva som nullstilles, uten å skrive
//   node nullstill-bevis.mjs --skriv    skriver filene
//
// Et bevis sier hva som ble lest i miljøet da steget ble verifisert. Er sandkassen laget på nytt, er det lest i en
// sandkasse som ikke finnes lenger: steget kan stå som ferdig uten at noe er på plass. Skriptet kan ikke se det av
// filene, så det avgjøres der tilstanden leses: sier tilstand.mjs «gjenoppbygging» for en sandkasse som har hatt
// oppsettet før, kjøres dette før noe bygges. Etterpå måler etablert.mjs sandkassen slik den er, og hvert steg
// verifiseres på nytt.
//
// Det skriptet gjør, for miljøet (`neo.defaultEnv` i config-fila, ellers sandkasse):
//   - i integrasjoner/<system>/hos-kunden.md og i kravene (felles/krav og losninger/<løsning>/krav): hvert steg med
//     `miljo.<miljø>` settes til `status: ikke-startet`, uten `bevis`;
//   - et steg med `status: gjelder-ikke` står: det er ikke et steg i miljøet, og `hvorfor` gjelder fortsatt;
//   - de andre miljøene røres ikke, og heller ikke verdiene i config-fila: de er lest i kundens systemer.
// Etter skrivingen leses filene på nytt, slik sjekken leser dem. Står et bevis igjen (en form skriptet ikke skriver
// om), sier skriptet hvor, og gir exit 1.
//
// Exit: 0 når ingenting står igjen, 1 når noe må rettes for hånd, 2 ved feil bruk.

import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "./lib/neo-config.mjs";
import { iMiljo, kravSteg, parseYaml, tasks } from "./sjekk.mjs";

export class Usage extends Error {}

const GJELDER_IKKE = "gjelder-ikke";
const IKKE_STARTET = "ikke-startet";
const innrykk = (l) => l.length - l.trimStart().length;
const tom = (l) => !l.trim();

/**
 * Teksten i én fil, med `miljo.<miljø>` nullstilt på hvert steg. Leser linjene i yaml-blokkene: `miljo:` med miljøet
 * som barn, i blokkform eller som `{ … }` på linja. Gir teksten og det som er endret (linja, og statusen som sto).
 */
export function nullstill(text, miljo) {
  const lines = text.split("\n");
  const out = [];
  const endret = [];
  let iYaml = false;
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (/^\s*```/.test(l)) {
      iYaml = !iYaml && /^\s*```ya?ml\s*$/.test(l);
      out.push(l);
      i++;
      continue;
    }
    const m = iYaml ? /^(\s*(?:- )?)miljo:\s*(#.*)?$/.exec(l) : null;
    if (!m) {
      out.push(l);
      i++;
      continue;
    }
    // Barna til `miljo:` er linjene med større innrykk. Miljøet er et direkte barn: det første innrykket under.
    const a = m[1].length;
    out.push(l);
    i++;
    let barn = null;
    while (i < lines.length && (tom(lines[i]) || innrykk(lines[i]) > a) && !/^\s*```/.test(lines[i])) {
      const b = innrykk(lines[i]);
      if (!tom(lines[i]) && barn === null) barn = b;
      const e = !tom(lines[i]) && b === barn ? /^(\s*)([^\s:#][^:]*):\s*(.*)$/.exec(lines[i]) : null;
      if (!e || e[2].replace(/^["']|["']$/g, "") !== miljo) {
        out.push(lines[i]);
        i++;
        continue;
      }
      // Blokka til miljøet: resten av linja, og linjene med større innrykk enn miljøet.
      const start = i;
      const blokk = [];
      i++;
      while (i < lines.length && (tom(lines[i]) || innrykk(lines[i]) > b) && !/^\s*```/.test(lines[i])) blokk.push(lines[i++]);
      // Tomme linjer til slutt hører ikke til blokka.
      const hale = [];
      while (blokk.length && tom(blokk.at(-1))) hale.unshift(blokk.pop());
      let verdi;
      try {
        verdi = parseYaml([`x: ${e[3]}`, ...blokk.map((x) => (tom(x) ? "" : `  ${x.slice(b)}`))].join("\n")).x;
      } catch {
        verdi = undefined;
      }
      const kart = verdi && typeof verdi === "object" && !Array.isArray(verdi);
      const staar = kart && (verdi.status === GJELDER_IKKE || (verdi.bevis == null && (verdi.status ?? IKKE_STARTET) === IKKE_STARTET));
      // Det som ikke kan leses, røres ikke: kontrollen etterpå sier fra om det står et bevis der.
      if (staar || verdi === undefined || (!kart && verdi !== null)) out.push(...lines.slice(start, start + 1 + blokk.length));
      else {
        out.push(`${e[1]}${e[2]}:`, `${" ".repeat(b + 2)}status: ${IKKE_STARTET}`);
        endret.push({ line: start + 1, status: kart ? (verdi.status ?? null) : null, bevis: kart && verdi.bevis != null });
      }
      out.push(...hale);
    }
  }
  return { text: out.join("\n"), endret };
}

// Stegene som har en status eller et bevis for miljøet, slik sjekken leser filene: oppgavene hos kunden og stegene
// på kravene. Et steg som ikke gjelder i miljøet, er ikke med.
export function medBevis(root, miljo) {
  const ut = [];
  const se = (file, hva, fields) => {
    const m = iMiljo(fields, miljo);
    if (m.status === GJELDER_IKKE && !m.bevis) return;
    if (m.bevis || (m.status ?? IKKE_STARTET) !== IKKE_STARTET) ut.push({ file, hva, status: m.status ?? null, bevis: !!m.bevis });
  };
  for (const t of tasks(root)) if (!t.error) se(t.file, t.ref, t.fields);
  for (const s of kravSteg(root)) se(s.file, `«${s.steg}» (kravet ${s.krav})`, s.fields);
  return ut;
}

const antall = (n, en, flere) => `${n} ${n === 1 ? en : flere}`;

export function kjor(root, miljo, { skriv = false } = {}) {
  const for_ = medBevis(root, miljo);
  const filer = [...new Set(for_.map((x) => x.file))].sort();
  const plan = [];
  for (const file of filer) {
    const text = readFileSync(join(root, file), "utf8");
    const r = nullstill(text, miljo);
    if (!r.endret.length) continue;
    plan.push({ file, endret: r.endret });
    if (skriv) writeFileSync(join(root, file), r.text);
  }
  // Det som står igjen: lest på nytt etter skrivingen, eller regnet per fil når ingenting er skrevet.
  const per = (file) => plan.find((p) => p.file === file)?.endret.length ?? 0;
  const igjen = skriv ? medBevis(root, miljo) : filer.flatMap((file) => (per(file) >= for_.filter((x) => x.file === file).length ? [] : for_.filter((x) => x.file === file)));
  return { miljo, skrevet: skriv, steg: for_, plan, igjen };
}

export function render(r) {
  const n = r.plan.reduce((s, p) => s + p.endret.length, 0);
  const out = [`# Bevisene for ${r.miljo}`, ""];
  if (!r.steg.length) out.push(`Ingen steg har status eller bevis for ${r.miljo}. Ingenting å nullstille.`);
  else {
    out.push(r.skrevet ? `${antall(n, "steg er", "steg er")} satt til ${IKKE_STARTET} i ${r.miljo}, uten bevis:` : `${antall(n, "steg har", "steg har")} status eller bevis for ${r.miljo}, og settes til ${IKKE_STARTET} uten bevis:`, "");
    for (const p of r.plan) out.push(`- ${p.file}: ${antall(p.endret.length, "steg", "steg")} (linje ${p.endret.map((e) => e.line).join(", ")})`);
    if (!r.skrevet && n) out.push("", "Ingenting er skrevet. Kjør med --skriv for å skrive filene.");
    if (r.skrevet) out.push("", `Kjør etablert.mjs: den måler ${r.miljo} slik den er nå, og hvert steg verifiseres på nytt før beviset føres.`);
  }
  if (r.igjen.length) {
    out.push("", `❌ ${r.skrevet ? "Står igjen" : "Kan ikke skrives om av skriptet"}: ${antall(r.igjen.length, "steg", "steg")}${r.skrevet ? "" : " i filene under, der ikke hvert steg ble funnet"}. Rett dem for hånd, til \`miljo.${r.miljo}.status: ${IKKE_STARTET}\` uten \`bevis\`:`, "");
    for (const x of r.igjen) out.push(`- ${x.file}: ${x.hva} (${x.status ?? "uten status"}${x.bevis ? ", med bevis" : ""})`);
  }
  return out.join("\n");
}

export function main(argv, { log = console.log } = {}) {
  if (argv.some((a) => a !== "--skriv")) throw new Usage("Bruk: node nullstill-bevis.mjs [--skriv]");
  let root, miljo;
  try {
    ({ root, miljo } = load());
  } catch (e) {
    throw new Usage(e.message);
  }
  const r = kjor(root, miljo, { skriv: argv.includes("--skriv") });
  log(render(r));
  return r.igjen.length ? 1 : 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    process.exit(main(process.argv.slice(2)));
  } catch (e) {
    console.error(e.message);
    process.exit(e instanceof Usage ? 2 : 1);
  }
}
