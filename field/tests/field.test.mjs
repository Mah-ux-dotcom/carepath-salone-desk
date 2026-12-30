// CarePath Field tests: the page's danger-sign rules and visit log, its network, and a
// full cross-site run where Field's agent asks the CarePath Salone Desk (a different
// origin) after a consent card. The Desk's real network and shared reads run here too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { buildToolTable, runAgent } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { ScriptedModel } from "../../tests/scripted_model.mjs";

/** Tool messages of one model call, parsed when they are JSON and kept as text when not. */
function toolMessages(model, index) {
  return model.calls[index].messages.filter(m => m.role === "tool").map(m => { try { return JSON.parse(m.content); } catch { return m.content; } });
}

const FIELD = "https://carepath-field-nfe4.onrender.com";
const DESK = "https://mah-ux-dotcom.github.io";
const DESK_NET = `${DESK}/carepath-salone-desk/carepath_desk`;

// Node's fetch cannot read file: URLs; the Desk's engine loads its data with fetch().
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const href = String(url);
  if (!href.startsWith("file:")) return realFetch(url, init);
  try { const body = await readFile(new URL(href), "utf8"); return { ok: true, status: 200, url: href, text: async () => body, json: async () => JSON.parse(body) }; }
  catch { return { ok: false, status: 404, url: href, text: async () => "" }; }
};
// A small in-memory localStorage, as a browser has.
const store = new Map();
globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };

const { App, assess, GROUPS } = await import("../js/field.js");
const { registerActions } = await import("../site-actions.js");
const json = async p => JSON.parse(await readFile(new URL(p, import.meta.url), "utf8"));

async function fieldSetup() {
  const config = await json("../carepath_field.network.json");
  const manifest = await json("../agent-manifest.json");
  const network = new AgentNetwork(config, "carepath_field");
  const registry = new ActionRegistry();
  await registerActions({ register: registry.register.bind(registry, { base: FIELD, network: "carepath_field" }) });
  return { config, manifest, network, registry };
}

/** The Desk as a partner: its published network, run with only the reads its bridge shares. */
async function deskSession(model) {
  const config = await json("../../carepath_desk.network.json");
  const network = new AgentNetwork(config, "carepath_desk");
  const registry = new ActionRegistry();
  const bridge = await import("../../bridge/bridge-actions.js");
  const shared = [];
  await bridge.registerActions({ register: d => shared.push(d) });
  for (const d of shared) {
    assert.ok(d.callerOrigins.includes("*") || d.callerOrigins.includes(FIELD), `${d.name} not shared with Field`);
    registry.register({ base: DESK, network: "carepath_desk" }, d);
  }
  const manifest = await json("../../agent-manifest.json");
  const ctx = { network, manifest, actions: registry, baseOrigin: DESK, displayOrigin: new URL(DESK).host, trace: new TraceBus(), isTop: false, frontMan: network.findFrontMan(), history: [], llm: model };
  return {
    shared: shared.map(d => d.name),
    invoke: async request => ({ result: await runAgent(ctx, ctx.frontMan, request.user_message.text, null, []), slyData: {} }),
  };
}

test("danger-sign rules: any WHO sign means refer now; unknown signs are refused", () => {
  assert.equal(assess("child", []).urgent, false);
  const r = assess("pregnant", ["headache_vision", "swelling"]);
  assert.equal(r.urgent, true);
  assert.deepEqual(r.found, ["Severe headache with blurred vision", "Swollen face or hands"]);
  assert.match(r.advice, /^DANGER SIGN\. Refer now: call 112/);
  assert.equal(assess("child", ["bleeding"]).ok, false, "bleeding is not a child IMCI general sign key");
  assert.equal(assess("teen", []).ok, false);
  // IMCI general danger signs for children 2 months to 5 years: exactly these five.
  assert.deepEqual(Object.keys(GROUPS.child.signs), ["cannot_drink", "vomits_all", "had_fits", "lethargic", "fitting_now"]);
});

test("visits are saved on the device with no names, listed newest first, and export to CSV", () => {
  const before = App.page.listVisits().total;
  assert.equal(App.page.recordVisit({ village: "", group: "child", signs: [] }).ok, false);
  const a = App.page.recordVisit({ village: "Kasse", group: "child", signs: ["vomits_all"], referral: "Bo Govt. Hospital" });
  const b = App.page.recordVisit({ village: "Jimmi", group: "adult", signs: [] });
  assert.ok(a.ok && b.ok && a.savedOnThisDevice);
  const list = App.page.listVisits({ limit: 5 });
  assert.equal(list.total, before + 2);
  assert.equal(list.visits[0].village, "Jimmi");
  assert.equal(App.page.listVisits({ urgentOnly: true }).visits[0].village, "Kasse");
  const csv = App.page.csv();
  assert.match(csv.split("\n")[0], /^"id","date","village"/);
  assert.match(csv, /"Kasse","Child \(2 months to 5 years\)","Vomits everything","yes","Bo Govt\. Hospital"/);
  assert.ok(JSON.parse(store.get("carepath.field.visits.v1")).length >= 2);
});

