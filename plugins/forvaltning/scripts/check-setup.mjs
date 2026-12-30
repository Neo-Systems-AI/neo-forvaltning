#!/usr/bin/env node
// Trappa: oppsettet av et repo med oppsettet i Neo, trinn for trinn i fast rekkefølge, grønt eller rødt, med én neste
// handling per rødt trinn. Det skriptet ikke kan se (innloggingen i Neo i nettleseren, innloggingen med /mcp og
// koblingene til kildene), står som «sjekkes av start». /forvaltning:start går til det første røde trinnet; tilstanden
// er trappa, ikke en logg. Er trappa grønn, er repoet klart til å jobbe i.
//
//   1. Verktøyene                 git, gh, node og az
//   2. Innloggingene              gh mot verten der repoets origin ligger, og Neo i nettleseren
//   3. Repoet og pluginene        git-repoet, origin, kunde.yaml fylt ut, config-fila, forvaltning og solution på,
//                                 og det som er bak (gult): pluginene, manifestene og repoet mot pluginen
//   4. Maskinklienten og nøklene  hvelvet, adressene til sandkassen (API-et, og Neo i nettleseren), maskinklienten, az i
//                                 tenanten til hvelvet, nøkkelen til maskinklienten i hvelvet (bare navn), og et token.
//                                 Gult: adressen i nettleseren mangler. Til opplysning: to miljøer har samme adresse
//   5. MCP-koblingen              MCP-serverne i .mcp.json, når monitoring eller data er på
//   6. Kildene                    registeret i felles/kilder/ har kilder, minst intervjuet
//
// Integrasjonene er ikke et trinn: hva de trenger, følger av løsningen, og står i integrasjoner.mjs. Hva som er neste
// arbeid når trappa er grønn, sier tilstand.mjs.
//
// Under trappa står én tabell per plugin som er på, med det pluginen leser fra `.claude/neo.config.json`: hva som er
// satt, hvor verdien kom fra, og hva som mangler. Hva hver plugin trenger, står i manifestet dens (`neo-plugin.json`),
// lest med manifester.mjs. Bare lesing. Exit 0 når trappa er grønn og løypa har det den trenger, 1 ellers. Det et
// system eller en utsteder mangler, gir ikke exit 1 her.
//
//   node check-setup.mjs [--json]
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CONFIG, environments, get, load, neo, repoRoot } from "./lib/neo-config.mjs";
import { az, iHvelvet, names } from "./lib/nokler.mjs";
import { apiSettings, neoToken } from "./lib/neo-api.mjs";
import { readKunde } from "./sjekk.mjs";
import { oppsettDir, refsIn } from "./integrasjoner.mjs";
import { manglerTilgang } from "./tilganger.mjs";
import { bruken, erSystem, erUtsteder, flat, kilden, klientene, manifestene, oppforinger, utstederen } from "./manifester.mjs";
import { avvik, MARKET, pluginen, pluginFunn, repoet, rotene } from "./versjoner.mjs";

export { MARKET };
// Skriptet nøklene legges inn med, med absolutt sti, så kommandoen kan limes rett inn i en terminal.
const NOKLER_MJS = join(dirname(fileURLToPath(import.meta.url)), "nokler.mjs");

const readJson = (p) => {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
};
const blank = (v) => v === undefined || v === null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length);

// Pluginene som er på i repoet: `enabledPlugins` i `.claude/settings.json` og `.claude/settings.local.json`.
export function enabled(root) {
  const on = new Map();
  for (const f of ["settings.json", "settings.local.json"]) {
    for (const [id, v] of Object.entries(readJson(join(root, ".claude", f))?.enabledPlugins ?? {})) {
      const [name, market] = id.split("@");
      if (market === MARKET) on.set(name, v === true);
    }
  }
  return [...on].filter(([, v]) => v).map(([k]) => k).sort();
}

// Navnet på en hemmelighet slik manifestet sier det, med <klient> (hver klient utstederen har i config-fila, under
// `utsteder.klienter`) og <miljø> (standardmiljøet) fylt ut.
export function expand(data, navn, manifest) {
  if (navn.includes("<klient>")) {
    const register = manifest?.utsteder?.klienter;
    return register ? Object.keys(get(data, `${manifest.plugin}.${register}`) ?? {}).map((k) => navn.replace("<klient>", k)) : [];
  }
  return [navn.replace("<miljø>", get(data, "neo.defaultEnv") ?? "sandkasse")];
}

// En rad for en nøkkel i hvelvet. Om den står der, sier /forvaltning:nokler; her er den bare satt når hvelvet er det.
// `formal: "feilsoking"` i manifestet: nøkkelen er bare til feilsøking med systemets eget svar, og er aldri påkrevd.
const keyRow = (data, n, doc, { valgfri = false, fil = false, formal } = {}) => {
  const hv = typeof data?.hvelv === "string" && /^[A-Za-z0-9-]{3,24}$/.test(data.hvelv);
  return { path: `nøkkel ${n}`, nokkel: n, value: hv ? `${data.hvelv}/${data.nokkelPrefiks ? `${data.nokkelPrefiks}--` : ""}${n}` : undefined, source: hv ? "hvelvet" : "usatt", required: !valgfri, valgfri, fil, ...(formal ? { formal } : {}), ok: hv || valgfri, doc: hv ? doc : `${doc}. hvelv er ikke satt i config-fila` };
};

