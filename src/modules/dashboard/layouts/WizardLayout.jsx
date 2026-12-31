import { useState } from "react";
import { cn } from "@/lib/utils";
import { WizNavList, wizStepIndex } from "@/config/nav/wiz-nav";
import {
  useAtomicExtensions,
  useAtomicWidgets,
  useExtensions,
  useWidgets,
} from "@/hooks/app.hooks";
import { flattenAtomicWidgets } from "@/lib/atomicWidgetService";
import { flattenAtomicExtensions } from "@/lib/atomicExtensionService";
import {
  BTN,
  WizardContext,
  adminUrl,
  wizPost,
} from "@/components/wizards/WizShared";
import WizWelcome from "@/pages/wizards/steps/WizWelcome";

import WizFeatures from "@/pages/wizards/steps/WizFeatures";
import WizTemplates from "@/pages/wizards/steps/WizTemplates";
import WizMcp from "@/pages/wizards/steps/WizMcp";
import WizGoPro from "@/pages/wizards/steps/WizGoPro";
import WizMotionKit from "@/pages/wizards/steps/WizMotionKit";
import WizFinish from "@/pages/wizards/steps/WizFinish";
import { __ } from "@wordpress/i18n";

const STEP_COMPONENTS = {
  welcome: WizWelcome,
  features: WizFeatures,
  templates: WizTemplates,
  mcp: WizMcp,
  "go-pro": WizGoPro,
  motionkit: WizMotionKit,
  finish: WizFinish,
};

const DASHBOARD_URL = adminUrl("admin.php?page=aaeaddon_settings&tab=dashboard");

// The step in the URL, if it is one of ours. Bookmarks from the old 9-step
// wizard (?tab=terms, ?tab=widgets, …) land on Welcome.
const stepFromUrl = () => {
  const tab = new URLSearchParams(window.location.search).get("tab");
  return WizNavList.some((s) => s.path === tab) ? tab : "welcome";
};

const writeUrl = (step) => {
  const url = new URL(window.location.href);
  const page = url.searchParams.get("page");
  url.search = "";
  url.hash = "";
  url.searchParams.set("page", page);
  url.searchParams.set("tab", step);
  window.history.replaceState({}, "", url);
};

const WizNav = ({ current, go }) => {
  const currentIndex = wizStepIndex(current);
  return (
    <nav
      aria-label={__("Setup steps", "animation-addons-for-elementor")}
      className="h-[60px] shrink-0 flex items-center justify-center gap-3 border-0 border-b border-solid border-[#EDEDF0] px-6 overflow-x-auto"
    >
      {WizNavList.map((step, i) => {
        const done = i <= currentIndex;
        const isCurrent = i === currentIndex;
        return (
          <div key={step.path} className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => go(step.path)}
              aria-current={isCurrent ? "step" : undefined}
              className="flex items-center gap-2.5 bg-transparent border-0 p-0 cursor-pointer"
            >
              <span
                className={cn(
                  "w-[26px] h-[26px] rounded-full inline-flex items-center justify-center text-xs leading-none font-semibold",
                  done
                    ? "bg-[#FC6B4A] text-white"
                    : "bg-white text-[#5C5C68] border border-solid border-[#D5D5DC]"
                )}
              >
                {step.serial}
              </span>
              <span
                className={cn(
                  "text-[13px] leading-none whitespace-nowrap",
                  isCurrent ? "font-semibold text-[#020202]" : "text-[#5C5C68]"
                )}
              >
                {step.title}
              </span>
            </button>
            {i < WizNavList.length - 1 && (
              <span aria-hidden="true" className="w-7 h-px bg-[#D5D5DC]" />
            )}
          </div>
        );
      })}
    </nav>
  );
};

