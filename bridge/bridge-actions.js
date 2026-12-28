import { Desk, TYPES } from "../js/desk.js";

/**
 * Shares the desk's public reads with other agent websites that call its network.
 *
 * Every read returns only facts from the official, openly licensed facility list, which
 * the public page also shows, so every site may call them ("*"). Nothing here can see
 * the page or what one visitor did on it. No writes are shared.
 */
class BridgeActions {
  /** Every site on the web: the data is public (CC BY 4.0) and the page shows the same facts. */
  static EVERY_SITE = ["*"];

  static PLACE = {
    type: "string",
    minLength: 2,
    maxLength: 80,
    description: "Where the person is: a town (Freetown, Makeni, Bo, Kenema, Koidu…), a community or village name, or a district of Sierra Leone.",
  };

  /**
   * Register the shared reads.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.checkDangerSignsAction());
    actions.register(BridgeActions.findNearestAction());
    actions.register(BridgeActions.searchFacilitiesAction());
    actions.register(BridgeActions.datasetInfoAction());
  }

  static checkDangerSignsAction() {
    return {
      name: "check_danger_signs",
      description: "Check a person's own words for medical danger signs (not breathing, unconscious, fits, heavy bleeding, chest pain, snake bite, severe burn, poisoning, labour problems, accidents, thoughts of suicide). Call it FIRST whenever someone describes a health problem. If emergency is true, the reply must start with the advice to call the emergencyNumber now; pass place too so it can name the nearest hospital.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["text"],
        properties: {
          text: { type: "string", minLength: 1, maxLength: 1000, description: "The person's words, without names or phone numbers." },
          place: BridgeActions.PLACE,
        },
      },
      execute: async args => Desk.dangerSigns(await Desk.engine(), args),
    };
  }

  static findNearestAction() {
    return {
      name: "find_nearest_facilities",
      description: "Find the nearest health facilities that the official list marks as working, measured from a place. Returns each facility's name, type, owner, community, district, straight-line distance in km and a directions link. Use types to narrow: HOSPITAL for emergencies or serious illness; CHC, CHP or MCHP for everyday care; MCHP for pregnancy check-ups, vaccinations and under-fives. Returns ok false with a reason when the place is unknown. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["place"],
        properties: {
          place: BridgeActions.PLACE,
          types: { type: "array", items: { type: "string", enum: TYPES }, maxItems: 5, description: "Facility types to include. Leave out for any type." },
          limit: { type: "integer", minimum: 1, maximum: 10, description: "How many facilities, default 5." },
          includeNonFunctional: { type: "boolean", description: "Only true if asked about facilities listed as not working." },
        },
      },
      execute: async args => Desk.nearest(await Desk.engine(), args),
    };
  }

  static searchFacilitiesAction() {
    return {
      name: "search_facilities",
      description: "Look up facilities by name or community, for example to check whether a named facility is on the official list, where it is, what type it is and whether it is listed as working. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: { type: "string", minLength: 2, maxLength: 80, description: "Part of a facility name or community." },
          district: { type: "string", maxLength: 40, description: "Optional exact district name." },
          limit: { type: "integer", minimum: 1, maximum: 10 },
        },
      },
      execute: async args => Desk.search(await Desk.engine(), args),
    };
  }

  static datasetInfoAction() {
    return {
      name: "get_dataset_info",
      description: "Read where the facility data comes from (publisher, licence, DOI, count, SHA-256), the 16 districts, what each facility type means, the emergency number and what this desk cannot do. Call it before answering about the data, a facility type, or something the desk may not support.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: async () => Desk.datasetInfo(await Desk.engine()),
    };
  }
}

export const registerActions = BridgeActions.registerActions;
