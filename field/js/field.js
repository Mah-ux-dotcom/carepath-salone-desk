// CarePath Field: a visit log for community health workers (CHWs) in Sierra Leone.
// The page and its assistant share one object, App.page. Danger signs are checked by
// plain code against fixed WHO lists; nearest-facility answers come from the partner
// CarePath Salone Desk, never from this site.

/**
 * Danger signs by group. Any one of them means "refer now". Based on the WHO Integrated
 * Management of Childhood Illness (IMCI) general danger signs and the WHO danger signs
 * in pregnancy, which community health workers are trained to look for.
 */
export const GROUPS = {
  pregnant: {
    label: "Pregnant woman",
    signs: {
      bleeding: "Bleeding from the vagina",
      fits: "Fits (convulsions)",
      headache_vision: "Severe headache with blurred vision",
      fever_weak: "Fever and too weak to get out of bed",
      belly_pain: "Severe pain in the belly",
      breathing: "Fast or difficult breathing",
      swelling: "Swollen face or hands",
      waters: "Waters broke and no labour",
      baby_still: "Baby moves less, or not at all",
    },
  },
  newborn: {
    label: "Newborn (0 to 2 months)",
    signs: {
      not_feeding: "Not feeding well",
      fits: "Fits (convulsions)",
      fast_breathing: "Fast breathing (60 or more breaths a minute)",
      chest_indrawing: "Severe chest indrawing",
      temperature: "Fever, or feels too cold",
      no_movement: "Moves only when touched, or not at all",
    },
  },
  child: {
    label: "Child (2 months to 5 years)",
    signs: {
      cannot_drink: "Cannot drink or breastfeed",
      vomits_all: "Vomits everything",
      had_fits: "Has had fits (convulsions)",
      lethargic: "Very sleepy or unconscious",
      fitting_now: "Fitting now",
    },
  },
  adult: {
    label: "Adult",
    signs: {
      unconscious: "Unconscious or very hard to wake",
      breathing: "Difficult breathing",
      chest_pain: "Chest pain",
      heavy_bleeding: "Heavy bleeding",
      fits: "Fits (convulsions)",
    },
  },
};

export const EMERGENCY_NUMBER = "112";
const STORE_KEY = "carepath.field.visits.v1";
const MAX_VISITS = 200;

