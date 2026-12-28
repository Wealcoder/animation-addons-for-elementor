import { __ } from "@wordpress/i18n";
import { RiLayoutGridLine } from "react-icons/ri";

export const MainNavData = [
  {
    name: __("Post Types", "animation-addons-for-elementor"),
    path: "post-types",
    icon: <RiLayoutGridLine size={20} />,
  },
  {
    name: __("Taxonomy", "animation-addons-for-elementor"),
    path: "taxonomy",
    icon: <RiLayoutGridLine size={20} />,
  },
];
