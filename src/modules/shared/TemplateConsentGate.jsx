/**
 * Stands in front of every screen that reads the starter template server.
 *
 * Its children mount only after an administrator allowed the connection, so
 * none of their requests can leave before that. PHP refuses an import without
 * consent as well (inc/Remote_Consent.php).
 *
 * Carries its own small stylesheet: the dashboard and the page importer have
 * separate Tailwind builds, and neither scans this folder. The look follows the
 * setup wizard (WizShared.jsx). The picture is drawn with CSS, because a real
 * template image would be a request before consent.
 */
/* eslint-disable react/prop-types */
import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { __ } from "@wordpress/i18n";
import { postRemoteConsent } from "./remote-consent";

const PRIVACY_URL = "https://animation-addons.com/privacy-policy/";

const CSS = `
.aae-cg{display:flex;align-items:center;justify-content:center;box-sizing:border-box;min-height:calc(100vh - 88px);padding:40px 24px;color:#26262E;background:linear-gradient(180deg,rgba(255,255,255,0) 0%,#fff 78%),linear-gradient(90deg,#FFEDE4 0%,#F2EDFF 100%)}
.aae-cg *{box-sizing:border-box}
.aae-cg__card{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,460px);width:100%;max-width:1120px;overflow:hidden;border:1px solid #EBE6EC;border-radius:24px;background:#fff;box-shadow:0 1px 2px rgba(10,10,15,.04),0 32px 64px -24px rgba(58,30,60,.22)}
.aae-cg__main{display:flex;flex-direction:column;align-items:flex-start;padding:48px}
.aae-cg__pill{padding:6px 12px;border-radius:99px;background:#FFE9E2;color:#B93A17;font-size:12px;font-weight:600;line-height:1.2}
.aae-cg h2{margin:18px 0 0;padding:0;color:#020202;font-size:34px;font-weight:700;line-height:1.15;letter-spacing:-.02em;text-wrap:balance}
.aae-cg__list{display:grid;gap:20px;margin:28px 0 0;padding:0;list-style:none}
.aae-cg__list li{display:grid;grid-template-columns:40px minmax(0,1fr);gap:14px;margin:0}
.aae-cg__icon{display:grid;place-items:center;width:40px;height:40px;border-radius:12px;background:#FFF1EC;color:#D4401C}
.aae-cg__list b{display:block;color:#020202;font-size:15px;font-weight:600;line-height:1.4}
.aae-cg p{margin:2px 0 0;color:#4A4A55;font-size:14px;line-height:1.6}
.aae-cg p a,.aae-cg-on a{color:inherit;text-decoration:underline;text-underline-offset:2px}
.aae-cg__row{display:flex;flex-wrap:wrap;gap:12px;margin-top:32px}
.aae-cg__btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:12px 22px;border:1px solid transparent;border-radius:10px;font:inherit;font-size:15px;font-weight:600;line-height:1.3;text-decoration:none;cursor:pointer;transition:background-color .15s,box-shadow .15s,border-color .15s}
.aae-cg__btn--go{background:#D4401C;color:#fff;box-shadow:inset 0 1px 0 rgba(255,255,255,.22),0 10px 20px -10px rgba(212,64,28,.75)}
.aae-cg__btn--go:hover{background:#B93313}
.aae-cg__btn--go:disabled{opacity:.6;cursor:wait}
.aae-cg__btn--back{border-color:#D5D5DC;background:#fff;color:#26262E}
.aae-cg__btn--back:hover{border-color:#A9A9B6;color:#020202}
.aae-cg__btn:focus-visible,.aae-cg a:focus-visible,.aae-cg-on :focus-visible{outline:2px solid #D4401C;outline-offset:2px}
.aae-cg p.aae-cg__ask{margin-top:28px;padding:12px 16px;border-radius:10px;background:#FFF6E5;color:#6B4300;font-weight:500}
.aae-cg p.aae-cg__error,.aae-cg-on__error{margin:14px 0 0;color:#B42318}
.aae-cg__art{position:relative;overflow:hidden;min-height:480px;background:linear-gradient(160deg,#FFE3D8 0%,#EDE6FF 100%)}
.aae-cg__wall{position:absolute;inset:-48px -70px -48px 36px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-content:start;transform:rotate(-6deg)}
.aae-cg__wall i{display:block}
.aae-cg__shot{display:flex;flex-direction:column;gap:9px;height:216px;padding:14px;border-radius:14px;background:#fff;box-shadow:0 14px 28px -14px rgba(58,30,60,.35)}
.aae-cg__shot:nth-child(odd){transform:translateY(30px)}
.aae-cg__shot--dark{background:#15151C}
.aae-cg__shot i{height:7px;border-radius:4px;background:#D9D6DF}
.aae-cg__shot--dark i{background:#4A4A58}
.aae-cg__shot i:first-child{width:42%;background:#15151C}
.aae-cg__shot--dark i:first-child{background:#fff}
.aae-cg__shot i.is-pic{flex:1;width:100%;border-radius:9px;background:var(--pic)}
.aae-cg-on{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px 14px;padding:10px 24px;border-bottom:1px solid #EAEAEF;background:#fff;color:#4A4A55;font-size:13px;line-height:1.5;text-align:center}
[data-aae-consent-slot]>.aae-cg-on{padding:0;border:0}
.aae-cg-on__state{display:inline-flex;align-items:center;gap:8px}
.aae-cg-on__state::before{content:"";width:8px;height:8px;border-radius:50%;background:#2BB673;box-shadow:0 0 0 3px #DDF5EA}
.aae-cg-on button{min-height:32px;padding:5px 12px;border:1px solid #D5D5DC;border-radius:8px;background:#fff;color:#26262E;font:inherit;font-weight:500;cursor:pointer}
.aae-cg-on button:hover{border-color:#A9A9B6;color:#020202}
.aae-cg-on__error{flex-basis:100%;margin:0}
@media(max-width:960px){.aae-cg__card{grid-template-columns:minmax(0,1fr);max-width:640px}.aae-cg__art{order:-1;min-height:0;height:190px}.aae-cg__wall{inset:-70px -20px auto 20px;grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:600px){.aae-cg{padding:20px 12px}.aae-cg__main{padding:28px 20px}.aae-cg h2{font-size:27px}.aae-cg__row,.aae-cg__btn{width:100%}.aae-cg__art{height:140px}}
@media(prefers-reduced-motion:reduce){.aae-cg__btn{transition:none}}
`;

