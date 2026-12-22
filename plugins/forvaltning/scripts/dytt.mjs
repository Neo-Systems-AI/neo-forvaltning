#!/usr/bin/env node
// Dytten ved starten av økta (SessionStart): én linje når kunderepoet og pluginen ikke er i takt, ellers ingenting.
// Den sammenligner `verktoy.mal` i kunde.yaml og sjekken som er låst i .claude/method.json med versjonene pluginen er
// laget for (malen.json). Ingen nett, ingen kall til claude, og den stopper ingenting: alt som ikke kan leses, gir
// ingen linje. /forvaltning:oppdater ser resten.
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { avvik, finnRepo, linje, pluginen, repoet } from "./versjoner.mjs";

export function dytt(cwd, plugin = pluginen()) {
  const root = cwd ? finnRepo(cwd) : null;
  return root ? linje(avvik(repoet(root), plugin)) : null;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const input = JSON.parse(readFileSync(0, "utf8") || "{}");
    const tekst = dytt(input.cwd ?? process.cwd());
    if (tekst) console.log(JSON.stringify({ systemMessage: tekst, hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: tekst } }));
  } catch {}
  process.exit(0);
}
