import { useState } from "react";
import { cn } from "@/lib/utils";
import { STAGE_BG, useWizard } from "@/components/wizards/WizShared";
import {
  useAtomicExtensions,
  useAtomicWidgets,
  useExtensions,
  useWidgets,
} from "@/hooks/app.hooks";
import ShowWizWidgets from "@/components/wizards/ShowWizWidgets";
import ShowWizAtomicWidgets from "@/components/wizards/ShowWizAtomicWidgets";
import ShowWizExtensions from "@/components/wizards/ShowWizExtension";
import ShowWizAtomicExtensions from "@/components/wizards/ShowWizAtomicExtensions";
import { __, sprintf } from "@wordpress/i18n";

/*
 * Step 2 — Widgets and Extensions on one screen, two tabs.
 *
 * The lists themselves are the existing wizard list components: they own the
 * Basic preset seeding (lib/setupPresets.js), the PRO dialogs and the
 * per-item switches, and the layout's Continue saves whatever they hold.
 * Which registry is shown follows the Elementor version picked on step 1.
 */

// Count leaf items in a `{ elements: { group: { elements: {...} } } }` tree.
// A node whose own `elements` is empty is itself an item (v3 GSAP extensions
// that are "coming soon" carry an empty child list).
const countItems = (node) => {
  const children = node?.elements;
  if (!children || typeof children !== "object") return 0;
  return Object.values(children).reduce((sum, child) => {
    const inner = child?.elements;
    const hasInner = inner && typeof inner === "object" && Object.keys(inner).length > 0;
    return sum + (hasInner ? countItems(child) : 1);
  }, 0);
};

const groupCount = (tree) =>
  Object.values(tree?.elements || {}).reduce((sum, group) => sum + countItems(group), 0);

const WizFeatures = () => {
  const { useAtomic } = useWizard();
  const [tab, setTab] = useState("widgets");

  const { allWidgets } = useWidgets();
  const { allExtensions } = useExtensions();
  const { allAtomicWidgets } = useAtomicWidgets();
  const { allAtomicExtensions } = useAtomicExtensions();

  const widgetTotal = groupCount(useAtomic ? allAtomicWidgets : allWidgets);
  const extensionTotal = groupCount(useAtomic ? allAtomicExtensions : allExtensions);

  const tabs = [
    {
      key: "widgets",
      /* translators: %d: number of widgets. */
      label: sprintf(__("Widgets (%d)", "animation-addons-for-elementor"), widgetTotal),
    },
    {
      key: "extensions",
      /* translators: %d: number of extensions. */
      label: sprintf(__("Extensions (%d)", "animation-addons-for-elementor"), extensionTotal),
    },
  ];

  return (
    <div
      className="min-h-full flex flex-col gap-5 px-16 py-7 box-border"
      style={{ background: STAGE_BG }}
    >
      <div className="flex items-end justify-between gap-6 flex-wrap">
        <div className="flex flex-col gap-1.5">
          <h1 className="overflow-visible m-0 p-0 text-[30px] leading-tight font-bold tracking-[-0.02em] text-[#020202]">
            {__("Turn on what you need", "animation-addons-for-elementor")}
          </h1>
          <p className="m-0 text-[15px] leading-normal text-[#4A4A55]">
            {/* translators: followed by the Elementor version name, e.g. "Elementor V4". */}
            {__("Showing items for", "animation-addons-for-elementor")}{" "}
            <strong className="font-semibold text-[#020202]">
              {useAtomic ? "Elementor V4" : "Elementor V3"}
            </strong>
            {__(
              ". You can change any of these later from the Animation Addons dashboard.",
              "animation-addons-for-elementor"
            )}
          </p>
        </div>
        <div
          role="tablist"
          aria-label={__("Feature type", "animation-addons-for-elementor")}
          className="shrink-0 flex p-1 bg-[#F1F1F4] rounded-[10px]"
        >
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                "h-9 px-4 whitespace-nowrap border-0 rounded-lg cursor-pointer font-inter text-sm leading-none font-semibold",
                tab === t.key
                  ? "bg-white text-[#020202] shadow-[0_1px_3px_rgba(23,23,28,0.12)]"
                  : "bg-transparent text-[#5C5C68]"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Both lists stay mounted so a switch flipped on one tab survives a
          visit to the other; only the hidden one is display:none. */}
      <div className="border border-solid border-[#E4E4E9] rounded-xl bg-white overflow-hidden">
        <div className={tab === "widgets" ? "block" : "hidden"}>
          {useAtomic ? <ShowWizAtomicWidgets /> : <ShowWizWidgets />}
        </div>
        <div className={tab === "extensions" ? "block" : "hidden"}>
          {useAtomic ? <ShowWizAtomicExtensions /> : <ShowWizExtensions />}
        </div>
      </div>
    </div>
  );
};

export default WizFeatures;
