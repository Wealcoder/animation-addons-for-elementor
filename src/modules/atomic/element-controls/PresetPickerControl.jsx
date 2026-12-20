/* eslint-env browser */

/**
 * PresetPickerControl — the "Presets" element-control for AAE atomic widgets.
 *
 * Registered into Elementor's shared controlsRegistry under the type id
 * 'aae-preset-picker' (see ./index.js) and rendered by the editing panel
 * wherever the PHP side places an Aaeaddon_A_Preset_Picker_Control.
 *
 * This is an ACTION control, not a prop-bound control: it carries no stored
 * value. A button opens a Dialog showing every preset for the selected
 * element's type as a branded card grid, grouped by category, each with a
 * larger thumbnail (or the placeholder image) and a PRO badge for premium
 * presets. Picking a card REPLACES the selected element in place with the
 * preset's design (settings + styles + children) via the shared
 * applyPresetModel() engine in preset-apply.js (the same engine
 * editor-bridge/auto-preset.js uses for the drag-drop default preset, so
 * both call sites stay in lock-step), then closes the dialog.
 *
 * Presets are fetched on demand (per element type, on mount) from this
 * plugin's own REST proxy — window.AAE_PRESET_CONFIG.restUrl (aae/v1/presets,
 * see inc/Atomic/Presets/Rest.php) — which merges remote (crowdytheme.com)
 * presets with any bundled local JSON server-side. The remote half is off until
 * an administrator allows it in this dialog (RemoteConsent below).
 *
 * Dialog/DialogTitle/DialogContent are the same @elementor/ui components
 * FormActionsControl.jsx already uses for its own element-control popup —
 * kept consistent with that existing convention rather than introducing a
 * different modal primitive. The accent color (#ff7a00) matches this
 * plugin's own established brand/upgrade color (see e.g.
 * inc/admin/row-actions.php's "Upgrade to Pro" link), not a new palette.
 */

import * as React from "react";
import { __ } from "@wordpress/i18n";
import { useElement } from "@elementor/editor-editing-panel";
import {
  __privateUseListenTo as useListenTo,
  commandEndEvent,
  v1ReadyEvent,
} from "@elementor/editor-v1-adapters";
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Skeleton,
  Stack,
  Typography,
} from "@elementor/ui";
import {
  applyPresetModel,
  hasOriginalSnapshot,
  invalidatePresetsForType,
  loadPresetsForType,
  presetCacheKey,
  remotePresetsAllowed,
  resetElementToOriginal,
  saveRemoteConsent,
} from "./preset-apply";
import {
  PresetRequiresDialog,
  requirementNames,
} from "./PresetRequiresDialog";
import {
  BRAND,
  BRAND_DARK,
  INK,
  INK_MUTED,
  SHEET,
  SHEET_BORDER,
  THUMB_BG,
  WARN_INK,
} from "./preset-theme";

// NOTE: the site ROOT, not /pricing/. Pre-existing and left
// as-is deliberately — retargeting a live upsell link is a product decision.
const UPGRADE_URL = "https://animation-addons.com/";

/**
 * The trigger button's loading (disabled) skin.
 *
 * Same hue as the live button so the control stays recognisable, but flat and
 * quiet so an inert button never looks clickable. Both values are translucent
 * because this button lives in the editor panel, which follows the editor's
 * Dark/Light preference — an opaque pale orange would only read correctly on
 * one of the two.
 */
const BRAND_TINT_BG = "rgba(255, 122, 0, 0.16)";
const BRAND_TINT_INK = "rgba(255, 138, 26, 0.85)";

/*
 * The dialog's fixed sheet palette now lives in ./preset-theme, because the
 * requirements dialog it opens paints on the same sheet and a second copy of
 * these values is how the two would end up disagreeing about what white is.
 * Read that file for WHY they are fixed rather than taken from the editor
 * theme's tokens.
 */

/**
 * The card grid. `auto-fill` rather than a fixed column count so the same
 * definition gives the ~5 columns of the reference design at the dialog's
 * full width and degrades to 2 on a narrow panel — the Grid xs/sm/md props
 * it replaces could not express a 5-up row (12 columns don't divide by 5).
 */
const CARD_GRID = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))",
  gap: { xs: 2, sm: 3 },
};

