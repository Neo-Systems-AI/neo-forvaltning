#!/usr/bin/env node
// Holder kunderepoet og pluginene oppdatert. Leser alt fra kildene når det kjører, og har ingen liste av sitt eget:
//
//   Pluginene  `claude plugin list --json` (versjonen per plugin og scope), holdt mot markedsplassen i neo-forvaltning
//              og pluginene som er på i .claude/settings.json.
//   Malen      `verktoy.mal` i kunde.yaml holdt mot den nyeste taggen v<versjon> i neo-forvaltning-mal. Endringene i
//              malen tas inn per fil: en fil som står lik en versjon av malen, byttes, og en fil repoet har endret, slås
//              sammen treveis (git merge-file) med malen på repoets versjon som base. Flyttede filer følger med, og den
//              låste sjekken i CI og i .claude/method.json følger malen, også når bare den er bak.
//   Endringene Commit-meldingene i malen og i neo-forvaltning mellom versjonene.
//
// Uten --skriv er det bare lesing. Med --skriv skrives endringene i malen inn i arbeidstreet (som må være rent), og
// konfliktene står med markører; resten (greina, commit og PR) gjør agenten. Pluginene endres aldri av skriptet: det gir
// kommandoene, og agenten kjører dem etter personens ja.
//
//   node oppdater.mjs [--json] [--skriv] [--mal <adresse eller sti>] [--kilde <adresse eller sti>]
//   node oppdater.mjs --markorer     stopper når en endret fil står med konfliktmarkører
//
// Exit 0 når alt er oppdatert (eller skrevet uten konflikter), 1 når noe er bak eller en konflikt står.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { enabled } from "./check-setup.mjs";
import { repoRoot } from "./lib/neo-config.mjs";
import { MARKET, gyldig, nyeste, pluginFunn, pluginen, rotene, sammenlign, settVerktoy, sjekkLas, verktoy } from "./versjoner.mjs";

export const MAL = "https://github.com/Neo-Systems-AI/neo-forvaltning-mal.git";
export const KILDE = "https://github.com/Neo-Systems-AI/neo-forvaltning.git";

