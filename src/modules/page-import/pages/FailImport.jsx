import { __, sprintf } from "@wordpress/i18n";
import { Button } from "C/components/ui/button";
import CompleteBG from "../../../../public/images/complete-bg.png";
import { cn } from "../lib/utils";
import { buttonVariants } from "../components/ui/button";

const SUPPORT_URL = "https://wordpress.org/support/plugin/animation-addons-for-elementor/";

// Highlights "XML" and links "support team" in the server's message. Plain
// text split into React nodes: `msg` comes from the URL and must never be
// rendered as HTML (reflected XSS).
const renderMessage = (text) =>
  text.split(/(XML|support team)/).map((part, i) => {
    if (part === "XML") {
      return (
        <span key={i} className="font-semibold text-brand bg-[#fff1ec] px-1 rounded">
          XML
        </span>
      );
    }
    if (part === "support team") {
      return (
        <a
          key={i}
          href={SUPPORT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-brand underline underline-offset-2"
        >
          support team
        </a>
      );
    }
    return part;
  });

const FailImport = () => {
  const url = new URL(window.location.href);
  const template = url.searchParams.get("template");
  const templateid = url.searchParams.get("templateid");
  const plugins = url.searchParams.get("plugins");
  const theme = url.searchParams.get("theme");
  const msg = url.searchParams.get("msg");

  const changeRoute = (value) => {
    const pageQuery = url.searchParams.get("page");
    url.search = "";
    url.hash = "";
    url.search = `page=${pageQuery}`;
    url.searchParams.set("tab", value);
    if (value === "demo-importing") {
      url.searchParams.set("template", template);
      url.searchParams.set("templateid", templateid);
      if (plugins) url.searchParams.set("plugins", plugins);
      if (theme) url.searchParams.set("theme", theme);
    }
    window.history.replaceState({}, "", url);
    window.location.reload();
  };

  return (
    <div className="bg-background w-[680px] rounded-2xl p-1.5 shadow-auth-card">
      <div className="border border-border-secondary rounded-xl p-8 pb-3.5">
        <div className="mb-6">
          <h3 className="text-2xl font-medium">{__( "Fail to Import", "animation-addons-for-elementor" )}</h3>
          {/* `msg` comes from the URL: render it as text, never as HTML (reflected XSS). */}
          <div className="mt-1.5 text-text-secondary text-sm leading-relaxed">
            {msg ? (
              <>{__( "An issue occurred while importing", "animation-addons-for-elementor" )} : {renderMessage(msg)}</>
            ) : (
              __( "An issue occurred while importing", "animation-addons-for-elementor" )
            )}
          </div>
          {templateid && (
            <div className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-[#fff1ec] px-2.5 py-1 text-xs">
              <span className="text-text-secondary">{__( "Template", "animation-addons-for-elementor" )}</span>
              <span className="font-semibold text-brand">
                {template ? `${template} · ` : ""}
                {sprintf(
                  /* translators: %s: template ID. */
                  __( "ID %s", "animation-addons-for-elementor" ),
                  templateid
                )}
              </span>
            </div>
          )}
        </div>
        <div className="mb-6">
          <img
            src={CompleteBG}
            className="w-[616px] h-[258px]"
            alt={__( "demo importing", "animation-addons-for-elementor" )}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Button
            className={"w-full"}
            onClick={() => changeRoute("demo-importing")}
          >
            {__( "Retry", "animation-addons-for-elementor" )}
          </Button>
          <a
            href={WCF_ADDONS_ADMIN.page_url}
            className={cn(buttonVariants({ variant: "link" }), "w-full")}
          >
            {__( "Go to page", "animation-addons-for-elementor" )}
          </a>
        </div>
      </div>
    </div>
  );
};

export default FailImport;
