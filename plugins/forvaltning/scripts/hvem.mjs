#!/usr/bin/env node
// Hvem personen er, uten å spørre om det repoet vet: brukeren som er logget inn i gh på verten der repoets origin
// ligger, holdt mot forvalteren og løsningseieren i kunde.yaml, og mot dem som står under «De som forvalter oppsettet» i
// felles/forstaelse/roller-og-tilgang.md. Skriptet kaller alltid gh med verten til origin, så en innlogging på en annen
// vert aldri svarer for repoet. Bare lesing.
//
//   node hvem.mjs [--json]
//
// Exit: 0 lest · 1 gh svarte ikke · 2 feil bruk, eller ikke i et repo med origin.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { repoRoot } from "./lib/neo-config.mjs";
import { host } from "./check-setup.mjs";
import { readKunde } from "./sjekk.mjs";

export class Usage extends Error {}

export const ROLLER = "felles/forstaelse/roller-og-tilgang.md";
export const OVERSKRIFT = "De som forvalter oppsettet";

const lik = (a, b) => typeof a === "string" && typeof b === "string" && a.trim().replace(/^@/, "").toLowerCase() === b.trim().replace(/^@/, "").toLowerCase();

// Teksten under overskriften, fram til neste overskrift på samme eller høyere nivå. Null når overskriften mangler.
export function under(md, overskrift = OVERSKRIFT) {
  const lines = String(md ?? "").split("\n");
  const i = lines.findIndex((l) => new RegExp(`^#{1,6}\\s+${overskrift}\\s*$`, "i").test(l));
  if (i < 0) return null;
  const nivaa = /^#+/.exec(lines[i])[0].length;
  const slutt = lines.findIndex((l, j) => j > i && new RegExp(`^#{1,${nivaa}}\\s`).test(l));
  return lines.slice(i + 1, slutt < 0 ? undefined : slutt).join("\n");
}

/**
 * Hvem den innloggede er i repoet, og om start må spørre. Ren.
 *
 * - `login`: brukeren gh er logget inn som, på verten til origin;
 * - `kunde`: kunde.yaml som data ({ forvalter: { navn, github }, losningseier: { navn, github } });
 * - `roller`: teksten i roller-og-tilgang.md, eller null når fila mangler.
 */
export function hvem({ login, kunde = {}, roller = null }) {
  const forvalter = kunde?.forvalter ?? {};
  const losningseier = kunde?.losningseier ?? {};
  const del = roller === null ? null : under(roller);
  const staar = del !== null && new RegExp(`(^|[^A-Za-z0-9-])@?${login.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z0-9-]|$)`, "i").test(del);
  const erForvalter = lik(forvalter.github, login);
  const erLosningseier = lik(losningseier.github, login);
  const rolle = erForvalter ? "forvalteren" : erLosningseier ? "løsningseieren" : null;
  const spor = !rolle && !staar;
  const hvorfor = !forvalter.github ? "forvalter.github står ikke i kunde.yaml" : !rolle && !staar ? `${login} er ikke forvalteren (${forvalter.github}) eller løsningseieren i kunde.yaml, og står ikke under «${OVERSKRIFT}»` : null;
  return { login, rolle, forvalter: { navn: forvalter.navn ?? null, github: forvalter.github ?? null }, overskriften: roller === null ? "fila-mangler" : del === null ? "mangler" : staar ? "staar" : "staar-ikke", spor, ...(spor ? { hvorfor } : {}) };
}

export function render(h, { vert }) {
  const out = [`Innlogget i gh på ${vert}: ${h.login}`];
  out.push(`Forvalteren i kunde.yaml: ${h.forvalter.github ? `${h.forvalter.navn ?? "uten navn"} (${h.forvalter.github})` : "ikke fylt ut"}${h.rolle ? `. ${h.login} er ${h.rolle}` : ""}`);
  out.push(`«${OVERSKRIFT}» i ${ROLLER}: ${{ "fila-mangler": "fila mangler", mangler: "overskriften mangler", staar: `${h.login} står der, med rollen og det hen kan`, "staar-ikke": `${h.login} står ikke der` }[h.overskriften]}`);
  out.push("");
  if (h.spor) out.push(`→ Spør én gang om rollen, og hva personen kan fra før: ${h.hvorfor}.`);
  else if (h.overskriften === "staar") out.push("→ Spør ikke om hvem personen er: repoet vet det.");
  else out.push(`→ Spør ikke om hvem personen er: kunde.yaml sier at ${h.login} er ${h.rolle}. ${h.overskriften === "staar-ikke" ? `Skriv ${h.login} inn under «${OVERSKRIFT}»` : `Lag overskriften «${OVERSKRIFT}» i ${ROLLER}, og skriv ${h.login} inn`}, med rollen fra kunde.yaml.`);
  return out.join("\n");
}

const kjor = (name, args) => execFileSync(name, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 30_000 }).trim();

export function main(argv, { log = console.log, cmd = kjor, cwd = process.cwd() } = {}) {
  if (argv.some((a) => a !== "--json")) throw new Usage("Bruk: node hvem.mjs [--json]");
  let root, vert;
  try {
    root = repoRoot(cwd);
    vert = host(cmd("git", ["-C", root, "remote", "get-url", "origin"]));
  } catch (e) {
    throw new Usage(`Fant ikke origin for repoet: ${String(e.message).split("\n")[0]}. Uten repo ennå: gh api user --hostname <verten der repoet skal ligge> --jq .login`);
  }
  if (!vert) throw new Usage("Adressen til origin har ingen vert. Sett den med git remote set-url origin <adressen til repoet>");
  let login;
  try {
    login = cmd("gh", ["api", "user", "--hostname", vert, "--jq", ".login"]);
  } catch (e) {
    throw new Error(`gh svarte ikke for ${vert}: ${String(e.stderr || e.message).trim().split("\n")[0]}. Logg inn med gh auth login --hostname ${vert}`);
  }
  const kunde = existsSync(join(root, "kunde.yaml")) ? readKunde(root).data : {};
  const fil = join(root, ROLLER);
  const h = hvem({ login, kunde, roller: existsSync(fil) ? readFileSync(fil, "utf8") : null });
  if (argv.includes("--json")) log(JSON.stringify({ vert, ...h }, null, 2));
  else log(render(h, { vert }));
  return 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exitCode = e instanceof Usage ? 2 : 1;
  }
}
