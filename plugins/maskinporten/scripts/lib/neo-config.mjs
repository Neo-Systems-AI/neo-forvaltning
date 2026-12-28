#!/usr/bin/env node
// Config-fila i kunderepoet, `.claude/neo.config.json`: én fil alle pluginene leser. Den har en felles del for Neo
// (`neo`: miljøene, standardmiljøet, og MCP-serveren, adressen til API-et og adressen i nettleseren per miljø) og én del per plugin med pluginens navn.
// Ingen hemmeligheter: `hvelv` sier hvilket hvelv nøklene ligger i, og navnene er faste (se nokler.mjs).
//
//   {
//     "version": 1,
//     "neo": {
//       "environments": ["sandkasse", "produksjon"],
//       "defaultEnv": "sandkasse",
//       "byEnv": { "sandkasse": { "mcpServer": "neo-sandkasse", "url": "https://…", "webUrl": "https://…" }, "produksjon": { … } },
//       "iBruk": { "innlogging": ["ENTRA_ID"] }
//     },
//     "fiks": { "byEnv": { "sandkasse": { "miljo": "test", "integrasjon": "…" }, "produksjon": { "miljo": "produksjon" } } }
//   }
//
// Det et system eller en utsteder har per miljø i Neo (klientene, id-ene, miljøet hos systemet), står under
// `<plugin>.byEnv.<miljø>`. Det som står rett under `<plugin>`, gjelder alle miljøene. `load` gir fila slik den gjelder
// for ett miljø (standard: neo.defaultEnv): det under byEnv for miljøet er lagt over resten, så en verdi leses på den
// samme stien uansett (`fiks.integrasjon`).
//
// `neo.iBruk` sier hva kunden bruker i Neo uten at en peker eller et steg i oppsettet viser det, per slag, med typen
// Neo har.
//
// Hva hver plugin leser, står i manifestet dens mot Neo, `neo-plugin.json` i plugin-mappa: `neo: true` når den snakker
// med Neo, og verdiene relativt til pluginens del (`window` er `monitoring.window`), med en standard (`fallback`) der
// pluginen har en. Verdiene står der de hører hjemme: på pluginen, på utstederen, på integrasjonen eller på klienten.
//
//   node neo-config.mjs                          Neo per miljø: MCP-serveren, adressen og om serveren står i .mcp.json
//   node neo-config.mjs --miljo [<miljø>]        MCP-serveren og adressen for miljøet (standard: neo.defaultEnv), som JSON
//   node neo-config.mjs --get <verdi> [--miljo <miljø>]    verdien, eller pluginens standard når den ikke er satt
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const CONFIG = ".claude/neo.config.json";
export const VERSION = 1;

// Den felles delen. `perEnv` står under `neo.byEnv.<miljø>`.
export const SHARED = [
  { path: "neo.environments", doc: "Miljøene i Neo: sandkasse og produksjon" },
  { path: "neo.defaultEnv", fallback: "sandkasse", doc: "Miljøet som brukes når ingen er sagt" },
  { path: "neo.iBruk", doc: "Typene kunden bruker i Neo uten at en peker eller et steg i oppsettet viser det, per slag: { innlogging: [\"ENTRA_ID\"] }" },
  { path: "mcpServer", perEnv: true, doc: "Navnet på MCP-serveren for miljøet i .mcp.json" },
  { path: "url", perEnv: true, doc: "Adressen til API-et i Neo for miljøet (api-serveren, ikke nettsiden)" },
  { path: "webUrl", perEnv: true, doc: "Adressen til Neo i nettleseren for miljøet, der personen logger inn" },
];

export const get = (o, path) => path.split(".").reduce((x, k) => (x && typeof x === "object" ? x[k] : undefined), o);
const blank = (v) => v === undefined || v === null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && !v.length);

const kart = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const flett = (a, b) => {
  if (!kart(a) || !kart(b)) return b;
  const ut = { ...a };
  for (const [k, v] of Object.entries(b)) ut[k] = k in a ? flett(a[k], v) : v;
  return ut;
};

