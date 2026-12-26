import { createContext, useContext } from "react";
import { __ } from "@wordpress/i18n";

/*
 * Shared pieces of the setup wizard: its own small state (Elementor version,
 * usage opt-in, MotionKit choice), the look constants the design uses, and a
 * couple of tiny presentational helpers.
 */

export const WizardContext = createContext(null);
export const useWizard = () => useContext(WizardContext);

export const STAGE_BG =
  "linear-gradient(180deg, rgba(255,255,255,0) 0%, #FFFFFF 62%), linear-gradient(90deg, #FFEDE4 0%, #F2EDFF 100%)";

export const BTN = {
  primary:
    "h-11 inline-flex items-center justify-center gap-2 px-[22px] text-sm leading-none font-semibold text-white bg-[#FC6B4A] hover:bg-[#F6512C] hover:text-white focus:text-white rounded-lg no-underline cursor-pointer border-0 disabled:opacity-60 disabled:cursor-wait",
  secondary:
    "h-11 inline-flex items-center justify-center px-[18px] text-sm leading-none font-medium text-[#26262E] hover:text-[#020202] bg-white border border-solid border-[#D5D5DC] rounded-lg no-underline cursor-pointer",
  ghost:
    "h-11 inline-flex items-center px-3.5 text-sm leading-none font-medium text-[#4A4A55] hover:text-[#020202] bg-transparent border-0 no-underline cursor-pointer",
  soft:
    "h-11 inline-flex items-center px-[18px] text-sm leading-none font-semibold text-[#C8431F] hover:text-[#A93718] bg-[#FFF1EC] border border-solid border-[#FCC3B4] rounded-lg no-underline cursor-pointer",
};

export const Pill = ({ children, className = "" }) => (
  <span
    className={`self-start inline-block text-xs leading-none font-semibold text-[#C8431F] bg-[#FFE9E2] px-3 py-1.5 rounded-full ${className}`}
  >
    {children}
  </span>
);

export const ProTag = ({ className = "" }) => (
  <span
    className={`inline-block text-xs leading-none font-bold text-[#7A3E00] bg-[#FEE6C6] px-2.5 py-1.5 rounded-md ${className}`}
  >
    {__("PRO", "animation-addons-for-elementor")}
  </span>
);

export const CheckDot = ({ tint = "#FFE9E2", stroke = "#FC6B4A", size = 20 }) => (
  <svg
    aria-hidden="true"
    width={size}
    height={size}
    viewBox="0 0 20 20"
    fill="none"
    className="shrink-0 mt-px"
  >
    <circle cx="10" cy="10" r="10" fill={tint} />
    <path
      d="M6 10.2l2.6 2.6L14 7.4"
      stroke={stroke}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const CheckList = ({ items, className = "text-[15px] text-[#26262E]", gap = "gap-2.5", tint, stroke, size }) => (
  <ul className={`m-0 p-0 list-none flex flex-col ${gap}`}>
    {items.map((text) => (
      <li key={text} className={`flex items-start gap-2.5 leading-[1.45] ${className}`}>
        <CheckDot tint={tint} stroke={stroke} size={size} />
        <span className="leading-[1.45]">{text}</span>
      </li>
    ))}
  </ul>
);

export const ExternalIcon = ({ color = "#FFFFFF" }) => (
  <svg aria-hidden="true" width="13" height="13" viewBox="0 0 14 14" fill="none">
    <path
      d="M5 2h7v7M12 2L3 11"
      stroke={color}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const UTM =
  "utm_source=animation-addons&utm_medium=setup-wizard&utm_campaign=plugin-onboarding";

export const adminUrl = (path) =>
  `${(WCF_ADDONS_ADMIN?.adminURL || "/wp-admin/").replace(/\/?$/, "/")}${path}`;

export const wizPost = (body) =>
  fetch(WCF_ADDONS_ADMIN.ajaxurl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams({ nonce: WCF_ADDONS_ADMIN.nonce, ...body }),
  }).then((response) => response.json());
