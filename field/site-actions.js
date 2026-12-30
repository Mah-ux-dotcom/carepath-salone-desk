// Registers CarePath Field's operations with the agent runtime. Each wraps App.page, the
// same object the page's own form uses. Only names in agent-manifest.json
// actions.agentTools become model tools (website_<name>).
import { App, GROUPS } from "./js/field.js";

const GROUP_KEYS = Object.keys(GROUPS);
const ALL_SIGNS = [...new Set(Object.values(GROUPS).flatMap(g => Object.keys(g.signs)))];
const SIGN_HELP = Object.entries(GROUPS).map(([k, g]) => `${k}: ${Object.keys(g.signs).join(", ")}`).join(" | ");

class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register({
      name: "check_danger_signs",
      description: `Check the WHO danger signs the health worker reports for one person, with plain code. Call it FIRST whenever a person's condition is described. Map what they say to sign keys for the group. If urgent is true, your reply starts with the advice text. Valid sign keys by group: ${SIGN_HELP}.`,
      effect: "read",
      inputSchema: {
        type: "object", additionalProperties: false, required: ["group", "signs"],
        properties: {
          group: { type: "string", enum: GROUP_KEYS, description: "pregnant, newborn (0-2 months), child (2 months-5 years) or adult." },
          signs: { type: "array", items: { type: "string", enum: ALL_SIGNS }, maxItems: 12, description: "Sign keys for that group. Empty if none of them was described." },
        },
      },
      execute: args => App.page.checkDangerSigns(args),
    });
    actions.register({
      name: "record_visit",
      description: "Save one household visit on this device, only when the health worker asks to save or record it. Never include names or phone numbers. referral is the facility name they chose, if any.",
      effect: "write",
      inputSchema: {
        type: "object", additionalProperties: false, required: ["village", "group", "signs"],
        properties: {
          village: { type: "string", minLength: 2, maxLength: 60 },
          group: { type: "string", enum: GROUP_KEYS },
          signs: { type: "array", items: { type: "string", enum: ALL_SIGNS }, maxItems: 12 },
          referral: { type: "string", maxLength: 160, description: "Facility referred to, as given by the CarePath Salone Desk." },
          note: { type: "string", maxLength: 200, description: "Short note with no names." },
        },
      },
      execute: args => App.page.recordVisit(args),
    });
    actions.register({
      name: "list_visits",
      description: "Read the visits saved on this device, newest first, with how many were urgent.",
      effect: "read",
      inputSchema: { type: "object", additionalProperties: false, properties: { limit: { type: "integer", minimum: 1, maximum: 50 }, urgentOnly: { type: "boolean" } } },
      execute: args => App.page.listVisits(args),
    });
    actions.register({
      name: "get_page_state",
      description: "Read the page: the groups and their danger signs, the latest visits, the emergency number, and the partner site's name and link (partner.link) to give the health worker.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    });
  }
}

export const registerActions = SiteActions.registerActions;
