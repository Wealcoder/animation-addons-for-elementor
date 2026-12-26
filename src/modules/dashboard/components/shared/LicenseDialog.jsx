import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { RiInformation2Fill } from "react-icons/ri";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Separator } from "../ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "../ui/tooltip";
import { toast } from "sonner";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { useActivate, useNotification } from "@/hooks/app.hooks";

import { proAction } from "../../lib/proAction";
import { __ } from "@wordpress/i18n";
const FormSchema = z.object({
  license: z.string().min(1, {
    message: __("Please enter your license", "animation-addons-for-elementor"),
  }),
});

const LicenseDialog = ({ open, setOpen }) => {
  const { activated, setActivated } = useActivate();
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const { updateNotice } = useNotification();

  const form = useForm({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      license: WCF_ADDONS_ADMIN.addons_config.sl_lic || "",
    },
  });

  const onSubmit = async (data) => {
    setLoading(true);
    setErrorMessage("");
    const body_args = {
      action:
        activated?.product_status?.item_id === 13
          ? proAction("pro_sl_deactivate")
          : proAction("pro_sl_activate"),
      wcf_addon_sl_license_key: data.license,
      email: "",
      nonce: WCF_ADDONS_ADMIN.nonce,
    };

    if (activated?.product_status?.item_id === 13) {
      body_args["edd_license_deactivate"] = true;
    }

    await fetch(WCF_ADDONS_ADMIN.ajaxurl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },

      body: new URLSearchParams(body_args),
    })
      .then((response) => {
        return response.json();
      })
      .then((return_content) => {
        if (return_content.success) {
          const date = new Date();
          const utcDate = date.toISOString();

          if (return_content?.license === "valid") {
            // WCF_ADDONS_ADMIN.addons_config.wcf_valid = true;
            setActivated(WCF_ADDONS_ADMIN.addons_config);
            toast.success(__("Activate Successful", "animation-addons-for-elementor"), {
              position: "top-right",
            });

            const sampleData = {
              type: "notice",
              title: __("License activation update", "animation-addons-for-elementor"),
              description:
                __("Your license has been successfully activated. You can now enjoy all the features of the plugin. Thank you for choosing our plugin!", "animation-addons-for-elementor"),
              date: utcDate,
            };

            updateNotice(sampleData);

            const url = new URL(window.location.href);
            url.searchParams.delete("aae-license");
            window.history.replaceState({}, "", url);
            window.location.reload();
          } else {
            // WCF_ADDONS_ADMIN.addons_config.wcf_valid = false;
            setActivated(WCF_ADDONS_ADMIN.addons_config);
            toast.success(__("Deactivate Successful", "animation-addons-for-elementor"), {
              position: "top-right",
            });

            const sampleData = {
              type: "notice",
              title: __("License Deactivation update", "animation-addons-for-elementor"),
              description:
                __("Your license has been successfully deactivated. Thank you for using our plugin!", "animation-addons-for-elementor"),
              date: utcDate,
            };

            updateNotice(sampleData);
            const url = new URL(window.location.href);
            url.searchParams.delete("aae-license");
            window.history.replaceState({}, "", url);

            window.location.reload();
          }
        } else {
          setErrorMessage(return_content.message);
        }
        setLoading(false);
      });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        const url = new URL(window.location.href);
        url.searchParams.delete("aae-license");
        window.history.replaceState({}, "", url);
      }}
    >
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-[498px] max-w-[498px] rounded-xl bg-background pr-0 [&>.wcf-dialog-close-button>svg]:text-[#99A0AE] [&>.wcf-dialog-close-button]:right-4 [&>.wcf-dialog-close-button]:top-4 p-6 gap-0"
      >
        <DialogHeader>
          <DialogTitle className="text-2xl font-medium">
            {__("Activate License", "animation-addons-for-elementor")}
          </DialogTitle>
          <DialogDescription className="text-base mt-[9px]">
            {__(
              "Enter your license key to activate Animation Addons Pro. If you need guidance please go to the instructions guideline for help.",
              "animation-addons-for-elementor"
            )}
          </DialogDescription>
        </DialogHeader>
        <Separator className="my-6 bg-[#EAECF0]" />
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <FormField
              control={form.control}
              name="license"
              render={({ field }) => {
                const getMaskedValue = (fullValue) => {
                  const visibleLength = 6;
                  const maskedLength = Math.max(
                    0,
                    fullValue.length - visibleLength
                  );
                  const maskedPart = "*".repeat(maskedLength);
                  const visiblePart = fullValue.slice(-visibleLength);
                  return maskedPart + visiblePart;
                };

                const handleChange = (e) => {
                  const fullValue = e.target.value;
                  field.onChange(fullValue);
                };

                return (
                  <FormItem>
                    <div className="flex gap-1 items-center">
                      <FormLabel className="font-normal text-text">
                        {__("License Key", "animation-addons-for-elementor")}
                      </FormLabel>
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="bg-transparent flex items-center cursor-pointer">
                              <RiInformation2Fill color="#CACFD8" size={18} />
                            </span>
                          </TooltipTrigger>
                          <TooltipContent className="max-w-[200px]">
                            <p>
                              {__(
                                "Copy the license key given in your downloaded file and paste it below.",
                                "animation-addons-for-elementor"
                              )}
                            </p>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    </div>
                    <FormControl className="relative">
                      <Input
                        placeholder={__("Enter your license key here", "animation-addons-for-elementor")}
                        value={
                          activated?.product_status?.item_id === 13
                            ? getMaskedValue(field.value || "")
                            : field.value
                        }
                        onChange={handleChange}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                );
              }}
            />

            {errorMessage ? (
              <div className="mt-4">
                <p className="text-[0.8rem] font-medium text-[#FF5733] leading-4">
                  {errorMessage}
                </p>
              </div>
            ) : (
              ""
            )}

            <Separator className="my-6 bg-[#EAECF0]" />
            <Button type="submit" variant="pro" className="w-full gap-2">
              {loading ? <Loader2 className="animate-spin" /> : ""}
              {activated?.product_status?.item_id === 13
                ? __("Deactivate your license", "animation-addons-for-elementor")
                : __("Activate your license", "animation-addons-for-elementor")}
            </Button>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export default LicenseDialog;
