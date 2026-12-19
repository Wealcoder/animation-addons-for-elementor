import { RiBarChartBoxLine, RiLoader4Line, RiRefreshLine } from "react-icons/ri";
import { USAGE_AVAILABLE } from "@/lib/widgetUsage";
import { cn } from "@/lib/utils";
import { __ } from "@wordpress/i18n";

/**
 * "Usage" — runs the on-demand scan that counts the pages each widget is on.
 *
 * Sits on the tab row beside the Settings link, and is sized to belong there:
 * a compact outlined chip, not a full-height button. The emphasis is still a
 * step above its neighbours — it is a real action with a real cost (the scan
 * walks every `_elementor_data` row on the site) so it cannot read as a text
 * link — but it is not what anyone came to this screen to do, so it must not
 * compete with Enable All or Save either.
 *
 * Not shown without Pro: the scan itself is in the Pro plugin, so there would
 * be nothing behind the button.
 *
 * @param {Function} onScan    Starts the scan.
 * @param {boolean}  scanning  Request in flight.
 * @param {boolean}  hasResult A scan has already completed this session.
 */
const UsageScanButton = ({ onScan, scanning, hasResult }) => {
  if (!USAGE_AVAILABLE) return null;

  return (
    <button
      type="button"
      disabled={scanning}
      data-aae-usage-scan
      onClick={() => onScan()}
      title={__(
        "Count the pages each widget is used on",
        "animation-addons-for-elementor"
      )}
      className={cn(
        "inline-flex items-center gap-1 h-7 px-2 rounded-md border bg-background",
        "text-xs text-text-secondary hover:text-text-secondary-hover hover:bg-background-secondary",
        "cursor-pointer whitespace-nowrap transition-colors",
        scanning && "opacity-70 cursor-default"
      )}
    >
      <span className="flex">
        {scanning ? (
          <RiLoader4Line size={13} className="animate-spin" />
        ) : hasResult ? (
          <RiRefreshLine size={13} />
        ) : (
          <RiBarChartBoxLine size={13} />
        )}
      </span>

      {scanning
        ? __("Scanning…", "animation-addons-for-elementor")
        : hasResult
          ? __("Rescan", "animation-addons-for-elementor")
          : __("Usage", "animation-addons-for-elementor")}
    </button>
  );
};

export default UsageScanButton;