test("network: valid, calls only the Desk, keeps the partner and safety rules", async () => {
  const { config, manifest, network } = await fieldSetup();
  assert.deepEqual(validateNetwork(network).errors, []);
  assert.deepEqual(manifest.allowed_peers, [DESK]);
  assert.equal(manifest.peer_policy.mode, "closed");
  assert.equal(config.link_labels[DESK_NET], "CarePath Salone Desk");
  const spec = network.getAgentSpec(network.findFrontMan());
  assert.ok(spec.tools.includes(DESK_NET));
  for (const line of ["Never put names, emails, phone numbers or booking codes in a request.", "Call each partner at most once per visitor message.",
    "never diagnose, never suggest medicines or doses", "call website_check_danger_signs", "carepath_salone_desk_carepath_desk"]) {
    assert.ok(spec.instructions.includes(line), `lost: ${line}`);
  }
});

test("cross-site: Field checks signs, asks the Desk after a consent card, and the Desk answers from the official data", async () => {
  const { network, registry, manifest } = await fieldSetup();
  const cards = [];
  const resolved = [];
  // One script for both sites' model calls, in the order they happen.
  const model = new ScriptedModel([
    // Field front agent
    { tool: "website_check_danger_signs", arguments: { group: "pregnant", signs: ["headache_vision"] } },
    { tool: "carepath_salone_desk_carepath_desk", arguments: { request: "Nearest hospital to Kasse" } },
    // Desk front agent (on the Desk's own network, with only its shared reads)
    { tool: "website_find_nearest_facilities", arguments: { place: "Kasse", types: ["HOSPITAL"], limit: 1 } },
    { text: "Nearest hospital: Bo Government Hospital, 30 km straight-line. Source: MoHS & GRID3." },
    // Field front agent again
    { text: "DANGER SIGN. Refer now: call 112. The CarePath Salone Desk says the nearest hospital is listed above." },
  ]);
  let desk;
  const ctx = {
    network, manifest, actions: registry, baseOrigin: FIELD, displayOrigin: new URL(FIELD).host, trace: new TraceBus(), isTop: true,
    frontMan: network.findFrontMan(), history: [], llm: model, confirmWebsiteActions: async () => "approve",
    requestConsent: async card => { cards.push(card); return "allow"; },
    resolveRemote: async url => { resolved.push(url); desk = await deskSession(model); return desk; },
  };
  const table = await buildToolTable(ctx, network.getAgentSpec(ctx.frontMan), [], null);
  assert.ok(table.toolByName.has("carepath_salone_desk_carepath_desk"), "the Desk is offered as a tool");
  await runAgent(ctx, ctx.frontMan, "Pregnant woman in Kasse with severe headache and blurred vision. Where do I refer?", null, []);

  assert.equal(cards.length, 1, "exactly one consent card");
  assert.equal(cards[0].peerLabel, "CarePath Salone Desk");
  assert.equal(cards[0].peerOrigin, "mah-ux-dotcom.github.io");
  assert.match(cards[0].requestText, /Nearest hospital to Kasse/);
  assert.deepEqual(resolved, [DESK_NET], "the Desk is contacted only after the card");
  assert.deepEqual(desk.shared.sort(), ["check_danger_signs", "find_nearest_facilities", "get_dataset_info", "search_facilities"]);

  const fieldCheck = toolMessages(model, 1).at(-1);
  assert.equal(fieldCheck.result.urgent, true);
  const deskResult = toolMessages(model, 3).at(-1);
  assert.equal(deskResult.status, "succeeded");
  assert.equal(deskResult.result.results[0].type, "HOSPITAL");
  assert.match(deskResult.result.source, /MoHS & GRID3/);
  // the Desk's agents never see Field's tools
  assert.ok(!model.toolNames(2).some(n => n.includes("record_visit") || n.includes("list_visits")));
});

test("declining the card means the Desk is never contacted", async () => {
  const { network, registry, manifest } = await fieldSetup();
  let contacted = false;
  const model = new ScriptedModel([
    { tool: "carepath_salone_desk_carepath_desk", arguments: { request: "Nearest hospital to Bo" } },
    { text: "You declined, so I did not ask the Desk." },
  ]);
  const ctx = { network, manifest, actions: registry, baseOrigin: FIELD, displayOrigin: new URL(FIELD).host, trace: new TraceBus(), isTop: true,
    frontMan: network.findFrontMan(), history: [], llm: model, requestConsent: async () => "decline", resolveRemote: async () => { contacted = true; } };
  await runAgent(ctx, ctx.frontMan, "Where is the nearest hospital to Bo?", null, []);
  assert.equal(contacted, false);
  assert.match(String(toolMessages(model, 1).at(-1)), /declined to contact mah-ux-dotcom\.github\.io/);
});
