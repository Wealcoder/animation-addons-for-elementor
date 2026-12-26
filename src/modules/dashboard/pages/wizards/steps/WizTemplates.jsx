import { BTN, CheckList, Pill, STAGE_BG, adminUrl } from "@/components/wizards/WizShared";
import { __ } from "@wordpress/i18n";

const Bar = ({ w = "100%", h = 6, c = "#D5D5DC", className = "", style = {} }) => (
  <div className={`rounded-[3px] ${className}`} style={{ width: w, height: h, background: c, ...style }} />
);

const Card = ({ bg = "#FFFFFF", children }) => (
  <div
    className="flex flex-col gap-2 p-3 h-[200px] box-border rounded-[10px]"
    style={{ background: bg }}
  >
    {children}
  </div>
);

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

    <div
      aria-hidden="true"
      className="shrink-0 w-[560px] grid grid-cols-3 gap-3.5 p-5 bg-[#FFF4F0] rounded-2xl box-border max-xl:hidden"
    >
      <Card>
        <Bar w="40%" h={8} c="#020202" />
        <Bar h={90} c="#F99F34" className="rounded-md" />
        <Bar w="80%" />
        <Bar w="60%" />
      </Card>
      <Card bg="#020202">
        <Bar w="50%" h={8} c="#FFFFFF" />
        <div className="flex gap-1.5">
          <Bar h={70} c="#8B7CF6" className="flex-1 rounded-md" />
          <Bar h={70} c="#3B3B48" className="flex-1 rounded-md" />
        </div>
        <Bar w="70%" c="#5C5C68" />
        <Bar w="45%" c="#5C5C68" />
      </Card>
      <Card>
        <Bar w="35%" h={8} c="#020202" />
        <Bar w="90%" h={18} c="#FFE9E2" />
        <Bar h={76} c="#2BB673" className="rounded-md" />
        <Bar w="50%" />
      </Card>
      <Card>
        <Bar w="45%" h={8} c="#020202" />
        <div className="grid grid-cols-2 gap-1.5">
          <Bar h={44} c="#F99F34" className="rounded-md" />
          <Bar h={44} c="#FFE9E2" className="rounded-md" />
          <Bar h={44} c="#FFE9E2" className="rounded-md" />
          <Bar h={44} c="#F99F34" className="rounded-md" />
        </div>
        <Bar w="70%" />
      </Card>
      <Card>
        <Bar w="30%" h={8} c="#020202" />
        <Bar w="85%" h={22} c="#020202" className="rounded" />
        <Bar w="60%" h={22} c="#020202" className="rounded" />
        <Bar w="50%" h={28} c="#8B7CF6" className="rounded-md" style={{ marginTop: 6 }} />
      </Card>
      <Card bg="#3B3B48">
        <Bar w="40%" h={8} c="#FFFFFF" />
        <Bar h={96} c="#FBC27E" className="rounded-md" />
        <Bar w="65%" c="#8C8C99" />
      </Card>
    </div>
  </div>
);

export default WizTemplates;