const ICONS = {
  browse: "M12 3a9 9 0 100 18 9 9 0 000-18zM3.5 12h17M12 3c2.4 2.5 3.6 5.5 3.6 9s-1.2 6.5-3.6 9c-2.4-2.5-3.6-5.5-3.6-9S9.6 5.5 12 3z",
  files: "M12 4v10m0 0l-4-4m4 4l4-4M5 19h14",
  choice: "M12 3l7 3v5.5c0 4.3-2.9 7.9-7 9.5-4.1-1.6-7-5.2-7-9.5V6l7-3zM9 11.8l2.2 2.2L15.2 10",
};

const Point = ({ icon, title, children }) => (
  <li>
    <span className="aae-cg__icon" aria-hidden="true">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d={ICONS[icon]} />
      </svg>
    </span>
    <div>
      <b>{title}</b>
      <p>{children}</p>
    </div>
  </li>
);

const SHOTS = [
  ["", "linear-gradient(140deg,#FDB04B,#F98A2C)"],
  ["aae-cg__shot--dark", "linear-gradient(140deg,#9C8DFB,#6A57E0)"],
  ["aae-cg__shot--dark", "linear-gradient(140deg,#FF8A6B,#E5502D)"],
  ["", "linear-gradient(140deg,#4CCB8D,#1E9E62)"],
  ["", "linear-gradient(140deg,#8FB8FF,#4B7BE8)"],
  ["aae-cg__shot--dark", "linear-gradient(140deg,#FFD08A,#F3A13A)"],
];