// Neo per miljø, for en plugin som snakker med Neo. Gjennom MCP er MCP-serveren påkrevd. Med skript (`neoApi`) er
// adressen og maskinklienten i standardmiljøet (sandkassen) påkrevd: plan og apply virker bare der.
export function neoRows(data, { api = false } = {}) {
  if (!environments(data).length) return [{ path: "neo.environments", source: "usatt", required: true, ok: false, doc: "Miljøene i Neo: sandkasse og produksjon" }];
  const unset = (v) => blank(v) || (typeof v === "string" && v.includes("<"));
  const out = [];
  const standard = get(data, "neo.defaultEnv") ?? "sandkasse";
  for (const env of environments(data)) {
    const row = (k, required, doc) => {
      const path = `neo.byEnv.${env}.${k}`;
      const v = get(data, path);
      out.push({ path, value: v, source: unset(v) ? "usatt" : "config", required, ok: !required || !unset(v), doc });
    };
    if (!api) row("mcpServer", true, `MCP-serveren for ${env} i .mcp.json`);
    row("url", api && env === standard, `Adressen til API-et i Neo for ${env}`);
    row("webUrl", false, `Adressen til Neo i nettleseren for ${env}`);
    if (api && env === standard) {
      const base = `neo.byEnv.${env}.apiClient`;
      const id = get(data, `${base}.clientId`);
      out.push({ path: `${base}.clientId`, value: id, source: unset(id) ? "usatt" : "config", required: true, ok: !unset(id), doc: `Maskinklienten skriptene kaller ${env} med (API-klienter i Neo, typen «System»)` });
    }
  }
  return out;
}

// Radene for én plugin: Neo når den snakker med Neo, hver verdi i config-fila, klientene den viser til hos utstederen
// (med scopene manifestet krever), og hemmelighetene i hvelvet. Verdiene står relativt til pluginens del av config-fila
// (`window` er `monitoring.window`). Det som står på en oppføring eller på en klient, er bare påkrevd når kunden bruker
// typen, og det som står på utstederen, når en klient i bruk er utstedt der. `bruk` er det kunden bruker hos pluginen
// (se bruken i manifester.mjs); uten den regnes det ut av config-fila alene.
export function rows(data, plugin, manifester = manifestene(), { bruk } = {}) {
  const spec = manifester[plugin];
  if (!spec) return [{ path: plugin, ok: false, doc: `${plugin} er ikke en plugin i ${MARKET}` }];
  const brukt = bruk ?? bruken(manifester, { data }).get(plugin);
  const gjelder = (del) => del === "plugin" || brukt.has(del);
  const out = spec.neo ? neoRows(data, { api: !!spec.neoApi }) : [];
  const sett = new Set();
  const { verdier, hemmeligheter } = flat(spec);
  // Utstederen av klienten en verdi eller en hemmelighet står på, hos denne kunden.
  const klienten = (x) => {
    if (!x.rolle) return {};
    const o = oppforinger(spec).find((y) => `${y.slag}:${y.type}` === x.del);
    const k = klientene(o).find((y) => y.rolle === x.rolle);
    return { o, k, ...(k ? utstederen(spec, o, k, data) : {}) };
  };
  for (const k of verdier) {
    const path = `${plugin}.${k.path}`;
    const v = get(data, path);
    const set = !blank(v);
    const kl = klienten(k);
    // En verdi som bare gjelder noen av utstederne (`bareFor`), er påkrevd når kunden har valgt en av dem.
    const required = !!k.required && gjelder(k.del) && !(k.bareFor && !k.bareFor.includes(kl.utsteder));
    out.push({ path, value: set ? v : k.fallback, source: set ? "config" : k.fallback !== undefined ? "plugin-standard" : "usatt", required, ok: set || !required || k.fallback !== undefined, doc: k.doc, del: k.del, ...(k.valg || k.klient || k.utsteder ? { valg: true } : {}) });
    if (!k.klient || !set) continue;
    // Verdien er navnet på en klient hos utstederen: klienten står i utstederens del, med clientId og scopene.
    const register = kl.utsteder ? manifester[kl.utsteder]?.utsteder?.klienter : null;
    if (!register) continue;
    const sti = `${kl.utsteder}.${register}.${v}`;
    const klient = get(data, sti);
    if (sett.has(sti)) continue;
    sett.add(sti);
    out.push({ path: sti, value: klient?.clientId ? `clientId ${klient.clientId}` : undefined, source: klient ? "config" : "usatt", required: true, ok: !!klient?.clientId, doc: `Klienten ${path} viser til, med clientId`, del: k.del, klientRad: true });
    const mangler = klient ? (kl.k.scopes ?? []).filter((sc) => !(Array.isArray(klient.scopes) ? klient.scopes : String(klient.scopes ?? "").split(/[\s,]+/)).includes(sc)) : [];
    if (mangler.length && gjelder(k.del)) out.push({ path: `${sti}.scopes`, value: undefined, source: "usatt", required: true, ok: false, scopes: mangler, doc: `Klienten mangler ${mangler.length === 1 ? "scopet" : "scopene"} ${mangler.join(", ")}, som ${kl.o.type} krever. Gi klienten ${mangler.length === 1 ? "det" : "dem"} hos utstederen, og før ${mangler.length === 1 ? "det" : "dem"} i scopes`, del: k.del });
  }
  for (const n of hemmeligheter) {
    const ikkeIBruk = !gjelder(n.del);
    const valgfri = !!n.valgfri || !!n.valgfriKlient || ikkeIBruk;
    for (const navn of expand(data, n.navn, spec)) out.push({ ...keyRow(data, navn, n.doc, { ...n, valgfri }), del: n.del, ...(ikkeIBruk ? { ikkeIBruk: true } : {}) });
  }
  return out;
}

