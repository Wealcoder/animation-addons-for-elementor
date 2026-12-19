/**
 * Stands in front of every screen that reads the starter template server.
 *
 * Its children mount only after an administrator allowed the connection, so
 * none of their requests can leave before that. PHP refuses an import without
 * consent as well (inc/Remote_Consent.php).
 *
 * Styled inline: the dashboard and the page importer have separate Tailwind
 * builds, and neither scans this folder.
 */
import { useState } from "react";
import { __ } from "@wordpress/i18n";
import { postRemoteConsent } from "./remote-consent";

const TD = "animation-addons-for-elementor";
const PRIVACY_URL = "https://animation-addons.com/privacy-policy/";

const text = { fontSize: 14, lineHeight: 1.6, color: "#525866", margin: 0 };
const button = {
  border: 0,
  borderRadius: 10,
  padding: "11px 18px",
  fontSize: 14,
  fontWeight: 600,
  lineHeight: 1.4,
  color: "#fff",
  background: "#C93A1B",
  cursor: "pointer",
};
const quietButton = {
  border: 0,
  padding: 0,
  font: "inherit",
  color: "inherit",
  background: "none",
  textDecoration: "underline",
  cursor: "pointer",
};

const PrivacyLink = () => (
  <a
    href={PRIVACY_URL}
    target="_blank"
    rel="noopener noreferrer"
    style={{ color: "inherit", textDecoration: "underline" }}
  >
    {__("Privacy policy", TD)}
  </a>
);

// eslint-disable-next-line react/prop-types
const TemplateConsentGate = ({ children, showStop = false }) => {
  const remote = window.WCF_ADDONS_ADMIN?.template_consent || {};
  const [allowed, setAllowed] = useState(!!remote.allowed);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const answer = (next) => {
    setBusy(true);
    setFailed(false);
    postRemoteConsent(remote, next)
      .then(setAllowed)
      .catch(() => setFailed(true))
      .finally(() => setBusy(false));
  };

  const error = failed ? (
    <p role="alert" style={{ ...text, color: "#B42318" }}>
      {__("Could not save your choice. Reload the page and try again.", TD)}
    </p>
  ) : null;

  if (allowed) {
    return (
      <>
        {children}
        {showStop && remote.canChange ? (
          <div
            data-aae-template-consent="on"
            style={{ padding: "10px 24px", textAlign: "center", background: "#fff" }}
          >
            <p style={{ ...text, fontSize: 13 }}>
              {__("This site loads templates from our servers.", TD)}{" "}
              <button
                type="button"
                style={quietButton}
                disabled={busy}
                onClick={() => answer(false)}
              >
                {__("Stop loading", TD)}
              </button>{" "}
              · <PrivacyLink />
            </p>
            {error}
          </div>
        ) : null}
      </>
    );
  }

  return (
    <div
      data-aae-template-consent="off"
      style={{
        display: "flex",
        justifyContent: "center",
        alignItems: "flex-start",
        boxSizing: "border-box",
        minHeight: "100vh",
        padding: "80px 24px",
        background: "#F9F9F9",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 16,
          maxWidth: 560,
          padding: 32,
          borderRadius: 16,
          border: "1px solid #E1E4EA",
          background: "#fff",
        }}
      >
        <h2 style={{ fontSize: 20, fontWeight: 600, lineHeight: 1.35, color: "#0E121B", margin: 0 }}>
          {__("Load templates from our servers?", TD)}
        </h2>
        <p style={text}>
          {__(
            "The templates are on themecrowdy.com and, for the library in the editor, on block.animation-addons.com. To show them, your browser sends its IP address and your search or filter there. An import also sends your site address and downloads the files of the template you chose.",
            TD,
          )}
        </p>
        <p style={text}>
          {__("Nothing is sent until you allow it, and you can stop it at any time.", TD)}{" "}
          <PrivacyLink />
        </p>
        {remote.canChange ? (
          <button type="button" style={button} disabled={busy} onClick={() => answer(true)}>
            {__("Allow and show templates", TD)}
          </button>
        ) : (
          <p style={{ ...text, color: "#0E121B" }}>
            {__("Ask an administrator of this site to allow it.", TD)}
          </p>
        )}
        {error}
        <a
          href={`${window.WCF_ADDONS_ADMIN?.adminURL || ""}admin.php?page=aaeaddon_settings`}
          style={{ ...text, textDecoration: "underline" }}
        >
          {__("Back to the dashboard", TD)}
        </a>
      </div>
    </div>
  );
};

export default TemplateConsentGate;
