import { CheckList, STAGE_BG, UTM } from "@/components/wizards/WizShared";

const PLAN_FACTS = [
  "Every GSAP animation effect, plus Lottie and the preset library",
  "41 atomic elements and 29 V4 extensions",
  "Advanced form fields, multi-step forms, conditional fields and Create User",
  "Dynamic Tags and PHP in Code Snippets",
  "400+ website templates, 10,000+ sections and new templates every month",
  "Priority help desk, usually within one business day",
];

const ROWS = [
  { f: "V4 atomic elements", free: "30", pro: "41" },
  { f: "V4 extensions", free: "9", pro: "29" },
  { f: "GSAP animation", free: "None", pro: "Every effect" },
  { f: "Classic widgets", free: "73", pro: "102" },
  { f: "Classic extensions", free: "7", pro: "25+" },
  { f: "Classic starter templates", free: "80+", pro: "300+" },
  { f: "V4 website templates", free: "Free selection", pro: "100+" },
  { f: "V4 section templates", free: "Free selection", pro: "500+" },
  { f: "Support", free: "WordPress.org forum", pro: "Priority help desk" },
];

const TH = "text-left py-2.5 text-xs leading-none font-semibold text-[#5C5C68] uppercase tracking-[0.04em]";

const WizGoPro = () => (
  <div
    className="min-h-full flex items-center gap-12 px-16 py-8 box-border"
    style={{ background: STAGE_BG }}
  >
    <div className="shrink-0 w-[470px] flex flex-col gap-4">
      <span className="self-start text-xs leading-none font-bold text-[#7A3E00] bg-[#FEE6C6] px-3 py-1.5 rounded-md">
        PRO
      </span>
      <h1 className="overflow-visible m-0 p-0 text-4xl leading-[1.15] font-bold tracking-[-0.02em] text-[#020202]">
        Access all Pro features
      </h1>
      <p className="m-0 text-base leading-relaxed text-[#4A4A55]">
        Unlock every premium widget, extension and template. Works with Elementor
        3 and 4, no Elementor Pro needed.
      </p>
      <h2 className="overflow-visible m-0 mt-1 p-0 text-[15px] leading-snug font-semibold text-[#020202]">
        What Pro includes
      </h2>
      <CheckList
        items={PLAN_FACTS}
        gap="gap-2"
        className="text-sm text-[#26262E]"
        tint="#ECE8FF"
        stroke="#5B4BD6"
        size={18}
      />
      <a
        href={`https://animation-addons.com/pricing/?${UTM}`}
        target="_blank"
        rel="noopener noreferrer"
        className="self-start h-12 inline-flex items-center gap-2 px-6 text-[15px] leading-none font-semibold text-white hover:text-white no-underline rounded-lg bg-[linear-gradient(90deg,#FC6B4A_0%,#F99F34_100%)]"
      >
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none">
          <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8z" stroke="#FFFFFF" strokeWidth="2" strokeLinejoin="round" />
        </svg>
        Get Pro Version
      </a>
    </div>

    <section
      aria-labelledby="aae-wiz-cmp"
      className="flex-1 min-w-0 flex flex-col bg-white border border-solid border-[#E4E0FA] rounded-[14px] overflow-hidden"
    >
      <h2
        id="aae-wiz-cmp"
        className="overflow-visible m-0 px-5 py-4 text-base leading-snug font-semibold text-[#020202] border-0 border-b border-solid border-[#EDEDF0]"
      >
        Free vs Pro
      </h2>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-[#F6F4FF]">
            <th scope="col" className={`${TH} px-5`}>Feature</th>
            <th scope="col" className={`${TH} px-3 w-40`}>Free</th>
            <th scope="col" className={`${TH} pl-3 pr-5 w-[170px] font-bold text-[#3A2F8C]`}>Pro</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => (
            <tr key={r.f} className="border-0 border-t border-solid border-[#EDEDF0]">
              <th scope="row" className="text-left px-5 py-[11px] text-sm leading-snug font-medium text-[#26262E]">
                {r.f}
              </th>
              <td className="px-3 py-[11px] text-sm leading-snug text-[#5C5C68]">{r.free}</td>
              <td className="pl-3 pr-5 py-[11px] text-sm leading-snug font-semibold text-[#020202]">{r.pro}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  </div>
);

export default WizGoPro;
