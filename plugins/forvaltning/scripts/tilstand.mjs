#!/usr/bin/env node
// Tilstanden: repoet holdt mot sandkassen når trappa er grønn og snapshotet er tatt, så /forvaltning:start velger vei
// uten å gjette. Bare lesing.
//
// Skriptet holder filene i <oppsettDir> mot filene Neo selv skriver for sandkassen (`GET /api/config/export`, med
// maskinklienten). En fil er det samme objektet når stien er den samme: Neo gir hver fil stien fra typen og nøkkelen.
// Innholdet sammenlignes ikke her; det gjør planen. En sandkasse uten kundens oppsett har fortsatt filer:
// standardoppsettet Neo gir hver org. Planen (`POST /api/config/plan-set`, som ikke lagrer) leses bare når en integrasjon
// ikke finnes med navnet i fila: den sier om stegene får sandkassens egen i stedet.
//
//   ny               repoet har ingen løsning og ingen filer i oppsettet. En ny kunde: forklar det sandkassen har, og
//                    legg fram veivalget
//   gjenoppbygging   sandkassen har ingen av filene i oppsettet: den er laget på nytt, eller oppsettet er aldri
//                    gjennomført der. Rekkefølgen: integrasjonene filene bruker, så plan og gjennomføring, så det
//                    som gjøres i Neo-UI
//   fortsett         sandkassen har minst én av filene i oppsettet, eller løsningen er ikke bygget ennå. Arbeidet
//                    fortsetter der det står. Mangler sandkassen noen av filene, er den bak repoet (`bak`): det er
//                    den vanlige løkka etter bygg, og planen er neste steg
//   ikke-lest        Neo svarte ikke med filene for sandkassen. Grunnen står, og ingen vei velges
//
// Skriptet sier også om etableringen er åpen: en grein `etablering` eller `etablering/<noe>` på origin, med eller
// uten PR, så økta fortsetter på den. Trappa (check-setup.mjs) viser det samme, før tilstanden kan leses.
// Skriptet leser også de åpne PR-ene som endrer filer under <oppsettDir>, med gh mot verten der repoets origin ligger.
// Oppsettet på main er ikke alltid det som skal bygges: en åpen PR kan ha en nyere versjon, og økta velger versjon før
// planen. Uten gh eller uten tilgang sier raden at PR-ene ikke er lest.
//
//   node tilstand.mjs [--json]
//
// Exit: 0 tilstanden er lest · 1 sandkassen kunne ikke leses (tilstanden ikke-lest skrives ut) · 2 feil bruk eller
// config.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "./lib/neo-config.mjs";
import { apiSettings, neoApi } from "./lib/neo-api.mjs";
import { byttTil, etableringsgreinene, origin, ORIGIN_GRENSE } from "./check-setup.mjs";
import { lesPlanen, liknende, oppsettDir, oppsettfilene, refFinnes, refHva, refHvorfor, refsIn, sandkassensEgne, trengerPlanen } from "./integrasjoner.mjs";
import { yamlFiles } from "./konfig.mjs";

export class Usage extends Error {}

export const NY = "ny";
export const GJENOPPBYGGING = "gjenoppbygging";
export const FORTSETT = "fortsett";
export const IKKE_LEST = "ikke-lest";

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
 * - `refs`: det filene i oppsettet viser er i bruk av integrasjoner og postbokser: pekerne og stegene (refsIn);
 * - `environment`: det sandkassen har av integrasjoner og postbokser, eller `{ feil }` eller null når det ikke er lest;
 * - `plan`: filene i planen fra Neo, `{ feil }`, eller null. Den sier når sandkassen bruker sin egen integrasjon i
 *   stedet for den fila navngir; `dir`: mappa med oppsettet;
 * - `feil`: grunnen når filene for sandkassen ikke kunne leses. Da er tilstanden ikke-lest.
 */
