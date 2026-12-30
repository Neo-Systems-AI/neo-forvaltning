// Planen til PR-en, satt sammen av svarene fra Neo (`konfig.mjs plan`): planen per fil fra `plan-set` og det
// sandkassen har uten fil fra `not-in-files`. Skriptet vurderer ingenting selv: hva som endres, og om det går, er
// Neo sitt svar. Før gjennomføringen sammenlignes en ny plan med den committede: samme handling, samme endringer og
// det samme i tillegg for hver fil.

// Det som sammenlignes: per fil handlingen, endringene og det gjennomføringen gjør i tillegg. `planHash` er med, men
// sammenlignes ikke: den endres når sandkassen endres, også når planen er den samme.
export const summary = (plans) =>
  plans.map((p) => ({
    path: p.path,
    action: p.action,
    changes: p.changes ?? [],
    notRemoved: p.notRemoved ?? [],
    deferredSteps: p.deferredSteps ?? false,
    reasons: p.reasons ?? [],
    funn: (p.funn ?? []).map((f) => f.melding ?? f.regel),
    geoSources: (p.geoSources ?? []).filter((g) => g.status !== "available").map(({ sourceKey, status }) => ({ sourceKey, status })),
    accessGroups: p.accessGroups && p.accessGroups.outcome !== "same" ? p.accessGroups : null,
    takesDefaultFrom: p.takesDefaultFrom ?? null,
    sandboxBindings: (p.sandboxBindings ?? []).map(({ nodeId, wanted, binding }) => ({ nodeId, wanted, binding })),
    removedSampleResponses: p.removedSampleResponses ?? [],
    ukoblet: (p.orgBindings ?? []).filter((b) => !b.binding).map((b) => b.nodeId),
    advarsler: (p.advarsler ?? []).map((a) => a.melding),
    planHash: p.planHash ?? null,
  }));

// Det planen sier om fila utover endringene i den: det som mangler i sandkassen, og det gjennomføringen gjør i tillegg.
// Det gjelder også en uendret fil.
const KILDE = { missing: "finnes ikke i sandkassen", disabled: "er slått av i sandkassen", computed: "regnes ut av flyten, så bare kjøringen kan svare" };
const navn = (l) => (l ?? []).map((x) => `«${x}»`).join(", ") || "ingen";
export function merknader(p) {
  const g = p.accessGroups;
  return [
    ...p.funn.map((f) => `Funn: ${f}`),
    ...p.advarsler.map((a) => `Advarsel, som ikke stopper noe: ${a}`),
    ...p.geoSources.map((k) => `Kartkilden \`${k.sourceKey}\` ${KILDE[k.status] ?? `har statusen ${k.status}`}.`),
    ...(g?.outcome === "differs" ? [`Tilgangsgruppene på sakstypen er ${navn(g.current)} i sandkassen og ${navn(g.wanted)} i fila. Gjennomføringen endrer dem ikke.`] : []),
    ...(g?.outcome === "link" && g.missing?.length ? [`Tilgangsgruppene ${navn(g.missing)} finnes ikke, og lages tomme. Gruppene i sandkassen er ${navn(g.organizationGroups)}.`] : []),
    ...(p.takesDefaultFrom ? [`Visningen blir standard for lista, i stedet for «${p.takesDefaultFrom}».`] : []),
    ...p.sandboxBindings.map((b) => `Steget \`${b.nodeId}\` får sandkassens egen integrasjon \`${b.binding}\`, fordi \`${b.wanted}\` i fila ikke finnes der.`),
    ...(p.ukoblet.length ? [`Koblingen settes i organisasjonen, og disse stegene er ikke koblet der: ${navn(p.ukoblet)}. De skrives ukoblet.`] : []),
    ...(p.removedSampleResponses.length ? [`Prøvesvaret slettes på steg som er borte: ${navn(p.removedSampleResponses)}.`] : []),
    ...(p.deferredSteps ? ["Fila skrives på nytt etter sakstypene: noe i den venter på en sakstype som kobler den."] : []),
  ];
}

const show = (v) => {
  const s = v === undefined ? "–" : JSON.stringify(v);
  return (s.length > 60 ? `${s.slice(0, 57)}…` : s).replaceAll("|", "\\|");
};

