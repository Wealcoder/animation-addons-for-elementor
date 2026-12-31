import { BTN, ExternalIcon, STAGE_BG, adminUrl, useWizard } from "@/components/wizards/WizShared";
import { __ } from "@wordpress/i18n";

// Brand logos as drawn in the design: the Facebook "f" in its round blue mark,
// the YouTube play button in its red rounded rectangle. No tile behind them.
const FacebookLogo = () => (
  <svg aria-hidden="true" width="44" height="44" viewBox="0 0 44 44" className="shrink-0 block">
    <circle cx="22" cy="22" r="22" fill="#0866FF" />
    <path
      d="M24.6 44V28.7h5.1l.8-6h-5.9v-3.8c0-1.7.5-2.9 3-2.9h3.1v-5.3c-.5-.1-2.4-.3-4.6-.3-4.5 0-7.6 2.8-7.6 7.8v4.5h-5.1v6h5.1V44h6.1z"
      fill="#FFFFFF"
    />
  </svg>
);

const YouTubeLogo = () => (
  <svg aria-hidden="true" width="48" height="44" viewBox="0 0 48 44" className="shrink-0 block">
    <rect x="0" y="8" width="48" height="34" rx="9" fill="#FF0000" />
    <path d="M19.5 17.5v15l13-7.5-13-7.5z" fill="#FFFFFF" />
  </svg>
);

const CommunityCard = ({ icon, title, sub, text, cta, href, primary }) => (
  <section className="w-[440px] max-w-full box-border flex flex-col gap-3 px-6 py-[22px] bg-white border border-solid border-[#E4E4E9] rounded-2xl shadow-[0_12px_32px_rgba(23,23,28,0.06)]">
    <div className="flex items-center gap-3">
      {icon}
      <div className="flex flex-col gap-0.5">
        <h2 className="overflow-visible m-0 p-0 text-lg leading-tight font-bold text-[#020202]">{title}</h2>
        <span className="text-[13px] leading-none text-[#5C5C68]">{sub}</span>
      </div>
    </div>
    <p className="m-0 text-sm leading-normal text-[#4A4A55]">{text}</p>
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={
        primary
          ? "self-start h-11 inline-flex items-center gap-2 px-[18px] text-sm leading-none font-semibold text-white hover:text-white bg-[#1464D2] rounded-lg no-underline"
          : `${BTN.secondary} self-start gap-2 font-semibold text-[#020202]`
      }
    >
      {cta}
      <ExternalIcon color={primary ? "#FFFFFF" : "#020202"} />
    </a>
  </section>
);

const WizFinish = () => {
  const { dashboardUrl } = useWizard();

  return (
    <div
      className="min-h-full flex flex-col items-center justify-center gap-5 px-16 py-6 box-border"
      style={{ background: STAGE_BG }}
    >
      <div aria-hidden="true" className="w-[84px] h-[84px] rounded-full bg-[#FFE9E2] flex items-center justify-center">
        <div className="w-14 h-14 rounded-full bg-[#FC6B4A] flex items-center justify-center">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
            <path d="M5 12.5l4.5 4.5L19 7.5" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      </div>

      <div className="flex flex-col items-center gap-2 text-center">
        <h1 className="overflow-visible m-0 p-0 text-[38px] leading-[1.15] font-bold tracking-[-0.02em] text-[#020202]">
          {__("You're all set!", "animation-addons-for-elementor")}
        </h1>
        <p className="m-0 text-base leading-relaxed text-[#4A4A55]">
          {__("Your setup is complete. Before you start building, come say hello in our community.", "animation-addons-for-elementor")}
        </p>
      </div>

      <div className="flex gap-5 flex-wrap justify-center">
        <CommunityCard
          icon={<FacebookLogo />}
          title={__("Animation Addons Facebook Group", "animation-addons-for-elementor")}
          sub={__("Community", "animation-addons-for-elementor")}
          text={__("Ask questions, share your animated pages and hear about new widgets and templates first.", "animation-addons-for-elementor")}
          cta={__("Join the Facebook Group", "animation-addons-for-elementor")}
          href="https://www.facebook.com/groups/animationaddons"
          primary
        />
        <CommunityCard
          icon={<YouTubeLogo />}
          title={__("Animation Addons on YouTube", "animation-addons-for-elementor")}
          sub="@AnimationAddons"
          text={__("Watch tutorials on GSAP animations, templates and the Elementor MCP.", "animation-addons-for-elementor")}
          cta={__("Subscribe on YouTube", "animation-addons-for-elementor")}
          href="https://www.youtube.com/@AnimationAddons"
        />
      </div>

      <div className="flex gap-3">
        <a href={adminUrl("post-new.php?post_type=page")} className={`${BTN.soft} h-[46px] px-[22px] text-[15px]`}>
          {__("Create a new page", "animation-addons-for-elementor")}
        </a>
        <a href={dashboardUrl} className={`${BTN.primary} h-[46px] px-6 text-[15px]`}>
          {__("Go to Dashboard", "animation-addons-for-elementor")}
        </a>
      </div>
    </div>
  );
};

export default WizFinish;