// Hemmelighetene pluginene som er på, trenger i hvelvet, hver én gang. En hemmelighet på en type kunden ikke bruker,
// står som valgfri.
export function needed(data, plugins, manifester = manifestene(), { refs = [] } = {}) {
  const seen = new Map();
  const bruk = bruken(manifester, { data, refs });
  for (const p of plugins) for (const r of rows(data, p, manifester, manifester[p] ? { bruk: bruk.get(p) } : {})) if (r.nokkel && !seen.has(r.nokkel)) seen.set(r.nokkel, { navn: r.nokkel, doc: r.doc, valgfri: r.valgfri, fil: r.fil, ...(r.formal ? { formal: r.formal } : {}), plugin: p });
  return [...seen.values()];
}

export function report(root, { data, plugins = enabled(root), manifester = manifestene() } = {}) {
  const problems = [];
  if (!plugins.length) problems.push(`Ingen plugins fra ${MARKET} er på i .claude/settings.json (enabledPlugins)`);
  const miljoer = environments(data).map((env) => neo(data, root, env));
  // MCP-serveren trengs bare når en plugin som er på, går gjennom MCP (monitoring, data); forvaltning og solution kaller
  // Neo med maskinklienten.
  const mcp = plugins.some((p) => manifester[p]?.neo && !manifester[p]?.neoApi);
  const refs = data ? refsIn(root, oppsettDir(data), manifester) : [];
  const bruk = bruken(manifester, { data: data ?? {}, refs });
  for (const n of miljoer) if (mcp && n.mcpServer && !n.iRepoet) problems.push(`MCP-serveren ${n.mcpServer} (${n.miljo}) står ikke i .mcp.json. Legg den til med kommandoen Neo viser under API-klienter → Koble til Claude, og logg inn med /mcp`);
  return { miljoer, problems, plugins: plugins.map((p) => ({ plugin: p, rows: rows(data, p, manifester, manifester[p] ? { bruk: bruk.get(p) } : {}) })) };
}


// ---------------------------------------------------------------------------------------------------------------------
// Trappa

export const OK = "ok";
export const ROD = "rod";
export const START = "start";
// Gult er noe som er bak, ikke noe som stopper: trinnet står grønt, og raden sier hva som oppdaterer.
export const GUL = "gul";
// Til opplysning: noe personen bør vite, som ikke skal rettes.
export const INFO = "info";

// Pluginene løypa består av. Hvilke som går gjennom MCP med personens innlogging, sier manifestene (`neo` uten `neoApi`).
const LOYPA = ["forvaltning", "solution"];

// Det skriptet spør verden om. Testene gir sine egne.
// Greinene etableringen går på: `etablering`, eller `etablering/<noe>` («Etableringen» i docs/oppsettet.md).
export const erEtablering = (grein) => /^etablering(\/[^\s]+)?$/.test(String(grein ?? ""));

// Repoet på verten, lest av adressen til origin: { vert, repo: "<eier>/<navn>" }, eller null når adressen ikke har dem.
export function origin(url) {
  const vert = host(url);
  const m = /[/:]([^/:\s]+\/[^/\s]+?)(?:\.git)?\/?$/.exec(String(url ?? "").trim());
  return vert && m ? { vert, repo: m[1] } : null;
}

// Origin får ti sekunder på å svare, og git spør aldri om et passord i terminalen: skriptet skal ikke bli stående.
export const ORIGIN_GRENSE = { timeout: 10_000, env: { GIT_TERMINAL_PROMPT: "0" } };

/**
 * Etableringene på origin: greinene som heter `etablering` eller `etablering/<noe>`, hver med om den er åpen.
 * `cmd` er `(navn, args, { timeout, env }) => { ok, out }`, og `url` adressen til origin. Bare lesing.
 *
 * - En grein som er merget inn i main med en merge-commit som er hentet, er ferdig og vises ikke.
 * - Svarer gh: en åpen PR gir `apen` med PR-en. En merget PR med samme commit som greina har på origin, er ferdig og
 *   vises ikke (også en squash-merge). Har greina en annen commit enn den som ble merget, eller ingen PR, er den `apen`.
 * - Svarer ikke gh, kan det ikke avgjøres om greina er merget: `uviss`.
 * - `fraOrigin` er false når origin ikke svarte innen grensen. Da er greinene dem som sist ble hentet.
 */