export function tilstanden({ repo = [], neo = [], losninger = [], refs = [], environment = null, plan = null, dir = "oppsett", feil = null }) {
  const iNeo = new Set(neo);
  const iRepo = new Set(repo);
  const mangler = repo.filter((p) => !iNeo.has(p)).sort();
  const bareINeo = neo.filter((p) => !iRepo.has(p)).sort();
  // Gjenoppbygging er når sandkassen ikke har én eneste av filene i oppsettet. Har den noen, er oppsettet gjennomført
  // der før, og det som mangler, er det greina har lagt til siden: sandkassen er bak, og arbeidet fortsetter.
  const tilstand = feil ? IKKE_LEST : !repo.length ? (losninger.length ? FORTSETT : NY) : mangler.length === repo.length ? GJENOPPBYGGING : FORTSETT;
  const bak = tilstand === FORTSETT && mangler.length > 0;
  const lest = environment && !environment.feil;
  const egne = sandkassensEgne({ refs, plan, dir, environment });
  // Finnes ikke navnet, men en annen av typen, avgjør planen. Er den ikke lest, er svaret ikke kjent.
  const iSandkassen = (r) => (!lest ? null : refFinnes(r, environment, egne) || Array.isArray(plan) || !liknende(r, environment).length ? refFinnes(r, environment, egne) : null);
  const integrasjoner = refs.map((r) => ({ ref: r.ref, hva: refHva(r), hvorfor: refHvorfor(r), system: r.system, files: r.files, iSandkassen: iSandkassen(r), ...(r.kind === "steg-ukjent" ? { avgjores: false } : {}) }));
  return { tilstand, ...(feil ? { feil } : {}), bak, repo: repo.length, neo: neo.length, losninger, mangler, bareINeo, integrasjoner, ...(environment?.feil ? { integrasjonerFeil: environment.feil } : plan?.feil ? { planFeil: plan.feil } : {}) };
}

export { origin };

/**
 * De åpne PR-ene som endrer oppsettet, regnet ut av det gh ga. Ren.
 *
 * - `prs`: de åpne PR-ene, hver med `number`, `title`, `head` (greina), `repo` (repoet greina ligger i), `url` og
 *   `filer` (stiene PR-en endrer);
 * - `dir`: mappa med oppsettet; `grein`: greina økta står på, eller null når økta ikke står på en grein (løs HEAD);
 * - `repo`: repoet origin peker på. En PR fra en fork har greina i et annet repo, og er ikke greina økta står på;
 * - `feil`: grunnen når PR-ene ikke kunne leses. Da er `lest` false, og ingen PR er vurdert.
 */
export function versjonene({ prs = [], dir = "oppsett", grein = null, repo = null, feil = null, etableringer = [], fraOrigin = true }) {
  // Etableringene: greinene på origin med om de er åpne (etableringsgreinene), også når PR-ene ikke kunne leses.
  const e = { etableringer: etableringer.map((x) => ({ ...x, her: grein === x.grein })), fraOrigin };
  if (feil) return { lest: false, feil, prs: [], ...e };
  const under = (f) => String(f).startsWith(`${dir}/`);
  const lik = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
  const fork = (p) => !!(p.repo && repo && !lik(p.repo, repo));
  const med = prs.map((p) => ({ number: p.number, title: p.title, head: p.head, ...(fork(p) ? { fork: p.repo } : {}), url: p.url, filer: (p.filer ?? []).filter(under).sort() })).filter((p) => p.filer.length).sort((a, b) => a.number - b.number);
  return { lest: true, grein, prs: med.map((p) => ({ ...p, her: grein !== null && p.head === grein && !p.fork })), ...e };
}

// Radene om etableringen: hver grein `etablering` eller `etablering/<noe>` på origin, med PR-en når den har en.
const visEtableringene = (v) => {
  const es = v.etableringer ?? [];
  const ut = [];
  for (const e of es) {
    const hvor = `greina ${e.grein}${e.her ? " (den du står på)" : ""}`;
    if (e.status === "uviss") ut.push(`Greina ${e.grein} ligger på origin, og kan være merget: gh svarte ikke. Se etter før du fortsetter der (gh pr list --head ${e.grein} --state all). Er PR-en merget, er etableringen ferdig.`);
    else if (e.pr) ut.push(`Etableringen er åpen: #${e.pr.number} på ${hvor}. ${e.pr.url}`);
    else ut.push(`Etableringen er åpen: ${hvor} ligger på origin, uten en åpen PR. Åpne PR-en når du har pushet.`);
  }
  const apne = es.filter((e) => e.status !== "uviss");
  if (apne.length === 1) ut.push(`Fortsett på den greina${apne[0].her ? "" : ` (${byttTil(apne[0].grein)})`}: commit og push dit. Når den merges, står i «Etableringen» i docs/oppsettet.md.`);
  else if (apne.length > 1) ut.push("Det skal bare være én åpen etablering. Fortsett på den som er nyest, og spør personen om de andre før du rører dem.");
  if (v.fraOrigin === false) ut.push(`origin svarte ikke innen ${ORIGIN_GRENSE.timeout / 1000} s, så en åpen etablering kan mangle her. Se etter når origin svarer: git ls-remote --heads origin etablering 'etablering/*'`);
  return ut.length ? ["", ...ut] : [];
};

