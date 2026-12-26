import { CheckList, STAGE_BG, UTM } from "@/components/wizards/WizShared";
import { __ } from "@wordpress/i18n";

const PLAN_FACTS = [
  __("Every GSAP animation effect, plus Lottie and the preset library", "animation-addons-for-elementor"),
  __("50 atomic elements and 29 V4 extensions", "animation-addons-for-elementor"),
  __("Conditional form fields, extra validation, Brevo, Mailchimp and Create User", "animation-addons-for-elementor"),
  __("Popups, Custom Fields and Code Snippets", "animation-addons-for-elementor"),
  __("400+ website templates, 10,000+ sections and new templates every month", "animation-addons-for-elementor"),
  __("Priority help desk, usually within one business day", "animation-addons-for-elementor"),
];

const ROWS = [
  { f: __("V4 atomic elements", "animation-addons-for-elementor"), free: "33", pro: "50" },
  { f: __("V4 extensions", "animation-addons-for-elementor"), free: "11", pro: "29" },
  { f: __("GSAP animation", "animation-addons-for-elementor"), free: __("None", "animation-addons-for-elementor"), pro: __("Every effect", "animation-addons-for-elementor") },
  { f: __("Classic widgets", "animation-addons-for-elementor"), free: "71", pro: "100" },
  { f: __("Classic extensions", "animation-addons-for-elementor"), free: "8", pro: "24" },
  { f: __("Classic starter templates", "animation-addons-for-elementor"), free: "80+", pro: "300+" },
  { f: __("V4 website templates", "animation-addons-for-elementor"), free: __("Free selection", "animation-addons-for-elementor"), pro: "100+" },
  { f: __("V4 section templates", "animation-addons-for-elementor"), free: __("Free selection", "animation-addons-for-elementor"), pro: "500+" },
  { f: __("Support", "animation-addons-for-elementor"), free: __("WordPress.org forum", "animation-addons-for-elementor"), pro: __("Priority help desk", "animation-addons-for-elementor") },
];

const TH = "text-left py-2.5 text-xs leading-none font-semibold text-[#5C5C68] uppercase tracking-[0.04em]";

const WizGoPro = () => (
  <div
    className="min-h-full flex items-center gap-12 px-16 py-8 box-border"
    style={{ background: STAGE_BG }}
  >
    <div className="shrink-0 w-[470px] flex flex-col gap-4">
      <span className="self-start text-xs leading-none font-bold text-[#7A3E00] bg-[#FEE6C6] px-3 py-1.5 rounded-md">
        {__("PRO", "animation-addons-for-elementor")}
      </span>
      <h1 className="overflow-visible m-0 p-0 text-4xl leading-[1.15] font-bold tracking-[-0.02em] text-[#020202]">
        {__("What Pro adds", "animation-addons-for-elementor")}
      </h1>
      <p className="m-0 text-base leading-relaxed text-[#4A4A55]">
        {__(
          "A separate plugin with more widgets, animation extensions and templates. The free plugin works without it.",
          "animation-addons-for-elementor"
        )}
      </p>
      <h2 className="overflow-visible m-0 mt-1 p-0 text-[15px] leading-snug font-semibold text-[#020202]">
        {__("What Pro includes", "animation-addons-for-elementor")}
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
        {__("Get Pro Version", "animation-addons-for-elementor")}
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
        {__("Free vs Pro", "animation-addons-for-elementor")}
      </h2>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-[#F6F4FF]">
            <th scope="col" className={`${TH} px-5`}>{__("Feature", "animation-addons-for-elementor")}</th>
            <th scope="col" className={`${TH} px-3 w-40`}>{__("Free", "animation-addons-for-elementor")}</th>
            <th scope="col" className={`${TH} pl-3 pr-5 w-[170px] font-bold text-[#3A2F8C]`}>{__("Pro", "animation-addons-for-elementor")}</th>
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