export function etableringsgreinene(root, cmd, { url = null } = {}) {
  const treff = (r, re) => (r.ok ? r.out.split("\n").map((l) => re.exec(l.trim())).filter(Boolean) : []);
  const fjern = cmd("git", ["-C", root, "ls-remote", "--heads", "origin", "etablering", "etablering/*"], ORIGIN_GRENSE);
  const funnet = fjern.ok
    ? treff(fjern, /^([0-9a-f]{40,})\s+refs\/heads\/(\S+)$/).map((m) => ({ sha: m[1], grein: m[2] }))
    : treff(cmd("git", ["-C", root, "for-each-ref", "--format=%(objectname) %(refname)", "refs/remotes/origin/etablering"]), /^([0-9a-f]{40,})\s+refs\/remotes\/origin\/(\S+)$/).map((m) => ({ sha: m[1], grein: m[2] }));
  const o = origin(url);
  const prene = (grein) => {
    if (!o) return null;
    const r = cmd("gh", ["api", "--hostname", o.vert, `repos/${o.repo}/pulls?state=all&head=${o.repo.split("/")[0]}:${grein}&per_page=100`, "--jq", ".[] | {number, state, merged: (.merged_at != null), sha: .head.sha, url: .html_url} | @json"], { timeout: ORIGIN_GRENSE.timeout });
    if (!r.ok) return null;
    try {
      return r.out.split("\n").filter(Boolean).map((l) => JSON.parse(l));
    } catch {
      return null;
    }
  };
  const greiner = [];
  for (const x of funnet.filter((f) => erEtablering(f.grein)).sort((a, b) => a.grein.localeCompare(b.grein))) {
    if (cmd("git", ["-C", root, "merge-base", "--is-ancestor", x.sha, "refs/remotes/origin/main"]).ok) continue;
    const prs = prene(x.grein);
    if (prs === null) {
      greiner.push({ grein: x.grein, status: "uviss", pr: null });
      continue;
    }
    const apen = prs.filter((p) => p.state === "open").sort((a, b) => a.number - b.number)[0];
    if (apen) greiner.push({ grein: x.grein, status: "apen", pr: { number: apen.number, url: apen.url } });
    else if (!prs.some((p) => p.merged && p.sha === x.sha)) greiner.push({ grein: x.grein, status: "apen", pr: null });
  }
  return { fraOrigin: fjern.ok, greiner };
}

// Kommandoen som bytter til en grein som ligger på origin. Greina må hentes først: en ny klone eller en økt på main
// har den ikke lokalt.
export const byttTil = (grein) => `git fetch origin && git switch ${grein}`;

export const PROBE = {
  cmd(name, args, { timeout = 30_000, env = {} } = {}) {
    try {
      return { ok: true, out: execFileSync(name, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout, env: { ...process.env, ...env } }).trim() };
    } catch (e) {
      return { ok: false, out: String(e.stderr || e.stdout || e.message).trim() };
    }
  },
  az(args) {
    try {
      return { ok: true, out: az(args).trim() };
    } catch (e) {
      return { ok: false, out: String(e.stderr || e.message).trim() };
    }
  },
  keyNames: (data) => names(data),
  token: (data) => neoToken(apiSettings(data)),
  node: () => process.versions.node,
  // Pluginene som er installert, og versjonene i markedsplassen slik den ligger på maskinen. Uten nett.
  plugins() {
    const json = (args) => JSON.parse(execFileSync("claude", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 30_000 }));
    const m = json(["plugin", "marketplace", "list", "--json"]).find((x) => x.name === MARKET);
    const marked = Object.fromEntries((readJson(join(m?.installLocation ?? "", ".claude-plugin", "marketplace.json"))?.plugins ?? []).map((x) => [x.name, x.version]));
    return { liste: json(["plugin", "list", "--json"]), marked };
  },
  // Versjonene av malen og sjekken pluginen er laget for.
  malen: () => pluginen(),
  // Manifestene til pluginene, der markedsplassen ligger på maskinen.
  manifester: () => manifestene(),
  // Det som bør rettes ved kilden til manifestene (markedsplassen mangler eller er eldre, et nyere format).
  merknader: () => kilden().merknader,
};

// Verten origin ligger på: github.com eller kundens GitHub Enterprise.
export function host(url) {
  const m = /^(?:[a-z+]+:\/\/(?:[^@/]+@)?|[^@/\s]+@)([^/:\s]+)/i.exec(String(url ?? "").trim());
  return m ? m[1].toLowerCase() : null;
}

// Hvorfor Neo avslo tokenet til maskinklienten, lest av svaret. Neo svarer `invalid_client` på alt som gjelder klienten,
// og beskrivelsen skiller tilfellene: klienten finnes ikke i miljøet, klienten er stengt, eller hemmeligheten er feil.
export function tokenFeil(melding, { env, nokler = NOKLER_MJS } = {}) {
  const m = String(melding ?? "");
  const sett = `node "${nokler}" sett neo--${env}-klient (slik /forvaltning:nokler sier)`;
  if (/client not found|missing client|unknown client/i.test(m)) return { slag: "finnes-ikke", handling: `Klienten finnes ikke i ${env}: Neo kjenner ikke klient-ID-en i neo.byEnv.${env}.apiClient.clientId. Se under API-klienter i Neo. Står klienten der med en annen klient-ID, rett ID-en i ${CONFIG}. Står den ikke der, lag en ny API-klient av typen «System», slik /forvaltning:start sier i trinn 4` };
  if (/disabled/i.test(m)) return { slag: "stengt", handling: `Klienten er stengt i ${env}. Åpne den under API-klienter i Neo (Handlinger → Åpne)` };
  if (/client_secret|client secret/i.test(m)) return { slag: "hemmelighet", handling: `Hemmeligheten i hvelvet er ikke den Neo har for klienten. Lag en ny under API-klienter i Neo (Handlinger → Ny hemmelighet), og legg den i hvelvet: ${sett}` };
  return { slag: "ukjent", handling: `Les svaret fra Neo. Se under API-klienter i Neo at klienten finnes og er aktiv. Er hemmeligheten byttet, legg den nye i hvelvet: ${sett}` };
}

