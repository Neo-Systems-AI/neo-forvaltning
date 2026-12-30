#!/usr/bin/env node
// Kontrollen for repoet: markedsplassen og hver plugin har samme form, og ingenting internt hos Neo Systems eller
// om en kunde kommer med, fordi repoet er offentlig. CI kjører den på hver PR; hver sjekk skriver sin rad i
// sammendraget, også de grønne, og hvert funn er en merknad på fila.
//
// Malen hentes fra main på github.com for å se at pluginen er laget for malen som er ute; --mal <dir> leser en klone.
//
//   node scripts/check.mjs [--annotate] [--summary] [--root <dir>] [--mal <dir>]
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, relative } from "node:path";
import { IDENTITETER } from "../plugins/forvaltning/scripts/sjekk.mjs";
import { sammenlign } from "../plugins/forvaltning/scripts/versjoner.mjs";
import { blokker, plan } from "./sync-shared.mjs";

export const CHECKS = [
  { name: "manifests", about: "Markedsplassen og hver plugin har et gyldig manifest med lisens, og beskrivelsen står ett sted: i plugin.json" },
  { name: "listed", about: "Hver plugin-mappe står i markedsplassen, og hver oppføring har mappa si" },
  { name: "versions", about: "Versjonen er lik i plugin.json og marketplace.json" },
  { name: "hooks", about: "Hvert skript en hook nevner, finnes" },
  { name: "public", about: "Ingenting internt eller om en kunde: interne verter, repoer og stier" },
  { name: "config", about: "Hver plugin har manifestet neo-plugin.json i formen modellen gir (system, utsteder, integrasjoner med klient, verdier og hemmeligheter), og kopiene fra shared/ er de importene krever, like shared/" },
  { name: "modell", about: "Manifestene henger sammen: hver type Neo har (neo-typer.json), har en plugin eller står som bevisst udekket med en grunn, hver utsteder som nevnes, har en utstederplugin, og hver oppskrift det vises til, finnes" },
  { name: "oppskrifter", about: "Hver oppskrift har delen om tilgangen, og hvert steg sier hvem som gjør det, når det er ferdig, og hvordan det verifiseres; verdiene et steg leser tilbake, står i manifestet" },
  { name: "docs", about: "Lenkene i docs/ og i pluginenes docs/ peker på filer og overskrifter som finnes, og hver regel i mønstrene det vises til, finnes" },
  { name: "inngang", about: "Et skript som kjøres direkte, løser opp stiene før det sammenligner process.argv[1] med seg selv, så det kjører også gjennom en symlenke" },
  { name: "malen", about: "Pluginen forvaltning er laget for malen og sjekken som er ute (malen.json), ikke en eldre, versjonen av malen på main er tagget, og sjekken finnes i check/" },
  { name: "skills", about: "En skill viser ikke til en annen skill og har ingen datoer, og hver henvisning til en skill (/plugin:skill) i en fil viser til en som finnes" },
];

// Ankeret GitHub gir en overskrift: små bokstaver, tegnsetting ut, mellomrom blir bindestrek.
export const anchor = (heading) => heading.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");

// Mønstrene for god konfig, der reglene står med id.
export const MONSTRE = "plugins/solution/docs/monstre";

// Mappene med dokumentasjon: inngangen i roten, og `docs/` i hver plugin.
const docDirs = (root) => [
  join(root, "docs"),
  ...(existsSync(join(root, "plugins")) ? readdirSync(join(root, "plugins")).map((p) => join(root, "plugins", p, "docs")) : []),
].filter((d) => existsSync(d));

