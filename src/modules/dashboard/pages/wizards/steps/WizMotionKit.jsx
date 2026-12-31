import { CheckList, Pill, STAGE_BG, UTM, useWizard } from "@/components/wizards/WizShared";
import { Checkbox } from "@/components/ui/checkbox";
import { __ } from "@wordpress/i18n";
import MotionKitEditor from "../../../../../../public/images/wizard/wiz-motionkit.webp";

const FEATURES = [
  __("Visual timeline to sequence every element", "animation-addons-for-elementor"),
  __("110+ ready-made animation presets", "animation-addons-for-elementor"),
  __("ScrollTrigger controls: pin, scrub and triggers", "animation-addons-for-elementor"),
  __("Text reveals by line, word or character", "animation-addons-for-elementor"),
  __("Works with Elementor, Bricks, Gutenberg and 20+ builders", "animation-addons-for-elementor"),
];

const WizMotionKit = () => {
  const { installMotionKit, setInstallMotionKit, mkError } = useWizard();

  return (
    <div
      className="min-h-full flex items-center gap-12 px-16 py-10 box-border"
      style={{ background: STAGE_BG }}
    >
      <div className="flex-1 min-w-0 flex flex-col gap-[18px]">
        <Pill>{__("From the team behind Animation Addons", "animation-addons-for-elementor")}</Pill>
        <h1 className="overflow-visible m-0 p-0 text-[38px] leading-[1.15] font-bold tracking-[-0.02em] text-[#020202]">
          {__("Animate visually with MotionKit", "animation-addons-for-elementor")}
        </h1>
        <p className="m-0 text-base leading-relaxed text-[#4A4A55]">
          {__(
            "MotionKit is a no-code GSAP animation editor for WordPress. Build scroll, text, hover and page-load animations on a visual timeline, then publish them to your live site.",
            "animation-addons-for-elementor"
          )}
        </p>
        <CheckList items={FEATURES} />

        <div className="flex flex-col gap-2.5 px-[18px] py-4 border border-solid border-[#FDCDC0] rounded-[10px] bg-white">
          <label className="flex items-center gap-2.5 text-[15px] leading-snug font-semibold text-[#020202] cursor-pointer">
            <Checkbox checked={installMotionKit} onCheckedChange={(v) => setInstallMotionKit(v === true)} className="w-[18px] h-[18px] shrink-0 m-0 p-0 cursor-pointer flex items-center justify-center" svgClassName="h-4 w-4" />
            <span className="leading-snug font-semibold">
              {__("Install MotionKit (free plan: 1 site, 1 page, 10 animations)", "animation-addons-for-elementor")}
            </span>
          </label>
          <p className="m-0 pl-7 text-[13px] leading-normal text-[#4A4A55]">
            {__("Installed from WordPress.org only if ticked. Remove it any time from Plugins.", "animation-addons-for-elementor")}
          </p>
          <div className="flex gap-4 pl-7">
            <a
              href="https://wordpress.org/plugins/motionkit/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm leading-none font-medium text-[#E5502D] hover:text-[#A93718] underline"
            >
              {__("View on WordPress.org", "animation-addons-for-elementor")}
            </a>
            <a
              href={`https://motionkit.io/?${UTM}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm leading-none font-medium text-[#E5502D] hover:text-[#A93718] underline"
            >
              {__("Learn more at motionkit.io", "animation-addons-for-elementor")}
            </a>
          </div>
          {mkError && (
            <p role="alert" className="m-0 pl-7 text-[13px] leading-normal text-[#C8431F]">
              {mkError}
            </p>
          )}
        </div>
      </div>

      <img
        src={MotionKitEditor}
        alt={__("MotionKit visual editor with a text reveal animation on the timeline", "animation-addons-for-elementor")}
        loading="lazy"
        className="shrink-0 w-[540px] aspect-[1200/675] object-cover block rounded-[14px] shadow-[0_24px_48px_rgba(10,10,15,0.22)] max-xl:hidden"
      />
    </div>
  );
};

export default WizMotionKit;
