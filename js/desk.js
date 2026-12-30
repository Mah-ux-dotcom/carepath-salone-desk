// The Desk's operations as plain functions over the CarePath engine. Used by the page
// (js/app.js) and by the bridge that other agent sites call (bridge/bridge-actions.js),
// so both follow the same rules. Facts come only from core/ and the official dataset.
import { loadVerified, TYPE_INFO, SOURCE_LINE } from "../core/src/core.js";

export const EMERGENCY_NUMBER = "112";
export const TYPES = ["HOSPITAL", "CHC", "CHP", "MCHP", "CLINIC"];
// Sierra Leone, with a small margin: points outside it are refused.
const BBOX = { minLat: 6.8, maxLat: 10.1, minLon: -13.4, maxLon: -10.2 };

let enginePromise = null;

export class Desk {
  /**
   * Load and verify the dataset once per page (or bridge frame).
   *
   * :param base: URL of the site's root folder.
   * :return: A promise of the CarePath engine.
   */
  static engine(base = new URL("../", import.meta.url).href) {
    if (!enginePromise) {
      enginePromise = (async () => {
        const [json, sha] = await Promise.all([
          fetch(new URL("data/facilities.json", base)).then(Desk.text),
          fetch(new URL("data/facilities.sha256", base)).then(Desk.text),
        ]);
        return loadVerified(json, sha, { emergencyNumber: EMERGENCY_NUMBER });
      })();
      enginePromise.catch(() => { enginePromise = null; });
    }
    return enginePromise;
  }

  static async text(response) {
    if (!response.ok) throw new Error(`Could not load ${response.url}: HTTP ${response.status}`);
    return response.text();
  }

  /** One facility as the page and agents see it. */
  static view(f, distanceKm) {
    return {
      id: f.id,
      name: f.name,
      type: f.type,
      typeLabel: TYPE_INFO[f.type]?.label || f.type,
      ownership: f.ownership,
      community: f.community,
      district: f.district,
      functional: f.functional,
      hasLocation: f.located !== false,
      distanceKm: distanceKm ?? null,
      // How to say it: a facility in the visitor's own community is 0 km away in the data.
      distance: distanceKm == null ? null : distanceKm < 1 ? "under 1 km" : `${distanceKm} km`,
      directions: f.located !== false
        ? `https://www.openstreetmap.org/directions?to=${f.lat}%2C${f.lon}#map=15/${f.lat}/${f.lon}`
        : null,
      lat: f.lat,
      lon: f.lon,
    };
  }

  /**
   * Nearest working facilities to a place name or a GPS point.
   *
   * :param engine: The CarePath engine.
   * :param args: {place} or {lat, lon}; optional types, limit, includeNonFunctional.
   * :return: {ok, place, results, note, source} or {ok: false, reason}.
   */
  static nearest(engine, args = {}) {
    let point = null;
    if (Number.isFinite(args.lat) && Number.isFinite(args.lon)) {
      if (args.lat < BBOX.minLat || args.lat > BBOX.maxLat || args.lon < BBOX.minLon || args.lon > BBOX.maxLon) {
        return { ok: false, reason: "That location is outside Sierra Leone. This desk only covers facilities in Sierra Leone." };
      }
      point = { lat: args.lat, lon: args.lon, how: "gps", place: "your location" };
    } else if (typeof args.place === "string" && args.place.trim()) {
      point = engine.locate(args.place);
      if (!point) {
        return { ok: false, reason: `I could not find "${args.place.trim().slice(0, 60)}" in the facility list. Try the nearest town, a community name or the district.` };
      }
    } else {
      return { ok: false, reason: "Say where you are: a town, community or district, or share your location." };
    }
    const types = Array.isArray(args.types) && args.types.length ? args.types.filter(t => TYPES.includes(t)) : undefined;
    const limit = Math.min(Math.max(Number.isInteger(args.limit) ? args.limit : 5, 1), 10);
    const found = engine.nearest(point, { limit, types, functionalOnly: !args.includeNonFunctional });
    return {
      ok: true,
      place: { name: point.place, matchedBy: point.how, district: point.district || null, lat: round(point.lat), lon: round(point.lon) },
      results: found.map(r => Desk.view(r.facility, r.distanceKm)),
      note: Desk.placeNote(point) + " Distances are straight-line, not by road. Call ahead: a facility's status can change.",
      source: SOURCE_LINE,
    };
  }

  static placeNote(point) {
    if (point.how === "community") return `Measured from ${point.place} (${point.district}).`;
    if (point.how === "town") return `Measured from the centre of ${point.place}.`;
    if (point.how === "district") return `Measured from the middle of ${point.place} district; give a town or community for a closer answer.`;
    return "Measured from the location you shared.";
  }

  /** Find facilities by name or community. */
  static search(engine, args = {}) {
    const query = typeof args.query === "string" ? args.query.trim() : "";
    if (!query) return { ok: false, reason: "Give part of a facility name or a community." };
    const district = args.district && engine.districts.includes(args.district) ? args.district : undefined;
    if (args.district && !district) return { ok: false, reason: `Unknown district. Use one of: ${engine.districts.join(", ")}.` };
    const limit = Math.min(Math.max(Number.isInteger(args.limit) ? args.limit : 5, 1), 10);
    const results = engine.search(query, { limit, district }).map(f => Desk.view(f));
    return {
      ok: true, query, results,
      note: results.length ? "Includes facilities listed as non-functional; check the functional field." : "No facility in the list matches that name.",
      source: SOURCE_LINE,
    };
  }

  /** Check a message for danger signs. Always run before giving health directions. */
  static dangerSigns(engine, args = {}) {
    const text = typeof args.text === "string" ? args.text : "";
    const emergency = engine.detectEmergency(text);
    let nearestHospital = null;
    if (emergency && args.place) {
      const point = engine.locate(args.place);
      const [h] = point ? engine.nearest(point, { limit: 1, types: ["HOSPITAL"] }) : [];
      if (h) nearestHospital = Desk.view(h.facility, h.distanceKm);
    }
    return {
      emergency,
      emergencyNumber: EMERGENCY_NUMBER,
      advice: emergency
        ? `Danger sign found. Tell the visitor first: call ${EMERGENCY_NUMBER} now for an ambulance. Then give the nearest hospital.`
        : "No danger sign found in this message. If the visitor describes one later, check again.",
      nearestHospital,
      source: SOURCE_LINE,
    };
  }

  /** Facts about the dataset itself. */
  static datasetInfo(engine) {
    const info = engine.sourceInfo();
    return {
      ...info,
      districts: engine.districts,
      facilityTypes: Object.fromEntries(TYPES.map(t => [t, `${TYPE_INFO[t].label}: ${TYPE_INFO[t].about}`])),
      cannotDo: [
        "book appointments or call facilities",
        "say which services, drugs, staff or opening hours a facility has (the dataset does not list them)",
        "give road distances or travel times",
        "diagnose or give medical treatment advice",
      ],
      emergencyNumber: EMERGENCY_NUMBER,
      source: SOURCE_LINE,
    };
  }
}

const round = n => (Number.isFinite(n) ? Math.round(n * 1e4) / 1e4 : null);
