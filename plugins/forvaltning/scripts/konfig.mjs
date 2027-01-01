#!/usr/bin/env node
// Oppsettet i Neo som filer, kalt rett mot Neo sitt API med maskinklienten (`lib/neo-api.mjs`), uten at svarene går
// gjennom modellen. Neo gjør arbeidet: skriver filene, prøver hver fil i sandkassen, og skriver dem. Skriptet flytter
// svarene mellom Neo og repoet, og sier fra med exit-koden.
//
//   node konfig.mjs token                 virker maskinklienten? (scopene, aldri tokenet)
//   node konfig.mjs miljo                 integrasjonene og postboksene en flyt kan bindes til, med nøkkelen fila bruker
//   node konfig.mjs export                snapshot: oppsettet som filer i <snapshotDir>/<miljø>
//   node konfig.mjs forskjell             det som bare finnes i sandkassen, det som bare finnes i <oppsettDir>, og
//                                         det som er ulikt i begge. Neos plan avgjør om innholdet er ulikt, ikke
//                                         teksten i filene. Bare lesing
//   node konfig.mjs ta-inn <sti> [<sti> …] [--erstatt]
//                                         kopierer de navngitte filene fra snapshotet til samme sti i <oppsettDir>.
//                                         Bare det som er navngitt. En fil som finnes fra før, krever --erstatt.
//                                         Fila tas bare inn når den er lik det sandkassen har nå (lest fra Neo), og
//                                         skriptet sier når snapshotet er fra
//   node konfig.mjs plan                  planen for alle filene i <oppsettDir>, samlet: <reportsDir>/plan-<miljø>.md og .json
//   node konfig.mjs plan --fil <sti>      planen for én fil (stien under <oppsettDir>), med de andre filene, som JSON
//   node konfig.mjs apply                 gjennomfører den committede planen (<reportsDir>/plan-<miljø>.json), fil for fil,
//                                         og sier hvilken konfigversjon (commit og gren) sandkassen nå har
//
//   --miljo <miljø>   et miljø i neo.environments (standard: neo.defaultEnv). Plan og apply virker bare i en sandkasse.
//
// Exit: 0 ok · 1 Neo avviste noe, planen er ikke den som er committet, oppsettet og sandkassen er ulike (forskjell),
// eller en fil kan ikke tas inn · 2 feil bruk eller config.
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync, realpathSync } from "node:fs";
import { dirname, join, relative, resolve as absolutt } from "node:path";

import { load, resolve } from "./lib/neo-config.mjs";
import { apiSettings, neoApi, neoToken, NeoApiError } from "./lib/neo-api.mjs";
import { checkPath, write } from "./skriv-eksport.mjs";
import { differences, markdown, summary } from "./planrapport.mjs";

export class Usage extends Error {}

const dirOf = (data, key) => resolve(data, key).value;

/** Stiene til `.yaml`-filene under mappa, relative til den. */
export const yamlFiles = (root, dir = root) => {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...yamlFiles(root, p));
    else if (name.endsWith(".yaml")) out.push(relative(root, p));
  }
  return out;
};

const readFiles = (oppsettDir) =>
  (existsSync(oppsettDir) ? yamlFiles(oppsettDir) : []).map((path) => ({ path, text: readFileSync(join(oppsettDir, path), "utf8") }));

/**
 * Planen for alle filene i oppsettet, og det sandkassen har uten fil. Neo planlegger filene samlet (`plan-set`): i
 * rekkefølgen apply skriver dem, i én transaksjon som rulles tilbake, så en fil kan peke på et objekt en annen fil
 * lager. Svaret er i den rekkefølgen.
 */
export async function planAll(api, oppsettDir) {
  const files = readFiles(oppsettDir);
  // Neo tar ikke imot et tomt sett: et nytt repo har ingen filer å planlegge ennå.
  const { files: plans } = files.length ? await api.post("/api/config/plan-set", { files }) : { files: [] };
  const paths = plans.map((p) => p.path);
  const notInFiles = await api.post("/api/config/not-in-files", { paths });
  return { paths, plans, notInFiles, files };
}

