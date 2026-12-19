/**
 * Which catalogue items can run on this site.
 *
 * An item marked `is_pro` has no code in this plugin: it ships in the separate
 * Animation Addons Pro plugin. Without Pro there is nothing to switch on, so
 * the cards show a plain "Get Pro" link instead of a switch, and a group made
 * only of such items shows no "Enable All".
 */
export const canUseItem = (item, activated) => {
  if (!item?.is_pro) return true;
  if (item?.pro_only) return activated?.product_status?.item_id === 13;
  return !!activated?.wcf_valid;
};

/** Is there at least one item in this group that can be switched on here? */
export const hasUsableItem = (elements, activated) =>
  Object.values(elements || {}).some((item) =>
    item?.elements
      ? hasUsableItem(item.elements, activated)
      : !item?.is_upcoming && canUseItem(item, activated)
  );
