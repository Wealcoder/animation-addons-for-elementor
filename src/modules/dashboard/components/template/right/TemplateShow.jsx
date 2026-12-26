import { formatNumber } from "@//lib/utils";
import ProConfirmDialog from "@/components/shared/ProConfirmDialog";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import { useActivate, useTNavigation } from "@/hooks/app.hooks";
import { cn } from "@/lib/utils";
import { useState } from "react";
import {
  TooltipProvider,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import V4ImportDialog from "@/components/shared/V4ImportDialog";
import {
  ATOMIC_IMPORT_AVAILABLE,
  fetchAtomicImportStatus,
  isAnimatedTemplate,
  isV4Template,
  LOCALIZE_IMAGES_PARAM,
} from "@/lib/atomicImport";
import { RiSparkling2Fill } from "react-icons/ri";
import { __ } from "@wordpress/i18n";

const TemplateShow = ({ allTemplate, metaData, setMetaData }) => {
  const [open, setOpen] = useState(false);

  const { setTabKey } = useTNavigation();
  const { activated } = useActivate();

  // The V4 dialog holds the navigation it interrupted until the user answers.
  const [v4Pending, setV4Pending] = useState(null);
  // "Copy images into my media library" -- the dialog's one choice on a
  // template import. Rides the URL as v4images, off unless ticked.
  const [v4Images, setV4Images] = useState(false);

  const navigate = (value, slug, id, images = false) => {
    const url = new URL(window.location.href);
    const pageQuery = url.searchParams.get("page");

    url.search = "";
    url.hash = "";
    url.search = `page=${pageQuery}`;

    url.searchParams.set("tab", value);
    url.searchParams.set("template", slug);
    url.searchParams.set("templateid", id);
    if (images) url.searchParams.set(LOCALIZE_IMAGES_PARAM, "1");

    window.history.replaceState({}, "", url);
    setTabKey(value);
  };

  // A Pro template needs the separate Pro plugin, so its button says so instead
  // of offering an import that cannot run here.
  const needsPro = (template) =>
    !!template?.is_pro && activated?.product_status?.item_id !== 13;

  const changeRoute = async (value, template) => {
    const { slug, id } = template || {};

    // The licence gate comes first, exactly as before: a Pro template on an
    // unlicensed site opens the upgrade dialog and goes nowhere.
    if (needsPro(template)) {
      setOpen(value);
      return;
    }

    // A V4 template landing on a site that already holds V4 content is the
    // one case worth a word before the import starts. Asked fresh, never from
    // the payload -- see lib/atomicImport.js. A failed request proceeds
    // silently: the importer picks the same mode server-side from the same
    // signal, so the dialog is information, not a gate.
    // Every V4 import stops at the dialog now: it carries the image choice,
    // which applies to a first import as much as a second. The "already
    // uses V4" explanation inside it is still gated on the fresh signal.
    if (isV4Template(template)) {
      const status = await fetchAtomicImportStatus();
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
            setMetaData((pre) => ({
              ...pre,
              wishlist: return_content.data,
              pageNum: 1,
            }));
            WCF_ADDONS_ADMIN.addons_config.wishlist = return_content.data;
          }
        });
    } catch (error) {}
  };

  return (
    <>
      {allTemplate?.templates?.length ? (
        <div className="grid md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-x-5 gap-y-8">
          {allTemplate?.templates?.map((template, i) => (
            <div
              key={`all_template-${i}`}
              className="group bg-white rounded-[12px] overflow-hidden"
              id={template?.slug}
            >
              <div
                className="overflow-hidden bg-no-repeat aspect-[348/375]"
                style={{
                  backgroundImage: `url(${template?.template_preview})`,
                  backgroundSize: "100%",
                }}
              >
                <div className="w-full h-full group-hover:bg-[#000000]/70 relative">
                  <div className="absolute top-2.5 right-2.5">
                    <Badge
                      className={
                        "px-2.5 rounded-[4px] bg-[#F6502C] h-6 uppercase text-white border-none text-sm font-bold"
                      }
                    >
                      {template?.is_pro ? __("Pro", "animation-addons-for-elementor") : __("Free", "animation-addons-for-elementor")}
                    </Badge>
                  </div>
                  {/* Only V4 is badged. V3 is what every template has been
                      until now, and a "V3" mark on 960 cards would say nothing.
                      "Animated" sits beside it: the server's is_animated flag,
                      i.e. the demo was built with AAE effects. */}
                  {(isV4Template(template) || isAnimatedTemplate(template)) && (
                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                      {isV4Template(template) && (
                        <Badge
                          data-aae-v4-badge
                          className="px-2.5 rounded-[4px] bg-[#5453FD] h-6 uppercase text-white border-none text-sm font-bold"
                        >
                          V4
                        </Badge>
                      )}
                      {isAnimatedTemplate(template) && (
                        <Badge
                          data-aae-animated-badge
                          title={__("Built with Animation Addons effects", "animation-addons-for-elementor")}
                          className="px-2 rounded-[4px] bg-[#0FB981] h-6 uppercase text-white border-none text-sm font-bold gap-1"
                        >
                          <RiSparkling2Fill size={13} aria-hidden="true" />
                          {__("Animated", "animation-addons-for-elementor")}
                        </Badge>
                      )}
                    </div>
                  )}

                  <div className="w-full h-full hidden group-hover:flex flex-col justify-center items-center gap-[15px]">
                    <a
                      href={template?.demo_link}
                      className={cn(
                        buttonVariants(),
                        "h-9 w-[150px] bg-transparent hover:bg-transparent border-2 border-white text-white rounded-full text-base font-medium capitalize gap-1"
                      )}
                      target="_blank"
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="16"
                        height="16"
                        viewBox="0 0 16 16"
                        fill="none"
                      >
                        <path
                          d="M10 8C10 6.8954 9.1046 6 8 6C6.8954 6 6 6.8954 6 8C6 9.1046 6.8954 10 8 10C9.1046 10 10 9.1046 10 8Z"
                          stroke="white"
                        />
                        <path
                          d="M7.99989 3.33203C10.7878 3.33203 13.1759 6.0075 14.1714 7.30683C14.4875 7.71956 14.4875 8.27783 14.1714 8.69056C13.1759 9.9899 10.7878 12.6654 7.99989 12.6654C5.21204 12.6654 2.82387 9.9899 1.82844 8.69056C1.51226 8.27783 1.51227 7.71956 1.82844 7.30683C2.82387 6.0075 5.21204 3.33203 7.99989 3.33203Z"
                          stroke="white"
                          stroke-linejoin="round"
                        />
                      </svg>{" "}
                      {__("Preview", "animation-addons-for-elementor")}
                    </a>
                    {/* A V4 template on a site whose Elementor cannot render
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
                      data-aae-import-button
                      disabled={
                        isV4Template(template) && !ATOMIC_IMPORT_AVAILABLE
                      }
                      className={cn(
                        "h-9 w-[150px] bg-[#F6502C] hover:bg-[#F6502C] border-2 border-[#F6502C]  text-white rounded-full text-base font-medium capitalize gap-1",
                        isV4Template(template) &&
                          !ATOMIC_IMPORT_AVAILABLE &&
                          "opacity-50 pointer-events-none"
                      )}
                      onClick={() => changeRoute("required-features", template)}
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="16"
                        height="16"
                        viewBox="0 0 16 16"
                        fill="none"
                      >
                        <path
                          d="M14 11.332V12.6654C14 13.4018 13.4031 13.9987 12.6667 13.9987H3.33333C2.59696 13.9987 2 13.4018 2 12.6654V11.332"
                          stroke="white"
                          stroke-linecap="square"
                        />
                        <path
                          d="M5 7.66667L8.00003 10.6667L11 7.66667M8.00003 10V2"
                          stroke="white"
                          stroke-linecap="square"
                        />
                      </svg>{" "}
                      {needsPro(template)
                        ? __("Get Pro", "animation-addons-for-elementor")
                        : __("Import", "animation-addons-for-elementor")}
                    </Button>
                          </span>
                        </TooltipTrigger>
                        {isV4Template(template) && !ATOMIC_IMPORT_AVAILABLE && (
                          <TooltipContent>
                            <p>
                              {__(
                                "Needs Elementor V4 (Atomic) switched on",
                                "animation-addons-for-elementor"
                              )}
                            </p>
                          </TooltipContent>
                        )}
                      </Tooltip>
                    </TooltipProvider>
                    <Toggle
                      aria-label={__("Wishlist", "animation-addons-for-elementor")}
                      pressed={metaData?.wishlist?.includes(
                        template.id.toString()
                      )}
                      onPressedChange={(value) => saveWishlist(template.id)}
                      className={`data-[state=on]:bg-[#F6502C] data-[state=on]:border-[#F6502C]  cursor-pointer h-9 w-[150px] bg-transparent hover:bg-transparent border-2 border-white text-white rounded-full text-base font-medium capitalize gap-1`}
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="17"
                        height="16"
                        viewBox="0 0 17 16"
                        fill="none"
                      >
                        <path
                          d="M7.46695 13.6555C5.63312 12.2904 2 9.16953 2 6.36108C2 4.50481 3.36842 3 5.25 3C6.225 3 7.2 3.32353 8.5 4.61764C9.8 3.32353 10.775 3 11.75 3C13.6316 3 15 4.50481 15 6.36108C15 9.16953 11.3669 12.2904 9.53304 13.6555C8.91593 14.1148 8.08406 14.1148 7.46695 13.6555Z"
                          stroke="white"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                        />
                      </svg>{" "}
                      {__("Wishlist", "animation-addons-for-elementor")}
                    </Toggle>
                  </div>
                </div>
              </div>
              <div className="p-[25px]">
                <div className="flex justify-between items-center">
                  <h3 className="text-base font-medium text-[#202020] capitalize">
                    {template?.title}
                  </h3>
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger className="rounded-[4px]">
                        <Badge className="px-2 h-5 gap-1 bg-[#EAEAFF] text-[#5453FD] rounded-[4px] border-none">
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="12"
                            height="12"
                            viewBox="0 0 12 12"
                            fill="none"
                          >
                            <path
                              d="M4 8.5H8"
                              stroke="#5453FD"
                              stroke-linecap="round"
                              stroke-linejoin="round"
                            />
                            <path
                              d="M4 6.5H6"
                              stroke="#5453FD"
                              stroke-linecap="round"
                              stroke-linejoin="round"
                            />
                            <path
                              d="M6.5 1.25V1.5C6.5 2.91422 6.5 3.62132 6.93935 4.06066C7.3787 4.5 8.0858 4.5 9.5 4.5H9.75M10 5.32845V7C10 8.8856 10 9.82845 9.4142 10.4142C8.82845 11 7.8856 11 6 11C4.11438 11 3.17157 11 2.58578 10.4142C2 9.82845 2 8.8856 2 7V4.72792C2 3.10541 2 2.29416 2.44303 1.74467C2.53254 1.63366 2.63365 1.53254 2.74466 1.44304C3.29415 1 4.10541 1 5.7279 1C6.0807 1 6.25705 1 6.4186 1.05701C6.4522 1.06886 6.4851 1.0825 6.51725 1.09788C6.6718 1.17178 6.7965 1.2965 7.04595 1.54594L9.4142 3.91422C9.70325 4.20325 9.84775 4.34776 9.9239 4.53153C10 4.7153 10 4.91968 10 5.32845Z"
                              stroke="#5453FD"
                              stroke-linecap="round"
                              stroke-linejoin="round"
                            />
                          </svg>{" "}
                          {template?.page_count ?? 0}
                        </Badge>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>{__("Pages", "animation-addons-for-elementor")}</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
                <div className="flex justify-between gap-1.5 items-center mt-2">
                  <p className="text-[#636363] text-sm truncate">
                    {template?.categories[0]}
                  </p>

                  <Badge className="px-2 h-5 gap-1 bg-[#EFFBEC] text-[#34A311] rounded-[4px] border-none">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="12"
                      height="12"
                      viewBox="0 0 12 12"
                      fill="none"
                    >
                      <path
                        d="M1.5 8.5C1.5 8.965 1.5 9.1975 1.55111 9.38825C1.68981 9.90585 2.09413 10.3102 2.61177 10.4489C2.80252 10.5 3.03501 10.5 3.5 10.5H8.5C8.965 10.5 9.1975 10.5 9.38825 10.4489C9.90585 10.3102 10.3102 9.90585 10.4489 9.38825C10.5 9.1975 10.5 8.965 10.5 8.5"
                        stroke="#34A311"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      />
                      <path
                        d="M8.25002 5.75002C8.25002 5.75002 6.59292 8.00002 5.99997 8.00002C5.40707 8.00002 3.75 5.75002 3.75 5.75002M5.99997 7.50002V1.5"
                        stroke="#34A311"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      />
                    </svg>{" "}
                    {formatNumber(template?.downloads) ?? 0}
                  </Badge>
                </div>
                {/* <div className="mt-[3px] pe-1.5">
                  <Toggle
                    aria-label="Toggle bold"
                    pressed={wishlistData.includes(template.id.toString())}
                    onPressedChange={(value) => saveWishlist(template.id)}
                    className={`[&[data-state=on]>svg]:fill-[#FF5733] [&[data-state=on]>svg]:stroke-[#FF5733] items-start px-0 cursor-pointer`}
                  >
                    <Heart size={20} className="text-icon-secondary" />
                  </Toggle>
                </div> */}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex justify-center items-center h-[10vh]">
          <p className="text-lg font-semibold">
            {__("No Item Found", "animation-addons-for-elementor")}
          </p>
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
        localizeImages={v4Images}
        setLocalizeImages={setV4Images}
        onConfirm={() => {
          if (v4Pending)
            navigate(v4Pending.value, v4Pending.slug, v4Pending.id, v4Images);
        }}
      />
    </>
  );
};

export default TemplateShow;
