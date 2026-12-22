#!/usr/bin/env node
// Holder kunderepoet og pluginene oppdatert. Leser alt fra kildene når det kjører, og har ingen liste av sitt eget:
//
//   Pluginene  `claude plugin list --json` (versjonen per plugin og scope), holdt mot markedsplassen i neo-forvaltning
//              og pluginene som er på i .claude/settings.json.
//   Malen      `verktoy.mal` i kunde.yaml holdt mot den nyeste taggen v<versjon> i neo-forvaltning-mal. Endringene i
//              malen fra repoets versjon til den nyeste tas inn som en treveis-sammenslåing per fil (git merge-file),
//              med malen på repoets versjon som base. Den låste sjekken i CI og i .claude/method.json følger med.
//   Endringene Commit-meldingene i malen og i neo-forvaltning mellom versjonene.
//
// Uten --skriv er det bare lesing. Med --skriv skrives endringene i malen inn i arbeidstreet (som må være rent), og
// konfliktene står med markører; resten (greina, commit og PR) gjør agenten. Pluginene endres aldri av skriptet: det gir
// kommandoene, og agenten kjører dem etter personens ja.
//
//   node oppdater.mjs [--json] [--skriv] [--mal <adresse eller sti>] [--kilde <adresse eller sti>]
//
// Exit 0 når alt er oppdatert (eller skrevet uten konflikter), 1 når noe er bak eller en konflikt står.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { enabled } from "./check-setup.mjs";
import { repoRoot } from "./lib/neo-config.mjs";
import { MARKET, gyldig, nyeste, pluginFunn, sammenlign, settVerktoy, sjekkLas, verktoy } from "./versjoner.mjs";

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

const filer = (gitDir, ref) => git(null, ["--git-dir", gitDir, "ls-tree", "-r", "--name-only", ref]).split("\n").filter(Boolean);

// Versjonene malen har tagget.
export const tagger = (gitDir) => git(null, ["--git-dir", gitDir, "tag", "-l", "v*"]).split("\n").map((t) => t.trim().replace(/^v/, "")).filter(gyldig);

const lik = (a, b) => (a === null && b === null) || (a !== null && b !== null && Buffer.compare(a, b) === 0);