// Miljøene som står med samme adresse som et annet. Hvert miljø i Neo har vanligvis sin egen; en intern prøve kan ha
// samme adresse med vilje, så det er en opplysning, ikke noe som skal rettes.
const adr = (v) => (typeof v === "string" && v.trim() && !v.includes("<") ? v.trim().replace(/\/+$/, "").toLowerCase() : null);
export function likeAdresser(data) {
  const ut = [];
  const standard = get(data, "neo.defaultEnv") ?? "sandkasse";
  const envs = [standard, ...environments(data).filter((e) => e !== standard)];
  for (const felt of ["url", "webUrl"]) {
    const sett = new Map();
    for (const env of envs) {
      const a = adr(get(data, `neo.byEnv.${env}.${felt}`));
      if (!a) continue;
      if (sett.has(a)) ut.push({ env, felt, lik: sett.get(a), adresse: get(data, `neo.byEnv.${env}.${felt}`) });
      else sett.set(a, env);
    }
  }
  return ut;
}

const row = (hva, status, { verdi, handling } = {}) => ({ hva, status, ...(verdi ? { verdi } : {}), ...(handling ? { handling } : {}) });
const firstLine = (t) => String(t ?? "").split("\n").find((l) => l.trim())?.trim() ?? "";
const unset = (v) => typeof v !== "string" || !v.trim() || v.includes("<");
// Versjonene i trinn 3, gule og med det som retter dem: en plugin som er på, men ikke står i installasjonslista, en
// plugin bak markedsplassen, ulike versjoner i flere scopes, og repoet som ikke er i takt med pluginen.
const REKKE = ["ikke-installert", "bak", "ukjent", "ulike"];
function versjonene(root, plugins, p) {
  const ut = [];
  let inst = null;
  try {
    inst = p.plugins();
  } catch (e) {
    ut.push(row("Pluginene som er installert", GUL, { verdi: `claude plugin list svarte ikke: ${firstLine(e.stderr || e.message)}`, handling: "Sjekk at Claude Code er installert og at claude er på stien (claude --version)" }));
  }
  if (inst) {
    const pf = pluginFunn({ liste: inst.liste, root, roots: rotene(root), paa: plugins, marked: inst.marked });
    const funn = [...pf.funn].sort((a, b) => REKKE.indexOf(a.type) - REKKE.indexOf(b.type) || a.plugin.localeCompare(b.plugin));
    for (const f of funn) ut.push(row(f.tekst, GUL, { handling: f.type === "ikke-installert" ? `claude plugin install ${f.plugin}@${MARKET} --scope project` : "/forvaltning:oppdater" }));
    if (!funn.length && pf.rader.length) ut.push(row("Pluginene er oppdatert", OK, { verdi: [...new Set(pf.rader.map((r) => `${r.plugin} ${r.versjon}`))].join(", ") }));
  }
  const v = repoet(root);
  const a = avvik(v, p.malen());
  if (a) ut.push(row(a.retning === "repoet" ? "Repoet følger pluginen" : "Pluginen følger repoet", GUL, { verdi: `${a.hva === "mal" ? "malen" : "sjekken"}: repoet ${a.repo}, pluginen ${a.plugin}`, handling: "/forvaltning:oppdater" }));
  else if (v.mal) ut.push(row("Repoet følger pluginen", OK, { verdi: `malen ${v.mal}${v.sjekk ? `, sjekken ${v.sjekk}` : ""}` }));
  return ut;
}