/** Group + sort presets by category for the grouped card grid render. */
function groupByCategory(presets) {
  const groups = new Map();

  presets.forEach((preset) => {
    const category = preset.category || "";
    if (!groups.has(category)) {
      groups.set(category, []);
    }
    groups.get(category).push(preset);
  });

  return Array.from(groups.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([category, items]) => ({ category, items }));
}

/* eslint-disable react/prop-types --
 * Internal-only presentational helpers (not exported, no external callers) —
 * prop-types validation is skipped here the same way the pre-existing
 * `label` prop on the exported PresetPickerControl below is (this file has
 * never used the PropTypes package).
 */
function PresetCard({ preset, placeholderSrc, locked, onSelect }) {
  const src = preset.thumbnail_url || placeholderSrc;

  // Empty for every preset that needs nothing, which is every preset that
  // existed before Loop Filters — so the grid is unchanged on the widgets this
  // feature does not touch, and the line only appears where it says something.
  const needs = requirementNames(preset.requires_status);

  return (
    <Box
      onClick={() => onSelect(preset)}
      role="button"
      tabIndex={0}
      sx={{
        cursor: "pointer",
        // Borderless — the thumbnail's own tinted panel is the card, so the
        // grid reads as artwork rather than a table of boxed rows.
        "& .aae-preset-thumb": {
          transition: "box-shadow 0.16s ease, transform 0.16s ease",
        },
        "&:hover .aae-preset-thumb": {
          boxShadow: locked ? "none" : "0 6px 18px rgba(16, 24, 40, 0.12)",
          transform: locked ? "none" : "translateY(-2px)",
        },
      }}
    >
      <Box
        className="aae-preset-thumb"
        sx={{
          position: "relative",
          width: "100%",
          pt: "82%" /* the reference card's thumbnail proportion */,
          borderRadius: 1.5,
          overflow: "hidden",
          bgcolor: THUMB_BG,
        }}
      >
        <Box
          component="img"
          src={src}
          alt=""
          sx={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: locked ? "grayscale(0.5) opacity(0.55)" : "none",
          }}
        />
        {locked ? (
          <Box
            sx={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              bgcolor: "rgba(20, 20, 20, 0.15)",
            }}
          >
            <Box
              sx={{
                width: 26,
                height: 26,
                borderRadius: "50%",
                bgcolor: "rgba(255,255,255,0.92)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "13px",
              }}
            >
              {"🔒"}
            </Box>
          </Box>
        ) : null}
        {preset.pro ? (
          <Chip
            label="PRO"
            size="small"
            sx={{
              position: "absolute",
              top: 6,
              right: 6,
              height: 18,
              fontSize: "9px",
              fontWeight: 700,
              letterSpacing: "0.03em",
              color: "#fff",
              background: `linear-gradient(135deg, ${BRAND}, ${BRAND_DARK})`,
              boxShadow: "0 1px 3px rgba(0,0,0,0.25)",
            }}
          />
        ) : null}
      </Box>
      <Box sx={{ pt: 1.25 }}>
        <Typography
          sx={{
            display: "block",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            fontSize: "13px",
            fontWeight: 500,
            lineHeight: 1.4,
            color: INK,
          }}
        >
          {preset.name}
        </Typography>
        {/*
          * Named on the CARD rather than left to the dialog, because the
          * choice being made here is which design to use — and "this one
          * expects a Property post type" is part of that choice, not an
          * interruption after it. Truncated to one line: the dialog is where
          * the full list belongs.
          */}
        {needs ? (
          <Typography
            sx={{
              display: "block",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              mt: 0.25,
              fontSize: "11px",
              lineHeight: 1.4,
              color: WARN_INK,
            }}
          >
            {`Needs ${needs}`}
          </Typography>
        ) : null}
      </Box>
    </Box>
  );
}

const TD = "animation-addons-for-elementor";

// The consent button, dark enough for white text (4.5:1) unlike BRAND.
const CONSENT_BG = "#D4401C";
const CONSENT_HOVER = "#B93313";

