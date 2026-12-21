/**
 * Like Lit's `@customElement`, but skips a tag that is already registered. A dashboard can load
 * this bundle twice (an old HACS copy and a newer one): registering a tag twice throws and would
 * stop the rest of the bundle, so cards that only the newer copy has would never load.
 */
export const defineOnce =
  (tag: string) =>
  (cls: CustomElementConstructor): void => {
    if (!customElements.get(tag)) customElements.define(tag, cls);
  };
