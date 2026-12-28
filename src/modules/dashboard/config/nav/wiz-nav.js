import { __ } from "@wordpress/i18n";
/*
 * The setup wizard's steps, in order (7 steps; the old Terms + Getting
 * Started, and Widgets + Extensions, were merged).
 *
 * "Go Pro" is left out for a site that already has a valid Pro licence, so
 * the numbers shown in the header are computed AFTER that filter.
 */
const isPro = !!WCF_ADDONS_ADMIN?.addons_config?.wcf_valid;

const STEPS = [
  { title: __("Welcome", "animation-addons-for-elementor"), path: "welcome" },
  { title: __("Widgets & Extensions", "animation-addons-for-elementor"), path: "features" },
  { title: __("Templates", "animation-addons-for-elementor"), path: "templates" },
  { title: __("Elementor MCP", "animation-addons-for-elementor"), path: "mcp" },
  { title: __("Go Pro", "animation-addons-for-elementor"), path: "go-pro", hide: isPro },
  { title: "MotionKit", path: "motionkit" },
  { title: __("Finish", "animation-addons-for-elementor"), path: "finish" },
];

export const WizNavList = STEPS.filter((step) => !step.hide).map(
  (step, i) => ({ serial: i + 1, title: step.title, path: step.path })
);

export const wizStepIndex = (path) => {
  const i = WizNavList.findIndex((item) => item.path === path);
  return i < 0 ? 0 : i;
};