/** Three small design cards, drawn: a real preview would be a request. */
function PresetStack() {
  return (
    <svg aria-hidden="true" width="84" height="64" viewBox="0 0 84 64" fill="none" style={{ flexShrink: 0 }}>
      <g transform="rotate(-10 22 36)">
        <rect x="4" y="14" width="36" height="42" rx="7" fill="#15151C" />
        <rect x="9" y="19" width="26" height="20" rx="4" fill="#8B7CF6" />
        <rect x="9" y="44" width="18" height="4" rx="2" fill="#5C5C68" />
      </g>
      <g transform="rotate(10 62 36)">
        <rect x="44" y="14" width="36" height="42" rx="7" fill="#fff" stroke="#EBDDD8" />
        <rect x="49" y="19" width="26" height="20" rx="4" fill="#2BB673" />
        <rect x="49" y="44" width="18" height="4" rx="2" fill="#D5D5DC" />
      </g>
      <rect x="22" y="6" width="40" height="48" rx="8" fill="#fff" stroke="#EBDDD8" />
      <rect x="28" y="12" width="28" height="23" rx="5" fill="#F99F34" />
      <rect x="28" y="40" width="22" height="4" rx="2" fill="#15151C" />
      <rect x="28" y="47" width="14" height="3" rx="1.5" fill="#D5D5DC" />
    </svg>
  );
}

/**
 * Asks once before this site contacts crowdytheme.com, and is the way to stop
 * it again. Only an administrator can answer; everyone else is told so.
 */
function RemoteConsent({ allowed, canChange, onChange }) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(false);

  const answer = (next) => {
    setBusy(true);
    setError(false);
    saveRemoteConsent(next)
      .then(onChange)
      .catch(() => setError(true))
      .finally(() => setBusy(false));
  };

  if (allowed && !canChange) {
    return null;
  }

  return (
    <Stack
      direction={{ xs: "column", sm: "row" }}
      alignItems={{ xs: "flex-start", sm: "center" }}
      justifyContent="space-between"
      gap={allowed ? 1.5 : 2}
      data-aae-preset-consent={allowed ? "on" : "off"}
      sx={
        allowed
          ? {
              mb: 2.5,
              px: 1.75,
              py: 1,
              borderRadius: "10px",
              border: `1px solid ${SHEET_BORDER}`,
              background: "#FAFAFC",
            }
          : {
              mb: 3,
              p: 2.5,
              borderRadius: "16px",
              border: "1px solid #F3E1DA",
              background: "linear-gradient(90deg, #FFF1EA 0%, #F5F1FF 100%)",
            }
      }
    >
      {allowed ? null : <PresetStack />}
      <Box
        sx={{
          minWidth: 0,
          maxWidth: allowed ? 640 : 720,
          marginInlineEnd: "auto",
          ...(allowed ? { display: "flex", alignItems: "center", gap: 1 } : {}),
        }}
      >
        {allowed ? (
          <Box
            component="span"
            aria-hidden="true"
            sx={{
              width: 8,
              height: 8,
              flexShrink: 0,
              borderRadius: "50%",
              background: "#2BB673",
              boxShadow: "0 0 0 3px #DDF5EA",
            }}
          />
        ) : (
          <Typography sx={{ mb: 0.5, fontSize: "17px", fontWeight: 700, lineHeight: 1.3, letterSpacing: "-0.01em", color: INK }}>
            {__("Load more designs from crowdytheme.com?", TD)}
          </Typography>
        )}
        <Typography sx={{ fontSize: allowed ? "12.5px" : "13px", lineHeight: 1.55, color: allowed ? INK_MUTED : "#4A4A55" }}>
          {allowed
            ? __("This site loads designs from crowdytheme.com.", TD)
            : __(
                "Your server sends its address and the widget type to crowdytheme.com, and your browser loads the preview images from there. Nothing is sent until you allow it.",
                TD
              )}{" "}
          <a
            href="https://crowdytheme.com/privacy-policy/"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: "inherit", textDecoration: "underline" }}
          >
            {__("Privacy policy", TD)}
          </a>
        </Typography>
        {!allowed && !canChange ? (
          <Typography sx={{ mt: 0.5, fontSize: "13px", color: INK }}>
            {__("Ask an administrator of this site to allow it.", TD)}
          </Typography>
        ) : null}
        {error ? (
          <Typography role="alert" sx={{ mt: 0.5, fontSize: "13px", color: WARN_INK }}>
            {__("Could not save your choice. Reload the editor and try again.", TD)}
          </Typography>
        ) : null}
      </Box>
      {canChange ? (
        <Button
          size="small"
          disabled={busy}
          onClick={() => answer(!allowed)}
          sx={{
            flexShrink: 0,
            textTransform: "none",
            fontWeight: 600,
            borderRadius: allowed ? "8px" : "10px",
            ...(allowed
              ? {
                  px: 1.5,
                  py: 0.5,
                  minHeight: 30,
                  fontSize: "12px",
                  color: "#26262E",
                  background: "#fff",
                  border: "1px solid #D5D5DC",
                  transition: "color 150ms ease, border-color 150ms ease, background 150ms ease",
                  "&:hover": {
                    color: "#B42318",
                    borderColor: "#F0B4AE",
                    background: "#FEF3F2",
                  },
                }
              : {
                  px: 2.25,
                  py: 1.25,
                  fontSize: "14px",
                  color: "#fff",
                  background: CONSENT_BG,
                  boxShadow: "inset 0 1px 0 rgba(255,255,255,.22), 0 10px 20px -10px rgba(212,64,28,.75)",
                  "&:hover": { background: CONSENT_HOVER },
                  "&.Mui-disabled": { color: "#fff", opacity: 0.6 },
                }),
          }}
        >
          {allowed ? __("Stop loading", TD) : __("Allow and load designs", TD)}
        </Button>
      ) : null}
    </Stack>
  );
}
/* eslint-enable react/prop-types */

