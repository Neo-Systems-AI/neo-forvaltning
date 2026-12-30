// Strukturen i repoet for typen i kunde.yaml, og formen på filene repoet eier: kunde.yaml, config-fila, losning.yaml,
// hemmelighetene og oppgavene til hver integrasjon, personaene og testcasene. Det som ikke har en form, finnes ikke:
// en mappe eller fil som ikke står her, er rød, med det den er blitt til.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { dirs, entries, isMap, items, list, mdFiles, places, points, readYaml, text, yamlFiles } from "./les.mjs";
import { gyldigOrgnr } from "../shared/fnr.mjs";

export const CHECKS = [
  { name: "kunde", about: "kunde.yaml har typen, kunden, løsningseieren, forvalteren og versjonene" },
  { name: "repo", about: "Repoet har mappene typen sier, og ingen andre: konfigen i oppsett/ i roten, snapshotene per miljø, landskapet bare i felles/, og ingen oppsett/ i en løsning eller i felles/" },
  { name: "config", about: ".claude/neo.config.json er version 1 med miljøene sandkasse og produksjon, adressen, maskinklienten og hvelvet, det et system har per miljø under <system>.byEnv.<miljø>, og ingen hemmeligheter, heller ikke referanser" },
  { name: "hemmeligheter", about: "Ingen filer med hemmeligheter (.env, .keys/) er committet" },
  { name: "losning", about: "Hver løsning har losning.yaml med formål, eier, status og integrasjonene, og hva den bygger på når den er ute av utkast" },
  { name: "integrasjon", about: "Ingen hemmelighet står med verdi, og oppgavene hos kunden har hvem, om agenten eller et menneske gjør dem, det de venter på, og statusen og beviset per miljø i Neo" },
  { name: "persona", about: "Hver persona har navn og rolle, identitetene er testidentiteter eller personens egen innlogging, og ingen hemmeligheter: personen logger inn selv" },
  { name: "test", about: "Hver testcase har en beskrivelse og kravene den prøver, testplanen har et punkt per krav, og et push har det faste settet" },
  { name: "data", about: "Hver datacase har en beskrivelse og personene den bygger på, hver med rolle og fødselsnummer, og fakta fra en kilde har datoen de ble lest" },
];

export const TYPER = ["kunde", "standard"];
export const STATUS_LOSNING = ["utkast", "i-test", "i-bruk", "avviklet"];
export const STATUS_OPPGAVE = ["ikke-startet", "i-gang", "ferdig"];
// Per miljø kan et steg også stå som «gjelder-ikke», med hvorfor: steget trengs ikke i det miljøet.
export const GJELDER_IKKE = "gjelder-ikke";
export const STATUS_I_MILJO = [...STATUS_OPPGAVE, GJELDER_IKKE];
// Hvem som gjør steget: agenten (i Neo-UI, med maskinklienten eller i nettleseren) eller et menneske hos kunden.
export const GJOR = ["agent", "menneske"];
// Hvordan et steg er verifisert: agenten med et API-kall eller en plugin-kommando, agenten som leste siden i
// nettleseren, brukeren som så det i UI og svarte, eller at det ikke kan verifiseres (og hvorfor står i hva).
export const BEVIS_HVORDAN = ["api", "ui", "bruker", "kan-ikke"];
export const PERSONAER = "test/personaer";

// En nøkkel med et navn som dette er en hemmelighet. Den står aldri med verdi i en fil.
// Navn som ligner en hemmelighet, men ikke er det: prefikset repoets nøkler har i et delt hvelv.
export const NOT_SECRET = new Set(["nokkelPrefiks"]);
export const SECRET_KEY = /(passord|password|secret|hemmelig|token|apikey|api_key|privatekey|private_key|nokkel|nøkkel|^key$|keypem)/i;

// Nøklene ligger bare i hvelvet, med faste navn som pluginene bestemmer (<system>--<navn>), og config-fila sier bare
// hvilket hvelv (`hvelv`). En referanse ({ $env, kilde }) og `<system>.hemmeligheter` er den gamle formen.
export const NOKLER = "Nøklene ligger bare i hvelvet, med faste navn som pluginene bestemmer, og config-fila sier bare hvilket hvelv (hvelv). Ta den bort, og legg nøkkelen inn med /forvaltning:nokler";

// Det som er blitt til noe annet. Står det igjen, sier sjekken hva det er blitt.
const GAMMELT = {
  "repo.yaml": "Fila heter kunde.yaml, med type (kunde eller standard). Gi den nytt navn til kunde.yaml, og legg til type",
  state: "Id-ene per miljø finnes ikke lenger: Neo skriver filene med nøkler (forvaltning 0.2.0). Ta bort state/",
  "profil.yaml": "profil.yaml har ingen form i Neo ennå. Ta den bort",
  virksomheten: "Det som gjelder hele kunden, står i felles/kilder/ og felles/forstaelse/. Flytt innholdet dit, og ta bort mappa",
  organisasjon: "Det som er felles, står i felles/ (felles/krav/, felles/design/), og konfigen i oppsett/. Flytt innholdet dit, og ta bort mappa",
  "oppsett/manuelt": "Det som gjøres for hånd, står i kravet det gjelder (blir: { steg, hvorfor }), og ikke-med.md i snapshotet viser hva Neo ikke skriver som fil. Flytt hver beskrivelse til kravet, og ta bort mappa",
};
const NUMMERERT = { "1-kilder": "kilder", "2-forstaelse": "forstaelse", "3-krav": "krav", "4-design": "design", "5-oppsett": "oppsett", "6-test": "test" };
const LEDD = ["kilder", "forstaelse", "krav", "design", "data"];
// Testdataene: kommunens verden i felles/data/, og datakartet, casene og dokumentene i en løsning.
const DATA_FELLES = ["README.md", "kilder.yaml", "verden"];
const DATA_LOSNING = ["README.md", "datakart.md", "caser", "dokumenter"];
// Mappene på roten. Det som starter med punktum (.claude, .github), og filene på roten, står utenfor.
export const ROTEN = ["felles", "losninger", "integrasjoner", "test", "oppsett", "snapshots", "reports"];
// Et push i en løsning: én endring med ett formål, i push/<navn>/ med det faste settet. Rundene står i resultater.md.
export const PUSH_FILER = ["resultater.md", "funnliste.md", "overlevering.md", "bevis"];
// Bevisene fra rundene: skjermbilder, opptak (GIF) og logger.
export const BEVIS = /\.(png|jpe?g|gif|webp|json|txt)$/i;
const NAVN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const EGEN_OPPSETT = "Konfigen står i oppsett/ i roten, slik Neo eksporterer den, og kravene peker på fila der (blir: fil: oppsett/…). En løsning og felles/ har ingen egen oppsett/. Flytt filene til oppsett/ i roten, og rett blir i kravene";