// Raden om versjonen av oppsettet. Tom når ingen åpen PR endrer det.
export function visVersjonene(v, { dir = "oppsett" } = {}) {
  if (!v) return [];
  if (!v.lest) return [...visEtableringene(v), "", `Åpne PR-er som endrer ${dir}/: ikke lest (${v.feil}). Se etter dem selv før planen: en åpen PR kan ha en nyere versjon av oppsettet enn greina du står på.`];
  if (!v.prs.length) return visEtableringene(v);
  const ut = [...visEtableringene(v), "", `Åpne PR-er som endrer ${dir}/:`];
  for (const p of v.prs) ut.push(`   - #${p.number} «${p.title}», greina ${p.head}${p.fork ? ` i forken ${p.fork}` : ""}${p.her ? " (den du står på)" : ""}: ${p.filer.length} ${p.filer.length === 1 ? "fil" : "filer"} i ${dir}/ (${filene(p.filer)}). ${p.url}`);
  const her = v.prs.find((p) => p.her);
  ut.push(her && v.prs.length === 1 ? `Du står på greina til #${her.number}: det er den versjonen planen bygger.` : `Velg versjonen av oppsettet før planen: ${v.grein ? `greina du står på (${v.grein})` : "commiten du står på (økta står ikke på en grein)"}, eller greina til en av PR-ene. Planen bygger filene slik de står i arbeidsmappa.`);
  return ut;
}

const filene = (files) => (files.length > 3 ? `${files.slice(0, 3).join(", ")} og ${files.length - 3} til` : files.join(", "));

export function render(t, { miljo = "sandkasse", dir = "oppsett", versjoner = null } = {}) {
  return [visTilstanden(t, { miljo, dir }), ...visVersjonene(versjoner, { dir })].join("\n");
}