export function markdown({ plans, notInFiles }) {
  const s = summary(plans);
  const count = (a) => s.filter((p) => p.action === a).length;
  const out = [
    "# Planen mot sandkassen",
    "",
    `Neo har prøvd hver fil uten å lagre: ${count("create")} nye, ${count("update")} endret, ${count("unchanged")} uendret, ${count("rejected")} avvist.`,
    "",
  ];
  const rejected = s.filter((p) => p.action === "rejected");
  if (rejected.length) {
    out.push("## Avvist", "", "Disse kan ikke gjennomføres før de er rettet.", "");
    for (const p of rejected) out.push(`- \`${p.path}\`: ${p.reasons.join("; ")}`);
    out.push("");
  }
  const changed = s.filter((p) => p.action === "create" || p.action === "update");
  if (changed.length) {
    out.push("## Endringene", "");
    for (const p of changed) {
      out.push(`### \`${p.path}\` (${p.action === "create" ? "ny" : "endret"})`, "");
      if (p.changes.length) {
        out.push("| Felt | Før | Etter |", "|---|---|---|");
        for (const c of p.changes) out.push(`| \`${c.path}\` | ${show(c.before)} | ${show(c.after)} |`);
        out.push("");
      }
      if (p.notRemoved.length) out.push(`Fjernet i fila, men blir stående i Neo: ${p.notRemoved.join(", ")}.`, "");
    }
  }
  const sagt = s.filter((p) => p.action !== "rejected" && merknader(p).length);
  if (sagt.length) {
    out.push("## Det planen sier i tillegg", "");
    for (const p of sagt) for (const m of merknader(p)) out.push(`- \`${p.path}\`: ${m}`);
    out.push("");
  }
  if (notInFiles) {
    const objects = notInFiles.objects ?? [];
    const problems = notInFiles.problems ?? [];
    out.push("## Ikke styrt fra repoet", "");
    out.push(objects.length ? "Dette finnes i sandkassen uten en fil her. Gjennomføringen rører det ikke." : "Alt i sandkassen har en fil her.", "");
    for (const o of objects) out.push(`- ${o.kind} «${o.key}» (\`${o.path}\`)`);
    for (const p of problems) out.push(`- ${p.kind} «${p.key}»: ${p.problem}`);
    out.push("");
  }
  return out.join("\n");
}

// Det gjennomføringen gjør utover endringene i fila. Neo stopper også om det er et annet enn i planen den får hashen fra.
const ogsaa = (p) =>
  JSON.stringify([
    p.takesDefaultFrom ?? null,
    p.accessGroups?.outcome === "link" ? (p.accessGroups.missing ?? []) : [],
    p.sandboxBindings ?? [],
    p.removedSampleResponses ?? [],
    p.deferredSteps ?? false,
  ]);

// Forskjellene mellom den committede planen og nye svar, per fil. Tom liste: planen er den samme. En fil som var ny eller
// endret i den committede planen og nå er uendret, er alt skrevet: greina ble gjennomført under løkka, og main
// gjennomføres etter merge. Den er ikke en forskjell, og hoppes over.
export function differences(approved, plans) {
  const now = new Map(summary(plans).map((p) => [p.path, p]));
  const diffs = [];
  for (const a of approved) {
    const n = now.get(a.path);
    if (!n) diffs.push(`${a.path}: mangler i den nye planen`);
    else if (n.action === "unchanged" && (a.action === "create" || a.action === "update")) {
      // alt skrevet
    } else if (n.action !== a.action) diffs.push(`${a.path}: var ${a.action}, er nå ${n.action}`);
    else if (JSON.stringify(n.changes) !== JSON.stringify(a.changes)) diffs.push(`${a.path}: endringene er ikke de samme som i den committede planen`);
    else if ((n.action === "create" || n.action === "update") && ogsaa(n) !== ogsaa(a)) diffs.push(`${a.path}: det gjennomføringen gjør i tillegg, er ikke det samme som i den committede planen`);
    else if ((n.action === "create" || n.action === "update") && n.ukoblet.some((id) => !(a.ukoblet ?? []).includes(id))) diffs.push(`${a.path}: et steg som var koblet i den committede planen, er ikke koblet lenger`);
    now.delete(a.path);
  }
  for (const path of now.keys()) diffs.push(`${path}: var ikke med i den committede planen`);
  return diffs;
}
