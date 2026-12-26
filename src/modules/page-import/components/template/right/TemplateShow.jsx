import { __ } from "@wordpress/i18n";
import ProConfirmDialog from "C/components/shared/ProConfirmDialog";
import { Badge } from "C/components/ui/badge";
import { Button, buttonVariants } from "C/components/ui/button";
import { Toggle } from "C/components/ui/toggle";
import { useActivate, useTNavigation } from "C/hooks/app.hooks";
import { cn } from "C/lib/utils";
import { Dot, Heart } from "lucide-react";
import { useState } from "react";
import {
  RiDownloadLine,
  RiEyeLine,
  RiSparkling2Fill,
  RiVipCrown2Fill,
} from "react-icons/ri";
import {
  TooltipProvider,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "C/components/ui/tooltip";
import V4ImportDialog from "C/components/shared/V4ImportDialog";
import {
  ATOMIC_IMPORT_AVAILABLE,
  PAGE_MODE_KEEP,
  fetchAtomicImportStatus,
  isAnimatedTemplate,
  isV4Template,
  LOCALIZE_IMAGES_PARAM,
} from "C/lib/atomicImport";

const TemplateShow = ({ allTemplate }) => {
  const [open, setOpen] = useState(false);
  const [wishlistData, setWishlistData] = useState(
    WCF_ADDONS_ADMIN.addons_config.wishlist || []
  );
  const { setTabKey } = useTNavigation();
  const { activated } = useActivate();

  // The V4 dialog holds the navigation it interrupted until the user answers,
  // and the mode they pick there rides the URL as `v4mode` -- through
  // Required Features and Demo Importing -- into the importer's
  // `aae_page_mode`.
  const [v4Pending, setV4Pending] = useState(null);
  const [v4Mode, setV4Mode] = useState(PAGE_MODE_KEEP);
  const [v4Images, setV4Images] = useState(false);

  const navigate = (value, slug, id, mode = "", images = false) => {
    const url = new URL(window.location.href);
    const pageQuery = url.searchParams.get("page");

    url.search = "";
    url.hash = "";
    url.search = `page=${pageQuery}`;

    url.searchParams.set("tab", value);
    url.searchParams.set("template", slug);
    url.searchParams.set("templateid", id);
    if (mode) url.searchParams.set("v4mode", mode);
    if (images) url.searchParams.set(LOCALIZE_IMAGES_PARAM, "1");

    window.history.replaceState({}, "", url);
    setTabKey(value);
  };

  // See the dashboard's TemplateShow: a Pro page says "Get Pro", not "Import".
  const needsPro = (template) =>
    !!template?.is_pro && activated?.product_status?.item_id !== 13;

  const changeRoute = async (value, template) => {
    const { slug, id } = template || {};

    // The licence gate comes first, exactly as before.
    if (needsPro(template)) {
      setOpen(value);
      return;
    }

    // A V4 page landing on a site that already holds V4 content: ask how its
    // design should meet what is there. Asked fresh, never from the payload
    // -- see lib/atomicImport.js. A failed request proceeds with the
    // server's default (keep the page's own design).
    // Every V4 import stops at the dialog: it carries the image choice. The
    // mode picker inside it is only offered when the site already holds V4
    // content -- with nothing to match, "match my site" would be a no-op.
    if (isV4Template(template)) {
      const status = await fetchAtomicImportStatus();
      setV4Mode(PAGE_MODE_KEEP);
      setV4Images(false);
      setV4Pending({
        value,
        slug,
        id,
        title: template?.title,
        inUse: !!status?.in_use,
      });
      return;
    }

    navigate(value, slug, id);
  };

  const saveWishlist = async (data) => {
    try {
      await fetch(WCF_ADDONS_ADMIN.ajaxurl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },

        body: new URLSearchParams({
          action: "aaeaddon_wishlist_option",
          wishlist: JSON.stringify(data),
          nonce: WCF_ADDONS_ADMIN.nonce,
          settings: "aaeaddon_save_widgets",
        }),
      })
        .then((response) => {
          return response.json();
        })
        .then((return_content) => {
          if (return_content.success) {
            setWishlistData(return_content.data);
            WCF_ADDONS_ADMIN.addons_config.wishlist = return_content.data;
          }
        });
      fetch(
        `${WCF_ADDONS_ADMIN?.st_template_domain}wp-json/starter-templates/v1/favourites?tpl_id=${data}`
      );
    } catch (error) {}
  };

  return (
    <>
      {allTemplate?.templates?.length ? (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-x-5 gap-y-8">
          {allTemplate?.templates?.map((template, i) => (
            <div
              key={`all_template-${i}`}
              className="group"
              id={template?.slug}
            >
              <div
                className="rounded-[12px] overflow-hidden border border-[#ededed] bg-no-repeat aspect-[380/330]"
                style={{
                  backgroundImage: `url(${template?.template_preview})`,
                  backgroundSize: "100%",
                }}
              >
                <div className="w-full h-full group-hover:bg-[#0E121B]/40 relative">
                  {template?.is_pro ? (
                    <div className="absolute top-2.5 right-2.5">
                      <Badge variant={"tPro"} className={"ps-2"}>
                        <RiVipCrown2Fill size={14} className="mr-1.5" /> PRO
                      </Badge>
                    </div>
                  ) : (
                    ""
                  )}
                  {/* Only V4 is badged; V3 is what every page has been until now.
                      "Animated" beside it is the server's is_animated flag. */}
                  {(isV4Template(template) || isAnimatedTemplate(template)) && (
                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                      {isV4Template(template) && (
                        <Badge
                          data-aae-v4-badge
                          className="border-0 h-[26px] px-2.5 text-sm font-medium bg-[#5453FD] text-white rounded-full"
                        >
                          V4
                        </Badge>
                      )}
                      {isAnimatedTemplate(template) && (
                        <Badge
                          data-aae-animated-badge
                          title={__( "Built with Animation Addons effects", "animation-addons-for-elementor" )}
                          className="border-0 h-[26px] ps-2 pe-2.5 text-sm font-medium bg-[#0FB981] text-white rounded-full gap-1"
                        >
                          <RiSparkling2Fill size={13} aria-hidden="true" />
                          {__( "Animated", "animation-addons-for-elementor" )}
                        </Badge>
                      )}
                    </div>
                  )}
                  <div className="w-full h-full hidden group-hover:flex justify-center items-center gap-2">
                    <a
                      href={template?.demo_link}
                      className={cn(
                        buttonVariants({ variant: "general" }),
                        "py-2 ps-3 pe-4"
                      )}
                      target="_blank"
                    >
                      <RiEyeLine size={20} className="mr-2" /> {__( "Preview", "animation-addons-for-elementor" )}
                    </a>
                    {/* A V4 page on a site whose Elementor cannot render
                        atomic elements would import and show nothing, so the
                        button is withheld and the tooltip says why. */}
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span
                            className="flex"
                            tabIndex={
                              isV4Template(template) && !ATOMIC_IMPORT_AVAILABLE
                                ? 0
                                : -1
                            }
                          >
                            <Button
                              variant="general"
                              data-aae-import-button
                              disabled={
                                isV4Template(template) &&
                                !ATOMIC_IMPORT_AVAILABLE
                              }
                              className={cn(
                                "py-2 ps-3 pe-4",
                                isV4Template(template) &&
                                  !ATOMIC_IMPORT_AVAILABLE &&
                                  "opacity-50 pointer-events-none"
                              )}
                              onClick={() =>
                                changeRoute("required-features", template)
                              }
                            >
                              <RiDownloadLine size={20} className="mr-2" />{" "}
                              {needsPro(template) ? __( "Get Pro", "animation-addons-for-elementor" ) : __( "Import", "animation-addons-for-elementor" )}
                            </Button>
                          </span>
                        </TooltipTrigger>
                        {isV4Template(template) && !ATOMIC_IMPORT_AVAILABLE && (
                          <TooltipContent>
                            <p>{__( "Needs Elementor V4 (Atomic) switched on", "animation-addons-for-elementor" )}</p>
                          </TooltipContent>
                        )}
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                </div>
              </div>
              <div className="mt-4 flex justify-between">
                <div className="ms-1">
                  <h3 className="text-lg">{template?.title}</h3>
                  <div className="flex gap-1.5 items-center mt-1.5">
                    <div className="flex-1">
                        <p className="text-label text-sm truncate">
                          {template?.categories[0]}
                        </p>
                    </div>

                    <Dot
                      className="w-2 h-2 text-icon-secondary"
                      strokeWidth={2}
                    />
                    <div className="text-label text-sm flex items-center gap-1">
                      <RiDownloadLine />
                      <p>
                        <span>{template?.downloads}</span> {__( "Imports", "animation-addons-for-elementor" )}
                      </p>
                    </div>
                  </div>
                </div>
                <div className="mt-[3px] pe-1.5">
                  <Toggle
                    aria-label={__( "Toggle bold", "animation-addons-for-elementor" )}
                    pressed={wishlistData.includes(template.id.toString())}
                    onPressedChange={(value) => saveWishlist(template.id)}
                    className={`[&[data-state=on]>svg]:fill-[#FF5733] [&[data-state=on]>svg]:stroke-[#FF5733] items-start px-0 cursor-pointer`}
                  >
                    <Heart size={20} className="text-icon-secondary" />
                  </Toggle>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex justify-center items-center h-[10vh]">
          <p className="text-lg font-semibold">{__( "No Item Found", "animation-addons-for-elementor" )}</p>
        </div>
      )}
      <ProConfirmDialog open={open} setOpen={setOpen} />
      <V4ImportDialog
        open={!!v4Pending}
        setOpen={(isOpen) => {
          if (!isOpen) setV4Pending(null);
        }}
        title={v4Pending?.title}
        inUse={!!v4Pending?.inUse}
        mode={v4Mode}
        setMode={setV4Mode}
        localizeImages={v4Images}
        setLocalizeImages={setV4Images}
        onConfirm={(mode) => {
          if (v4Pending)
            navigate(
              v4Pending.value,
              v4Pending.slug,
              v4Pending.id,
              v4Pending.inUse ? mode : "",
              v4Images
            );
        }}
      />
    </>
  );
};

export default TemplateShow;
