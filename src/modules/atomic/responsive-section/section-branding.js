/* eslint-env browser */

/**
 * Section header branding (our logo).
 *
 * WHY this is global and not per-section: Elementor v4's <Section> renders its
 * body inside a <Collapse unmountOnExit>. A collapsed section's body is NOT in
 * the DOM, so any branding injected from inside the body (ResponsiveSection's
 * useEffect) only appears once the user expands that section — every other AAE
 * section header stays unbranded until opened.
 *
 * Fix: brand from OUTSIDE the body. A single MutationObserver watches the whole
 * editor panel and brands every AAE section header it can find — matched by the
 * header's label text against the known AAE section titles — regardless of
 * whether that section is expanded. Runs once per editor session.
 */

// The exact section titles AAE registers (must match the PHP set_label() text
// in inc/Atomic/<Feature>/Controls.php). Used to recognise our headers in the
// panel DOM. Kept here as the single source of truth for branding.
const AAE_SECTION_LABELS = new Set([
	'Animation',
	'Parallax Effect',
	'Text Animation',
	'Image Animation',
	'Image Reveal on Hover',
	'Cursor Hover Effect',
	'Mouse Move Effect',
	'Advance Tooltip',
	'Tilt',
	'ScrollTo',
	'Sticky/Pin Element',
	'Horizontal Scroll',
	'Custom CSS',
	'Background Video',
	'Image Overlay',
	'Liquid Glass',
	// Style-tab section (inc/Atomic/Mask/), not a ResponsiveSection like the
	// rest of this list — branding matches on the header LABEL, so where the
	// section comes from makes no difference.
	'Mask',
	'Wrapper Link',
	'Nested Slider',
	'Popup',
]);

/* AAE sections that live in the STYLE tab. Everything else in AAE_SECTION_LABELS
 * is registered in the General tab.
 *
 * Needed because branding matches on the header's TEXT, and Elementor ships its
 * own "Custom CSS" section in the Style tab. Sharing the name meant our logo
 * was painted onto Elementor's section (its own upgrade promo), which
 * looked like we had taken over their control. Outside the Style tab nothing
 * changes. */
const AAE_STYLE_TAB_LABELS = new Set([
	'Mask',
]);

/** The panel a header sits in: 'style', 'settings', 'interactions', or ''. */
function tabOf(el) {
	const panel = el.closest('[role="tabpanel"]');
	const id = panel ? panel.id || '' : '';
	const match = /-([a-z]+)$/.exec(id);

	return match ? match[1] : '';
}

let started = false;

/** Brand one section-header label element (idempotent via data flag). */
function brandLabel(labelEl) {
	if (!labelEl || labelEl.dataset.aaeBranded) return;

	const text = (labelEl.textContent || '').trim();
	if (!AAE_SECTION_LABELS.has(text)) return;

	// Same name, different owner: only OUR Style-tab sections are branded there.
	if ('style' === tabOf(labelEl) && !AAE_STYLE_TAB_LABELS.has(text)) return;

	labelEl.dataset.aaeBranded = '1';

	// Prepend the wcf-logo icon. Make the label a flex row so the logo and
	// the section name sit vertically centred next to each other. The section
	// name is nudged down 0.5px to optically align with the logo.
	const nameSpan = document.createElement('span');
	nameSpan.style.cssText = 'transform: translateY(0.5px);';
	while (labelEl.firstChild) {
		nameSpan.appendChild(labelEl.firstChild);
	}
	labelEl.appendChild(nameSpan);

	labelEl.style.display = 'inline-flex';
	labelEl.style.alignItems = 'center';
	const logoIcon = document.createElement('i');
	logoIcon.className = 'wcf-logo';
	logoIcon.style.cssText = 'margin-right: 4px; display: inline-flex; align-items: center;';
	labelEl.insertBefore(logoIcon, labelEl.firstChild);
}

let scanRafId = null;
let isBranding = false;

/** Scan the document for unbranded AAE section header labels and brand them. */
function scan() {
	// Section titles render via MUI ListItemText `secondary`, surfaced as
	// .MuiListItemText-secondary. Fall back to any Typography root for safety.
	const root = document.getElementById('elementor-panel') || document;
	const labels = root.querySelectorAll(
		'.MuiListItemText-secondary:not([data-aae-branded]), .MuiListItemText-root .MuiTypography-root:not([data-aae-branded])'
	);
	labels.forEach(brandLabel);
}

function scheduleScan() {
	if (isBranding || scanRafId) return;
	scanRafId = requestAnimationFrame(() => {
		scanRafId = null;
		isBranding = true;
		try {
			scan();
		} finally {
			isBranding = false;
		}
	});
}

/**
 * Start the global branding observer. Idempotent — safe to call from every
 * registerResponsiveSection(); only the first call wires anything up.
 */
export function startSectionBranding() {
	if (started) return;
	started = true;

	const run = () => {
		scheduleScan();
		const target = document.getElementById('elementor-panel') || document.body;
		const observer = new MutationObserver((mutations) => {
			if (isBranding) return;
			const relevant = mutations.some((m) => {
				if (m.type !== 'childList') return false;
				const nodes = [...m.addedNodes];
				return nodes.some((n) => n.nodeType === 1 && (
					n.classList?.contains('MuiListItemText-root') ||
					(n.querySelector && n.querySelector('.MuiListItemText-secondary, .MuiTypography-root'))
				));
			});
			if (relevant) {
				scheduleScan();
			}
		});
		observer.observe(target, { childList: true, subtree: true });
	};

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', run, { once: true });
	} else {
		run();
	}
}
