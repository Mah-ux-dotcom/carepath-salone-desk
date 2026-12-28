// The Desk page: one object, App.page, that the page's own form and the assistant both use.
import { Desk, EMERGENCY_NUMBER } from "./desk.js";

class DeskPage {
  constructor() {
    this.version = 0;
    this.last = null; // the result now shown on the page
    this.error = null;
  }

  /** The page's current state, as plain data. */
  async getState() {
    const engine = await Desk.engine();
    return {
      emergencyNumber: EMERGENCY_NUMBER,
      version: this.version,
      shownOnPage: this.last
        ? { place: this.last.place, results: this.last.results.map(({ lat, lon, ...r }) => r), note: this.last.note }
        : null,
      dataset: { count: engine.sourceInfo().count, license: engine.sourceInfo().license, districts: engine.districts },
    };
  }

  /** Find the nearest facilities and show them on the page (a reversible view change). */
  async findNearest(args) {
    const engine = await Desk.engine();
    const result = Desk.nearest(engine, args);
    if (result.ok) {
      this.last = result;
      this.error = null;
      this.version += 1;
    } else {
      this.error = result.reason;
    }
    View.render(this);
    return result;
  }

  async searchFacilities(args) {
    return Desk.search(await Desk.engine(), args);
  }

  async checkDangerSigns(args) {
    return Desk.dangerSigns(await Desk.engine(), args);
  }

  async datasetInfo() {
    return Desk.datasetInfo(await Desk.engine());
  }
}

export class App {
  static page = new DeskPage();
}

/** Draws the page. Kept apart from DeskPage so the rules stay in one place. */
class View {
  static TYPES = [["", "Any type"], ["HOSPITAL", "Hospital"], ["CHC", "Health centre (CHC)"], ["CHP", "Health post (CHP)"], ["MCHP", "Mother & child (MCHP)"], ["CLINIC", "Clinic"]];
  static all = [];

  static $(sel) { return document.querySelector(sel); }

  static el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") n.className = v; else if (k === "text") n.textContent = v; else n.setAttribute(k, v);
    }
    n.append(...kids.filter(Boolean));
    return n;
  }

  static async start() {
    const form = View.$("#find-form");
    const typeSel = View.$("#type");
    for (const [v, label] of View.TYPES) typeSel.append(View.el("option", { value: v, text: label }));
    form.addEventListener("submit", e => { e.preventDefault(); View.submit(); });
    View.$("#use-location").addEventListener("click", View.useLocation);
    View.$("#place").addEventListener("input", View.checkTyping);
    try {
      const engine = await Desk.engine();
      const info = engine.sourceInfo();
      View.all = engine.filterFacilities({ functionalOnly: false }).filter(f => f.located !== false);
      View.$("#count").textContent = info.count.toLocaleString("en");
      View.$("#sha").textContent = info.sha256;
      View.$("#data-status").textContent = `Loaded and checked: ${info.count.toLocaleString("en")} facilities, dataset hash matches.`;
      View.drawMap();
    } catch (err) {
      View.$("#data-status").textContent = "The facility list could not load or failed its integrity check, so no results can be shown. Emergency? Call 112.";
      View.$("#data-status").classList.add("bad");
      console.error(err);
    }
  }

  static types() {
    const v = View.$("#type").value;
    return v ? [v] : undefined;
  }

  static async submit() {
    const place = View.$("#place").value;
    await View.danger(place);
    View.fromForm = true;
    await App.page.findNearest({ place, types: View.types(), includeNonFunctional: View.$("#nonfunctional").checked });
  }

  static async checkTyping() {
    clearTimeout(View.t);
    View.t = setTimeout(() => View.danger(View.$("#place").value), 300);
  }

  static async danger(text) {
    const r = await App.page.checkDangerSigns({ text });
    View.$("#danger").hidden = !r.emergency;
  }

  static useLocation() {
    const status = View.$("#results-status");
    if (!navigator.geolocation) { status.textContent = "This browser cannot share a location. Type a town or community instead."; return; }
    status.textContent = "Asking your browser for your location…";
    navigator.geolocation.getCurrentPosition(
      pos => (View.fromForm = true) && App.page.findNearest({ lat: pos.coords.latitude, lon: pos.coords.longitude, types: View.types(), includeNonFunctional: View.$("#nonfunctional").checked }),
      () => { status.textContent = "Location not shared. Type a town, community or district instead."; },
      { enableHighAccuracy: false, timeout: 10000 });
  }

  static render(page) {
    const list = View.$("#results");
    const status = View.$("#results-status");
    list.replaceChildren();
    if (page.error) { status.textContent = page.error; View.drawMap(); return; }
    const r = page.last;
    if (!r) return;
    status.textContent = r.results.length
      ? `${r.results.length} nearest to ${r.place.name}. ${r.note}`
      : `No matching facility near ${r.place.name}. Try "Any type".`;
    r.results.forEach((f, i) => {
      list.append(View.el("li", { class: "card" },
        View.el("div", { class: "rank", text: String(i + 1) }),
        View.el("div", { class: "body" },
          View.el("h3", { text: f.name }),
          View.el("p", { class: "meta", text: `${f.typeLabel} · ${f.ownership} · ${f.community}, ${f.district}` }),
          f.functional ? null : View.el("p", { class: "warn", text: "Listed as non-functional" })),
        View.el("div", { class: "dist" },
          View.el("strong", { text: `${f.distanceKm} km` }),
          View.el("a", { href: f.directions, target: "_blank", rel: "noopener", text: "Directions" }))));
    });
    View.drawMap(r);
    // On a phone the map sits between the form and the list: bring the list into view.
    if (typeof window !== "undefined" && window.matchMedia && window.matchMedia("(max-width: 820px)").matches && View.fromForm) {
      View.$("#results-heading").scrollIntoView({ behavior: "smooth", block: "start" });
    }
    View.fromForm = false;
  }

  // Equirectangular map of Sierra Leone built from the facility points themselves.
  static drawMap(r) {
    const svg = View.$("#map");
    if (!svg || !View.all.length) return;
    const W = 400, H = 380, b = { minLat: 6.85, maxLat: 10.05, minLon: -13.35, maxLon: -10.2 };
    const x = lon => ((lon - b.minLon) / (b.maxLon - b.minLon)) * W;
    const y = lat => H - ((lat - b.minLat) / (b.maxLat - b.minLat)) * H;
    const ns = "http://www.w3.org/2000/svg";
    const dot = (cx, cy, rad, cls) => { const c = document.createElementNS(ns, "circle"); c.setAttribute("cx", cx.toFixed(1)); c.setAttribute("cy", cy.toFixed(1)); c.setAttribute("r", rad); c.setAttribute("class", cls); return c; };
    svg.replaceChildren();
    for (const f of View.all) svg.append(dot(x(f.lon), y(f.lat), f.type === "HOSPITAL" ? 2.4 : 1.4, f.type === "HOSPITAL" ? "pt hosp" : "pt"));
    if (r && r.ok !== false) {
      r.results.forEach(f => svg.append(dot(x(f.lon), y(f.lat), 6, "pt hit")));
      svg.append(dot(x(r.place.lon), y(r.place.lat), 6, "pt you"));
    }
  }
}

if (typeof window !== "undefined" && typeof document !== "undefined" && document.querySelector("#find-form")) {
  View.start();
}
