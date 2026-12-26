import { LoadingSpinner } from "@/components/shared/LoadingSpinner";
import { Progress } from "@/components/ui/progress";
import DemoImportingBG from "../../../../public/images/demo-importing-bg.png";
import { useCallback, useEffect, useState } from "react";
import { debounceFn } from "@/lib/utils";
import { useTNavigation } from "@/hooks/app.hooks";
import { __, sprintf } from "@wordpress/i18n";

const DemoImporting = () => {
  const [currenTemplate, setCurrenTemplate] = useState(false);
  const [msg, setMsg] = useState("");
  const [templateTitle, setTemplateTitle] = useState("");
  const [tempstate, setTempState] = useState(null);
  const [progress, setProgress] = useState(0);

  const { setTabKey } = useTNavigation();

  const url = new URL(window.location.href);
  const template = url.searchParams.get("template");
  const templateid = url.searchParams.get("templateid");
  const plugins = url.searchParams.get("plugins");
  const attachment = url.searchParams.get("attachment");
  // The theme the user ticked on the import screen, if any. Free installs
  // nothing itself; the server announces this on a hook the Pro add-on
  // answers, and with nothing attached the active theme is left alone.
  const theme = url.searchParams.get("theme");
  // "Copy images into my media library" from the V4 dialog -> the importer's
  // `aae_localize_images`, which adds the repeating localize-images step.
  const v4images = url.searchParams.get("v4images");

  const changeRoute = (value, meta) => {
    const pageQuery = url.searchParams.get("page");
    url.search = "";
    url.hash = "";
    url.search = `page=${pageQuery}`;
    url.searchParams.set("template", template);
    url.searchParams.set("templateid", templateid);
    url.searchParams.set("tab", value);
    if (meta.plugins) url.searchParams.set("plugins", meta.plugins);
    url.searchParams.set("attachment", meta.attachment);
    if (v4images) url.searchParams.set("v4images", v4images);
    // Retry re-enters the import from the fail screen, so the choice has to
    // survive the round trip.
    if (theme) url.searchParams.set("theme", theme);
    // The fail screen reads this back out of the URL; without it every
    // failure reads as a bare "An issue occurred while importing".
    if (meta.msg) url.searchParams.set("msg", meta.msg);
    window.history.replaceState({}, "", url);
    setTabKey(value);
  };

  const changeCompleteRoute = (value) => {
    const pageQuery = url.searchParams.get("page");
    url.search = "";
    url.hash = "";
    url.search = `page=${pageQuery}`;
    url.searchParams.set("tab", value);
    window.history.replaceState({}, "", url);
    setTabKey(value);
  };

  const [step, setStep] = useState("Varifying");
  const [totalReport, setTotalReport] = useState();
  useEffect(() => {
    if (!currenTemplate) {
      getTemplate(templateid);
      
    } else {
      
      runImport(currenTemplate);  
      
      const interval = setInterval(() => {
        progressReport();
      }, 5000);

      return () => clearInterval(interval); // cleanup on unmount   
    }    
  }, [currenTemplate]);
  
  const getTemplate = useCallback(
    debounceFn(async (id) => {
      try {
        const url = new URL(
          `${WCF_ADDONS_ADMIN?.st_template_domain}wp-json/wp/v2/starter-templates`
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

              setCurrenTemplate(result);
            }
          });
      } catch (error) {
        console.log(error);
      }
    }),
    []
  ); 
  const progressReport = async () => {  
      const url = new URL(window.location.href);
      const tab = url.searchParams.get("tab"); 
      if(tab && tab == 'complete-import') {        
        return; // If the tab is complete-import, do not fetch progress 
      }
      const formData = new URLSearchParams();     
      formData.append("action", "aaeaddon_heartbeat_data");     
      formData.append("nonce", WCF_ADDONS_ADMIN.nonce);  
      const response = await fetch(WCF_ADDONS_ADMIN.ajaxurl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: formData.toString(),
      }); 

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);  
        }
        const contentType = response.headers.get("content-type");

        if (contentType && contentType.includes("application/json")) {
          const data = await response.json();                  
                 
          if (data?.import_porgress?.type === 'single') {
            const totalCount = Math.max(data.import_porgress.total_items || 0, 1);
            // The server clamps this, but a payload written by an older build
            // can still read "198 of 197", which looks like a broken import.
            const importCount = Math.min(Math.max(data.import_porgress.progress || 0, 0), totalCount);

            // 🔹 Content Import Only (0-100%)
            const contentProgress = Math.min(Math.round((importCount / totalCount) * 100), 100);

            // 🔸 Total Import: content owns the 40-90 band, and the steps
            // either side of it report their own figure. CONTENT_BASE is a
            // constant now: it used to be re-rolled at random between 40 and
            // 44 on every poll, which is not progress, it is noise that the
            // Math.max below then latched onto.
            const CONTENT_BASE = 40;
            const totalProgress = Math.min(Math.round(CONTENT_BASE + 50 * (importCount / totalCount)), 100);
            setTemplateTitle(data.import_porgress?.title);
            
            // 👇 You set both
            setProgress((prev) => Math.max(prev, totalProgress));
            setMsg(
              sprintf(
                /* translators: 1: import progress percentage, 2: items imported so far, 3: total items. */
                __("📦 Content Import: %1$s%% (%2$s of %3$s)", "animation-addons-for-elementor"),
                contentProgress,
                importCount,
                totalCount
              ) + "\n"        
            );

           
          }
        }       
        
  }


  const runImport = useCallback(
    debounceFn(async (tpldata) => {
      try {
        delete tpldata.author;
        delete tpldata.categories;
        delete tpldata.date;
        delete tpldata.demo_link;
        delete tpldata.user_favourite;
        delete tpldata.template_preview;
        delete tpldata.downloads;
        delete tpldata.is_pro;
        delete tpldata.excerpt;
        if (v4images) tpldata.aae_localize_images = 1;
        setTempState(tpldata);
        
        const formData = new URLSearchParams();

        if (tpldata?.next_step && tpldata.next_step == "download-xml-file") {
          formData.append("action", "aaeaddon_upload_manual_import_file");
        } else {
          formData.append("action", "aaeaddon_template_installer");
        }
        formData.append("import_type", 'full-demo');
        formData.append("template_data", JSON.stringify(tpldata));
        formData.append("nonce", WCF_ADDONS_ADMIN.nonce);
        if (plugins) formData.append("user_plugins", plugins);
        // Sent only when the user ticked it. The server checks it against
        // the slug THIS template declares before announcing it on the hook,
        // so an edited request cannot install an arbitrary theme.
        if (theme) formData.append("user_theme", theme);
        formData.append("attachment", attachment);
        const response = await fetch(WCF_ADDONS_ADMIN.ajaxurl, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: formData.toString(),
        });

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }
        const contentType = response.headers.get("content-type");

        if (contentType && contentType.includes("application/json")) {
          const data = await response.json();

          if ("undefined" !== typeof data.status && "newAJAX" === data.status) {
            if (data?.state && data.state !== "") {
              setMsg(data.state);
            }
             
            runImport(tpldata);
          }

          if (data?.progress) {
            setProgress((prevProgress) =>
              Number(data.progress) > Number(prevProgress)
                ? data.progress
                : prevProgress
            );
          }
        
          if (data?.template) {
            const completed =
              data.template.next_step?.trim().toLowerCase() === "done";
            if (completed === true) {
              changeCompleteRoute("complete-import");
            } else if (data.template.next_step === "fail") {
              // No `theme` here: the import neither installs nor switches one,
              // and referencing it threw a ReferenceError that replaced the
              // server's own reason and left this screen stuck mid-progress.
              changeRoute("fail-import", { plugins, attachment, msg: data.msg });
            } else {
              runImport(data.template);

              if (data?.template?.next_step) {
                setStep(data.template.next_step);
              }

              if (data?.msg) {
                setMsg(data.msg);
              }
            }
          }
        } else {
          runImport(tpldata);
        }
      } catch (error) {
       console.error("Fetch failed:", error.message);
     
       setMsg(error.message);
        if (tempstate) {
          runImport(tempstate);
        }else{
          changeRoute("fail-import", { plugins, attachment, msg: error.message });
        }
      }
    }, 300),
    []
  );

  return (
    <div className="bg-background w-[680px] rounded-2xl p-1.5 shadow-auth-card">
      <div className="border border-border-secondary rounded-xl p-8">
        <div className="mb-6">
          <h3 className="text-2xl font-medium">
            {!currenTemplate
              ? __("Template finding.....", "animation-addons-for-elementor")
              : __("Creating your website...", "animation-addons-for-elementor")}{" "}
          </h3>
          <p className="mt-1.5 text-text-secondary">
            {__(
              "Please wait, your website is being created. It will take few minute. Do not reload.",
              "animation-addons-for-elementor"
            )}
          </p>

          <p className="total-State mt-1.5 text-text-secondary">{totalReport}</p>
        </div>
        <div className="mb-8">
          <img
            src={DemoImportingBG}
            className="w-[616px] h-[258px]"
            alt={__("demo importing", "animation-addons-for-elementor")}
          />
        </div>
        <div>
           <h4 className="text-xl font-medium mb-2">{templateTitle}</h4>   
          <p className="text-text-secondary">
            <span className="text-text"></span> {msg}
          </p>          
          <div className="mt-4">
            <span>
              <Progress value={progress} />
            </span>
          </div>
          <div className="flex items-center gap-1.5 mt-3">
            <LoadingSpinner className={"text-[#07B22B]"} />{" "}
            <p className="text-sm">
              <span>{progress}%</span> {__("Completed", "animation-addons-for-elementor")}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DemoImporting;
