/* eslint-env browser */

/**
 * Field help — a small "i" next to a setting's label, with the help text in a
 * tooltip.
 *
 * PHP: `->set_description( … )` on any control of an AAE widget. Elementor
 * sends that text to the editor with the control, but its V4 panel never
 * prints it, so without this the builder sees no help at all.
 *
 * Uses Elementor's own extension point (registerFieldIndicator), which renders
 * a component beside the label of EVERY setting in the panel — so this one
 * returns null unless the selected element is ours and that control has help.
 */

// Classic JSX transform — React must be in scope.
// eslint-disable-next-line no-unused-vars
import * as React from "react";
import { __ } from "@wordpress/i18n";
import * as editingPanel from "@elementor/editor-editing-panel";
import { useBoundProp } from "@elementor/editor-controls";
import { IconButton, Stack, SvgIcon, Tooltip, Typography } from "@elementor/ui";

/** Find the description of the control bound to `bind`, looking inside sections. */
function findDescription(items, bind) {
  for (const item of items || []) {
    const value = item?.value;
    if (Array.isArray(value?.items)) {
      const found = findDescription(value.items, bind);
      if (found) {
        return found;
      }
    } else if (item?.type === "control" && value?.bind === bind && value.description) {
      return value.description;
    }
  }
  return "";
}

/**
 * The setting this label belongs to. null for a control that is not bound to
 * one (Elementor's hook throws there) and for a label inside a bigger control
 * (a link's "Open in new tab"), which the help text does not describe.
 */
function useTopLevelBind() {
  try {
    const { path } = useBoundProp();
    return path?.length === 1 ? path[0] : null;
  } catch (_e) {
    return null;
  }
}

/** The help text with room to read: a blank line in it starts a new paragraph. */
function HelpText({ text }) {
  return (
    <Stack component="span" sx={{ gap: 1.25, px: 0.75, py: 1 }}>
      {text.split(/\n\s*\n/).map((part, i) => (
        <Typography
          key={i}
          component="span"
          sx={{ fontSize: 12, fontWeight: 400, lineHeight: 1.6, letterSpacing: "normal", color: "inherit" }}
        >
          {part}
        </Typography>
      ))}
    </Stack>
  );
}

function FieldHelp() {
  const bind = useTopLevelBind();
  const { elementType } = editingPanel.useElement();

  if (!bind || !String(elementType?.key || "").startsWith("e-aae-")) {
    return null;
  }

  const text = findDescription(elementType.controls, bind);
  if (!text) {
    return null;
  }

  return (
    <Tooltip
      title={<HelpText text={text} />}
      placement="top"
      describeChild
    >
      <IconButton
        size="tiny"
        aria-label={__("Help", "animation-addons-for-elementor")}
        data-aae-field-help={bind}
        sx={{ p: 0.25, color: "text.tertiary" }}
      >
        <SvgIcon viewBox="0 0 24 24" sx={{ fontSize: "1rem" }}>
          <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 1.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17Zm0 3.4a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2ZM11.25 11v6h1.5v-6h-1.5Z" />
        </SvgIcon>
      </IconButton>
    </Tooltip>
  );
}

export function registerFieldHelp() {
  // Optional nicety: an Elementor without this extension point gets no icon.
  if (typeof editingPanel.registerFieldIndicator !== "function") {
    return;
  }
  editingPanel.registerFieldIndicator({
    fieldType: "settings",
    id: "aae-field-help",
    priority: 20,
    indicator: FieldHelp,
  });
}