// Fila slik den gjelder for ett miljø i Neo: for hver del utenom `neo` er det som står under `<del>.byEnv.<miljø>`,
// lagt over det som står rett under delen. `byEnv` står igjen, så `iMiljoet` kan si hvor en verdi kom fra.
export function forMiljo(data, env) {
  const ut = {};
  for (const [del, v] of Object.entries(data ?? {})) ut[del] = del !== "neo" && kart(v) && kart(v.byEnv) && kart(v.byEnv[env]) ? { ...flett(Object.fromEntries(Object.entries(v).filter(([k]) => k !== "byEnv")), v.byEnv[env]), byEnv: v.byEnv } : v;
  return ut;
}

// Står verdien på stien (`fiks.integrasjon`) under miljøet (`fiks.byEnv.<miljø>.integrasjon`)? Ellers gjelder den alle
// miljøene.
export function iMiljoet(data, path, env) {
  const [del, ...rest] = path.split(".");
  return get(data, `${del}.byEnv.${env}.${rest.join(".")}`) !== undefined;
}

// Roten av repoet: der git sier. Utenfor et git-repo er det ingen config-fil å finne.
export function repoRoot(cwd = process.cwd()) {
  try {
    return execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    throw new Error(`${cwd} er ikke i et git-repo, så ${CONFIG} kan ikke finnes. Kjør fra kunderepoet`);
  }
}

// Feil i den felles delen.
export function validate(data) {
  const errors = [];
  if (data?.version !== VERSION) errors.push(`version må være ${VERSION}`);
  const neo = data?.neo ?? {};
  for (const k of ["url", "org", "mcpServer"]) if (k in neo) errors.push(`neo.${k} står rett under neo. Miljøene står under neo.byEnv.<miljø> (sandkasse og produksjon)`);
  const envs = neo.environments;
  if (!Array.isArray(envs) || !envs.length) return [...errors, "neo.environments mangler: miljøene i Neo, sandkasse og produksjon"];
  for (const env of Object.keys(neo.byEnv ?? {})) if (!envs.includes(env)) errors.push(`neo.byEnv.${env} er ikke et miljø i neo.environments`);
  for (const [del, v] of Object.entries(data ?? {})) {
    if (del === "neo" || !kart(v) || v.byEnv === undefined) continue;
    if (!kart(v.byEnv)) errors.push(`${del}.byEnv er et kart per miljø i Neo: { "sandkasse": { … } }`);
    else for (const env of Object.keys(v.byEnv)) if (!envs.includes(env)) errors.push(`${del}.byEnv.${env} er ikke et miljø i neo.environments`);
  }
  if (neo.defaultEnv && !envs.includes(neo.defaultEnv)) errors.push(`neo.defaultEnv «${neo.defaultEnv}» er ikke et miljø i neo.environments`);
  if (neo.iBruk !== undefined) {
    const kart = neo.iBruk && typeof neo.iBruk === "object" && !Array.isArray(neo.iBruk);
    if (!kart) errors.push(`neo.iBruk er et kart per slag (${SLAG.join(", ")}), hvert med en liste over typene: { "innlogging": ["ENTRA_ID"] }`);
    for (const [slag, typer] of kart ? Object.entries(neo.iBruk) : []) {
      if (!SLAG.includes(slag)) errors.push(`neo.iBruk.${slag} er ikke et slag. Slagene er ${SLAG.join(", ")}`);
      else if (!Array.isArray(typer) || typer.some((t) => typeof t !== "string")) errors.push(`neo.iBruk.${slag} er en liste over typene Neo har av slaget, for eksempel ["ENTRA_ID"]`);
    }
  }
  return errors;
}

