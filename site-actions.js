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
  description: "Where the visitor is, in their words: a town (Freetown, Makeni, Bo, Kenema, Koidu…), a community or village name, or a district.",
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

  static checkDangerSignsAction() {
    return {
      name: "check_danger_signs",
      description: "Check the visitor's own words for medical danger signs (not breathing, unconscious, fits, heavy bleeding, chest pain, snake bite, severe burn, poisoning, labour problems, accidents, thoughts of suicide). Call it FIRST, with the visitor's latest message, whenever they describe a health problem or ask where to go. If emergency is true, your reply must start with the advice to call the emergencyNumber now; pass place too so it can name the nearest hospital.",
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
      description: "Call it only when the visitor asks for facilities near a place. Finds the nearest health facilities that the official list marks as working, measured from a place, and shows them on this page. Returns each facility's name, type, owner, community, district, straight-line distance in km and a directions link, plus the place it measured from. Use types to narrow: HOSPITAL for emergencies, surgery or serious illness; CHC, CHP or MCHP for everyday care; MCHP for pregnancy check-ups, vaccinations and under-fives. Returns ok false with a reason when the place is unknown. Replaces the results shown on the page.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["place"],
        properties: {
          place: PLACE,
          types: { type: "array", items: { type: "string", enum: TYPES }, maxItems: 5, description: "Facility types to include. Leave out for any type." },
          limit: { type: "integer", minimum: 1, maximum: 10, description: "How many facilities, default 5." },
          includeNonFunctional: { type: "boolean", description: "Only true if the visitor asks about facilities listed as not working." },
        },
      },
      execute: args => App.page.findNearest(args),
    };
  }

  static searchFacilitiesAction() {
    return {
      name: "search_facilities",
      description: "Look up facilities by name or community, for example to check whether a facility the visitor names is on the official list, where it is, what type it is and whether it is listed as working. Changes nothing on the page.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: { type: "string", minLength: 2, maxLength: 80, description: "Part of a facility name or community, e.g. Connaught or Kasse MCHP." },
          district: { type: "string", maxLength: 40, description: "Optional exact district name to narrow the search." },
          limit: { type: "integer", minimum: 1, maximum: 10 },
        },
      },
      execute: args => App.page.searchFacilities(args),
    };
  }

  static datasetInfoAction() {
    return {
      name: "get_dataset_info",
      description: "Read where the facility data comes from (publisher, licence, DOI, count, SHA-256), the 16 districts, what each facility type means, the emergency number and the list of things this desk cannot do. Call it before answering questions about the data, a facility type, or something the desk may not support.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.datasetInfo(),
    };
  }

  static readStateAction() {
    return {
      name: "get_page_state",
      description: "Read what this page is showing now: the last place searched and its results (the visitor can also search on the page), plus the dataset size. Call it when the visitor refers to 'these results' or 'the first one'.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    };
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
