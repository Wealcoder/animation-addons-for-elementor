import { CheckList, Pill, STAGE_BG, UTM, useWizard } from "@/components/wizards/WizShared";
import { Checkbox } from "@/components/ui/checkbox";
import { __ } from "@wordpress/i18n";

const FEATURES = [
  __("Visual timeline to sequence every element", "animation-addons-for-elementor"),
  __("110+ ready-made animation presets", "animation-addons-for-elementor"),
  __("ScrollTrigger controls: pin, scrub and triggers", "animation-addons-for-elementor"),
  __("Text reveals by line, word or character", "animation-addons-for-elementor"),
  __("Works with Elementor, Bricks, Gutenberg and 20+ builders", "animation-addons-for-elementor"),
];

const TRACKS = [
  { name: __("Heading · Text reveal", "animation-addons-for-elementor"), l: 0, w: 45, c: "#F99F34" },
  { name: __("Subtext · Fade up", "animation-addons-for-elementor"), l: 20, w: 40, c: "#FBC27E" },
  { name: __("Button · Scale in", "animation-addons-for-elementor"), l: 45, w: 35, c: "#8B7CF6" },
  { name: __("Section · Pin", "animation-addons-for-elementor"), l: 10, w: 85, c: "#3B3B48" },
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

      <div
        aria-hidden="true"
        className="shrink-0 w-[520px] flex flex-col bg-[#0A0A0F] rounded-2xl p-[18px] gap-3.5 shadow-[0_24px_48px_rgba(10,10,15,0.18)] max-xl:hidden"
      >
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-[#3A3A44]" />
          <span className="w-2.5 h-2.5 rounded-full bg-[#3A3A44]" />
          <span className="w-2.5 h-2.5 rounded-full bg-[#3A3A44]" />
          <span className="ml-2.5 text-[13px] leading-none font-semibold text-[#F2F2F5]">MotionKit</span>
          <span className="ml-auto text-[11px] leading-none text-[#A9A9B6] border border-solid border-[#2E2E38] px-2 py-1 rounded-md">
            {__("Timeline", "animation-addons-for-elementor")}
          </span>
        </div>
        <div className="h-[150px] rounded-[10px] bg-[#15151C] flex flex-col justify-center items-start gap-2.5 px-7">
          <div className="h-3.5 w-[70%] rounded bg-[#F2F2F5]" />
          <div className="h-3.5 w-[48%] rounded bg-[#F2F2F5] opacity-55" />
          <div className="h-[30px] w-[120px] rounded-lg bg-[#F99F34] mt-1.5" />
        </div>
        <div className="flex text-[10px] leading-none text-[#8C8C99] pl-[148px]">
          <span className="flex-1">0s</span>
          <span className="flex-1">0.5s</span>
          <span className="flex-1">1s</span>
          <span className="flex-1">1.5s</span>
          <span>2s</span>
        </div>
        <div className="relative flex flex-col gap-2">
          {TRACKS.map((t) => (
            <div key={t.name} className="flex items-center gap-2 h-[30px]">
              <span className="w-[140px] shrink-0 text-xs leading-none whitespace-nowrap text-[#D8D8E0]">
                {t.name}
              </span>
              <div className="flex-1 h-[30px] relative bg-[#15151C] rounded-md">
                <span
                  className="absolute top-1.5 bottom-1.5 rounded"
                  style={{ left: `${t.l}%`, width: `${t.w}%`, background: t.c }}
                />
              </div>
            </div>
          ))}
          <span className="absolute -top-1.5 bottom-0 left-[290px] w-0.5 bg-[#F99F34]" />
        </div>
      </div>
    </div>
  );
};

export default WizMotionKit;