/**
 * Live read of whether the selected element carries an `aae_preset_snapshot`
 * — i.e. whether "Reset to Default" has anything to restore. Same
 * useListenTo pattern BtnHoverStyleControl.jsx uses for its own live marker:
 * a plain render-time read would already be correct here too (applying or
 * resetting a preset always replaces the element with a new id, so this
 * component fully re-mounts whenever the answer could change), but this
 * keeps it consistent with the rest of this file's undo/redo handling.
 */
function useHasOriginalSnapshot(elementId) {
  return useListenTo(
    [
      v1ReadyEvent(),
      commandEndEvent("document/elements/create"),
      commandEndEvent("document/elements/delete"),
      commandEndEvent("document/elements/settings"),
      commandEndEvent("document/elements/set-settings"),
    ],
    () => hasOriginalSnapshot(elementId),
    [elementId]
  );
}

export function PresetPickerControl({ label }) {
  const { element } = useElement();
  const elementId = element.id;
  const type = element.type || element.model?.get?.("elType");

  const hasSnapshot = useHasOriginalSnapshot(elementId);

  const [open, setOpen] = React.useState(false);
  // The preset whose requirements are being shown. Held here rather than
  // inside the requirements dialog so the picker stays open behind it — going
  // back to the grid must not cost the builder the list they were browsing.
  const [pending, setPending] = React.useState(null);
  const [presets, setPresets] = React.useState(null); // null = loading
  // The list could not be read in full — a request failure, or a 200 whose
  // `remote_failed` flag says the remote half was unreachable. Kept separate
  // from an empty list because the two must render differently (see below).
  const [failed, setFailed] = React.useState(false);
  const [reloadToken, setReloadToken] = React.useState(0);
  const config = window.AAE_PRESET_CONFIG || {};
  const proActive = !!config.proActive;
  const placeholderSrc = config.placeholderThumb || "";

  React.useEffect(() => {
    let cancelled = false;

    setPresets(null);
    setFailed(false);
    loadPresetsForType(type).then((result) => {
      if (!cancelled) {
        setPresets(Array.isArray(result?.presets) ? result.presets : []);
        setFailed(!!result?.failed);
      }
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, reloadToken]);

  const retry = () => {
    invalidatePresetsForType(type);
    setReloadToken((n) => n + 1);
  };

  const applyPreset = (preset) => {
    if (!preset?.model) {
      return;
    }

    // The target type is always the selected element's own type — even when
    // its presets were fetched under an alias (see PRESET_TYPE_ALIASES in
    // preset-apply.js), applyPresetModel rewrites a non-container preset
    // root to `type` so e.g. a slide item stays a slide item rather than
    // becoming the loop-item type its preset was authored against.
    applyPresetModel(preset.model, elementId, type, {
      title: "Preset",
      subtitle: `Applied "${preset.name}"`,
    });
  };

  const handleSelect = (preset) => {
    if (preset.pro && !proActive) {
      window.open(UPGRADE_URL, "_blank", "noopener");
      return;
    }

    // A detour, never a gate — see PresetRequiresDialog's header. It only
    // opens when this site is genuinely missing something, so a preset that
    // needs nothing (every preset that predates Loop Filters) is untouched.
    if (preset.requires_status && preset.requires_status.missing > 0) {
      setPending(preset);
      return;
    }

    applyPreset(preset);
    setOpen(false);
  };

  const handleRequiresApply = (preset) => {
    applyPreset(preset);
    setPending(null);
    setOpen(false);
  };

  const handleReset = () => {
    resetElementToOriginal(elementId, {
      title: "Reset to Default",
      subtitle: "Reverted to original",
    });
  };

  // Nothing resolved for this type from either remote or local, once loaded —
  // hide the "Apply a preset…" trigger, matching the control's original empty
  // behaviour. This is also the correct end-state once every bundled local
  // .json is eventually removed and a type has no remote presets configured
  // yet either.
  //
  // A FAILED read is deliberately excluded: it is not evidence that the type
  // has no presets, and hiding on it was the reported "preset sometimes
  // disappears" bug — one blip removed the control and, since the failure was
  // also cached, nothing re-fetched it for the rest of the session. Now the
  // trigger stays put and the dialog offers a retry.
  //
  // Without consent the list holds the bundled designs only, so an empty one
  // says nothing about the type either: the dialog is where to allow the rest.
  const remoteAllowed = remotePresetsAllowed();
  const showApplyButton = !(
    presets !== null &&
    !presets.length &&
    !failed &&
    remoteAllowed
  );

  // Nothing at all to offer — no presets to apply AND nothing to reset back
  // to — hide the whole control, same as the original behaviour.
  if (!showApplyButton && !hasSnapshot) {
    return null;
  }

  const grouped = presets ? groupByCategory(presets) : [];

  // `null` is "the fetch has not settled yet" — distinct from `[]` (settled,
  // nothing for this type) and from `failed`, both of which are actionable and
  // must leave the button live so the dialog can explain / offer a retry.
  const loading = presets === null;

  const presetCount = presets && presets.length > 0 ? presets.length : 0;

  return (
    <Box
      sx={{
        p: 1.25,
        borderRadius: "11px",
        border: "1px solid",
        borderColor: "divider",
        background: "linear-gradient(180deg, rgba(255,106,26,0.045) 0%, rgba(124,92,252,0.03) 100%)",
      }}
    >
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
        <Typography
          variant="caption"
          sx={{
            fontSize: "11.5px",
            fontWeight: 600,
            letterSpacing: "0.01em",
            color: "text.primary",
          }}
        >
          {label || __("Presets", TD)}
        </Typography>
        {presetCount > 0 ? (
          <Box
            component="span"
            sx={{
              px: 0.75,
              py: 0.15,
              borderRadius: "999px",
              fontSize: "10px",
              fontWeight: 700,
              lineHeight: 1.4,
              color: "#E84118",
              background: "rgba(232, 65, 24, 0.11)",
            }}
          >
            {presetCount}
          </Box>
        ) : null}
      </Stack>

      <Stack gap={0.75}>
        <Button
          fullWidth
          size="small"
          onClick={() => setOpen(true)}
          disabled={loading}
          startIcon={
            loading ? (
              <CircularProgress size={12} thickness={5} color="inherit" />
            ) : (
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="3" width="7" height="7" rx="1.5" />
                <rect x="14" y="3" width="7" height="7" rx="1.5" />
                <rect x="14" y="14" width="7" height="7" rx="1.5" />
                <rect x="3" y="14" width="7" height="7" rx="1.5" />
              </svg>
            )
          }
          sx={{
            justifyContent: "center",
            alignItems: "center",
            minWidth: 0,
            height: 36,
            minHeight: 36,
            px: 1.5,
            py: 0,
            borderRadius: "8px",
            textTransform: "none",
            fontSize: "12px",
            fontWeight: 600,
            letterSpacing: "0.01em",
            lineHeight: 1.2,
            "& .MuiButton-startIcon": {
              mr: 0.75,
              ml: 0,
              display: "inline-flex",
              alignItems: "center",
            },
            color: "#fff",
            background: "linear-gradient(135deg, #FF6A1A 0%, #E84118 58%, #C82B5A 100%)",
            boxShadow: "inset 0 1px 0 rgba(255,255,255,0.22), 0 3px 10px -2px rgba(232, 65, 24, 0.45)",
            transition: "transform 160ms ease, box-shadow 180ms ease, background 180ms ease",
            "&:hover": {
              background: "linear-gradient(135deg, #FF7D2E 0%, #F03E2E 48%, #D92B6B 100%)",
              transform: "translateY(-1px)",
              boxShadow: "inset 0 1px 0 rgba(255,255,255,0.32), 0 7px 18px -4px rgba(217, 43, 107, 0.55)",
            },
            "&:active": {
              transform: "translateY(0)",
              boxShadow: "inset 0 1px 2px rgba(0,0,0,0.18), 0 2px 6px -2px rgba(232, 65, 24, 0.4)",
            },
            "&.Mui-disabled": {
              color: `${BRAND_TINT_INK} !important`,
              background: `${BRAND_TINT_BG} !important`,
              boxShadow: "none",
              transform: "none",
            },
          }}
        >
          {loading ? __("Loading presets…", TD) : __("Apply a preset…", TD)}
        </Button>

        {hasSnapshot ? (
          <Button
            fullWidth
            size="small"
            variant="outlined"
            onClick={handleReset}
            startIcon={
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5" />
              </svg>
            }
            sx={{
              justifyContent: "center",
              minWidth: 0,
              height: 31,
              minHeight: 31,
              px: 1.25,
              py: 0,
              borderRadius: "8px",
              textTransform: "none",
              fontSize: "11.5px",
              fontWeight: 500,
              lineHeight: 1.2,
              "& .MuiButton-startIcon": {
                mr: 0.6,
                ml: 0,
                display: "inline-flex",
              },
              color: "text.secondary",
              borderColor: "divider",
              background: "transparent",
              transition: "color 150ms ease, border-color 150ms ease, background 150ms ease",
              "&:hover": {
                color: "#E84118",
                borderColor: "rgba(232, 65, 24, 0.55)",
                background: "rgba(232, 65, 24, 0.08)",
              },
            }}
          >
            {__("Reset to Default", TD)}
          </Button>
        ) : null}
      </Stack>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        fullWidth
        maxWidth="lg"
        // Full-screen below the "sm" breakpoint (roughly narrow/mobile
        // viewports) so the card grid gets real width to work with instead
        // of being squeezed into a small centered box — CSS-only via sx,
        // matching how the rest of this control already handles responsive
        // sizing (Grid's xs/sm/md props) rather than a JS media-query hook.
        sx={{
          "& .MuiDialog-paper": {
            "@media (max-width: 599.95px)": {
              margin: 0,
              width: "100%",
              maxWidth: "100%",
              height: "100%",
              maxHeight: "100%",
              borderRadius: 0,
            },
          },
        }}
        PaperProps={{
          sx: { borderRadius: 1.5, overflow: "hidden", bgcolor: SHEET, color: INK },
        }}
      >
        <DialogTitle
          sx={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 2,
            bgcolor: SHEET,
            py: { xs: 2, sm: 3 },
            px: { xs: 2, sm: 3 },
          }}
        >
          <Stack sx={{ minWidth: 0, gap: 0.75 }}>
            <Typography
              sx={{
                fontWeight: 700,
                fontSize: { xs: "18px", sm: "22px" },
                lineHeight: 1.2,
                color: INK,
              }}
            >
              {"Preset"}
            </Typography>
            {/*
              * A fixed one-line explanation of what a preset does, per the
              * reference design. The former counts ("12 designs — 3 premium")
              * moved out of the header: they described the fetch, not the
              * feature, and the loading/failure states below already say so
              * where it matters.
              */}
            <Typography
              sx={{
                fontSize: "14px",
                lineHeight: 1.4,
                color: INK_MUTED,
              }}
            >
              {"Apply a style instantly with one simple click."}
            </Typography>
          </Stack>
          <IconButton
            size="small"
            onClick={() => setOpen(false)}
            aria-label="Close"
            sx={{
              flexShrink: 0,
              width: 28,
              height: 28,
              padding: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              lineHeight: 1,
              color: INK_MUTED,
              "&:hover": { color: INK, bgcolor: THUMB_BG },
            }}
          >
            <Box
              component="span"
              aria-hidden="true"
              sx={{ fontSize: "15px", lineHeight: 1, transform: "translateY(-0.5px)" }}
            >
              {"✕"}
            </Box>
          </IconButton>
        </DialogTitle>
        <DialogContent
          dividers
          sx={{
            bgcolor: SHEET,
            // `dividers` draws its rule from the theme's divider token, which
            // is a light hairline on a dark editor — invisible on this sheet.
            borderColor: SHEET_BORDER,
            borderBottom: "none",
            py: 3,
            px: { xs: 2, sm: 3 },
          }}
        >
          {presets === null ? (
            <>
              <Stack
                direction="row"
                alignItems="center"
                gap={1}
                sx={{ mb: 2, color: INK_MUTED }}
              >
                <CircularProgress size={14} thickness={5} sx={{ color: BRAND }} />
                <Typography variant="caption" sx={{ fontWeight: 600 }}>
                  {"Fetching presets…"}
                </Typography>
              </Stack>
              <Box sx={CARD_GRID}>
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
                  <Box key={i}>
                    <Skeleton variant="rounded" sx={{ pt: "82%", bgcolor: THUMB_BG }} />
                    <Skeleton variant="text" width="70%" sx={{ mt: 0.5, bgcolor: THUMB_BG }} />
                  </Box>
                ))}
              </Box>
            </>
          ) : (
            <>
              <RemoteConsent
                allowed={!!remoteAllowed}
                canChange={!!config.remote?.canChange}
                onChange={() => setReloadToken((n) => n + 1)}
              />
              {/*
                * The read failed, so this list is incomplete (it may still hold
                * the locally bundled presets). Say so and offer a retry rather
                * than silently presenting a short list as the whole library —
                * and never render nothing at all, which is what made the
                * control look broken.
                */}
              {failed ? (
                <Stack
                  direction="row"
                  alignItems="center"
                  justifyContent="space-between"
                  gap={1.5}
                  sx={{
                    mb: 2.5,
                    px: 1.5,
                    py: 1.25,
                    borderRadius: 1.5,
                    border: "1px solid #f5d9a8",
                    bgcolor: "#fdf4e3",
                  }}
                >
                  <Typography variant="caption" sx={{ fontWeight: 600, color: INK }}>
                    {presets.length
                      ? "Some designs couldn’t be loaded. Check your connection and try again."
                      : "Couldn’t load designs. Check your connection and try again."}
                  </Typography>
                  <Button
                    size="small"
                    onClick={retry}
                    sx={{
                      flexShrink: 0,
                      textTransform: "none",
                      fontWeight: 700,
                      color: BRAND_DARK,
                    }}
                  >
                    {"Try again"}
                  </Button>
                </Stack>
              ) : null}
              {grouped.map(({ category, items }) => (
                <Box key={category || "__uncategorized"} sx={{ mb: 3 }}>
                  {category ? (
                    <Stack direction="row" alignItems="center" gap={1} sx={{ mb: 1.25 }}>
                      <Box
                        sx={{
                          width: 4,
                          height: 14,
                          borderRadius: "2px",
                          background: `linear-gradient(180deg, ${BRAND}, ${BRAND_DARK})`,
                        }}
                      />
                      <Typography
                        variant="subtitle2"
                        sx={{ fontWeight: 700, letterSpacing: "0.01em", color: INK }}
                      >
                        {category}
                      </Typography>
                    </Stack>
                  ) : null}
                  <Box sx={CARD_GRID}>
                    {items.map((p) => {
                      const locked = !!p.pro && !proActive;

                      return (
                        <PresetCard
                          key={p.id}
                          preset={p}
                          placeholderSrc={placeholderSrc}
                          locked={locked}
                          onSelect={handleSelect}
                        />
                      );
                    })}
                  </Box>
                </Box>
              ))}
            </>
          )}
        </DialogContent>
      </Dialog>

      {/*
        * `presetCacheKey`, not `type`: the server resolves a preset by the key
        * the list was fetched under, and an aliased type (a slide item, whose
        * presets are authored against the loop item) would otherwise name a
        * type the endpoint can find no preset in — a 404 on a card that is
        * plainly on screen.
        */}
      <PresetRequiresDialog
        preset={pending}
        elementType={presetCacheKey(type)}
        onApply={handleRequiresApply}
        onClose={() => setPending(null)}
      />
    </Box>
  );
}