const Art = () => (
  <div className="aae-cg__art" aria-hidden="true">
    <div className="aae-cg__wall">
      {SHOTS.map(([tone, pic]) => (
        <div key={pic} className={`aae-cg__shot ${tone}`}>
          <i />
          <i className="is-pic" style={{ "--pic": pic }} />
          <i style={{ width: "78%" }} />
          <i style={{ width: "54%" }} />
        </div>
      ))}
    </div>
  </div>
);

const PrivacyLink = () => (
  <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">
    {__("Privacy policy", "animation-addons-for-elementor")}
  </a>
);

const TemplateConsentGate = ({ children, showStop = false }) => {
  const remote = window.WCF_ADDONS_ADMIN?.template_consent || {};
  const [allowed, setAllowed] = useState(!!remote.allowed);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // A page with a header has a place for the bar in it; the others show the
  // bar above the list.
  const [slot, setSlot] = useState(null);
  useLayoutEffect(() => {
    setSlot(document.querySelector("[data-aae-consent-slot]"));
  }, []);

  const answer = (next) => {
    setBusy(true);
    setFailed(false);
    postRemoteConsent(remote, next)
      .then(setAllowed)
      .catch(() => setFailed(true))
      .finally(() => setBusy(false));
  };

  const error = (className) =>
    failed ? (
      <p role="alert" className={className}>
        {__("Could not save your choice. Reload the page and try again.", "animation-addons-for-elementor")}
      </p>
    ) : null;

  if (allowed) {
    const bar =
      showStop && remote.canChange ? (
        <div className="aae-cg-on" data-aae-template-consent="on">
          <style>{CSS}</style>
          <span className="aae-cg-on__state">
            {__("This site loads templates from our servers.", "animation-addons-for-elementor")}
          </span>
          <button type="button" disabled={busy} onClick={() => answer(false)}>
            {__("Stop loading", "animation-addons-for-elementor")}
          </button>
          <PrivacyLink />
          {error("aae-cg-on__error")}
        </div>
      ) : null;

    return (
      <>
        {slot ? createPortal(bar, slot) : bar}
        {children}
      </>
    );
  }

  return (
    <div className="aae-cg" data-aae-template-consent="off">
      <style>{CSS}</style>
      <div className="aae-cg__card">
        <div className="aae-cg__main">
          <span className="aae-cg__pill">{__("Template library", "animation-addons-for-elementor")}</span>
          <h2>{__("Load templates from our servers?", "animation-addons-for-elementor")}</h2>
          <ul className="aae-cg__list">
            <Point icon="browse" title={__("When you browse", "animation-addons-for-elementor")}>
              {__(
                "Your browser sends its IP address and your search or filter to themecrowdy.com and, for the library in the editor, to block.animation-addons.com.",
                "animation-addons-for-elementor",
              )}
            </Point>
            <Point icon="files" title={__("When you import", "animation-addons-for-elementor")}>
              {__(
                "Your site address is sent too, and the files of the template you chose are downloaded.",
                "animation-addons-for-elementor",
              )}
            </Point>
            <Point icon="choice" title={__("You decide", "animation-addons-for-elementor")}>
              {__("Nothing is sent until you allow it, and you can stop it at any time.", "animation-addons-for-elementor")}{" "}
              <PrivacyLink />
            </Point>
          </ul>
          {remote.canChange ? null : (
            <p className="aae-cg__ask">
              {__("Ask an administrator of this site to allow it.", "animation-addons-for-elementor")}
            </p>
          )}
          <div className="aae-cg__row">
            {remote.canChange ? (
              <button
                type="button"
                className="aae-cg__btn aae-cg__btn--go"
                disabled={busy}
                onClick={() => answer(true)}
              >
                {__("Allow and show templates", "animation-addons-for-elementor")}
              </button>
            ) : null}
            <a
              className="aae-cg__btn aae-cg__btn--back"
              href={`${window.WCF_ADDONS_ADMIN?.adminURL || ""}admin.php?page=aaeaddon_settings`}
            >
              {__("Back to the dashboard", "animation-addons-for-elementor")}
            </a>
          </div>
          {error("aae-cg__error")}
        </div>
        <Art />
      </div>
    </div>
  );
};

export default TemplateConsentGate;