// Lenkene i dokumentasjonen: markdown-lenker til filer og overskrifter, og henvisningene til en regel i mønstrene
// (`NN-flate.md#id` i `krever` og i teksten), som skal treffe en regel med den id-en.
export function checkDocs(root) {
  const f = [];
  const files = docDirs(root).flatMap((d) => walk(d)).filter((p) => p.endsWith(".md"));
  const headings = new Map(files.map((p) => [p, new Set(readFileSync(p, "utf8").split("\n").filter((l) => /^#{1,6} /.test(l)).map((l) => anchor(l.replace(/^#+ /, ""))))]));
  const ids = new Map(files.map((p) => [p, new Set([...readFileSync(p, "utf8").matchAll(/^id: (\S+)/gm)].map((m) => m[1]))]));
  for (const file of files) {
    const rel = relative(root, file);
    readFileSync(file, "utf8").split("\n").forEach((line, i) => {
      for (const [, target] of line.matchAll(/\]\(([^)\s]+)\)/g)) {
        if (/^[a-z]+:/.test(target)) continue;
        const [path, hash] = target.split("#");
        const dest = path ? join(dirname(file), path) : file;
        if (!existsSync(dest)) f.push({ check: "docs", file: rel, line: i + 1, message: `Lenken peker på ${path}, som ikke finnes` });
        else if (hash && dest.endsWith(".md") && !headings.get(dest)?.has(hash)) f.push({ check: "docs", file: rel, line: i + 1, message: `Lenken peker på #${hash}, som ikke er en overskrift i ${path || "fila"}` });
      }
      if (!rel.startsWith(`${MONSTRE}/`)) return;
      const refs = [...line.matchAll(/(\d\d-[a-z0-9-]+\.md)#([a-z0-9-]+)/g)].filter((m) => !line.includes(`](${m[0]}`) && !line.includes(`](./${m[0]}`));
      for (const [, name, id] of refs) {
        const dest = join(root, MONSTRE, name);
        if (!existsSync(dest)) f.push({ check: "docs", file: rel, line: i + 1, message: `Henvisningen peker på ${name}, som ikke finnes` });
        else if (!ids.get(dest)?.has(id)) f.push({ check: "docs", file: rel, line: i + 1, message: `Regelen ${name}#${id} finnes ikke` });
      }
    });
  }
  return f;
}

// En skill har ingen datoer; historikken står i PR-en. Digdirs skills
// i `altinn` er kopiert uendret og sjekkes ikke.
export function checkSkills(root, plugins) {
  const f = [];
  const names = new Set(plugins);
  for (const p of plugins) {
    const dir = join(root, "plugins", p, "skills");
    if (!existsSync(dir)) continue;
    for (const s of readdirSync(dir)) {
      if (p === "altinn" && s.startsWith("altinn-")) continue;
      const file = join(dir, s, "SKILL.md");
      if (!existsSync(file)) continue;
      const rel = relative(root, file);
      readFileSync(file, "utf8").split("\n").forEach((line, i) => {
        if (/\b20\d\d-\d\d-\d\d\b/.test(line)) f.push({ check: "skills", file: rel, line: i + 1, message: "En dato. En skill har ingen historikk; den står i PR-en" });
      });
    }
  }
  return f;
}

// En henvisning til en skill i en fil, også i skriptene: «/plugin:skill», og «`plugin:skill`» i en README (der står
// skillene i tabeller). Pluginen må være en av våre og skillen må finnes; en henvisning til en skill som er tatt bort,
// sender personen til noe som ikke er der. Et scope som `altinn:serviceowner` i en oppskrift er ikke en skill.
export function checkSkillRefs(root, plugins, files) {
  const f = [];
  const names = new Set(plugins);
  for (const file of files) {
    const rel = relative(root, file);
    if (!/\.(md|mjs|json)$/.test(rel) || /\/skills\/altinn-[^/]+\//.test(rel) || rel === "plugins/forvaltning/scripts/sjekk.mjs") continue;
    readFileSync(file, "utf8").split("\n").forEach((line, i) => {
      for (const m of line.matchAll(/(?:(?<=^|[\s(«"'])\/|`)([a-z][a-z0-9-]*):([a-z0-9][a-z0-9-]*)(?=`|\b)/g)) {
        const [ref, plugin, skill] = m;
        if (!names.has(plugin)) continue;
        if (ref.startsWith("`") && (line[m.index + ref.length] !== "`" || !rel.endsWith("README.md"))) continue;
        if (!existsSync(join(root, "plugins", plugin, "skills", skill, "SKILL.md"))) f.push({ check: "skills", file: rel, line: i + 1, message: `Viser til ${plugin}:${skill}, som ikke er en skill i ${plugin}` });
      }
    });
  }
  return f;
}

// Manifestet til en plugin, `neo-plugin.json`: hva pluginen er mot Neo, og hva den leser fra .claude/neo.config.json.
//
//   plugin          navnet på mappa
//   neo, neoApi     true når pluginen snakker med Neo (miljøene og MCP-serveren), og når den gjør det med skript og
//                   maskinklienten i stedet for MCP
//   system          navnet på den eksterne parten. Står den, er pluginen en systemplugin, og lister det Neo har mot
//                   systemet, per slag: integrasjoner, postbokser, innlogging og provisjonering, med Neos typenavn
//   utsteder        står den, er pluginen en utstederplugin: { navn, neo, oppskrift, klienter, verdier, hemmeligheter }.
//                   `neo` er utstederne i Neo pluginen dekker (neo-typer.json)
//   verdier         det pluginen leser fra sin del av config-fila: { path, doc, required, fallback, valg }. `valg` er
//                   true når verdien er kundens valg (miljøet hos systemet), og ikke leses tilbake fra systemet
//   hemmeligheter   det pluginen trenger i hvelvet, med de faste navnene: { navn, doc, valgfri, fil, formal }
//
// En oppføring i et slag: { type, klienter, verdier, hemmeligheter, oppskrift }. `klienter` er klientene integrasjonen
// logger inn med, slik Neo har dem: { rolle, auth, utstedere | utstederUtenfor, scopes, valgfrieScopes, verdier,
// hemmeligheter }. Begrepene står i plugins/forvaltning/docs/modellen.md.
// Verdiene og hemmelighetene står der de hører hjemme: på pluginen, utstederen, oppføringen eller klienten.
export const SLAG = ["integrasjoner", "postbokser", "innlogging", "provisjonering"];
export const MANIFEST = "neo-plugin.json";
const NAVN = /^[a-z0-9]+(-[a-z0-9]+)*--([a-z0-9]|<klient>|<miljø>)+(-([a-z0-9]+|<klient>|<miljø>))*$/;
const OPPSKRIFT = /^docs\/[\w./-]+\.md#\S+$/;
const bare = (o, keys) => Object.keys(o ?? {}).filter((k) => !keys.includes(k));

// Formatet på manifestet denne sjekken kjenner. `forvaltning` leser ikke et manifest med et nyere format
// (FORMAT i shared/neo-config.mjs), så de to følger hverandre.
export const FORMAT = 1;
const strenger = (x) => Array.isArray(x) && x.every((v) => typeof v === "string" && v.trim());
const klientene = (o) => (Array.isArray(o?.klienter) ? o.klienter.filter((k) => k && typeof k === "object") : []);

export function checkManifest(root, p, m) {
  const f = [];
  const kf = `plugins/${p}/${MANIFEST}`;
  const feil = (message) => f.push({ check: "config", file: kf, message });
  if (m.plugin !== p) feil(`plugin er «${m.plugin}», mappa er «${p}»`);
  if (m.format !== FORMAT) feil(`format er ${JSON.stringify(m.format)}, og skal være ${FORMAT}: formatet på manifestet, så en eldre forvaltning ikke leser et format den ikke forstår`);
  const extra = bare(m, ["format", "plugin", "neo", "neoApi", "system", "utsteder", "identiteter", "verdier", "hemmeligheter", ...SLAG]);
  if (extra.length) feil(`Manifestet har format, plugin, neo, neoApi, system, utsteder, identiteter, verdier, hemmeligheter og slagene (${SLAG.join(", ")}), ikke ${extra.join(", ")}`);
  // Systemene stegene i oppskriften gjøres i, med innlogging: hvert trenger en persona med identiteten der.
  // Feltet står uttrykkelig, også som tom liste: forvaltning skiller «ingen» fra et manifest fra før feltet fantes.
  if (m.identiteter === undefined && (m.system !== undefined || m.utsteder !== undefined)) feil("identiteter mangler: systemene stegene i oppskriften logger inn i, slik personaene navngir dem, eller [] når ingen steg logger inn. Feltet står uttrykkelig, så forvaltning ikke leser et manifest uten feltet som «ingen»");
  if (m.identiteter !== undefined) {
    const alternativer = Array.isArray(m.identiteter) ? m.identiteter.map((i) => (Array.isArray(i) ? i : [i])) : null;
    if (!alternativer || alternativer.some((a) => !a.length || !strenger(a))) feil("identiteter er en liste over systemene stegene i oppskriften logger inn i, slik personaene navngir dem. Ett av flere skrives som en liste i lista, for eksempel [[\"samarbeidsportalen\", \"ansattporten\"]]");
    else {
      const ukjente = alternativer.flat().filter((i) => !IDENTITETER.includes(i));
      if (ukjente.length) feil(`identiteter har ${ukjente.join(", ")}, som ikke er et system personaene kjenner (${IDENTITETER.join(", ")})`);
      if (m.system === undefined && m.utsteder === undefined) feil("identiteter står bare i en plugin for et system eller en utsteder: det er stegene i oppskriften som logger inn");
    }
  }
  if (m.neoApi !== undefined && (m.neoApi !== true || m.neo !== true)) feil("neoApi er true når pluginen kaller Neo med maskinklienten, og da er neo også true");
  if (m.neo !== undefined && m.neo !== true) feil("neo er true når pluginen snakker med Neo, ellers står den ikke");

  const stier = new Map();
  const navn = new Map();
  // Verdiene og hemmelighetene ett sted i manifestet. `merker` er merkene en verdi kan ha der: `utsteder` (kundens valg
  // av utsteder) på en oppføring eller en klient, `klient` (navnet på klienten hos utstederen) og `bareFor` på en klient.
  const innhold = (x, hvor, merker = []) => {
    if (x.verdier !== undefined && !Array.isArray(x.verdier)) feil(`${hvor}: verdier er en liste`);
    if (x.hemmeligheter !== undefined && !Array.isArray(x.hemmeligheter)) feil(`${hvor}: hemmeligheter er en liste`);
    for (const k of Array.isArray(x.verdier) ? x.verdier : []) {
      if (!k?.path || !k.doc) feil(`${hvor}: hver verdi har path og doc: ${JSON.stringify(k)}`);
      const ukjent = bare(k, ["path", "doc", "required", "fallback", "valg", ...merker]);
      if (ukjent.length) feil(`${hvor}: verdien ${k?.path} har ${ukjent.join(", ")}. En verdi har path, doc, required, fallback og valg${merker.length ? `, og her ${merker.join(", ")}` : ""}. utsteder står på en verdi under en oppføring eller en klient, klient og bareFor bare under en klient`);
      if (k?.path && stier.has(k.path)) feil(`${hvor}: verdien ${k.path} står også under ${stier.get(k.path)}. En verdi står ett sted`);
      else if (k?.path) stier.set(k.path, hvor);
    }
    for (const n of Array.isArray(x.hemmeligheter) ? x.hemmeligheter : []) {
      const ok = NAVN.test(String(n?.navn ?? "")) && n.doc && !bare(n, ["navn", "doc", "valgfri", "fil", "formal"]).length && (n.formal === undefined || (n.formal === "feilsoking" && n.valgfri === true));
      if (!ok) feil(`${hvor}: hver hemmelighet har navn (<system>--<navn>, med <klient> eller <miljø> der det varierer) og doc, og ellers bare valgfri, fil og formal (bare "feilsoking", og da er den valgfri): ${JSON.stringify(n)}`);
      if (n?.navn && navn.has(n.navn)) feil(`${hvor}: hemmeligheten ${n.navn} står også under ${navn.get(n.navn)}. En hemmelighet står ett sted`);
      else if (n?.navn) navn.set(n.navn, hvor);
    }
  };
  innhold(m, "pluginen");

  if (m.system !== undefined && (typeof m.system !== "string" || !m.system.trim())) feil("system er navnet på den eksterne parten (for eksempel «KS Fiks»)");
  const antall = SLAG.reduce((n, slag) => n + (Array.isArray(m[slag]) ? m[slag].length : 0), 0);
  if (m.system !== undefined && !antall) feil(`En systemplugin lister det Neo har mot systemet, i minst ett av slagene ${SLAG.join(", ")}. Uten det er pluginen ikke et system: ta bort system`);
  if (m.system === undefined && SLAG.some((slag) => m[slag] !== undefined)) feil(`${SLAG.filter((slag) => m[slag] !== undefined).join(", ")} står bare i en systemplugin: si hvilket system det er, i system`);

  if (m.utsteder !== undefined) {
    const u = m.utsteder;
    if (!u || typeof u !== "object" || Array.isArray(u)) feil("utsteder er { navn, neo, oppskrift, klienter, verdier, hemmeligheter }");
    else {
      const ukjent = bare(u, ["navn", "neo", "oppskrift", "klienter", "verdier", "hemmeligheter"]);
      if (ukjent.length) feil(`utsteder har navn, neo, oppskrift, klienter, verdier og hemmeligheter, ikke ${ukjent.join(", ")}`);
      if (typeof u.navn !== "string" || !u.navn.trim()) feil("utsteder.navn mangler: navnet på utstederen (for eksempel «Maskinporten»)");
      if (!strenger(u.neo) || !u.neo.length) feil("utsteder.neo mangler: utstederne slik Neo fører dem på klienten (første ledd i IntegrationClient.issuer, for eksempel [\"maskinporten\"])");
      // Et system som utsteder klientene sine selv, har stegene i oppskriften til integrasjonen. Ellers har utstederen sin egen.
      if (u.oppskrift !== undefined || m.system === undefined) if (!OPPSKRIFT.test(String(u.oppskrift ?? ""))) feil("utsteder.oppskrift mangler: hvor stegene for å lage en klient hos utstederen står, som docs/<fil>.md#<overskrift>");
      innhold(u, "utstederen");
      if (u.klienter !== undefined && !(u.verdier ?? []).some((v) => v.path === u.klienter)) feil(`utsteder.klienter er «${u.klienter}», som ikke er en verdi under utstederen. Det er stien til klientene med navn i utstederens del av config-fila`);
    }
  }

  for (const slag of SLAG) {
    if (m[slag] === undefined) continue;
    if (!Array.isArray(m[slag])) {
      feil(`${slag} er en liste`);
      continue;
    }
    const typer = new Set();
    for (const o of m[slag]) {
      const hvor = `${slag}: ${o?.type}`;
      if (!/^[A-Z][A-Z0-9_]*$/.test(String(o?.type ?? ""))) feil(`${slag}: hver oppføring har type, med navnet Neo bruker (for eksempel KS_FIKS): ${JSON.stringify(o?.type)}`);
      if (typer.has(o?.type)) feil(`${hvor} står to ganger`);
      typer.add(o?.type);
      const ukjent = bare(o, ["type", "klienter", "verdier", "hemmeligheter", "evner", "oppskrift", ...(slag === "postbokser" ? ["integrasjon"] : [])]);
      if (ukjent.length) feil(`${hvor} har ${ukjent.join(", ")}. En oppføring har type, klienter, verdier, hemmeligheter, evner og oppskrift${slag === "postbokser" ? ", og integrasjon" : ""}`);
      // En evne integrasjonen må være klar for, utover «klar til bruk»: stegene i en flyt som bruker den, og hva som
      // leses i Neo.
      if (slag === "integrasjoner" && o?.evner === undefined) feil(`${hvor}: evner mangler: evnene integrasjonen må være klar for utover «klar til bruk», eller [] når den ikke har noen. Feltet står uttrykkelig, så forvaltning ikke leser et manifest uten feltet som «ingen»`);
      if (o?.evner !== undefined) {
        const evner = Array.isArray(o.evner) ? o.evner : null;
        const ok = (e) => e && typeof e === "object" && !Array.isArray(e) && !bare(e, ["id", "navn", "steg", "doc", "strom"]).length && (e.strom === undefined || e.strom === true) && /^[a-z][a-z0-9_]*$/.test(String(e.id ?? "")) && typeof e.navn === "string" && e.navn.trim() && strenger(e.steg) && e.steg.length && e.steg.every((s) => /^[A-Z][A-Za-z0-9]*$/.test(s)) && typeof e.doc === "string" && e.doc.trim();
        if (!evner || !evner.every(ok)) feil(`${hvor}: evner er en liste med { id, navn, steg, doc, strom }: id-en Neo har på evnen (for eksempel send_correspondence), navnet, stegtypene i en flyt som bruker den, slik Neo skriver dem i fila (data.type), hva som leses i Neo for å se at den er klar, og strom: true når den bare trengs i en flyt som starter på en strøm`);
        else if (new Set(evner.map((e) => e.id)).size !== evner.length) feil(`${hvor}: en evne står to ganger`);
      }
      if (!OPPSKRIFT.test(String(o?.oppskrift ?? ""))) feil(`${hvor}: oppskrift mangler: hvor stegene står, som docs/<fil>.md#<overskrift>`);
      if (slag === "integrasjoner" && !Array.isArray(o?.klienter)) feil(`${hvor}: klienter mangler. En integrasjon lister klientene den logger inn med, slik Neo har dem: [{ rolle, auth, utstedere }]. Lista er tom bare når Neo ikke har en klient for typen`);
      if (slag === "postbokser" && o?.integrasjon !== undefined && !(m.integrasjoner ?? []).some((i) => i.type === o.integrasjon)) feil(`${hvor}: integrasjon er «${o.integrasjon}», som ikke er en type under integrasjoner i samme manifest. Det er typen integrasjon postboksen kobles til gjennom`);
      innhold(o ?? {}, hvor, ["utsteder"]);
      if (o?.klienter !== undefined && (!Array.isArray(o.klienter) || o.klienter.some((k) => !k || typeof k !== "object" || Array.isArray(k)))) {
        feil(`${hvor}: klienter er en liste med { rolle, auth, utstedere eller utstederUtenfor, valgfri, scopes, valgfrieScopes, verdier, hemmeligheter }`);
        continue;
      }
      const roller = new Set();
      for (const k of klientene(o)) {
        const kh = `${hvor}, klienten ${k.rolle}`;
        const uk = bare(k, ["rolle", "auth", "utstedere", "utstederUtenfor", "valgfri", "scopes", "valgfrieScopes", "verdier", "hemmeligheter"]);
        if (uk.length) feil(`${kh} har ${uk.join(", ")}. En klient har rolle, auth, utstedere eller utstederUtenfor, valgfri, scopes, valgfrieScopes, verdier og hemmeligheter`);
        if (typeof k.rolle !== "string" || !k.rolle.trim()) feil(`${hvor}: hver klient har rolle, slik Neo har den (service, user eller supplementary)`);
        if (roller.has(k.rolle)) feil(`${kh} står to ganger. En integrasjon har én klient i hver rolle`);
        roller.add(k.rolle);
        if (!(typeof k.auth === "string" && k.auth.trim()) && !(strenger(k.auth) && k.auth.length)) feil(`${kh}: auth mangler: hvordan klienten logger inn, slik Neo har det (IntegrationClientAuth), eller en liste når det følger av utstederen`);
        const inne = k.utstedere !== undefined;
        const ute = k.utstederUtenfor !== undefined;
        if (inne === ute) feil(`${kh}: en klient har enten utstedere (pluginene til utstederne den kan ha) eller utstederUtenfor (hvem som utsteder den, når utstederen er utenfor modellen, som for et virksomhetssertifikat kunden har med seg)`);
        if (inne && (!strenger(k.utstedere) || !k.utstedere.length)) feil(`${kh}: utstedere er utstederne klienten kan ha, minst én (navnet på utstederpluginen)`);
        if (ute && (typeof k.utstederUtenfor !== "string" || !k.utstederUtenfor.trim())) feil(`${kh}: utstederUtenfor sier hvem som utsteder klienten, og at kunden har den med seg`);
        if (k.valgfri !== undefined && k.valgfri !== true) feil(`${kh}: valgfri er true når integrasjonen virker uten klienten, ellers står den ikke`);
        for (const felt of ["scopes", "valgfrieScopes"]) if (k[felt] !== undefined && !strenger(k[felt])) feil(`${kh}: ${felt} er en liste med scopes`);
        innhold(k, kh, ["utsteder", "klient", "bareFor"]);
        for (const v of Array.isArray(k.verdier) ? k.verdier : []) if (v?.bareFor !== undefined && (!strenger(v.bareFor) || v.bareFor.some((u) => !(k.utstedere ?? []).includes(u)))) feil(`${kh}: verdien ${v.path} har bareFor, som er utstederne verdien gjelder for, blant utstederne til klienten`);
        if ((k.verdier ?? []).filter((v) => v.klient).length > 1) feil(`${kh}: bare én verdi er navnet på klienten hos utstederen ("klient": true)`);
      }
      // Kan en klient ha flere utstedere, sier kunderepoet hvilken, i én påkrevd verdi på oppføringen.
      const valg = [...(Array.isArray(o?.verdier) ? o.verdier : []), ...klientene(o).flatMap((k) => (Array.isArray(k.verdier) ? k.verdier : []))].filter((v) => v?.utsteder);
      const flere = klientene(o).filter((k) => (k.utstedere ?? []).length > 1);
      if (flere.length && (valg.length !== 1 || valg[0].required !== true)) feil(`${hvor}: klienten kan ha flere utstedere (${flere[0].utstedere.join(", ")}), så kunderepoet må si hvilken: én påkrevd verdi på oppføringen er merket "utsteder": true`);
      if (!flere.length && valg.length) feil(`${hvor}: hver klient har én utsteder, så ingen verdi er merket "utsteder": true`);
    }
  }
  return f;
}

const lesJson = (p) => {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
};

// Manifestene i repoet: { <plugin>: manifestet }, for dem som kan leses.
export function manifestene(root) {
  const ut = {};
  const dir = join(root, "plugins");
  for (const p of existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort() : []) {
    const m = lesJson(join(dir, p, MANIFEST));
    if (m && typeof m === "object") ut[p] = m;
  }
  return ut;
}

const oppforinger = (m) => SLAG.flatMap((slag) => (Array.isArray(m[slag]) ? m[slag] : []).map((o) => ({ slag, ...o })));
const overskrifter = (text) => text.split("\n").filter((l) => /^#{1,6} /.test(l)).map((l) => ({ niva: l.match(/^#+/)[0].length, anker: anchor(l.replace(/^#+ /, "")) }));

// Lista over typene Neo har, kopiert fra Neo: per slag typene, dem som bevisst er udekket (med en grunn), og dem som
// ikke er en kobling til et system.
export const TYPER = "neo-typer.json";

// Manifestene holdt mot hverandre og mot lista over Neos typer.
export function checkModell(root, manifester = manifestene(root)) {
  const f = [];
  const feil = (file, message) => f.push({ check: "modell", file, message });
  const kf = (p) => `plugins/${p}/${MANIFEST}`;
  const systemer = Object.entries(manifester).filter(([, m]) => m.system !== undefined);
  const utstedere = new Set(Object.entries(manifester).filter(([, m]) => m.utsteder && typeof m.utsteder === "object").map(([p]) => p));
  const klienter = (o) => klientene(o);

  // Typene: hver type i Neo har én plugin, eller en grunn til at den ikke har det.
  const liste = lesJson(join(root, TYPER));
  if (systemer.length && !liste) feil(TYPER, "Mangler eller er ikke gyldig JSON. Den har typene Neo har, per slag, kopiert fra Neo");
  for (const slag of liste ? SLAG : []) {
    const l = liste.slag?.[slag];
    if (!l || !Array.isArray(l.typer)) {
      feil(TYPER, `slag.${slag}.typer mangler: typene Neo har av slaget`);
      continue;
    }
    const unntak = { ...(l.udekket ?? {}), ...(l.utenSystem ?? {}) };
    for (const [t, grunn] of Object.entries(unntak)) {
      if (!l.typer.includes(t)) feil(TYPER, `${slag}: ${t} står som unntak, men er ikke en type i lista`);
      if (typeof grunn !== "string" || !grunn.trim()) feil(TYPER, `${slag}: ${t} står som unntak uten grunn. Si hvorfor typen ikke har en plugin`);
    }
    for (const t of l.typer) {
      const har = systemer.filter(([, m]) => (Array.isArray(m[slag]) ? m[slag] : []).some((o) => o.type === t)).map(([p]) => p);
      if (har.length > 1) feil(kf(har[1]), `${slag}: ${t} står i flere plugins (${har.join(", ")}). Én type har én plugin`);
      if (har.length && t in unntak) feil(TYPER, `${slag}: ${t} har en plugin (${har[0]}), og står likevel som unntak. Ta den bort fra unntakene`);
      if (!har.length && !(t in unntak)) feil(TYPER, `${slag}: ${t} er en type i Neo uten plugin. Legg typen inn i manifestet til systemet den hører til (${MANIFEST}), med stegene i oppskriften, eller før den under udekket med en grunn. Se «Et nytt system, en ny utsteder, en ny type» i README.md`);
    }
    // Stegene en evne nevner, er steg Neo har, og de kaller med typen evnen står på. En skrivefeil ga ellers stille
    // grønt.
    if (slag === "integrasjoner") {
      const steg = liste.steg?.integrasjon;
      if (!steg || typeof steg !== "object" || Array.isArray(steg)) feil(TYPER, "steg.integrasjon mangler: stegtypene i en flyt som kaller med en integrasjon, med typen (NODE_CONNECTOR i Neo)");
      else {
        for (const [navn, t] of Object.entries(steg)) if (!l.typer.includes(t)) feil(TYPER, `steg.integrasjon: ${navn} kaller med ${t}, som ikke er en type i lista`);
        for (const [p, m] of systemer) for (const o of Array.isArray(m[slag]) ? m[slag] : []) for (const e of Array.isArray(o.evner) ? o.evner : []) for (const st of Array.isArray(e?.steg) ? e.steg : []) {
          if (!(st in steg)) feil(kf(p), `${slag}: ${o.type}, evnen ${e.id}: ${st} er ikke et steg i Neo som kaller med en integrasjon (${TYPER}, steg.integrasjon). Bruk navnet slik Neo skriver det i fila (data.type)`);
          else if (steg[st] !== o.type) feil(kf(p), `${slag}: ${o.type}, evnen ${e.id}: steget ${st} kaller med ${steg[st]}, ikke ${o.type}. Evnen står på typen steget kaller med`);
        }
      }
      for (const [navn, t] of Object.entries(liste.steg?.valgfri ?? {})) if (!liste.slag.integrasjoner.typer.includes(t)) feil(TYPER, `steg.valgfri: ${navn} kan kalle med ${t}, som ikke er en type i lista`);
      const kart = liste.steg?.kartkilde;
      if (!kart || typeof kart !== "object" || Array.isArray(kart) || Object.values(kart).some((v) => typeof v !== "string" || !v.trim())) feil(TYPER, "steg.kartkilde mangler: stegtypene som slår opp i én kartkilde, med feltet i inputs som bærer nøkkelen");
    }
    for (const [p, m] of systemer) for (const o of Array.isArray(m[slag]) ? m[slag] : []) if (!l.typer.includes(o.type)) feil(kf(p), `${slag}: ${o.type} er ikke en type i Neo (${TYPER}). Bruk navnet Neo har, eller legg typen inn i lista når Neo har fått den`);
  }

  // Utstederne Neo fører klientene under: hver har én utstederplugin (`utsteder.neo`), står som bevisst udekket med en
  // grunn, eller er utenfor modellen (kunden har klienten med seg).
  const nu = liste?.utstedere;
  if (utstedere.size && liste && !Array.isArray(nu?.typer)) feil(TYPER, "utstedere.typer mangler: utstederne Neo fører klientene under (første ledd i IntegrationClient.issuer)");
  if (Array.isArray(nu?.typer)) {
    const unntak = { ...(nu.udekket ?? {}), ...(nu.utenfor ?? {}) };
    for (const [t, grunn] of Object.entries(unntak)) {
      if (!nu.typer.includes(t)) feil(TYPER, `utstedere: ${t} står som unntak, men er ikke en utsteder i lista`);
      if (typeof grunn !== "string" || !grunn.trim()) feil(TYPER, `utstedere: ${t} står som unntak uten grunn. Si hvorfor utstederen ikke har en plugin`);
    }
    const har = (t) => [...utstedere].filter((p) => (Array.isArray(manifester[p].utsteder.neo) ? manifester[p].utsteder.neo : []).includes(t));
    for (const t of nu.typer) {
      if (har(t).length > 1) feil(kf(har(t)[1]), `utstedere: ${t} står i flere plugins (${har(t).join(", ")}). Én utsteder har én plugin`);
      if (har(t).length && t in unntak) feil(TYPER, `utstedere: ${t} har en plugin (${har(t)[0]}), og står likevel som unntak. Ta den bort fra unntakene`);
      if (!har(t).length && !(t in unntak)) feil(TYPER, `utstedere: ${t} er en utsteder i Neo uten plugin. Lag en utstederplugin med utsteder.neo: ["${t}"], eller før den under udekket med en grunn. Se «Et nytt system, en ny utsteder, en ny type» i README.md`);
    }
    for (const p of utstedere) for (const t of Array.isArray(manifester[p].utsteder.neo) ? manifester[p].utsteder.neo : []) if (!nu.typer.includes(t)) feil(kf(p), `utsteder.neo: ${t} er ikke en utsteder i Neo (${TYPER}). Bruk navnet Neo har, eller legg den inn i lista når Neo har fått den`);
  }

  for (const [p, m] of Object.entries(manifester)) {
    // Klientene: rollen og autentiseringen er Neos, utstederne som nevnes har en utstederplugin, og en verdi som er
    // navnet på en klient, krever at utstederen har klienter med navn.
    for (const o of oppforinger(m)) {
      for (const k of klienter(o)) {
        const hvor = `${o.slag}: ${o.type}, klienten ${k.rolle}`;
        if (Array.isArray(liste?.klienter?.roller) && !liste.klienter.roller.includes(k.rolle)) feil(kf(p), `${hvor}: «${k.rolle}» er ikke en rolle en klient har i Neo (${liste.klienter.roller.join(", ")}; ${TYPER})`);
        for (const a of [].concat(k.auth ?? [])) if (Array.isArray(liste?.klienter?.auth) && !liste.klienter.auth.includes(a)) feil(kf(p), `${hvor}: auth «${a}» er ikke en måte en klient logger inn på i Neo (${liste.klienter.auth.join(", ")}; ${TYPER})`);
        for (const u of Array.isArray(k.utstedere) ? k.utstedere : []) {
          if (!utstedere.has(u)) feil(kf(p), `${hvor} nevner utstederen «${u}», som ikke har en utstederplugin. Lag plugins/${u}/ med utsteder i manifestet og oppskriften for å lage en klient der`);
          else if ((k.verdier ?? []).some((v) => v.klient) && !manifester[u].utsteder.klienter) feil(kf(p), `${hvor} viser til klienten med navn ("klient": true), men utstederen «${u}» har ingen klienter med navn (utsteder.klienter)`);
        }
      }
    }
    // Oppskriftene det vises til, finnes: fila, overskriften, og minst ett steg under den.
    const viser = [...(m.utsteder?.oppskrift ? [{ hvor: "utstederen", oppskrift: m.utsteder.oppskrift }] : []), ...oppforinger(m).map((o) => ({ hvor: `${o.slag}: ${o.type}`, oppskrift: o.oppskrift }))];
    for (const { hvor, oppskrift } of viser) {
      if (!OPPSKRIFT.test(String(oppskrift ?? ""))) continue;
      const [fil, anker] = oppskrift.split("#");
      const sti = join(root, "plugins", p, fil);
      if (!existsSync(sti)) {
        feil(kf(p), `${hvor}: oppskriften ${fil} finnes ikke i pluginen`);
        continue;
      }
      const hs = overskrifter(readFileSync(sti, "utf8"));
      const i = hs.findIndex((h) => h.anker === anker);
      if (i < 0) {
        feil(kf(p), `${hvor}: #${anker} er ikke en overskrift i ${fil}`);
        continue;
      }
      let steg = hs[i].niva === 3 ? 1 : 0;
      for (let j = i + 1; j < hs.length && hs[j].niva > hs[i].niva; j++) if (hs[j].niva === 3) steg++;
      if (!steg) feil(kf(p), `${hvor}: ${oppskrift} har ingen steg. Oppskriften viser til et steg (###), eller til en del med steg under`);
    }
    // Hver verdi og hver hemmelighet i en system- eller utstederplugin står i en oppskrift i pluginen.
    if (m.system === undefined && !m.utsteder) continue;
    const docs = join(root, "plugins", p, "docs");
    const tekst = existsSync(docs) ? walk(docs).filter((x) => x.endsWith(".md")).map((x) => readFileSync(x, "utf8")).join("\n") : "";
    const alle = [m, m.utsteder ?? {}, ...oppforinger(m), ...oppforinger(m).flatMap((o) => klienter(o))];
    for (const x of alle) {
      for (const v of Array.isArray(x.verdier) ? x.verdier : []) if (v?.path && !tekst.includes(`\`${p}.${v.path}`)) feil(kf(p), `Verdien ${p}.${v.path} står ikke i en oppskrift i plugins/${p}/docs/. Si hvor den leses av, og før den under «Verdiene»`);
      for (const n of Array.isArray(x.hemmeligheter) ? x.hemmeligheter : []) if (n?.navn && !tekst.includes(`\`${n.navn}\``)) feil(kf(p), `Hemmeligheten ${n.navn} står ikke i en oppskrift i plugins/${p}/docs/. Si hvem som lager den, og før den under «Verdiene»`);
    }
  }
  return f;
}

// Formen på en oppskrift (en fil et manifest viser til): delen om tilgangen, og per steg (###) hvem som gjør det, når
// det er ferdig, og hvordan det verifiseres, med kanalen beviset føres med. En verdi et steg leser tilbake til
// config-fila, står i manifestet til pluginen den hører til.
const KANAL = /\(`(api|ui|bruker|kan-ikke)`\)/;
export function checkOppskrifter(root, manifester = manifestene(root)) {
  const f = [];
  const filer = new Set();
  for (const [p, m] of Object.entries(manifester)) for (const o of [m.utsteder?.oppskrift, ...oppforinger(m).map((x) => x.oppskrift)]) if (OPPSKRIFT.test(String(o ?? ""))) filer.add(`plugins/${p}/${o.split("#")[0]}`);
  const kjent = (sti) => {
    const [p, ...rest] = sti.split(".");
    const m = manifester[p];
    if (!m) return true;
    const alle = [m, m.utsteder ?? {}, ...oppforinger(m), ...oppforinger(m).flatMap((o) => klientene(o))].flatMap((x) => (Array.isArray(x.verdier) ? x.verdier : []).map((v) => v.path));
    const path = rest.join(".");
    return alle.some((a) => path === a || path.startsWith(`${a}.`));
  };
  // Stiene oppskriftene leser tilbake til, på tvers av filene: en klient hos en utsteder leses tilbake i utstederens
  // oppskrift.
  const lest = [];
  for (const rel of [...filer].sort()) {
    if (!existsSync(join(root, rel))) continue;
    const lines = readFileSync(join(root, rel), "utf8").split("\n");
    const feil = (line, message) => f.push({ check: "oppskrifter", file: rel, line, message });
    const tilgang = lines.findIndex((l) => /^## Tilgangen\s*$/.test(l));
    if (tilgang < 0) feil(1, "Delen «## Tilgangen» mangler: hvordan tilgangen sjekkes med systemets eget svar, før noe bygges");
    else {
      const slutt = lines.findIndex((l, i) => i > tilgang && /^#{1,2} /.test(l));
      const del = lines.slice(tilgang + 1, slutt < 0 ? undefined : slutt);
      const hode = del.findIndex((l) => /^\|\s*Tilgangen\s*\|\s*Sjekken\s*\|\s*Mangler den\s*\|\s*$/.test(l));
      if (hode < 0) feil(tilgang + 1, "«Tilgangen» har en tabell med kolonnene Tilgangen, Sjekken og Mangler den");
      else if (!del.slice(hode + 2).some((l) => /^\|.+\|.+\|.+\|\s*$/.test(l))) feil(tilgang + 1, "Tabellen under «Tilgangen» har ingen rader");
    }
    lines.forEach((l, i) => {
      if (!/^### /.test(l)) return;
      const slutt = lines.findIndex((x, j) => j > i && /^#{1,3} /.test(x));
      const steg = lines.slice(i + 1, slutt < 0 ? undefined : slutt).join("\n");
      const tittel = l.replace(/^### /, "");
      for (const [felt, hva] of [["**Hvem:**", "hvem som gjør steget"], ["**Ferdig når**", "når steget er ferdig"], ["**Verifiseres:**", "hvordan steget verifiseres"]]) if (!steg.includes(`- ${felt}`)) feil(i + 1, `Steget «${tittel}» mangler «- ${felt}»: ${hva}`);
      const v = /- \*\*Verifiseres:\*\*([\s\S]*?)(?=\n- \*\*|\n\n|$)/.exec(steg);
      if (v && !KANAL.test(v[1])) feil(i + 1, `Steget «${tittel}»: «Verifiseres» sier kanalen beviset føres med: (\`api\`), (\`ui\`), (\`bruker\`) eller (\`kan-ikke\`)`);
      const t = /- \*\*Leser tilbake:\*\*([\s\S]*?)(?=\n- \*\*|\n\n|$)/.exec(steg);
      for (const [, sti] of t ? t[1].matchAll(/`([a-z][a-z0-9-]*\.[A-Za-z][\w.<>-]*)`/g) : []) lest.push(sti);
      for (const [, sti] of t ? t[1].matchAll(/`([a-z][a-z0-9-]*\.[A-Za-z][\w.<>-]*)`/g) : []) if (manifester[sti.split(".")[0]] && !kjent(sti)) feil(i + 1, `Steget «${tittel}» leser tilbake til ${sti}, som ikke er en verdi i manifestet til ${sti.split(".")[0]}`);
    });
  }
  // Hver verdi til et system eller en utsteder er enten et valg kunden tar (`valg`, eller merket `utsteder` eller
  // `klient`), eller lest tilbake fra systemet i et steg («Leser tilbake» nevner stien). Ellers ville den stått som
  // ikke verifisert hos kunden for alltid.
  const dekker = (a, b) => a === b || a.startsWith(`${b}.`) || b.startsWith(`${a}.`);
  for (const [p, m] of Object.entries(manifester)) {
    const oppskrifter = [m.utsteder?.oppskrift, ...oppforinger(m).map((x) => x.oppskrift)].filter((o) => OPPSKRIFT.test(String(o ?? "")) && existsSync(join(root, `plugins/${p}/${o.split("#")[0]}`)));
    if (!oppskrifter.length) continue;
    const verdier = [m, m.utsteder ?? {}, ...oppforinger(m), ...oppforinger(m).flatMap((o) => klientene(o))].flatMap((x) => (Array.isArray(x.verdier) ? x.verdier : []));
    for (const v of verdier) {
      if (!v?.path || v.valg === true || v.utsteder || v.klient) continue;
      if (!lest.some((sti) => dekker(sti, `${p}.${v.path}`))) f.push({ check: "oppskrifter", file: `plugins/${p}/${MANIFEST}`, message: `Verdien ${p}.${v.path} er verken et valg kunden tar ("valg": true) eller lest tilbake i et steg («- **Leser tilbake:**» med stien \`${p}.${v.path}\`). Uten det står den som ikke verifisert hos kunden for alltid` });
    }
  }
  return f;
}

// Inngangen i et skript: «er det meg som kjøres?». process.argv[1] er stien slik den ble gitt, import.meta.url er
// stien med symlenkene løst opp. Gjennom en symlenke (som mktemp -d på macOS) blir de ulike, og skriptet gjør ingenting
// og gir exit 0 uten utskrift. Begge sider løses opp med realpathSync.
export function checkEntry(root, files) {
  const f = [];
  for (const file of files) {
    const rel = relative(root, file);
    if (!rel.endsWith(".mjs") || rel.startsWith("check/node_modules/") || rel === "scripts/check.mjs" || rel === "scripts/check.test.mjs") continue;
    readFileSync(file, "utf8").split("\n").forEach((line, i) => {
      if (!/^\s*\/\//.test(line) && /process\.argv\[1\]/.test(line) && /import\.meta\.url|\bself\b/.test(line) && !/realpathSync\(process\.argv\[1\]\)/.test(line)) f.push({ check: "inngang", file: rel, line: i + 1, message: "Sammenligner process.argv[1] med stien til skriptet uten å løse opp symlenkene. Gjennom en symlenke kjører da ingenting, med exit 0. Bruk realpathSync på begge sider" });
    });
  }
  return f;
}

// Versjonene av malen og sjekken pluginen forvaltning er laget for (plugins/forvaltning/malen.json). Hooken ved starten
// av økta og trappa holder et kunderepo mot dem, så de er aldri eldre enn det malen har på main. Sjekken finnes her.
export const MALEN = "plugins/forvaltning/malen.json";
export const MAL_RAW = "https://raw.githubusercontent.com/Neo-Systems-AI/neo-forvaltning-mal/main";
export const MAL_GIT = "https://github.com/Neo-Systems-AI/neo-forvaltning-mal.git";
const XYZ = /^\d+\.\d+\.\d+$/;

export function checkMalenJson(root) {
  if (!existsSync(join(root, "plugins/forvaltning"))) return [];
  let m;
  try {
    m = JSON.parse(readFileSync(join(root, MALEN), "utf8"));
  } catch (e) {
    return [{ check: "malen", file: MALEN, message: `Mangler eller er ikke gyldig JSON (${e.message}). Den har { "mal": "<VERSION i malen>", "sjekk": "<sjekken malen låser>" }` }];
  }
  const f = [];
  for (const k of ["mal", "sjekk"]) if (!XYZ.test(String(m?.[k] ?? ""))) f.push({ check: "malen", file: MALEN, message: `${k} er ikke x.y.z` });
  const bygget = JSON.parse(readFileSync(join(root, "check/package.json"), "utf8")).version;
  if (!f.length && sammenlign(m.sjekk, bygget) > 0) f.push({ check: "malen", file: MALEN, message: `sjekk er ${m.sjekk}, men check/ er ${bygget}. Sett sjekk til versjonen malen låser` });
  return f;
}

// Malen på main: VERSION og sjekken som er låst i .claude/method.json, og at VERSION er tagget (v<versjon>), så
// /forvaltning:oppdater har en fast versjon å slå sammen fra. hent(fil) gir teksten, harTag(tag) om taggen finnes i
// malen, og harSjekkTag(tag) om taggen finnes her.
//
// Når en runde har både en ny sjekk og en ny mal, venter de på hverandre: malen låser sjekken fra taggen
// sjekk-v<versjon>, som settes på merge-commiten her, og pluginen er laget for en mal som ikke er merget. Da går
// pluginen først: så lenge sjekken malen.json viser til, ikke er tagget her, kan malen ikke låse den, og en mal som
// ikke er merget, er et notat med rekkefølgen, ikke rødt. Når taggen finnes, er det rødt til malen er merget og tagget.
export async function checkMalen(root, hent, harTag = async () => true, harSjekkTag = async () => true) {
  if (!existsSync(join(root, MALEN))) return [];
  const m = JSON.parse(readFileSync(join(root, MALEN), "utf8"));
  const mal = String(await hent("VERSION")).trim();
  const las = /sjekk-v(\d+\.\d+\.\d+)/.exec(await hent(".claude/method.json"))?.[1];
  const f = [];
  if (!XYZ.test(mal) || !las) return [{ check: "malen", file: MALEN, message: `Fant ikke versjonen (${mal}) eller sjekken som er låst i malen` }];
  if (!(await harTag(`v${mal}`))) f.push({ check: "malen", file: MALEN, message: `Malen er på ${mal} på main, men taggen v${mal} finnes ikke. Tag merge-commiten i malen: git tag -a v${mal} -m "neo-forvaltning-mal ${mal}" <commit> && git push origin v${mal}` });
  // Pluginen kan ikke merges før malen den er laget for, er merget og tagget: /forvaltning:oppdater slår sammen fra taggen.
  if (XYZ.test(m.mal ?? "") && sammenlign(m.mal, mal) > 0 && !(await harTag(`v${m.mal}`))) {
    const venterPaSjekken = XYZ.test(m.sjekk ?? "") && sammenlign(m.sjekk, las) > 0 && !(await harSjekkTag(`sjekk-v${m.sjekk}`));
    if (venterPaSjekken) f.push({ level: "note", check: "malen", file: MALEN, message: `mal er ${m.mal} og sjekk er ${m.sjekk}, og malen på main er på ${mal} med sjekken ${las}. Malen ${m.mal} låser sjekken ${m.sjekk}, som først får taggen sin her. Rekkefølgen: merge denne, sett taggen sjekk-v${m.sjekk} på merge-commiten, merge malen ${m.mal}, og sett taggen v${m.mal} der` });
    else f.push({ check: "malen", file: MALEN, message: `mal er ${m.mal}, men malen er på ${mal} på main, og taggen v${m.mal} finnes ikke. Merge malen ${m.mal} og tagg merge-commiten (v${m.mal}) før denne merges` });
  }
  if (XYZ.test(m.mal ?? "") && sammenlign(m.mal, mal) < 0) f.push({ check: "malen", file: MALEN, message: `mal er ${m.mal}, men malen er på ${mal}. Sett mal til ${mal}, og bump forvaltning` });
  if (XYZ.test(m.sjekk ?? "") && sammenlign(m.sjekk, las) < 0) f.push({ check: "malen", file: MALEN, message: `sjekk er ${m.sjekk}, men malen låser ${las}. Sett sjekk til ${las}, og bump forvaltning` });
  return f;
}

// Det som aldri skal stå i et offentlig repo. Kundenavn holdes ute ved review; her står det som kan sjekkes.
export const INTERNAL = [
  { re: /\.ghe\.com/i, why: "en intern GitHub-vert" },
  { re: /Neo-Systems-AS\//, why: "et internt repo" },
  { re: /\b(memory|methods)#\d+/, why: "en intern PR" },
  { re: /\/Users\/[a-z]/i, why: "en lokal sti" },
  { re: /~\/Code\//, why: "en lokal sti" },
  { re: /\bkv-neo[\w-]*/i, why: "et nøkkelhvelv" },
];

const SKIP = new Set([".git", "node_modules"]);
const walk = (dir) =>
  readdirSync(dir).flatMap((n) => {
    if (SKIP.has(n)) return [];
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

const readJson = (root, file, findings, check) => {
  try {
    return JSON.parse(readFileSync(join(root, file), "utf8"));
  } catch (e) {
    findings.push({ check, file, message: existsSync(join(root, file)) ? `Ikke gyldig JSON: ${e.message}` : "Mangler" });
    return null;
  }
};

export function run(root) {
  const f = [];
  const market = readJson(root, ".claude-plugin/marketplace.json", f, "manifests");
  if (market) {
    for (const k of ["name", "owner", "plugins"]) if (!market[k]) f.push({ check: "manifests", file: ".claude-plugin/marketplace.json", message: `«${k}» mangler` });
    const folders = existsSync(join(root, "plugins")) ? readdirSync(join(root, "plugins"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) : [];
    const entries = new Map((market.plugins ?? []).map((p) => [p.name, p]));
    for (const dir of folders) if (!entries.has(dir)) f.push({ check: "listed", file: `plugins/${dir}`, message: "Står ikke i marketplace.json, så ingen kan installere den" });
    for (const [name, entry] of entries) {
      const mf = ".claude-plugin/marketplace.json";
      if (entry.source !== `./plugins/${name}`) f.push({ check: "listed", file: mf, message: `${name}: source skal være ./plugins/${name}, ikke ${entry.source}` });
      if (!folders.includes(name)) {
        f.push({ check: "listed", file: mf, message: `${name}: mappa plugins/${name} finnes ikke` });
        continue;
      }
      const pf = `plugins/${name}/.claude-plugin/plugin.json`;
      const plugin = readJson(root, pf, f, "manifests");
      if (!plugin) continue;
      if (plugin.name !== name) f.push({ check: "manifests", file: pf, message: `name er «${plugin.name}», mappa er «${name}»` });
      if (!plugin.description) f.push({ check: "manifests", file: pf, message: `${name}: beskrivelsen mangler i plugin.json` });
      if (entry.description !== undefined) f.push({ check: "manifests", file: mf, message: `${name}: beskrivelsen står i plugin.json; ta den bort fra marketplace.json, så den står ett sted` });
      if (!plugin.license) f.push({ check: "manifests", file: pf, message: `${name}: lisensen mangler. Repoet er offentlig, og uten lisens kan ingen bruke det` });
      if (!plugin.version || plugin.version !== entry.version) {
        f.push({ check: "versions", file: pf, message: `${name}: ${plugin.version ?? "ingen versjon"} i plugin.json, ${entry.version ?? "ingen versjon"} i marketplace.json. Bump begge, ellers ser ingen endringen` });
      }
      const hf = `plugins/${name}/hooks/hooks.json`;
      if (existsSync(join(root, hf))) {
        const hooks = readJson(root, hf, f, "hooks");
        for (const cmd of JSON.stringify(hooks ?? {}).match(/\$\{CLAUDE_PLUGIN_ROOT\}\/[^\s"\\]+/g) ?? []) {
          const rel = cmd.replace("${CLAUDE_PLUGIN_ROOT}/", "");
          if (!existsSync(join(root, "plugins", name, rel))) f.push({ check: "hooks", file: hf, message: `Hooken nevner ${rel}, som ikke finnes. En hook som ikke laster, feiler stille` });
        }
      }
    }
  }
  for (const file of walk(root)) {
    const rel = relative(root, file);
    if (rel === "scripts/check.mjs" || rel === "scripts/check.test.mjs" || rel.startsWith("check/node_modules/")) continue;
    const text = readFileSync(file, "utf8");
    text.split("\n").forEach((line, i) => {
      for (const { re, why } of INTERNAL) if (re.test(line)) f.push({ check: "public", file: rel, line: i + 1, message: `Linja nevner ${why}. Repoet er offentlig` });
    });
  }
  const plugins = existsSync(join(root, "plugins")) ? readdirSync(join(root, "plugins"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) : [];
  for (const p of plugins) {
    const kf = `plugins/${p}/${MANIFEST}`;
    if (!existsSync(join(root, kf))) f.push({ check: "config", file: kf, message: "Mangler. Hver plugin har et manifest som sier hva den er mot Neo, og hva den leser fra .claude/neo.config.json, også når det er ingenting ({ \"plugin\": \"<navn>\" })" });
    else {
      const m = readJson(root, kf, f, "config");
      if (m && typeof m === "object") f.push(...checkManifest(root, p, m));
    }
  }
  f.push(...checkModell(root));
  f.push(...checkOppskrifter(root));
  for (const b of blokker(root)) {
    const at = relative(root, b.file);
    if (b.missing) f.push({ check: "skills", file: at, message: `Kopierer ${b.doc}#${b.id}, som ikke finnes i plugins/${b.plugin}. Rett stien eller overskriften i blokken` });
    else if (!b.same) f.push({ check: "skills", file: at, message: `Blokken fra ${b.doc}#${b.id} er ikke lik avsnittet i dokumentet. Dokumentet er kilden: endre det der, og kjør node scripts/sync-shared.mjs` });
  }
  if (existsSync(join(root, "shared"))) {
    for (const i of plan(root)) {
      const at = `plugins/${i.plugin}/scripts/lib/${i.mod}`;
      if (i.missing) f.push({ check: "config", file: `plugins/${i.plugin}`, message: `Importerer lib/${i.mod}, som ikke finnes i shared/` });
      else if (i.unused) f.push({ check: "config", file: at, message: "Ingen skript eller skill i pluginen bruker den. Kjør node scripts/sync-shared.mjs" });
      else if (!i.same) f.push({ check: "config", file: at, message: `Ikke lik ${i.mod === "neo-typer.json" ? "" : "shared/"}${i.mod}. Kjør node scripts/sync-shared.mjs` });
    }
  }
  f.push(...checkMalenJson(root));
  f.push(...checkSkillRefs(root, plugins, walk(root)));
  f.push(...checkEntry(root, walk(root)));
  f.push(...checkDocs(root));
  f.push(...checkSkills(root, plugins));
  return f.map((x) => ({ level: "fail", ...x }));
}

const esc = (s) => String(s).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");

export function summary(findings) {
  const rows = CHECKS.map(({ name, about }) => {
    const n = findings.filter((x) => x.check === name).length;
    return `| ${name} | ${about} | ${n ? `❌ ${n} å rette` : "✅ ok"} |`;
  });
  const details = findings.length ? `\n<details><summary>Funnene</summary>\n\n${findings.map((x) => `- ❌ \`${x.file}${x.line ? `:${x.line}` : ""}\`: ${x.message}`).join("\n")}\n</details>\n` : "";
  return `## Repoet\n\n| Sjekk | Hva den sjekker | Resultat |\n|---|---|---|\n${rows.join("\n")}\n${details}`;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const root = args.includes("--root") ? args[args.indexOf("--root") + 1] : process.cwd();
  const mal = args.includes("--mal") ? args[args.indexOf("--mal") + 1] : null;
  const hent = async (fil) => {
    if (mal) return readFileSync(join(mal, fil), "utf8");
    const res = await fetch(`${MAL_RAW}/${fil}`);
    if (!res.ok) throw new Error(`${MAL_RAW}/${fil} → ${res.status}`);
    return res.text();
  };
  const harTag = async (tag) => {
    const ut = mal ? execFileSync("git", ["-C", mal, "tag", "-l", tag], { encoding: "utf8" }) : execFileSync("git", ["ls-remote", "--tags", MAL_GIT, `refs/tags/${tag}`], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 30_000 });
    return ut.trim().length > 0;
  };
  // Taggene for sjekken ligger i dette repoet. En klone uten taggene (CI) spør origin.
  const harSjekkTag = async (tag) => {
    if (execFileSync("git", ["-C", root, "tag", "-l", tag], { encoding: "utf8" }).trim()) return true;
    return execFileSync("git", ["-C", root, "ls-remote", "--tags", "origin", `refs/tags/${tag}`], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 30_000 }).trim().length > 0;
  };
  const alle = run(root);
  try {
    alle.push(...(await checkMalen(root, hent, harTag, harSjekkTag)).map((x) => ({ level: "fail", ...x })));
  } catch (e) {
    alle.push({ level: "fail", check: "malen", file: MALEN, message: `Fikk ikke lest malen: ${e.message}. Kjør med --mal <klone av malen>` });
  }
  // Et notat sier fra uten å stoppe: rekkefølgen for merge når sjekken og malen kommer i samme runde.
  const findings = alle.filter((x) => x.level !== "note");
  for (const x of alle.filter((x) => x.level === "note")) console.log(`ℹ ${x.file}: ${x.message}`);
  for (const x of findings) console.log(`✗ ${x.file}${x.line ? `:${x.line}` : ""}: ${x.message}`);
  if (args.includes("--annotate")) for (const x of findings) console.log(`::error file=${x.file}${x.line ? `,line=${x.line}` : ""},title=${x.check}::${esc(x.message)}`);
  if (args.includes("--summary")) {
    const text = summary(findings);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
    else console.log(text);
  }
  if (!findings.length) console.log("Ingen funn.");
  process.exit(findings.length ? 1 : 0);
}