const git = (cwd, args, { buffer = false, ok = [0] } = {}) => {
  try {
    return execFileSync("git", args, { cwd, encoding: buffer ? "buffer" : "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  } catch (e) {
    if (ok.includes(e.status)) return e.stdout;
    throw new Error(`git ${args.join(" ")}: ${String(e.stderr || e.message).trim()}`);
  }
};

// En kopi av et repo, uten arbeidstre, i en midlertidig mappe. Adressen kan være en sti (i testene).
export function klon(kilde, mappe) {
  const dir = join(mappe, `${kilde.split("/").pop().replace(/\.git$/, "")}.git`);
  try {
    execFileSync("git", ["clone", "--quiet", "--bare", kilde, dir], { stdio: ["ignore", "pipe", "pipe"] });
  } catch (e) {
    throw new Error(`Fikk ikke hentet ${kilde}: ${String(e.stderr || e.message).trim()}. Sjekk nettet, og at git virker`);
  }
  return dir;
}

// Innholdet i en fil i en ref, eller null når den ikke finnes der.
export function vis(gitDir, ref, fil) {
  try {
    return execFileSync("git", ["--git-dir", gitDir, "show", `${ref}:${fil}`], { stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 });
  } catch {
    return null;
  }
}

// Fila per sti i en ref, med blob-sha-en.
export function treet(gitDir, ref) {
  const ut = new Map();
  for (const l of git(null, ["--git-dir", gitDir, "ls-tree", "-r", ref]).split("\n").filter(Boolean)) {
    const [meta, sti] = l.split("\t");
    ut.set(sti, meta.split(" ")[2]);
  }
  return ut;
}

// Sha-en git gir innholdet, så en fil i repoet kan holdes mot hver versjon av malen uten å lese dem.
export const blobSha = (buf) => createHash("sha1").update(`blob ${buf.length}\0`).update(buf).digest("hex");

// Versjonene malen har tagget.
export const tagger = (gitDir) => git(null, ["--git-dir", gitDir, "tag", "-l", "v*"]).split("\n").map((t) => t.trim().replace(/^v/, "")).filter(gyldig);

// Den nærmeste taggen under en versjon som ikke er tagget.
export const under = (versjoner, v) => versjoner.filter((x) => sammenlign(x, v) < 0).sort(sammenlign).at(-1) ?? null;

const lik = (a, b) => (a === null && b === null) || (a !== null && b !== null && Buffer.compare(a, b) === 0);
const binar = (b) => !!b && b.includes(0);

// Det skriptet aldri rører: det forvaltning skriver i snapshots/ og reports/. Bare README-ene der er malens.
export const VAKT = /^(snapshots|reports)\/(?!README\.md$)/;

// Linjene en konflikt står med.
export const MARKOR = /^(<<<<<<< |=======$|>>>>>>> )/m;

// Treveis-sammenslåingen av én fil: repoets fil, malen på repoets versjon (basen), og malen nå. En binærfil, eller et
// svar fra git merge-file som ikke er et antall konflikter, gir { binar: true } og ingen tekst.
export function treveis(dere, base, malen, { fra = "base", til = "malen" } = {}) {
  if ([dere, base, malen].some(binar)) return { binar: true, konflikter: 0 };
  const dir = mkdtempSync(join(tmpdir(), "oppdater-"));
  try {
    const [a, b, c] = ["dere", "base", "malen"].map((n) => join(dir, n));
    writeFileSync(a, dere);
    writeFileSync(b, base ?? Buffer.alloc(0));
    writeFileSync(c, malen);
    try {
      return { tekst: execFileSync("git", ["merge-file", "-p", "-L", "repoet", "-L", `malen ${fra}`, "-L", `malen ${til}`, a, b, c], { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 }), konflikter: 0 };
    } catch (e) {
      if (Number.isInteger(e.status) && e.status > 0 && e.status < 128) return { tekst: e.stdout, konflikter: e.status };
      return { binar: true, konflikter: 0 };
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// JSON-filene kunden fyller ut, slås sammen nøkkel for nøkkel, ikke linje for linje: kunden og malen endrer de samme
// linjene i dem (adressene i config-fila, pluginene i innstillingene), og det ville gitt en konflikt hver gang.
export const JSON_FILER = [".claude/neo.config.json", ".claude/settings.json"];

const erKart = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const sammeJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Verdiene slått sammen: kundens verdier står, nye nøkler fra malen kommer inn, og en nøkkel malen har fjernet, står
// når kunden har satt den. En verdi kunden ikke har rørt (lik basen), følger malen. En nøkkel kunden har tatt bort,
// kommer ikke tilbake. Rekkefølgen er malens, med kundens egne nøkler der kunden har dem. Gir aldri en konflikt.
export function jsonSammen(dere, base, malen) {
  if (erKart(dere) && erKart(malen)) {
    const b = erKart(base) ? base : {};
    const ut = {};
    for (const k of Object.keys(malen)) {
      if (k in dere) ut[k] = jsonSammen(dere[k], b[k], malen[k]);
      else if (!(k in b)) ut[k] = malen[k];
    }
    // Kundens egne nøkler står der kunden har dem: rett etter nøkkelen de fulgte.
    const rekke = Object.keys(ut);
    const kundens = Object.keys(dere);
    kundens.forEach((k, i) => {
      if (k in malen || (k in b && sammeJson(dere[k], b[k]))) return;
      ut[k] = dere[k];
      const for_ = kundens.slice(0, i).reverse().find((x) => rekke.includes(x));
      rekke.splice(for_ === undefined ? 0 : rekke.indexOf(for_) + 1, 0, k);
    });
    return Object.fromEntries(rekke.map((k) => [k, ut[k]]));
  }
  if (Array.isArray(dere) && Array.isArray(malen) && [...dere, ...malen].every((x) => x === null || typeof x !== "object")) {
    const b = Array.isArray(base) ? base : [];
    const fjernet = b.filter((x) => !malen.includes(x));
    return [...dere.filter((x) => !fjernet.includes(x)), ...malen.filter((x) => !b.includes(x) && !dere.includes(x))];
  }
  if (base !== undefined && sammeJson(dere, base)) return malen;
  return dere;
}

// Teksten for en verdi, med to mellomrom i innrykk. Et kart står på én linje der malen eller kunden har det på én linje
// (`"apiClient": { "clientId": "…" }`), så fila ser ut som før.
const paEnLinje = (v) => (erKart(v) ? (Object.keys(v).length ? `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${paEnLinje(x)}`).join(", ")} }` : "{}") : Array.isArray(v) ? `[${v.map(paEnLinje).join(", ")}]` : JSON.stringify(v));
function enLinjeStier(verdi, tekst, sti = "", ut = new Set()) {
  if (!erKart(verdi)) return ut;
  if (sti && Object.keys(verdi).length && tekst.includes(paEnLinje(verdi))) ut.add(sti);
  for (const [k, v] of Object.entries(verdi)) enLinjeStier(v, tekst, `${sti}/${k}`, ut);
  return ut;
}
function jsonTekst(v, stier, sti = "", inn = "") {
  if (Array.isArray(v)) return paEnLinje(v);
  if (!erKart(v)) return JSON.stringify(v);
  if (!Object.keys(v).length) return "{}";
  if (stier.has(sti) && paEnLinje(v).length <= 110) return paEnLinje(v);
  const neste = `${inn}  `;
  return `{\n${Object.entries(v).map(([k, x]) => `${neste}${JSON.stringify(k)}: ${jsonTekst(x, stier, `${sti}/${k}`, neste)}`).join(",\n")}\n${inn}}`;
}

// En JSON-fil slått sammen. Kan en av tekstene ikke leses som JSON, gir den null, og fila slås sammen linje for linje.
export function jsonTreveis(dere, base, malen) {
  let d, b, m;
  try {
    d = JSON.parse(dere.toString("utf8"));
    m = JSON.parse(malen.toString("utf8"));
    b = base ? JSON.parse(base.toString("utf8")) : undefined;
  } catch {
    return null;
  }
  if (!erKart(d) || !erKart(m)) return null;
  const stier = new Set([...enLinjeStier(m, malen.toString("utf8")), ...enLinjeStier(d, dere.toString("utf8"))]);
  const sammen = jsonSammen(d, b, m);
  // Endrer sammenslåingen ingenting, står kundens fil som den er, også formateringen.
  if (sammeJson(sammen, d)) return { tekst: Buffer.from(dere), konflikter: 0 };
  return { tekst: Buffer.from(`${jsonTekst(sammen, stier)}\n`), konflikter: 0 };
}

// Feltene i kunde.yaml som har fått nytt navn i malen: det gamle navnet, og det nye. Et repo på en eldre mal får
// navnet byttet når malen tas inn, med verdiene det har.
export const NYE_NAVN = { godkjenner: "losningseier" };
const felt = (tekst, navn) => new RegExp(`^${navn}:`, "m").test(tekst);
const nyttNavn = (tekst, gammelt, nytt) => tekst.replace(new RegExp(`^${gammelt}:`, "m"), `${nytt}:`);

// Hva som skjer med hver fil, fra versjonen fila står på i repoet til malen nå. Hver fil holdes mot alle taggene opp
// til `til`: står den helt lik en av dem, er den nyeste av dem versjonen fila er på, og den byttes. Er den endret i
// repoet, er basen malen på `fra` (verktoy.mal, eller den nærmeste taggen under), og den slås sammen.
//   byttes        repoet har fila slik en versjon av malen hadde den: den nye fra malen
//   ny            ny i malen, og repoet har den ikke
//   flyttet       malen har flyttet fila; repoets fil slås sammen mot den nye stien, og den gamle tas bort
//   slås sammen   repoet har endret fila, og endringene i malen går inn uten konflikt
//                 (config-fila og innstillingene nøkkel for nøkkel, se jsonSammen)
//   konflikt      repoet og malen har endret det samme; personen avgjør
//   binær         en binærfil repoet har endret; skrives ikke, personen avgjør
//   fjernes       fjernet i malen, og repoet har den slik en versjon av malen hadde den
//   står          fjernet i malen, men endret i repoet; personen avgjør
//   borte         endret i malen, men fjernet i repoet; personen avgjør
export function planMal({ root, malDir, fra, til, versjoner = tagger(malDir) }) {
  const tags = versjoner.filter((v) => sammenlign(v, til) <= 0).sort(sammenlign);
  const traer = new Map(tags.map((v) => [v, treet(malDir, `v${v}`)]));
  const les = (fil) => (existsSync(join(root, fil)) ? readFileSync(join(root, fil)) : null);
  const staarPa = (fil, buf) => {
    if (!buf) return null;
    const h = blobSha(buf);
    return tags.filter((v) => traer.get(v).get(fil) === h).at(-1) ?? null;
  };
  const notater = [];
  if (!fra) {
    // Uten verktoy.mal: versjonen flest filer i repoet står helt lik, og den nyeste ved likt antall.
    const tall = tags.map((v) => [v, [...traer.get(v)].filter(([f, h]) => { const d = les(f); return d && blobSha(d) === h; }).length]);
    fra = tall.reduce((a, b) => (b[1] >= a[1] ? b : a))[0];
    notater.push(`verktoy.mal mangler i kunde.yaml. Flest filer i repoet står lik malen ${fra}, så den er basen for filene dere har endret`);
  }
  const F = traer.get(fra);
  const T = traer.get(til);
  // Filene malen har flyttet mellom fra og til: ny sti → gammel.
  const flyttet = new Map();
  if (fra !== til) {
    for (const l of git(null, ["--git-dir", malDir, "diff", "-M", "--name-status", `v${fra}`, `v${til}`]).split("\n")) {
      const [s, gammel, ny] = l.split("\t");
      if (s?.startsWith("R")) flyttet.set(ny, gammel);
    }
  }
  const gamle = new Set(flyttet.values());
  const iEnTag = (fil) => tags.some((v) => traer.get(v).has(fil));
  const endringer = [];
  const alle = [...new Set([...traer.values()].flatMap((t) => [...t.keys()]))].filter((f) => !VAKT.test(f)).sort();
  for (const fil of alle) {
    const dere = les(fil);
    const versjon = staarPa(fil, dere);
    const malSha = T.get(fil);
    if (malSha && dere && blobSha(dere) === malSha) continue;
    const malen = malSha ? vis(malDir, `v${til}`, fil) : null;
    if (!malen) {
      if (!dere || !iEnTag(fil)) continue;
      // Den gamle stien til en fil malen har flyttet, tas bort når den flyttes.
      if (gamle.has(fil) && !les([...flyttet].find(([, g]) => g === fil)[0])) continue;
      endringer.push({ fil, versjon, handling: versjon ? "fjernes" : "står" });
      continue;
    }
    if (!dere) {
      const gammel = flyttet.get(fil);
      const fraGammel = gammel ? les(gammel) : null;
      if (fraGammel) {
        const v = staarPa(gammel, fraGammel);
        if (v) endringer.push({ fil, fra: gammel, versjon: v, handling: "flyttet", tekst: malen });
        else {
          const m = treveis(fraGammel, vis(malDir, `v${fra}`, gammel), malen, { fra, til });
          endringer.push({ fil, fra: gammel, versjon: null, handling: m.binar ? "binær" : "flyttet", konflikter: m.konflikter, ...(m.binar ? {} : { tekst: m.tekst }) });
        }
        continue;
      }
      if (!F?.has(fil)) endringer.push({ fil, versjon: null, handling: "ny", tekst: malen });
      else if (F.get(fil) !== malSha) endringer.push({ fil, versjon: null, handling: "borte" });
      continue;
    }
    if (fil === "VERSION" || versjon) {
      // VERSION er malens, og en fil som står lik en versjon av malen, er ikke endret i repoet.
      endringer.push({ fil, versjon, handling: "byttes", tekst: malen });
      continue;
    }
    let d = dere;
    let base = vis(malDir, `v${fra}`, fil);
    if (fil === "kunde.yaml" && base) {
      // Et felt malen har gitt nytt navn, får navnet hos dere og i basen før sammenslåingen: verdiene under er deres,
      // og linja med navnet er da ikke endret av noen.
      for (const [gammelt, nytt] of Object.entries(NYE_NAVN)) {
        if (!felt(malen.toString("utf8"), nytt) || felt(malen.toString("utf8"), gammelt) || felt(d.toString("utf8"), nytt)) continue;
        d = Buffer.from(nyttNavn(d.toString("utf8"), gammelt, nytt));
        base = Buffer.from(nyttNavn(base.toString("utf8"), gammelt, nytt));
      }
      // verktoy er malens: repoets verdier settes til basens, så sammenslåingen tar malens nye.
      const v = verktoy(base.toString("utf8"));
      try {
        if (v?.mal && v?.forvaltning) d = Buffer.from(settVerktoy(d.toString("utf8"), v));
      } catch {}
    }
    if (base && lik(d, base)) {
      endringer.push({ fil, versjon: fra, handling: "byttes", tekst: malen });
      continue;
    }
    const m = (JSON_FILER.includes(fil) ? jsonTreveis(d, base, malen) : null) ?? treveis(d, base, malen, { fra, til });
    if (m.binar) endringer.push({ fil, versjon: null, handling: "binær" });
    else if (!lik(m.tekst, dere)) endringer.push({ fil, versjon: null, handling: m.konflikter ? "konflikt" : "slås sammen", konflikter: m.konflikter, tekst: m.tekst });
  }
  // verktoy i kunde.yaml er versjonene repoet er laget for: malen nå, og forvaltning slik malen sier.
  const verktoyTil = { mal: til, forvaltning: verktoy(vis(malDir, `v${til}`, "kunde.yaml")?.toString("utf8"))?.forvaltning };
  const kunde = endringer.find((e) => e.fil === "kunde.yaml");
  const naa = les("kunde.yaml");
  if (verktoyTil.forvaltning && naa && kunde?.handling !== "binær") {
    try {
      const etter = settVerktoy((kunde?.tekst ?? naa).toString("utf8"), verktoyTil);
      if (kunde) kunde.tekst = Buffer.from(etter);
      else if (etter !== naa.toString("utf8")) endringer.push({ fil: "kunde.yaml", versjon: null, handling: "slås sammen", tekst: Buffer.from(etter) });
    } catch (e) {
      notater.push(`verktoy i kunde.yaml ble ikke satt (${e.message}): legg inn verktoy: { mal: "${til}", forvaltning: "${verktoyTil.forvaltning}" }`);
    }
  }
  const las = (ref) => sjekkLas(vis(malDir, ref, ".claude/method.json")?.toString("utf8"));
  return { fra, til, endringer, notater, verktoy: verktoyTil, sjekk: { fra: sjekkLas(les(".claude/method.json")?.toString("utf8")) ?? las(`v${fra}`), til: las(`v${til}`) } };
}

// Skriver planen inn i arbeidstreet. Konfliktene står med markører. En binærfil, en fil personen avgjør, og en tom
// tekst der repoet har innhold, skrives ikke.
export function skriv(root, plan) {
  const apne = [];
  for (const e of plan.endringer) {
    const sti = join(root, e.fil);
    if (VAKT.test(e.fil)) continue;
    if (e.handling === "fjernes") {
      unlinkSync(sti);
      continue;
    }
    if (!e.tekst || ["borte", "binær", "står"].includes(e.handling)) {
      apne.push(e);
      continue;
    }
    if (!e.tekst.length && existsSync(sti) && readFileSync(sti).length) {
      apne.push({ ...e, handling: "tom" });
      continue;
    }
    mkdirSync(dirname(sti), { recursive: true });
    writeFileSync(sti, e.tekst);
    if (e.handling === "flyttet" && e.fra) unlinkSync(join(root, e.fra));
    if (e.konflikter) apne.push(e);
  }
  return apne;
}

// Filene i arbeidstreet som står med konfliktmarkører: endret mot HEAD, eller nye.
export function markorer(root) {
  const filer = [...new Set([...git(root, ["diff", "--name-only", "HEAD"]).split("\n"), ...git(root, ["ls-files", "--others", "--exclude-standard"]).split("\n")])].filter(Boolean);
  return filer.filter((f) => existsSync(join(root, f)) && MARKOR.test(readFileSync(join(root, f), "utf8")));
}

// Endringsloggen: commit-meldingene mellom to tagger i malen.
export const loggMal = (malDir, fra, til) => git(null, ["--git-dir", malDir, "log", "--no-merges", "--format=%s", `v${fra}..v${til}`]).split("\n").filter(Boolean);

// Endringsloggen for en plugin: commit-meldingene i pluginens mappe siden versjonen ble satt.
export function loggPlugin(kildeDir, plugin, fra) {
  const fil = `plugins/${plugin}/.claude-plugin/plugin.json`;
  for (const c of git(null, ["--git-dir", kildeDir, "log", "--format=%H", "HEAD", "--", fil]).split("\n").filter(Boolean)) {
    let v;
    try {
      v = JSON.parse(vis(kildeDir, c, fil)?.toString("utf8") ?? "{}").version;
    } catch {}
    if (v === fra) return git(null, ["--git-dir", kildeDir, "log", "--no-merges", "--format=%s", `${c}..HEAD`, "--", `plugins/${plugin}`]).split("\n").filter(Boolean);
  }
  return null;
}

// Det som spørres om utenfor repoet. Testene gir sine egne.
export const PROBE = {
  claude(args) {
    try {
      return JSON.parse(execFileSync("claude", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 60_000 }));
    } catch (e) {
      throw new Error(`claude ${args.join(" ")} svarte ikke: ${String(e.stderr || e.message).trim().split("\n")[0]}. Er Claude Code installert og på stien?`);
    }
  },
  malen: () => pluginen(),
};

// Malen: versjonen repoet er på mot den nyeste taggen, og planen. En feil her står i r.mal.feil; pluginene vises likevel.
function malDelen(r, { root, mal, tmp, p }) {
  const malDir = klon(mal, tmp);
  const versjoner = tagger(malDir);
  if (!versjoner.length) return { feil: `Malen (${mal}) har ingen tagger v<versjon>, så det finnes ingen fast versjon å sammenligne med` };
  const til = nyeste(versjoner);
  const m = { til };
  const plugin = p.malen()?.mal;
  if (gyldig(plugin) && sammenlign(plugin, til) > 0) r.notater.push(`Pluginen er laget for malen ${plugin}, men den nyeste taggen i malen er v${til}. Taggen v${plugin} er ikke ute ennå, så repoet kan ikke tas til ${plugin} før den er det`);
  const kunde = existsSync(join(root, "kunde.yaml")) ? verktoy(readFileSync(join(root, "kunde.yaml"), "utf8")) : null;
  let fra = kunde?.mal ?? null;
  if (fra && !gyldig(fra)) return { ...m, feil: `verktoy.mal i kunde.yaml er «${fra}», ikke en versjon (x.y.z). Rett den til versjonen av malen repoet ble laget fra` };
  if (fra && sammenlign(fra, til) > 0) return { ...m, fra, feil: `kunde.yaml sier malen ${fra}, men den nyeste taggen i malen er v${til}. Taggen er ikke ute ennå; kjør på nytt når den er det` };
  let base = fra;
  if (fra && !versjoner.includes(fra)) {
    base = under(versjoner, fra);
    if (!base) return { ...m, fra, feil: `Malen har ingen tag v${fra} og ingen eldre tag, så det som er endret i repoet, kan ikke skilles fra det som er endret i malen` };
    r.notater.push(`Malen har ingen tag v${fra}. Basen er v${base}, den nærmeste under: det malen endret mellom ${base} og ${fra}, kan vises som konflikter mot det dere har endret`);
  }
  const plan = planMal({ root, malDir, fra: base, til, versjoner });
  return { ...plan, fra: fra ?? plan.fra, base: plan.fra, logg: loggMal(malDir, plan.fra, til) };
}

export function undersok({ root, mal = MAL, kilde = KILDE, probe = {}, roots = rotene(root) }) {
  const p = { ...PROBE, ...probe };
  const tmp = mkdtempSync(join(tmpdir(), "oppdater-"));
  const r = { root, notater: [] };
  try {
    // Pluginene.
    const kildeDir = klon(kilde, tmp);
    const markedJson = JSON.parse(vis(kildeDir, "HEAD", ".claude-plugin/marketplace.json")?.toString("utf8") ?? "{}");
    const marked = Object.fromEntries((markedJson.plugins ?? []).map((x) => [x.name, x.version]));
    r.plugins = pluginFunn({ liste: p.claude(["plugin", "list", "--json"]), root, roots, paa: enabled(root), marked });
    const lokal = p.claude(["plugin", "marketplace", "list", "--json"]).find((m) => m.name === MARKET);
    if (!lokal) r.plugins.funn.unshift({ type: "markedsplass", tekst: `Markedsplassen ${MARKET} er ikke lagt til. claude plugin marketplace add Neo-Systems-AI/neo-forvaltning` });
    else {
      const fil = join(lokal.installLocation ?? "", ".claude-plugin", "marketplace.json");
      const her = existsSync(fil) ? JSON.parse(readFileSync(fil, "utf8")) : {};
      const bak = (her.plugins ?? []).filter((x) => marked[x.name] && gyldig(x.version) && sammenlign(x.version, marked[x.name]) < 0);
      if (bak.length) {
        r.plugins.funn.unshift({ type: "markedsplass", tekst: `Markedsplassen ${MARKET} på maskinen er ikke oppdatert (${bak.map((x) => `${x.name} ${x.version}, kilden har ${marked[x.name]}`).join("; ")})` });
        if (!r.plugins.kommandoer.length) r.plugins.kommandoer.push(`claude plugin marketplace update ${MARKET}`);
      }
    }
    r.logg = { plugins: {} };
    const lavest = new Map();
    for (const x of r.plugins.rader.filter((x) => x.status === "bak")) if (!lavest.has(x.plugin) || sammenlign(x.versjon, lavest.get(x.plugin)) < 0) lavest.set(x.plugin, x.versjon);
    for (const [pl, fra] of lavest) r.logg.plugins[pl] = { fra, til: marked[pl], meldinger: loggPlugin(kildeDir, pl, fra) };

    // Malen.
    try {
      r.mal = malDelen(r, { root, mal, tmp, p });
    } catch (e) {
      r.mal = { feil: e.message };
    }
    return r;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

export const bak = (r) => !!(r.plugins?.funn.length || r.mal?.endringer?.length || r.mal?.feil);

const HANDLING = {
  byttes: "byttes med malens",
  ny: "ny fra malen",
  flyttet: "flyttet i malen: slås sammen mot den nye stien, og den gamle tas bort",
  "slås sammen": "slås sammen",
  konflikt: "konflikt: dere og malen har endret det samme",
  binær: "binærfil endret hos dere: skrives ikke, dere avgjør",
  fjernes: "fjernes, som i malen",
  står: "fjernet i malen, men endret hos dere: står til dere avgjør",
  borte: "endret i malen, men fjernet hos dere: dere avgjør",
};

export function render(r) {
  const out = ["# Pluginene", ""];
  for (const x of r.plugins.rader) out.push(`${x.status === "ok" ? "✅" : "❌"} ${x.id} ${x.versjon} (${x.scope})${x.status === "bak" ? `, markedsplassen har ${x.nyeste}` : ""}`);
  for (const f of r.plugins.funn) out.push(`${f.type === "ikke-installert" || f.type === "ulike" ? "⚠️" : "❌"} ${f.tekst}`);
  if (r.plugins.kommandoer.length) out.push("", "Kommandoene, etter ditt ja:", "", "```bash", ...r.plugins.kommandoer, "```");
  else out.push("", "Pluginene er oppdatert.");
  out.push("", "# Malen", "");
  const m = r.mal;
  if (m.feil) out.push(`❌ ${m.feil}`);
  else {
    out.push(sammenlign(m.fra, m.til) < 0 ? `Repoet er på malen ${m.fra}, den nyeste er ${m.til}.` : m.endringer.length ? `Repoet er på malen ${m.til}, men noen filer står på en eldre versjon.` : `Repoet er på den nyeste malen, ${m.til}.`, "");
    if (m.endringer.length) {
      out.push("| Fil | Står på | Hva skjer |", "|---|---|---|");
      for (const e of m.endringer) out.push(`| \`${e.fil}\`${e.fra ? ` (fra \`${e.fra}\`)` : ""} | ${e.versjon ?? (e.handling === "ny" || e.handling === "borte" ? "—" : `endret hos dere (base ${m.base})`)} | ${HANDLING[e.handling]}${e.konflikter ? ` (${e.konflikter})` : ""} |`);
      out.push("");
      if (m.sjekk.fra !== m.sjekk.til) out.push(`Den låste sjekken: sjekk-v${m.sjekk.fra} → sjekk-v${m.sjekk.til}, i .github/workflows/check.yml og .claude/method.json.`);
      out.push(`verktoy i kunde.yaml: mal ${m.til}, forvaltning ${m.verktoy.forvaltning}.`);
    }
    for (const n of m.notater) out.push(`⚠️ ${n}`);
  }
  for (const n of r.notater) out.push(`⚠️ ${n}`);
  const logg = [];
  if (m.logg?.length) logg.push(`## Malen ${m.base} → ${m.til}`, "", ...m.logg.map((s) => `- ${s}`), "");
  for (const [pl, l] of Object.entries(r.logg?.plugins ?? {})) logg.push(`## ${pl} ${l.fra} → ${l.til}`, "", ...(l.meldinger ? l.meldinger.map((s) => `- ${s}`) : [`Fant ikke ${l.fra} i historikken til ${pl}.`]), "");
  if (logg.length) out.push("", "# Det som er nytt", "", ...logg);
  return out.join("\n").trimEnd();
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
  try {
    const root = repoRoot();
    if (args.includes("--markorer")) {
      const filer = markorer(root);
      if (filer.length) throw new Error(`Konfliktmarkører står i ${filer.join(", ")}. Slå sammen og ta dem bort før commit`);
      console.log("Ingen konfliktmarkører.");
      process.exit(0);
    }
    if (args.includes("--skriv") && git(root, ["status", "--porcelain"]).trim()) throw new Error("Arbeidstreet har endringer som ikke er committet. Commit eller legg dem bort først, så endringene fra malen står alene i PR-en");
    const r = undersok({ root, mal: opt("--mal") ?? MAL, kilde: opt("--kilde") ?? KILDE });
    if (args.includes("--json")) console.log(JSON.stringify(r, (k, v) => (k === "tekst" ? undefined : v), 2));
    else console.log(render(r));
    if (args.includes("--skriv")) {
      if (r.plugins.kommandoer.length) throw new Error("Pluginene er bak. Oppdater pluginene først, og kjør så oppdater.mjs fra den nye installasjonen (installPath i claude plugin list --json), så malen tas inn med den nyeste pluginen");
      if (r.mal.feil) process.exit(1);
      const apne = skriv(root, r.mal);
      console.log(`\nSkrevet i ${root}.${apne.length ? ` Personen avgjør: ${apne.map((e) => e.fil).join(", ")}.` : ""}`);
      process.exit(apne.length ? 1 : 0);
    }
    process.exit(bak(r) ? 1 : 0);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