// kunde.yaml: typen, kunden (eieren av oppsettet), løsningseieren (`losningseier`, kan stå tom), forvalteren og
// versjonene repoet er
// laget for.
export function readKunde(root) {
  const file = "kunde.yaml";
  const f = [];
  if (!existsSync(join(root, file))) return { type: undefined, findings: [{ check: "kunde", file, message: "Mangler. kunde.yaml sier hva repoet er (kunde eller standard), hvem det er for, hvem som eier valgene om løsningene (losningseier), og hvem som forvalter. Kjør /forvaltning:start, eller kopier den fra neo-forvaltning-mal og fyll den ut" }] };
  const y = readYaml(root, file, "kunde", f);
  if (y === undefined) return { type: undefined, findings: f };
  if (!isMap(y)) return { type: undefined, findings: [{ check: "kunde", file, message: "kunde.yaml er tom eller ikke et kart. Kopier den fra neo-forvaltning-mal og fyll den ut" }] };
  if (!TYPER.includes(y.type)) f.push({ check: "kunde", file, message: `type må være ${TYPER.join(" eller ")}. Sett type: kunde for én kommune eller virksomhet, type: standard for standardløsninger` });
  // Feltet het `godkjenner` før. Det gamle navnet godtas ikke.
  if (y.godkjenner !== undefined) f.push({ check: "kunde", file, message: "godkjenner heter losningseier: den som eier valgene om løsningene. Gi feltet det nye navnet, eller ta inn malen med /forvaltning:oppdater" });
  for (const k of ["kunde", "losningseier", "forvalter"]) {
    if (!isMap(y[k])) f.push({ check: "kunde", file, message: `${k} mangler. Legg det inn i kunde.yaml, slik malen viser` });
    // `losningseier` er den som eier valgene om løsningene hos kunden. Feltet kan stå tomt.
    else if (k !== "losningseier" && !text(y[k].navn)) f.push({ check: "kunde", level: "warn", file, message: `${k}.navn er ikke fylt ut` });
  }
  if (!isMap(y.verktoy) || !text(String(y.verktoy.mal ?? "")) || !text(String(y.verktoy.forvaltning ?? ""))) f.push({ check: "kunde", file, message: "verktoy mangler: versjonene av malen og forvaltning repoet er laget for. Legg inn verktoy: { mal: <VERSION i malen>, forvaltning: <versjonen av pluginen> }" });
  return { type: TYPER.includes(y.type) ? y.type : undefined, data: y, findings: f };
}

// Mappene typen sier, og ingen andre.
export function checkLayout(root, type, envs = []) {
  const f = [];
  const red = (file, message) => f.push({ check: "repo", file, message });
  for (const [p, why] of Object.entries(GAMMELT)) if (existsSync(join(root, p))) red(p, why);
  for (const n of dirs(root, ".")) {
    if (n.startsWith(".") || ROTEN.includes(n) || n in GAMMELT) continue;
    red(n, `En mappe på roten er en av ${ROTEN.join(", ")}. Det som ikke har en form, finnes ikke. Flytt innholdet dit det hører hjemme etter README.md i mappene, og ta bort mappa`);
  }
  for (const n of entries(root, "snapshots")) {
    if (n === "README.md" || n.startsWith(".")) continue;
    if (!dirs(root, "snapshots").includes(n)) red(`snapshots/${n}`, "snapshots/ har én mappe per miljø, med filene Neo eksporterte. Ta bort fila, og ta et nytt snapshot med /forvaltning:snapshot");
    else if (envs.length && !envs.includes(n)) red(`snapshots/${n}`, `${n} er ikke et miljø i neo.environments (${envs.join(", ")}). Ta bort mappa, eller rett navnet til miljøet`);
  }
  for (const p of places(root)) {
    const allowed = new Set(["README.md", ...(p.felles ? ["landskapet"] : ["losning.yaml", "test", "push"]), ...LEDD]);
    for (const n of entries(root, p.dir)) {
      if (allowed.has(n) || n.startsWith(".")) continue;
      const rel = `${p.dir}/${n}`;
      if (NUMMERERT[n]) red(rel, `Mappene har navn, ikke tall: ${n} heter ${NUMMERERT[n]}. Gi mappa nytt navn`);
      else if (n === "spor.yaml") red(rel, "Hva hvert krav ble, står i kravet selv (blir). Det finnes ingen sporingsfil. Flytt hver rad til blir i kravet den gjelder, og ta bort fila");
      else if (n === "oppsett") red(rel, EGEN_OPPSETT);
      else if (n === "landskapet") red(rel, "Landskapet står bare i felles/landskapet/: det gjelder hele repoet, og en løsning bygger på vurderingen der. Flytt filene dit, og ta bort mappa");
      else red(rel, `${p.felles ? "felles/" : "En løsning"} har ${[...allowed].sort().join(", ")}. Det som ikke har en form, finnes ikke. Flytt innholdet inn i en av dem etter README.md i mappene, og ta bort ${rel.split("/").pop()}`);
    }
    const dataAllowed = p.felles ? DATA_FELLES : DATA_LOSNING;
    for (const n of entries(root, `${p.dir}/data`)) {
      if (dataAllowed.includes(n) || n.startsWith(".")) continue;
      red(`${p.dir}/data/${n}`, `data/ i ${p.felles ? "felles/" : "en løsning"} har ${dataAllowed.join(", ")}. Det som ikke har en form, finnes ikke. Flytt innholdet inn i en av dem etter README.md i mappa, og ta bort resten`);
    }
    if (!p.felles) {
      for (const n of entries(root, `${p.dir}/test`)) {
        if (["testcaser", "testplan.md", "README.md"].includes(n) || n.startsWith(".")) continue;
        if (n === "runder") red(`${p.dir}/test/runder`, "Rundene står i push-mappa, som seksjoner i push/<navn>/resultater.md, og funnene i funnliste.md der. Flytt hver runde inn som en seksjon med konfigversjonen øverst, og ta bort test/runder/");
        else red(`${p.dir}/test/${n}`, "test/ i en løsning har testcaser/ og testplan.md. Rundene står i push/<navn>/. Det som ikke har en form, finnes ikke. Flytt innholdet inn i en av dem, og ta bort resten");
      }
      for (const n of entries(root, `${p.dir}/push`)) {
        if (n === "README.md" || n.startsWith(".")) continue;
        const rel = `${p.dir}/push/${n}`;
        if (!dirs(root, `${p.dir}/push`).includes(n)) { red(rel, "push/ har én mappe per push, med navnet på endringen. Flytt fila inn i push-mappa den hører til"); continue; }
        if (!NAVN.test(n)) red(rel, "Navnet på et push har små bokstaver, tall og bindestrek. Gi mappa nytt navn");
        for (const m of entries(root, rel)) {
          if (PUSH_FILER.includes(m) || m.startsWith(".")) continue;
          red(`${rel}/${m}`, `Et push har ${PUSH_FILER.join(", ")}, og ingenting annet. En runde er en seksjon i resultater.md, ikke en egen fil. Flytt innholdet inn i en av dem, og ta bort ${m}`);
        }
        for (const m of entries(root, `${rel}/bevis`)) {
          if (m.startsWith(".") || BEVIS.test(m)) continue;
          red(`${rel}/bevis/${m}`, "bevis/ har skjermbilder, opptak og logger (png, jpg, gif, webp, json, txt), uten mapper. Ta bort fila, eller lagre beviset i en av formene");
        }
      }
    }
  }
  for (const s of dirs(root, "integrasjoner")) {
    for (const n of entries(root, `integrasjoner/${s}`)) {
      const rel = `integrasjoner/${s}/${n}`;
      if (["hos-kunden.md", "README.md"].includes(n) || n.startsWith(".")) continue;
      if (n === "neo.yaml" || n === "miljoer") red(rel, `${n} har ingen form i Neo ennå. Ta den bort`);
      else if (n === "hemmeligheter.yaml") red(rel, NOKLER);
      else if (!dirs(root, `integrasjoner/${s}`).includes(n)) red(rel, "En integrasjon har hos-kunden.md, og artefaktene systemet trenger i en egen mappe. Flytt fila inn i en mappe under integrasjonen");
    }
  }
  return f;
}

