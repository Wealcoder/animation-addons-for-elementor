import IconGsapExtensions from "../../../../../public/images/documentation/icon-gsap-extensions.png";
import IconAnimationWidgets from "../../../../../public/images/documentation/icon-animation-widgets.png";
import IconGeneralExtensions from "../../../../../public/images/documentation/icon-general-extensions.png";
import { __ } from "@wordpress/i18n";

export const DocumentList = [
  {
    title: __("Form", "animation-addons-for-elementor"),
    subTitle:
      __("Build contact and multi-step forms with the Atomic (V4) Form...", "animation-addons-for-elementor"),
    url: "https://animation-addons.com/docs/v4-elements/form/",
    icon: IconAnimationWidgets,
  },
  {
    title: __("Connect ChatGPT or Claude (MCP)", "animation-addons-for-elementor"),
    subTitle:
      __("With Pro: build pages by chatting with your AI app...", "animation-addons-for-elementor"),
    url: "https://animation-addons.com/docs/getting-started/connect-ai-app/",
    icon: IconGsapExtensions,
  },
  {
    title: __("Calculation", "animation-addons-for-elementor"),
    subTitle:
      __("Show a price or a total in a form that updates while visitors type...", "animation-addons-for-elementor"),
    url: "https://animation-addons.com/docs/v4-elements/calculation/",
    icon: IconGeneralExtensions,
  },
];