/** Read the saved visits. Browser storage can be missing or blocked: never throw. */
function loadVisits() {
  try {
    const raw = globalThis.localStorage?.getItem(STORE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveVisits(list) {
  try {
    globalThis.localStorage?.setItem(STORE_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

/** Plain-code danger check. */
export function assess(group, signs = []) {
  const g = GROUPS[group];
  if (!g) return { ok: false, reason: `Unknown group. Use one of: ${Object.keys(GROUPS).join(", ")}.` };
  const unknown = signs.filter(s => !(s in g.signs));
  if (unknown.length) return { ok: false, reason: `Unknown sign for ${g.label}: ${unknown.join(", ")}. Valid signs: ${Object.keys(g.signs).join(", ")}.` };
  const found = signs.map(s => g.signs[s]);
  const urgent = found.length > 0;
  return {
    ok: true,
    group: g.label,
    urgent,
    found,
    advice: urgent
      ? `DANGER SIGN. Refer now: call ${EMERGENCY_NUMBER} for an ambulance, or take the person to the nearest hospital straight away. Do not wait.`
      : "No danger sign selected. Give routine advice and refer to the nearest health facility if the person is not getting better.",
    basis: "WHO IMCI general danger signs (children) and WHO danger signs in pregnancy.",
  };
}

class FieldPage {
  constructor() {
    this.visits = loadVisits();
    this.version = 0;
    this.listeners = new Set();
  }

  onChange(fn) { this.listeners.add(fn); }
  changed() { this.version += 1; for (const fn of this.listeners) fn(); }

  /** Danger-sign check for one person. Changes nothing. */
  checkDangerSigns(args = {}) {
    return assess(args.group, Array.isArray(args.signs) ? args.signs : []);
  }

  /** Save one household visit in this browser. No names are stored. */
  recordVisit(args = {}) {
    const check = assess(args.group, Array.isArray(args.signs) ? args.signs : []);
    if (!check.ok) return check;
    const village = String(args.village || "").trim().slice(0, 60);
    if (!village) return { ok: false, reason: "Give the village or community of the visit." };
    const visit = {
      id: `V${Date.now().toString(36).toUpperCase()}`,
      at: new Date().toISOString(),
      village,
      group: args.group,
      signs: check.found,
      urgent: check.urgent,
      referral: String(args.referral || "").trim().slice(0, 160),
      note: String(args.note || "").trim().slice(0, 200),
    };
    this.visits = [visit, ...this.visits].slice(0, MAX_VISITS);
    const saved = saveVisits(this.visits);
    this.changed();
    return { ok: true, visit, savedOnThisDevice: saved, note: saved ? "Saved in this browser only." : "Shown on the page, but this browser blocks saving, so it will be gone after a reload." };
  }

  /** The visits on this device, newest first. */
  listVisits(args = {}) {
    const limit = Math.min(Math.max(Number.isInteger(args.limit) ? args.limit : 10, 1), 50);
    const urgentOnly = Boolean(args.urgentOnly);
    const list = this.visits.filter(v => !urgentOnly || v.urgent).slice(0, limit);
    return { ok: true, total: this.visits.length, urgentTotal: this.visits.filter(v => v.urgent).length, visits: list };
  }

  getState() {
    return {
      version: this.version,
      groups: Object.fromEntries(Object.entries(GROUPS).map(([k, g]) => [k, { label: g.label, signs: g.signs }])),
      visits: this.listVisits({ limit: 5 }),
      partner: { name: "CarePath Salone Desk", link: "https://mah-ux-dotcom.github.io/carepath-salone-desk/" },
      emergencyNumber: EMERGENCY_NUMBER,
    };
  }

  /** CSV of the visits, for the CHW's monthly report. */
  csv() {
    const esc = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [["id", "date", "village", "group", "danger_signs", "urgent", "referral", "note"]];
    for (const v of this.visits) rows.push([v.id, v.at.slice(0, 10), v.village, GROUPS[v.group]?.label || v.group, v.signs.join("; "), v.urgent ? "yes" : "no", v.referral, v.note]);
    return rows.map(r => r.map(esc).join(",")).join("\n");
  }
}

export class App {
  static page = new FieldPage();
}

// ---------------- the page ----------------
const $ = s => document.querySelector(s);
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === "text") n.textContent = v; else if (k === "class") n.className = v; else n.setAttribute(k, v); }
  n.append(...kids.filter(Boolean));
  return n;
}

function drawSigns() {
  const group = $("#group").value;
  const box = $("#signs");
  box.replaceChildren(...Object.entries(GROUPS[group].signs).map(([key, label]) =>
    el("label", { class: "sign" }, Object.assign(el("input", { type: "checkbox", value: key }), { onchange: drawCheck }), el("span", { text: label }))));
  drawCheck();
}

function selected() {
  return [...document.querySelectorAll("#signs input:checked")].map(i => i.value);
}

function drawCheck() {
  const r = App.page.checkDangerSigns({ group: $("#group").value, signs: selected() });
  const out = $("#check");
  out.className = r.urgent ? "verdict urgent" : "verdict";
  out.replaceChildren(el("strong", { text: r.urgent ? "Refer now" : "No danger sign selected" }), el("span", { text: ` ${r.advice}` }));
}

function drawVisits() {
  const { visits, total, urgentTotal } = App.page.listVisits({ limit: 50 });
  $("#visit-count").textContent = total ? `${total} visit${total === 1 ? "" : "s"} on this device, ${urgentTotal} urgent.` : "No visits recorded on this device yet.";
  $("#visits").replaceChildren(...visits.map(v => el("tr", {},
    el("td", { text: v.at.slice(0, 10) }), el("td", { text: v.village }), el("td", { text: GROUPS[v.group]?.label || v.group }),
    el("td", { class: v.urgent ? "urgent-cell" : "", text: v.urgent ? `Refer now: ${v.signs.join("; ")}` : "No danger sign" }),
    el("td", { text: v.referral || "—" }))));
}

function start() {
  const sel = $("#group");
  for (const [k, g] of Object.entries(GROUPS)) sel.append(el("option", { value: k, text: g.label }));
  sel.addEventListener("change", drawSigns);
  drawSigns();
  drawVisits();
  App.page.onChange(drawVisits);
  $("#visit-form").addEventListener("submit", e => {
    e.preventDefault();
    const r = App.page.recordVisit({ village: $("#village").value, group: $("#group").value, signs: selected(), referral: $("#referral").value, note: $("#note").value });
    $("#save-status").textContent = r.ok ? `Saved visit ${r.visit.id}. ${r.note}` : r.reason;
    if (r.ok) { $("#note").value = ""; $("#referral").value = ""; for (const i of document.querySelectorAll("#signs input")) i.checked = false; drawCheck(); }
  });
  $("#export").addEventListener("click", () => {
    const a = el("a", { href: URL.createObjectURL(new Blob([App.page.csv()], { type: "text/csv" })), download: `carepath-field-visits-${new Date().toISOString().slice(0, 10)}.csv` });
    a.click();
  });
}

if (typeof document !== "undefined" && document.querySelector?.("#visit-form") && typeof window !== "undefined") start();