// Config-fila pluginene leser: version 1, miljøene i Neo (sandkasse og produksjon) med MCP-serveren og adressen per
// miljø under neo.byEnv, og hvelvet nøklene ligger i. Aldri en hemmelighet, heller ikke en referanse til en.
export const MILJOER = ["sandkasse", "produksjon"];
export function readConfig(root) {
  const file = ".claude/neo.config.json";
  if (!existsSync(join(root, file))) return { envs: [], findings: [{ check: "config", file, message: "Mangler. Pluginene leser den. Kjør /forvaltning:start, eller kopier den fra neo-forvaltning-mal" }] };
  let data;
  try {
    data = JSON.parse(readFileSync(join(root, file), "utf8"));
  } catch (e) {
    return { envs: [], findings: [{ check: "config", file, message: `Ikke gyldig JSON: ${e.message}. Rett fila der feilen sier` }] };
  }
  const f = [];
  if (data.version !== 1) f.push({ check: "config", file, message: `version må være 1${data.version === 2 ? ": versjon 2 hadde ett miljø (neo.url, neo.org, neo.mcpServer). Nå er det sandkasse og produksjon under neo.byEnv" : ""}. Sett version: 1, i formen malen har` });
  const neo = isMap(data.neo) ? data.neo : {};
  const old = ["url", "org", "mcpServer"].filter((k) => k in neo);
  if (old.length) f.push({ check: "config", file, message: `${old.map((k) => `neo.${k}`).join(", ")} står rett under neo. Miljøene står under neo.byEnv.<miljø> med mcpServer og url, og org-en er miljøet. Flytt dem dit, slik malen viser` });
  const envs = Array.isArray(neo.environments) ? neo.environments.map(String) : [];
  if (!envs.length) f.push({ check: "config", file, message: `neo.environments mangler. Legg inn "environments": ["${MILJOER.join('", "')}"] under neo` });
  else for (const e of MILJOER) if (!envs.includes(e)) f.push({ check: "config", file, message: `neo.environments har ikke ${e}. Miljøene er ${MILJOER.join(" og ")}: legg det til` });
  if (neo.defaultEnv !== undefined && !envs.includes(neo.defaultEnv)) f.push({ check: "config", file, message: `neo.defaultEnv «${neo.defaultEnv}» er ikke et miljø i neo.environments. Sett den til sandkasse` });
  for (const env of Object.keys(isMap(neo.byEnv) ? neo.byEnv : {})) if (!envs.includes(env)) f.push({ check: "config", file, message: `neo.byEnv.${env} er ikke et miljø i neo.environments. Ta den bort, eller legg miljøet til i neo.environments` });
  for (const env of envs) {
    const v = isMap(neo.byEnv?.[env]) ? neo.byEnv[env] : {};
    if (!/^https:\/\/[^<>\s]+$/.test(String(v.url ?? ""))) f.push({ check: "config", level: "warn", file, message: `Adressen til Neo for ${env} er ikke fylt ut (neo.byEnv.${env}.url)` });
    if (v.apiClient !== undefined && !/^[^<>\s]+$/.test(String(v.apiClient?.clientId ?? ""))) f.push({ check: "config", level: "warn", file, message: `Maskinklienten for ${env} er ikke fylt ut (neo.byEnv.${env}.apiClient). Skriptene i forvaltning trenger den` });
    if (isMap(v.apiClient) && "clientSecret" in v.apiClient) f.push({ check: "config", file, message: `neo.byEnv.${env}.apiClient.clientSecret: ${NOKLER} (neo--${env}-klient)` });
  }
  for (const [del, v] of Object.entries(data)) {
    if (del === "neo" || !isMap(v) || v.byEnv === undefined) continue;
    if (!isMap(v.byEnv)) f.push({ check: "config", file, message: `${del}.byEnv er et kart per miljø i Neo, med det ${del} har i miljøet: { "sandkasse": { … } }. Rett formen` });
    else for (const env of Object.keys(v.byEnv)) if (!envs.includes(env)) f.push({ check: "config", file, message: `${del}.byEnv.${env} er ikke et miljø i neo.environments. Miljøene er ${envs.join(" og ") || MILJOER.join(" og ")}: rett navnet` });
  }
  if (data.hvelv === undefined || /<[^>]*>/.test(String(data.hvelv))) f.push({ check: "config", level: "warn", file, message: "Hvelvet er ikke fylt ut (hvelv): navnet på Key Vault-hvelvet nøklene ligger i" });
  else if (typeof data.hvelv !== "string" || !/^[A-Za-z0-9-]{3,24}$/.test(data.hvelv)) f.push({ check: "config", file, message: `hvelv er navnet på et Key Vault-hvelv (3–24 tegn: bokstaver, tall og bindestrek), ikke ${JSON.stringify(data.hvelv)}` });
  if (data.nokkelPrefiks !== undefined && (typeof data.nokkelPrefiks !== "string" || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(data.nokkelPrefiks))) f.push({ check: "config", file, message: `nokkelPrefiks er et kort navn for repoet i et delt hvelv (små bokstaver, tall og bindestrek), ikke ${JSON.stringify(data.nokkelPrefiks)}` });
  const walk = (x, path) => {
    if (!x || typeof x !== "object") return;
    if (!Array.isArray(x) && ("$env" in x || "kilde" in x)) {
      if (!path.endsWith(".clientSecret")) f.push({ check: "config", file, message: `${path} er en referanse. ${NOKLER}` });
      return;
    }
    for (const [k, v] of Object.entries(x)) {
      const p = path ? `${path}.${k}` : k;
      if (k === "hemmeligheter") {
        f.push({ check: "config", file, message: `${p}: ${NOKLER}` });
        continue;
      }
      if (SECRET_KEY.test(k) && v != null && typeof v !== "object" && !/Dir$|File$/i.test(k) && !NOT_SECRET.has(p)) f.push({ check: "config", file, message: `${p} står med verdi. Config-fila har ingen hemmeligheter` });
      walk(v, p);
    }
  };
  walk(data, "");
  return { data, envs, findings: f };
}

