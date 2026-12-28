import { __ } from "@wordpress/i18n";
import { cn } from "C/lib/utils";
import LargeLogo from "./LargeLogo";
import { buttonVariants } from "../ui/button";

const TemplateHeader = () => {
  return (
    <div className="bg-background px-8 py-5 flex flex-wrap justify-between gap-x-11 gap-y-3 items-center border-b border-border">
      <div className="flex gap-4 items-center">
        <LargeLogo />
      </div>
      {/* TemplateConsentGate puts its "Stop loading" bar in here. */}
      <div
        data-aae-consent-slot
        className="order-last basis-full empty:hidden lg:order-none lg:basis-0 lg:grow"
      />
      <div className="flex justify-end gap-3 items-center">
        <a
          href={WCF_ADDONS_ADMIN.page_url ?? "#"}
          className={cn(buttonVariants(), "h-11")}
        >
          {__( "Back to page", "animation-addons-for-elementor" )}
        </a>
      </div>
    </div>
  );
};

export default TemplateHeader;