/**
 * Forskjellen mellom oppsettet i repoet og sandkassen, av svarene fra Neo. Skriptet sammenligner ikke teksten i
 * filene: nesten hver fil skiller seg i kommentarer, rekkefølge og standardverdier uten at innholdet er ulikt. For
 * en fil som finnes begge steder, er det planen som sier om innholdet er ulikt (`update`), og for det sandkassen har
 * uten fil, svaret fra `not-in-files`. `snapshot` er mappa med snapshotet: fila tas inn derfra.
 */
export function forskjell({ plans, notInFiles, snapshot, oppsett = null }) {
  // Planen sier ulikt, men fila i snapshotet er lik den i oppsettet (eller mangler): snapshotet er eldre enn
  // endringen i sandkassen, og har ikke det som skal tas inn.
  const les = (dir, p) => (dir && existsSync(join(dir, p)) ? readFileSync(join(dir, p), "utf8") : null);
  const gammelt = (p) => oppsett !== null && les(snapshot, p) === les(oppsett, p);
  const med = (a) => plans.filter((p) => p?.action === a);
  const kjent = ["create", "update", "unchanged", "rejected"];
  return {
    bareSandkassen: (notInFiles?.objects ?? []).map((o) => ({ kind: o.kind, key: o.key, path: o.path, iSnapshotet: !!o.path && existsSync(join(snapshot, o.path)) })),
    bareOppsettet: med("create").map((p) => p.path),
    ulikt: med("update").map((p) => ({ path: p.path, endringer: (p.changes ?? []).map((c) => c.path), ...(gammelt(p.path) ? { snapshotGammelt: true } : {}) })),
    avvist: med("rejected").map((p) => ({ path: p.path, grunner: p.reasons ?? [] })),
    ukjent: plans.filter((p) => !kjent.includes(p?.action)).map((p) => ({ path: p?.path ?? null, action: p?.action ?? null })),
    uendret: med("unchanged").length,
    problemer: (notInFiles?.problems ?? []).map((x) => `${x.kind} «${x.key}»: ${x.problem}`),
  };
}

const flere = (xs, n = 6) => (xs.length > n ? `${xs.slice(0, n).join(", ")} og ${xs.length - n} til` : xs.join(", "));

export function visForskjell(f, { oppsett, snapshot, miljo }) {
  const out = [`# Forskjellen mellom ${oppsett}/ og ${miljo}`, ""];
  const likt = !f.bareOppsettet.length && !f.ulikt.length && !f.avvist.length && !f.ukjent.length;
  out.push(`${f.uendret} ${f.uendret === 1 ? "fil er lik" : "filer er like"} i ${oppsett}/ og i ${miljo}, etter planen fra Neo.`, "");
  out.push(`## Bare i ${miljo} (${f.bareSandkassen.length})`, "");
  if (!f.bareSandkassen.length) out.push(`Alt ${miljo} har som fil, står i ${oppsett}/.`);
  else {
    out.push(`Dette finnes i ${miljo} uten en fil i ${oppsett}/. Gjennomføringen rører det ikke. Hører noe av det til oppsettet, tas fila inn med «node konfig.mjs ta-inn <sti>», fra snapshotet.`, "");
    for (const o of f.bareSandkassen) out.push(`- ${o.kind} «${o.key}»: \`${o.path}\`${o.iSnapshotet ? "" : ` (ikke i ${snapshot}/: ta snapshot med «node konfig.mjs export»; mangler den etterpå, sier ikke-med.md der hvorfor)`}`);
  }
  for (const x of f.problemer) out.push(`- ⚠️ ${x}`);
  out.push("", `## Bare i ${oppsett}/ (${f.bareOppsettet.length})`, "");
  if (!f.bareOppsettet.length) out.push(`Alt i ${oppsett}/ finnes i ${miljo}.`);
  else {
    out.push(`Planen lager dette i ${miljo} når den gjennomføres.`, "");
    for (const p of f.bareOppsettet) out.push(`- \`${p}\``);
  }
  out.push("", `## Ulikt i ${oppsett}/ og i ${miljo} (${f.ulikt.length})`, "");
  if (!f.ulikt.length) out.push("Ingen fil har et annet innhold enn sandkassen.");
  else {
    out.push(`Innholdet er ulikt, etter planen fra Neo. Er endringen gjort i Neo, tas fila inn med «node konfig.mjs ta-inn <sti> --erstatt»; ellers gjennomføres planen. Feltene står i planen (/forvaltning:plan).`, "");
    for (const u of f.ulikt) out.push(`- \`${u.path}\`${u.endringer.length ? `: ${flere(u.endringer)}` : ""}${u.snapshotGammelt ? `. Fila i ${snapshot}/ er lik den i ${oppsett}/: snapshotet er eldre enn endringen. Ta snapshot først, med «node konfig.mjs export»` : ""}`);
  }
  if (f.avvist.length || f.ukjent.length) {
    out.push("", `## Kan ikke avgjøres (${f.avvist.length + f.ukjent.length})`, "");
    for (const a of f.avvist) out.push(`- \`${a.path}\` er avvist i planen: ${a.grunner.join("; ")}`);
    for (const u of f.ukjent) out.push(`- \`${u.path ?? "en fil uten sti"}\`: planen svarte «${u.action ?? "uten action"}», som skriptet ikke kjenner`);
  }
  out.push("", likt ? `${oppsett}/ og ${miljo} er like for filene i ${oppsett}/.` : `${oppsett}/ og ${miljo} er ikke like.`);
  return out.join("\n");
}