// Filer med hemmeligheter (.env, .keys/) blant filene git følger. Ingen skript lager dem, men en person kan; i CI er
// det det som er committet, og lokalt er en slik fil ikke et funn før den legges til.
export function checkCommitted(root) {
  let files = [];
  try {
    files = execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split("\n").filter(Boolean);
  } catch {
    return [];
  }
  return files
    .filter((p) => /(^|\/)(\.env(\.[^/]*)?|\.keys\/.*)$/.test(p) && !p.endsWith(".example"))
    .map((p) => ({ check: "hemmeligheter", file: p, message: "Hemmeligheter er committet. Fjern fila fra git (git rm --cached), og be eieren bytte verdiene: de er ikke hemmelige lenger. Legg de nye inn med /forvaltning:nokler" }));
}

// En nøkkel som ser ut som en hemmelighet, står aldri med verdi.
export function secretValues(data, path = "") {
  const out = [];
  if (isMap(data) || Array.isArray(data)) {
    for (const [k, v] of Object.entries(data)) {
      const p = path ? `${path}.${k}` : k;
      if (SECRET_KEY.test(k) && v != null && typeof v !== "object" && !NOT_SECRET.has(p)) out.push(p);
      else out.push(...secretValues(v, p));
    }
  }
  return out;
}
const noSecrets = (data, check, file, f) => {
  for (const p of secretValues(data)) f.push({ check, file, message: `${p} står med verdi. En hemmelighet står aldri i repoet. Ta verdien ut, be eieren bytte den (den er ikke hemmelig lenger), og legg den nye inn i hvelvet med /forvaltning:nokler` });
};

export function solutionStatus(root, navn) {
  try {
    const y = readYaml(root, `losninger/${navn}/losning.yaml`, "losning", []);
    return isMap(y) ? y.status : undefined;
  } catch {
    return undefined;
  }
}

export function checkLosninger(root) {
  const f = [];
  const systems = new Set(dirs(root, "integrasjoner"));
  for (const s of dirs(root, "losninger")) {
    const file = `losninger/${s}/losning.yaml`;
    if (!existsSync(join(root, file))) {
      f.push({ check: "losning", file: `losninger/${s}`, message: "losning.yaml mangler: formålet, eieren, statusen, integrasjonene og hva den bygger på. Løypa i pluginen solution lager den; formen står i losninger/README.md" });
      continue;
    }
    const y = readYaml(root, file, "losning", f);
    if (y === undefined) continue;
    if (!isMap(y)) {
      f.push({ check: "losning", file, message: "Fila er tom eller ikke et kart. Fyll den ut etter losninger/README.md" });
      continue;
    }
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s)) f.push({ check: "losning", file: `losninger/${s}`, message: "Navnet på løsningen har små bokstaver, tall og bindestrek" });
    for (const k of ["formal", "eier"]) if (!text(y[k])) f.push({ check: "losning", file, message: `${k} mangler. Legg det inn i losning.yaml` });
    if (!STATUS_LOSNING.includes(y.status)) f.push({ check: "losning", file, message: `status må være ${STATUS_LOSNING.join(", ")}. Sett den som gjelder` });
    if (!Array.isArray(y.integrasjoner)) f.push({ check: "losning", file, message: "integrasjoner må være en liste. Skriv systemene løsningen bruker, eller integrasjoner: [] når den ikke bruker noen" });
    else for (const i of y.integrasjoner) if (!systems.has(String(i))) f.push({ check: "losning", level: "warn", file, message: `Integrasjonen ${i} står ikke i integrasjoner/` });
    // Hva løsningen bygger på, avgjøres i designet, så det kreves først når løsningen er ute av utkast. En løsning som
    // bygger på en standard, er en full kopi: Neo krever hele fila.
    const b = y["bygger-pa"];
    const valid = b === "egen" || (isMap(b) && text(b.standard) && text(String(b.versjon ?? "")));
    if (!valid && !(y.status === "utkast" && b == null)) f.push({ check: "losning", file, message: `bygger-pa må være «egen», eller { standard: <navn>, versjon: <versjon> }${y.status === "utkast" ? "" : ", når løsningen er ute av utkast"}. Sett bygger-pa i losning.yaml` });
  }
  return f;
}

