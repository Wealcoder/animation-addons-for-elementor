import { BTN, CheckList, Pill, STAGE_BG, adminUrl } from "@/components/wizards/WizShared";
import { __ } from "@wordpress/i18n";

import TplFashion from "../../../../../../public/images/wizard/wiz-tpl-fashion.png";
import TplCleaning from "../../../../../../public/images/wizard/wiz-tpl-cleaning.png";
import TplHandyman from "../../../../../../public/images/wizard/wiz-tpl-handyman.png";
import TplArchitecture from "../../../../../../public/images/wizard/wiz-tpl-architecture.png";
import TplYoga from "../../../../../../public/images/wizard/wiz-tpl-yoga.png";
import TplEvent from "../../../../../../public/images/wizard/wiz-tpl-event.png";

const TEMPLATES = [
  { img: TplFashion, alt: __("Fashion Designer website template", "animation-addons-for-elementor") },
  { img: TplCleaning, alt: __("Cleaning Service website template", "animation-addons-for-elementor") },
  { img: TplHandyman, alt: __("Handyman website template", "animation-addons-for-elementor") },
  { img: TplArchitecture, alt: __("Architecture Studio website template", "animation-addons-for-elementor") },
  { img: TplYoga, alt: __("Yoga Trainer website template", "animation-addons-for-elementor") },
  { img: TplEvent, alt: __("Event website template", "animation-addons-for-elementor") },
];

const WizTemplates = () => (
  <div
    className="min-h-full flex items-center gap-12 px-16 py-10 box-border"
    style={{ background: STAGE_BG }}
  >
    <div className="flex-1 min-w-0 flex flex-col gap-[18px]">
      <Pill>{__("Template library", "animation-addons-for-elementor")}</Pill>
      <h1 className="overflow-visible m-0 p-0 text-[38px] leading-[1.15] font-bold tracking-[-0.02em] text-[#020202]">
        {__("Explore 400+ pre-built websites", "animation-addons-for-elementor")}
      </h1>
      <p className="m-0 text-base leading-relaxed text-[#4A4A55]">
        {__(
          "Start from a ready-made website instead of a blank page. Pick a full site or a single section and import it with one click.",
          "animation-addons-for-elementor"
        )}
      </p>
      <CheckList
        items={[
          __("Instant setup with one-click demo import", "animation-addons-for-elementor"),
          __("Includes 100+ Elementor 4 websites", "animation-addons-for-elementor"),
          __("Ready-made header and footer sections", "animation-addons-for-elementor"),
        ]}
      />
      <a
        href={adminUrl("admin.php?page=aaeaddon_settings&tab=stater-template")}
        target="_blank"
        rel="noopener noreferrer"
        className={`${BTN.soft} self-start mt-1.5`}
      >
        {__("Browse templates", "animation-addons-for-elementor")}
      </a>
    </div>

    <div className="shrink-0 w-[600px] grid grid-cols-3 gap-3.5 p-5 bg-[#FFF0E8] rounded-[18px] box-border max-xl:hidden">
      {TEMPLATES.map((t) => (
        <img
          key={t.img}
          src={t.img}
          alt={t.alt}
          loading="lazy"
          className="w-full aspect-[193/207] object-cover object-top block rounded-[10px] bg-white shadow-[0_4px_14px_rgba(23,23,28,0.08)]"
        />
      ))}
    </div>
  </div>
);

export default WizTemplates;