// Stien slik den står på disken under mappa, ledd for ledd: hvert ledd finnes med akkurat de bokstavene, og ingen av
// dem er en symlenke. Et filsystem som ikke skiller store og små bokstaver, eller en symlenke, ville ellers gitt en
// annen fil enn den som er navngitt. Null når stien er som den skal, ellers grunnen.
export function leddene(rot, sti, { maaFinnes = true } = {}) {
  let her = rot;
  for (const ledd of sti.split("/")) {
    if (!existsSync(her)) return maaFinnes ? `${join(rot, sti)} finnes ikke` : null;
    if (!readdirSync(her).includes(ledd)) {
      const annen = readdirSync(her).find((n) => n.toLowerCase() === ledd.toLowerCase());
      if (annen) return `«${sti}» er skrevet med andre store og små bokstaver enn fila har (${annen}). Skriv stien slik den står`;
      return maaFinnes ? `${join(rot, sti)} finnes ikke` : null;
    }
    her = join(her, ledd);
    if (lstatSync(her).isSymbolicLink()) return `${her} er en symlenke. Bare vanlige filer og mapper under mappa tas inn`;
  }
  return null;
}

// Når fila i snapshotet sist ble skrevet: commiten når den er committet og uendret, ellers tiden på fila.
export function skrevet(gitt, { cmd = (a) => execFileSync("git", a, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() } = {}) {
  // Absolutt sti: git kjøres i mappa til fila, og en relativ sti ville blitt lest derfra og ikke truffet fila.
  const fil = absolutt(gitt);
  try {
    const dir = dirname(fil);
    if (!cmd(["-C", dir, "status", "--porcelain", "--", fil])) {
      const dato = cmd(["-C", dir, "log", "-1", "--format=%cI", "--", fil]);
      if (dato) return `committet ${dato}`;
    }
  } catch {}
  return `skrevet ${statSync(fil).mtime.toISOString()}, ikke committet`;
}

/**
 * Tar navngitte filer inn fra snapshotet til samme sti i oppsettet. Ingenting skrives før hver sti er sjekket: en
 * sti som går ut av mappa eller gjennom en symlenke, en fil snapshotet ikke har, et snapshot som ikke er det
 * sandkassen har nå, eller en fil som finnes fra før uten `erstatt`, stopper alt.
 * En fil som erstattes, mister kommentarene den hadde: snapshotet er fila slik Neo skriver den.
 *
 * - `neo`: filene sandkassen har nå ({ <sti>: teksten }, fra `GET /api/config/export`), eller `{ feil }` når de ikke
 *   kunne leses. Fila i snapshotet tas bare inn når den er lik det sandkassen har nå. Kan det ikke avgjøres, stopper
 *   skriptet: et gammelt snapshot skal aldri gi et stille feil resultat.
 */
export function taInn({ snapshot, oppsett, stier, erstatt = false, neo }) {
  if (!stier.length) throw new Usage("Si hvilke filer som skal tas inn: node konfig.mjs ta-inn <sti> [<sti> …] [--erstatt]. Stiene står i «node konfig.mjs forskjell».");
  const feil = [];
  const plan = [];
  if (!neo || typeof neo.feil === "string") return { ok: false, feil: [`Sandkassen kunne ikke leses${neo?.feil ? ` (${neo.feil})` : ""}, så det kan ikke avgjøres om snapshotet er det sandkassen har nå. Se at trappa er grønn (check-setup.mjs), ta snapshot («node konfig.mjs export»), og kjør på nytt`], skrevet: [] };
  const filer = neo.filer;
  for (const gitt of [...new Set(stier)]) {
    // Stien er den under snapshotet og oppsettet. En sti gitt fra roten av repoet, med en av mappene foran, er den samme.
    const sti = [snapshot, oppsett].reduce((p, d) => (p.startsWith(`${d}/`) ? p.slice(d.length + 1) : p), gitt);
    const ugyldig = checkPath(sti) ?? leddene(snapshot, sti)?.replace(/ finnes ikke$/, " finnes ikke. Ta snapshot først («node konfig.mjs export»), og se stien i «node konfig.mjs forskjell»") ?? leddene(oppsett, sti, { maaFinnes: false });
    if (ugyldig) {
      feil.push(ugyldig);
      continue;
    }
    const fra = join(snapshot, sti);
    const til = join(oppsett, sti);
    if (!lstatSync(fra).isFile()) {
      feil.push(`${fra} er ikke en fil`);
      continue;
    }
    const tekst = readFileSync(fra, "utf8");
    const naar = skrevet(fra);
    if (!filer.has(sti)) {
      feil.push(`${sti} finnes ikke i sandkassen nå (snapshotet er ${naar}). Ta snapshot på nytt («node konfig.mjs export»), og se «node konfig.mjs forskjell»`);
      continue;
    }
    if (filer.get(sti) !== tekst) {
      feil.push(`${fra} er ikke det sandkassen har nå: fila er endret i Neo etter snapshotet (${naar}). Ta snapshot på nytt («node konfig.mjs export»), og kjør på nytt`);
      continue;
    }
    const for_ = existsSync(til) ? readFileSync(til, "utf8") : null;
    plan.push({ sti, fra, til, tekst, naar, handling: for_ === null ? "ny" : for_ === tekst ? "uendret" : "erstattes" });
  }
  const erstattes = plan.filter((p) => p.handling === "erstattes");
  if (erstattes.length && !erstatt) feil.push(`${erstattes.map((p) => p.til).join(", ")} finnes fra før, og ${erstattes.length === 1 ? "erstattes" : "erstattes alle"} av fila slik Neo skriver den: kommentarene og rekkefølgen i fila går tapt. Kjør med --erstatt når det er det du vil`);
  if (feil.length) return { ok: false, feil, skrevet: [] };
  for (const p of plan.filter((x) => x.handling !== "uendret")) {
    mkdirSync(dirname(p.til), { recursive: true });
    writeFileSync(p.til, p.tekst);
  }
  return { ok: true, feil: [], skrevet: plan.map(({ sti, til, handling, naar }) => ({ sti, til, handling, naar })) };
}

/**
 * Gjennomføringen: planen på nytt, sjekket mot den committede, så apply per fil i planens rekkefølge, med hashen fra
 * planen. Den er hashen apply av fila gir når filene før den er skrevet. Stopper ved første avvisning; det som alt er
 * skrevet, står (hver fil er sin egen transaksjon). Et oppgavemal-sett med steg som venter på en sakstype, skrives én
 * gang til etter resten, med en ny plan for den fila.
 */
export async function applyApproved(api, oppsettDir, approved, { log = console.log } = {}) {
  const { plans, files } = await planAll(api, oppsettDir);
  const diffs = differences(approved, plans);
  if (diffs.length) return { ok: false, applied: [], reason: `Planen er ikke den som er committet:\n${diffs.map((d) => `- ${d}`).join("\n")}` };
  const rejected = plans.filter((p) => p.action === "rejected");
  if (rejected.length) return { ok: false, applied: [], reason: `Avvist i planen:\n${rejected.map((p) => `- ${p.path}: ${p.reasons.join("; ")}`).join("\n")}` };

  const textOf = new Map(files.map((f) => [f.path, f.text]));
  const applied = [];
  const applyWith = async (path, planHash) => {
    const result = await api.post("/api/config/apply", { file: { path, text: textOf.get(path) }, planHash });
    applied.push({ path, action: result.action });
    log(`  ${result.action}: ${path}`);
    return result;
  };
  try {
    const deferred = [];
    for (const p of plans) {
      if (p.action !== "create" && p.action !== "update") continue;
      const result = await applyWith(p.path, p.planHash);
      if (result.deferredSteps) deferred.push(p.path);
    }
    // Stegene i et nytt sett venter på sakstypen som kobler det: nå er sakstypene skrevet, så settet planlegges på
    // nytt alene og skrives én gang til.
    for (const path of deferred) {
      const plan = await api.post("/api/config/plan", { file: { path, text: textOf.get(path) } });
      if (plan.action === "unchanged") continue;
      if (plan.action === "rejected") throw new Error(`${path}: ${plan.reasons.join("; ")}`);
      await applyWith(path, plan.planHash);
    }
  } catch (e) {
    const why = e instanceof NeoApiError && e.status === 409 && /PLAN_STALE/.test(JSON.stringify(e.body)) ? `${e.message}\nNoe er endret i sandkassen siden planen. Lag planen på nytt.` : e.message;
    return { ok: false, applied, reason: why };
  }
  return { ok: true, applied };
}

/**
 * Konfigversjonen som gjennomføres: commiten og greina. Sandkassen er kundens testrigg, og en runde tester én
 * versjon, så filene og planen må være committet. Det som ikke er committet, har ingen versjon å vise til.
 */
export function configVersion(paths, { cwd = process.cwd() } = {}) {
  const git = (...a) => execFileSync("git", a, { cwd, encoding: "utf8" }).trim();
  let sha;
  try {
    sha = git("rev-parse", "HEAD");
  } catch {
    throw new Usage("Fant ingen git-commit. Gjennomføringen viser til en konfigversjon, så repoet må være et git-repo med en commit.");
  }
  const dirty = git("status", "--porcelain", "--", ...paths);
  if (dirty) throw new Usage(`Filene som gjennomføres, er ikke committet:\n${dirty}\nCommit dem først, så sandkassen får en konfigversjon runden kan vise til.`);
  return { sha, branch: git("rev-parse", "--abbrev-ref", "HEAD") };
}

const parse = (argv) => {
  const [command, ...rest] = argv;
  const opt = (name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : undefined);
  // Det som ikke er et flagg eller verdien til et flagg: stiene til ta-inn.
  const stier = rest.filter((a, i) => !a.startsWith("--") && !["--miljo", "--fil"].includes(rest[i - 1]));
  return { command, miljo: opt("--miljo"), fil: opt("--fil"), erstatt: rest.includes("--erstatt"), stier };
};

export async function main(argv, { log = console.log, err = console.error, probe = {} } = {}) {
  const { command, miljo, fil, erstatt, stier } = parse(argv);
  if (!["token", "miljo", "export", "forskjell", "ta-inn", "plan", "apply"].includes(command)) throw new Usage("Bruk: node konfig.mjs token | miljo | export | forskjell | ta-inn <sti> [<sti> …] [--erstatt] | plan [--fil <sti>] | apply  [--miljo <miljø>]");
  let data;
  try {
    ({ data } = load());
  } catch (e) {
    throw new Usage(e.message);
  }
  const s = apiSettings(data, miljo);
  const api = probe.api ?? neoApi(s);
  log(`Miljø: ${s.miljo} (${s.url})`);
  if (command === "ta-inn") {
    // Snapshotet tas bare inn når det er det sandkassen har nå. Det leses fra Neo her, og ingenting skrives dit.
    const snapshot = join(dirOf(data, "snapshotDir"), s.miljo);
    let neo;
    try {
      const svar = await api.get("/api/config/export");
      neo = svar?.ok === true && Array.isArray(svar.files) ? { filer: new Map(svar.files.map((f) => [f.path, f.text])) } : { feil: "Neo kan ikke skrive oppsettet som filer" };
    } catch (e) {
      neo = { feil: String(e?.message ?? e).split("\n")[0] };
    }
    const r = taInn({ snapshot, oppsett: dirOf(data, "oppsettDir"), stier, erstatt, neo });
    for (const x of r.skrevet) log(`${x.handling === "ny" ? "Tatt inn" : x.handling === "erstattes" ? "Erstattet" : "Uendret"}: ${x.til} (fra ${snapshot}/${x.sti}, ${x.naar}, lik det sandkassen har nå)`);
    for (const f of r.feil) err(f);
    if (!r.ok) err("Ingenting er skrevet.");
    else log("Les filene, lag planen (/forvaltning:plan), og ta dem med i PR-en.");
    return r.ok ? 0 : 1;
  }

  if (command === "token") {
    const t = await neoToken(s);
    log(`Maskinklienten ${s.clientId} fikk et token${t.expiresIn ? ` som varer ${t.expiresIn} s` : ""}.`);
    log(`Scopene: ${t.scope || "(Neo oppga ingen; klienten har scopene admin ga den)"}`);
    return 0;
  }
  if (command === "miljo") {
    log(JSON.stringify(await api.get("/api/config/environment"), null, 2));
    return 0;
  }
  if (command === "export") {
    const out = join(dirOf(data, "snapshotDir"), s.miljo);
    const r = write(await api.get("/api/config/export"), out);
    log(`${out}: nye ${r.nye.length}, endret ${r.endret.length}, uendret ${r.uendret.length}, fjernet ${r.fjernet.length}`);
    for (const [what, list] of [["ny", r.nye], ["endret", r.endret], ["fjernet", r.fjernet]]) for (const p of list) log(`  ${what}: ${p}`);
    return 0;
  }

  const oppsettDir = dirOf(data, "oppsettDir");
  if (command === "forskjell") {
    const snapshot = join(dirOf(data, "snapshotDir"), s.miljo);
    const { plans, notInFiles } = await planAll(api, oppsettDir);
    const f = forskjell({ plans, notInFiles, snapshot, oppsett: oppsettDir });
    log(visForskjell(f, { oppsett: oppsettDir, snapshot, miljo: s.miljo }));
    return f.bareOppsettet.length || f.ulikt.length || f.avvist.length || f.ukjent.length ? 1 : 0;
  }
  const reports = dirOf(data, "reportsDir");
  const planJson = join(reports, `plan-${s.miljo}.json`);
  if (command === "plan" && fil) {
    // Hele settet, så fila kan peke på det de andre filene lager; svaret er bare denne fila sitt.
    const files = readFiles(oppsettDir);
    const { files: plans } = files.length ? await api.post("/api/config/plan-set", { files }) : { files: [] };
    const plan = plans.find((p) => p.path === fil);
    if (!plan) throw new Usage(`Fant ikke ${fil} under ${oppsettDir}.`);
    log(JSON.stringify(plan, null, 2));
    return plan.action === "rejected" ? 1 : 0;
  }
  if (command === "plan") {
    const { plans, notInFiles } = await planAll(api, oppsettDir);
    mkdirSync(reports, { recursive: true });
    writeFileSync(join(reports, `plan-${s.miljo}.md`), markdown({ plans, notInFiles }));
    writeFileSync(planJson, `${JSON.stringify(summary(plans), null, 2)}\n`);
    const count = (a) => plans.filter((p) => p.action === a).length;
    log(`Planen: ${count("create")} nye, ${count("update")} endret, ${count("unchanged")} uendret, ${count("rejected")} avvist. Skrevet til ${reports}/plan-${s.miljo}.md og .json`);
    for (const p of plans.filter((x) => x.action === "rejected")) err(`  avvist: ${p.path}: ${p.reasons.join("; ")}`);
    return count("rejected") ? 1 : 0;
  }
  // apply
  if (!existsSync(planJson)) throw new Usage(`Fant ikke den committede planen (${planJson}). Lag den med «node konfig.mjs plan», og commit den først.`);
  const v = configVersion([oppsettDir, reports]);
  log(`Konfigversjonen: ${v.sha} på ${v.branch}${v.branch === "main" ? "" : " (en gren: sandkassen er testriggen, main er det som gjelder)"}`);
  const result = await applyApproved(api, oppsettDir, JSON.parse(readFileSync(planJson, "utf8")), { log });
  log(`Skrevet: ${result.applied.length} fil(er), fra ${v.sha.slice(0, 7)} på ${v.branch}.`);
  if (!result.ok) {
    err(result.reason);
    return 1;
  }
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