// Oppgavene hos kunden, fra integrasjoner/<system>/hos-kunden.md.
export function tasks(root) {
  const out = [];
  for (const system of dirs(root, "integrasjoner")) {
    const file = `integrasjoner/${system}/hos-kunden.md`;
    if (!existsSync(join(root, file))) continue;
    for (const it of items(readFileSync(join(root, file), "utf8"))) out.push({ ...it, system, file, ref: `${system}/${it.id}`, etter: list(it.fields.etter).map(String).map((e) => (e.includes("/") ? e : `${system}/${e}`)) });
  }
  return out;
}

// Statusen og beviset til et steg i ett miljø i Neo. Et steg står én gang, med `miljo: { <miljø>: { status, bevis } }`;
// et miljø som ikke står der, er ikke startet, og et steg uten `miljo` er ikke startet noe sted. Den gamle formen har
// `status` eller `bevis` rett på steget, uten miljø: den leses som den står, for miljøet det spørres om, og `utenMiljo`
// sier at steget ikke sier hvilket miljø det gjelder.
const gammelForm = (fields) => fields?.miljo === undefined && (fields?.status !== undefined || fields?.bevis !== undefined);
//
// Med `org`, organisasjonen i Neo det måles mot, gjelder et bevis bare når det ble ført i den (`bevis.org`). Ellers er
// steget uten bevis, og `utgatt` sier hvorfor. `org: null` er en organisasjon som ikke er lest: da gjelder ingen bevis.
export function iMiljo(fields, env, org) {
  const gammel = gammelForm(fields);
  const m = gammel ? fields : isMap(fields?.miljo?.[env]) ? fields.miljo[env] : {};
  const utgatt = org === undefined || m.bevis == null || (org && isMap(m.bevis) && m.bevis.org === org) ? null : org === null ? "organisasjonen i Neo er ikke lest, så beviset kan ikke holdes mot den" : (!isMap(m.bevis) || m.bevis.org == null ? "det sier ikke hvilken organisasjon i Neo det ble ført i (org)" : "det ble ført i en annen organisasjon i Neo, eller før sandkassen ble laget på nytt");
  return {
    status: gammel ? m.status : (m.status ?? "ikke-startet"),
    ...(m.bevis != null && !utgatt ? { bevis: m.bevis } : {}),
    ...(utgatt ? { utgatt } : {}),
    ...(gammel ? { utenMiljo: true } : text(m.hvorfor) ? { hvorfor: m.hvorfor } : {}),
  };
}
// Et steg som er ferdig i miljøet, eller som ikke gjelder der, holder ikke noe annet tilbake.
export const unnagjort = (status) => status === "ferdig" || status === GJELDER_IKKE;

// Statusen og beviset per miljø på et steg (`miljo: { <miljø>: { status, bevis } }`), slik oppgavene hos kunden og
// stegene på kravene har dem. Gir meldingene uten id-en foran: { text, warn }.
export function checkMiljo(miljo, miljoer = MILJOER, { verifiser = VERIFISER } = {}) {
  const out = [];
  for (const [env, m] of Object.entries(miljo)) {
    const hvor = `, miljo.${env}`;
    if (!miljoer.includes(env)) out.push({ text: `: ${env} er ikke et miljø i Neo (${miljoer.join(", ")}). Rett navnet under miljo` });
    if (!isMap(m)) {
      out.push({ text: `${hvor} er et kart: { status, bevis }` });
      continue;
    }
    if (!STATUS_I_MILJO.includes(m.status)) out.push({ text: `${hvor}: status må være ${STATUS_I_MILJO.join(", ")}. Sett den som gjelder` });
    if (m.status === GJELDER_IKKE && !text(m.hvorfor)) out.push({ text: `${hvor}: gjelder-ikke trenger hvorfor: grunnen til at steget ikke trengs i ${env}` });
    for (const b of checkBevis(m.bevis, m.status, { verifiser })) out.push({ ...(b.warn ? { warn: true } : {}), text: `${hvor}: ${b.text}` });
  }
  return out;
}

