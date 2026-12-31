import { BTN, CheckList, Pill, ProTag, STAGE_BG, UTM, adminUrl } from "@/components/wizards/WizShared";
import { __ } from "@wordpress/i18n";
import McpChat from "../../../../../../public/images/wizard/wiz-mcp-chat.gif";

const FEATURES = [
  __("Builds full pages and whole websites from 10,000+ section templates", "animation-addons-for-elementor"),
  __("Adds GSAP animation such as split text, parallax and pinning when you ask", "animation-addons-for-elementor"),
  __("Creates real Elementor widgets you can edit in the Style tab", "animation-addons-for-elementor"),
  __("Uses your global Classes and Variables, so pages match your design", "animation-addons-for-elementor"),
  __("Uses your own Claude or ChatGPT plan, with secure sign-in and no password in the chat", "animation-addons-for-elementor"),
];

const WizMcp = () => {
  const isPro = !!WCF_ADDONS_ADMIN?.addons_config?.wcf_valid;

  return (
    <div
      className="min-h-full flex items-center gap-12 px-16 py-8 box-border"
      style={{ background: STAGE_BG }}
    >
      <div className="flex-1 min-w-0 flex flex-col gap-4">
        <div className="flex gap-2">
          <Pill>Elementor MCP</Pill>
          <ProTag />
        </div>
        <h1 className="overflow-visible m-0 p-0 text-[30px] leading-tight font-bold tracking-[-0.02em] text-[#020202]">
          {__("Build Elementor websites by chatting with Claude or ChatGPT", "animation-addons-for-elementor")}
        </h1>
        <p className="m-0 text-base leading-relaxed text-[#4A4A55]">
          {__(
            "Connect your AI to your site once. Then describe the page or animation you want, and it builds it for you.",
            "animation-addons-for-elementor"
          )}
        </p>
        <CheckList items={FEATURES} gap="gap-[9px]" />
        <div className="flex items-center gap-4 mt-1 flex-wrap">
          {isPro ? (
            <a
              href={adminUrl("admin.php?page=aaeaddon_settings&tab=ai-configuration")}
              target="_blank"
              rel="noopener noreferrer"
              className={BTN.soft}
            >
              {__("Set up AI & Connections", "animation-addons-for-elementor")}
            </a>
          ) : (
            <a
              href={`https://animation-addons.com/elementor-mcp/?${UTM}`}
              target="_blank"
              rel="noopener noreferrer"
              className={BTN.soft}
            >
              {__("See how it works", "animation-addons-for-elementor")}
            </a>
          )}
          <a
            href={`https://animation-addons.com/docs/getting-started/connect-ai-app/?${UTM}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm leading-none font-medium text-[#E5502D] hover:text-[#A93718] underline"
          >
            {__("Read the setup guide", "animation-addons-for-elementor")}
          </a>
        </div>
      </div>

      <img
        src={McpChat}
        alt={__("Claude chat importing an Animation Addons starter template through the Elementor MCP", "animation-addons-for-elementor")}
        className="shrink-0 w-[430px] h-[430px] object-cover block rounded-2xl bg-[#1F1F1F] shadow-[0_20px_44px_rgba(10,10,15,0.22)] max-xl:hidden"
      />
    </div>
  );
};

export default WizMcp;