// Fila, lest og sjekket, slik den gjelder for miljøet (standard: neo.defaultEnv). `raw` er fila slik den står. Feiler
// med det som er galt, og hva som retter det.
export function load(cwd = process.cwd(), { miljo: wanted } = {}) {
  const root = repoRoot(cwd);
  const path = join(root, CONFIG);
  if (!existsSync(path)) throw new Error(`Fant ikke ${CONFIG} i ${root}. /forvaltning:start lager den`);
  let data;
  try {
    data = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new Error(`${CONFIG} er ikke gyldig JSON: ${e.message}`);
  }
  const errors = validate(data);
  if (errors.length) throw new Error(`${CONFIG}: ${errors.join("; ")}. Se /forvaltning:start`);
  const miljo = environment(data, wanted);
  return { root, path, data: forMiljo(data, miljo), raw: data, miljo };
}

// En verdi som må være satt. Feilen sier stien, og hva den er til.
export function need(data, path, what = "") {
  const v = get(data, path);
  if (blank(v)) throw new Error(`${path} mangler i ${CONFIG}${what ? `: ${what}` : ""}`);
  return v;
}

// Miljøet hos et eksternt system: --miljo, ellers <system>.miljo i config-fila. Ingen stille standard.
export function miljo(data, system, wanted, hosts) {
  const env = wanted ?? get(data, `${system}.miljo`);
  if (blank(env)) throw new Error(`Miljøet for ${system} er ikke sagt: sett ${system}.miljo i ${CONFIG} (${Object.keys(hosts).join(" eller ")}), eller bruk --miljo`);
  if (!hosts[env]) throw new Error(`${system} har ikke miljøet «${env}». Miljøene: ${Object.keys(hosts).join(", ")}`);
  return env;
}

export const environments = (data) => get(data, "neo.environments") ?? [];

// Miljøet i Neo: det som er sagt, ellers neo.defaultEnv. Et miljø som ikke står i neo.environments, er en feil.
export function environment(data, wanted) {
  const env = wanted ?? get(data, "neo.defaultEnv") ?? "sandkasse";
  if (!environments(data).includes(env)) throw new Error(`«${env}» er ikke et miljø i Neo. Miljøene: ${environments(data).join(", ") || "ingen"}`);
  return env;
}

// Neo for ett miljø. Verktøyene heter mcp__<server>__<verktøy>, og svaret sier alltid hvilket miljø det kom fra.
export function neo(data, root, wanted) {
  const miljo = environment(data, wanted);
  const mcpServer = get(data, `neo.byEnv.${miljo}.mcpServer`) ?? null;
  const url = get(data, `neo.byEnv.${miljo}.url`) ?? null;
  const webUrl = get(data, `neo.byEnv.${miljo}.webUrl`) ?? null;
  let iRepoet = false;
  try {
    iRepoet = !!mcpServer && !!JSON.parse(readFileSync(join(root, ".mcp.json"), "utf8"))?.mcpServers?.[mcpServer];
  } catch {}
  return { miljo, mcpServer, url, webUrl, verktoy: mcpServer ? `mcp__${mcpServer}__<verktøy>` : null, iRepoet };
}

// Slagene av objekter i Neo et system kan ha: integrasjoner, postbokser, innlogging og provisjonering.
export const SLAG = ["integrasjoner", "postbokser", "innlogging", "provisjonering"];

// Formatet på manifestet (`format` i neo-plugin.json) denne koden forstår. Et nyere format leses ikke.
export const FORMAT = 1;

// Oppføringene i et manifest, hver med slaget: { slag, type, klienter, verdier, hemmeligheter, oppskrift }.
export const oppforinger = (manifest) => SLAG.flatMap((slag) => (manifest?.[slag] ?? []).map((o) => ({ slag, ...o })));

// Klientene til en oppføring: identitetene den logger inn med, hver med rollen Neo har (`service`, `user`,
// `supplementary`), autentiseringen, utstederne den kan ha, og det den bærer: scopene, verdiene og hemmelighetene.
export const klientene = (oppforing) => (Array.isArray(oppforing?.klienter) ? oppforing.klienter : []);