export function checkIntegrasjoner(root, envs = []) {
  const f = [];
  const miljoer = envs.length ? envs : MILJOER;
  for (const system of dirs(root, "integrasjoner")) {
    for (const rel of yamlFiles(root, `integrasjoner/${system}`).filter((x) => x !== `integrasjoner/${system}/hemmeligheter.yaml`)) {
      const y = readYaml(root, rel, "integrasjon", f);
      if (y !== undefined) noSecrets(y, "integrasjon", rel, f);
    }
  }
  const all = tasks(root);
  const refs = new Set();
  const utenMiljo = new Map();
  for (const t of all) {
    const at = { check: "integrasjon", file: t.file, line: t.line };
    if (t.error) {
      f.push({ ...at, message: `${t.id}: yaml-blokken kan ikke leses (${t.error}). Rett YAML-en der feilen sier` });
      continue;
    }
    if (refs.has(t.ref)) f.push({ ...at, message: `Id-en ${t.id} er brukt før i ${t.file}. Gi denne en ny id` });
    refs.add(t.ref);
    const bevis = (b, status, hvor = "") => f.push(...checkBevis(b, status).map((message) => ({ ...at, ...(message.warn ? { level: "warn" } : {}), message: `${t.id}${hvor}: ${message.text}` })));
    if (gammelForm(t.fields)) {
      // Den gamle formen: statusen og beviset står på steget, uten miljø. Den leses i en overgang, og er gul.
      if (!STATUS_OPPGAVE.includes(t.fields.status)) f.push({ ...at, message: `${t.id}: status må være ${STATUS_OPPGAVE.join(", ")}. Sett den som gjelder` });
      bevis(t.fields.bevis, t.fields.status);
      if (!utenMiljo.has(t.file)) utenMiljo.set(t.file, t.line);
    } else if (t.fields.miljo === undefined) {
      // Ikke startet i noe miljø.
    } else if (!isMap(t.fields.miljo)) f.push({ ...at, message: `${t.id}: miljo er et kart per miljø i Neo: { sandkasse: { status: ferdig, bevis: { … } }, produksjon: { status: ikke-startet } }` });
    else {
      for (const k of ["status", "bevis"]) if (t.fields[k] !== undefined) f.push({ ...at, message: `${t.id}: ${k} står både på steget og under miljo. Flytt ${k} under miljøet det gjelder (miljo.<miljø>.${k}), og ta det bort fra steget` });
      for (const m of checkMiljo(t.fields.miljo, miljoer)) f.push({ ...at, ...(m.warn ? { level: "warn" } : {}), message: `${t.id}${m.text}` });
    }
    if (!text(t.fields.hvem)) f.push({ ...at, message: `${t.id}: hvem mangler. Skriv rollen hos kunden som gjør det` });
    if (t.fields.gjor == null) f.push({ ...at, level: "warn", message: `${t.id}: gjor mangler. Sett gjor: agent eller gjor: menneske; lista hos kunden viser bare menneskestegene` });
    else if (!GJOR.includes(t.fields.gjor)) f.push({ ...at, message: `${t.id}: gjor må være ${GJOR.join(" eller ")}. Sett den som gjelder` });
  }
  for (const [file, line] of utenMiljo) f.push({ check: "integrasjon", level: "warn", file, line, message: `Stegene sier ikke hvilket miljø i Neo statusen og beviset gjelder. Integrasjonene er per miljø: flytt status og bevis på hvert steg under miljo.<miljø> (miljo: { sandkasse: { status, bevis }, produksjon: { status } }), slik integrasjoner/README.md viser. Til da leses statusen som den står, i begge miljøene` });
  for (const t of all) for (const e of t.etter) if (!refs.has(e)) f.push({ check: "integrasjon", file: t.file, line: t.line, message: `${t.id}: venter på ${e}, som ikke finnes. Rett id-en i etter, eller ta den bort` });
  return f;
}

// Beviset på en oppgave hos kunden: når den ble verifisert, hvordan, og hva som ble sjekket. En oppgave står ikke som
// ferdig uten det; et steg som ikke kan verifiseres, sier det med hvordan: kan-ikke.
// Nøklene etablert.mjs i pluginen forvaltning gir radene sine: `<slag>:<navn>`. `malt` er det skriptet måler selv,
// `ulest` det som ikke kan måles, der et bevis står inn (`dekker`): kartkildene en flyt regner ut mens den kjører.
// Nøkkelen i beviset slutter med fingeravtrykket av fila, så beviset ikke gjelder etter at fila er endret.
export const RADER = { malt: ["integrasjon", "strom", "flyt", "kartkilde", "evne", "veiviser"], ulest: ["kartkilder"] };
const AVTRYKK = /@[0-9a-f]{12}$/;
const slaget = (v) => (typeof v === "string" ? /^([a-z]+):\S/.exec(v)?.[1] : undefined);
// En nøkkel et bevis dekker: et av slagene som ikke kan måles, med fingeravtrykket av fila.
export const dekkerNokkel = (v) => RADER.ulest.includes(slaget(v)) && AVTRYKK.test(v);
// En nøkkel et steg kan følge: en rad etablert.mjs har, uten fingeravtrykk.
export const folgerNokkel = (v) => [...RADER.malt, ...RADER.ulest].includes(slaget(v)) && !AVTRYKK.test(v);
const VERIFISER = "Verifiser steget slik oppskriften sier";

export function checkBevis(bevis, status, { verifiser = VERIFISER } = {}) {
  const out = [];
  if (bevis == null) {
    if (status === "ferdig") out.push({ warn: true, text: `ferdig uten bevis. ${verifiser}, og før bevis: { dato, hvordan, hva, org }` });
    return out;
  }
  if (!isMap(bevis)) return [{ text: "bevis er et kart: { dato: ÅÅÅÅ-MM-DD, hvordan, hva, org }" }];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(bevis.dato instanceof Date ? bevis.dato.toISOString().slice(0, 10) : bevis.dato ?? ""))) out.push({ text: "bevis.dato er datoen steget ble verifisert, ÅÅÅÅ-MM-DD" });
  if (!BEVIS_HVORDAN.includes(bevis.hvordan)) out.push({ text: `bevis.hvordan må være ${BEVIS_HVORDAN.join(", ")}` });
  if (!text(bevis.hva)) out.push({ text: "bevis.hva mangler: hva som ble sjekket, og svaret. Med hvordan: kan-ikke, hvorfor det ikke kan verifiseres" });
  if (bevis.verdier !== undefined && (!Array.isArray(bevis.verdier) || bevis.verdier.some((v) => !text(v)))) out.push({ text: "bevis.verdier er en liste over stiene i config-fila som ble lest tilbake fra systemet i dette steget, med fingeravtrykket av verdien, for eksempel [fiks.integrasjon@3f2a9c41d07b]. integrasjoner.mjs i pluginen forvaltning skriver ut verdien" });
  if (bevis.org == null) out.push({ warn: true, text: "beviset mangler org, organisasjonen i Neo det ble ført i, og gjelder ikke uten. etablert.mjs i pluginen forvaltning skriver ut verdien" });
  else if (!(typeof bevis.org === "string" && /^[^\s/]+(\/[^\s/]+)?$/.test(bevis.org))) out.push({ text: "bevis.org er organisasjonen i Neo beviset ble ført i, slik etablert.mjs i pluginen forvaltning skriver den: id-en, og for en sandkasse kloningen den er laget av (<id>/<kloning>)" });
  if (bevis.dekker !== undefined) {
    const feil = !Array.isArray(bevis.dekker) || !bevis.dekker.length ? [null] : bevis.dekker.filter((v) => !dekkerNokkel(v));
    if (feil.length) out.push({ text: `bevis.dekker er en liste over nøklene beviset dekker: det som ikke kan måles, skrevet nøyaktig slik etablert.mjs i pluginen forvaltning viser dem (${RADER.ulest.map((n) => `${n}:<fil>@<fingeravtrykket>`).join(", ")}). Fingeravtrykket er tolv tegn, og gjør at beviset ikke gjelder etter at fila er endret. Det skriptet måler selv (${RADER.malt.join(", ")}), trenger ikke et bevis: ta det bort${feil[0] === null ? "" : `. Rett ${feil.map((v) => JSON.stringify(v)).join(", ")}`}` });
  }
  return out;
}

