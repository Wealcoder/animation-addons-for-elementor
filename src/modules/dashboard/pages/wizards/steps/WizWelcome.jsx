import { cn } from "@/lib/utils";
import { STAGE_BG, useWizard } from "@/components/wizards/WizShared";
import { Checkbox } from "@/components/ui/checkbox";
import { __, _n, sprintf } from "@wordpress/i18n";

const VersionCard = ({ id, title, desc, note, selected, disabled, onPick }) => (
  <button
    type="button"
    role="radio"
    aria-checked={selected}
    aria-disabled={disabled || undefined}
    onClick={() => !disabled && onPick(id)}
    className={cn(
      "flex-1 flex flex-col gap-2 px-5 py-[18px] rounded-xl text-left font-inter box-border border-2 border-solid",
      selected ? "bg-[#FFF6F3] border-[#FC6B4A]" : "bg-white border-[#E4E4E9]",
      disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer"
    )}
  >
    <span className="flex items-center justify-between w-full">
      <span className="text-base leading-snug font-semibold text-[#020202]">{title}</span>
      <span
        aria-hidden="true"
        className={cn(
          "w-5 h-5 rounded-full inline-flex items-center justify-center box-border border-2 border-solid",
          selected ? "border-[#FC6B4A]" : "border-[#B9B9C3]"
        )}
      >
        <span
          className={cn(
            "w-2.5 h-2.5 rounded-full",
            selected ? "bg-[#FC6B4A]" : "bg-transparent"
          )}
        />
      </span>
    </span>
    <span className="text-sm leading-normal text-[#4A4A55]">{desc}</span>
    {note && <span className="text-xs leading-normal text-[#C8431F]">{note}</span>}
  </button>
);

const WizWelcome = () => {
  const { mode, setMode, atomicAvailable, usageOptIn, setUsageOptIn } = useWizard();

  const stats = [
    { n: `${WCF_ADDONS_ADMIN?.widgets?.total || 100}+`, l: __("Widgets", "animation-addons-for-elementor") },
    { n: "400+", l: __("Templates", "animation-addons-for-elementor") },
    { n: `${WCF_ADDONS_ADMIN?.extensions?.total || 25}+`, l: __("Extensions", "animation-addons-for-elementor") },
    { n: "18K+", l: __("Installations", "animation-addons-for-elementor") },
  ];

  return (
    <div
      className="min-h-full flex flex-col items-center justify-center gap-[22px] px-16 py-8 box-border"
      style={{ background: STAGE_BG }}
    >
      <span className="text-xs leading-none font-semibold text-[#C8431F] bg-[#FFE9E2] px-3 py-1.5 rounded-full">
        {sprintf(
          /* translators: %s: plugin version number. */
          __("Version %s", "animation-addons-for-elementor"),
          WCF_ADDONS_ADMIN?.version
        )}
      </span>

      <div className="flex flex-col items-center gap-2.5 text-center max-w-[760px]">
        <h1 className="overflow-visible m-0 p-0 text-[40px] leading-[1.15] font-bold tracking-[-0.02em] text-[#020202]">
          {__("Welcome to Animation Addons", "animation-addons-for-elementor")}
        </h1>
        <p className="m-0 text-base leading-relaxed text-[#4A4A55]">
          {sprintf(
            /* translators: %d: number of setup steps. */
            _n(
              "Thanks for choosing Animation Addons for Elementor. Set up your widgets, extensions and templates in %d quick step.",
              "Thanks for choosing Animation Addons for Elementor. Set up your widgets, extensions and templates in %d quick steps.",
              WCF_ADDONS_ADMIN?.addons_config?.wcf_valid ? 6 : 7,
              "animation-addons-for-elementor"
            ),
            WCF_ADDONS_ADMIN?.addons_config?.wcf_valid ? 6 : 7
          )}
        </p>
      </div>

      <div className="flex flex-col gap-2.5 w-full max-w-[760px]">
        <div className="flex items-baseline justify-between gap-4">
          <span id="aae-wiz-ver-label" className="text-[15px] leading-snug font-semibold text-[#020202]">
            {__("Which Elementor version do you build with?", "animation-addons-for-elementor")}
          </span>
          <span className="text-[13px] leading-snug text-[#5C5C68]">
            {__("We pre-selected the version on your site", "animation-addons-for-elementor")}
          </span>
        </div>
        <div role="radiogroup" aria-labelledby="aae-wiz-ver-label" className="flex gap-4">
          <VersionCard
            id="v4"
            title={__("Elementor V4", "animation-addons-for-elementor")}
            desc={__(
              "For sites built with the new V4 editor. We turn on the widgets, extensions and templates made for V4.",
              "animation-addons-for-elementor"
            )}
            note={
              atomicAvailable
                ? ""
                : __("Needs Elementor 4 with the V4 editor turned on.", "animation-addons-for-elementor")
            }
            selected={mode === "v4"}
            disabled={!atomicAvailable}
            onPick={setMode}
          />
          <VersionCard
            id="v3"
            title={__("Elementor V3", "animation-addons-for-elementor")}
            desc={__(
              "For sites built with the classic V3 editor. We turn on the widgets, extensions and templates made for V3.",
              "animation-addons-for-elementor"
            )}
            selected={mode === "v3"}
            onPick={setMode}
          />
        </div>
      </div>

      <div className="flex gap-3 w-full max-w-[760px]">
        {stats.map((st) => (
          <div
            key={st.l}
            className="flex-1 flex flex-col items-center gap-1 py-3 border border-solid border-[#EDEDF0] rounded-[10px] bg-white"
          >
            <span className="text-xl leading-tight font-bold text-[#020202]">{st.n}</span>
            <span className="text-[13px] leading-tight text-[#5C5C68]">{st.l}</span>
          </div>
        ))}
      </div>

      <label className="w-full max-w-[760px] flex items-start gap-2.5 text-[13px] leading-normal text-[#4A4A55] cursor-pointer">
        <Checkbox checked={usageOptIn} onCheckedChange={(v) => setUsageOptIn(v === true)} className="w-4 h-4 shrink-0 mt-0.5 p-0 cursor-pointer flex items-center justify-center" svgClassName="h-3.5 w-3.5" />
        <span className="leading-normal">
          {__(
            "Share anonymous usage data to help us improve Animation Addons. Nothing is sent unless you tick this.",
            "animation-addons-for-elementor"
          )}{" "}
          <a
            href="https://animation-addons.com/privacy-policy/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#C8431F] underline"
          >
            {__("What we collect", "animation-addons-for-elementor")}
          </a>
        </span>
      </label>
    </div>
  );
};

export default WizWelcome;
