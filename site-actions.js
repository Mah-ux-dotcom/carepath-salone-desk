// Registers the CarePath Desk's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
// Every operation wraps App.page, the same object the page's own search form uses, and
// the rules live in js/desk.js and core/: nothing is copied here.
import { App } from "./js/app.js";
import { TYPES } from "./js/desk.js";

const PLACE = {
  type: "string",
  minLength: 2,
  maxLength: 80,
  description: "Where the visitor is: town, community or district.",
};

/**
 * Describes the desk's operations as actions the agents can call. All are reads, apart
 * from showing results on the page, which the visitor can replace with another search.
 * Nothing here books, calls or changes anything outside the page.
 */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.checkDangerSignsAction());
    actions.register(SiteActions.findNearestAction());
    actions.register(SiteActions.searchFacilitiesAction());
    actions.register(SiteActions.datasetInfoAction());
    actions.register(SiteActions.readStateAction());
  }

  /**
   * The agent's copy of a result: the same facts without map coordinates and ids, which
   * only the page needs. Smaller results keep each step fast and within free AI limits.
   */
  static slim(result) {
    if (!result || !Array.isArray(result.results)) return result;
    return {
      ...result,
      results: result.results.map(({ lat, lon, id, hasLocation, distanceKm, ...rest }, i) => (i === 0 ? rest : { ...rest, directions: undefined })),
    };
  }

  static checkDangerSignsAction() {
    return {
      name: "check_danger_signs",
      description: "Check the visitor's words for medical danger signs. If emergency is true, the reply must start with: call the emergencyNumber now. Pass place to get the nearest hospital.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["text"],
        properties: {
          text: { type: "string", minLength: 1, maxLength: 1000, description: "The visitor's latest message, unchanged." },
          place: PLACE,
        },
      },
      execute: args => App.page.checkDangerSigns(args),
    };
  }

  static findNearestAction() {
    return {
      name: "find_nearest_facilities",
      description: "Call it only when the visitor asks for facilities near a place. Finds the nearest working facilities from the official list and shows them on this page: name, type, owner, community, district, straight-line km, directions link. ok false with a reason if the place is unknown.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["place"],
        properties: {
          place: PLACE,
          types: { type: "array", items: { type: "string", enum: TYPES }, maxItems: 5, description: "Leave out for any type." },
          limit: { type: "integer", minimum: 1, maximum: 10 },
          includeNonFunctional: { type: "boolean", description: "Only if asked about non-working facilities." },
        },
      },
      execute: async args => SiteActions.slim(await App.page.findNearest(args)),
    };
  }

  static searchFacilitiesAction() {
    return {
      name: "search_facilities",
      description: "Look up facilities by name or community: whether one is on the official list, where, what type, and whether it is working.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: { type: "string", minLength: 2, maxLength: 80 },
          district: { type: "string", maxLength: 40 },
          limit: { type: "integer", minimum: 1, maximum: 10 },
        },
      },
      execute: async args => SiteActions.slim(await App.page.searchFacilities(args)),
    };
  }

  static datasetInfoAction() {
    return {
      name: "get_dataset_info",
      description: "Read the data source, licence, districts, what each facility type means, and what this desk cannot do. Call it for questions about the data, a facility type, or an unsupported request.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.datasetInfo(),
    };
  }

  static readStateAction() {
    return {
      name: "get_page_state",
      description: "Read the results this page shows now. Call it when the visitor refers to 'these results'.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    };
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
