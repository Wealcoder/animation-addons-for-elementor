import { BTN, ExternalIcon, STAGE_BG, adminUrl, useWizard } from "@/components/wizards/WizShared";
import { __ } from "@wordpress/i18n";

const CommunityCard = ({ icon, iconBg, title, sub, text, cta, href, primary }) => (
  <section className="w-[440px] max-w-full box-border flex flex-col gap-3 px-6 py-[22px] bg-white border border-solid border-[#E4E4E9] rounded-2xl shadow-[0_12px_32px_rgba(23,23,28,0.06)]">
    <div className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center"
        style={{ background: iconBg }}
      >
        {icon}
      </span>
      <div className="flex flex-col gap-1">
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
          iconBg="#1464D2"
          icon={
            <svg width="22" height="22" viewBox="0 0 24 24" fill="#FFFFFF">
              <path d="M14 8h3V4h-3c-2.8 0-5 2.2-5 5v2H7v4h2v9h4v-9h3l1-4h-4V9c0-.6.4-1 1-1z" />
            </svg>
          }
          title={__("Animation Addons Facebook Group", "animation-addons-for-elementor")}
          sub={__("Community", "animation-addons-for-elementor")}
          text={__("Ask questions, share your animated pages and hear about new widgets and templates first.", "animation-addons-for-elementor")}
          cta={__("Join the Facebook Group", "animation-addons-for-elementor")}
          href="https://www.facebook.com/groups/animationaddons"
          primary
        />
        <CommunityCard
          iconBg="#E5262A"
          icon={
            <svg width="22" height="22" viewBox="0 0 24 24" fill="#FFFFFF">
              <path d="M9 7.5v9l8-4.5-8-4.5z" />
            </svg>
          }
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