function visTilstanden(t, { miljo, dir }) {
  const out = ["# Tilstanden", ""];
  out.push(`Repoet: ${t.repo} filer i ${dir}/${t.losninger.length ? `, og ${t.losninger.length === 1 ? "løsningen" : "løsningene"} ${t.losninger.join(", ")}` : ", og ingen løsning"}.`);
  if (t.tilstand === IKKE_LEST) {
    out.push(`Sandkassen (${miljo}): ikke lest.`, "", `Tilstand: ikke-lest. Neo svarte ikke med filene for ${miljo}: ${t.feil}.`, "");
    out.push("Neste: velg ingen vei ennå. Se at trappa er grønn (trinn 4: maskinklienten), ta et snapshot (/forvaltning:snapshot), og kjør dette på nytt.");
    return out.join("\n");
  }
  const har = t.repo - t.mangler.length;
  out.push(`Sandkassen (${miljo}): ${t.neo} filer${t.repo ? (har ? `, ${har} av dem i ${dir}/` : `, ingen av dem i ${dir}/`) : ""}.`, "");
  const linjer = (alle) => {
    const ut = [];
    for (const i of alle) ut.push(`   - ${i.hva}: ${i.avgjores === false ? "kan ikke avgjøres" : i.iSandkassen === null ? (t.planFeil ? `ikke avgjort: planen er ikke lest (${t.planFeil})` : `sandkassen er ikke lest${t.integrasjonerFeil ? ` (${t.integrasjonerFeil})` : ""}`) : i.iSandkassen ? "finnes i sandkassen" : "mangler i sandkassen"}. ${i.hvorfor}${i.avgjores === false ? ". Oppdater pluginen forvaltning (/forvaltning:oppdater)" : i.system ? "" : ". Ingen plugin kjenner typen"}`);
    return ut;
  };
  if (t.tilstand === NY) {
    out.push("Tilstand: ny. Repoet har ingen løsning og ingen filer i oppsettet.", "");
    out.push(`Etableringen: ${dir}/ har ingen filer, så den merges når trappa er grønn og intervjuet er ført («Etableringen» i docs/oppsettet.md). Det som kommer etterpå, starter på sin egen grein fra main.`, "");
    out.push(`Neste: forklar det sandkassen har (${t.neo} filer, i snapshotet), og legg fram veivalget.`);
  } else if (t.tilstand === GJENOPPBYGGING) {
    out.push(`Tilstand: gjenoppbygging. Sandkassen har ingen av de ${t.repo} filene i ${dir}/ (${perMappe(t.mangler)}): den er laget på nytt, eller oppsettet er aldri gjennomført der.${t.neo ? ` De ${t.neo} filene den har, er ikke fra repoet: standardoppsettet, eller noe som er laget i Neo.` : ""}`, "");
    out.push("Rekkefølgen:", "");
    if (t.integrasjoner.length) {
      out.push("1. Integrasjonene filene bruker. Planen kan ikke binde en flyt til en integrasjon som ikke finnes:", ...linjer(t.integrasjoner));
      out.push("   Hva hver trenger, og neste steg: oversikten over integrasjonene, integrasjoner.mjs (/forvaltning:integrasjoner).");
    } else out.push(`1. Integrasjonene: ingen fil i ${dir}/ bruker en integrasjon eller en postboks, så det er ingen å sette opp først.`);
    out.push(`2. Plan og gjennomføring av ${dir}/ (/forvaltning:plan, så /forvaltning:gjennomfor).`);
    out.push("3. Det som gjøres i Neo-UI: stegene på kravene (blir: steg), og det ikke-med.md i snapshotet viser at Neo ikke skriver som fil.");
  } else if (t.bak) {
    out.push(`Tilstand: fortsett. Sandkassen er bak repoet: den har ${har} av ${t.repo} filer i ${dir}/, og mangler ${t.mangler.length} (${perMappe(t.mangler)}). Det er løkka etter bygg, ikke en gjenoppbygging.`, "");
    out.push("Neste: fortsett der arbeidet står: overleveringen i løsningens push/, og åpne PR-er. Planen (/forvaltning:plan) viser det som mangler, og gjennomføringen legger det inn.");
    const uten = t.integrasjoner.filter((i) => i.iSandkassen !== true);
    if (uten.length) out.push("", "Før planen, integrasjonene filene bruker, som ikke finnes i sandkassen eller ikke er avgjort:", ...linjer(uten), "   Hva hver trenger: oversikten over integrasjonene, integrasjoner.mjs (/forvaltning:integrasjoner).");
  } else {
    out.push(t.repo ? `Tilstand: fortsett. Sandkassen har alle ${t.repo} filene i ${dir}/.` : `Tilstand: fortsett. ${t.losninger.length === 1 ? "Løsningen" : "Løsningene"} ${t.losninger.join(", ")} har ingen filer i ${dir}/ ennå.`, "");
    out.push(t.repo ? "Neste: fortsett der arbeidet står: overleveringen i løsningens push/, og åpne PR-er. Planen viser om innholdet er likt." : "Neste: fortsett løypa der løsningen står: overleveringen i løsningens push/, og åpne PR-er.");
  }
  if (t.tilstand !== NY && t.bareINeo.length) out.push("", `Sandkassen har ${t.bareINeo.length} filer som ikke står i ${dir}/ (${perMappe(t.bareINeo)}): standardoppsettet, eller noe som er laget i Neo. Det som er laget i Neo, er like gyldig: snapshotet viser dem.`);
  return out.join("\n");
}

const kjor = (name, args, cwd) => execFileSync(name, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 60_000 }).trim();

// De åpne PR-ene med filene de endrer, lest med gh mot verten der origin ligger. Kaster med grunnen når gh ikke svarer.
export function lesPrs(root, { cmd = kjor } = {}) {
  const o = origin(cmd("git", ["-C", root, "remote", "get-url", "origin"], root));
  if (!o) throw new Error("adressen til origin har ikke verten og repoet");
  const gh = (sti, jq) => cmd("gh", ["api", "--hostname", o.vert, "--paginate", sti, "--jq", jq], root);
  const linjer = (t) => t.split("\n").filter(Boolean);
  const prs = linjer(gh(`repos/${o.repo}/pulls?state=open&per_page=100`, ".[] | {number, title, head: .head.ref, repo: .head.repo.full_name, url: .html_url} | @json")).map((l) => JSON.parse(l));
  return prs.map((p) => ({ ...p, filer: linjer(gh(`repos/${o.repo}/pulls/${p.number}/files?per_page=100`, ".[].filename")) }));
}

