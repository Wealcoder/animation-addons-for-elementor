import { BTN, CheckList, Pill, ProTag, STAGE_BG, UTM, adminUrl } from "@/components/wizards/WizShared";

const FEATURES = [
  "Builds full pages and whole websites from 10,000+ section templates",
  "Adds GSAP animation such as split text, parallax and pinning when you ask",
  "Creates real Elementor widgets you can edit in the Style tab",
  "Uses your global Classes and Variables, so pages match your design",
  "Uses your own Claude or ChatGPT plan, with secure sign-in and no password in the chat",
];

const HOW_TO = [
  "Install and activate Animation Addons Pro, then open AI Configuration in the dashboard.",
  "In Claude or ChatGPT, add a custom connector with your website address.",
  "Sign in with your WordPress account and approve the connection.",
  "Start a new chat and describe the page or animation you want.",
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
          Build Elementor websites by chatting with Claude or ChatGPT
        </h1>
        <p className="m-0 text-base leading-relaxed text-[#4A4A55]">
          Connect your AI to your site once. Then describe the page or animation
          you want, and it builds it for you.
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
              Set up AI &amp; Connections
            </a>
          ) : (
            <a
              href={`https://animation-addons.com/elementor-mcp/?${UTM}`}
              target="_blank"
              rel="noopener noreferrer"
              className={BTN.soft}
            >
              See how it works
            </a>
          )}
          <a
            href={`https://animation-addons.com/docs/getting-started/connect-ai-app/?${UTM}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm leading-none font-medium text-[#E5502D] hover:text-[#A93718] underline"
          >
            Read the setup guide
          </a>
        </div>
      </div>

      <div className="shrink-0 w-[540px] flex flex-col gap-3.5 max-xl:hidden">
        <div
          aria-hidden="true"
          className="flex flex-col gap-3 p-[18px] bg-white border border-solid border-[#E4E4E9] rounded-2xl shadow-[0_16px_40px_rgba(23,23,28,0.08)]"
        >
          <div className="flex items-center gap-2 pb-2.5 border-0 border-b border-solid border-[#EDEDF0]">
            <span className="w-[26px] h-[26px] rounded-lg bg-[#020202] flex items-center justify-center">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4"
                  stroke="#F99F34"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <span className="text-[13px] leading-none font-semibold">AI chat</span>
            <span className="ml-auto text-[11px] leading-none font-semibold text-[#1E7A4C] bg-[#E3F6EC] px-2 py-[3px] rounded-full">
              Connected to your site
            </span>
          </div>
          <div className="self-end max-w-[380px] px-3.5 py-2.5 bg-[#020202] text-white rounded-[14px_14px_4px_14px] text-[13px] leading-normal">
            Build a landing page for my coffee shop with a parallax hero and a menu section.
          </div>
          <div className="self-start max-w-[420px] px-3.5 py-2.5 bg-[#F4F4F6] text-[#26262E] rounded-[14px_14px_14px_4px] text-[13px] leading-normal">
            Done. I built a 6-section page from Animation Addons sections and added a
            parallax effect to the hero. Every part is a normal Elementor widget you can edit.
          </div>
          <div className="flex gap-2 p-2.5 bg-[#FFF4F0] rounded-[10px]">
            <div className="flex-[2] h-16 rounded-md bg-[#F99F34]" />
            <div className="flex-1 flex flex-col gap-1.5">
              <div className="flex-1 rounded-md bg-white" />
              <div className="flex-1 rounded-md bg-[#FFE9E2]" />
            </div>
            <div className="flex-1 h-16 rounded-md bg-[#020202]" />
          </div>
        </div>

        <section
          aria-labelledby="aae-wiz-mcp-steps"
          className="flex flex-col gap-2.5 px-[18px] py-4 bg-white border border-solid border-[#E4E4E9] rounded-[14px]"
        >
          <h2 id="aae-wiz-mcp-steps" className="overflow-visible m-0 p-0 text-sm leading-snug font-semibold text-[#020202]">
            Connect in 4 steps
          </h2>
          <ol className="m-0 p-0 list-none flex flex-col gap-2">
            {HOW_TO.map((text, i) => (
              <li key={text} className="flex items-start gap-2.5 text-[13px] leading-[1.45] text-[#26262E]">
                <span className="w-5 h-5 shrink-0 rounded-full bg-[#020202] text-white text-[11px] leading-none font-bold flex items-center justify-center">
                  {i + 1}
                </span>
                <span className="leading-[1.45]">{text}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
};

export default WizMcp;