// Systemene en persona kan ha en identitet i. En annen nøkkel er gul: kanskje en skrivefeil.
export const IDENTITETER = ["neo", "idporten", "altinn", "ansattporten", "samarbeidsportalen", "fiks-forvaltning", "altinn-studio", "entra", "documaster", "tenor"];
// Hvordan identiteten logger inn: personens egen innlogging (en ekte identitet: ingen fødselsnummer i fila), eller
// TestID i ID-porten test som en syntetisk person.
export const INNLOGGING = ["egen", "testid"];

// Et syntetisk fødselsnummer: måneden er lagt til 80 (Tenor). Måneden lagt til 40 er et H-nummer, som er en ekte
// person. Et ekte fødselsnummer står aldri i repoet.
export const syntetiskFnr = (fnr) => {
  const s = String(fnr);
  if (!/^\d{11}$/.test(s)) return false;
  const m = Number(s.slice(2, 4));
  return m >= 81 && m <= 92;
};
const plassholder = (v) => typeof v === "string" && /^<[^>]*>$/.test(v.trim());

export function checkIdentiteter(y, rel) {
  const f = [];
  const id = y.identiteter;
  if (id == null) return f;
  if (!isMap(id)) return [{ check: "persona", file: rel, message: "identiteter er et kart: ett system per nøkkel, med identiteten der. Se test/personaer/README.md" }];
  for (const [sys, v] of Object.entries(id)) {
    const at = `identiteter.${sys}`;
    if (!IDENTITETER.includes(sys)) f.push({ check: "persona", level: "warn", file: rel, message: `${at}: ${sys} er ikke et system personaene kjenner (${IDENTITETER.join(", ")}). Rett navnet, eller si fra til forvalteren` });
    if (!isMap(v)) {
      f.push({ check: "persona", file: rel, message: `${at} er et kart, for eksempel { miljo: test, innlogging: testid, fnr: "<syntetisk fra Tenor>" }` });
      continue;
    }
    if (v.innlogging != null && !INNLOGGING.includes(v.innlogging)) f.push({ check: "persona", file: rel, message: `${at}.innlogging må være ${INNLOGGING.join(" eller ")}: egen er personens egen innlogging, testid er TestID som en syntetisk person` });
    if (v.fnr != null && !plassholder(v.fnr)) {
      if (v.innlogging === "egen") f.push({ check: "persona", file: rel, message: `${at}: en egen innlogging er en ekte identitet, og fødselsnummeret står ikke i repoet. Ta bort fnr, og be eieren vurdere om fila må ut av historikken` });
      else if (!syntetiskFnr(v.fnr)) f.push({ check: "persona", file: rel, message: `${at}.fnr er ikke et syntetisk fødselsnummer (måneden + 80, fra Tenor). Måneden + 40 er et H-nummer for en ekte person. Et ekte fødselsnummer står aldri i repoet: bruk en syntetisk person fra Tenor, eller innlogging: egen uten fnr` });
    }
    const org = v["handler-for"];
    if (org != null && !plassholder(org) && !gyldigOrgnr(String(org).replace(/\s/g, ""))) f.push({ check: "persona", file: rel, message: `${at}.handler-for er organisasjonsnummeret identiteten handler for: 9 sifre med gyldig kontrollsiffer` });
  }
  return f;
}

export const personas = (root) => yamlFiles(root, PERSONAER).map((rel) => ({ rel, id: rel.split("/").pop().replace(/\.ya?ml$/, "") }));

// Personaene, lest: { id, rel, data } for dem som er et kart. Til integrasjonene i forvaltning, som finner personaen som
// handler for organisasjonen en klient hører til.
export function lesPersonaer(root) {
  return personas(root).flatMap(({ rel, id }) => {
    const y = readYaml(root, rel, "persona", []);
    return isMap(y) ? [{ id, rel, data: y }] : [];
  });
}

export function checkPersonaer(root) {
  const f = [];
  for (const { rel } of personas(root)) {
    const y = readYaml(root, rel, "persona", f);
    if (y === undefined) continue;
    if (!isMap(y)) {
      f.push({ check: "persona", file: rel, message: "Fila er tom eller ikke et kart. Fyll den ut etter test/personaer/README.md" });
      continue;
    }
    for (const k of ["navn", "rolle"]) if (!text(y[k])) f.push({ check: "persona", file: rel, message: `${k} mangler. Legg det inn i personaen` });
    if (y.hemmeligheter != null) f.push({ check: "persona", file: rel, message: "hemmeligheter står ikke i en persona: personen logger inn selv, og passordet ligger der testidentiteten forvaltes. Ta bort hemmeligheter, og be eieren bytte verdier som har stått her" });
    else noSecrets(y, "persona", rel, f);
    f.push(...checkIdentiteter(y, rel));
  }
  return f;
}

