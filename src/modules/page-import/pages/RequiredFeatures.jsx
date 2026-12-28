import { __, _n, sprintf } from "@wordpress/i18n";
import { createInterpolateElement } from "@wordpress/element";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "C/components/ui/accordion";
import { Badge } from "C/components/ui/badge";
import { Button } from "C/components/ui/button";
import { Checkbox } from "C/components/ui/checkbox";
import { useTNavigation } from "C/hooks/app.hooks";
import { useEffect, useState } from "react";

const RequiredFeatures = () => {
  const { setTabKey } = useTNavigation();
  const [currenTemplate, setCurrenTemplate] = useState({});
  const [selectedPlugins, setSelectedPlugins] = useState([]);
  const [allowAttachment, setAllowAttachment] = useState(true);
  const [loading, setIsLoading] = useState(true);

  const url = new URL(window.location.href);
  const templateid = url.searchParams.get("templateid");
  // The design-system mode picked in the V4 dialog. Read BEFORE changeRoute
  // rebuilds the query from scratch, or it is dropped on the way to import.
  const v4mode = url.searchParams.get("v4mode");
  const v4images = url.searchParams.get("v4images");
  const changeRoute = (value) => {
    const pageQuery = url.searchParams.get("page");
    const template = url.searchParams.get("template");
    url.search = "";
    url.hash = "";
    url.search = `page=${pageQuery}`;
    url.searchParams.set("template", template);
    url.searchParams.set("templateid", templateid);
    url.searchParams.set("tab", value);
    if (selectedPlugins && selectedPlugins?.length) {
      url.searchParams.set("plugins", selectedPlugins.toString());
    }
    url.searchParams.set("attachment", allowAttachment);
    if (v4mode) url.searchParams.set("v4mode", v4mode);
    if (v4images) url.searchParams.set("v4images", v4images);

    window.history.replaceState({}, "", url);
    setTabKey(value);
  };

  useEffect(() => {
    if (templateid) {
      getTemplateData(templateid);
    }
  }, []);

  const getTemplateData = async (id) => {
    try {
      const url = new URL(
        `${WCF_ADDONS_ADMIN?.st_template_domain}wp-json/wp/v2/starter-page`
      );

      if (id) {
        url.searchParams.append("tplid", id);
      }

      await fetch(url.toString())
        .then((response) => response.json())
        .then((data) => {
          if (data?.templates) {
            const result = Object.entries(data.templates).find(
              ([key, value]) => value.id == id
            )?.[1];
            if (
              !(
                result?.dependencies?.plugins?.length &&
                result?.dependencies?.plugins?.length
              )
            ) {
              changeRoute("demo-importing");
              return;
            }
            validateData(result);
          }
        });
    } catch (error) {
      console.log(error);
    }
  };

  const validateData = async (mainContent) => {
    try {
      await fetch(WCF_ADDONS_ADMIN.ajaxurl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },

        body: new URLSearchParams({
          action: "aaeaddon_template_dependency_status",
          nonce: WCF_ADDONS_ADMIN.nonce,
          dependencies: JSON.stringify(mainContent?.dependencies),
        }),
      })
        .then((response) => {
          return response.json();
        })
        .then((return_content) => {
          if (return_content.success) {
            const result = return_content?.data?.dependencies;
            setSelectedPlugins((prev) => {
              const requiredSlugs = result?.plugins
                .filter((p) => p.required)
                .map((p) => p.slug);
              return Array.from(new Set([...prev, ...requiredSlugs]));
            });
            mainContent.dependencies = result;
            setCurrenTemplate(mainContent);
          }
        });
    } catch (error) {
      console.log(error);
    } finally {
      setIsLoading(false);
    }
  };
  return (
    <div className="bg-background w-[692px] rounded-2xl p-1.5 shadow-auth-card">
      {loading ? (
        <div className="flex justify-center items-center h-[10vh]">
          <p className="text-lg font-semibold">{__( "Loading...", "animation-addons-for-elementor" )}</p>
        </div>
      ) : (
        <div className="border border-border-secondary rounded-xl">
          <div className="border-b border-border-secondary p-8 pb-6">
            <div className="mb-7">
              <h3 className="text-2xl font-medium">{__( "Required Features", "animation-addons-for-elementor" )}</h3>
              <p className="mt-1.5 text-text-secondary">
                {__( "Pick the plugins to install. Themes are listed for reference only -- this plugin never installs or switches your theme.", "animation-addons-for-elementor" )}
              </p>
            </div>
            <div>
              <Accordion
                type="multiple"
                defaultValue={["plugins", "themes"]}
                className="w-full space-y-3"
              >
                {currenTemplate?.dependencies?.plugins?.length ? (
                  <AccordionItem
                    value="plugins"
                    className="border px-4 rounded-xl"
                  >
                    <AccordionTrigger>
                      <div className="flex justify-between items-center gap-4 w-full mr-2.5">
                        <h3 className="text-lg text-medium">
                          {__( "Required Plugins", "animation-addons-for-elementor" )}
                        </h3>
                        <p className="text-text-secondary">
                          {sprintf(
                            /* translators: %d: number of plugins. */
                            _n( "%d Plugin", "%d Plugins", currenTemplate?.dependencies?.plugins?.length, "animation-addons-for-elementor" ),
                            currenTemplate?.dependencies?.plugins?.length
                          )}
                        </p>
                      </div>
                    </AccordionTrigger>
                    <AccordionContent className="mt-2 space-y-4">
                      {currenTemplate?.dependencies?.plugins?.map(
                        (plugin, i) => (
                          <div
                            className="flex items-center space-x-2.5"
                            key={plugin.slug + i}
                          >
                            <Checkbox
                              id={`plugin-${plugin.slug}`}
                              checked={selectedPlugins.includes(plugin?.slug)}
                              disabled={plugin?.required || plugin?.needs_pro}
                              onCheckedChange={(value) =>
                                setSelectedPlugins((prev) =>
                                  value
                                    ? [...prev, plugin?.slug]
                                    : prev.filter((p) => p !== plugin?.slug)
                                )
                              }
                            />
                            <label
                              htmlFor={`plugin-${plugin.slug}`}
                              className="text-base font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                            >
                              {plugin.name}
                            </label>
                            <Badge
                              variant={
                                plugin?.status === "Not Installed"
                                  ? "inProgress"
                                  : "installed"
                              }
                            >
                              {plugin?.status}
                            </Badge>
                            {/* Nothing here can install a plugin on its own,
                                so a missing one needs the Pro add-on. */}
                            {plugin?.needs_pro && <Badge variant="pro">Pro</Badge>}
                          </div>
                        )
                      )}
                    </AccordionContent>
                  </AccordionItem>
                ) : (
                  ""
                )}

                {currenTemplate?.dependencies?.themes?.length ? (
                  <AccordionItem
                    value="themes"
                    className="border px-4 rounded-xl"
                  >
                    <AccordionTrigger>
                      <div className="flex justify-between items-center gap-4 w-full mr-2.5">
                        <h3 className="text-lg text-medium">
                          {__( "Recommended Themes", "animation-addons-for-elementor" )}
                        </h3>
                        <p className="text-text-secondary">
                          {sprintf(
                            /* translators: %d: number of themes. */
                            _n( "%d Theme", "%d Themes", currenTemplate?.dependencies?.themes?.length, "animation-addons-for-elementor" ),
                            currenTemplate?.dependencies?.themes?.length
                          )}
                        </p>
                      </div>
                    </AccordionTrigger>
                    <AccordionContent className="mt-2 space-y-4">
                      {/* Read only. Changing the active theme is the user's
                          decision and belongs to Appearance > Themes, so these
                          rows report a status and offer nothing to tick. */}
                      {currenTemplate?.dependencies?.themes?.map((theme, i) => (
                        <div
                          className="flex items-center space-x-2.5"
                          key={theme.slug + i}
                        >
                          <span className="text-base font-medium leading-none">
                            {theme.title}
                          </span>
                          <Badge
                            variant={
                              theme?.status === "Not Installed"
                                ? "inProgress"
                                : "installed"
                            }
                          >
                            {theme?.status}
                          </Badge>
                        </div>
                      ))}
                      <p className="text-sm text-text-secondary">
                        {createInterpolateElement(
                          __( "The template was designed against this theme. Your active theme is not changed by the import -- install and activate it yourself from <a>Appearance > Themes</a>.", "animation-addons-for-elementor" ),
                          {
                            a: (
                              <a
                                className="underline"
                                href={`${WCF_ADDONS_ADMIN.adminURL || ""}themes.php`}
                              />
                            ),
                          }
                        )}
                      </p>
                    </AccordionContent>
                  </AccordionItem>
                ) : (
                  ""
                )}
              </Accordion>
            </div>
            <div className="flex items-center space-x-2.5 mt-6">
              <Checkbox
                id={`demo-import-attachment`}
                checked={allowAttachment}
                onCheckedChange={setAllowAttachment}
              />
              <label
                htmlFor={`demo-import-attachment`}
                className="text-base font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
              >
                {__( "Import demo with attachments (recommended)", "animation-addons-for-elementor" )}
              </label>
            </div>
          </div>
          <div className="px-8 pt-4 pb-6 flex justify-end items-center gap-3">
            <Button
              variant="secondary"
              onClick={() => changeRoute("stater-template")}
            >
              {__( "Go Back", "animation-addons-for-elementor" )}
            </Button>
            <Button onClick={() => changeRoute("demo-importing")}>
              {__( "Continue to next", "animation-addons-for-elementor" )}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default RequiredFeatures;