// Trinnene i fast rekkefølge. Et trinn er rødt når en rad er rød, og neste handling er handlingen på den første røde.
export async function trappa({ root = null, probe = {} } = {}) {
  const p = { ...PROBE, ...probe };
  const manifester = p.manifester();
  const trinn = [];
  const add = (id, navn, rader) => {
    const rod = rader.find((r) => r.status === ROD);
    trinn.push({ nr: trinn.length + 1, id, navn, status: rod ? ROD : OK, ...(rod ? { neste: rod.handling } : {}), rader });
  };

  // 1. Verktøyene.
  const tool = (navn, args, install) => {
    const r = p.cmd(navn, args);
    return r.ok ? row(navn, OK, { verdi: firstLine(r.out) }) : row(navn, ROD, { handling: `Installer ${navn}: ${install}` });
  };
  const git = tool("git", ["--version"], "https://git-scm.com/downloads");
  const gh = tool("gh", ["--version"], "https://cli.github.com");
  const nodeV = String(p.node());
  const node = Number(nodeV.split(".")[0]) >= 22 ? row("node", OK, { verdi: `v${nodeV}` }) : row("node", ROD, { verdi: `v${nodeV}`, handling: "Installer Node.js 22 eller nyere: https://nodejs.org" });
  const azV = p.az(["version", "--query", '"azure-cli"', "-o", "tsv"]);
  const azTool = azV.ok ? row("az", OK, { verdi: `azure-cli ${firstLine(azV.out)}` }) : row("az", ROD, { handling: "Installer Azure CLI: https://learn.microsoft.com/cli/azure/install-azure-cli" });
  add("verktoy", "Verktøyene", [git, gh, node, azTool]);

  // 2. Innloggingene. gh mot verten der origin ligger; uten origin, den verten gh er logget inn på.
  const origin = root ? p.cmd("git", ["-C", root, "remote", "get-url", "origin"]) : { ok: false };
  const vert = origin.ok ? host(origin.out) : null;
  const logins = [];
  const ghHva = vert ? `gh mot ${vert}` : "gh";
  if (gh.status !== OK) logins.push(row(ghHva, ROD, { handling: "Installer gh først (trinn 1)" }));
  else {
    const st = p.cmd("gh", ["auth", "status", ...(vert ? ["--hostname", vert] : [])]);
    const konto = st.out.split("\n").find((l) => /logged in/i.test(l));
    logins.push(st.ok ? row(ghHva, OK, konto ? { verdi: konto.replace(/^[^A-Za-z]+/, "").trim() } : {}) : row(ghHva, ROD, { handling: `gh auth login --hostname ${vert ?? "<verten der repoet skal ligge: github.com eller kundens GitHub Enterprise>"}` }));
  }
  logins.push(row("Neo i nettleseren", START));
  add("innlogging", "Innloggingene", logins);

  // 3. Repoet og pluginene.
  const repo = [];
  let data;
  let plugins = [];
  if (!root) repo.push(row("Et git-repo", ROD, { handling: "Lag repoet fra malen, eller gå til repoet som finnes: /forvaltning:start" }));
  else {
    repo.push(row("Et git-repo", OK, { verdi: root }));
    repo.push(origin.ok ? row("origin", OK, { verdi: origin.out }) : row("origin", ROD, { handling: "git remote add origin <adressen til repoet>, og git push -u origin main" }));
    // En åpen etablering vises her, før trappa er grønn: en ny økt står på main, og ser den ellers ikke.
    if (origin.ok) {
      const staar = p.cmd("git", ["-C", root, "symbolic-ref", "--quiet", "--short", "HEAD"]);
      const her = staar.ok ? staar.out.trim() : null;
      const e = etableringsgreinene(root, p.cmd, { url: origin.out });
      for (const { grein: g, status } of e.greiner) {
        if (status === "uviss") repo.push(row(`Greina ${g} ligger på origin, og kan være merget`, GUL, { handling: `Se etter før du fortsetter der: gh pr list --head ${g} --state all. Er PR-en merget, er etableringen ferdig` }));
        else repo.push(g === her ? row("Etableringen er åpen", OK, { verdi: `du står på greina ${g}` }) : row(`Etableringen er åpen på greina ${g}`, GUL, { handling: `Fortsett der: ${byttTil(g)}` }));
      }
      if (!e.fraOrigin) repo.push(row(`origin svarte ikke innen ${ORIGIN_GRENSE.timeout / 1000} s, så en åpen etablering kan mangle her`, GUL, { handling: "Se etter når origin svarer: git ls-remote --heads origin etablering 'etablering/*'" }));
    }
    const kunde = existsSync(join(root, "kunde.yaml")) ? readKunde(root) : null;
    const navn = kunde?.data?.kunde?.navn;
    const feil = !kunde ? "mangler" : kunde.findings[0]?.message ?? (!navn || navn === "Eksempel kommune" ? "kunde.navn er ikke fylt ut" : null);
    // Det gamle navnet på et felt er ikke noe intervjuet retter: malen tas inn, og feltet får det nye navnet.
    const gammeltFelt = kunde?.data?.godkjenner !== undefined;
    repo.push(feil ? row("kunde.yaml er fylt ut", ROD, { verdi: feil, handling: gammeltFelt ? "Repoet er på en eldre mal: /forvaltning:oppdater tar inn malen, og gir feltet det nye navnet" : "Intervjuet fyller ut kunde.yaml: /forvaltning:start" }) : row("kunde.yaml er fylt ut", OK, { verdi: `${kunde.type}: ${navn}` }));
    try {
      data = load(root).data;
      repo.push(row(CONFIG, OK));
    } catch (e) {
      repo.push(row(CONFIG, ROD, { verdi: e.message, handling: "/forvaltning:start skriver den, eller kopier den fra neo-forvaltning-mal" }));
    }
    plugins = enabled(root);
    const mangler = LOYPA.filter((x) => !plugins.includes(x));
    repo.push(mangler.length ? row("forvaltning og solution er på", ROD, { handling: `Legg ${mangler.map((x) => `"${x}@${MARKET}": true`).join(" og ")} under enabledPlugins i .claude/settings.json` }) : row("Pluginene er på", OK, { verdi: plugins.join(", ") }));
    repo.push(...versjonene(root, plugins, p));
  }
  // Det som bør rettes ved kilden til manifestene: markedsplassen mangler eller er eldre, eller et nyere format.
  for (const m of p.merknader?.() ?? []) repo.push(row(m.tekst, GUL, { handling: m.handling }));
  add("repo", "Repoet og pluginene", repo);

  // 4. Maskinklienten og nøklene.
  const mk = [];
  if (!data) mk.push(row("Config-fila", ROD, { handling: "Rett trinn 3 først" }));
  else {
    const env = get(data, "neo.defaultEnv") ?? "sandkasse";
    const hv = typeof data.hvelv === "string" && /^[A-Za-z0-9-]{3,24}$/.test(data.hvelv);
    mk.push(hv ? row("Hvelvet", OK, { verdi: data.hvelv }) : row("Hvelvet", ROD, { handling: `Sett "hvelv" i ${CONFIG}: navnet på Key Vault-hvelvet nøklene ligger i` }));
    const url = get(data, `neo.byEnv.${env}.url`);
    mk.push(unset(url) ? row(`API-et i ${env}`, ROD, { handling: `Sett neo.byEnv.${env}.url i ${CONFIG}: adressen til API-et i Neo (api-serveren, ikke nettsiden)` }) : row(`API-et i ${env}`, OK, { verdi: url }));
    const web = get(data, `neo.byEnv.${env}.webUrl`);
    mk.push(unset(web) ? row(`Neo i nettleseren, ${env}`, GUL, { verdi: "adressen står ikke i config-fila", handling: `/forvaltning:start spør én gang, og skriver den i neo.byEnv.${env}.webUrl` }) : row(`Neo i nettleseren, ${env}`, OK, { verdi: web }));
    for (const l of likeAdresser(data)) mk.push(row(`${l.env} har samme adresse som ${l.lik}`, INFO, { verdi: `neo.byEnv.${l.env}.${l.felt}: ${l.adresse}. Hvert miljø i Neo har vanligvis sin egen adresse` }));
    const id = get(data, `neo.byEnv.${env}.apiClient.clientId`);
    mk.push(unset(id) ? row("Maskinklienten", ROD, { handling: `/forvaltning:start fyller ut skjemaet under API-klienter i ${env} (typen «System»), du trykker «Opprett klient», og klient-ID-en skrives i neo.byEnv.${env}.apiClient.clientId` }) : row("Maskinklienten", OK, { verdi: id }));
    // Trinn 4 krever bare nøkkelen til maskinklienten før tokenet hentes. Systemenes nøkler viser integrasjoner.mjs.
    const alle = needed(data, plugins, manifester, { refs: refsIn(root, oppsettDir(data), manifester) });
    const klient = alle.find((n) => n.navn === `neo--${env}-klient`);
    // Innloggingen i az venter til hvelvet er kjent: den skal være i tenanten til hvelvet.
    let azInne = false;
    if (hv && alle.length) {
      if (azTool.status !== OK) mk.push(row("az", ROD, { handling: "Installer az først (trinn 1)" }));
      else {
        const acc = p.az(["account", "show", "--query", "user.name", "-o", "tsv"]);
        azInne = acc.ok;
        mk.push(acc.ok ? row("az", OK, { verdi: firstLine(acc.out) }) : row("az", ROD, { handling: `az login, i tenanten til hvelvet ${data.hvelv}` }));
      }
    }
    let nokler = false;
    if (!hv) mk.push(row("Nøklene i hvelvet", ROD, { handling: "Sett hvelvet først" }));
    else if (!alle.length) {
      nokler = true;
      mk.push(row("Nøklene i hvelvet", OK, { verdi: "pluginene som er på, trenger ingen" }));
    } else if (!azInne) mk.push(row("Nøklene i hvelvet", ROD, { handling: "az login først" }));
    else {
      try {
        const har = p.keyNames(data);
        nokler = !klient || har.has(klient.navn);
        if (!klient) mk.push(row("Nøklene i hvelvet", OK, { verdi: "navnene er lest" }));
        else mk.push(nokler ? row("Nøklene i hvelvet", OK, { verdi: `${iHvelvet(data, klient.navn)} står der` }) : row("Nøklene i hvelvet", ROD, { verdi: `mangler ${iHvelvet(data, klient.navn)}`, handling: `Personen limer inn verdien i en terminal: node "${NOKLER_MJS}" sett ${klient.navn} (slik /forvaltning:nokler sier)` }));
      } catch (e) {
        mk.push(row("Nøklene i hvelvet", ROD, { verdi: e.message, handling: `Be om tilgang til å lese navnene i ${data.hvelv}, eller logg inn i tenanten til hvelvet med az login` }));
      }
    }
    if (nokler && klient && !unset(url) && !unset(id)) {
      try {
        const t = await p.token(data);
        mk.push(row("Neo godtar maskinklienten", OK, { verdi: t.scope ? `scopene: ${t.scope}` : "fikk et token" }));
        // Uten scopene i svaret er det ukjent hva klienten har. Da sier det første kallet hva som mangler.
        const uten = t.scope ? manglerTilgang(t.scope) : [];
        if (uten.length) mk.push(row("Tilgangene til maskinklienten", ROD, { verdi: `mangler ${uten.map((r) => `${r.rad} (${r.handlinger.join(", ")})`).join("; ")}`, handling: `Lag en ny maskinklient i ${env} med alle radene i /forvaltning:start, og bytt klient-ID-en i ${CONFIG} og hemmeligheten i hvelvet (node "${NOKLER_MJS}" sett neo--${env}-klient, slik /forvaltning:nokler sier): tilgangene på en klient som finnes, kan ikke endres i Neo` }));
        else mk.push(!t.scope ? row("Tilgangene til maskinklienten", GUL, { verdi: "Neo sa ikke hvilke tilganger klienten har", handling: "Se at klienten har alle radene i /forvaltning:start, under API-klienter i Neo" }) : row("Tilgangene til maskinklienten", OK, { verdi: "alle radene i /forvaltning:start" }));
      } catch (e) {
        mk.push(row("Neo godtar maskinklienten", ROD, { verdi: e.message, handling: tokenFeil(e.message, { env }).handling }));
      }
    }
  }
  add("maskinklient", "Maskinklienten og nøklene", mk);

  // 5. MCP-koblingen, bare for pluginene som går gjennom MCP.
  const mcp = [];
  if (!plugins.some((x) => manifester[x]?.neo && !manifester[x]?.neoApi)) mcp.push(row("Trengs ikke", OK, { verdi: "ingen plugin som går gjennom MCP (monitoring, data), er på" }));
  else if (!data) mcp.push(row("Config-fila", ROD, { handling: "Rett trinn 3 først" }));
  else {
    for (const env of environments(data)) {
      const n = neo(data, root, env);
      if (!n.mcpServer) mcp.push(row(`MCP-serveren for ${env}`, ROD, { handling: `Sett neo.byEnv.${env}.mcpServer (neo-${env}) i ${CONFIG}` }));
      else if (n.iRepoet) mcp.push(row(`MCP-serveren ${n.mcpServer}`, OK, { verdi: "står i .mcp.json" }));
      else mcp.push(row(`MCP-serveren ${n.mcpServer}`, ROD, { handling: `claude mcp add --scope project --transport http --client-id <klient-id> ${n.mcpServer} ${n.url ?? "<adressen>"}/api/mcp (kommandoen Neo viser under API-klienter → Koble til Claude)` }));
    }
    mcp.push(row("Innloggingen med /mcp", START));
  }
  add("mcp", "MCP-koblingen", mcp);

  // 6. Kildene: registeret i felles/kilder/ har minst én kilde, intervjuet. Koblingene ser start.
  const kilder = [];
  const reg = root ? join(root, "felles", "kilder", "kilder.md") : null;
  const antall = reg && existsSync(reg) ? readFileSync(reg, "utf8").split("\n").filter((l) => /^\|\s*[EK]\d+\s*\|/.test(l)).length : 0;
  kilder.push(antall ? row("Kildene i felles/kilder/kilder.md", OK, { verdi: `${antall}` }) : row("Kildene i felles/kilder/kilder.md", ROD, { handling: "Intervjuet er den første kilden: /forvaltning:start" }));
  kilder.push(row("Koblingene til kildene", START));
  add("kilder", "Kildene", kilder);

  return trinn;
}

