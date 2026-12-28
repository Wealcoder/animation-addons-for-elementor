import {
  RiCustomerServiceLine,
  RiFileTextLine,
  RiGroup3Line,
  RiNewsLine,
  RiPuzzle2Line,
  RiStarLine,
} from "react-icons/ri";
import { __ } from "@wordpress/i18n";

export const DashboardSearchContent = [
  {
    name: __("Documentation", "animation-addons-for-elementor"),
    slug: "wcf-documentation",
    dIcon: <RiFileTextLine size={20} color="#4870FF" />,
  },
  {
    name: __("Recommended Plugins", "animation-addons-for-elementor"),
    slug: "wcf-recommended-plugins",
    dIcon: <RiPuzzle2Line size={20} color="#7D52F4" />,
  },
  {
    name: __("Help & Support", "animation-addons-for-elementor"),
    slug: "wcf-help-and-support",
    dIcon: <RiCustomerServiceLine size={20} color="#1FC16B" />,
  },
  {
    name: __("Feedback", "animation-addons-for-elementor"),
    slug: "wcf-feedback",
    dIcon: <RiStarLine size={20} color="#FFA132" />,
  },
  {
    name: __("Join Community", "animation-addons-for-elementor"),
    slug: "wcf-community",
    dIcon: <RiGroup3Line size={20} color="#7D52F4" />,
  },
  {
    name: __("Latest Blogs & Articles", "animation-addons-for-elementor"),
    slug: "wcf-blog",
    dIcon: <RiNewsLine size={20} color="#47C2FF" />,
  },
];