// Testcasene i hver løsning (test/testcaser/), og testene i test/ som går gjennom flere løsninger.
export function checkTester(root, kravIder) {
  const f = [];
  const known = new Set(personas(root).map((p) => p.id));
  const sols = new Set(dirs(root, "losninger"));
  const files = [...dirs(root, "losninger").flatMap((s) => yamlFiles(root, `losninger/${s}/test/testcaser`)), ...yamlFiles(root, "test").filter((x) => !x.startsWith(`${PERSONAER}/`))];
  for (const rel of files) {
    const y = readYaml(root, rel, "test", f);
    if (y === undefined) continue;
    if (!isMap(y)) {
      f.push({ check: "test", file: rel, message: "Fila er tom eller ikke et kart. Fyll den ut etter test/README.md" });
      continue;
    }
    if (!text(y.beskrivelse)) f.push({ check: "test", file: rel, message: "beskrivelse mangler. Skriv hva testcasen prøver" });
    if (!isMap(y.forventet)) f.push({ check: "test", file: rel, message: "forventet mangler: det oppsettet skal gjøre med saken. Legg inn forventet med kravene testcasen prøver (forventet: { krav: [<id>] })" });
    else {
      const ids = list(y.forventet.krav).map(String);
      if (!ids.length) f.push({ check: "test", file: rel, message: "forventet.krav mangler: kravene testcasen prøver. Legg inn id-ene (forventet: { krav: [<id>] })" });
      for (const id of ids) if (!kravIder.has(id)) f.push({ check: "test", file: rel, message: `Kravet ${id} finnes ikke i noen krav/. Rett id-en, eller skriv kravet` });
    }
    for (const p of list(y.persona).map(String)) if (!known.has(p)) f.push({ check: "test", level: "warn", file: rel, message: `Personaen ${p} finnes ikke (${PERSONAER}/${p}.yaml)` });
    if (y.data !== undefined) {
      const sol = rel.match(/^losninger\/([^/]+)\//)?.[1];
      const caseFile = sol && `losninger/${sol}/data/caser/${String(y.data)}.yaml`;
      if (!sol) f.push({ check: "test", file: rel, message: "data peker til en datacase i en løsning. En test i test/ har ingen data; ta bort data, eller flytt testen til løsningens test/testcaser/" });
      else if (!existsSync(join(root, caseFile))) f.push({ check: "test", file: rel, message: `Datacasen ${String(y.data)} finnes ikke (${caseFile}). Rett navnet i data, eller lag datacasen` });
    }
    if (rel.startsWith("test/")) {
      const ls = list(y.losninger).map(String);
      if (ls.length < 2) f.push({ check: "test", file: rel, message: "En test i test/ går gjennom flere løsninger: losninger må ha minst to. Flytt en test for én løsning til løsningens test/testcaser/" });
      for (const l of ls) if (!sols.has(l)) f.push({ check: "test", file: rel, message: `Løsningen ${l} finnes ikke i losninger/. Rett navnet i losninger` });
    }
    noSecrets(y, "test", rel, f);
  }
  return f;
}

// Datacasene i en løsning (data/caser/): hva casen er, og personene den bygger på, hver med rollen og fødselsnummeret
// fra testmiljøet. Fakta lest fra en kilde har datoen de ble lest, så klargjøringen før en runde kan lese dem på nytt.
export function checkDatacaser(root) {
  const f = [];
  for (const s of dirs(root, "losninger")) {
    for (const rel of yamlFiles(root, `losninger/${s}/data/caser`)) {
      const y = readYaml(root, rel, "data", f);
      if (y === undefined) continue;
      if (!isMap(y)) {
        f.push({ check: "data", file: rel, message: "Fila er tom eller ikke et kart. Fyll den ut etter data/README.md i løsningen" });
        continue;
      }
      if (!text(y.beskrivelse)) f.push({ check: "data", file: rel, message: "beskrivelse mangler. Skriv hvilket scenario datacasen er" });
      const personer = list(y.personer);
      if (!personer.length) f.push({ check: "data", file: rel, message: "personer mangler: personene casen bygger på, hver med rolle og fnr fra testmiljøet (personer: [{ rolle: <rolle>, fnr: <fødselsnummer> }])" });
      personer.forEach((p, i) => {
        if (!isMap(p) || !text(p.rolle) || !text(String(p.fnr ?? ""))) f.push({ check: "data", file: rel, message: `personer[${i}] mangler rolle eller fnr. Hver person har rollen i casen og fødselsnummeret fra testmiljøet` });
        else if (p.fakta !== undefined && !text(String(p.lest ?? ""))) f.push({ check: "data", level: "warn", file: rel, message: `personer[${i}] har fakta uten lest: datoen faktaene ble lest fra kilden. Legg inn lest: ÅÅÅÅ-MM-DD` });
      });
      noSecrets(y, "data", rel, f);
    }
  }
  return f;
}

// Testplanen i en løsning, i en minste form: punktene, hvert med kravene det prøver (en overskrift med en yaml-blokk med
// `krav`). Når testplanen finnes, har hvert krav i løsningen minst ett punkt, og hvert krav et punkt viser til, finnes.
export function checkTestplan(root, kravIder) {
  const f = [];
  for (const s of dirs(root, "losninger")) {
    const file = `losninger/${s}/test/testplan.md`;
    if (!existsSync(join(root, file))) continue;
    const covered = new Set();
    for (const p of points(readFileSync(join(root, file), "utf8"))) {
      if (p.error) f.push({ check: "test", file, line: p.line, message: `${p.id}: yaml-blokken kan ikke leses (${p.error}). Rett YAML-en der feilen sier` });
      else if (!p.krav.length) f.push({ check: "test", file, line: p.line, message: `${p.id}: krav er tomt. Skriv kravene punktet prøver (krav: [<id>])` });
      for (const k of p.krav) {
        covered.add(k);
        if (!kravIder.has(k)) f.push({ check: "test", file, line: p.line, message: `${p.id}: kravet ${k} finnes ikke i noen krav/. Rett id-en, eller skriv kravet` });
      }
    }
    const own = mdFiles(root, `losninger/${s}/krav`).flatMap((k) => items(readFileSync(join(root, k), "utf8")).map((r) => r.id));
    for (const id of own) if (!covered.has(id)) f.push({ check: "test", file, message: `Kravet ${id} har ikke et punkt i testplanen. Hvert krav har minst ett punkt: en overskrift med krav: [${id}] i yaml-blokken under` });
  }
  return f;
}
