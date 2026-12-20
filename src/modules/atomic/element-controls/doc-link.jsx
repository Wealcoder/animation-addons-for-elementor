/* eslint-env browser */

/**
 * "Need help? Read the guide" — one line at the bottom of the V4 editing panel,
 * linking to the documentation of the selected AAE widget.
 *
 * The addresses come from the widget registry (`doc_url`) through
 * `Atomic::get_doc_urls()`, so the dashboard card and the editor always point
 * at the same page. A widget without a guide shows nothing.
 *
 * It is a plain link: nothing is requested until the builder clicks it.
 */

// Classic JSX transform — React must be in scope.
// eslint-disable-next-line no-unused-vars
import * as React from "react";
import { __ } from "@wordpress/i18n";
import * as editingPanel from "@elementor/editor-editing-panel";
import { Link, Stack, Typography } from "@elementor/ui";

function DocLink() {
  const { elementType } = editingPanel.useElement();
  const url = window.aaeAtomicBridge?.doc_urls?.[elementType?.key];

  if (!url) {
    return null;
  }

  return (
    // Elementor offers one slot in this panel, above the title. The panel is a
    // flex column, so `order` is what puts the line at the bottom.
    <Stack
      direction="row"
      sx={{
        order: 1,
        flexShrink: 0,
        gap: 0.5,
        justifyContent: "center",
        px: 2,
        py: 1.25,
        borderTop: "1px solid",
        borderColor: "divider",
      }}
    >
      <Typography variant="caption" color="text.secondary">
        {__("Need help?", "animation-addons-for-elementor")}
      </Typography>
      <Link
        variant="caption"
        color="info.main"
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        data-aae-doc-link=""
      >
        {__("Read the guide", "animation-addons-for-elementor")}
      </Link>
    </Stack>
  );
}

export function registerDocLink() {
  // Optional nicety: an Elementor without this slot gets no link.
  if (typeof editingPanel.injectIntoPanelHeaderTop !== "function") {
    return;
  }
  editingPanel.injectIntoPanelHeaderTop({ id: "aae-doc-link", component: DocLink });
}