const mapper = (dir) => (existsSync(dir) ? readdirSync(dir).filter((n) => statSync(join(dir, n)).isDirectory()).sort() : []);

/**
 * Det tilstanden bygger på, lest: filene i oppsettet, filene Neo skriver for sandkassen, og det sandkassen har av
 * integrasjoner. `svar` er svaret fra `GET /api/config/export` når det kunne leses.
 */
export async function les({ probe = {} } = {}) {
  let root, data, miljo;
  try {
    ({ root, data, miljo } = load());
  } catch (e) {
    throw new Usage(e.message);
  }
  const dir = oppsettDir(data);
  const repo = existsSync(join(root, dir)) ? yamlFiles(join(root, dir)).map((p) => p.split("\\").join("/")).sort() : [];
  const api = probe.api ?? neoApi(apiSettings(data));
  const grunn = (e) => String(e?.message ?? e).split("\n")[0];
  const losninger = mapper(join(root, "losninger"));
  let svar;
  let feil = null;
  try {
    svar = await api.get("/api/config/export");
    if (svar?.ok !== true || !Array.isArray(svar.files)) feil = `Neo kan ikke skrive oppsettet i ${miljo} som filer. Et snapshot (/forvaltning:snapshot) sier hva som må rettes i Neo`;
  } catch (e) {
    feil = grunn(e);
  }
  let environment = null;
  if (!feil) {
    try {
      environment = await api.get("/api/config/environment");
    } catch (e) {
      environment = { feil: grunn(e) };
    }
  }
  const refs = refsIn(root, dir, probe.manifester);
  const plan = trengerPlanen(refs, environment) ? await lesPlanen(api, oppsettfilene(root, dir)) : null;
  const t = tilstanden({ repo, neo: feil ? [] : svar.files.map((f) => f.path), losninger, refs, environment, plan, dir, feil });
  return { root, data, miljo, dir, api, t, feil, refs, environment, plan, svar: feil ? null : svar };
}

export async function main(argv, { log = console.log, probe = {} } = {}) {
  const ukjent = argv.filter((a) => a !== "--json");
  if (ukjent.length) throw new Usage("Bruk: node tilstand.mjs [--json]");
  const { root, miljo, dir, t, feil } = await les({ probe });
  const grunn = (e) => String(e?.stderr || e?.message || e).trim().split("\n")[0];
  let versjoner;
  try {
    const cmd = probe.cmd ?? kjor;
    let grein = null;
    try {
      // Uten en grein (løs HEAD) feiler kommandoen: da står økta på en commit, ikke på en grein.
      grein = cmd("git", ["-C", root, "symbolic-ref", "--quiet", "--short", "HEAD"], root) || null;
    } catch {
      grein = null;
    }
    let repo = null;
    try {
      repo = origin(cmd("git", ["-C", root, "remote", "get-url", "origin"], root))?.repo ?? null;
    } catch {
      repo = null;
    }
    // Greinene for etableringen leses fra origin selv, så de står der også når gh ikke svarer.
    const ok = (name, args, { timeout, env = {} } = {}) => {
      try {
        return { ok: true, out: (probe.cmd ? probe.cmd(name, args, root) : execFileSync(name, args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: timeout ?? 60_000, env: { ...process.env, ...env } }).trim()) };
      } catch (e) {
        return { ok: false, out: grunn(e) };
      }
    };
    let url = null;
    try {
      url = cmd("git", ["-C", root, "remote", "get-url", "origin"], root);
    } catch {
      url = null;
    }
    const e = probe.etableringer ? probe.etableringer() : etableringsgreinene(root, ok, { url });
    try {
      versjoner = versjonene({ prs: (probe.prs ?? lesPrs)(root, { cmd }), dir, grein, repo, etableringer: e.greiner, fraOrigin: e.fraOrigin });
    } catch (err) {
      versjoner = versjonene({ feil: grunn(err), grein, etableringer: e.greiner, fraOrigin: e.fraOrigin });
    }
  } catch (e) {
    versjoner = versjonene({ feil: grunn(e) });
  }
  if (argv.includes("--json")) log(JSON.stringify({ miljo, ...t, versjoner }, null, 2));
  else log(render(t, { miljo, dir, versjoner }));
  return feil ? 1 : 0;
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