// Treveis-sammenslåingen av én fil: repoets fil, malen på repoets versjon (basen), og malen nå.
export function treveis(dere, base, malen, { fra = "base", til = "malen" } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "oppdater-"));
  try {
    const [a, b, c] = ["dere", "base", "malen"].map((n) => join(dir, n));
    writeFileSync(a, dere);
    writeFileSync(b, base ?? Buffer.alloc(0));
    writeFileSync(c, malen);
    let tekst;
    let konflikter = 0;
    try {
      tekst = execFileSync("git", ["merge-file", "-p", "-L", "repoet", "-L", `malen ${fra}`, "-L", `malen ${til}`, a, b, c], { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
    } catch (e) {
      if (!(e.status > 0)) throw new Error(`git merge-file: ${String(e.stderr || e.message).trim()}`);
      tekst = e.stdout;
      konflikter = e.status;
    }
    return { tekst, konflikter };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Hva som skjer med hver fil. Bare filene malen har endret mellom de to versjonene, røres.
//   byttes        repoet har fila slik malen hadde den: den nye fra malen
//   ny            ny i malen, og repoet har den ikke
//   slås sammen   repoet har endret fila, og endringene i malen går inn uten konflikt
//   konflikt      repoet og malen har endret det samme; personen avgjør
//   fjernes       fjernet i malen, og repoet har den slik malen hadde den
//   står          fjernet i malen, men endret i repoet; personen avgjør
//   borte         endret i malen, men fjernet i repoet; personen avgjør
export function planMal({ root, malDir, fra, til }) {
  const [a, b] = [`v${fra}`, `v${til}`];
  const alle = [...new Set([...filer(malDir, a), ...filer(malDir, b)])].sort();
  const endringer = [];
  for (const fil of alle) {
    const base = vis(malDir, a, fil);
    const malen = vis(malDir, b, fil);
    if (lik(base, malen)) continue;
    const sti = join(root, fil);
    let dere = existsSync(sti) ? readFileSync(sti) : null;
    if (lik(dere, malen)) continue;
    if (malen === null) {
      if (dere !== null) endringer.push({ fil, handling: lik(dere, base) ? "fjernes" : "står" });
      continue;
    }
    if (fil === "VERSION" && dere !== null) {
      // Versjonen er malens: den følger malen.
      endringer.push({ fil, handling: "byttes", tekst: malen });
      continue;
    }
    if (dere === null) {
      endringer.push({ fil, handling: base === null ? "ny" : "borte", tekst: malen });
      continue;
    }
    if (fil === "kunde.yaml" && base !== null) {
      // verktoy er malens: repoets verdier settes til basens, så sammenslåingen tar malens nye.
      const v = verktoy(base.toString("utf8"));
      if (v?.mal && v?.forvaltning) dere = Buffer.from(settVerktoy(dere.toString("utf8"), v));
    }
    if (base !== null && lik(dere, base)) {
      endringer.push({ fil, handling: "byttes", tekst: malen });
      continue;
    }
    const { tekst, konflikter } = treveis(dere, base, malen, { fra, til });
    endringer.push({ fil, handling: konflikter ? "konflikt" : "slås sammen", konflikter, tekst });
  }
  // verktoy i kunde.yaml er versjonene repoet er laget for: malen nå, og forvaltning slik malen sier.
  const nyKunde = verktoy(vis(malDir, b, "kunde.yaml")?.toString("utf8"));
  const verktoyTil = { mal: til, forvaltning: nyKunde?.forvaltning };
  const notater = [];
  const kunde = endringer.find((e) => e.fil === "kunde.yaml");
  const kundeSti = join(root, "kunde.yaml");
  if (verktoyTil.forvaltning && existsSync(kundeSti)) {
    const forTekst = (kunde?.tekst ?? readFileSync(kundeSti)).toString("utf8");
    try {
      const etter = settVerktoy(forTekst, verktoyTil);
      if (kunde) kunde.tekst = Buffer.from(etter);
      else if (etter !== readFileSync(kundeSti, "utf8")) endringer.push({ fil: "kunde.yaml", handling: "slås sammen", tekst: Buffer.from(etter) });
    } catch (e) {
      notater.push(`verktoy i kunde.yaml ble ikke satt (${e.message}): sett mal: "${til}" og forvaltning: "${verktoyTil.forvaltning}" for hånd`);
    }
  }
  return { fra, til, endringer, notater, verktoy: verktoyTil, sjekk: { fra: sjekkLas(vis(malDir, a, ".claude/method.json")?.toString("utf8")), til: sjekkLas(vis(malDir, b, ".claude/method.json")?.toString("utf8")) } };
}

// Skriver planen inn i arbeidstreet. Konfliktene står med markører.
export function skriv(root, plan) {
  for (const e of plan.endringer) {
    const sti = join(root, e.fil);
    if (e.handling === "fjernes") unlinkSync(sti);
    else if (e.tekst && e.handling !== "borte") {
      mkdirSync(dirname(sti), { recursive: true });
      writeFileSync(sti, e.tekst);
    }
  }
  return plan.endringer.filter((e) => ["konflikt", "står", "borte"].includes(e.handling));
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
};

export function undersok({ root, mal = MAL, kilde = KILDE, probe = {} }) {
  const p = { ...PROBE, ...probe };
  const tmp = mkdtempSync(join(tmpdir(), "oppdater-"));
  const r = { root, notater: [] };
  try {
    // Pluginene.
    const kildeDir = klon(kilde, tmp);
    const markedJson = JSON.parse(vis(kildeDir, "HEAD", ".claude-plugin/marketplace.json")?.toString("utf8") ?? "{}");
    const marked = Object.fromEntries((markedJson.plugins ?? []).map((x) => [x.name, x.version]));
    r.plugins = pluginFunn({ liste: p.claude(["plugin", "list", "--json"]), root, paa: enabled(root), marked });
    const lokal = p.claude(["plugin", "marketplace", "list", "--json"]).find((m) => m.name === MARKET);
    if (!lokal) r.plugins.funn.unshift(`Markedsplassen ${MARKET} er ikke lagt til. claude plugin marketplace add Neo-Systems-AI/neo-forvaltning`);
    else {
      const her = JSON.parse(existsSync(join(lokal.installLocation ?? "", ".claude-plugin", "marketplace.json")) ? readFileSync(join(lokal.installLocation, ".claude-plugin", "marketplace.json"), "utf8") : "{}");
      const bak = (her.plugins ?? []).filter((x) => marked[x.name] && gyldig(x.version) && sammenlign(x.version, marked[x.name]) < 0);
      if (bak.length) {
        r.plugins.funn.unshift(`Markedsplassen ${MARKET} på maskinen er ikke oppdatert (${bak.map((x) => `${x.name} ${x.version}, kilden har ${marked[x.name]}`).join("; ")})`);
        if (!r.plugins.kommandoer.length) r.plugins.kommandoer.push(`claude plugin marketplace update ${MARKET}`);
      }
    }
    r.logg = { plugins: {} };
    const lavest = new Map();
    for (const x of r.plugins.rader.filter((x) => x.status === "bak")) if (!lavest.has(x.plugin) || sammenlign(x.versjon, lavest.get(x.plugin)) < 0) lavest.set(x.plugin, x.versjon);
    for (const [pl, fra] of lavest) r.logg.plugins[pl] = { fra, til: marked[pl], meldinger: loggPlugin(kildeDir, pl, fra) };

    // Malen.
    const malDir = klon(mal, tmp);
    const versjoner = tagger(malDir);
    if (!versjoner.length) throw new Error(`Malen (${mal}) har ingen tagger v<versjon>, så det finnes ingen fast versjon å sammenligne med`);
    const til = nyeste(versjoner);
    const kundeSti = join(root, "kunde.yaml");
    const fra = existsSync(kundeSti) ? verktoy(readFileSync(kundeSti, "utf8"))?.mal : null;
    if (!gyldig(fra)) throw new Error(`verktoy.mal i kunde.yaml er ${fra ? `«${fra}»` : "ikke satt"}: skriptet vet ikke hvilken versjon av malen repoet er laget fra. Sett verktoy.mal til versjonen i VERSION da repoet ble laget`);
    const fil = existsSync(join(root, "VERSION")) ? readFileSync(join(root, "VERSION"), "utf8").trim() : null;
    if (fil && fil !== fra) r.notater.push(`VERSION sier ${fil}, kunde.yaml sier ${fra}. Sammenslåingen bruker kunde.yaml, og VERSION følger malen etterpå`);
    r.mal = { fra, til };
    if (sammenlign(fra, til) < 0) {
      if (!versjoner.includes(fra)) throw new Error(`Malen har ingen tag v${fra}, så det som er endret i repoet, kan ikke skilles fra det som er endret i malen. Taggene er ${versjoner.sort(sammenlign).map((v) => `v${v}`).join(", ")}`);
      r.mal = planMal({ root, malDir, fra, til });
      r.logg.mal = loggMal(malDir, fra, til);
    } else if (sammenlign(fra, til) > 0) r.notater.push(`kunde.yaml sier malen ${fra}, men den nyeste taggen i malen er v${til}`);
    return r;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

export const bak = (r) => !!(r.plugins?.funn.length || r.mal?.endringer?.length);

const HANDLING = { byttes: "byttes med malens", ny: "ny fra malen", "slås sammen": "slås sammen", konflikt: "konflikt: dere og malen har endret det samme", fjernes: "fjernes, som i malen", står: "fjernet i malen, men endret hos dere: står til dere avgjør", borte: "endret i malen, men fjernet hos dere: dere avgjør" };

export function render(r) {
  const out = ["# Pluginene", ""];
  for (const x of r.plugins.rader) out.push(`${x.status === "ok" ? "✅" : "❌"} ${x.id} ${x.versjon} (${x.scope})${x.status === "bak" ? `, markedsplassen har ${x.nyeste}` : ""}`);
  for (const f of r.plugins.funn) out.push(`❌ ${f}`);
  if (r.plugins.kommandoer.length) out.push("", "Kommandoene, etter ditt ja (start Claude Code på nytt etterpå):", "", "```bash", ...r.plugins.kommandoer, "```");
  else out.push("", "Pluginene er oppdatert.");
  out.push("", "# Malen", "");
  const m = r.mal;
  if (!m.endringer) out.push(sammenlign(m.fra, m.til) === 0 ? `Repoet er på den nyeste malen, ${m.til}.` : `Repoet sier malen ${m.fra}; den nyeste er ${m.til}.`);
  else {
    out.push(`Repoet er på malen ${m.fra}, den nyeste er ${m.til}.`, "");
    if (m.endringer.length) out.push("| Fil | Hva skjer |", "|---|---|", ...m.endringer.map((e) => `| \`${e.fil}\` | ${HANDLING[e.handling]}${e.konflikter ? ` (${e.konflikter})` : ""} |`), "");
    if (m.sjekk.fra !== m.sjekk.til) out.push(`Den låste sjekken: sjekk-v${m.sjekk.fra} → sjekk-v${m.sjekk.til}, i .github/workflows/check.yml og .claude/method.json.`);
    out.push(`verktoy i kunde.yaml: mal ${m.til}, forvaltning ${m.verktoy.forvaltning}.`);
    for (const n of m.notater) out.push(`⚠️ ${n}`);
  }
  for (const n of r.notater) out.push(`⚠️ ${n}`);
  const logg = [];
  if (r.logg?.mal?.length) logg.push(`## Malen ${m.fra} → ${m.til}`, "", ...r.logg.mal.map((s) => `- ${s}`), "");
  for (const [pl, l] of Object.entries(r.logg?.plugins ?? {})) logg.push(`## ${pl} ${l.fra} → ${l.til}`, "", ...(l.meldinger ? l.meldinger.map((s) => `- ${s}`) : [`Fant ikke ${l.fra} i historikken til ${pl}.`]), "");
  if (logg.length) out.push("", "# Det som er nytt", "", ...logg);
  return out.join("\n").trimEnd();
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
  try {
    const root = repoRoot();
    if (args.includes("--skriv") && git(root, ["status", "--porcelain"]).trim()) throw new Error("Arbeidstreet har endringer som ikke er committet. Commit eller legg dem bort først, så endringene fra malen står alene i PR-en");
    const r = undersok({ root, mal: opt("--mal") ?? MAL, kilde: opt("--kilde") ?? KILDE });
    if (args.includes("--json")) console.log(JSON.stringify(r, (k, v) => (k === "tekst" ? undefined : v), 2));
    else console.log(render(r));
    if (args.includes("--skriv") && r.mal.endringer) {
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
