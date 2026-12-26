/**
 * @module @rwa-vault/ui
 * @description The look of every QORA screen (vault: Screen Design Guide). Apps import the
 * components from here and the styles once, in their entry file:
 *
 *   import "@rwa-vault/ui/styles.css";
 *
 * No app writes a colour or a font of its own; `design-rule.test.ts` fails if one does
 * (AC-UI-1). An app's own CSS may only place things, using the variables of styles.css.
 */
export * from "./components.js";
export * from "./dialog.js";
export * from "./format.js";
export * from "./grain-bar.js";
export * from "./grains.js";
