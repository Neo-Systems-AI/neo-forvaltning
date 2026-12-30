// Tilgangene maskinklienten trenger i Neo: raden i skjemaet under API-klienter, ressursen, og handlingene som krysses
// av. `forvaltning:start` har den samme tabellen med det hver tilgang brukes til, og en test holder dem like.
const LES_SKRIV = { Se: "read", Opprette: "create", Endre: "update" };
const FORVALT = { Se: "read", Forvalte: "manage" };
export const TILGANGER = [
  ["Saksoppsett og flyter", "workflow", LES_SKRIV],
  ["Saksfelt", "custom_field", LES_SKRIV],
  ["Maler", "template", LES_SKRIV],
  ["Instruksjoner", "instruction", LES_SKRIV],
  ["Saksdatainstrukser", "case_run_instruction", LES_SKRIV],
  ["Saksdatamaler", "case_data_template", LES_SKRIV],
  ["Veivisere", "case_wizard", LES_SKRIV],
  ["Relasjonsvisninger", "relation_view", LES_SKRIV],
  ["Hendelsestyper", "flow_event_type", LES_SKRIV],
  ["Skjemaer", "form", LES_SKRIV],
  ["Dataflyt", "stream", FORVALT],
  ["Varslingsoppsett", "notification_policy", FORVALT],
  ["Saksnummer", "case_number_pattern", FORVALT],
  ["Felles visninger", "saved_view", { Se: "read", Forvalte: "manage_global" }],
  ["Rapporter", "report", LES_SKRIV],
  ["Dashbord", "dashboard", LES_SKRIV],
  ["Kartkilder", "geo_source", { Se: "read" }],
];

// Det klienten mangler, per rad: [{ rad, handlinger }]. `scope` er scopene i svaret med tokenet, skilt med mellomrom.
export function manglerTilgang(scope) {
  const har = new Set(String(scope ?? "").split(/\s+/).filter(Boolean));
  return TILGANGER.map(([rad, ressurs, h]) => ({ rad, handlinger: Object.keys(h).filter((navn) => !har.has(`${ressurs}:${h[navn]}`)) })).filter((r) => r.handlinger.length);
}