const WizardLayout = () => {
  const [step, setStep] = useState(stepFromUrl);

  const { allWidgets } = useWidgets();
  const { allExtensions } = useExtensions();
  const { allAtomicWidgets } = useAtomicWidgets();
  const { allAtomicExtensions } = useAtomicExtensions();

  // V4 can only be offered when the atomic registry actually loaded
  // (Elementor 4.x with the atomic elements on). On an older Elementor the
  // payload has no atomic keys, so V3 is the only real choice.
  const atomicAvailable =
    Object.keys(allAtomicWidgets?.elements || {}).length > 0 ||
    Object.keys(allAtomicExtensions?.elements || {}).length > 0;

  const [mode, setMode] = useState(atomicAvailable ? "v4" : "v3");
  const [usageOptIn, setUsageOptIn] = useState(true);
  const [installMotionKit, setInstallMotionKit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mkError, setMkError] = useState("");

  const useAtomic = mode === "v4" && atomicAvailable;

  const go = (next) => {
    writeUrl(next);
    setStep(next);
    const scroller = document.getElementById("aae-wiz-stage");
    if (scroller) scroller.scrollTop = 0;
  };

  const index = wizStepIndex(step);
  const nextPath = WizNavList[Math.min(index + 1, WizNavList.length - 1)].path;
  const prevPath = WizNavList[Math.max(index - 1, 0)].path;

  /*
   * The V4 path deliberately does NOT write aaeaddon_save_widgets /
   * aaeaddon_save_extensions — not even as an empty array.
   * maybe_enable_used_v3_widgets() only rescues a site whose v3 option has
   * NEVER been written; an empty array would disarm it and an imported v3
   * starter template would render blank. See CLAUDE.md, "The setup wizard".
   */
  const saveSelection = () => {
    if (useAtomic) {
      return Promise.all([
        wizPost({
          action: "aaeaddon_save_atomic_widgets",
          fields: JSON.stringify(flattenAtomicWidgets(allAtomicWidgets)),
        }),
        wizPost({
          action: "aaeaddon_save_atomic_extensions",
          fields: JSON.stringify(flattenAtomicExtensions(allAtomicExtensions)),
        }),
      ]);
    }
    return Promise.all([
      wizPost({
        action: "aaeaddon_save_settings",
        fields: JSON.stringify(allWidgets),
        settings: "aaeaddon_save_widgets",
      }),
      wizPost({
        action: "aaeaddon_save_settings",
        fields: JSON.stringify(allExtensions),
        settings: "aaeaddon_save_extensions",
      }),
    ]);
  };

  const completeWizard = () =>
    wizPost({ action: "aaeaddon_complete_setup_wizard" }).catch(() => null);

  const continueFrom = async () => {
    if (busy) return;

    if (step === "welcome") {
      // Consent is recorded either way, so a "no" is a real answer too.
      wizPost({
        action: "aaeaddon_wizard_usage_optin",
        optin: usageOptIn ? "yes" : "no",
      }).catch(() => null);

      // Same box: the admin's own email, read on the server (never typed
      // here). Sent once, to animation-addons.com only; a repeat is skipped.
      if (usageOptIn) {
        wizPost({ action: "aaeaddon_subscribe" }).catch(() => null);
      }
    }

    if (step === "features") {
      setBusy(true);
      try {
        await saveSelection();
      } catch (error) {
        console.log(error); // eslint-disable-line no-console
      }
      setBusy(false);
    }

    if (step === "motionkit" && installMotionKit) {
      setBusy(true);
      setMkError("");
      try {
        const res = await wizPost({ action: "aaeaddon_wizard_install_motionkit" });
        if (!res?.success) {
          setMkError(
            res?.data?.message ||
              __(
                "MotionKit could not be installed automatically. You can install it from Plugins > Add New.",
                "animation-addons-for-elementor"
              )
          );
          setBusy(false);
          return;
        }
      } catch (error) {
        setMkError(
          __(
            "MotionKit could not be installed automatically. You can install it from Plugins > Add New.",
            "animation-addons-for-elementor"
          )
        );
        setBusy(false);
        return;
      }
      setBusy(false);
    }

    if (nextPath === "finish") {
      completeWizard();
    }

    go(nextPath);
  };

  const skipSetup = async (event) => {
    event.preventDefault();
    await completeWizard();
    window.location.href = DASHBOARD_URL;
  };

  const StepComponent = STEP_COMPONENTS[step] || WizWelcome;

  const ctx = {
    step,
    go,
    mode,
    setMode,
    atomicAvailable,
    useAtomic,
    usageOptIn,
    setUsageOptIn,
    installMotionKit,
    setInstallMotionKit,
    mkError,
    completeWizard,
    dashboardUrl: DASHBOARD_URL,
  };

  const continueLabel =
    step === "motionkit" && installMotionKit
      ? busy
        ? __("Installing MotionKit…", "animation-addons-for-elementor")
        : __("Install MotionKit & Continue", "animation-addons-for-elementor")
      : busy
        ? __("Saving…", "animation-addons-for-elementor")
        : __("Continue", "animation-addons-for-elementor");

  return (
    <WizardContext.Provider value={ctx}>
      <div className="wcf-anim2024-wrapper">
        <div className="wcf-anim2024-style font-inter text-[#020202] bg-[#EEEEF1] p-4 rounded-[10px] mr-5 mt-5">
          <div className="h-[calc(100vh-120px)] min-h-[700px] flex flex-col bg-white rounded-xl overflow-hidden border border-solid border-[#E4E4E9]">
            <WizNav current={step} go={go} />

            <div id="aae-wiz-stage" className="flex-1 min-h-0 overflow-y-auto">
              <StepComponent />
            </div>

            {step !== "finish" ? (
              <div
                className={cn(
                  "h-[68px] shrink-0 flex items-center gap-3 px-6 border-0 border-t border-solid border-[#EDEDF0]",
                  step === "welcome" ? "justify-between" : "justify-end"
                )}
              >
                {step === "welcome" ? (
                  <a href={DASHBOARD_URL} onClick={skipSetup} className={cn(BTN.ghost, "px-1")}>
                    {__("Skip setup and go to dashboard", "animation-addons-for-elementor")}
                  </a>
                ) : (
                  <button type="button" className={BTN.secondary} onClick={() => go(prevPath)}>
                    {__("Go back", "animation-addons-for-elementor")}
                  </button>
                )}

                {step === "go-pro" && (
                  <button type="button" className={BTN.ghost} onClick={() => go(nextPath)}>
                    {__("Maybe later", "animation-addons-for-elementor")}
                  </button>
                )}
                {step === "motionkit" && (
                  <button type="button" className={BTN.ghost} onClick={() => { completeWizard(); go(nextPath); }}>
                    {__("Skip for now", "animation-addons-for-elementor")}
                  </button>
                )}

                <button
                  type="button"
                  className={BTN.primary}
                  onClick={continueFrom}
                  disabled={busy}
                >
                  {continueLabel}
                </button>
              </div>
            ) : (
              <div className="h-[68px] shrink-0 flex items-center justify-start px-6 border-0 border-t border-solid border-[#EDEDF0]">
                <button type="button" className={BTN.secondary} onClick={() => go(prevPath)}>
                  {__("Go back", "animation-addons-for-elementor")}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </WizardContext.Provider>
  );
};

export default WizardLayout;