const MERKE = { [OK]: "✅", [ROD]: "❌", [START]: "◻️", [GUL]: "⚠️", [INFO]: "ℹ️" };

export function render(trinn) {
  const out = ["# Trappa", ""];
  for (const t of trinn) {
    out.push(`${t.nr}. ${MERKE[t.status]} ${t.navn}`);
    for (const r of t.rader) out.push(`   ${MERKE[r.status]} ${r.hva}${r.status === START ? ": sjekkes av start" : ""}${r.verdi ? ` (${r.verdi})` : ""}${r.status === GUL ? ` → ${r.handling}` : ""}`);
    if (t.neste) out.push(`   → Neste: ${t.neste}`);
  }
  const forste = trinn.find((t) => t.status === ROD);
  out.push("", forste ? `Første røde trinn: ${forste.nr}. ${forste.navn}.` : "Trappa er grønn: repoet er klart til å jobbe i.");
  return out.join("\n");
}

const rootOrNull = () => {
  try {
    return repoRoot();
  } catch {
    return null;
  }
};

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const root = rootOrNull();
  const steps = await trappa({ root });
  let r = null;
  try {
    if (root) r = report(root, { data: load(root).data });
  } catch {}
  if (process.argv.includes("--json")) console.log(JSON.stringify({ trappa: steps, ...(r ?? {}) }, null, 2));
  else {
    console.log(render(steps));
    if (r) {
      console.log("\n# Det pluginene leser\n");
      for (const n of r.miljoer) console.log(`Neo, ${n.miljo}: API-et ${n.url || "—"}, i nettleseren ${n.webUrl || "—"}, MCP-serveren ${n.mcpServer ?? "—"}${n.iRepoet ? " (står i .mcp.json)" : ""}`);
      console.log("");
      for (const pl of r.plugins) {
        console.log(`## ${pl.plugin}\n`);
        if (!pl.rows.length) {
          console.log("Leser ingenting fra config-fila.\n");
          continue;
        }
        console.log("| Nøkkel | Verdi | Kilde | Hva |\n|---|---|---|---|");
        for (const x of pl.rows) console.log(`| ${x.ok ? "" : "❌ "}\`${x.path}\` | ${x.value === undefined ? "—" : JSON.stringify(x.value)} | ${x.source}${x.required ? ", påkrevd" : ""} | ${x.doc} |`);
        console.log("");
      }
      for (const x of r.problems) console.log(`❌ ${x}`);
    }
  }
  // Det et system eller en utsteder mangler, står i integrasjoner.mjs, og gjør ikke trappa rød.
  const manifester = manifestene();
  const part = (pl) => erSystem(manifester[pl.plugin]) || erUtsteder(manifester[pl.plugin]);
  const rodt = steps.some((t) => t.status === ROD) || !!r?.problems.length || !!r?.plugins.some((pl) => !part(pl) && pl.rows.some((x) => !x.ok));
  process.exit(rodt ? 1 : 0);
}
