import type { HassEntities, HassEntity } from "home-assistant-js-websocket";

export type { HassEntity };

/** The slice of Home Assistant's `hass` object these cards use. */
export interface EntityRegistryEntry {
  entity_id: string;
  device_id?: string;
  platform?: string;
  translation_key?: string;
}

export interface HomeAssistant {
  states: HassEntities;
  entities: Record<string, EntityRegistryEntry>;
  themes: { darkMode: boolean };
  locale: { language: string; time_format?: string };
  user?: { is_admin: boolean };
  callService(
    domain: string,
    service: string,
    data?: Record<string, unknown>,
    target?: { entity_id: string | string[] },
  ): Promise<unknown>;
  callWS<T>(message: { type: string; [key: string]: unknown }): Promise<T>;
  connection?: {
    subscribeMessage<T>(callback: (message: T) => void, message: { type: string; [key: string]: unknown }): Promise<() => void>;
  };
  /** The dashboard's panel, for its title. */
  panelUrl?: string;
  panels?: Record<string, { title?: string | null }>;
}

export interface LovelaceCardConfig {
  type: string;
  [key: string]: unknown;
}

declare global {
  interface Window {
    customCards?: {
      type: string;
      name: string;
      description: string;
      preview?: boolean;
      /** Cards to offer under "Add card" → "By entity" for this entity, or null for none. */
      getEntitySuggestion?: (
        hass: HomeAssistant,
        entityId: string,
      ) => { label?: string; config: { type: string; [key: string]: unknown } }
        | { label?: string; config: { type: string; [key: string]: unknown } }[]
        | null;
    }[];
  }
}