// Scopene klientene til en integrasjonstype alltid skal ha, slik manifestet sier det. Lese-skriptene ber om dem.
export const scopene = (manifest, type) => klientene((manifest?.integrasjoner ?? []).find((o) => o.type === type)).flatMap((k) => k.scopes ?? []);

// Verdiene og hemmelighetene i et manifest, samlet fra alle nivåene, hver med hvor den står: `del` er «plugin»,
// «utsteder» eller «<slag>:<type>». Det som står på en klient, har også rollen til klienten (`rolle`).
export function flat(manifest) {
  const verdier = [];
  const hemmeligheter = [];
  const ta = (x, del, mer = {}) => {
    for (const v of x?.verdier ?? []) verdier.push({ ...v, del, ...mer });
    for (const h of x?.hemmeligheter ?? []) hemmeligheter.push({ ...h, del, ...mer });
  };
  ta(manifest, "plugin");
  ta(manifest?.utsteder, "utsteder");
  for (const o of oppforinger(manifest)) {
    ta(o, `${o.slag}:${o.type}`);
    for (const k of klientene(o)) ta(k, `${o.slag}:${o.type}`, { rolle: k.rolle, ...(k.valgfri ? { valgfriKlient: true } : {}) });
  }
  return { verdier, hemmeligheter };
}

// Manifestet til pluginen som kjører: ../../neo-plugin.json fra scripts/lib/.
export function pluginManifest(file = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "neo-plugin.json")) {
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { verdier: [] };
}

// Verdien og hvor den kom fra: «config», «plugin-standard» eller «usatt». En verdi i den felles delen slås opp som
// den står (mcpServer og url for miljøet); en verdi i pluginen slås opp under pluginens navn.
export function resolve(data, path, { manifest = pluginManifest(), env } = {}) {
  const egne = flat(manifest).verdier;
  const shared = SHARED.find((k) => k.path === path);
  const own = egne.find((k) => k.path === path);
  const key = shared ?? own;
  if (!key) throw new Error(`Ukjent verdi ${path}. Verdiene: ${[...SHARED, ...egne].map((k) => k.path).join(", ")}`);
  const full = shared ? (key.perEnv ? `neo.byEnv.${environment(data, env)}.${path}` : path) : `${manifest.plugin}.${path}`;
  const value = get(data, full);
  if (!blank(value)) return { path: full, value, source: "config" };
  if (key.fallback !== undefined) return { path: full, value: key.fallback, source: "plugin-standard" };
  return { path: full, value: undefined, source: "usatt" };
}

// Stiene løses opp, så skriptet kjører også gjennom en symlenke (som mktemp -d på macOS).
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const arg = (n) => (args.includes(n) && args[args.indexOf(n) + 1] && !args[args.indexOf(n) + 1].startsWith("--") ? args[args.indexOf(n) + 1] : undefined);
  try {
    const { root, data } = load();
    if (args.includes("--get")) {
      const key = arg("--get");
      if (!key) throw new Error("Bruk: neo-config.mjs --get <verdi> [--miljo <miljø>]");
      const r = resolve(data, key, { env: arg("--miljo") });
      if (r.source === "usatt") throw new Error(`${r.path} er ikke satt i ${CONFIG}, og pluginen har ingen standard`);
      console.log(typeof r.value === "string" ? r.value : JSON.stringify(r.value));
    } else if (args.includes("--miljo")) {
      const n = neo(data, root, arg("--miljo"));
      console.log(JSON.stringify({ miljo: n.miljo, mcpServer: n.mcpServer, url: n.url }));
    } else {
      for (const env of environments(data)) {
        const n = neo(data, root, env);
        console.log(`${env}${env === environment(data) ? " (standard)" : ""}: ${n.url ?? "ingen adresse"}, MCP-serveren ${n.mcpServer ?? "mangler"}${n.mcpServer ? (n.iRepoet ? "" : " (står ikke i .mcp.json)") : ""}`);
      }
      console.log("\nVerktøyene heter mcp__<server>__<verktøy>. Si alltid hvilket miljø svaret kom fra.");
    }
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
