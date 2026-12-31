import { __, sprintf } from "@wordpress/i18n";
import { useState } from "react";
import { toast } from "sonner";

/**
 * Settings → Email Updates.
 *
 * Shows what this site shared and gives the three actions: Subscribe,
 * Stop emails, Delete my data. Every action goes to admin-ajax
 * (inc/admin/class-subscribe.php), which talks to animation-addons.com.
 * Nothing here talks to Brevo and nothing here holds a key.
 */
const post = (body) =>
  fetch(WCF_ADDONS_ADMIN.ajaxurl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    credentials: "same-origin",
    body: new URLSearchParams({ nonce: WCF_ADDONS_ADMIN.nonce, ...body }),
  }).then((response) => response.json());

const STATUS_TEXT = {
  subscribed: __("You get our product updates and tips at this address.", "animation-addons-for-elementor"),
  unsubscribed: __("Emails are stopped. We send nothing to this address.", "animation-addons-for-elementor"),
};

const EmailUpdatesPanel = () => {
  const boot = WCF_ADDONS_ADMIN?.subscription || {};
  const [state, setState] = useState({
    status: boot.status || "",
    email: boot.email || "",
  });
  const [email, setEmail] = useState(boot.email || WCF_ADDONS_ADMIN?.user?.email || "");
  const [busy, setBusy] = useState("");

  const run = async (action, body, success) => {
    setBusy(action);
    try {
      const res = await post({ action, ...body });
      if (!res?.success) {
        throw new Error(res?.data?.message || __("Something went wrong.", "animation-addons-for-elementor"));
      }
      setState({ status: res.data.status || "", email: res.data.email || "" });
      toast.success(success, { position: "top-right" });
    } catch (error) {
      toast.error(String(error?.message || error), { position: "top-right" });
    } finally {
      setBusy("");
    }
  };

  const active = state.status === "subscribed";
  const known = state.status !== "";

  return (
    <div className="bg-background rounded-lg p-8 max-w-[640px] flex flex-col gap-5" data-aae-email-updates>
      <div className="flex flex-col gap-2">
        <h3 className="m-0 text-[16px] font-medium text-[var(--900,#181B25)]">
          {__("Email Updates", "animation-addons-for-elementor")}
        </h3>
        <p className="m-0 text-sm text-text-secondary leading-relaxed">
          {__(
            "Product updates, new features and tips from Animation Addons. Only if you ask for them, and you can stop them any time.",
            "animation-addons-for-elementor"
          )}
        </p>
      </div>

      {known && (
        <div className="rounded-lg border border-solid border-[#E4E4E9] p-4 flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-[var(--900,#181B25)] break-all">{state.email}</span>
          <span className="text-[13px] text-[var(--600,#525866)] leading-relaxed">{STATUS_TEXT[state.status]}</span>
        </div>
      )}

      {!active && (
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-label={__("Email address for updates", "animation-addons-for-elementor")}
            className="h-9 w-[280px] max-w-full px-3 m-0 rounded-md border border-solid border-[#E4E4E9] bg-white text-[13px]"
          />
          <button
            type="button"
            disabled={!!busy || !email.trim()}
            onClick={() =>
              run(
                "aaeaddon_subscribe",
                { email: email.trim() },
                __("Subscribed. A welcome email is on its way.", "animation-addons-for-elementor")
              )
            }
            className="h-9 px-4 rounded-md border-0 bg-[#FC6B4A] text-white text-[13px] font-medium cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {busy === "aaeaddon_subscribe"
              ? __("Sending…", "animation-addons-for-elementor")
              : __("Subscribe", "animation-addons-for-elementor")}
          </button>
        </div>
      )}

      {known && (
        <div className="flex flex-wrap gap-3">
          {active && (
            <button
              type="button"
              disabled={!!busy}
              onClick={() =>
                run("aaeaddon_unsubscribe", {}, __("Emails stopped.", "animation-addons-for-elementor"))
              }
              className="h-9 px-4 rounded-md border border-solid border-[#E4E4E9] bg-white text-[13px] text-[var(--900,#181B25)] cursor-pointer disabled:opacity-60"
            >
              {busy === "aaeaddon_unsubscribe"
                ? __("Stopping…", "animation-addons-for-elementor")
                : __("Stop emails", "animation-addons-for-elementor")}
            </button>
          )}
          <button
            type="button"
            disabled={!!busy}
            onClick={() =>
              run(
                "aaeaddon_forget_me",
                {},
                __("Your email was deleted from our list and from this site.", "animation-addons-for-elementor")
              )
            }
            className="h-9 px-4 rounded-md border border-solid border-[#F3C9C9] bg-white text-[13px] text-[#C0392B] cursor-pointer disabled:opacity-60"
          >
            {busy === "aaeaddon_forget_me"
              ? __("Deleting…", "animation-addons-for-elementor")
              : __("Delete my data", "animation-addons-for-elementor")}
          </button>
        </div>
      )}

      <p className="m-0 text-xs text-[var(--600,#525866)] leading-relaxed">
        {sprintf(
          /* translators: %s: list of what is shared. */
          __("What is shared: %s.", "animation-addons-for-elementor"),
          __(
            "your email, name, site URL, plugin version and site language, sent to animation-addons.com and kept in our email service, Brevo",
            "animation-addons-for-elementor"
          )
        )}{" "}
        <a
          href="https://animation-addons.com/privacy-policy/"
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#C8431F] underline"
        >
          {__("Privacy policy", "animation-addons-for-elementor")}
        </a>
      </p>
    </div>
  );
};

export default EmailUpdatesPanel;
