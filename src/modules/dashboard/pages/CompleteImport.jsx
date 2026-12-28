import { Button, buttonVariants } from "@/components/ui/button";
import { ConfettiAnimation } from "@/lib/confettiAnimation";
import { cn } from "@/lib/utils";
import { useEffect } from "react";

import CompleteBG from "../../../../public/images/complete-bg.png";
import { __ } from "@wordpress/i18n";

const CompleteImport = () => {
  useEffect(() => {
    ConfettiAnimation();
  }, []);

  const changeRoute = (value) => {
    const url = new URL(window.location.href);
    const pageQuery = url.searchParams.get("page");

    url.search = "";
    url.hash = "";
    url.search = `page=${pageQuery}`;

    url.searchParams.set("tab", value);
    window.history.replaceState({}, "", url);
    window.location.reload();
  };

  return (
    <div className="bg-background w-[680px] rounded-2xl p-1.5 shadow-auth-card">
      <div className="border border-border-secondary rounded-xl p-8 pb-3.5">
        <div className="mb-6">
          <h3 className="text-2xl font-medium">{__("Congratulations!!! 🎉", "animation-addons-for-elementor")}</h3>
          <p className="mt-1.5 text-text-secondary">
            {__("Your website is now imported and ready to use.", "animation-addons-for-elementor")}
          </p>
        </div>
        <div className="mb-6">
          <img
            src={CompleteBG}
            className="w-[616px] h-[258px]"
            alt={__("demo importing", "animation-addons-for-elementor")}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <a
            href={WCF_ADDONS_ADMIN?.home_url ?? "#"}
            className={cn(buttonVariants(), "w-full h-11")}
          >
            {__("Visit your website", "animation-addons-for-elementor")}
          </a>
          <Button
            variant="link"
            className={"w-full"}
            onClick={() => changeRoute("dashboard")}
          >
            {__("Go to dashboard", "animation-addons-for-elementor")}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default CompleteImport;
