# Animation Addons for Elementor — Project Memory

This file is the project's working memory for AI assistants and new
contributors. It describes the architecture, the file map, and the exact
steps for the common task: **adding a new animation effect to atomic
widgets**.

If you only read one section, read [Adding a new effect](#adding-a-new-effect).

---

## What this plugin does

Animation Addons (AAE) extends Elementor with scroll/hover/click animations.
The codebase has two parallel implementations:

| Era | Where | Status |
|---|---|---|
| **V3 (legacy)** | `inc/extensions/`, `src/js/` (root) | Maintenance — not extended |
| **V4 (atomic)** | `inc/Atomic/`, `src/modules/atomic/` | Active development |

The V4 path targets Elementor's **Atomic Widgets** (Elementor 4.x):
`e-heading`, `e-paragraph`, `e-button`, `e-image`, `e-svg`, `e-flexbox`,
`e-div-block`, `e-grid`. Atomic widgets have a different controls API and
render pipeline than the V3 `Element_Base` widgets, so the two systems
do not share code.

This document covers the **V4 atomic side only**.

---

## High-level architecture (V4 atomic)

Four cooperating layers:

```
┌────────────────────────────────────────────────────────────────┐
│ 1. SCHEMA           inc/Atomic/.../Schema.php                  │
│    Registers top-level scalar props on atomic widgets via     │
│    elementor/atomic-widgets/props-schema filter.              │
├────────────────────────────────────────────────────────────────┤
│ 2. CONTROLS         inc/Atomic/.../Controls.php                │
│    Builds the panel sections (Section::make()->set_items()).  │
│    Hooks elementor/atomic-widgets/controls.                   │
├────────────────────────────────────────────────────────────────┤
│ 3. RENDER           inc/Atomic/.../Render.php                  │
│    Splices data-aae-* attrs into the rendered widget HTML     │
│    via elementor/widget/render_content. Decides which JS      │
│    bundle to enqueue based on actually-applied settings.      │
├────────────────────────────────────────────────────────────────┤
│ 4. RUNTIME          src/modules/atomic/common.js + effects/   │
│    Browser-side. common.js is the always-loaded core          │
│    (window.AAERegistry). Each effect file in effects/         │
│    self-registers a Kind that the dispatcher binds to         │
│    matching DOM elements.                                     │
└────────────────────────────────────────────────────────────────┘

editor-bridge (separate)    src/modules/atomic/editor-bridge.js
  Mirrors panel settings → preview iframe DOM live, injects
  the "Play Now" button, handles responsive panel UX.
```

### On-demand asset loading

Elementor's atomic widgets do **not** support setting-level conditional
script loading (V3's `assets => scripts` array is broken for them).
We replicate the V3 pattern ourselves:

1. `Assets::register()` registers all JS handles on `wp_enqueue_scripts`
   but does **not** enqueue them.
2. When `Render.php::inject_into_html()` actually adds animation attrs,
   it calls `wp_enqueue_script( 'aae-effect-foo' )`.
3. Effect bundles declare `aae-atomic-common` as a dependency, so the
   core runtime gets pulled in automatically.
4. Editor preview iframe (`elementor/preview/enqueue_scripts`) blanket-
   enqueues everything because the user can toggle effects live.

Net effect: a page with no AAE animations loads zero AAE JavaScript.

---

## File map

```
inc/Atomic/                              PHP (server-side)
├── Bootstrap.php                        Boot — registers all the *.php below
├── Assets.php                           Script registration + on-demand enqueue
└── TextAnimation/
    ├── Schema.php                       Props for both Text and Regular animation
    ├── Controls.php                     Panel sections for both
    └── Render.php                       Data-attr splicing for both

src/modules/atomic/                      JS (browser-side)
├── common.js                            Core runtime — exposes window.AAERegistry
├── presets.js                           Regular-animation GSAP fromTo presets
├── effects/
│   └── animation.js                     Text + Regular animation kind, self-registers
├── editor-bridge.js                     Editor entry — bootstraps the modules below
└── editor-bridge/                       Editor implementation (one module each)
    ├── disposables.js                   Listener teardown registry
    ├── helpers.js                       getPreviewWindow, getSelectedContainer, unwrap
    ├── features.js                      FEATURES table — single source of truth
    ├── responsive-config.js             Breakpoint + responsive metadata
    ├── panel-rows.js                    DOM row utilities (rowFromLabel, isSelectRow…)
    ├── settings-bridge.js               applySettingsToDom, replayInPreview
    ├── live-bridge.js                   Selection + change-event subscription
    ├── preview-pipe.js                  Forward elementor/element/render to runtime
    ├── play-button.js                   "Play Animation" row → "Play Now" button
    ├── responsive-visibility.js         Show/hide rows per device, strip label suffixes
    ├── responsive-placeholders.js       Inherit hints in inputs + selects
    ├── float-step-fix.js                MUI Number_Control step="any" override
    └── responsive-bridge.js             Orchestrates the three responsive modules
```

---

## The Kind interface

Every animation effect plugs into the runtime via this contract:

```js
window.AAERegistry.register({
  name:      'text',                       // unique id, logs only
  selector:  '[data-aae-text-anim]',       // querySelector for matching nodes
  boundFlag: 'aae-text-anim-bound',        // class added to prevent double-bind
  playedKey: '__aaeTextPlayed',            // property on el that caches the tween
  read:  (el) => config | null,            // null = effect off on this element
  play:  (el, config) => void,             // run the GSAP tween
  bind:  (el, config) => void,             // wire trigger → play
});
```

The dispatcher (`common.js`) walks `KINDS` on every scan/rebind/replay,
so kinds added later still work on already-rendered elements (registry
triggers a microtask rescan).

The matching editor-side contract is in `editor-bridge/features.js`:

```js
{
  name:              'text-animation',
  widgetTypes:       ['e-heading', 'e-paragraph'],
  enableSetting:     'aae_text_effect',
  autoReplaySetting: 'aae_text_enable_editor',  // optional Boolean
  attrMap: {
    aae_text_effect:  'data-aae-text-anim',
    aae_text_trigger: 'data-aae-text-trigger',
    // … one per setting that should mirror to a data-attr
  },
  findTarget: (doc, id) => doc.querySelector(`[data-interaction-id="${id}"]`),
}
```

---

## Adding a new effect

Concrete walkthrough: porting a **Tilt** effect.

### 1. Schema (PHP)

Edit `inc/Atomic/TextAnimation/Schema.php` (or create a sibling like
`inc/Atomic/Tilt/Schema.php` if the effect is large enough to warrant its
own namespace):

```php
const TILT_ENABLE     = 'aae_tilt_enable';
const TILT_MAX_TILT   = 'aae_tilt_max';
const TILT_PERSPECTIVE = 'aae_tilt_perspective';
const TILT_SCALE      = 'aae_tilt_scale';
const TILT_SPEED      = 'aae_tilt_speed';
```

In `add_animation_props()`:

```php
$schema[ self::TILT_ENABLE ] = Boolean_Prop_Type::make()->default( false );
$tilt_active = $this->dep_eq( self::TILT_ENABLE, true );

$schema[ self::TILT_MAX_TILT ] = Number_Prop_Type::make()
    ->default( 20 )
    ->set_dependencies( $tilt_active );
// … rest
```

### 2. Controls (PHP)

Edit `inc/Atomic/TextAnimation/Controls.php`. Either add a new section
method (`build_tilt_section()`) and call it from `inject_controls()`, or
extend an existing section if the effect belongs there:

```php
private function build_tilt_section(): Section {
    return Section::make()
        ->set_label( __( 'Tilt', self::TD ) )
        ->set_items( [
            Switch_Control::bind_to( Schema::TILT_ENABLE )
                ->set_label( __( 'Enable', self::TD ) ),
            Number_Control::bind_to( Schema::TILT_MAX_TILT )
                ->set_label( __( 'Max Tilt (deg)', self::TD ) ),
            // …
        ] );
}
```

Then in `inject_controls()`:

```php
if ( in_array( $type, [ 'e-flexbox', 'e-div-block', 'e-grid' ], true ) ) {
    $controls[] = $this->build_tilt_section();
}
```

### 3. Render (PHP)

Edit `inc/Atomic/TextAnimation/Render.php`. Add a `build_tilt_attrs()`
method and call it from `inject_into_html()`:

```php
$is_tilt = in_array( $type, [ 'e-flexbox', 'e-div-block', 'e-grid' ], true );
if ( $is_tilt ) {
    $attrs = array_merge( $attrs, $this->build_tilt_attrs( $settings ) );
}
```

In `inject_into_html()`, when `$attrs` is non-empty, also enqueue the
effect's bundle:

```php
if ( ! is_admin() && ! empty( $tilt_attrs ) ) {
    wp_enqueue_script( 'aae-effect-tilt' );
}
```

### 4. Effect bundle (JS)

Create `src/modules/atomic/effects/tilt.js`:

```js
import { getGsap } from '../common';

function readTilt(el) {
  if (el.dataset.aaeTiltEnable !== 'true') return null;
  return {
    max:         parseFloat(el.dataset.aaeTiltMax)         || 20,
    perspective: parseFloat(el.dataset.aaeTiltPerspective) || 1000,
    scale:       parseFloat(el.dataset.aaeTiltScale)       || 1,
    speed:       parseFloat(el.dataset.aaeTiltSpeed)       || 300,
  };
}

function playTilt(/* el, config */) {
  // No-op: tilt is hover-driven, not a tween. bindTilt() does the work.
}

function bindTilt(el, config) {
  // mousemove handler that applies transform to el. See V3 tilt.js for
  // port reference: animation-addons-for-elementor-pro/src/js/tilt.js
}

function registerWhenReady() {
  if (!window.AAERegistry) {
    Promise.resolve().then(registerWhenReady);
    return;
  }
  window.AAERegistry.register({
    name:      'tilt',
    selector:  '[data-aae-tilt-enable="true"]',
    boundFlag: 'aae-tilt-bound',
    playedKey: '__aaeTiltBound',
    read:      readTilt,
    play:      playTilt,
    bind:      bindTilt,
  });
}
registerWhenReady();
```

### 5. Webpack entry

Edit `webpack.config.js`:

```js
"modules/atomic/effects/tilt": "./src/modules/atomic/effects/tilt.js",
```

### 6. PHP bundle registration

Edit `inc/Atomic/Assets.php`, append to `EFFECT_BUNDLES`:

```php
const EFFECT_BUNDLES = [
    'aae-effect-animation' => 'effects/animation.js',
    'aae-effect-tilt'      => 'effects/tilt.js',
];
```

### 7. Editor-bridge feature entry

Edit `src/modules/atomic/editor-bridge/features.js`, push:

```js
{
  name: 'tilt',
  widgetTypes: ['e-flexbox', 'e-div-block', 'e-grid'],
  enableSetting: 'aae_tilt_enable',
  autoReplaySetting: null,
  attrMap: {
    aae_tilt_enable:     'data-aae-tilt-enable',
    aae_tilt_max:        'data-aae-tilt-max',
    aae_tilt_perspective:'data-aae-tilt-perspective',
    aae_tilt_scale:      'data-aae-tilt-scale',
    aae_tilt_speed:      'data-aae-tilt-speed',
  },
  findTarget: (doc, id) => doc.querySelector(`[data-id="${id}"]`),
},
```

### 8. Build & test

```bash
npm run build
```

Open Elementor editor, select a flexbox container, toggle the Tilt enable
switch. The `data-aae-tilt-*` attrs should appear on the preview node and
the effect should run.

---

## WordPress.org rule: nothing in free is locked (2026-12-19)

Guideline 5 of the plugin directory. The free plugin was closed over it once, so
check every new feature against these four lines:

- **Code that ships in free works in free.** No licence check, no count limit
  (slides, steps, rows), no PRO badge on it.
- **A Pro feature appears in free only as plain text or a "Get Pro" link.** Never
  a switch, gear, input or panel section that does nothing. `WidgetCard` draws
  "Get Pro" for an `is_pro` item; `lib/proAccess.js` (`canUseItem`,
  `hasUsableItem`) decides when a group switch or a tab may show at all.
- **V4 extensions: Schema always, Controls only with Pro.**
  `Atomic\Bootstrap::PRO_EXTENSIONS` registers the Schema whenever the extension
  is active, because Elementor erases a saved prop that no schema declares. A
  lapsed licence hides the panel, it never costs saved work.
  `Atomic_Admin::write_extension_option()` keeps the saved on/off state for the
  same reason.
- **An `is_pro => true` entry in `config.php` must have its code in Pro only.**

Removed for this: `Pro_Gate`, `Pro_Gated`, `Pro_Notice_Control`,
`ProNoticeControl.jsx`, `pro-upsell.js`, `class-blacklist.php`,
`class-blacklist-widget.php`, `class-pro-promotion.php`, `FREE_SLIDE_LIMIT`,
`badge_only`. Do not bring them back.

---

## Registering a new widget or extension — what must stay in sync

Read this **before** adding either. Registration is split across several
hand-maintained lists, and a widget/extension that is missing from one of them
does not error — it just becomes silently unreachable. Two real cases:
`aae-a-menu` shipped with a complete class, twig, CSS and JS but no dashboard
metadata, so it could never be enabled by anyone; the Template Library's only
`require` was never called, so its whole feature was dead code regardless of
any setting.

> Note: `get_available_widgets()`'s docblock points at a "HOW TO ADD A NEW
> ATOMIC WIDGET" block "above `register_widget_definitions()`". **That block
> does not exist** — this section is the actual checklist.

### A new atomic widget

All PHP below is `inc/AtomicWidgets/class-atomic.php` unless stated.

| # | Where | Purpose | Skip it and… |
|---|---|---|---|
| 1 | `inc/AtomicWidgets/Widgets/<Name>/` | class + twig + `assets/` | nothing to register |
| 2 | `get_available_widgets()` | `class` / `file` / `*_handle` / `*_path` / `has_script` | **never registers with Elementor** |
| 3 | `register_widget_definitions()` (`$widgets_registry`) | dashboard card metadata | **`is_widget_active()` can never return true → unreachable** |
| 4 | `WIDGET_PARENT_MAP` + `is_internal => true` | structural children of a composite widget | child gets its own card, or can never activate |
| 5 | `webpack.config.js` | JS/SCSS entry | asset 404s |

Lists 2 and 3 must agree. `assert_registry_integrity()` diffs them and
`error_log()`s drift — but **only under `WP_DEBUG`**, so it is silent in
production.

Three constants change the default behaviour; use the narrowest one:

- **`ALWAYS_ACTIVE_WIDGETS`** — force-registers regardless of the saved option.
  Only for slugs with **no** dashboard card (e.g. `aae-a-counter-number`).
  Putting a *carded* widget here makes its switch inert.
- **`PARKED_WIDGETS`** — class exists, card deliberately withheld. Keeps
  `assert_registry_integrity()` quiet. Remove the entry when you ship the card.
- **`FORMERLY_FORCED_WIDGETS`** — one-time upgrade path only; see
  `backfill_formerly_forced_widgets()`.

Client side, `src/modules/dashboard/lib/atomicWidgetService.js` filters the
payload *again* before rendering. A widget PHP happily sends can still be
invisible via `INTERNAL_WIDGET_SLUGS`, `DEMO_ONLY_SLUGS`, or the `-main`
regex — check there before concluding the PHP side is broken.

### A new atomic extension

1. Module under `inc/Atomic/<Feature>/` (free) or
   `animation-addons-for-elementor-pro/inc/AtomicV4/<Feature>/` (Pro).
2. Gate it: `Atomic::instance()->is_extension_active( '<slug>' )` in the owning
   `Bootstrap::init()` / `register_modules()`.
3. Add the `$this->extensions_registry` entry in **the free plugin** —
   the registry lives there even for Pro-only modules, and Pro reads it back
   through `is_extension_active()`.
4. Give that entry a **`usage_prop`** — the prop that proves the extension is
   in use on a page, or `false` if it is a site-level feature with no such
   thing. It is REQUIRED, and `verify-extension-usage.php` fails without it,
   because absent and `false` are indistinguishable at runtime and the first
   one means a permanent silent zero on the card. See
   [Extension usage counts](#extension-usage-counts--v4-atomic-only-2026-08-17).

Nothing verifies steps 2 and 3 against each other. Audit both directions with:

```bash
# slugs the code actually gates on
grep -rho "is_extension_active( *'[a-z0-9-]*'" \
  animation-addons-for-elementor{,-pro}/inc animation-addons-for-elementor{,-pro}/class-plugin.php \
  --include=*.php | sed "s/.*'\(.*\)'/\1/" | sort -u
# vs. the registry keys in class-atomic.php
```

### The four shared admin extensions (2026-08-03)

**Custom Fonts, Post Type Builder, Custom Icon, Code Snippet** now have a card
on **both** dashboards. They are not element extensions — they add wp-admin
screens whose OUTPUT both eras consume (a font uploaded there is offered by the
atomic Typography control; a post type built there is what an atomic Loop Grid
queries) — so gating them on the v3 list alone left a v4-only site with no way
to reach any of them. Same defect Dynamic Tags and Template Library had.

The slugs are IDENTICAL on both sides (`custom-fonts`, `custom-cpt`,
`custom-icon`, `code-snippet`) and listed once in
`Atomic::V3_ADMIN_EXTENSIONS`. Three places must agree:

| Where | What |
|---|---|
| `class-atomic.php::register_extension_definitions()` | the card |
| `class-plugin.php::register_extensions()` | the atomic OR-pass for fonts/cpt/icon |
| `class-plugin.php::include_files()` | the `$code_snippet_active` OR |

**Loading is an OR of the two toggles, deliberately.** Switching a card off in
v4 does not stop the feature if the v3 switch is still on. That is what keeps an
existing v3 site byte-identical, and it is the contract Dynamic Tags already
had — do not "fix" it into a single owner without deciding which dashboard wins.

**`default` is false, and the real answer is copied once.**
`backfill_v3_admin_extensions()` (marker `aae_atomic_v3_admin_backfill`, runs
straight after `migrate_newly_offered_extensions()`) writes v3's saved state
into the v4 option. Without it, the new card opens reading "off" on a site that
has been using custom fonts for a year — the "dashboard card can lie" failure
above — and the user's only recourse is to flip a switch that was already on.
Defaulting to `true` instead would have been worse: the migration would switch
four features on for everybody, including the people who turned them off.
Only ever switches ON, only what v3 already had on, and only once.

Two things to know before testing this:

- **Write the option in a DIFFERENT boot from the one that reports.**
  `include_files()` runs at `plugins_loaded`, so a write later in the same
  `wp eval-file` is invisible to it and the probe reads the PREVIOUS state.
  A combined write+assert reported "loaded with both toggles off" for a gate
  that was in fact correct, and cost a full false-alarm cycle.
- **Code Snippet's CPT is admin-only.** `CodeSnippet.php` (which registers
  `wcf-code-snippet`) is included under `is_admin()`; WP-CLI is not admin, so
  `post_type_exists()` is the wrong assertion there. Assert `class_exists()` on
  `CodeSnippetFrontend`/`CodeSnippetCompatibility` instead.

**Two PRO-owned cards joined them on 2026-09-21 — `custom-fields` and
`ai-connections`** (free 4.2.3: `config.php` + the atomic registry +
`V3_ADMIN_EXTENSIONS`). Same two-dashboard shape, same OR, but the gate lives
in PRO — `Fields\Bootstrap::enabled()` / `Platform\Bootstrap::enabled()`,
evaluated in Pro's `class-plugin.php` constructor at plugins_loaded 11 — and
`default` is TRUE (no v3 history to copy; the migration keeps the menus on
across the update). A free older than 4.2.3 has no card, so Pro fails OPEN
there. Off = no menu, no builder / MCP / OAuth / abilities; the
`aaeaddon_get_field()` family stays declared. Suites
`verify-admin-extension-cards.php` (39) / `.mjs` (22).

Note the wizard's **Basic** preset now pre-selects all four on a fresh install
(free + non-`animation` — see `lib/setupPresets.js`), which matches how
Template Library and Custom CSS already behave.

### Adding a new dashboard category

Two files, and the JS needs a rebuild:

- widgets → `CATEGORY_LABELS` **and** `CATEGORY_ORDER` in `atomicWidgetService.js`
- extensions → the same two in `atomicExtensionService.js`

Missing from `CATEGORY_LABELS`, the heading renders as the raw slug; missing
from `CATEGORY_ORDER`, the group falls to the end regardless of intent.

### Gotchas that have actually bitten

- **`'default' => true` does nothing for a widget.** `aae_atomic_widgets` is
  only ever written by the dashboard save handler — there is no seeder or
  first-run migration reading the key, so a new widget arrives **off** on
  existing sites. For **extensions** it does work:
  `migrate_newly_offered_extensions()` switches on newly-offered slugs
  (`LEGACY_OFFERED_EXTENSIONS` is the pre-marker baseline).
- **The dashboard card can lie.** `get_dashboard_config()` computes
  `is_active` from the raw saved option, *not* `is_widget_active()`. A
  force-active widget whose slug was never saved renders a card showing
  "off" while the widget is in fact registering.
- **Icon names are case-sensitive and must exist in the font.** The
  Capitalised `wcf-icon-Dynamic-Tags` / `wcf-icon-Template-library` style is
  what resolves; lower-case guesses like `wcf-icon-parallax` match nothing and
  render as empty circles. Verify with
  `grep -o '\.wcf-icon-<Name>:before{content:"[^"]*"}' assets/css/*.css`.
- **Changing these JS lists requires `npm run build`.** Pure PHP registry
  changes are data-driven and need no rebuild; anything touching
  `atomic*Service.js` does.
- **An effect that injects a floating element must mount it in a body-level
  `position: fixed` layer, never inside the widget's parent.** Image Hover
  shipped mounting its overlay in `el.parentElement`, absolutely positioned in
  that parent's frame, and it produced the classic "works in the editor,
  invisible on the front end" report (fixed 2026-08-02). Three separate
  failures, all from the same choice: an ancestor `overflow: hidden` clips an
  element that is *designed* to spill outside its widget (measured on fixture
  9852: overlay bottom 3541px vs container top 3549px — 100% hidden); a
  positioned ancestor is a stacking context, so the user's z-index can never
  lift the image above content outside that container; and offsets resolved
  against the parent's box land somewhere else in the editor, where Elementor
  adds its own wrappers. The pattern that works is
  `effects/image-hover/index.js` → `mountLayer()`: one `body > .aae-ih-layer`,
  sized 0×0, carrying **no** z-index/transform/filter/opacity (any of them
  would re-create the stacking context AND become a containing block for
  `position: fixed`), with every injected node positioned from
  `e.clientX/clientY` and tagged `data-aae-ih-owner="<interactionId>"` so an
  editor re-render's orphans can be swept. Covered by
  `E:\Local Testing\verify-image-hover{,-editor}.mjs`.

---

## The setup wizard — what a new install starts with (2026-08-02)

A fresh install activates **nothing**. `config.php` carries no
`is_active => true`, `aae_atomic_widgets` / `aae_atomic_extensions` are absent,
and the wizard is the only thing that writes them. The v3 step is gone from the
wizard entirely: new users are offered the atomic registry only
(`WizWidget.jsx` / `WizExtension.jsx` branch on `hasAtomic`, keeping the v3
list as a fallback for a site whose Elementor is too old for atomic — without
it that user reaches an empty step and finishes with nothing offered at all).

### The two presets

Step 1's radio (`WizardStart.jsx`, values `basic` / `advance`) seeds the widget
and extension steps through `lib/setupPresets.js` — **one module for both**, so
the rule cannot drift between them.

| | pre-selects | today |
|---|---|---|
| **Basic** (recommended) | free, non-`animation` | 25 / 33 widgets, 2 / 20 extensions |
| **Custom** (`advance`) | everything the licence can register | 33 / 33, 20 / 20 |

Three decisions behind that, each of which could reasonably have gone the other
way:

- **`badge_only` is gone (2026-12-19).** It marked items that ship free code but
  wore a PRO badge. WordPress.org Guideline 5 does not allow that: whatever the
  free plugin ships works in full, with no badge and no lock. See
  *WordPress.org rule: nothing in free is locked* below.
- **Custom never enables what the licence cannot register.** Its three branches
  mirror `activeAtomicFullWidgetFn` / `activeAtomicFullExtensionFn` exactly.
  `get_dashboard_config()` computes a card's `is_active` from the raw saved
  option rather than from `is_widget_active()`, so enabling a widget whose class
  does not exist paints an "on" card for something that can never render.
- **The `animation` category is excluded from Basic** even though it changes
  nothing today — every animation widget and extension in the registry is
  already Pro. It is there so a FREE animation item added later does not
  silently join the recommended set.

Seeding runs in the STEP components (`ShowWizAtomicWidgets` /
`ShowWizAtomicExtensions`), on a `useEffect` keyed to `setupType` — not inside
`setSetupType`, which carries an empty dependency array and so reads a
`mainState` frozen at first render. That is harmless for the v3 branches it
drives (they re-read the untouched `WCF_ADDONS_ADMIN` config) and would seed
the atomic steps from a stale snapshot.

### DANGER — a migration used to overrule the wizard seconds later

`migrate_newly_offered_extensions()` bails only while `aae_atomic_extensions`
is **absent** — "fresh install, the wizard decides". The wizard's own save is
what ends that. On the very next `admin_init` the option existed, the OFFERED
list did not, so it fell back to `LEGACY_OFFERED_EXTENSIONS` (a 13-slug
baseline) and treated every extension added since as newly-offered: **six Pro
extensions switched themselves back on immediately after the user picked
Basic** — 2 became 8, with no error and nothing in the UI to explain it.

`ajax_save_extension_settings()` now writes `aae_atomic_extensions_offered`
alongside the settings, which makes the key mean what its name says: the set
the user has actually been shown. The migration then correctly does nothing
until a future plugin update adds an extension neither the wizard nor a
dashboard save ever displayed.

**This class of bug is invisible from the wizard.** Assert the option AFTER a
second `admin_init`, never straight after the save.

### Testing it

`E:\Local Testing\verify-wizard-setup-presets.mjs` (16 checks) drives both
modes and audits every card against the registry's own
`is_pro`/`category` read out of `WCF_ADDONS_ADMIN.addons_config` —
**never a hand-written slug list**, which would go stale the moment a widget is
added and then pass by not knowing about it.

Two things that will bite:

- **The site must be in a fresh-install state** or the step opens with the
  saved option instead of the preset. `scratchpad/fresh-install-state.php`
  does `snapshot` / `clean` / `restore`, and REFUSES to clean without a
  readable snapshot on disk — see the `set-v3-state.php` incident in the cache
  section for why that guard exists.
- **Walking the wizard to the end completes it** (`wcf_addons_setup_wizard`
  becomes `complete`) and the page then redirects, so the next run finds no
  wizard. Re-clean between runs. The footer button is **"Continue"**, not
  "Next", and `hasText: /^Continue$/` does not match it — the button's text
  node carries whitespace. Use `getByRole('button', { name: /^continue$/i })`.
- Per-widget switches carry **no id**; `WidgetCard` puts the slug on its ROOT
  `div` (`id={slug}`) with the switch inside. The category "Enable All"
  switches are the ones with an id, and they cannot collide.

### What a fresh install does NOT control

`maybe_enable_used_v3_widgets()` still runs, and on a site that already has v3
content it enables exactly the slugs that content references — the dev site
lands on 36. That is the documented data-loss guard, not the wizard leaking:
a genuinely new install has no v3 content, so it enables nothing.

---

## Which ERA the dashboard offers — V3 / V4 tab visibility (2026-08-17)

A site that only uses one of the two eras is shown only that one. A new user
landing on a 102-widget V3 list has no idea what they are looking at, and a
long-time V3 user does not want an Atomic tab they will never open — the two
tabs were the confusion, not the cure.

One module owns every rule: `src/modules/dashboard/lib/systemVisibility.js`,
consumed by `pages/Widgets.jsx`, `pages/Extensions.jsx` and
`config/nav/main-nav.jsx`. Do not re-derive any of this at a call site.

> **The menu item is LABELLED "Settings"** (2026-08-17), matching the heading
> that screen's own sidebar always carried. Everything else still says
> `animation-settings` — the route, the `tab=` value, the payload key, the PHP
> class, and every reference in this file. Grep for the route, not the label.

> **The Settings menu item is UNCONDITIONAL** (2026-09-06). It used to be
> gated on `SHOW_ANIMATION_SETTINGS` (`!V3_HAS_ACTIVE`) and now sits in the
> sidebar slot "Free vs Pro" held. See *Free vs Pro retired* below. Only the
> Widgets/Extensions tabs are decided by `systemVisibility.js`.

| V3 toggles | v3 content | V4 active | Widgets + Extensions |
|---|---|---|---|
| on | — | yes | both tabs |
| on | — | no | V3 only, **no switcher** |
| off | no | yes | V4 only, **no switcher** |
| off | no | no | **V4 only**, no switcher |
| off | **yes** | yes | both tabs |
| off | **yes** | no | V3 only, no switcher |
| atomic registry absent | | | V3 only, no switcher |

**"V3 present" is two signals ORed, and the second one is the important one:**

```
V3_PRESENT = V3_HAS_ACTIVE || V3_IN_USE
```

- `V3_HAS_ACTIVE` — widgets **OR** extensions switched on. Reading only the
  widget count is the easy way to get this wrong; a site running nothing but
  the GSAP extensions is a real shape.
- `V3_IN_USE` — the site's CONTENT uses v3 widgets, whatever the toggles say
  (`Animation_Settings::has_v3_usage()`, shipped as `v3_in_use` in the
  dashboard payload). **The count alone is the wrong question:** a site can
  hold 34 pages built from `wcf--*` widgets while `wcf_save_widgets` is empty —
  that is exactly the shape `maybe_enable_used_v3_widgets()` exists to heal,
  and it deliberately bails once the option has been written by hand. Deciding
  "V4-only site" from the count would hide V3 from the one person who needs it
  most: their pages are already rendering nothing, and the screen that could
  switch the widgets back on would be gone too. Same ratchet as `legacy_v3`
  (Rule 5) — evidence of v3 only ever turns V3 back ON.

Read it as `!!payload.v3_in_use`, never `=== true`: `wp_localize_script`
stringifies scalars, so the PHP boolean arrives as `"1"` / `""` and an identity
check is false on both — failing in the silent direction, with the ratchet
simply never firing.

### DANGER — `aae_v3_usage` cached for an hour and NOTHING cleared it

`has_v3_usage()` writes a one-hour transient and, until 2026-08-17, no code
path ever deleted it. Survivable while it only fed background ratchets on
`admin_init`; not survivable now that it also decides whether the dashboard
offers V3 at all. **Importing a page built from `wcf--*` widgets left the
dashboard insisting this was a V4-only site for up to an hour** — the imported
pages rendering nothing (the widgets are unregistered), the V3 tab gone, and
the screen that fixes it off the menu. That hour is precisely the window in
which someone imports a demo and checks whether it worked, so the bug's whole
lifetime is spent looking like "the feature is broken".

`maybe_invalidate_v3_usage()` on `save_post` closes it, and **only busts the
NEGATIVE**:

| cached | on save | why |
|---|---|---|
| `'0'` | deleted | a save could make it `'1'` |
| `'1'` | kept | v3 is already known and the ratchet never turns itself off |
| absent | nothing | nothing to delete |

That guard is what makes it safe on a hook as hot as `save_post`: after the
first bust every later call is a single `get_transient()` read. Revisions,
autosaves and `auto-draft` are skipped. It is deliberately **not** the
`updated_post_meta` / `added_post_meta` pair — those fire many times per save
and are what got the Loop Grid count cache deleted.

Test: `E:\Local Testing\verify-v3-usage-invalidation.php` (9 checks). It runs in
CLI on purpose: `admin_init` never fires there, so
`maybe_enable_used_v3_widgets()` cannot see the fixture page and write
`wcf_save_widgets` on the real site between insert and cleanup. It snapshots and
restores both the transient and that option, including the "was absent" case —
writing an empty `wcf_save_widgets` is how `set-v3-state.php` destroyed a site's
v3 enablement.

Four decisions worth not re-litigating:

- **The switcher disappears when one era is on offer.** A tab strip with one
  tab is the confusion restated, not removed.
- **Both-off resolves to V4**, the one asymmetric row. That is a fresh install
  (config.php ships no `is_active => true` and neither atomic option exists
  until the wizard writes one), and a brand new user is exactly who this
  feature is for — the wizard already offers them the atomic registry only.
- **It is a SNAPSHOT of the saved state, never live reducer state.** Every
  value is read once at module load from the `WCF_ADDONS_ADMIN` payload PHP
  shipped with the page. Reading `app.context.jsx` instead would make the tab
  the user is standing on vanish the moment they toggled the last widget off —
  mid-gesture, before they had saved anything. The new layout appears on the
  next page load, which is when the saved state is what the booleans claim.
- **Hiding is never a one-way door.** An explicit `?system=v3` / `?system=atomic`
  REVEALS its tab whatever the rules say (`resolveSystems()`), and
  `?tab=animation-settings` still routes — the menu item is hidden, the screen
  is not. **Do not delete that route thinking the screen is unreachable.**

### The links on the V4 tab row

They sit right-aligned on the Widgets/Extensions tab row, **V4 view only**, all
low emphasis (12px muted text, dotted underline, no button). They do different
jobs and must not be conflated:

| Link | Component | Does |
|---|---|---|
| **Legacy (V3)** | `LegacyRevealLink.jsx` | reveals + selects the hidden V3 list |
| **Back to V3** | `BackToV3Link.jsx` | switches the atomic set OFF |
| ~~**Settings**~~ | `SettingsQuickLink.jsx` | **removed 2026-09-06** — see below |

### The Legacy (V3) reveal link

`?system=v3` only helps someone who already knows it exists. The discoverable
version is a **"Legacy (V3)" link** (`components/shared/LegacyRevealLink.jsx`)
that reveals and selects the V3 tab.

- **It lives on the V4 view**, right-aligned on the tab row — that is where
  someone is standing when they cannot find V3.
- **Only while V3 is hidden** (`isAtomic && !v3TabVisible`). Once the tab is on
  screen the link has nothing left to do and disappears.
- **It rewrites the URL to `system=v3`** as well as setting state, so a reload
  does not silently undo the reveal.
- **Deliberately LOW EMPHASIS** — 12px muted text, dotted underline, no button,
  no card. Styled up it would re-advertise the era this site has already moved
  off, which is the opposite of why the tab was hidden.

**It does NOT open the Settings screen.** It shipped that way for one revision,
labelled "Legacy settings", and was wrong twice over: `?tab=animation-settings`
is the **V4** settings home (Preloader, Cursor, Performance, Library — it merely
also carries the `legacy_v3` switch), and what someone hunting for their old
widgets wants is the V3 list, not a settings page. Do not re-point it there.

### The Settings shortcut — REMOVED 2026-09-06

`SettingsQuickLink.jsx` was right-aligned on both the Widgets and the
Extensions V4 tab rows. It is mounted nowhere now; the component file stays on
disk, unused.

It existed for two reasons, and the second was the load-bearing one:

- It is the natural next stop after switching atomic widgets on — the site-wide
  V4 chrome, Performance and GSAP Library all live there.
- It was the **only** in-dashboard route to that screen on a site with v3
  switches ON, where the menu item was hidden.

The second reason died when Settings became an unconditional menu item (it took
the Free vs Pro slot — see *Free vs Pro retired* below). A shortcut to a
permanent menu item one row above it is noise on a row that already carries
Legacy (V3), Back to V3 and the usage scan. The first reason alone did not pay
for the fourth link, which is why the component is kept rather than deleted:
if that row ever gets quieter it is the obvious thing to bring back.

> The gap it used to plug is genuinely closed, not merely relocated. The worst
> case was a site with v3 switches on **and no V4 tab at all** (every atomic
> widget and extension off) — no V4 view to hang the shortcut on, no menu item,
> so the screen was `?tab=animation-settings`-only there. That site now has the
> menu item like every other.

`ATOMIC_AVAILABLE` is its own gate: `class-atomic.php::init_hooks()` bails on
`meets_requirements()`, so on Elementor <4 BOTH atomic keys are absent from the
payload and the V4 tab must never appear however the V3 counts read — an empty
tab is worse than no tab.

`data-aae-system` on each page's root carries the resolved era. With the
switcher hidden nothing else in the markup says which list rendered, and "the
right list rendered" is the assertion that matters — tab presence alone cannot
tell "V3 only" from "V4 only".

### Free vs Pro retired — Settings took the slot (2026-09-06)

`?tab=free-pro` no longer has a screen. Settings sits in its sidebar slot, and
the retired tab resolves to `animation-settings`.

Two things bought at once: the comparison table was a marketing page taking a
permanent seat in an admin nav, and Settings — which holds the `legacy_v3`
switch, Performance and the GSAP Library — had no seat at all on a site with v3
switches on. Swapping them fixes both without growing the menu.

**Retired ≠ moved, and the two get different treatment.** Three tabs have now
left the sidebar and only this one behaves this way:

| tab | screen | `?tab=` | why |
|---|---|---|---|
| `performance` | moved INTO Settings as a tab | own `case`, renders `Performance` | the screen still exists; the URL still names something real |
| `integrations` | moved INTO Settings as a tab | own `case`, renders `Integrations` | same |
| `free-pro` | **retired** | resolved to `animation-settings` **and rewritten** | there is no comparison screen left to name |

`LEGACY_TAB_ALIASES` in `config/showFullContent.jsx` is the single place that
decides it. Two consumers read it and neither re-derives it:

- `ShowContent` switches on `resolveTabKey(item.tabKey)`, so the right screen
  renders whatever put the value in state.
- `MainLayout`'s mount effect resolves the URL's `tab` and, when it changed,
  `history.replaceState`s the new value in. **That rewrite is about the
  sidebar, not the screen:** `MainNav` marks the active item by comparing
  `?tab=` against each item's `path`, and a retired value matches nothing —
  without it the correct screen renders under a menu with no item selected.

`pages/FreePro.jsx` and `components/freePro/ComparisonTable.jsx` are still on
disk, unrouted. Deleting them buys nothing and the table is the kind of thing
that comes back.

### Turning ALL v3 widgets off asks first

`DisableAllV3Dialog.jsx`, wired into the master **Enable All** switch on the V3
view of both top bars (`WidgetTopBar` / `ExtensionTopBar`). Off direction only —
switching things ON needs no ceremony, and the atomic lists are never gated.

This is not politeness. Turning the master switch off unregisters the widgets,
and **an unregistered widget renders nothing** — no error, no notice, not even
a wrapper — so pages built from them go blank with nothing to explain it. It is
the one dashboard action that can destroy a live page's output in one click, and
`maybe_enable_used_v3_widgets()` will NOT heal it (that only helps a site whose
option was never written; an explicit all-off is a written choice).

The copy names the consequence rather than the action, and differs by kind: an
unregistered WIDGET empties the page, an extension merely stops its saved
effects running. When `V3_IN_USE` it adds the line that makes it concrete —
"This site has pages that use V3 widgets right now."

`ui/button.jsx` has no `destructive` variant and this was not the place to add
one — a shared variant is a design-system decision, not a side effect of one
dialog — so the red is inline.

### Widget usage counts (2026-08-17)

"How many pages is this widget on?" — a **Usage** button on the Widgets tab row
next to the Settings link, and a low-emphasis count on each card once it has run.

| | |
|---|---|
| UI | `shared/UsageScanButton.jsx`, the `usage` prop on `WidgetCard` — **FREE** |
| Scan + AJAX | `pro/inc/Usage/class-widget-usage.php` — **PRO** |
| Payload seam | `apply_filters('aae/usage/dashboard_payload', array())` in free's `inc/admin/dashboard.php` |

Same split, and the same reason, as Performance: free ships the screen, Pro
ships what is behind it. With Pro absent the payload is `[]`, `USAGE_AVAILABLE`
is false and the button becomes an upsell instead of firing a request at an
endpoint nobody registered. Pro-only is safe here specifically because nothing
DEPENDS on the count — a lapsed licence loses a number and breaks no page.

**Two things the scan must get right, both silent when wrong:**

1. **`elType` counts as well as `widgetType`.** Measured: `e-aae-a-advanced-heading`
   saves as a `widgetType`, but `e-aae-a-slider`, `e-aae-a-counter`, `e-aae-a-btn`
   and every offcanvas part save as their own `elType` — atomic container-style
   elements are not "widgets" in the data at all. Match `widgetType` alone and
   they all report 0, which reads as "safe to switch off".
2. **DISTINCT per post**, because the answer is a PAGE count. One heading used
   267 times across the site must not make one page count 267.

The v3 side goes through `Animation_Settings::widget_name_to_slug_map()` (made
public for exactly this) — `wcf--title` lives under `animated-title`, so
trimming the prefix silently misses a third of the catalogue.

**On demand, and NOT cached — in either direction.** The server stores nothing
and the client memoises nothing. This is the number someone consults before
switching a widget off, and a stale one is worse than none; the button IS the
freshness guarantee, so pressing it again genuinely re-asks. Equally it must
never run on page load: it walks every `_elementor_data` row on the site.

**The Used tab** appears in the category strip only after a scan and lists the
widgets with a count above zero. It renders **no group Enable All** — that
switch acts on the whole category, not on the cards a filtered view is showing,
and offering it above four used widgets where it would quietly switch on the
other thirty is a control that lies about its own scope. If a rescan empties the
tab, the screen falls back to All rather than leaving someone on a blank filter.

`shared/WidgetCategoryGrid.jsx` exists because ShowWidgets and ShowAtomicWidgets
each carried the category-heading-plus-card-grid markup TWICE already; the Used
tab would have made six copies across the two files. One pre-existing asymmetry
was preserved rather than quietly fixed while extracting it: `settingOpen` is
passed on the All tab and not on the per-category tabs.

Tests: `E:\Local Testing\verify-widget-usage.php` (22 checks). Beyond the
counting rules it drives the AJAX handler for real — bad nonce, subscriber with
a VALID nonce, admin with a valid nonce — because a `current_user_can()` whose
result is discarded greps identically to one that is honoured. Two CLI traps it
documents: `wp_die()` uses `wp_die_handler`, not the AJAX one, unless
`DOING_AJAX` is defined (WP-CLI's handler EXITS, killing the suite mid-run with
a bare `-1`), and `get_current_user_id()` is 0 under WP-CLI, so using it for the
positive case tests a logged-out visitor and reports the endpoint as broken.

### Extension usage counts — V4 atomic only (2026-08-17)

Same button, same scan, same cards, on the Extensions screen's **V4 view**.
`Extensions.jsx` holds the state; `ShowAtomicExtensions` was collapsed onto
`shared/WidgetCategoryGrid` in the process, so its two hand-copied card grids
became one and the Used tab came with it.

**A widget writes its own name into `_elementor_data`; an extension writes
nothing.** All it leaves is a prop inside some OTHER element's settings, so the
signal has to be declared. It is declared in `class-atomic.php`'s
`extensions_registry`, as `'usage_prop' => array( <prop>|<prop[]>, <kind> )` —
read `get_extension_usage_props()`'s docblock before adding one.

Three reasons it cannot be derived, all measured:

| | |
|---|---|
| slug ≠ prefix | `parallax` → `aae_plx_`, `image-hover` → `aae_ih_`, `regular-animation` → `aae_anim_`, Pro's `popup` → `aae_v4_popup_` |
| constant name varies | `ENABLE`, `PARALLAX_ENABLE`, `IH_ENABLE`, `STICKY_ENABLE`, `TOOLTIP_ENABLE` — and Regular/Text Animation have no enable prop at all, only an interactions list |
| folder ≠ extension | `inc/Atomic/` also holds widget support modules. `aae_ns_*` (Nested Slider) is on 20 posts here and is not an extension; only registry slugs count |

**`usage_prop` is REQUIRED on every entry, `false` for the seven site-level
features** (Custom Fonts, Post Type Builder, Custom Icon, Code Snippet,
Template Library, Dynamic Tags, Create User). Absent would mean both "not
countable" and "someone forgot", and the second fails as a permanent silent
zero. `verify-extension-usage.php` refuses an entry without the key, and also
checks every declared prop still exists in a `Schema.php` — which is what
catches a rename.

**Present ≠ enabled.** Switching a panel section off leaves the prop behind:
`aae_bgv_enable` and `aae_v4_popup_enabled` each appear on this dev site with
`"value":false` as often as with `true`. `boolean` therefore tests the value.
`filled` (interaction lists, the regex string) rejects `null`/`''`/`[]` and
trees of empty arrays — the schema default for Text Animation is literally
`['desktop' => []]`. `present` is only for Mask, a style prop with no toggle.

**Values are DECODED, not pattern-matched.** A responsive-JSON prop nests
arbitrarily, and "is there anything in here" is not a question a regex answers
honestly across that. `json_value_at()` scans the balanced substring at each hit
— tracking strings, so a `}` inside someone's Custom CSS cannot truncate it —
and only that fragment is decoded.

**Absent now means "unanswerable", not zero.** The scan seeds a 0 for every slug
it CAN answer for, so `WidgetCategoryGrid` renders a count line only for slugs
present in the map. Without that, a site-level card reads "Not used" about a
font manager that is working perfectly. `usage.extensions` carries `atomic`
only — no empty `v3` key, because empty would read as "scanned, none found".

**V3 extensions are still not counted, and the button is not offered there.**
Their control keys have no declared owner and no consistent naming (`wcf_` vs
`aae_` vs unprefixed — `restrict-content` uses a bare `enable_protection`), and
the predicate differs per extension: `wcf_text_animation` is a SELECT whose
value is the effect name, so the obvious `":"yes"` test reports 0 on the two
pages here that genuinely use it. Declaring ~15 keys by hand in `config.php` is
the shape that would work; decide it deliberately rather than by analogy.

Tests: `verify-extension-usage.php` (29 — declarations, matching rules, value
scanning, payload shape, and a real fixture pair differing only in the toggle's
value) and `verify-extension-usage-ui.mjs` (20 — runs a real scan, asserts every
rendered line matches the payload and that the site-level cards show none).

### A v3 widget has TWO ids — and neither may ever change (fixed 2026-08-17)

| | example | lives in | changeable |
|---|---|---|---|
| **name** — `get_name()` | `wcf--title` | every saved page, as `"widgetType"` | **never** |
| **dashboard slug** | `animated-title` | `config.php` + the `wcf_save_widgets` option | **never** |

`widget_name_to_slug_map()` turns the first into the second by reading each
configured slug's own widget file. Its regex used to require `return 'wcf--…'`,
and **only 75 of the 101 configured widgets that have a file use that prefix.**
Measured: 19 return `aae--*` (`aae--weather`, `aae--advanced-button`, …) and 7
share no prefix at all — `wcf-gsap-drawsvg`, `grid-hover-posts`,
`category-showcase`, `aaeaddon-post-reactions`, `aae-pro-youtube-videos`,
`aae-nested-mega-menu`, `aae-nested-motion-card`. All 26 were silently absent.

**The fix was in the READER, not in any identifier.** No widget name and no
slug moved — both are customer data. The regex now accepts whatever the file
returns, because the file being read is the one the configured slug points at,
so its `get_name()` cannot belong to anything else; a prefix test bought
nothing and excluded 26. Coverage went 75 → 101 of 102 (`cube-scroll-reveal`
has no file in either plugin and is genuinely unresolvable).

Three readers shared the assumption, in rising order of harm — all three fixed
together, because widening one and not the others is a *more* confusing state
than the original:

1. **Usage counts** — those 26 cards showed "Not used", a fabrication. 25 of
   them now carry real numbers.
2. **`maybe_enable_used_v3_widgets()`** — the import data-loss guard. A demo
   built on `aae--*` widgets enabled NOTHING, so every one of its pages
   rendered blank, with no error anywhere.
3. **`has_v3_usage()`** — its `LIKE '%"widgetType":"wcf--%'` meant a site built
   entirely from `aae--*` v3 widgets read as having **no v3 content**, so
   `V3_IN_USE` was false, the era rules hid the V3 tab, and the `legacy_v3`
   ratchet never fired.

**`scan_v3_widget_names()` is the single source for 2 and 3.** It reads every
`widgetType` from the saved content and looks it up in the map, so no prefix is
assumed and the readers cannot drift apart. Without a map it falls back to
`wcf--`.

**DANGER — do not move this matching back into SQL.** Until 2026-12-19 it was
one `REGEXP` over ~100 names. MySQL 8 stops a regular expression after a small
amount of work (`regexp_time_limit`), and one 1.8 MB page reached it: "Timeout
exceeded in regular expression match" on every admin screen with WP_DEBUG on,
and "no v3 here" cached for an hour. `LIKE` has no limit but took 6-7 s on the
same 56 MB of content. A failed query is never cached as a "no".

`maybe_enable_used_v3_widgets()` now extracts EVERY `widgetType` and keeps what
the map knows, rather than pattern-matching the name. A third party's widget is
simply not a key in the map. Narrowing the pattern is what caused this bug.

Costs a full scan of the non-revision rows, five at a time. `has_v3_usage()`
caches for an hour and only busts a negative.

Test: `E:\Local Testing\verify-v3-widget-name-map.php` (29 checks). Half of it
is the no-regression half — `wcf--title → animated-title`, `wcf--site-logo →
site-logo` and friends must resolve to the identical slug, because a moved pair
is silent corruption of a customer's saved settings. It also asserts no two
names collide onto one slug, that a foreign widget whose name merely CONTAINS
ours does not match, and it snapshots/restores `wcf_save_widgets` including the
"was never set" case.

### The V4 info line

`V3InUseNotice.jsx`, one quiet line under the atomic widget top bar, shown only
when `V3_IN_USE`. Someone working entirely in the atomic list has no way to know
their pages still depend on v3, and that is exactly the fact that makes the V3
switches dangerous — so the dialog above lands as a confirmation of something
already known rather than a surprise. One line, no card, no dismiss: nothing is
wrong and nothing needs doing, and an alert-styled notice would claim otherwise
on every visit. It gates itself on `V3_IN_USE` internally, so callers do not
have to stay in step with the rule.

Test: `E:\Local Testing\verify-system-visibility.mjs` (32 checks). It fakes the
state in the BROWSER — a property setter that intercepts the `WCF_ADDONS_ADMIN`
assignment, since `wp_localize_script` prints it *after* `addInitScript` runs —
and never writes an option. Writing `wcf_save_widgets` for real is how
`set-v3-state.php` destroyed a site's v3 enablement; a suite that cannot write
cannot repeat it.

**GOTCHA when adding a case that drives the master switch:** the V3 "Enable All"
toggle reads `addons_config.<section>.is_active`, a SEPARATE value from the
active COUNT — config.php ships it and the DB merge only ever flips leaf nodes.
Fake the count alone and the switch is already off, so the click turns it ON and
no confirmation ever appears. Pass `v3MasterOn: true`.

### Moving TO V4 — the atomic opt-in notice (2026-08-19)

The visibility rules above have one blind spot, and it is the worst one they
could have: the moment a site MOVES.

A long-time V3 user switches Elementor's V4 on. They have nothing atomic
enabled yet — because they just arrived — so `V4_HAS_ACTIVE` is false,
`V3_PRESENT` is true, and `SHOW_V4_SYSTEM` hides the V4 tab. The screen that
would tell them AAE ships an atomic registry at all is hidden **precisely
because** they have not used it yet. Nothing is broken and nothing errors; the
feature simply does not exist as far as that user can tell.

The notice is the way in, and it is the ONLY thing added. **Every row of the
table above still resolves exactly as it did**, every V3 surface is untouched,
and nothing is registered or unregistered until the user presses a button.

| | |
|---|---|
| Detection + rule | `class-atomic.php::atomic_optin_signal()` |
| Payload | `addons_config.atomic_optin` (nested — real booleans, unlike `v3_in_use`) |
| Snapshot | `ATOMIC_OPTED_IN` / `ATOMIC_SIGNAL` / `SHOW_ATOMIC_OPTIN_NOTICE` in `systemVisibility.js` |
| UI | `components/shared/AtomicOptInNotice.jsx`, on the **Dashboard** page only |
| Writes | `lib/atomicOptIn.js` — the EXISTING save endpoints, plus `aae_atomic_optin` |
| Option | `aae_atomic_optin` = `[ 'state' => 'accepted'\|'dismissed', 'signal' => … ]` |

**Two signals, and they are not the same claim.** The notice says a different
sentence for each, because saying the weaker one while the stronger is true
reads as though we had not looked:

- **`usage`** — `Atomic::has_atomic_usage()`: this site's pages hold V4
  elements. A fact about their work. One `REGEXP` for
  `"(elType|widgetType)":"e-` covers both shapes an atomic element saves as
  (`"elType":"e-flexbox"` for a container, `"widgetType":"e-heading"` for a
  leaf) and keeps covering types Elementor adds later — its v3 twin
  (`scan_v3_widget_names()`) has to enumerate names only because v3 names share
  no prefix. Cached an hour in `aae_atomic_usage`, negative-only bust on
  `save_post`, exactly like `aae_v3_usage` — read that DANGER box, it applies
  here word for word.
- **`experiment`** — `Atomic::is_elementor_atomic_active()`: Elementor's
  `e_atomic_elements` is on. A fact about a setting.

**Both can be true, and then the notice says both.** `ATOMIC_SIGNAL` carries only
the STRONGER one, because that is what the ranked dismissal has to compare
against — so a separate `ATOMIC_EXPERIMENT_ON` exists purely so the copy can
name the commonest case (someone switches V4 on, then builds with it) instead of
collapsing it into the usage half.

**And it says HOW MANY pages** — `Atomic::count_atomic_usage()`, shipped as
`in_use_count`. "Pages on this site are built with V4" is equally true of one
abandoned test page and of a site that has moved wholesale, and those two readers
want opposite things from the notice; the number is the entire difference.

- **A SECOND transient (`aae_atomic_usage_count`), not a wider one.** The
  boolean's query stops at the first row and runs on every undecided site;
  counting cannot stop early. Kept apart, the expensive one is only paid for
  when a notice is actually going on screen AND the signal is `usage` — measured
  at 117 ms uncached on this dev site, 0.03 ms after.
- **It MUST join `posts` to exclude revisions**, which the boolean never had to
  care about. `_elementor_data` is copied onto every revision, so one page edited
  forty times owns forty-one rows carrying atomic markup — counting postmeta
  alone announces "41 pages" to someone who built one, plausibly, which is the
  worst kind of wrong for a number people act on. `auto-draft` and `trash` go
  too: they are not pages the user thinks of as part of their site. Drafts and
  private pages DO count.
- **The negative-only bust drops both rows.** Leaving the count behind would have
  the notice reporting "0 pages" on a site the boolean had just re-decided.
- Each count variant is a WHOLE sentence through `_n()`, never a noun phrase
  interpolated into one — "%s pages … are built" with a stitched-in "1 page"
  is broken English here and unfixable in a language whose verb agreement
  differs from ours.

**`is_elementor_atomic_active()` is deliberately NOT part of
`meets_requirements()`.** That gate decides whether the atomic registry loads
at all, and it has to keep saying yes while the experiment is off, or Elementor
strips every saved `aae_*` prop out of `_elementor_data` on the next save (see
`Bootstrap::init()`). Toggling the experiment off may cost a builder their
editor panel; it must never cost them their saved work.

**The dismissal is ranked, not a boolean.** `signal` records how strong the
evidence was when the user answered, so `usage` (real V4 pages) can still speak
once to someone who already dismissed `experiment` (a switch). Never the
reverse.

**Both buttons record `accepted`; only the ✕ records `dismissed`.**

- **Enable atomic features** — `applyWizardSetup(…, "advance")` through the
  same `aae_save_atomic_widgets` / `aae_save_atomic_extensions` endpoints the
  Widgets list already saves through, so "what a recommended setup enables"
  stays in `lib/setupPresets.js` and is never restated in PHP. `"advance"`, not
  `"basic"`: Basic is free-only by design, which is right for a first-run
  wizard that does not know the site yet, and wrong for someone who has already
  moved to V4 and asked for the set — a licensed site handed a half-enabled
  registry reads as the purchase not working. The rule is license-aware on its
  own, so a free site still lands on the free items.
- **Choose manually** — enables nothing, records the answer, reveals the tab.
  "Switch on ~100 widgets for me" is a reasonable thing to decline, and
  declining it must not also cost you the list.

**`ATOMIC_OPTED_IN` is a fourth OR in `SHOW_V4_SYSTEM`, and it is load-bearing
for the first visit.** Without it, "Choose manually" reveals a tab that vanishes
on the next page load, and pressing Enable and then switching one widget back
off takes the whole list away mid-task.

**Both actions do a FULL page load** (`goToAtomicWidgets()`), not the in-app
route the other shortcuts use. Every rule in `systemVisibility.js` is a snapshot
taken once at module load — deliberately, so a tab cannot vanish mid-gesture —
so the tab this click just earned does not exist until the payload is fetched
again. `system=atomic` rides along so the list is selected on arrival even
before the snapshot agrees.

**`in_use` ships as `null`, not `false`, when it was never asked.** PHP skips
the postmeta scan entirely once its answer cannot change what is on screen
(something atomic already active, or the user already accepted), and reporting
an unasked question as "no" is how a cheap guard becomes a wrong fact
downstream.

**The notice rides all three screens** — Dashboard, Widgets and Extensions.
The list pages matter most: that is where somebody stands when they go looking
for atomic widgets and cannot find them, so a notice living only on the
Dashboard would be missing from the two screens where the question is actually
being asked. On the list pages the pair sits OUTSIDE the bordered card (the
offer is about the screen, not about the list's filters), wrapped in an
`empty:hidden` flex container so the wrapper's own margin disappears along with
the notices on every site that never sees them.

**`has_active_atomic()` mirrors the JS `V4_HAS_ACTIVE` exactly** — raw saved
option, intersected with the registry, `is_internal` skipped (both now read
`count_active_atomic()`, which the undo notice also uses for its numbers). If
the two disagree the site lands in the state neither was designed for: PHP calls
it settled and sends no notice, JS calls it empty and shows no tab, and the
atomic registry becomes unreachable from the dashboard.

### The return path — undoing an accidental "Enable"

One click switching on everything the site can register is the right shape for
the offer, and exactly the shape somebody can press by mistake. So it is not
one-way.

| | |
|---|---|
| Snapshot | `Atomic::capture_atomic_undo()` → option `aae_atomic_optin_undo` |
| Restore | `restore_atomic_undo()`, endpoint `aae_atomic_optin_undo` |
| Payload | `addons_config.atomic_undo` → `ATOMIC_UNDO_AVAILABLE` / `ATOMIC_UNDO_COUNTS` |
| UI | `components/shared/AtomicUndoNotice.jsx`, beside the opt-in notice on all three screens |

**Back is not "switch everything off".** The site had a STATE before the click —
usually no option rows at all, sometimes a half-built one from an abandoned
wizard run — and only restoring that exact state puts the user where they were.
Nothing here computes what the state "should" be; it replays a snapshot.

**ABSENT IS NOT EMPTY, and this is the sharpest trap in the feature.**
`aae_atomic_extensions` missing means "fresh install, the wizard decides" to
`migrate_newly_offered_extensions()`, which bails only while the option has
NEVER been written. Restoring an empty array where there had been no row would
end that state permanently and let the migration switch newly-offered
extensions on by itself — an undo that leaves the site subtly different from
where it started. Every snapshotted value therefore carries a companion
`*_absent` boolean and the restore calls `delete_option()`, not
`update_option( …, [] )`. `aae_atomic_extensions_offered` is snapshotted for the
same reason: `write_extension_option()` rewrites it.

**The offer ends when the user saves either atomic list BY HAND.** Both AJAX
save handlers call `forget_atomic_undo()`. From that moment the stored state is
their own work and restoring over it would destroy it — the one thing an undo
must never do. Same instinct as `legacy_v3_user_set` and as
`maybe_enable_used_v3_widgets()` bailing once the option has been written.
`UNDO_WINDOW` (7 days) is only a backstop for the site that accepts and then
never opens the dashboard again while quietly building pages with the widgets.

**DANGER — this is why the enable is ONE request.** The first version called
`aae_save_atomic_widgets` / `aae_save_atomic_extensions` from the browser and
recorded the decision in a third call. That reads better and cannot support an
undo: those handlers end the undo offer, so the snapshot would be deleted by the
very writes it was taken for. `ajax_atomic_optin()` now takes `fields` +
`ext_fields`, snapshots, and writes both through `write_widget_option()` /
`write_extension_option()` — extracted from the two handlers so there is still
exactly one sanitiser per option. Both maps or neither, so an accept can never
half-land from a tab closed mid-flight. The SELECTION still comes from
`lib/setupPresets.js`; PHP only sanitises and stores what it is handed.

**Undo records a DISMISSAL, not "undecided."** Clearing the answer would put the
original notice straight back on screen at the next load, so the undo would look
like it had not worked — and re-offering something somebody just took back is
how a helpful prompt becomes a nag. It is recorded at the SNAPSHOT's signal, not
today's, so the ranked rule still holds: if the site later grows real V4 pages,
that stronger signal is still allowed to speak once.

**The ✕ is not a hide.** It records `keep`, a real answer, and ends the offer for
good. A dismissal that only hid the bar until the next page load would make it a
nag too.

**What was never at risk, and the copy says so.** Accepting the offer does not
read or write a single v3 option, so an accidental accept never cost anyone
their V3 site — the widgets stayed registered and the pages kept rendering
throughout. That is also why this is an undo of one option pair rather than a
migration rollback, and it is the first question the person pressing Undo is
asking, so it belongs in the notice rather than only in this file.

Undo lands the user back on `?tab=widgets&system=v3`, on a full page load, for
the same snapshot reason the accept reloads.

### "Back to V3" — the escape hatch that does NOT expire

The undo bar above is snapshot-based, and therefore temporary: it ends on a hand
save, it ends after seven days, and it never existed at all for anyone who
accepted before the snapshot was being taken. **A return path that can expire is
not a return path** (Rule 6 — always ship the manual escape hatch), so there is a
permanent one as well.

| | |
|---|---|
| Link | `components/shared/BackToV3Link.jsx` — V4 tab row, beside Legacy (V3) and Settings |
| Dialog | `components/shared/BackToV3Dialog.jsx` |
| Server | `ajax_atomic_optin_undo`, decision `off` |

**The V3 tab is not this.** The tab changes which list you are LOOKING at; this
switches the atomic set back OFF and returns you to V3. Somebody who moved by
mistake wants the second and finds only the first, which reads as "there is no
way back" — the same distinction Legacy (V3) and Settings already keep from each
other. Three low-emphasis links on one row, none doing another's job.

**`off` is not `undo`, and the dialog says which one it is about to do.** With a
snapshot on file it sends `undo` (exact restore, absent rows deleted). Without
one it sends `off`, which writes an EMPTY ARRAY to both options — deliberately
not `delete_option()`. An absent row and an empty one mean different things here
(`migrate_newly_offered_extensions()`), and with no snapshot we do not know
which one this site had; deleting would be inventing history and could re-arm
that migration behind the user's back. An empty array is the same definite "off"
the master Enable All switch already writes.

**Two gates:** `ATOMIC_OPTED_IN` (a site that has always run both eras, from
the wizard, never asked to move and should not find a new "go back" control
appearing on it) and `V3_PRESENT` (there is a V3 to go back TO — on a V4-only
site this would offer to leave the user with no widgets at all).

**DANGER — do NOT gate it on anything being switched on.** The first version
added `ATOMIC_ACTIVE` and it hid the link from the exact person who needs it.
"Choose manually" accepts the offer and enables NOTHING, so the V4 tab appears
with **0 Active Widgets** — a real change to the dashboard, with no snapshot to
undo (nothing was written) and, under that gate, no way back either. Reported
from a real screenshot. The thing being reversed is the OPT-IN, not the widget
count.

That state is also why `off` writes NOTHING when nothing is active: the options
are usually ABSENT there, so writing empty rows over no rows would not reverse
anything — it would make the one change the request exists to take back, and
end the "fresh install, the wizard decides" state permanently. Clearing the
stored answer is the whole reversal, and it is enough: the V4 tab is offered by
`ATOMIC_OPTED_IN`, so a dismissal takes it away again.

**Not styled as a warning, unlike `DisableAllV3Dialog`.** That one guards the
action that can blank a live page — an unregistered v3 widget renders nothing.
This one cannot: it touches no v3 option, and the V4 pages it does affect are
the ones the user is saying they never meant to build on. Red would borrow alarm
it has not earned, and the reassuring fact — their V3 site was never modified —
is the main thing the dialog exists to say.

### "Try Elementor V4" — the way back IN

Dismissing the notice was a one-way door, and the asymmetry is what made it worth
fixing: we shipped a visible **Back to V3** and no visible way forward, so the
feature read as easier to leave than to enter.

`components/shared/TryAtomicLink.jsx`, on the **V3** tab row of Widgets and
Extensions. The ✕ records a real answer (a dismissal that only hid the bar until
the next load would be a nag), so the notice never returns for that signal — and
with the V4 tab still hidden there was then no route into the atomic registry at
all short of typing `?system=atomic`.

**Four gates, each removing a case where it would be wrong rather than merely
redundant:** `ATOMIC_AVAILABLE` (the registry loaded), `ATOMIC_DISMISSED` (they
were asked and said no — while UNDECIDED the notice is on screen doing this job
better), `!ATOMIC_OPTED_IN`, and `!SHOW_V4_SYSTEM` (once the tab is on screen the
tab IS the route).

**DANGER — that rule lives in `systemVisibility.js` as `SHOW_TRY_ATOMIC_LINK`,
not inside the component, and it shipped broken once for exactly that reason.**
The Extensions page builds its whole tab row only when `(showTabs || isAtomic)`,
and a dismissed V3-only site is NEITHER — no switcher, not on the V4 view — so a
link that gated only itself was mounted inside a row that site never rendered
and silently never appeared. Caught by `verify-atomic-optin-ui.mjs`, whose
Extensions case failed while the identical Widgets case passed (the Widgets row
is unconditional). Two callers need the same answer; re-deriving it at a call
site is what this module exists to prevent.

**One click, no dialog — deliberately unlike `BackToV3Link`.** That one asks
first because it WRITES, and its dialog exists to say which of three modes is
about to run. This writes nothing but the stored answer and switches nothing on,
and it is reversible by the very link it reveals. Ceremony in front of a
reversible, non-destructive reveal reads as a warning the action has not earned.
It records `accepted` — the same thing **Choose manually** records, reached from
the other direction.

On the Extensions page the V3 view owns no link cluster at all (the usage scan
and the Settings shortcut are both V4-only), so this gets a minimal one of its
own rather than being folded into a block gated on the era it exists to leave.

### Opting in does NOT change your default tab

`resolveSystems()` falls back to `showV4 && (V4_HAS_ACTIVE || !showV3)`, not to
`showV4` alone. **"Choose manually" reveals the V4 tab without switching anything
on**, and defaulting there would land a long-time V3 user on an empty list with
their whole site behind a tab. `V4_HAS_ACTIVE` is the honest test — the default
follows the WORK, not the answer to a question. An explicit `?system=atomic`
still wins, and that is what the accept flow sends, so the celebration still
lands on V4.

**This changes nothing that predates the opt-in.** Before it, `showV4` without
`V4_HAS_ACTIVE` required `!V3_PRESENT`, which forces `showV3` false — so "both
visible AND nothing atomic on" was unreachable. The new clause only decides the
state the opt-in itself created — and `verify-atomic-optin-ui.mjs` re-asserts
every pre-opt-in row unchanged rather than taking that argument on trust.

### Testing the opt-in

Three suites, and they cover different halves on purpose:

| Suite | Checks | Covers |
|---|---|---|
| `verify-atomic-optin.php` | 55 | signal/dismissal ranking, the undo snapshot, absent-vs-empty restore, the `off` branch |
| `probe-atomic-usage-count.php` | 17 | the page counter — revisions, statuses, cache, the payload |
| `verify-atomic-optin-ui.mjs` | 18 | the default tab, Try Elementor V4, Back to V3, on both list screens |

The PHP suites assert through the extracted writers via Reflection, never by
calling the `ajax_*` handlers: without `DOING_AJAX` their `wp_die` handler EXITS
and kills the run mid-suite (same trap as `verify-widget-usage.php`). So nonce,
capability and request-shape validation are still browser-only.

`probe-atomic-usage-count.php` builds its own fixtures — a page with revisions
carrying the same atomic markup, an auto-draft, a trashed page, a v3-only page —
and force-deletes them on `shutdown`. It asserts that the naive postmeta count
WOULD over-count before asserting that the real one does not, so the test cannot
pass by the bug being absent for some other reason.

`verify-atomic-optin-ui.mjs` fakes `addons_config.atomic_optin` in the BROWSER
via the same `WCF_ADDONS_ADMIN` property-setter trick as
`verify-system-visibility.mjs`, and writes nothing — see that suite's note on why
writing `wcf_save_widgets` for real is forbidden here.

---

## Animation Settings (v4 dashboard) vs. the v3 legacy surface

AAE's five site-wide chrome features — **Preloader, Cursor, Scroll to Top,
Scroll Indicator, Popup** — exist twice, and the rules for keeping the two
copies from fighting are the whole point of this section. Get one of them wrong
and you either paint two preloaders on a live site or silently strip a paying
customer's popup off their pages.

| | v3 (legacy) | v4 (current) |
|---|---|---|
| UI | Elementor **Site Settings** tabs | Dashboard → **Animation Settings** |
| Code | `pro/inc/settings/wcf-*.php` (5 `Tab_Base` classes, `elementor/kit/register_tabs`) | `inc/AnimationSettings/class-animation-settings.php` + `src/modules/dashboard/pages/AnimationSettings.jsx` |
| Storage | the Elementor **Kit** (`_elementor_page_settings`), keys `wcf_enable_preloader`, `wcf_preloader_layout`, … | the **`aae_animation_settings` option** |
| Renderer | `pro/inc/global-elements.php` (`wp_body_open` -1, `wp_footer` 11) | Pro, reading the option |
| Plugin | Pro only | UI in **free** (PRO badge, locked without Pro); renderer in Pro |

**The v4 side never reads or writes the Kit.** They are separate systems on
purpose — a shared store would make "which one wins" unanswerable.

### Rule 1 — there is ONE renderer, fed through one filter

Do **not** write a v4 renderer. `global-elements.php::get_site_settings()` ends
in `apply_filters('aae/global_elements/site_settings', $settings)`, and Pro's
`AtomicV4\AnimationSettings\Bridge` answers that filter by overwriting the Kit
keys for each feature the v4 side has claimed (`wcf_enable_preloader`,
`wcf_preloader_layout`, the three colours). The existing v3 markup then paints
the v4 settings.

This is worth insisting on:

- **One markup source.** All 18 preloader layouts worked the day the bridge
  landed; a layout fixed for v3 is fixed for v4.
- **Double-paint is structurally impossible.** There is one settings array, so
  there can only ever be one preloader. Not "we remember to turn the other one
  off" — there is no other one.
- **Hand-over is per feature.** A feature v4 hasn't claimed passes through
  untouched, which is exactly what keeps an existing v3 popup or cursor working
  when the v4 preloader is switched on. Never gate the whole v3 renderer on a
  single "v4 mode" flag.
- **The Kit is only ever read.** Turning the legacy switch back on restores the
  v3 path byte for byte.

`Bridge::resolve_color()` flattens a "Global Color" pick to the Kit colour's
current hex, so the renderer never learns that globals exist.

### Rule 2 — hiding a settings screen must not disable anything

`legacy_v3` controls **UI visibility only**. Off = the five Site Settings tabs
aren't registered, so the editor stops offering them. It does **not** stop
already-saved v3 settings from rendering: a live site's popup keeps working
after the screen that configured it disappears. Anything that conflates "hide
the settings" with "turn the feature off" is a bug.

### Rule 3 — the legacy default is detected once, then stored

`detect_legacy_usage()`, run once by `maybe_bootstrap()` on `admin_init` and
persisted. Never re-detected — otherwise a site crossing a content threshold
would silently flip behaviour, and a user's manual choice would be overwritten.

Two signals, in order:

1. **Kit holds v3 chrome** (`kit_has_legacy_chrome()`, RAW `_elementor_page_settings`
   — `get_settings_for_display()` merges control defaults and reports every
   fresh install as legacy) → **keep**.
2. Otherwise **is this a fresh / under-construction site?** (`is_fresh_site()`:
   ≤1 page, <3 posts, <4 attachments, excluding trash/auto-draft) → fresh means
   a genuinely new user → **hide**. An established site → **keep**.

Signal 2 exists because signal 1 has a blind spot: **v3 popups are
template-driven** and the Popup tab only styles them, so a site can be deep into
using v3 popups with an empty Kit. Established-but-empty therefore defaults to
keeping the tabs; the dashboard switch is how you turn them off deliberately.

### Rule 4 — detection is not enough; IMPORT the old config

The gap detection leaves: hide an existing user's Site Settings tab and their
preloader still *renders* (rule 2), but they can no longer *edit* it, and the
new panel shows them defaults that look nothing like their site. That reads as
"my settings are gone" even though nothing was deleted.

`import_from_kit()` closes it — once, at bootstrap, non-destructively. A v3
preloader configuration is copied into the v4 option, so the new screen opens
**already filled in with their exact settings** and no action is required of them.
Because v4 then reports the feature as enabled, rule 1's bridge hands the
preloader to v4: same look, one owner.

Any future feature moved from v3 to v4 needs its own importer. Detection
without import is how you make a long-time user feel robbed.

### Rule 5 — the flag is a ONE-WAY RATCHET back on

A one-time decision can't see what the user does next. A correctly-detected
fresh install gets the v4-only experience, and then they import a starter
template built on v3 widgets, or decide after a tutorial that they want the old
features. Both leave them staring at a panel that no longer offers what they
came for.

So: **evidence of v3 can always switch the flag back on; nothing ever switches
it off automatically.** Off is only ever a default for a site with no v3
evidence at all. `maybe_reactivate_legacy()` (admin_init, prio 11) checks
`has_v3_usage()` and flips it, importing the Kit config at the same time.

`has_v3_usage()` is the honest signal, not the post-count heuristic: v3 widgets
save as `"widgetType":"wcf--<slug>"` inside `_elementor_data`, so one `LIKE`
finds them anywhere. An imported demo looks fresh by post count and lights this
up instantly. Cached in the `aae_v3_usage` transient for an hour.

The one exception is a deliberate human choice. Once the user has moved the
switch themselves, `legacy_v3_user_set` sticks and the ratchet stops — an import
must never overrule someone who explicitly turned the old surface off. That flag
is set only when the posted value actually DIFFERS from the stored one; every
panel save posts the whole object, so equality-based detection would mark it
claimed the first time anyone saved a preloader colour.

### Rule 6 — always ship the manual escape hatch

There are many existing v3 users and no heuristic gets them all right. The
dashboard carries a always-visible **"Legacy settings in Elementor Site
Settings"** switch (`legacy_v3`) that restores them. It saves immediately on
flip rather than waiting for the panel's Save button — a switch this
consequential shouldn't sit in an uncommitted form.

### The AAE Builder's legacy template tabs (2026-08-06)

`legacy_v3` also governs two tabs on **AAE Builder** (`edit.php?post_type=wcf-addons-template`):
**PopUp** (`popup`, registered by Pro's `inc/hook.php`) and **Loop Builder**
(`loop-builder`, by `widgets/loop-builder/init.php`). Off ⇒ both disappear from
the tab bar and from the Add New Template dropdown. The v4 **Popup — Atomic**
(`aae-popup`) is a different type and is never touched.

**Mark, never remove.** `get_template_type()` stays complete and
`get_offered_template_type()` sets `hidden => true` on the legacy entries. Two
things break the moment a type genuinely leaves that array, and neither errors
in a way anyone would connect to this:

1. `columns_content()` bails on `! array_key_exists( $tmpType, get_template_type() )`,
   so an existing popup template loses **both** its Type and its Display column
   and renders as a blank row.
2. The type `<select>` is shared by the create AND edit modals, and
   `theme-builder.js`'s success callback does an **unguarded**
   `document.querySelector("#wcf-addons-template-type option[value='popup']").selected = "true"`.
   With the option gone that throws — the callback dies before it fills the
   title or enables "Edit with Elementor" — and the select then sits on its
   first entry, so saving silently rewrites the template's type to `header`.

A hidden `<option>` is absent from the dropdown list yet still selectable from
script and still submits, which is exactly the split needed: not offered for a
NEW template, fully functional for an existing one. Verified in-browser —
`option[value='popup'].selected = true` still yields `select.value === 'popup'`.

**A type with templates behind it is never hidden.** `template_types_in_use()`
(one memoised query) keeps the tab for a site that owns popups — the tab is the
only filtered view of them, and removing it from someone with four popups is how
this reads as "my templates are gone". Same ratchet as Rule 5. `query_filter()`
is untouched either way, so an old `?template_type=popup` bookmark keeps working
even while the tab is hidden.

Test: `E:\Local Testing\verify-builder-legacy-tabs.php` (22 checks over three
phases — `on` / `off-empty` / `off-used`). **One phase per process**:
`template_types_in_use()` memoises into a static, so a single run cannot
honestly observe two different DB states. It also ABORTS unless `popup` and
`loop-builder` are both present in `get_template_type()` — without the Pro and
loop-builder filters having run, every assertion below would pass vacuously.

### DANGER — do not gate `register_widgets()` on a heuristic

`class-plugin.php::register_widgets()` / `register_extensions()` are the only
registration points for the ~69 v3 widgets. **An unregistered widget renders
NOTHING on pages that already use it** — this is not "hidden from the panel",
it is data loss on the front end. Post-count freshness is a proxy, not proof
(an imported demo or a migrated database looks fresh).

Before ever hiding v3 widgets, prove they are unused with `has_v3_usage()`
(`_elementor_data LIKE '%"widgetType":"wcf--%'`, already implemented) and force
legacy ON if any hit comes back. Then hide them from the PANEL only, keeping
them registered — that is unobservable to existing pages.

**SHIPPED — `Animation_Settings::hide_legacy_widgets_in_panel()`. The route is
CLIENT-SIDE. Researched 2026-07-31 against installed 4.2.1 — do not redo it, and
do not reach for PHP.**

Panel visibility is decided entirely in the editor JS
(`assets/dev/js/editor/regions/panel/pages/elements/elements.js`):

```js
shouldAddWidget( widget ) { return widget.show_in_panel && …; }   // :222
```

…and Elementor's OWN code hides deprecated widgets exactly this way:

```js
elementor.widgetsCache[ widgetName ].show_in_panel = false;       // :82
```

So the supported move is to flip `show_in_panel` on `elementor.widgetsCache`
for every `wcf--*` entry. Registration is untouched, so existing pages render
identically; only the panel listing changes. Both symbols are present in the
shipped `elementor/assets/js/editor.js`, so this works on the runtime, not just
the dev clone.

**Timing matters.** `initialize()` calls `initElementsCollection()` FIRST, then
`initCategoriesCollection()`, then `initRegionViews()` — so the
`panel/elements/regionViews` filter is already too late to affect the list.
Mutate before the panel page initializes (AAE already hooks
`elementor/editor/after_enqueue_scripts`, class-plugin.php:1750) and re-apply on
the `elementor/widgets/refreshed` action, since `refreshWidgets()` rebuilds the
cache from scratch.

**Why PHP is a dead end** (all four checked, so nobody re-checks):
`show_in_panel()` is read once in `Widget_Base::get_initial_config()`
(widget-base.php:381) with no filter; widget configs travel by AJAX
(`get_widgets_config` / `refresh_widgets_config`, widgets.php:391/415) built
straight from `$widget->get_config()`, and the Ajax module contains no
`apply_filters` at all; `elementor/widgets/black_list` (widgets.php:188) only
iterates `$wp_widget_factory->widgets`, i.e. WordPress widgets;
`elementor/widgets/is_widget_enabled` (widgets.php:274) gates REGISTRATION —
the data-loss path this box warns about. All 70 v3 widgets extend `Widget_Base`
directly, and PHP cannot subclass a runtime class-name string, so a wrapper at
registration is impossible too.

> **General lesson, worth applying beyond this feature:** "no PHP hook exists"
> is not the same as "it can't be done". Elementor's editor owns a great deal of
> behaviour client-side. When the PHP side comes up empty, grep the editor JS —
> `plugins/elementor/assets/js/` for what actually ships and
> `plugins/elementor-src-repo/` for readable sources — before proposing an
> expensive workaround. Here that difference was ~20 lines versus a 70-file
> codemod. Always confirm the finding exists in the INSTALLED bundle too; the
> clone runs ahead of the runtime.

### Where things are

- Option + schema + sanitizer + AJAX: `inc/AnimationSettings/class-animation-settings.php`
- Public API for Pro: `is_feature_enabled($f)`, `legacy_v3_enabled()`,
  `feature($f)`, `resolve_color($c)`, `global_colors()`, `has_pro()`.
  Pro must guard every call with `class_exists()` — an older free plugin won't
  have the class.
- Boot: `class-plugin.php`, loaded unconditionally (front end and Pro both read it)
- Dashboard payload: `WCF_ADDONS_ADMIN.animation_settings` in `inc/admin/dashboard.php`
  (shipped with the page, not fetched, so the panel paints filled in)
- AJAX: `aae_get_animation_settings` / `aae_save_animation_settings`, nonce
  `wcf_admin_nonce`, `manage_options` — same contract as the widgets/extensions screens
- Colours are `{ mode: 'custom'|'global', custom: '#hex', global: '<kit color id>' }`.
  Both halves are stored side by side so switching modes doesn't lose the other.
- The 18 preloader layouts are **duplicated** in the free class rather than
  imported from Pro — the free dashboard has to render the list with no Pro installed.

### Status (2026-07-31)

**Working end to end for Preloader.** Verified on the front end: with the v4
preloader on, `.wcf-preloader` paints at first paint carrying the chosen layout
(`orbit-loading`), `background-color: #0b1220`, `--color: #4a5fd9`,
`--color2: #e94ec3`; the JS removes it and clears `wcf-preloader-active` after
load; switching v4 off leaves the page with no preloader at all. Zero JS errors.
The Kit on that site holds **no** v3 chrome keys, so the output could only have
come from the v4 option through the bridge.

Also built and probe-verified: option + sanitizer (rejects unknown layouts and
non-hex colours), legacy detection, Kit import, AJAX, cache invalidation on any
writer (`update_option_*`, not just the AJAX handler), the dashboard screen, and
the Site Settings tab gate.

**v3 widget panel hiding works**, verified across the full matrix by
`E:\Local Testing\verify-legacy-matrix.mjs` — v3 widgets all/none × extensions
all/none × `legacy_v3` on/off, six corners, all green:

| widgets | legacy | registered | listed in panel |
|---|---|---|---|
| all | on | 60 | 59 (+1 self-hidden) |
| all | off | **60** | **0** |
| none | either | 0 | 0 |

Registration tracks the widgets dashboard option and **never** the legacy flag —
that is the property that keeps existing pages rendering. Extensions follow
their own option and are untouched by the flag (7/7 or 0/7 as set). Atomic
widgets show 33 in every corner. Zero JS errors throughout.

**The import scenario is verified end to end**
(`verify-v3-import-ratchet.mjs` + `make-v3-import-page.php`): from the
auto-hidden "new user" state, a page carrying `wcf--image-box` /
`wcf--counter` flips `legacy_v3` back ON at the next admin page load, the panel
lists v3 again, and the imported page renders both widgets on the front end.

Two traps when writing tests here:

- **This dev site ships with no v3 widgets enabled** (`wcf_save_widgets` empty →
  `get_widgets()` returns 0 → nothing `wcf--*` registers), so assertions have
  nothing to bite on until you enable some. The option keys are bare slugs
  (`image-box`); Elementor registers them as `wcf--image-box`. Config shape:
  `wcf_get_config()['widgets']['elements'][<category>]['elements'][<slug>]`.
- **`wcf--theme-post-content` hides itself** from the panel (theme-builder only),
  so "all listed" is 59/60, not 60/60. Assert "nothing hidden except the known
  self-hiders", never a bare count match.

**Not built:** the other four features (Cursor, Scroll to Top, Scroll Indicator,
Popup) — listed in the UI as "Soon" — and the v3 *extension* gate (extensions
add control sections to widgets rather than panel entries, so hiding them is a
different problem and skipping their registration would stop saved effects from
running).

---

## Display conditions — every global setting (2026-08-01)

Every feature in Animation Settings AND both Performance groups carry the same
include/exclude rules, in the shape Elementor's theme builder uses. Stored under
the field key **`conditions`** — NOT `display`, because the scroll indicator
already has a v3 field by that name (its own "Entire Website / Specific Pages /
Specific Post Types" enum). The injection in `schema()` skips a feature that
already owns the key, so the collision silently left the scroll indicator as the
one feature with no conditions at all.

**Injected, never repeated.** `Animation_Settings::schema()` appends
`display_field()` to every feature; Pro's `Performance::schema()` does the same
to its groups. Writing it per feature is N chances for one to drift.

### The distinction that makes it work

| | Scope | Asks |
|---|---|---|
| `is_feature_enabled()` | site | "has v4 taken ownership?" |
| `is_feature_active()` | request | "should it run *here*?" |

**`is_feature_enabled()` must stay TRUE on an excluded page.** It is what tells
Pro's v3 renderer to stand down. Return false there and the excluded page falls
straight back to the Kit's v3 values — you exclude the preloader from the 404
page and a v3 preloader appears on it. `Bridge` therefore does not *skip* an
excluded feature; it **blanks the enable key**, switching both systems off for
that request. `Performance::is_enabled()` / `is_active()` are the same pair.

Anything that renders or enqueues asks `is_feature_active()`. Conditions cost
nothing to evaluate — every location resolves to a WordPress conditional tag,
no queries — except `specific`, which compares `get_queried_object_id()` against
a stored id list.

### Rules

- Exclude beats Include, always.
- Exclude-only ⇒ "everywhere except these". Treating a missing Include as
  "nowhere" would make a single Exclude row disable the feature site-wide.
- Empty rule set ⇒ everywhere (fail open).
- An unknown location matches **nothing**, so a rule pointing at a deleted CPT
  cannot start including the whole site.
- A `specific` row with no ids is **dropped by the sanitiser**, not stored —
  a half-built exclusion must not take the site down while someone is picking.

`Specific pages` is backed by `wp_ajax_aae_search_content`, which does double
duty: search by title, and resolve stored ids back to titles so a saved rule
reloads as page names instead of bare numbers.

## GSAP Library — per-library display conditions + the deferral trap (2026-08-04)

The dashboard's GSAP Library toggles (`wcf_save_gsap_library`, Pro
`inc/core/dashboard.php::gsap_library_push()`) enqueue every enabled library on
EVERY page with a hard `gsap` dep. Two things shipped around that:

**1. The toggles no longer kill Lazy Animation.** Measured before the fix: ONE
enabled toggle collapsed the parked set from 5 handles to 1 — each toggle
handle read as an eager consumer by `gsap_deferrable()` because it was missing
from `LIBRARY_HANDLES` (the `flip` bug, back through a third list).
`Lazy_Scripts::library_handles()` now merges the ACTIVE toggle handles into the
family at runtime; after the fix the same page parks 21 handles and the chrome
lane delivers all of them at `load`→idle (verified in-browser: Physics2D,
GSDevTools, Pixi all live, zero errors). The parity probe
(`E:\Local Testing\check-library-handles-parity.php`) walks this option-driven
third list too.

**2. Each library card gained a ⚙ gear → Display Conditions dialog** (same
include/exclude rules as every Animation Settings feature). Storage is an
optional `conditions` key on the element inside the same blob — **absent means
everywhere, exactly the pre-feature behaviour**, so existing installs upgrade
byte-identical. Evaluation is free's `Animation_Settings::display_matches()`
behind `class_exists` (older free plugin ⇒ load everywhere); editor/preview
always loads; save sanitises rules (ids are `intval`+`>0`, NEVER `absint` —
`absint(-3)` is 3, a different valid post) and purges LiteSpeed/Rocket. Unknown
locations are KEPT on save and neutralised at eval, so a deregistered CPT's
rule survives an unrelated save. The Library screen moved from the Integrations
page into an **Animation Settings tab** (`ShowIntegrationsLibrary embedded`,
same pattern as Performance); `?tab=integrations` stays routable for bookmarks.
The dialog paints its own panel — `DialogContent` ships `bg-transparent` and a
caller that passes no background renders as floating controls (it did).

Tests: `verify-library-conditions.php` (15 — old-user contract first),
the parity probe (9), and the UI flow run 2026-08-04 (11, Playwright).

## Performance — lazy animation & reduced motion (shipped 2026-07-31)

Dashboard → **Performance**. Governs how the animation runtime is DELIVERED,
not what it does. Two switches, **both off by default**.

| | |
|---|---|
| UI | `src/modules/dashboard/pages/Performance.jsx` — **FREE** |
| Store + pipeline | `pro/inc/Performance/class-performance.php` + `class-lazy-scripts.php` — **PRO** |
| Option | `aae_performance_settings` |
| Payload seam | `apply_filters('aae/performance/dashboard_payload', array())` in free's `inc/admin/dashboard.php`; Pro answers it |

The split is deliberate and is the pattern to copy: free ships the SCREEN, Pro
ships everything behind it. With Pro absent the payload is `[]`, which is how
`Performance.jsx` knows to render `LockedNotice` (two PRO-badged cards
describing the features) instead of an empty frame. Panels are drawn by the
same generic `FeaturePanel` Animation Settings uses — a group with
`'pro' => false` in its schema gets no PRO badge and is never locked.

### What the numbers are

`aae-atomic-common` declares gsap + ScrollTrigger as hard deps
(`inc/Atomic/Assets.php`), so one AAE effect on a page costs **71 KB of GSAP +
43 KB of ScrollTrigger** before the 5.8 KB runtime and its 1–19 KB effect
bundle. The libraries are essentially the whole payload — that is the thing
worth deferring.

### The mechanism — one pipeline, two features

Both switches answer the same question ("should this script run now?"), so
there is one mechanism. `script_loader_tag` (priority `PHP_INT_MAX - 10`, i.e.
last, so a defer/async plugin's rewrite is replaced rather than wrapped)
turns our tags into inert placeholders:

```html
<script type="text/aae-lazy" data-aae-handle="gsap" data-aae-src="…"></script>
```

A ~2 KB inline loader at `wp_footer:21` then decides: reduced-motion visitor →
never load; lazy on → load on approach; otherwise → load immediately. **Both
off = nothing is rewritten at all** and the page is byte-identical to before.

### Three properties that make it safe — do not break any of them

1. **Nothing is pre-hidden in CSS.** Every hidden start state (`opacity: 0`,
   offsets) is set by GSAP at play time, so an element whose script never
   arrives renders normally. Worst case is an animation that doesn't play,
   never content stuck invisible. **An effect that pre-hides in CSS must not be
   added to the deferred set** — it would go blank instead.
2. **GSAP is deferred conditionally.** The GSAP family is shared with the ~70 v3
   widgets, which are NOT deferred. `gsap_deferrable()` walks the enqueued
   dependency graph and only defers the libraries when nothing outside the
   deferred set names them. A page mixing v3 and v4 loads GSAP eagerly
   (correct) and still defers the v4 bundles.

   **`LIBRARY_HANDLES` must list every GSAP PLUGIN, not just the core library.**
   A plugin (`flip`, `Physics2DPlugin`, `Draggable`, `ScrollSmoother`…) declares
   `gsap` as its dependency, so one left off the list does not merely stay eager
   — it registers as an eager consumer of `gsap` and blocks the *entire family*
   from deferring. That is how it fails: silently, as "the feature does nothing
   on this page". Anything added to `Plugin::get_library_scripts()` belongs
   here too.
3. **Atomic WIDGET scripts are excluded** (sliders, forms, menu…). They are
   interactive controls, not decoration — a carousel that initialises only once
   you scroll to it is broken, not fast.

The editor preview is excluded permanently: it blanket-enqueues every bundle
precisely so a builder can toggle effects without a round-trip.

### Two lanes — the viewport is not the only trigger (2026-07-31)

Site chrome — the cursor, ScrollSmoother, the read-later buttons, all inside
`wcf--addons-ex` — belongs to the PAGE, not to any element, so the viewport
observer has nothing to hang it on. It gets its own lane:

| Lane | Carries | Trigger |
|---|---|---|
| Effects | `aae-atomic-common` + the effect bundles | IntersectionObserver on animated elements |
| Chrome | `wcf--addons-ex` + the whole GSAP family | `load` → `requestIdleCallback` (2 s timeout) |

`load` *then* idle, deliberately: `load` alone still competes with images and
fonts finishing. Measured on a chrome page: **234 KB of JS off the critical
path**, and the cursor is live well before a visitor notices it is not.

**Keep the lanes separate.** GSAP is ~90 % of the payload, so it is tempting to
give up and pull the whole chain once the chrome lane fires anyway. Don't — that
makes viewport laziness decorative on every site that has a cursor, which is
most of them. `run(only)` filters by handle and claims each node, so the lanes
cannot double-fetch or interleave.

Three constraints this lane created, each of which broke something first:

1. **Document order is NOT dependency order.** `wcf--addons-ex` uses
   ScrollTrigger without declaring it, so WP is free to print ScrollTrigger
   *after* it — and does. Harmless while the bundle waited for
   `DOMContentLoaded` (everything had run by then), fatal once it executes on
   injection. Symptom: `Cannot read properties of undefined (reading
   'getScrollFunc')`. The loader now hoists all library handles to the front of
   the chain — safe as a blanket rule because a GSAP plugin's only dependency
   is GSAP.
2. **`wcf-addons-ex.js` had a bare `DOMContentLoaded` listener**, which is
   silently fatal when the file is injected after that event: the listener is
   registered on something that already happened, so the cursor, the smoother
   and the read-later buttons never initialise, with no error to show for it.
   It now checks `document.readyState` first. **Any bundle added to a deferred
   set needs this check.**
3. **The preloader must never be deferred.** `body.wcf-preloader-active` sets
   `overflow: hidden !important`, so deferring its removal behind a scroll
   trigger deadlocks: the page waits for a scroll it is itself preventing. It
   is safe today only by accident of structure — its removal script is INLINE
   (`pro/inc/global-elements.php`), and inline scripts have no `src`, so
   `rewrite_tag()` never sees them. If that ever moves into a file, it must be
   excluded explicitly.

Reduced motion exempts the chrome lane: that bundle is not the animation
runtime and also carries plain interactive controls, so dropping it would turn
an accessibility preference into a broken page. Open question, not yet acted
on: ScrollSmoother arguably *should* honour `prefers-reduced-motion`, but that
guard belongs inside the bundle, not in the loader.

### GOTCHA — the animated element is `data-interaction-id`, NOT `data-aae-*`

`InteractionsMap`'s own docblock says elements are tagged `data-aae-text-id` /
`data-aae-anim-id`. **They are not.** The shipped markup carries Elementor's
`data-interaction-id`, and `window.AAE_INTERACTIONS_TEXT` (printed at
`wp_footer:5`) is keyed by that. The first version of the loader scanned for
`data-aae*` dataset keys, found nothing, and silently fell back to loading
everything immediately — laziness that looked wired and did nothing.

The loader now reads the `AAE_INTERACTIONS_*` globals themselves and builds
`[data-interaction-id="…"]` selectors from their keys — the same source of
truth the runtime reads, so it cannot drift. The `data-aae*` dataset scan is
kept as a second source for effects that tag elements directly. **If no target
is found at all it loads rather than withholds** — never withhold assets you
cannot reason about.

### Tests

- `E:\Local Testing\probe-performance.php` — 25 checks: schema/defaults/
  sanitise (clamping both ends), the payload filter, `gsap_deferrable()` in
  three shapes (ours only / a direct v3 consumer / a transitive one), and tag
  rewriting incl. leaving foreign handles alone.
- `verify-performance-lazy.mjs` — 24 checks on a real page. Asserts on
  **network requests**, not DOM state: a page can look identical while still
  having downloaded 114 KB. Covers off / lazy / reduced-motion, and that a
  reduced-motion setting does not affect an ordinary visitor.
- `verify-chrome-defer.mjs` — 21 checks on the chrome lane. Splits requests by
  BEFORE vs AFTER the load event, because "deferred" is a claim about timing
  that a did-it-load list can neither prove nor disprove. Every case ends by
  driving the feature (moving the mouse and measuring the cursor), since a
  timing-only test passes just as happily with a broken cursor.
- `verify-performance-ui.mjs` — the dashboard, both with and without Pro.
- `measure-critical-path.mjs` — bytes before `load`, lazy off vs on.
- Fixtures: `make-perf-page.php` (250vh spacer, THEN a char-animated heading —
  the heading must start below the fold or deferred and non-deferred look
  identical), `set-performance.php`.

### Bugs a full-site test found (2026-07-31) — all fixed, all regression-tested

Five real defects, none of which raised an error. Worth reading as a set: every
one of them was invisible without an assertion aimed straight at it.

1. **v4 chrome rendered unstyled on a v4-only site.** `wcf--addons-ex` (which
   holds `.wcf-cursor { position: fixed }`, the indicator's bar height, …) was
   enqueued only when a v3 WIDGET was active. But the v4 side has no renderer —
   it reuses the v3 markup — so a site with v4 chrome and no v3 widgets got the
   markup with none of its CSS: cursor and indicator sat `position: static` at
   the bottom of the document. Fix: `has_active_legacy_assets()` now also
   returns true when any v4 chrome feature is on.
2. **`gsap is not defined` on the v4 cursor.** That cursor is entirely
   GSAP-driven, but `wcf--addons-ex` never declared `gsap` as a dependency — on
   v3 sites some extension always happened to pull it in. A v4-only site has
   `wcf_save_extensions` empty, which makes `get_library_scripts()` return `[]`,
   so GSAP was never even REGISTERED and every enqueue was a no-op. Fix:
   `ensure_v4_chrome_runtime()` in Pro's `class-plugin.php`, gated on the cursor
   specifically.
3. **`z-index: Array` on the scroll indicator.** `wcf_scroll_indicator_z_index`
   is a v3 NUMBER control while its scroll-to-top twin is a SLIDER; the schema
   typed both as `size` and sent `{size, unit}`. Fix: a real `number` field type
   through defaults/sanitise/bridge/panel. **Check the v3 control's actual type
   before adding a field** — the two are not interchangeable.
4. **The v4 scroll-to-top button had no icon.** `global-elements.php` reads the
   Kit via `$kit->get_settings()` — RAW, so Elementor's control defaults are
   never merged. A v4 user never opens the v3 tab, so `scroll_to_icon` is
   guaranteed absent. Fix: `kit_defaults` in the schema, written by the Bridge
   only when the Kit has nothing. Same root cause as the popup's `close_icon`,
   fixed defensively in place.
5. **An imported starter template rendered COMPLETELY BLANK.** The big one —
   see below.

### DANGER — `legacy_v3` does not register anything

`maybe_reactivate_legacy()` correctly detects imported v3 content and flips
`legacy_v3` back on. That flag controls **UI visibility only**. Registration
follows `wcf_save_widgets`, and a starter-template import never writes it — so
a real import left 34 pages built from `wcf--title` / `wcf--image` /
`wcf--counter` rendering **nothing at all**: no error, no notice, no log line,
because an unregistered widget emits not even a wrapper. The home page went
from 478 KB to 199 KB of markup with zero `<h1>`–`<h6>`.

`maybe_enable_used_v3_widgets()` (admin_init, prio 12) closes it — enabling
exactly the slugs the content references, and only when `wcf_save_widgets` has
**never** been written (an empty array is a deliberate choice and is left
alone). Enabling is the safe direction; the DANGER box above is about the
opposite move.

**The slug is NOT the widget name minus `wcf--`.** `wcf--title` lives in
`animated-title.php` under the dashboard key `animated-title`; deriving the
slug by trimming the prefix silently missed 9 of 24 widgets, `title` and `text`
among them, so the page still rendered half-empty and looked like a different
bug. There is no declared map — `Plugin::$widget_element_keys` is built while
widgets register, which is useless when you are deciding what to register — so
`widget_name_to_slug_map()` reads `get_name()` out of the same
`widgets/<slug>.php` files the registrar loads.

Tests: `verify-v3-widget-autoenable.mjs` (auto-enable, used-only, front-end
renders, and that an explicit all-off choice survives),
`verify-starter-import.mjs` (a real import end to end),
`verify-post-import.mjs` (the imported demo with v4 chrome + lazy animation on).

Two traps when driving the Starter Template screen: the Import button lives in a
`hidden group-hover:flex` overlay so all 40 exist and none is visible — hover
the card root `div.group`, not the title; and the catalogue ships a PRO **and** a
FREE variant under the SAME title, so matching on title alone lands on the Pro
one and stops at the license dialog.

### A hyphen in a control name silently breaks its asset condition (fixed)

`Undefined array key "wcf"` — ~228 lines per Elementor CSS regeneration on a
v3-heavy site. Traced to
`Elements_Iteration_Actions\Assets::get_assets()`, which evaluates a control's
`assets → scripts → conditions` with `Conditions::check()`. That parses a term
name with `/(\w+)(?:\[(\w+)])?/`, and the control was named
**`wcf-image-animation`** — hyphens are not `\w`, so the term collapsed to
`wcf`, a setting that has never existed.

**The log noise was the small half.** The comparison became `null !== 'none'`,
which is ALWAYS TRUE, so `aae--animations--modules` was enqueued on every
element carrying the control. The on-demand loading that block existed for had
never once happened. Measured after the fix: the runtime now loads on 1 of 3
pages instead of 3 of 3.

The control name can't be renamed — saved pages reference it — so the enqueue
moved to `WCF_Image_Animation_Effects::maybe_enqueue_runtime()` on
`elementor/frontend/before_render`, which reads the setting directly. As a
bonus it prefix-matches the responsive variants (`…_tablet`, `…_mobile`) that
the single-term condition never looked at.

**Rule: an Elementor control whose name contains a hyphen can never be the
target of an asset condition.** Use underscores in new control names, and for
existing hyphenated ones do the enqueue in PHP.

**Diagnosing this class of bug:** the warning only fires while Elementor
REGENERATES assets, so a normal page load shows nothing and it looks
intermittent. Reproduce with `files_manager->clear_cache()` immediately before
the request. A declarative grep for the bad name finds nothing — the culprit is
reachable only through `get_controls()` on a live stack with the v3 layer
active. What worked: an `mu-plugins/` error handler that captures a
`debug_backtrace()` for the specific message, which named the exact evaluator in
one request.

### DANGER — never `wp plugin deactivate` the Pro plugin to test the free path

It deletes `wcf_addon_sl_license_status`, and `wcf__addons__pro__status()`
gates Pro's ENTIRE `include_files()` on that option being exactly `valid` — so
reactivating leaves every Pro module silently dead (no Bridge, no Performance,
no AtomicV4 anything) while `wp plugin list` cheerfully reports it active. It
also resets `wcf_addons_setup_wizard`, and an incomplete wizard redirects every
AAE settings screen to the setup page before React boots. Recovery:

```bash
wp option update wcf_addon_sl_license_status valid
wp option update wcf_addons_setup_wizard complete
```

Test a Pro-absent UI branch by emptying the payload in `page.addInitScript()`
instead — see `verify-performance-ui.mjs`.

---

## Loop Grid query performance

**Fixed 2026-08-02.** The grid was running **two `SQL_CALC_FOUND_ROWS` scans per
grid, per page load**, measured on the fixture as
`SELECT SQL_CALC_FOUND_ROWS … LIMIT 0, 6` (found_posts=36, then discarded) plus
a second near-identical count query. `SQL_CALC_FOUND_ROWS` scans every matching
row regardless of LIMIT, so on a real content set it was the most expensive
thing the widget did.

1. **`no_found_rows => true` on the render query** (all three builders: default,
   `related`, `current_query`). Its `found_posts` was never read — the page
   count comes from `compute_max_pages()`, which overrides the flag back to
   false, so pagination is unaffected.
2. **`compute_max_pages()` only runs when a pagination child exists.** A grid
   with no pagination has nothing to do with the answer and was paying for the
   count on every render.

**DANGER — match the pagination child by SUFFIX, not exact type.**
`AAE_A_Loop_Grid_Slider extends AAE_A_Loop_Grid` and inherits
`define_render_context()`, but its child is `e-aae-a-loop-slide-pagination`. An
exact match on `e-aae-a-loop-pagination` answered "no pagination" for every
slider and pinned its total to 1 — silently, no error. Caught only by reading
the rendered page: grid `data-aae-total="9"` next to slider
`data-aae-total="1"`. `verify-loop-grid-perf.php` now asserts both variants
render a total > 1.

**DO NOT add a count cache here.** One was written and removed the same day.
WP_Query already caches its own results **including `found_posts`**
(`class-wp-query.php:3271`, group `post-queries`, salted by
`wp_cache_get_last_changed( 'posts' )`) — free across requests with a persistent
object cache, free within a request without one, and invalidated correctly by
core. The custom layer needed its own invalidation, which meant hooking
`updated_post_meta` / `added_post_meta`; those fire many times per post save, so
every save and every bulk import became a storm of `update_option()` writes to
avoid a query core was already caching. It cost more than it saved.

**Page-cache compatible?** Yes — the grid renders server-side into the HTML, so
LiteSpeed/Rocket cache it like any other markup. Two caveats: `orderby => rand`
is frozen by any page cache (and is unindexable, so it defeats the query cache
too), and AJAX pagination hits `admin-ajax.php`, which is never page-cached —
inherent to the feature, not a bug.

**Still unbounded, deliberately untouched:** the `sticky_first` pre-query uses
`posts_per_page => -1` to resolve the full id list. It already sets
`fields => ids` and `no_found_rows`, but on a very large collection it still
loads every matching id. Only runs when Sticky First is on.

**Test:** `E:\Local Testing\verify-loop-grid-perf.php` (15 checks) — asserts on
the SQL WordPress actually emits, not on the args array, since a flag that never
reaches the query is worth nothing.

## Loop Filters — M1: the seam, the authoriser, the ratchet (FREE, 2026-09-10)

Visitor-driven filtering of a Loop Grid (taxonomy · meta · search · author ·
date · sort), the way a shop or classified board filters. Spec + prototype:
https://claude.ai/code/artifact/16939c90-99e3-4d07-baec-5f0a960ff3b7. M1 is the
half nobody sees: the free plugin now ACCEPTS filters from the URL and the AJAX
body and applies them safely; the widgets a visitor clicks are M2 (Pro-facing,
widgets are PRO-owned — see M2 below). Everything below is in
`inc/AtomicWidgets/Widgets/LoopGrid/`.

| Piece | Where |
|---|---|
| The gate | `class-loop-filter-auth.php` — `Loop_Filter_Auth` |
| WooCommerce rules | `class-loop-query-woo.php` — `Loop_Query_Woo` |
| The seam | `AAE_A_Loop_Grid::build_query_args( $raw, $paged, array $filters = [] )` |
| URL → filters on first render | `define_render_context()` → `Loop_Filter_Auth::current()` |
| AJAX → filters | `Atomic::ajax_loop_grid_page()`, body field `filters` (JSON) |
| Panel instructions | `inc/AtomicWidgets/Controls/class-aae-notice-control.php` + `NoticeControl.jsx` |

**The visitor sends choices. The saved page says which choices exist.** A url
key (`aae_tax_area`, `aae_meta_price`, `aae_s`, `aae_author`, `aae_date`,
`aae_sort` — and, depending on the site's URL mode, the readable spelling
beside it; see M1.5 below) is honoured only when a filter widget in the saved `_elementor_data`
targets this grid and declares it — `Loop_Filter_Auth::declarations()` walks the
tree once and reads the M2 prop contract (documented in the class header). The
value is then resolved INSIDE that declaration: a slug inside the widget's
taxonomy (`get_term_by`, ids from the wire refused), a value from the widget's
authored list, a range clamped to the widget's bounds, a sort KEY into the
widget's option list (`rand` / `post__in` refused, `meta_value_num` only with a
meta_key), an author nicename who publishes this post type (ids refused — the
endpoint must not become a user-enumeration oracle). Undeclared keys are not
even read. Caps: 4 KB body, 20 keys, 50 values, 200-char search; over → 400.

**URL and AJAX carry the SAME shape** — a map of url_key => string
(`slug1,slug2`, `10..500`, `2026-01-01..2026-03-31`, a sort key) — so there is
one parser and one authoriser, and a rule added once holds on both. The active
map is echoed into the pagination config (`cfg.filters`) and the AJAX response,
and `loop-grid.js` posts it back on every page change: page 2 is page 2 OF THE
FILTERED SET. The pagination's `postId` is now the render context's
`document_id` (the document whose saved data declares the widgets), falling
back to `get_the_ID()`.

Four decisions that were wrong in the spec and are right in the code:

- **`$filters` is its own argument, never a key in the settings blob.**
  `ajax_loop_post_data()` (editor preview) passes CLIENT-SENT settings straight
  into `build_query_args()`; a `_filters` key there would let any `edit_posts`
  user hand-write a `meta_query`. Asserted: a `_filters` key in `$raw_settings`
  changes nothing.
- **All three sources get the visitor's filters**, not just the plain post-type
  branch. A WooCommerce shop page is an archive = Current Query source — exactly
  where filtering matters most — and the spec's merge sat after an early
  `return`. The builder's manual filters still skip Related / Current Query;
  the visitor's do not. Related's OR term group is NESTED under the AND
  (`Loop_Query_Woo::and_group()`), never flattened into it.
- **A choice compares as CHAR unless told otherwise.** The first cut defaulted
  every meta filter to NUMERIC, so `CAST('red' AS SIGNED) = 0` matched every
  row — caught by the suite (3 rows, not 2). Range → numeric, choice/toggle →
  char, ACF/`value_type` override both.
- **Sticky pinning yields to an explicit visitor sort.** `sticky_first` still
  runs last (its id pre-query carries the visitor's tax/meta), but a sort key
  switches it off for that request — a pinned-first list sorted by price is
  neither.

**The known-taxonomy ratchet is shipped** (`aae_loop_grid_known_taxonomies`).
`get_query_taxonomies()` unions public+UI taxonomies, WooCommerce attribute
taxonomies (`pa_*` register `public => false` unless "Enable archives" — the
Color/Size filters a shop needs most were invisible), the
`aae/loop_grid/query_taxonomies` filter, and every slug the option has ever
seen. An unregistered slug comes back as a stub flagged `aae_unregistered`: the
schema keeps its `tax_*` prop (so `Props_Parser::validate()` no longer erases
the saved value on the next save — the measured data-loss bug), the panel shows
no control for it, the query skips it. Evidence only ever adds; the escape
hatch is `aae/loop_grid/known_taxonomies`.

**DANGER — the ratchet remembers TEST taxonomies too.** The seam suite's first
run fatalled inside its shutdown handler (before restoring the option), and
every builder on the dev site then met "T Area, T Other: not registered right
now" in the panel. Restore one-way options FIRST in a shutdown handler, before
anything that can fatal; `set-known-taxonomy.php remove <slug>` cleans up.

**`Section::set_description()` renders NOTHING in the installed panel** (4.2.x;
the string never reaches the DOM — measured). Builder-facing copy goes through
`AAE_Notice_Control`, an element-control the panel routes to `NoticeControl.jsx`.
Static copy in props; instance-specific copy through a `source` the component
resolves against the ELEMENT (controls are built once per widget TYPE, not per
instance) and a data map PHP localizes — `AAE_LOOP_GRID.notices.taxonomies`,
per post type: count / unregistered / nonPublic. Same lazy-read pattern as
the old `ProNoticeControl` (removed 2026-12-19) and the same trap: `make()` sets label + meta, because
`Element_Control_Base` types both non-null while defaulting them to null and
`jsonSerialize()` takes the editor down otherwise. A resolver returning null
renders nothing — a notice with nothing to say takes no space.

**WooCommerce (`Loop_Query_Woo`), mirrored from WC 10.0.4's own
`ProductCollection/QueryBuilder.php`, inert without WC.** WC shapes only the
main query (`WC_Query::pre_get_posts` bails on `! is_main_query()`), so a
product Loop Grid showed catalog-hidden and out-of-stock products; now every
product query gets `product_visibility NOT IN exclude-from-catalog` (or
`-search` when searching) + `outofstock` when the store hides them. Price goes
through `wc_product_meta_lookup.min_price/max_price` with the tax-display
adjustment (a variable product carries one `_price` row per variation price;
an `incl`-display store must convert the filter amount) — never `_price` meta.
Sort keys `price` / `popularity` / `rating` are the lookup-table ORDER BYs
WC_Query emits; rating filter = `rated-N` visibility terms; on sale =
`wc_get_product_ids_on_sale()`; featured / stock as WC does. The lookup work
rides `posts_clauses` scoped by private query vars (`aae_woo_price`,
`aae_woo_sort`) — WC's own `isProductCollection` trick — hooked from
`class-atomic.php` so the element class is only loaded when a query carries one.
A Meta Filter widget with `source = woo` declares a `woo` field; the authoriser
puts it in `$filters['woo']`, not `meta_query`. **Unverified live: WooCommerce
is not installed on any running Local site** (development-2 has the source on
disk, not in Local). The adapter's SQL and rules are read from that source;
before M2 install WC on development.local with attributes (archives off), a
variable product, a hidden + an out-of-stock product and one tax rate under
`incl` display.

Also in M1: `authors` / `exclude_authors` chips on the grid (`user` kind on
`aae-query-chips` → `ajax_loop_query_options kind=user`, people with
`edit_posts` only), `count_total()` / `pages_for_total()` (the Result Count
widget's number; `compute_max_pages()` now derives from them), `total` in the
render context and the AJAX response, `aae_title_only` search via
`posts_search_title_only()`.

Tests (`E:\Local Testing`, counts as of M1.5): `verify-loop-filter-seam.php` (103 — hostile
payloads, honest values vs hand-written WP_Query, all three sources, sticky vs
sort, the ratchet through schema + panel + query, WC inert, the notice map),
`verify-loop-filter-frontend.mjs` (25 — a real page: URL params, filtered page
2, range/sort/search, undeclared keys, the AJAX endpoint incl. the 400s),
`verify-loop-filter-editor.mjs` (9 — panel opens, chips present, the notice
names a ghost taxonomy, `kind=user` search). Fixture
`make-loop-filter-page.php` writes RAW `_elementor_data` (the filter widget
types do not exist yet and `Document::save()` would drop them; the frontend
skips an unknown child type silently, the editor does not — `nofilters` builds
the editor variant). Legacy `wp eval-file` suites run with
`-d auto_prepend_file=<scratch>/_wp-bootstrap.php`.

### M1.5 — what the review of M1 found, and what changed (2026-09-10)

A high-effort review of the three M1 commits found five real defects. All are
fixed; the numbers below were measured on this site, not reasoned about.

**A filter's URL key may never be one WordPress already answers to.** M1 shipped
a dashboard setting whose default (`clean`) emitted the readable name — `author`,
`search`, and for a taxonomy its own slug. Those are `$wp->public_query_vars`
entries, and `register_taxonomy()` defaults `query_var` to the taxonomy NAME, so
`?product_cat=hoodies` is a WordPress query var before it is ours. Borrowing one
does not fail quietly, it takes the page down: WP folds the key into the MAIN
query, the page cannot satisfy it, and the request 404s **before the grid
renders at all**. Measured on a plain page: `/sample-page/` answers 200,
`/sample-page/?author=2` answers 404.

`Loop_Filter_Auth::reserve_key()` now sits at the end of key resolution, and
EVERY key goes through it — the clean defaults, a custom-mode key, and a
builder's own `url_key` field. A reserved name falls back to the prefixed
`aae_*` spelling, which is namespaced by construction. The reserved set is read
from WordPress itself (`public_query_vars` + `private_query_vars` + every
taxonomy's and post type's registered `query_var`), with a hardcoded floor so a
CLI or early call is never LESS safe; `aae/loop_grid/reserved_url_keys` is the
escape hatch.

**Only the registered `query_var`, never the object name.** `category`
registers as `category_name`, so `?category=hoodies` is free and clean mode may
have it. Reserving names instead of query vars would take the readable spelling
away from the taxonomies that can safely hold it, which is the whole point of
clean mode.

**`aae_tax_*` and friends still parse, always** — `legacy_key` is checked
whatever the mode, so a shared link from before the setting existed keeps
working. What the config ECHOES is the resolved key, and the runtime posts that
map back, so the URL and the AJAX body never disagree about which key a filter
answers to.

**One unslash, not two.** `ajax_loop_grid_page()` unslashed the body before
decoding it and `raw_from_request()` unslashed every decoded value again.
Measured through the live stack: a search for `a\b` became `ab`, so page 2
queried a different set than page 1, and a meta choice value with a backslash
stopped matching its own authored list. `raw_from_request()` and `current()`
now take `$slashed` — true for a superglobal, false for a decoded payload.

**The AJAX handler goes through `current()` like the first render does.** It
used to re-assemble `declarations()` → `raw_from_request()` → `authorize()` by
hand, which is two copies of the authorisation pipeline that can drift. It
hands its already-decoded tree over with `prime_document()` so nothing is read
twice; `elements_for()` memoises the decoded tree per post id, because
`Document::get_elements_data()` is a `get_post_meta` plus a `json_decode` every
call and Elementor memoises neither — a page with three grids decoded the whole
blob three extra times.

**Title-only search rides WP's own `search_columns`.** The `posts_search`
rewrite REPLACED core's fragment, and core's fragment also carries
`AND (post_password = '')` for a logged-out visitor plus the `-term` exclusion
handling. A password-protected post's title and permalink therefore rendered in
the grid for anyone searching a word in its title. `search_columns` is a core
query var since 6.2 (this plugin requires 6.6): WP builds the same fragment with
one column instead of three and every guard survives. `posts_search_title_only()`
and the `posts_search` hook are both gone.

**The authoriser is told the post type the query really targets.** Both call
sites passed the raw `post_type` SETTING, which for the two special sources is
the literal `'related'` / `'current_query'`. `resolve_sort()` refuses
WooCommerce sort keys unless the type is `product` and `resolve_authors()` calls
`count_user_posts( $id, $post_type )` — so on a WooCommerce shop archive, a
Current Query grid and the case the code's own comments call out as mattering
most, a price sort and an author filter were both dropped in silence.
`AAE_A_Loop_Grid::effective_post_type()` resolves `related` through the anchor
post and `current_query` through the query vars, falling back to the taxonomy's
own `object_type` — `/product-category/x/` parses to just `[product_cat => x]`
and names no post type at all.

**`postId` is the document; `contextId` is the post being read.** M1 changed
pagination's `postId` from `get_the_ID()` to the render context's
`document_id`, which is right for finding the grid in saved data and wrong for
the Related source's anchor. The two were the same value until a grid sat in a
theme-builder template, where relatedness would have anchored on the template.
The render context, the pagination config and `loop-grid.js` now carry both.

**Sticky First yields only to a sort that actually CHANGES the order.** The
bypass tested for a sort key being present, and a Sort widget writes its
selected option into the URL on every render — including the option that
matches the grid's own order. So the Sticky First switch silently did nothing on
any page carrying a Sort widget, even for a visitor who never touched it.
`sort_overrides_order()` compares the resolved orderby and order against what
the builder saved; a lookup-table sort (price / popularity / rating) has no
builder equivalent and always wins.

#### DANGER — the dashboard button is a PRUNE, and must never become a flush

`flush_known_taxonomies()` shipped as `delete_option( 'aae_loop_grid_known_taxonomies' )`
behind a button labelled "Flush Cache". That row is not a cache. It is the
add-only evidence that keeps a `tax_<slug>` prop declared while its taxonomy's
plugin is off, and `Props_Parser::validate()` erases any prop the schema does
not declare on the next save — so one click on a control that reads as harmless
re-armed the measured data-loss bug the ratchet exists to prevent.

`AAE_A_Loop_Grid::forget_unused_taxonomies()` replaces it: a slug is forgotten
only when it is **unregistered AND unreferenced**, the second half being one
`LIKE '%"tax_<slug>"%'` against `_elementor_data` per candidate (candidates are
the unregistered ones only, so the scan is small). The response says what was
kept and why, and the card now reads **Remembered Taxonomies / Forget Unused**.
Newly registered taxonomies need no button at all — `get_query_taxonomies()`
unions them live and the memo is per request.

**The ratchet no longer writes from a visitor's page view, and no longer
compares labels.** `$tax->label` is localised, so a bilingual site rewrote the
row on every request served in the other language, flip-flopping forever — and
the WPML/Polylang commit landed in the same release. Only `object_type` is
compared now, and the write is gated on `may_record_taxonomies()`: admin or the
Elementor editor. A prop can only be SAVED from there, so a visitor's request
has nothing to contribute.

**Two smaller ones, both in the settings form.** The panel documented a range as
`?price=10-50` while `parse_range()` only accepts `min..max`, so anyone
following the shipped example got a filter that was dropped in silence. And
every custom-key field was pre-filled, which meant a per-key value always won
over the Prefix field beside it and the prefix could never apply to anything the
form displayed. The fields are built from one `CUSTOM_KEYS` table now, start
EMPTY with the fallback as a placeholder, and include the `onsale` / `featured`
keys the PHP always supported. A per-TYPE override (`custom_tax`, `custom_meta`)
is deliberately NOT read: it would hand every taxonomy on the site one key and
merge Colour and Size into a single filter.

**WooCommerce catalog visibility stays unconditional, with a way out.** Applying
it to every product query is what makes a Loop Grid agree with every other
product listing WooCommerce draws, but it does change what an existing grid
renders — a strip deliberately pinning catalog-hidden products, say.
`aae/loop_grid/woo_visibility` is the filter for that site.

**`register_query_hooks()` and `Loop_Query_Woo::register()` are deleted.** They
were a second, never-called registration path for filters `Atomic::init_hooks()`
already hooks, and `posts_search_title_only()`'s docblock claimed they were the
live one. The first person to follow that comment would have double-registered
`posts_clauses` and appended the lookup-table JOIN twice. `QV_PRICE` / `QV_SORT`
are public now; the gate still spells them as LITERALS, because reading the
constant would mean loading the element class on every WP_Query on the site, and
`verify-loop-filter-seam.php` asserts the pair still matches.

Suites after M1.5: `verify-loop-filter-seam.php` (103), `verify-loop-filter-frontend.mjs`
(25), `verify-loop-filter-editor.mjs` (9), plus `verify-loop-grid-settings-ui.mjs`
(9 — the dashboard popup; needs a fresh `auth-aae.json`, and landing on wp-login
means run `refresh-auth.mjs` first, not that the dashboard is broken).


## Loop Filters — M2: the Taxonomy Filter, the first widget a visitor touches (2026-09-11)

M1 left the server able to accept a filter and nothing able to send one. This is
the first of the visible half: `e-aae-a-loop-filter-tax`, and it is **PRO-owned**
— it lives in `animation-addons-for-elementor-pro/inc/AtomicV4/Widgets/LoopFilters/`.

| Piece | Where |
|---|---|
| The widget | **PRO** `inc/AtomicV4/Widgets/LoopFilters/class-aae-a-loop-filter-tax.php` + its twig |
| Its styling | **PRO** `assets/scss/loop-filters.scss` → `assets/atomic/css/loop-filters.css` (webpack) |
| Registration | **PRO** `AtomicV4\Widgets\Bootstrap::WIDGETS` + `cards()`, through free's `aae/atomic/*` filters |
| What it declares against | **FREE** `Loop_Filter_Auth` — the authoriser, which decides whether a URL is honoured at all |

**Free registers nothing for it, and there is no gate.** (`Pro_Gate` / `Pro_Gated` were removed on 2026-12-19.) An earlier
revision of this section put the widget in free with the `Pro_Gated` trait,
citing the old rule that Elementor's atomic registry is free-plugin territory.
**That rule is out of date** — `AtomicV4\Widgets\Bootstrap` has owned twelve
atomic slugs from Pro since free 4.1.0, through four `aae/atomic/*` filters, and
none of them uses `Pro_Gated` because a Pro-owned widget is simply absent
without a licence. Read that class's header before re-litigating this.

**What the split buys, and what it costs.** The AUTHORISER stays free on purpose:
it is what makes a filtered URL safe, and the Loop Grid itself depends on it, so
it must keep working whatever happens to a licence. The widget being Pro means a
lapsed licence costs the filter UI and the saved instances of it — see the
data-loss WARNING in `AtomicV4\Widgets\Bootstrap`'s header, which applies here
word for word and is inherent to any Pro-owned element type.

**It renders LINKS, not a form, and that is the design.** Every term is an `<a>`
whose href is this page's URL with that term toggled into the widget's url_key.
So the base feature needs no JavaScript at all: the link is shareable,
crawlable, survives the back button, and lands on the same server render the M1
authoriser already filters. Pro's runtime will upgrade the same links to instant
AJAX by intercepting the click; with Pro's script absent they still navigate. A
control that only works once a script has arrived is a control that silently
does nothing on the pages where it did not — and `verify-loop-filter-widget.mjs`
runs one case with scripting switched off for exactly that reason.

**The url_key is READ BACK from the authoriser, never recomputed.** The widget
asks `Loop_Filter_Auth::declarations_for_document()` for its own entry and takes
the `url_key` from there. Recomputing it here would be a second copy of the
rule — including the reservation fallback — and a disagreement between the key a
link is built with and the key the authoriser reads is a filter that looks
perfect and never applies.

**An empty `target_grid` means "the grid on this page".** `declarations()` now
matches an empty target against any grid, and the widget resolves the page's
only grid for its own link-building. That is what makes the widget work the
moment it is dropped; a page with two grids is exactly where a builder fills the
field in. It is not a loosening of the gate — the declaration still offers only
what the widget itself declares.

**The Chosen list is `terms_<taxonomy>`, one prop per offered taxonomy.** The
chips control resolves its taxonomy when controls are built, which happens once
per widget TYPE and not per instance, so a single shared `terms` control could
never know which taxonomy this instance picked. Same shape the Loop Grid already
uses, same `'in' + hide` dependency polarity (the 4.1.x evaluator applies the
effect when the clause is NOT met, so it reads as "hidden unless"). `declare()`
reads `terms_<taxonomy>` and falls back to a plain `terms`.

**The term list is computed in `get_atomic_settings()`, and the twig assumes it
may be missing.** An atomic twig also renders CLIENT-SIDE in the editor canvas
through Twing, where nothing PHP computed exists; `get_atomic_settings()` is the
only seam a LEAF widget has. `settings._ready` is what tells "PHP ran and this
taxonomy genuinely has no terms" apart from "this is the canvas", and the canvas
branch draws three pulsing dots so the element stays visible and selectable
instead of collapsing to a zero-height box nobody can click.

**`esc_url_raw`, never `esc_url`, for an href a twig will print.** Twig escapes
for the attribute itself, and `esc_url` has already turned every `&` into
`&#038;` — the two passes compose into a literal `&amp;#038;` that no browser
reads as a separator. Measured on the fixture before the fix.

**A term link never carries the page number.** `href_for()` strips `aae_page`
and `paged`: page 4 of the old result set is meaningless once the set changes,
and usually does not exist.

### DANGER — `_elementor_element_cache` replays a page without your new widget

Registering the widget, enabling it, and confirming through three separate
probes that Elementor knew the type still left the front end rendering nothing,
because Elementor keeps a RENDER cache in `_elementor_element_cache` post meta
and replays the previous HTML with no page cache involved at all. A page saved
before a type existed therefore keeps rendering without it, and the widget looks
broken when it is merely absent from a stale copy. `do_action(
'elementor/core/files/clear_cache' )` does NOT clear it — that is the CSS cache.
`make-loop-filter-page.php` now deletes the meta explicitly. Cost an hour.

Two smaller traps from the same session:

- **A leaf widget saves as `elType: 'widget'` plus a `widgetType`**, not as a
  bare elType. The authoriser reads `widgetType ?? elType` and sees both shapes;
  the RENDERER does not, so a filter written as a bare elType is skipped in
  silence. The fixture wrote the wrong shape and the widget drew nothing.
- **A new widget arrives INACTIVE.** `'default' => true` in the registry is
  documentation only — nothing seeds `aae_atomic_widgets` — so a fixture page
  holding one renders nothing until it is switched on.
  `enable-loop-filter-widgets.php` does that for the suites.

### Testing it

`verify-loop-filter-widget.mjs` (22 checks) builds its own fixture and switches
the widget on, because the sibling suites DELETE the page when they finish — a
suite that assumed it was already there measured an empty document and reported
the widget as broken.

Two assertion traps it documents. Its no-JavaScript case filters by the BETA
term, not ALPHA: the unfiltered first page already happens to be the two Alpha
posts, so asserting on Alpha would pass whether or not anything had happened.
And it FOLLOWS the href rather than clicking it — `force: true` only skips the
actionability wait, the event still lands at the element's centre point where
this theme's preloader overlay is sitting, so the overlay eats the click and the
page never navigates.

Suite counts after M2 slice 1: seam 103, frontend 25, widget 22, editor 9,
settings UI 9.

## Loop Filters — M2 slice 2: instant filtering, and where the PRO half lives (2026-09-11)

The term links work on their own. This is the licence's half: the same links,
applied without a reload. It lives in
`animation-addons-for-elementor-pro/inc/AtomicV4/LoopFilters/` +
`pro/src/modules/atomic-v4/loop-filters.js`.

| Piece | Plugin | Why there |
|---|---|---|
| the widget class, props, panel, twig, CSS | **PRO** | `AtomicV4\Widgets\Bootstrap` registers it through free's `aae/atomic/*` filters, the same route twelve other Pro widgets already take |
| the runtime that makes it instant | **PRO** | beside the widget it enhances |
| `Loop_Filter_Auth`, the authoriser | **free** | it decides whether a filtered URL is honoured AT ALL, and the Loop Grid depends on it — it has to keep working whatever happens to a licence |
| the endpoint, the grid config, the events | **free** | plumbing the Loop Grid owns; all of it inert with no filter widget on the page |

**POST a URL, get back that URL's render.** The runtime decides no filter state
of its own. It takes the href the SERVER built, hands the endpoint
`path=/page/?category=x`, and swaps in what comes back — grid cells AND filter
widgets. So an instant filter and a full page load of the same link are the
same render by construction, not by two implementations agreeing. Every rule
about which terms read as selected, where a link points next, whether Clear
appears, what the counts say and which values are allowed stays in PHP, stated
once. `verify-loop-filter-instant.mjs` asserts exactly that: filter instantly,
snapshot everything, hard-navigate to the identical URL, snapshot again, require
the two to be identical.

Three free-side seams were needed, all neutral, all inert without Pro:

- **`Loop_Filter_Auth::set_request_url()` / `request_url()` / `request_args()`.**
  A filter widget re-rendered inside admin-ajax reads `$_SERVER['REQUEST_URI']`
  = `/wp-admin/admin-ajax.php` and an empty `$_GET`, so it would find no active
  terms and point every link at the endpoint. One value answers both halves of
  that question. `request_args()` is ALWAYS unslashed — including the `$_GET`
  case, which WordPress leaves slashed — so a caller cannot get it right for one
  source and wrong for the other. `set_request_url()` accepts same-host only,
  caps length, refuses traversal, and RETURNS whether it took the value: a
  caller handed a URL it rejected must refuse the request, because silently
  rendering a different page than the one asked for is the confusing failure.
- **The grid publishes its own identity.** `AAE_A_Loop_Grid::endpoint_config()`
  is now the one builder for grid id / declaring document / viewed post /
  captured query vars / active filters / nonce / endpoint, used by BOTH the
  Pagination child and the Loop Layout element. Until this existed a grid with a
  filter and NO pagination — a six-item portfolio with a category filter — had
  no identity anywhere in the DOM and nothing could address it.
  **The layout's attribute is `data-aae-grid-config`, NOT `data-aae-config`**:
  the pagination already uses that name for a different shape (it carries
  method/current/total too), and two elements answering one attribute name with
  two contracts breaks anything selecting on the name alone. It broke four
  assertions in `verify-loop-filter-frontend.mjs` within the hour.
- **`filters_html` in the AJAX response**, behind `with_filters=1` so the
  pagination runtime — which changes the page, never the filter state — pays
  nothing for it. `Atomic::render_loop_filters()` renders them.
  **It must `switch_to_document()` first**: a filter widget asks
  `current_document_id()` which document declares it, and admin-ajax has neither
  a current document nor a global post, so without the switch every widget
  resolves nothing and renders an empty list. `switch_to_document()` only swaps
  Elementor's own pointer — it touches no post globals, so it cannot disturb
  anything around it.
- **`aae:loop-grid:updated`**, a CustomEvent free's `loop-grid.js` listens for
  (`{ grid, filters, paged, maxPages }`). A filter changes the result SET, so
  the bar is now paging a different list: new page count, and new filters to
  carry or page 2 comes back from the unfiltered set. Pro fires it; with Pro
  absent it never fires.

**The runtime keeps exactly one piece of state, and it is not a filter.**
`CURRENT` is the URL whose render is on screen. On `popstate` the browser has
ALREADY moved the location to the entry being restored, so diffing against
`window.location` compares the new URL with itself, finds nothing changed, and
the back button silently does nothing. Measured — the back-button case failed
until `CURRENT` existed.

**Only the grids whose own filter keys changed are re-rendered.** `aae_page` is
shared across the page, so refreshing a second, unrelated grid would quietly
throw away the page its visitor was on.

**Every failure path ends in following the link.** A network error, a non-2xx, a
cross-origin href, a modified click, a missing grid config, an ambiguous target
with several grids: all fall through to an ordinary navigation. The control is a
link, so the worst case is that it behaves like one. `verify-loop-filter-instant.mjs`
runs a case with the Pro script's request ABORTED to prove it.

The Renderer splices nothing — the widget already renders every hook the runtime
keys on, because those hooks are what make it work with no JavaScript. The only
decision left is whether the page gets the runtime, and it reads the type list
from **`Loop_Filter_Auth::FILTER_TYPES`** (free) rather than carrying a copy.
That constant is already the canonical answer to "what is a filter widget" — it
is the list the SERVER will accept a filter from — so every filter widget added
later is picked up with no change on the runtime side at all.
**No dependency is declared on `aae-a-loop-grid-js`**: WordPress silently skips
printing a script whose declared dependency was never registered, and nothing
crosses the boundary until a visitor clicks.

### WooCommerce and ACF are installed now (2026-09-11)

`development.local` runs **WooCommerce 11.1.0** and **ACF 6.8.10**. The M1 note
that the WC adapter was "unverified live" no longer holds — `verify-loop-filter-seam.php`
now exercises it for real: catalog visibility on every product query, price
through the lookup-table query var rather than `_price` meta, in-stock as a
`_stock_status` clause, the `aae/loop_grid/woo_visibility` escape hatch, and a
non-product query left untouched.

Two traps from installing it without WP-CLI (`install-test-plugins.php` drives
WordPress's own `Plugin_Upgrader`):

- **`activate_plugin()` reported "The plugin generated unexpected output" and
  the plugin was active anyway.** Core appends to `active_plugins` BEFORE firing
  the activation hook, and the "output" was WP_DEBUG's own
  `_load_textdomain_just_in_time` notice. Check the state, do not trust the
  return.
- **A CLI activation does not finish the install.** `wp_woocommerce_attribute_taxonomies`
  did not exist and every request logged a DB error. `WC_Install::install()`
  finishes it.

**The suite must branch on whether WooCommerce is running, not assume.** Five
assertions read "WooCommerce not installed here" and started failing the moment
it was — while the block they lived in stopped testing the adapter at all, which
is the half that only exists on a site that has it. Same lesson as the kit-import
suites: assert relative to what the site actually has.

Suite counts after M2 slice 2: seam **107**, frontend 25, widget 22, **instant
25**, editor 9, settings UI 9.

> Unrelated, found while sweeping: `verify-loop-grid-perf.php` wraps its slider
> page-count regression in `if ( $page )` against the `aae-v4-widgets` fixture,
> which no longer exists — so three assertions silently vanished and the run
> still printed a clean 12/12. It now fails loudly instead. Check for this shape
> whenever a suite's count drops.

## Loop Filters — M2 rest + the link-shaped M3 half (2026-09-11)

Five more widgets, all **PRO-owned** in `pro/inc/AtomicV4/Widgets/LoopFilters/`,
and the two demo pages that prove the feature is finished enough to build a site
with: `/aae-demo-blog/` and `/aae-demo-shop/`.

| Widget | Type | What it is |
|---|---|---|
| Loop Filter: Author | `e-aae-a-loop-filter-author` | filter |
| Loop Filter: Field | `e-aae-a-loop-filter-meta` | filter — price, rating, stock, on sale, ACF, custom field |
| Loop Sort | `e-aae-a-loop-sort` | filter |
| Loop Result Count | `e-aae-a-loop-result-count` | **readout** |
| Loop Active Filters | `e-aae-a-loop-active-filters` | **readout** |

**Sort and the Field filter are M3 work brought forward, because a shop page
cannot exist without them** — the M2-rest widgets alone would have produced a
catalogue, not a shop. Both turned out to be link-shaped after all, which is why
neither had to wait for the runtime's submit path (see the price note below).

All five extend `Loop_Filter_Widget_Base` (Pro), which owns the four questions
every one of them asks — which grid, which url_key, what is selected, where does
this link go next. Answering those five times is how a control ends up building
links with a key the authoriser does not read. The Taxonomy Filter was refactored
onto it in the same pass.

### A READOUT is not a filter, and the difference is load-bearing

Result Count and Active Filters declare nothing and are deliberately **absent
from `FILTER_TYPES`** — the authoriser must never read a value for a widget that
offers no choices to legitimise it. But they describe the filtered result, so a
filter change makes them stale exactly as it makes a filter widget stale. Hence
a second list:

- `Loop_Filter_Auth::READOUT_TYPES` — the two of them.
- `Loop_Filter_Auth::RERENDER_TYPES` — filters **plus** readouts, and the single
  answer to "what does a filter change invalidate". Two consumers read it and
  neither re-derives it: free's `render_loop_filters()` (via `rerender_ids()`,
  which matches a readout by its `target_grid` the way `declarations()` matches a
  filter's) and Pro's `Renderer`, which now decides on it whether a page gets the
  instant runtime — an Active Filters bar renders removal LINKS, so it needs the
  runtime as much as any filter does.

Active Filters shows the **authorised** state, never the URL: its chips come from
the summary's `filters` map, which is what came back OUT of the authoriser. A
"remove" control for a filter that was never applied tells the visitor the result
set is narrower than it is.

### The shared grid summary — the seam a sibling widget needed

`Render_Context` reaches DESCENDANTS of the grid only. A Result Count is a
sibling, and on every real page it sits ABOVE the grid, so at the moment it
renders the grid has computed nothing at all.

`AAE_A_Loop_Grid::summary_for( $document_id, $grid_id )` is the answer, memoised
per request: total, max_pages, paged, per_page, post_type and the active filter
map, built from the SAME saved settings through the SAME builder the grid uses.
Whichever of the two asks first pays for the count and the other reads it back,
so **the caption can never claim a different total than the grid beneath it** —
and the count is paid for at most once per grid per request (asserted: a second
ask issues 0 SQL).

Three places prime or read it, and all three matter:

- `define_render_context()` **peeks first** (`peek_summary()`) and reuses a
  readout's numbers rather than re-counting; otherwise it computes and primes.
- It also counts when `has_readout_sibling()` — a Result Count with no pagination
  and no active filter was the one shape where nothing had asked for a total, so
  the widget would have had to run its own second scan.
- `ajax_loop_grid_page()` primes from the numbers the request already paid for,
  so a re-rendered readout cannot answer a *different* count inside one response.

`only_grid_id()` and `post_type_for()` moved into the grid class for the same
reason: every filter and every readout asks "which grid", and two implementations
of that is a control reporting on a different grid than the one beside it.

### A price filter with no slider, and why that was the right call

> **Superseded in part (2026-09-11).** The slider shipped — see *M3: the two
> controls that are FORMS* below. Everything this section says about BUCKETS
> still holds and buckets are still the default; what changed is that a form
> turned out to be a perfectly honest no-JavaScript control, which is what the
> last paragraph here was waiting for.

A two-handled range slider is a FORM CONTROL: no href, so it cannot be a link,
and it does nothing until a script binds it. **Buckets** — "Under 50", "50 –
120", "200 and up" — are ordinary links, are what visitors actually click on most
shops, and are shareable and crawlable. They go through the existing `mode=range`
path and send the identical `min..max` value a slider eventually will.

**The buckets are display; the BOUNDS are the gate.** `Loop_Filter_Auth` still
clamps any incoming range to the widget's own Min/Max, so a hand-typed
`?price=0..999999` is bounded whether or not a bucket for it was ever drawn.
Never move the bounds into the bucket list.

The widget's SHAPE (range / choice / toggle) is read from the DECLARATION, not
the panel: an ACF field resolves its own mode, so trusting the panel's `mode`
would draw price buckets over a true/false field.

### The sort catalogue lives in the authoriser

A Sort panel that makes a builder hand-write `{"key":…,"orderby":…}` JSON is not
a panel. `Loop_Filter_Auth::SORT_CATALOGUE` names ten sorts, the widget offers
them as switches (`sort_<key>` plus an optional `label_<key>`), and
`declare_type()` builds the option list from them. The `options` JSON contract
still works and still **wins on a key collision** — it is the more specific
statement, and it is the only way to sort by an arbitrary meta key.

It lives in free beside the whitelist it draws from because "which sorts exist"
is an authorisation question before it is a panel question: a key the visitor
sends has to mean the same thing on the server as it did in the switch. Only the
WORDING is in Pro (`AAE_A_Loop_Sort::catalogue()`, public so the Active Filters
chip can name an applied sort — otherwise a chip reads `price_asc` beside a
control reading "Price: low to high").

price / popularity / rating are `Loop_Query_Woo::SORT_KEYS` and are refused
unless WooCommerce is running AND the grid queries products, so offering them on
a blog grid costs nothing but an option that never resolves.

### Things that will bite

- **A widget that renders NO NODE when empty can never be brought back.** The
  runtime finds an element by id and replaces it; Active Filters therefore always
  renders its wrapper and uses the `hidden` attribute for "hide when nothing is
  applied". That needs an explicit `.elementor .aae-a-loop-active-filters[hidden]
  { display: none !important }` — the atomic base style sets `display: flex` at
  (0,2,0) and beats the user-agent `[hidden]` rule on a tie, the same trap the
  form's nav buttons already document.
- **`Textarea_Control` binds to a STRING prop, not a String_Array** (see
  `AAE_A_Form_Country`'s option list). The Field filter's `choices` / `buckets`
  are strings for that reason, and the authoriser splits either form — a newline
  string cast with `(array)` becomes ONE choice containing newlines, which
  matches nothing and says nothing.
- **A `private` method in a subclass cannot narrow a `protected` one in the
  base.** Refactoring the Taxonomy Filter onto `Loop_Filter_Widget_Base` fataled
  on `own_declaration()` for exactly that, and the fatal is at CLASS LOAD, so
  every page carrying the widget 500s at once.
- **Do not assert that `price_desc` is the reverse of `price_asc`.** A 6-of-12
  grid shows two different HALVES of the catalogue, not mirrored lists. Assert
  the head of each order against the real cheapest/dearest, and that the page is
  monotonic.
- **A control bound to a prop the schema does not declare is erased by
  `Props_Parser` on the next save**, so panel copy goes through
  `AAE_Notice_Control`, never a `Text_Control` bound to some `_note` key.
  `Section::set_description()` renders nothing at all in the shipped panel.
- The Author filter offers only people who have **published** the grid's post
  type — the same test the authoriser applies to an incoming nicename, so the
  list and the gate cannot disagree. Ids are refused on both sides: an endpoint
  that turns `?author=7` into a result set is a user-enumeration oracle.

### Presets

16, in `pro/inc/AtomicV4/Widgets/LoopFilters/presets/`, generated by
`E:\Local Testing\make-loop-filter-presets.php` rather than hand-written — the
atomic style envelope is the half that fails silently (one invalid key voids the
WHOLE definition with no error), so the shapes are declared once there and every
file is built from them. All six widgets get a Presets section from
`Loop_Filter_Widget_Base::presets_section()`; one picker stub serves the family
because the picker is passed nothing from PHP and fetches by the SELECTED
element's type. Verified resolving through the real `Local_Fallback`, which
derives a Pro widget's preset directory from its absolute registry `file`.

### The demo pages

`E:\Local Testing\make-loop-demo-pages.php` (`blog` / `shop` / `cleanup`) builds
`/aae-demo-blog/` — 12 articles, 3 categories, 3 real authors, with category +
author + sort + count + chips — and `/aae-demo-shop/` — 12 WooCommerce products
with prices, sale prices, stock states, featured flags and ratings, filtered by
category, price, rating, stock and on-sale.

**Writing the product meta is not enough.** Featured, rating and out-of-stock are
recorded in the `product_visibility` taxonomy, which is what `Loop_Query_Woo`
reads, and the price filter reads ONLY `wc_product_meta_lookup` — so the fixture
sets the visibility terms explicitly and calls `$product->save()` to rebuild the
lookup row. Without that the filters agree with nothing, which reads as a broken
filter rather than a missing index row.

Measured on the shop page: 12 products, `?price=..50` → 3, `?onsale=1` → 4,
`?stock=1` → 10, `?rating=5` → 3, and `price_asc` orders 28 < 38 < 45 < 52 < 89 <
116 — the sale price, not the regular one, because the lookup table holds the
effective price. That is what a shop should do.

Note the shop's category filter answers to `aae_tax_product_cat`, not
`product_cat`: `register_taxonomy()` defaults `query_var` to the taxonomy name,
so the readable spelling is RESERVED and borrowing it would 404 the page before
the grid rendered. Price, rating, stock, onsale and sort all keep their readable
keys. That is the M1.5 reservation rule doing its job on a real page.

Suites after this slice: seam 107, frontend 25, widget 22, instant 25, editor 9,
settings UI 9, **readouts 75** (`verify-loop-readouts.php`, which asserts against
the demo pages themselves and checks every count against a hand-written WP_Query
— a readout and a grid agreeing on a wrong number must not pass).

### Designing the demo pages — four things that were wrong everywhere (2026-09-11)

The demo pages were rebuilt as real designs (`make-loop-demo-pages.php` +
`demo-art.php`), and the exercise found four defects that a bare fixture can
never surface. Three of them are in the PRODUCT, not the demo.

**`e-div-block` ships `padding: 10px`, and nothing says so.** Every wrapper that
does not set padding quietly gains 10px on all four sides. It shows up as a
nested group sitting 10px right of its siblings, and otherwise as a slackness
across the whole layout that reads as "not quite aligned" rather than as any one
thing being wrong. **Any programmatic atomic layout must set `padding` explicitly
on every structural div**; `ui_stack()` / `ui_row()` in the demo builder do it
once so no caller has to remember.

**A theme's content CSS outranks a widget's own, and by a lot.** Measured on this
site's theme: `.page-template-default .builder--page-details ul li { list-style:
disc }` is (0,3,1) and `… a { text-decoration: underline }` is (0,2,1), while the
filter family's rules were single classes at (0,1,0). Every filter rendered
bulleted, underlined and indented 20px. `loop-filters.scss` now ends in a
**theme-armour block** scoped `.elementor .e-atomic-element.<root> ul.<list> > li`
(0,4,2) whose every declaration merely re-states a value set above. No
`!important` — that would also beat the builder's Style-panel output, which must
always win. **Any atomic widget rendering `ul`/`li`/`a` needs the same armour.**

**A filter heading is a LABEL, and the Style panel cannot reach it.** Atomic
styles have no descendant selector, so the heading's typography is decided in the
stylesheet or nowhere; 600-weight body text was the weakest possible reading of
the role. It is now a real label — but deliberately NOT `text-transform:
uppercase`, because a transform rewrites the builder's own words with no way to
switch it off. The demo types its titles in the case it wants.

**One label, one owner.** The demo first rendered its own eyebrow headings and
set every widget's `title` to `''`. That looked identical and broke four
assertions, because the heading the authoriser records in its declaration — the
text an Active Filters chip groups by — was no longer the text on screen. The
widget's `title` is the label; a second one beside it is a second source of
truth.

#### The art generator, and the staleness trap it walked straight into

`demo-art.php` draws every cover with GD at 2× and downsamples (GD does not
antialias filled shapes, so a circle drawn at final size has stepped edges).
Covers are deterministic per title, so a rebuild is a no-op.

**"The file exists" is not "the art is current".** `art_attach()` originally
skipped drawing whenever the JPEG was on disk, so every change to a drawing
routine was invisible until someone cleared the uploads folder by hand — the page
kept showing the previous art while the source said otherwise, which reads as the
new code not working rather than as never having run. It now redraws whenever
`filemtime( art file ) < filemtime( __FILE__ )`. `art_cleanup()` also sweeps
orphan JPEGs by glob, because `wp_delete_attachment()` only removes what
`_wp_attached_file` points at and a file written but never attached survives.

Two drawing bugs worth not repeating: a gradient that offsets each row sideways
to fake a diagonal leaves the canvas **unpainted at two corners** — black wedges
that read as a broken image; and one palette per category makes four articles in
that category look identical, so the palette is rotated around the colour wheel
by a per-TITLE amount and the composition is one of three genuinely different
layouts rather than one layout with the shapes moved about.

#### A suite must not hardcode its fixture's copy

`verify-loop-readouts.php` asserted `'Topic' === $decl['label']` and grepped for
`'Price: low to high'`. Redesigning the demo — changing only wording — produced
four failures on a completely correct plugin. The assertions now read the
expected value out of the saved document (`setting_of()`) and compare it against
what the authoriser recorded, which still catches the real regressions (label
dropped, wrong source, a slug leaking through where a name belongs) while
surviving a copy change. **Assert the relationship, not the string.**

Suites after this pass: seam 107, frontend 25, widget 22, instant 25, editor 9,
settings UI 9, **readouts 76**.

## Loop Filters — M3: the two controls that are FORMS (2026-09-11)

The last two of the nine widgets, and the only two that cannot be links:
**Loop Search** (`e-aae-a-loop-search`, PRO, new) and the **range SLIDER**
(`range_style = slider` on the existing Field filter). Both were blocked on the
same thing — a submit path in `pro/src/modules/atomic-v4/loop-filters.js` — and
both land with it.

| Piece | Where |
|---|---|
| The Search widget | **PRO** `inc/AtomicV4/Widgets/LoopFilters/class-aae-a-loop-search.php` + twig |
| The slider | **PRO** same folder, `range_style` / `step` / `range_prefix` / `apply_text` on `class-aae-a-loop-filter-meta.php` |
| Shared form plumbing | **PRO** `Loop_Filter_Widget_Base::form_action()` + `carry_fields()` |
| Submit + slider runtime | **PRO** `loop-filters.js` — `formTarget()`, `onSubmit()`, `onInput()`, `enhanceRanges()` |
| The wire format | **FREE** `Loop_Filter_Auth::join_separator()` |
| Slider track bounds | **FREE** `Loop_Query_Woo::price_bounds()` |

**A `<form method="get">` IS the link-equivalent for typed input**, and that is
the whole design. The browser composes exactly the URL a link would have
carried and navigates to it, so with no JavaScript the control lands on the same
server render the M1 authoriser already filters — it is not a degraded path, it
is the same path. Pro's runtime then intercepts the submit the way it already
intercepts a click. `e-aae-a-loop-search` was already in `FILTER_TYPES` from M1,
so the authoriser, `RERENDER_TYPES` and Pro's `Renderer` all picked it up with
no change: the runtime enqueues itself on a page carrying one.

### How a form expresses a range — one key, two boxes

A range is ONE url_key holding `min..max`. A form has TWO boxes. There is no
way to compose the one from the other in HTML, and every obvious answer is
worse than it looks:

- a second URL spelling (`price_min` / `price_max`) has to be reserved against
  WordPress's own query vars, explained, and kept in step with the first;
- one text box the visitor types `10..50` into is not a control anybody uses;
- a hidden field written by JavaScript is not a control at all without it.

So both boxes carry **`name="<key>[]"`**, which arrives as an ARRAY, and
`Loop_Filter_Auth::join_separator()` joins a RANGE declaration's array with
`..` instead of a comma. `?price[]=&price[]=50` and `?price=..50` are then the
same filter, proven against the live page. A taxonomy or choice array keeps its
comma — that is a LIST and always has been.

Three properties fall out of that and are asserted:

- **empty boxes clear the filter** rather than sending a bare `..`, which
  `parse_range()` refuses (so the key is simply dropped);
- **a third value is refused, not truncated** — inventing a meaning for it is
  how an array key becomes a way past `parse_range()`;
- **the bounds are still the gate.** The slider's `lo`/`hi` decide where the
  track is DRAWN. Whatever arrives is clamped to the widget's own Min/Max
  exactly as a hand-typed URL is, and the form shape changes nothing about it.
  Never move the gate into the drawing.

The runtime's enhanced submit writes the canonical single-key spelling
(`price=10..50`) so the URL bar and a shared link stay readable. Both spellings
reach an identical filter; that equality is a test, not a convention.

### DANGER — a GET form REPLACES the whole query string

This is the one thing a form does that a link never could, and it fails
silently: submit a search and every other filter on the page is gone, with the
page looking like it worked. `carry_fields()` re-states the rest of the current
query as hidden inputs on every form (dropping `aae_page`/`paged`, for the same
reason a term link does). **The widget's own key AND its legacy `aae_*` spelling
are both excluded** — the authoriser reads the legacy key whatever the site's
URL mode, so a stale `?aae_s=` re-posted as a hidden field beside the live box
would beat what the visitor just typed.

`form_action()` is the PATH alone for the same reason: an action carrying a
query string would fight the hidden fields.

### The slider is enhancement, and the number boxes are the control

With no script the slider renders as two number boxes and an Apply button —
usable, and posting the identical value. The runtime then appends two real
`<input type="range">` handles over the track (real range inputs, so keyboard
operation and screen-reader announcement come free) and reveals the track,
which is `display: none` until a handle exists. Rules worth keeping:

- **Handles may meet but never cross.** An inverted range matches nothing and
  the server drops it, leaving a slider that visibly moved and did nothing.
- **A handle left at its own bound writes an EMPTY box**, not that number —
  otherwise every drag pins both ends into the URL and `?price=0..200` reads as
  a filter when it is the whole catalogue.
- **`change`, not `input`, submits** — once per drag or arrow-key settle, never
  per frame. Typed values still wait for Apply or Enter.
- **The number boxes are the source of truth** in both directions; the handles
  mirror them. One state, not two.

**`Loop_Query_Woo::price_bounds()` answers a DRAWING question only.** A builder
who has not typed bounds should still get a usable track rather than two bare
boxes that read as the slider being broken, so a WooCommerce price slider asks
the catalogue (one memoised aggregate over `wc_product_meta_lookup`, paid only
by a page that draws one). Deliberately store-wide rather than scoped to the
grid's current filters: a track whose ends move on every category click makes
the handle positions mean something different on each render, and the visitor's
own selection appears to jump.

### Search as you type replaces its history entry

`live` is off by default: applying on every keystroke is a request per
character. When on, the runtime debounces ~420 ms and calls
`history.replaceState`, not `pushState` — one entry per pause in typing turns
the back button into a character-by-character rewind of a word nobody wants to
revisit. An explicit submit still pushes.

**DANGER — the re-render replaces the input being typed into.** Every filter
widget is re-rendered after a filter change, which is what keeps selected
states, counts and carried hidden fields honest; for a list of links that costs
nothing, and for a search box it is destructive. `captureFocus()` /
`restoreFocus()` in `swapFilters()` identify the control by its ROLE within the
widget (`data-aae-range-role`, `.aae-a-loop-search-input`) rather than by node,
and restore focus, caret and — importantly — **the visitor's own value over the
server's echo of it**. The request was sent some keystrokes ago; painting what
was true then is the classic laggy-search bug.

### Things that will bite

- **`range` is a Twig FUNCTION.** The slider's twig variable is `slider` for
  that reason. A `{% set range = … %}` is asking for a collision that reports as
  a template error with no obvious cause.
- **The canvas needs its own render, and a slider CAN have one.** A term list
  cannot be drawn client-side (the terms come from PHP), which is what the
  placeholder dots are for — but a slider's bounds and step ARE panel props, so
  the twig builds a preview from them. It renders as a `<div>` with **nameless**
  inputs and a `type="button"` Apply, because a stray Enter inside the canvas
  would navigate the iframe away from the document being edited. The search box
  does the same. The runtime never binds handles in the editor: a live slider
  would fire filter requests while somebody is styling it.
- **Themes style form controls at least as hard as they style lists.** The
  theme-armour block at the end of `loop-filters.scss` grew `form`, `input` and
  `button` selectors for the same (0,2,1)-beats-(0,1,0) reason the `ul`/`li`/`a`
  ones exist. Still no `!important` — that would beat the Style panel too.
- **A search box must not dim under its own cursor.** The family's `is-loading`
  state fades every widget; `.aae-a-loop-search.is-loading:focus-within` opts
  out, because the text being read back while typing is the one thing that has
  to stay crisp.
- **Chrome draws its own ✕ in a `type="search"` input.** It sits beside ours and
  clears the field without submitting — two controls that look alike and do
  different things. `appearance: none` on `::-webkit-search-cancel-button`.
- **The focus ring goes on the BOX, not the input.** The wrapper has
  `overflow: hidden`, so the input's own outline is clipped and a keyboard user
  gets no indicator at all.

### Testing it

`verify-loop-filter-forms.mjs` (35) and `verify-loop-filter-forms-editor.mjs`
(9), both driving the DEMO PAGES, which they rebuild first. The front-end suite
runs its whole first act in a context with **`javaScriptEnabled: false`** —
that is the claim, so it is tested rather than reasoned about — and ends by
aborting `admin-ajax.php` to prove the enhanced submit still falls back to a
real navigation.

Three traps it documents, each of which reads as a product bug:

- **With scripting off, this theme's preloader is never removed** (the script
  that removes it never runs), so it covers the page and swallows every CLICK.
  Keyboard events are not hit-tested, so `press(…, 'Enter')` reaches the control
  the overlay is covering. Clicking Apply there fails exactly like a broken
  submit button.
- **`waitForNavigation` resolves on a same-document History API navigation.**
  The runtime pushes state BEFORE it discovers a request has failed, so the wait
  settles on the pushState, the assertion reads the pre-navigation DOM, and a
  working fallback reports as "still unfiltered" while the real navigation lands
  a moment later. Use `waitForEvent('load')`, which only fires for a real
  document load — the thing actually being claimed.
- **`wp-emoji-loader` logs a missing-settings error inside the editor** on this
  WP build. Core noise, present with the plugin deactivated.

#### A suite must not freeze a COUNT either

Two more assertions in `verify-loop-readouts.php` failed on a correct plugin
this pass, both by naming a number the fixture happened to have: the blog page's
declaration types (`tax + author + sort`, until Search joined them) and the
preset count per widget type. Same lesson as the copy assertions before them,
one level up — they now assert the RELATIONSHIP:

- every filter widget saved in the document produces exactly one declaration,
  and each declaration's `element_id` is one of those widgets;
- the resolver finds exactly as many presets as there are JSON files on disk for
  that type.

Both still catch what they were written for (a dropped declaration, a Pro
widget whose absolute preset path stops resolving) and survive shipping another
widget or another preset.

Suites after M3: seam **120**, frontend 25, widget 22, instant 25, editor 9,
settings UI 9, readouts **80**, **forms 35**, **forms-editor 9**.

## Loop Filters — the checkbox, the Date filter, and M5 (2026-09-11)

Four more slices, after which the only outstanding item in the whole feature is
publishing the presets to the remote server.

| Piece | Where |
|---|---|
| Selection marker | **PRO** `Loop_Filter_Widget_Base::marker_props()` / `marker_control()` / `resolve_marker()` |
| Date filter | **PRO** `class-aae-a-loop-filter-date.php` + twig |
| Dynamic counts | **FREE** `AAE_A_Loop_Grid::facet_counts()`; **PRO** `count_mode` on Taxonomy + Author |
| Filter drawer | **PRO** `class-aae-a-loop-filter-drawer.php` + twig + `enhanceDrawers()` in the runtime |

### The checkbox is a MARKER, not a control

The most-requested thing in the family, and the one easiest to build wrongly.
Every option here is a LINK — that is what makes a filter work before any
script loads and what makes a filtered page shareable — so an
`<input type="checkbox">` beside it would be a control that submits nothing and
does nothing without JavaScript. The box is a decorative span INSIDE the link,
`aria-hidden`, and the link's own `aria-pressed` carries the state.

`marker` is off by default so no existing page changes. The value to recommend
is **`auto`**, because the shape is a promise about the next click that a
builder should not have to think about: **a checkbox says picking a second
option ADDS to the first, a radio says it REPLACES it**, and the widget already
knows which it is. Additive: taxonomy, author, a choice-mode field. Exclusive:
a price bracket, a sort, a date period.

The tick and the dot are **drawn** (a rotated border, an inset circle), never
typed. A text glyph inherits the option's font, so a theme with a display face
hands the list a serif check mark at whatever size that face happens to be.

**Found while wiring it: Match All was single-select.**
`$multi = 'all' !== $match` meant that under AND a click REPLACED the selection,
so two terms could never both be chosen and the AND mode was unreachable from
the UI — an AND of one term is just that term. The comment beside it already
said both modes take a list.

### The Date filter — the widget the server was already waiting for

`TYPE_DATE` has been in `FILTER_TYPES` since M1, with `declare_date()` and
`date_clause()` behind it. Nothing ever rendered one, so the server would have
honoured a date filter all along and no builder could reach it. Worth knowing as
a shape: the registration checklist warns about a widget missing from a list;
this was the far end of the same failure.

Two controls, the same split as the Field filter. **Periods** ("Last 7 days",
"This month") are links. The optional **custom range** is two
`<input type="date">` sharing one `name="<key>[]"` — `join_separator()` already
returned `..` for a date declaration, so it needed nothing new on the server.

**A period's href carries ABSOLUTE dates, never a relative token.** The range is
computed at render time, so `7d` in the URL would silently slide: a link shared
today would mean a different week next week. The cost is that a full-page cache
serves yesterday's "Last 7 days" until purged — inherent to a relative period,
and the reason the URL is absolute rather than the reverse.

`current_datetime()`, not `date()`. In UTC+6 "Today" returns yesterday for the
first six hours of every day — a bug nobody reports because it fixes itself by
lunchtime.

### Dynamic counts — count against the OTHERS, never against yourself

A term's own `count` is site-wide. "Footwear (12)" beside a result set of four
is not a number anyone can act on. `AAE_A_Loop_Grid::facet_counts()` resolves
the grid's scope with every filter applied EXCEPT this one, then counts over it
in a single grouped query.

**Excluding a filter's own key is the rule that looks like a bug until you know
it.** Counting against itself drops every unselected option to zero the moment
one is picked. Each option answers "what if I picked this INSTEAD", not "what is
true now". Measured on the blog demo: unfiltered 4/5/3 by topic and 4/4/4 by
author; with one author picked the topics become 3/1/0 while the author counts
stay 4/4/4; with a date range on top, 1/1/0.

**Opt-in, because it costs.** One id-list query plus one grouped count, per
filter widget, per request. `MAX_FACET_SCOPE` is a hard ceiling above which it
returns **NULL — no count at all** rather than an answer. Null means
unanswerable, never zero, the same distinction the extension usage scan draws;
a ceiling that silently fell back to the site-wide numbers would change what
they MEAN halfway up a collection, which nobody would notice.

An option absent from the facet map is a real 0 and renders as one, with
`is-empty` on the row. It stays a LINK rather than being hidden or disabled:
"Field Notes (0)" is a real answer to "what else is there", and removing the
option leaves the visitor unable to see it exists.

Authors are keyed by **nicename**, matching what the filter puts in the URL —
ids are refused on both sides so the endpoint cannot become a user-enumeration
oracle.

### The drawer — OPEN is the no-script state

On a desktop sidebar a filter set is a column; on a phone it is a wall between
the visitor and the products. `e-aae-a-loop-filter-drawer` is a CONTAINER
holding whatever filter set the builder designed.

**The inversion is the whole design.** A drawer is a script-driven control: a
panel that only opens on a click is a panel nobody can open if the handler never
arrived, and hiding a page's only filters behind it would be the worst failure
this family could ship. So the panel renders OPEN with the toggle hidden, and
the runtime adds `is-enhanced`, which reveals the toggle and closes the panel.
With no JavaScript the visitor gets the plain column they would have had without
the drawer.

**Above the breakpoint it stops being a drawer** — toggle gone, panel back in
the flow. That is what makes one page a sidebar on desktop and a drawer on a
phone, and it is why this exists rather than the generic Offcanvas widget (which
a builder may still use, and which can do neither this nor the badge).
`is-wide` is toggled by a **matchMedia in the runtime**, because a media query
cannot read a custom property and the breakpoint is a per-widget setting.

**The badge counts the APPLIED filters**, from the grid summary, not the URL: a
key the authoriser refused is not a filter the visitor has, and counting it says
"3 applied" over a grid filtered by two. After an instant filter the runtime
re-derives the number from the URL it just applied — the drawer is a CONTAINER
and is deliberately NOT in `RERENDER_TYPES`, because re-rendering it would
replace the filter widgets inside it that the runtime has just replaced
individually.

A resize past the breakpoint while open unlocks `body` scroll; otherwise a page
with no drawer on it stays frozen.

### Testing it

New suites, all with a JavaScript-disabled act:
`verify-loop-filter-marker.mjs` (15), `verify-loop-filter-date.mjs` (16),
`verify-loop-filter-counts.mjs` (13), `verify-loop-filter-drawer.mjs` (27).

**Three Playwright traps, each of which reads as a product bug:**

- **A fixed panel plus Playwright's auto-scroll.** "Scroll into view if needed"
  scrolls the DOCUMENT, which moves the page under a `position: fixed` drawer
  that stays put, so the click lands on whatever the hero scrolled to that
  point. The interception message names the hero and looks exactly like a
  stacking-context bug. It is not — `elementFromPoint` inside the panel's rect
  returns the filter link. Dispatch a bubbling MouseEvent (the runtime's handler
  is delegated from `document`, so it is the same path) and verify hit-testing
  separately.
- **Clicking a scrim at the origin hits the panel.** The panel covers the
  leading edge; aim past its measured width.
- **`page.goto` cannot navigate a relative href.** These links are built
  relative; read `a.href`, not `getAttribute('href')`.

#### A fixture the suite only BORROWED

`verify-loop-grid-perf.php` read `aae-v4-widgets`, a large general fixture built
for something else. Deleting that page silently took three assertions with it —
the only guard on the slider page-count regression. It now has
`make-loop-pagination-page.php`: nine posts, three per page, one Loop Grid and
one Loop Grid Slider, which is the smallest thing that can hold the regression
and cannot be lost to somebody tidying a page it borrowed. Back to 15/15.

**The same staleness trap appeared in `make-loop-demo-pages.php`.** `demo_post()`
updated an existing post's content but not its DATE, so re-anchoring the demo
articles to today did nothing and every relative period answered zero — on a
rebuild that had plainly just run. "The post exists" is not "the post is
current", exactly as "the file exists" was not "the art is current". Note
`wp_update_post` ignores `post_date` on a published post unless `edit_date` is
also set, so the write fails silently without it.

### Remote presets — prepared, NOT published

The last M5 item, and the one that cannot be done from here: it is a write to
crowdytheme.com's preset server. `E:\Local Testing\export-loop-filter-presets.php`
produces the payload in the shape `Remote_Client::fetch_presets_for_type()`
consumes (21 entries across 8 element types).

**Read that file's header before uploading.** `Cache::drop_shadowed_remote()`
de-duplicates local against remote BY SLUG OF THE NAME, and on an overlap the
LOCAL file wins — so uploading while the bundled files are still on disk makes
the upload invisible, and uploading under different names lists every design
twice. `pro` is false on every exported entry because `Local_Fallback` hardcodes
that for a bundled file; only a remote entry can carry its own flag, and that is
the decision to make per preset on the server.

Suite counts after this pass: seam **129**, frontend 25, widget 22, instant 25,
editor 9, settings UI 9, readouts **82**, forms 35, forms-editor 9,
**marker 15**, **date 16**, **counts 13**, **drawer 27**, grid-perf **15**.

## WooCommerce product widgets — the Woo family (PRO, 2026-09-12)

Six atomic leaf widgets, all **PRO-owned** in
`animation-addons-for-elementor-pro/inc/AtomicV4/Widgets/Woo/`, plus the store
demo they were built to render: **`/aae-demo-store/`**.

| Widget | Type | What it reads |
|---|---|---|
| Product Price | `e-aae-a-woo-price` | `get_price_html()`, plus a range or "From x" for a variable product |
| Product Rating | `e-aae-a-woo-rating` | the average, drawn as its own SVG stars sized in `em` |
| Product Badge | `e-aae-a-woo-badge` | stock → sale → featured → new, in that fixed priority |
| Product Stock | `e-aae-a-woo-stock` | `wc_get_stock_html()` |
| Add to Cart | `e-aae-a-woo-add-to-cart` | `woocommerce_template_loop_add_to_cart()` |
| Product Variation | `e-aae-a-woo-variation` | a compact swatch map, or WC's own form |

Registered from Pro through free's `aae/atomic/*` filters, exactly as the Loop
Filter family is — `AtomicV4\Widgets\Bootstrap::WIDGETS` + `cards()`. Free adds
only two things: the `aae-atomic-woo` Elementor panel category (an unregistered
category fails SILENTLY — the widget lands under Elementor's own "Atomic
Elements") and the `woocommerce` dashboard category in `atomicWidgetService.js`
(`CATEGORY_LABELS` + `CATEGORY_ORDER`, and that file needs `npm run build`).

### THE WHOLE FAMILY ADDS NO CART CODE AND NO ENDPOINT

This is the design, not a happy accident, and it is what answers both "no
duplicate code" and "loophole check" at once. Measured against WooCommerce
11.1.0's own source and then driven on a real page:

- **`add_action( 'the_post', 'wc_setup_product_data' )`** means the global
  `$product` is ALREADY correct inside a Loop Grid card. No widget here resolves
  a product from an id, so there is no id to get wrong.
- **`?wc-ajax=add_to_cart` resolves a VARIATION posted as `product_id`** to its
  parent plus attributes by itself, runs `woocommerce_add_to_cart_validation`,
  clamps through `wc_stock_amount()` and checks post status. Verified end to
  end: posting variation `#4242` stored `product_id=4028, variation_id=4242,
  variation={attribute_pa_colour: tan, attribute_pa_size: l}`.
- **WooCommerce binds its cart button delegated** from
  `$(document.body).on('click', '.add_to_cart_button:not(.wc-interactive)')`,
  and `onAddToCart` needs only the `.ajax_add_to_cart` class and
  `data-product_id`. So the swatch runtime can turn an inert button into a real
  cart button by adding a class and an attribute — nothing is re-implemented.

`verify-woo-widgets.php` asserts the negative directly: no `register_rest_route`,
no `wp_ajax_*`, no `WC()->cart` anywhere in the family.

### The Variation widget is SWATCHES because the form does not fit in a grid

WooCommerce's own `woocommerce_variable_add_to_cart()` inlines every variation's
price, availability, image AND description — everything a single-product page
swaps in. Measured on this site: **8,985 bytes for ONE four-variation product**,
so twelve in a grid is over 100 KB before an image loads. (`woocommerce_ajax_variation_threshold`
defaults to 30, so the inlining is on for any normal product.)

The swatch map carries the id, the combination, a price and whether it can be
bought. It rides a `<script type="application/json">`, not a data attribute — a
data attribute entity-escapes every `"`, so a card with a dozen variations
spends a third of its bytes on `&quot;`. `form` mode is still there for a
product template or a quick-view, where the full form is the right control.

Two rules inside the map, both of which read as bugs until you know them:

- **An empty attribute value means ANY.** A variation that varies only by Size
  carries `pa_colour => ''`, which matches every colour. Treating `''` as a
  literal makes such a variation unreachable and the row looks broken for
  exactly the products whose author took the shortcut.
- **A colour chip is painted only for a SHORT allow-list plus a literal hex.**
  Painting "Forest Camo" an arbitrary green tells a shopper something untrue
  about the product, so anything unrecognised stays a word.

### Add to Cart stands down for the Variation widget — `when_variable`

Found by building the card, not by reading: a variable product renders the
swatch picker AND this widget's "Select options" link, so one card carried two
controls for the same job. `when_variable` (`link` default / `hide`) makes the
pair composable. Resolved in PHP (`_stand_down`), never in the twig — the twig
also renders in the editor canvas where no product exists, and a type test there
would hide the widget a builder is trying to style. Grouped and external
products keep their link either way: nothing offers their choice in place, and
hiding the link would leave the card with no purchase path at all.

### DANGER — `X | default(true)` in a Twig template has NO off position

Measured through Elementor's own vendored Twig (`ElementorDeps\Twig` 3.x):

```
true  | default(true)   -> 1        {% if false|default(true) %}  ->  FIRES
false | default(true)   -> 1        {% if false ?? true %}        ->  does not
false ?? true           -> (false)
undefined ?? true       -> 1
```

Twig's `default` filter substitutes for anything **EMPTY**, and `false` is
empty. So every `{% if settings.x | default(true) %}` is a switch that can never
be switched off — and it is silent, because the page renders perfectly in the
default position. **Use `?? true`**, which substitutes for null/undefined only.

Three shipped switches were inert: the Variation widget's *Show the attribute
name*, the Rating widget's *Show the count*, and the Filter Drawer's badge.

### DANGER — `{{ true }}` prints "1", not "true"

The same measurement, one line further. A runtime that reads the attribute back
as `v === 'true'` therefore **never matches**, whatever the builder chose.

`ImageHotspot`'s five `data-aae-hsp-tour-*` attributes were written this way and
its `boolAttr()` is exactly that comparison, so **the whole Tour feature never
ran on the front end** — while working perfectly in the editor canvas, where the
same template is rendered by Twing and JavaScript's `String(true)` is `"true"`.
The classic works-in-the-editor shape, shipped in FREE.

Write `{{ (settings.x ?? false) ? 'true' : 'false' }}`, which is the shape
`aae-a-menu` and `aae-a-nav` already use. `verify-woo-widgets.php` greps for
both defects across BOTH plugins' twig trees, with Twig comments stripped first
— its own first run failed on the comments explaining the rule.

### DANGER — a `background` in a base style kills every per-kind class colour

The badge's four kinds are coloured from `woo.scss` (`--sale` red, `--stock`
grey, `--featured` violet, `--new` green) at **(0,1,0)**. Its
`define_base_styles()` set `background: #0c0d0e`, which compiles to
`.elementor .e-aae-a-woo-badge-base` at **(0,2,0)** and won every tie — so every
badge rendered near-black whatever it said. Measured in the browser:
`getComputedStyle(saleBadge).backgroundColor === 'rgb(12, 13, 14)'`.

**Raising the stylesheet is the WRONG fix.** The builder's own Style-panel
background is also (0,2,0), so anything that outranks the base outranks the
panel too and the colour picker stops working. Leaving the slot empty is what
keeps the order right: class default, then panel override. The general rule —
**a base style must not set a property that a per-variant CLASS is the real
source of.**

### A stored WordPress name is entity-encoded; an atomic twig escapes again

`WCFAddonsPro\AtomicV4\Support\Widget_Text::plain()`, exposed on both widget
bases as `self::plain()` so no subclass needs an import (`use` is per FILE, and
four subclasses each needing the same one is four chances for the next widget to
be written without it).

WordPress stores `Bags & Belts` as `Bags &amp; Belts`, because the classic path
for a term name, a user's display name and a WooCommerce attribute label is a
bare `echo`. An atomic twig auto-escapes, so the visitor reads the literal
`Bags &amp; Belts`. It had never shown up before because no demo term had ever
contained an `&` — which is not a rare shape in a real shop.

`wp_specialchars_decode( …, ENT_QUOTES )` is the exact inverse of the encode, so
it composes with Twig's escape to one round trip. Deliberately **not**
`html_entity_decode()`, which also decodes entities a user typed on purpose.

### FIXED — a dynamic facet counted against its OWN filter

`AAE_A_Loop_Grid::facet_scope_ids()` removed the declaration's resolved
`url_key` and nothing else. `Loop_Filter_Auth` honours the `aae_tax_*` LEGACY
key **in every URL mode** — that is what keeps a link shared before the clean
spelling from breaking — so the legacy arg survived the unset and was re-applied,
which is precisely the "count against yourself" failure dynamic counts exist to
prevent: every unselected option collapses toward zero the moment one is picked.

Measured on the store demo at `?aae_tax_pa_colour=olive`:

| | Colour facet counts |
|---|---|
| before | `{black: 2, olive: 2, tan: 1}` — the olive subset |
| after | `{black: 3, cream: 3, maroon: 2, navy: 3, olive: 2, tan: 2}` |

**It stayed hidden because the two keys are usually IDENTICAL.** `product_cat`
resolves to `aae_tax_product_cat` for both, so the Category facet beside it was
always right. Only a taxonomy whose readable spelling is NOT reserved exposes
it — and that is exactly a WooCommerce attribute (see below).

### Which URL key a WooCommerce facet answers to — both cases on one page

`reserve_key()` reserves a name that WordPress already answers to. The store
demo shows the rule discriminating between two taxonomies in the same sidebar,
all four measured against the live page:

| URL | result |
|---|---|
| `?pa_colour=olive` | **2** — an attribute with archives off registers `query_var => false`, so nothing owns the readable spelling |
| `?aae_tax_pa_colour=olive` | **2** — the legacy key always parses |
| `?product_cat=aae-store-shoes` | **12** (unfiltered) — WooCommerce registers a query var of that name, so it is RESERVED |
| `?aae_tax_product_cat=aae-store-shoes` | **3** |

### The store demo — `/aae-demo-store/`

`E:\Local Testing\demo-store.php`, loaded by `make-loop-demo-pages.php` (mode
`store`), which owns the design system so nothing is a second copy of `pal_*`,
`ui_*`, `demo_post` or `demo_page`. Third identity, same keys.

**Why it is a separate page from `/aae-demo-shop/`.** The shop page is the
FILTER family pointed at a product catalogue — its cards are a Post Image and a
Post Title, and the price is a string baked into the post content, because there
was no atomic price widget when it was built. This page is the other half: every
figure comes from a widget reading WooCommerce, and the page stores no product
copy at all. It also carries five VARIABLE products, which the shop page has
none of, so the attribute facets and the swatch picker have something real.

Things the demo had to get right, each of which was wrong first:

- **A demo's grid must state its own scope.** Both pages query `product`, so the
  store page reported 24 products and the shop page's suite started failing with
  "21 in stock" and a price order reading 28 < 86 < 34 — two catalogues
  interleaved. Both grids now carry `tax_product_cat` chips, and
  `verify-loop-readouts.php` derives its comparison query from the SAVED
  document rather than from every marked product on the site.
- **The array's order IS the page's order.** `store_product()` stamps a date two
  days apart down the catalogue, so the first six rows are what a visitor sees:
  three variable products, one sold out, one unrated, two reduced, two inside
  the badge's "New in" window. The first build put all five variable products on
  page two and page one demonstrated nothing.
- **An HTML entity in a widget PROP is printed literally.** These are plain
  strings the twig escapes, so `&minus;` reached the page as eight characters.
  Literal characters (`−`, `↑`, `–`) in props; entities only in the hero and
  footnotes, which take real HTML.
- **`format => range` reads `text_range`.** `text_many` is the `total` format's
  string and setting it alongside `range` does nothing at all.
- **Size chips need `offer => chosen`.** `get_terms()` orders by name, so S, M,
  L, XL renders as "L M S XL" — read as a bug by anyone who has ever bought a
  shirt. `chosen` orders by the builder's own list (`orderby => include`).
- **Two badge widgets, not one.** A single badge shows the highest-priority
  thing that is true, which is right — a sold-out product must not lead with a
  discount. Splitting them across two corners lets a card say "Sold out" and
  "Pick of the season" at once, and costs nothing because a badge with nothing
  to report renders `hidden`.

### The demos were never responsive, and an atomic style has no breakpoint here

Measured at 390px: `repeat(3, minmax(0, 1fr))` gave **91px cards**, and the hero
was a 46px headline over six lines inside 52px of side padding on a 375px body.

Both fixes put the responsive behaviour in the VALUE, because that is what an
atomic style can carry:

- `repeat(auto-fill, minmax(240px, 1fr))` — 3 columns in the ~900px content
  column, 2 on a tablet, 1 on a phone, no media query. **`auto-fill`, never
  `auto-fit`**: auto-fit collapses empty tracks, so filtering to one product
  would stretch that card across the whole row.
- `clamp()` through `Size_Prop_Type`'s `custom` unit, which emits its `size`
  verbatim — the documented way to put a CSS function in an atomic style.

Both were applied to the shared `ui_card_grid()` / `ui_hero()`, so all three
demos got them.

### What WooCommerce 11.1.0 already does that we can use — surveyed 2026-09-12

Read out of the INSTALLED plugin, which is the runtime. A GitHub trunk clone was
attempted and is not worth retrying on this machine: `git clone` of
woocommerce/woocommerce dies with *"cannot write keep file … Filename too long"*
under the scratchpad path. The installed copy is the honest source anyway — the
same rule the Elementor clone carries.

**1. Native colour/image swatches exist, and we now read them.** SHIPPED — see
the Woo family section above. `wc-visual` since 10.9.0, term meta `color` +
`image`. `wc_get_attribute_types()` returns `select` alone until the
`wc-visual-attribute` feature is on AND the theme is a block theme
(`FeaturesController` sets `disable_ui` otherwise), so most shops with swatches
today have them from a plugin — which writes the same two keys.

**2. Our price clause agrees with WooCommerce's, exactly.** Worth recording
because the two are written differently and look like they might not.

| | |
|---|---|
| `WC_Query::price_filter_post_clauses()` | `AND NOT ( filterMax < min_price OR filterMin > max_price )` |
| `Loop_Query_Woo` | `AND max_price >= filterMin AND min_price <= filterMax` |

De Morgan says those are one overlap test, and counting real lookup rows agrees:
0–100 → 21/21, 150–250 → 17/17, 300+ → 9/9. Both are an OVERLAP, not a
"cheapest variation under X" — which is the right answer for a variable product
and the thing a hand-rolled price filter usually gets wrong.

**3. WooCommerce's own layered-nav keys are FREE for us to adopt.** Measured:
`min_price`, `max_price`, `rating_filter` and `filter_stock_status` are **not**
registered query vars (`WC_Query` reads them straight out of `$_GET`), so
`Loop_Filter_Auth::reserve_key()` returns every one of them unchanged. WC also
applies them to the MAIN query only — `pre_get_posts` bails on
`! is_main_query()` — so today a `?min_price=10` on a page carrying our grid
does nothing to it.

That is a concrete, un-built interop feature: accepting WooCommerce's own
spellings as ALIASES would make an existing shop's bookmarked and marketed URLs
drive our grid, and would let WooCommerce's own filter widgets and blocks sit on
the same page as ours without the two disagreeing. The full contract is
`min_price` · `max_price` · `rating_filter` (comma list) ·
`filter_stock_status` · `filter_<attribute>` + `query_type_<attribute>`
(`and`/`or`) · `orderby`.

**4. `product_brand` already works and nothing had to change.** It is registered
and public in 11.1.0, so `get_query_taxonomies()` unions it in on its own —
measured: `category, pa_colour, pa_size, post_tag, product_brand, product_cat,
product_tag`. A Brand facet is a Taxonomy Filter with `taxonomy = product_brand`
and no code at all. `product_shipping_class` is registered but NOT public, so it
is correctly absent — it would need the `pa_*` treatment to be offered.

**5. Every one of our nine Loop Filter widgets now has a WooCommerce block
counterpart** — `ProductFilterTaxonomy`, `ProductFilterAttribute`,
`ProductFilterPrice`, `ProductFilterPriceSlider`, `ProductFilterRating`,
`ProductFilterStatus`, `ProductFilterActive`, `ProductFilterChips`,
`ProductFilterClearButton`, plus `ProductCollection` and
`AddToCartWithOptions`. All present in 11.1.0.

That is competitive context, not a threat: they are BLOCKS, for a block theme's
Product Collection. They cannot be placed on an Elementor Loop Grid, they only
filter products, and our family filters any post type. Two things in them are
worth borrowing rather than the whole shape:

- `AddToCartWithOptions\VariationSelectorAttribute::get_available_variation_values_by_attribute_slug()`
  is the same technique as our `paintAvailability()` — resolve which values are
  still reachable given the other rows' picks. Confirms the approach.
- They drive the client through the **WP Interactivity API**
  (`wp_interactivity_state()` / `data-wp-interactive`), and their cart button is
  marked `wc-interactive` precisely so WooCommerce's own legacy jQuery handler
  skips it (`.add_to_cart_button:not(.wc-interactive)`). Our swatch button
  deliberately does NOT carry that class, which is what keeps it on the legacy
  handler's path and is why it needs no runtime of WooCommerce's.

**6. The Store API is the route to a richer cart, and is not free.**
`/wc/store/v1/cart/*` carries `CartAddItem`, `CartUpdateItem`,
`CartRemoveItem`, coupons and shipping — everything a mini-cart or a quantity
stepper that reflects the real cart would need. The cost is a nonce header
(`X-WC-Store-API-Nonce`), which is exactly what `?wc-ajax=add_to_cart` does not
require and why the current path adds no new surface. Worth it for a Mini Cart
widget; not worth it for an Add to Cart button.

### Fixtures and testing

- `verify-woo-widgets.php` (57) — registration, both Twig traps across both
  plugins' twig trees, the badge's base style, `[hidden]` re-statements, the
  live store page, every facet against a hand-written query, the facet
  legacy-key regression, and the four "no new cart surface" negatives.
- `make-loop-demo-pages.php store` builds the page; `cleanup` removes all three
  demos, a variable product's `product_variation` children (deleting a parent
  does NOT take them) and the store's two attributes — attributes LAST, since a
  term deleted from under a live product leaves the facet offering nothing.
- `enable-loop-filter-widgets.php [filters|woo|all] [off]` switches the widgets
  on. A new widget arrives INACTIVE; `'default' => true` is documentation only.
- `make-woo-variable-fixture.php` was the measurement fixture that answered
  "will variation filtering work". The store demo supersedes it.

**Attribute taxonomies register on `init` from a DB table**, so one created in
this process does not exist in this process and `wp_set_object_terms()` against
it fails SILENTLY — a variable product whose parent carries no terms and facets
that match nothing. `store_ensure_attributes()` registers them by hand so one
run can build the whole page; a later process sees them normally.

## WooCommerce URL interop — their spellings, our filters (2026-09-12)

The un-built item from the 11.1.0 survey, now shipped. `min_price`, `max_price`,
`rating_filter`, `filter_stock_status`, `filter_<attribute>` +
`query_type_<attribute>`, and the four WooCommerce-only `orderby` values now
drive our grid.

| Piece | Where |
|---|---|
| The translation | **FREE** `Loop_Filter_Auth::wc_alias_value()` / `wc_alias_woo()` |
| The operator | `apply_wc_query_type()`, called from `current()` |
| What our links must drop | `consumed_alias_keys()` (public) |
| The widget half | **PRO** `request_value()` fallback + `dropped_alias_keys()` in the base |
| Off switch | `aae/loop_grid/wc_url_aliases`, or `wc_aliases` in the dashboard settings |

**It is ON by default, and exactly one property makes that safe: an alias only
ever feeds a filter the SAVED PAGE already declares, and the value still passes
through the same authoriser.** It adds a SPELLING, not a capability — nothing
that was not already filterable becomes filterable, so the only behaviour change
is that a URL which used to do nothing now drives the filter the visitor was
plainly asking for.

**Aliases are READ-ONLY. We never emit those keys**, which is why
`reserve_key()` needed no change and no 404 risk is introduced. It is also why
`consumed_alias_keys()` exists: every link and form drops the WooCommerce keys
that fed THIS request, because our links speak our spelling. Without that the
interop is half-done in the worst way — land on `?min_price=10`, press the
Active Filters chip's remove-link, our `price` key clears, `min_price=10`
survives, and the filter comes straight back. Only the CONSUMED ones: an
`?orderby=` on a page with no Sort widget belongs to the shop archive.

Three translations are not renames and are the part to re-read before changing:

- **price is TWO keys composing ONE range.** `min_price` + `max_price` become
  `min..max` — the same value the two-box slider form already posts, so
  `parse_range()` and the builder's own bounds clamp apply untouched. Measured:
  `?min_price=0&max_price=9999999` still lands as `price=0..450` on a shop
  capped at 450.
- **stock has no honest equivalent for most of its values.** WooCommerce's is a
  multi-select over instock / outofstock / onbackorder; ours is a single "in
  stock only" toggle. Only `instock` alone translates. `outofstock`, or two
  statuses at once, is REFUSED rather than mistranslated — answering it with the
  nearest filter would show a narrower set than the URL says.
- **`orderby` adopts only the four values that are WooCommerce's and nobody
  else's** (`popularity`, `rating`, `price`, `price-desc`). `orderby` is a
  WordPress public query var, so `date` / `title` / `menu_order` already mean
  something on any archive and are read by other plugins — adopting those would
  let an unrelated `?orderby=title` drive a blog's Sort widget.

**`query_type_<attr>` is honoured, and ignoring it would not have been the safe
option.** WooCommerce's own widget defaults to OR but can be set to AND; reading
the terms while discarding the operator gives the visitor a WIDER set than the
page they came from showed — a wrong result, not a missing feature. It is
applied only when the value itself arrived through the alias: on our own URLs
the builder's Match setting is the answer, and a `query_type_` left behind from
an earlier link must not quietly re-narrow it.

**`wc_attribute_key()` — `pa_colour` answers to `filter_colour`, not
`filter_pa_colour`.** `WC_Query` builds it from `attribute_name`, which is the
slug WITHOUT the `pa_` prefix. Only `pa_*` has one; `product_cat` and
`product_tag` are ordinary registered query vars WordPress resolves itself.

Test: `verify-loop-filter-interop.php` (31). Almost every assertion is an
EQUALITY — theirs against ours — rather than a number typed into the suite: a
suite that froze the counts would keep passing if both sides drifted together.

### An empty RESULT is not an empty collection

Measured on the store demo at `?rating=1&price=..5&pa_colour=olive`: 0 items,
the words "No posts found.", and a page bar reading "1" underneath.

- "No posts found" reads as *this site has nothing*, not *your filters are too
  narrow*. It now says "Nothing matches those filters" when
  `$ctx['filters']` is non-empty. The UNFILTERED message is deliberately
  unchanged — it is correct and shipped, and rewording it would churn every
  translation to say the same thing.
- **There was no way back.** Each widget's Clear link clears only its own key, so
  three narrowed facets meant finding and clearing three controls — which on a
  mobile drawer are behind a toggle the visitor has to reopen.
  `Loop_Filter_Auth::clear_all_url()` drops EVERY spelling (resolved, legacy,
  and any consumed WooCommerce alias) and the empty state renders one link.
- **The page bar is hidden on a real result count of 0**, not on a page count:
  `max_pages` is still 1 when nothing is found, which is why the existing
  `aae-pg-last` could never have caught it. `aae-pg-empty` from the twig, and
  from `aae:loop-grid:updated`'s `total` in the runtime — which Pro was already
  sending and free was not reading.
- `aae/loop_grid/empty_message` is the seam; it runs through `wp_kses_post()`.

**`AAE_A_Loop_Numbers::page_url()` builds from `request_url()`, not
`$_SERVER`** — which inside an AJAX re-render is admin-ajax.php — and restates
an aliased arrival in our own spelling. Found by measuring: the page-2 link kept
`min_price` while every filter widget beside it had switched to `price`.

## Loop Filters — stars, swatches, Show all, and a dropdown (2026-09-12)

- **The rating filter draws stars**, the same drawn star as the Product Rating
  widget, sized in `em` (atomic styles have no descendant selector, so the
  option's own font-size is the only control a builder has over them). The WORDS
  are kept, visually clipped, as the link's accessible name: an `<a>` holding
  only aria-hidden stars has no name at all. Clipped, never `display: none` —
  hidden takes it out of the accessibility tree and the name with it. Only
  WooCommerce's rating gets them; an ACF select whose values happen to be 1–5 is
  not a star count.
- **The Taxonomy Filter draws a term's stored swatch**, from the `color` /
  `image` term meta the Variation picker reads. That reader moved into
  **`AtomicV4\Support\Term_Swatch`** so there is ONE answer to "what colour is
  this term" — two would be two chances for a card and the sidebar beside it to
  disagree, reported as "the colours are wrong" with neither widget looking
  broken. Here the swatch sits BESIDE the label, never instead of it: in the
  picker the swatch IS the control, in a sidebar the visitor is reading names.
  Self-gating, hence on by default.
- **"Show all" is a visually-hidden CHECKBOX with a `<label>`**, and the overflow
  rows are hidden by a sibling selector — pure CSS, keyboard-operable, no
  JavaScript in the path. A `<button>` was the obvious shape and the wrong one.
  Clipped rather than `display: none`, because a hidden input is not focusable
  and that would make it mouse-only. **It starts OPEN when something already
  picked is in the hidden half**: the runtime re-renders every filter widget
  after a filter change, so without that, clicking an option in the tail
  collapses the list over the selection just made and reads as the click not
  having worked. The runtime also carries the open state, but only ever in the
  re-OPEN direction.
- **The Sort dropdown is a `<form method="get">`**, which IS the link-equivalent
  for a single choice: the browser composes the same URL a link would have
  carried. The Apply button is RENDERED, not injected, because it is what commits
  the choice without a script; the runtime submits on `change` and only then adds
  `is-enhanced`, which takes the button out of the flow — the same inversion the
  Filter Drawer uses. It submits with `requestSubmit()`, never `submit()`: the
  latter bypasses the `submit` event the delegated handler listens for and the
  page hard-navigates on every change.

The demos show both shapes: the store's Colour facet is 6 terms with 4 shown,
the shop's Sort is a dropdown.

## Loop Filters — every part is an ELEMENT now (2026-09-12)

"How do I give the Apply button a background colour?" had no answer. An atomic
style has no descendant selector and the Style tab reaches only an element's own
root class; measured against 4.2.4, `modules/atomic-widgets/controls/types/` has
**no colour control**, so a Content-tab prop is not a fallback either. A part
that is markup inside a widget's twig can therefore NEVER be styled, and the
only remedy is to make the part its own element — the Nested Slider pattern.

So all nine filters are CONTAINERS (`Loop_Filter_Element_Base` =
`Atomic_Element_Base` + `Has_Element_Template`, `is_container`), and their
visible parts are 17 elements in `pro/inc/AtomicV4/Widgets/LoopFilters/Parts/`:

| container parts | `e-aae-a-loop-filter-options` (the `<ul>`), `-option` (one row), `e-aae-a-loop-range` (the slider `<form>`), `e-aae-a-loop-filter-form` (the search / sort `<form>`) |
|---|---|
| leaf parts | `-label`, `-apply`, `-clear`, `-more`, `-mark`, `-text`, `-swatch`, `-count`, `-stars`, `e-aae-a-loop-range-box`, `e-aae-a-loop-search-input`, `e-aae-a-loop-sort-select`, `e-aae-a-loop-result-text` |

**A changed elType is not backwards compatible.** A page saved with the old
`elType: widget` + `widgetType` shape renders NOTHING (the type is no longer
registered) and loses the element on its next save. There were no shipped
instances; the demo pages and the 24 presets were regenerated.

### The mechanism

- **`define_render_context()` returns a LIST of pairs**, `[['context_key' =>
  …, 'context' => …]]` — a map fatals inside Elementor's `set_render_context()`
  naming neither the class nor the key. Keyed by STRINGS
  (`Loop_Filter_Context::FILTER` / `::ROW`), not class names, because the parts
  are shared by all nine filters.
- **The Option row REPEATS** the way a Loop Item does: `print_content()` reads
  the parent's `rows`, pushes one `ROW` context per row and calls
  `$this->render()` — never `parent::print_content()`, which skips the
  element's own wrapper and drops the atomic style class. Style ONE row; every
  term follows.
- **Every part self-gates** on its context (a swatch with no colour renders
  nothing), which is what lets the Option seed all five row parts on drop and
  why that is the only way a builder can HAVE them — parts are hidden from the
  panel (`show_in_panel()` on a widget, `should_show_in_panel()` on an element)
  and from the dashboard (`is_internal => true` drops the card server-side, so
  `INTERNAL_WIDGET_SLUGS` decides nothing and **no `npm run build` is needed to
  register one**). Shared parts belong in `ALWAYS_ACTIVE`, never `PARENT_MAP` —
  one parent per child there, and naming any one would blank the part in every
  other filter when that widget is switched off. `config.php` is V3-only.
- **The row renders `e--selected`** beside the legacy `is-selected`.
  `Style_States::SELECTED` is a CLASS state, and rendering it plus declaring it
  in `define_atomic_style_states()` puts a real "Selected" tab in the Style
  panel next to Hover. `DISABLED` is the other class state; everything else is a
  pseudo-state.
- **DANGER — `define_atomic_style_states()` returns `{name,value}` MAP ENTRIES,
  class states ONLY** (fixed 2026-09-13, "filter option states … 2 option show
  kore, text nai, empty"). The editor destructures each entry into `{name,
  value}` to label the state dropdown under Style → Classes (its label is
  `CLASS_STATES_MAP[value]?.label ?? name`), so a bare constant like
  `Style_States::SELECTED` — a plain string — destructures to
  `{value: undefined, name: undefined}` and renders an **empty, label-less
  option**. Return `Style_States::get_class_states_map()['selected']` (the core
  atomic Tab does exactly this), never the bare constant. And put ONLY class
  states here: `HOVER` / `FOCUS` / `ACTIVE` are DEFAULT pseudo states the panel
  always offers, so declaring one here added a *second* empty option — the
  Option part had listed `[HOVER, SELECTED]` (two empties) and the Search Input
  `[FOCUS]` (one). Additional pseudo states, if ever needed, go through
  `define_atomic_pseudo_states()`; a base-style `->set_state( HOVER )` /
  `set_state( FOCUS )` variant works regardless, because those pseudo states are
  offered by default.
- **A shared Form seeds nothing of its own** — it cannot know whether it is
  under Search or Sort — so the PARENT seeds it `->children([...])`. Shipped one
  revision with a bare form: a Search dropped with no box to type in.
- **The parent's wording still flows to the part.** Search's Placeholder,
  Button and Button text, a Field/Date filter's Apply text, ride the form/range
  context; the part's own Text control wins when typed, the parent's is the
  fallback. Search `button_mode = none` makes the Apply render nothing (resolved
  in PHP, never in Twig — the twig also renders client-side where the context
  does not exist); `icon` draws the magnifier with a clipped accessible name.
- **The canvas placeholder is CANVAS-only.** An Option with no rows renders
  once when detached (so it can be selected and styled) and nothing on the
  front end; it shipped drawing a live `href="#"` "Option" link under every
  slider-shaped filter. The Options `<ul>` likewise needs rows.

### Schema traps measured while writing 17 base styles

`opacity` is a `Size_Prop_Type` in PERCENT (a String resolves to nothing);
`flex` wants `Number_Prop_Type::generate(n)` for grow/shrink;
**`margin-inline-start` is not a key** (use the `margin` Dimensions prop with
`inline-start => auto`); **`font-variant-numeric` is not a key** (it lives in
`loop-filters.scss`); there is no `border` shorthand. Any one of these voids the
whole definition in silence.

### A chip IS an option row — and the chip look moved with it

Active Filters maps each chip onto the shared row shape (an href that REMOVES),
so `.aae-a-loop-active-chip` / `-chip-label` / `-chip-x` / `-active-clear` no
longer exist in the markup. The pill, the border and the drawn `×` now hang off
the bar — `.aae-a-loop-active-filters .aae-a-loop-filter-link` at (0,2,0),
exactly as list/chips/inline hang off the filter's display class. The `×` is a
`::after`, decorative on purpose. `verify-loop-readouts.php` reads chips inside
the bar's `<ul>` and asserts `chip_names()` (substring), because the group
prefix is part of the one string now — "TOPIC: Design" — and a slug leaking
where a name belongs is still caught. The Result Count's sentence is the
`e-aae-a-loop-result-text` element and carries `aria-live="polite"`; the suite
reads that class, not the attribute order.

### Presets are the WHOLE subtree, asked for, not written

`E:\Local Testing\make-loop-filter-presets.php` now needs WordPress: for each
type it reads `default_children` off the class and expands every container
child recursively (`expand_child()`), so a preset carries the Options → Option
→ five row parts tree a real drop gets. A preset that carried only the root
would replace a working filter with an empty box. Two more arguments per
preset:

- **`$parts`** — PART TYPE ⇒ style props, applied to every matching element.
  Deliberately limited to parts the stylesheet names with a SINGLE class
  (label, count, clear, more, apply, the boxes/inputs): a local class is
  `.elementor .e-<id>` at (0,2,0), which merely TIES the display-mode rules on
  the option row, so a preset that styled rows would be decided by document
  order — a coin toss, not a design. `states()` wraps a `'' / hover /
  e--selected` map into variants.
- **`$extras`** — subtrees the widget does not seed: the slider presets carry
  `e-aae-a-loop-range` (the Field filter deliberately drops without one — two
  dead number boxes beside a term list read as broken). `demo_widget()` does
  the same when `range_style = slider`. A Drawer preset (`drawer-mobile-set`,
  the first) seeds a whole filter set through it, each with a title, because a
  filter with no title renders no heading.

24 presets. `verify-loop-readouts.php` asserts the model is `elType`-keyed and
non-empty `elements`.

### The ACF demo — `/aae-demo-properties/`

`demo-acf.php` (mode `acf`), the fourth page, and the one that filters by fields
a SITE OWNER wrote: an ACF number as a slider AND as brackets, a select, a
true/false. It is built on the presets' own content model — it reads the
`requires` block out of `property-type-list.json` / `property-price-slider.json`
and installs it through `aae/preset/requires/install`, the filter the panel's
Install button fires, then registers the type in-process (the builder registers
at `init`, already passed — the `store_ensure_attributes()` trap). Cleanup drops
the model LAST, after the posts of that type are gone.

Three product gaps it found, all fixed: **`resolve_acf()` returned no
`choice_labels`**, so every ACF select value reached the rows and the chips as
its slug (`rent`), while the Field filter's own code said "labelled by ACF"; the
builder's `value|Label` lines now re-word an ACF choice too (wording only —
the whitelist stays ACF's). **A slider over an ACF number drew a 0..0 track** —
the field's own min/max are the authoriser's clamp and are now the track as
well. And `demo_post()`'s existing-post scan was a fixed `post`/`product` list
read once, so a demo with its own post type duplicated every row on rebuild; it
is per type now.

**Trap:** `update_field( $key, … )`, never `update_post_meta()` — ACF resolves
a field through the hidden `_<name>` reference, and a bare meta write leaves the
value visible to a meta query and invisible to `acf_get_field()`, which is what
the filter resolves by.

Suites: parts probe **84**, base styles 497/21 (the 21 deliberate), seam 139,
readouts **85**, woo 57, interop 31.

### What the Playwright suites found that the PHP ones could not

Every hook the runtime and the stylesheet keyed on had to be re-checked against
markup that is now produced by the PARTS, and four of them had silently moved:

- **`data-aae-search-live` goes on the FORM**, not the box: the runtime finds
  the form with `input.closest('[data-aae-search-live]')`, and `closest()`
  matches the element itself first — on the input it "submitted" the input and
  search-as-you-type did nothing.
- **The Sort dropdown enhances by KIND** — `form[data-aae-filter-form="sort"]`
  — because the shared Form part carries no `.aae-a-loop-sort-form`; the old
  selector matched nothing, so `change` never submitted and the Apply button
  stayed on screen with the runtime live. The hide rule is `.elementor
  .aae-a-loop-sort.is-enhanced .aae-a-loop-filter-apply`.
- **An author avatar is drawn by the Swatch part** (transparent fill, the
  avatar as the image, a 24px box through `--aae-filter-swatch-size`, which the
  base style reads via the `custom` unit so the Style panel still wins).
  `show_avatar` computed a URL nothing rendered.
- **The Date filter's custom range goes through the Range parts**, with
  `kind => 'date'` (the Range Box renders `type="date"`, no bounds/step) and
  `min`/`max` — it had been emitting `from`/`to` that no part read, so the
  boxes were empty number inputs. A third context key, `Loop_Filter_Context::
  RANGE`, is pushed by the Range Form around its children so the Label part
  inside it draws the form's caption ("Or pick your own") rather than the
  filter's title; the Date filter seeds that Label in front of the form's own
  boxes.

The `.aae-a-loop-daterange`, `-search-form`, `-search-submit`, `-sort-form`
and `-sort-apply` CSS blocks are gone with the markup; the theme armour names
`form.aae-a-loop-filter-form` and `button.aae-a-loop-filter-apply` now.
`make-loop-filter-page.php` writes its filters through `aae_node()` like the
demos. Playwright after this pass: widget 22 · instant 25 · forms 35 · marker
16 · date 16 · counts 13 · drawer 27 · frontend 25.

## Loop Filters — the modern pass: calendar, slider, dropdown, motion (2026-09-13)

"Blog demo should feel more modern; the dropdown, the date and the range
slider too; and filtering should feel smooth." Four product changes and a
demo redesign, and the product half found a bug the rework had shipped with.

### DANGER — the theme armour was beating the Style panel

`.elementor .e-atomic-element.aae-a-loop-filter button.aae-a-loop-filter-apply
{ color: inherit; font: inherit }` is (0,4,2). The builder's own Style-panel
class is `.elementor .e-<id>` at (0,2,0). So an Apply painted white-on-teal in
the panel rendered **teal-on-teal** — measured on the blog demo — and the
Search Input, which is its own root too, was locked the same way. The armour
was written when those were markup inside a widget's twig; once they became
elements it was shielding them from the one thing that is supposed to reach
them. The three list-mode padding re-assertions at (0,5,3) had the same
effect on the Option row's padding.

The armour now has **two tiers**, and the split is the rule to keep:

| markup | specificity | why |
|---|---|---|
| the `<ul>`/`<li>`, the `<input>` inside a Range Box, the drawer's buttons | (0,4,2), as before | the panel cannot reach them, so nothing a builder can set is lost |
| Apply, Search Input, Sort Select, the two forms — parts that ARE elements | **exactly (0,2,0)**, `.elementor .<part>` | beats a theme's `button` / `.theme select`, TIES the panel — and the tie goes to the panel because Elementor prints `local-<id>-frontend.css` after `loop-filters.css` |

Tier 2 names only properties the part's **base style does not set** (the base
is also (0,2,0), printed earlier, and must keep winning over the family
stylesheet). A theme rule at (0,2,1) or above beats the panel with or without
us; there is nothing a stylesheet can do about that, and `!important` would
beat the panel too. The chevron on the Sort Select lives in tier 2 for the
same reason: this theme's `.theme select { background: url(arrow.svg) }` is
(0,1,1), and the family's (0,1,0) rule left the theme's 24px SVG under our
6px sizing — a dot.

### The date boxes take a calendar — Elementor's own flatpickr

`enhanceDates()` in `loop-filters.js`, over
`form[data-aae-filter-form="range"] input[type="date"]`. Same library, same
`.aae-fp` skin and same config helper as the Form Builder's date field
(`FormDatepicker\Assets`), so a site with both shows one calendar; the
LoopFilters `Renderer` enqueues it **only when a Date filter with
`show_custom` renders**, and `Assets::enqueue_datepicker()` prints
`AAE_PRO_LOOP_DATEPICKER` (`wp_json_encode`, never `wp_localize_script` —
the week-start integer). `altInput` mode: the REAL box keeps its `name` and
keeps posting `Y-m-d` (it becomes `type=hidden`), the twin shows the site's
`date_format`. Picking From bounds the To calendar and vice versa, so a range
the server would drop cannot be composed. With flatpickr absent — or before
it has run, since both print in the footer — the boxes stay native, which is
the no-script rendering anyway; the runtime retries once at `load`.

**Trap for suites:** `fill('[data-aae-range-role="min"]')` targets the hidden
original and fails. Drive `input.__aaeFp.setDate(v, true, 'Y-m-d')` and
`requestSubmit()` the form; `verify-loop-filter-date.mjs` does, and asserts the
hidden original still carries the `Y-m-d`.

### The slider, the dropdown, the motion

- **Slider**: 6px rail, fill, 20px ringed thumbs, and a value bubble over
  each thumb (`prefix + value + suffix`, fed from `paintTrack()`) shown on
  hover, focus and while a handle moves. **Superseded 2026-09-13**: those are
  six ELEMENTS now, painted by their base styles — see *the slider is SIX
  ELEMENTS* below; the gradient and the `currentColor` bubble scheme went
  with the stylesheet paint.
- **Dropdown**: `appearance: none` and a chevron drawn from two gradient
  strokes — `currentColor`, which an SVG data URI cannot be — as
  `background-image`, never the shorthand, so a builder painting the box in
  the panel (`background-color`) keeps the arrow. The Sort Select's base
  padding-inline-end is 34px for the same reason.
- **Motion** — all transform/opacity, all off under `prefers-reduced-motion`:
  a pressed link/button squashes to 0.97; after an instant filter the runtime
  marks the layout `aae-lf-enter`, numbers each cell in `--aae-lf-i`, and the
  stylesheet staggers them in (capped at the tenth cell, class removed after
  the last lands so Load More does not replay it); a re-rendered filter widget
  gets `aae-lf-swap`, a 220 ms fade.

### The blog demo

Palette key `soft => true` (blog only): panels, cards and the toolbar drop
their hairline for a two-layer shadow; cards lift 4px on hover through
`transform` + `transition: all` (the only transition property Elementor's
transformer lets through). The periods are pills, the custom range is
"From / To" boxes over a full-width filled Apply, Sort is a dropdown in the
toolbar with its label beside it (`flex-wrap: nowrap` on the root — the base
wraps — and `flex: 0 0 auto` on the label; **`white-space` is not a schema
key**, and voided the whole label definition when tried). `demo_style_nth()`
/ `demo_style_parts()` style a part inside a filter's subtree the way a
builder would — never an Option row (the display-mode tie).

Suites after this pass: date **19**, forms 35, instant 25, widget 22, marker
16, counts 13, drawer 27, frontend 25, readouts 85, seam 139, woo 57.

## Loop Filters — "the editor and the front end don't match" (2026-09-13)

Reported on the store demo, and it was three things wearing one symptom. The
first is the one to remember: it made the other two look worse than they were.

### DANGER — a fixture that renders is not a fixture that PUBLISHES

`demo_chips()` wrote a `string-array` whose ITEMS were bare JSON strings. The
front end unwraps everything recursively and rendered it perfectly; Elementor's
save path does not. `Array_Prop_Type::validate_value()` runs every item through
the item type, and `String_Prop_Type::validate()` requires the
`{ $$type: 'string', value }` envelope — a bare string fails `is_transformable()`.
`Has_Atomic_Base::parse_atomic_settings()` then THROWS, `save_builder` answers
`success: false`, and the page keeps its old content. The only trace is a
console line: `Settings validation failed. terms_product_cat: invalid_value`.
So every edit made in the editor "did nothing", and the front end being
compared against was the previous build. `QueryChipsControl.jsx` had said so all
along — "the save-time schema validation rejects bare strings".

`aae_str_array()` in `aae-v4-lib.php` is now the one writer; `demo_chips()`,
`include_posts`, the ACF sort `options` and the two fixture chips go through it.

**The styles half fails the OTHER way.** `parse_atomic_styles()` drops an
invalid style DEFINITION in silence (logged, `continue`), so a page can publish
fine and lose a look. `verify-loop-demo-publishable.php` (10) asks Elementor's
own `get_data_for_save()` for every element on all four demos and requires the
same settings keys and the same style props back — the parser that refuses a
real publish is the one doing the refusing. Measured lossless on all four
(119 / 140 / 179 / 132 elements) and confirmed with a real `$e.run(
'document/save/publish')` on the store page: `save_builder` 200, 179 elements
before and after, nothing dropped but Elementor's own `isLocked` flag.

### DANGER — a base-vs-stylesheet tie resolves the OPPOSITE way in the canvas

The front end prints `loop-filters.css` after `base-desktop.css`
(`fix_frontend_atomic_css_order()`), so on a (0,2,0) tie the family stylesheet
wins. The editor appends the base styles to the canvas head AFTER every
stylesheet, so there the base wins. Every property a display mode varies at
(0,2,0) — `--list` / `--chips` / `--inline` padding on the Option row, the
chips and Active Filters bar turning the list into a row — flipped between the
two: rows 7px/10px on the front end and 4px/0 in the canvas, chips in a column.

The rule: **a base style must not set a property the family stylesheet varies
at the same specificity.** The Option row's `padding` and the Options list's
`flex-direction` / `gap` moved out of `define_base_styles()` and are stated
once at the top of `loop-filters.scss` as `.elementor .aae-a-loop-filter-link`
/ `.elementor .aae-a-loop-filter-list` (0,2,0), AHEAD of the mode rules that
override them. Same specificity, same file, so document order is fixed in both
environments, and the Style panel — printed after either — still wins. The
scripted audit that found them is worth re-running after any base-style edit:
parse the built CSS for rules whose last compound is a part class and intersect
their props with that part's base keys.

### The canvas mirror — `loop-filters-editor.js` (PRO)

An atomic twig renders client-side in the canvas with its own settings only,
and every part takes what it shows from the parent filter's PHP render
context. So the canvas showed "Filter heading" eight times, stars + swatch +
count on every row whatever the filter, Sort drawing both its list and its
dropdown, Search's icon button as a text button — and no checkbox at all,
because the Mark twig's `_shape | default('none')` rendered nothing without
PHP, so the marker could never be styled.

`src/modules/atomic-v4/loop-filters-editor.js` (enqueued by
`LoopFilters\Assets::enqueue_editor()` on `elementor/editor/after_enqueue_scripts`,
type lists from free's `Loop_Filter_Auth` via an inline script) runs in the
editor window, reads the parent filter's settings off the live model, and
paints the canvas nodes: the heading's words (hidden when the title is empty,
as on the front end), which row parts show, marker shape via the same
`resolve_marker()` rule, list vs dropdown, the Apply button's word or
magnifier, the search placeholder, `type=date` boxes under a Date filter. It
mirrors the gates in the parts' `get_atomic_settings()`; change one, change
both. Three rules keep it safe: it never writes a model (DOM paints only, so
nothing can reach a save); every write checks the current value first (the
canvas body is under a childList observer, and re-setting textContent would
replace the node and loop); hiding is an inline `display:none` tagged with
`data-aae-lf-canvas-hidden`, so an un-hide only undoes its own work.

Measured after: panel, list, rows, Apply, cards and badge compute identically
in both environments on the store demo. What still differs is what the canvas
cannot know — a term's swatch colour, a real count, the runtime's slider track.

### DANGER — the editor opens the AUTOSAVE, not the post

`Document::get_autosave()` wins whenever the autosave is newer than
`post_modified`. Writing `_elementor_data` by hand never bumps
`post_modified`, so a page rebuilt today still opens on an autosave left by
someone opening the editor last week — the shop demo's canvas came up with
five EMPTY panels (an autosave from before the container rework, whose filter
widgets no longer existed) while the front end rendered today's build.
`demo_page()` now deletes the Elementor autosave and bumps the modified date
on every rebuild. `verify-loop-filter-forms-editor.mjs` had been failing on
exactly this since the rework, unnoticed; its selectors are the part markup
now (`.aae-a-loop-filter-form`, `.aae-a-loop-search-input`).

### Two Woo-family defects the same comparison found

- **WooCommerce's own `<a class="button add_to_cart_button">` never carried the
  widget's `button` base-style class.** Only the canvas placeholder did — the
  twig printed `data-aae-woo-button-class` and nothing read it — so a builder
  styled a black pill in the editor and the front end rendered the theme's
  bare link. `add_button_class()` splices the class onto WC's markup.
- **The canvas placeholder anchor has no href, and Bootstrap's reboot has
  `a:not([href]):not([tabindex]) { color: inherit }`**, which beat the white
  ink in the canvas: black-on-black. `tabindex="-1"` on the placeholder. The
  Badge's placeholder had no kind class either and drew an empty transparent
  box; it now previews the Sale flag from the builder's own `sale_text`.

Suites: publishable **10** (new), woo 57, marker 16, widget 22, forms 35,
date 19, forms-editor 9.

## Loop Filters — the CSS dedupe pass (2026-09-13)

Asked for before the premium demo rebuild: "duplicate css, redundant css check
dio. performance matter." Two findings, both measured on the store demo.

### A family stylesheet must not RESTATE a part's base style

Since the parts became elements, every one of them carries a base style at
(0,2,0), and `loop-filters.scss` was still written as if they were markup
inside a widget's twig. Audited by dumping every part's base keys
(`Style_Definition::build()` — there is no `get_variants()`) and intersecting
them with the stylesheet's rules for that part's root class: **~90
declarations could never win** (a (0,1,0) restatement of a (0,2,0) base), and
eleven whole blocks addressed classes the container rework had deleted
(`-placeholder`, `-avatar`, `-search-box/-submit`, `-range-boxes/-field/-dash/
-apply`, `-result-count-heading`, `-active-filters-heading`, `-active-empty`).
The dead-class half is a one-liner worth re-running after any markup change:
intersect the class selectors in the built CSS with every class the twigs, PHP
and runtime name, remembering that `-mark--`, `--list` and `drawer--` are built
by concatenation.

Three real defects were hiding in the redundancy, which is the reason to keep
the rule rather than tolerate the bytes:

- the Count was dimmed TWICE — base colour at 55% ink AND `opacity: 0.55`;
- the Active Filters bar restated `font-size` and `gap` at (0,2,0) — exactly
  the canvas/front-end tie flip the previous section documents;
- the Clear part's base said `text-decoration: underline` (plus a hover
  variant) while the theme armour strips it from every `a` — the panel's Text
  Decoration control disagreed with the page. The base now says `none`.

25.3 KB → 20.4 KB minified, 1482 → 1200 source lines, four copies of the
sr-only rule folded into one, five `prefers-reduced-motion` blocks into one.
Verified with `E:\Local Testing\_css-regress.mjs`: every computed property of
every part on all four demos, before and after — **the only differences were
the three above, and no rect moved.** That snapshot-diff is the honest test for
a CSS cleanup; a suite that clicks things cannot see a wash go missing.

### DANGER — the utility stylesheet was emitted once PER DOCUMENT

`Atomic\StyleManager\Manager` registers nineteen constant utility classes
(`aae-flex`, `aae-a-svg`, …) through Elementor's atomic styles pipeline, which
writes and links **one file per cache key per breakpoint**. Keyed by post id,
a page with a builder header and footer linked NINE byte-identical files —
`aae_utility_styles-{4088,236,1457}-frontend-{desktop,tablet,mobile}.css` —
9 requests and ~11 KB for 841 bytes of CSS, on every page of the site. It is
keyed by context alone now (`[ 'aae_utility_styles', 'frontend' | 'preview' ]`,
the shape Elementor's own `Atomic_Widget_Base_Styles` uses), which gives three
files shared by every page; the `after_save` / `deleted_post` invalidations
went with it, since nothing a save can change is in the sheet. 44 → 38
stylesheet links on the store demo. Test: `verify-utility-styles-once.mjs` (9).

Two things on that page that are NOT ours, for the next person who measures it:
the four Google Fonts requests (Roboto, Roboto Slab, DM Sans, Work Sans — the
site KIT's typography and global variables, each asked for in all 18 variants
by Elementor's loader), and the free plugin serving unminified `nav.css`
(40 KB) — `is_dev_environment()` picks `.css` over `.min.css` on a `.local`
host, and production serves the 25 KB minified file.

## The demo pages, rebuilt as a design system (2026-09-13)

"demo page gula remove kore new demo page banao. premium look hote hobe." The
four Loop Filter demos were rebuilt on one design system, in a file of its own:
`E:\Local Testing\demo-system.php`, loaded by `make-loop-demo-pages.php`. The
page files (`make-loop-demo-pages.php`, `demo-store.php`, `demo-acf.php`) own
CONTENT and widget configuration and never name a colour, a size or a font.

What the system is, and why each choice is the one that reads as designed:

- **A type pairing through the `font-family` prop.** `Fraunces` for the
  headline, the card titles and the figures; `Instrument Sans` for everything
  a visitor operates. Both are in Elementor's own Google list, so the atomic
  prop is enough — `Atomic_Styles_Manager::enqueue_fonts()` requests them.
  The prop's `$$type` is **`font-family`**, not `string` (`demo_font()`);
  `aae_str()` there is refused at publish as `invalid_value`. One pair per
  page, because Elementor asks Google for all 18 variants of every family it
  enqueues and this site's kit already asks for four.
- **Type on the ground, hairlines instead of boxes.** No hero band, no discs,
  no white panels, no card borders or shadows: the sidebar groups, the toolbar,
  the page bar and the footnote all sit under the SAME 1px rule
  (`demo_rule_props()`), which is what makes the page one thing. A top-only
  rule needs the four-side **`border-width-v2`** object (`demo_border()`); the
  single-Size form is all four sides.
- **Cool stone, one accent per page** — deliberately not the warm-cream-and-
  serif default. The store is bone and brass, and is NOT dark: the Add to Cart
  widget's button is a base style (`#0c0d0e` on white) that no panel control
  reaches, so a dark ground put a black pill on a black page. That is a
  product gap of exactly the "part inside a twig cannot be styled" class the
  filters were rebuilt for — the button wants to be a part element.
- **Elementor Full Width** (`_wp_page_template = elementor_header_footer`),
  so the theme prints no title above the hero and no `.builder--page-details`
  wrapper whose own CSS outranks a widget's.
- **The page bar is designed, not defaulted** (`ui_pagination()`): numbers
  left, previous/next right, under the rule, Load More dropped. The widget's
  default tree seeds all three controls stacked, which is a fixture.
- **Responsive without breakpoints where possible, with one where not.** The
  card grid is `repeat(auto-fill, minmax(280px, 1fr))`; the sidebar/content
  pair is `flex: 1 0 268` beside `flex: 999 1 0` with `min-width: min(100%,
  480px)` on the content, so on a phone the content drops to its own line and
  the sidebar grows to full width. The sidebar's `position: sticky` is switched
  off on the phone view — a sticky column taller than the screen pins itself
  and the grid scrolls over it — which is the one breakpoint variant in the
  system: `aae_style()` now treats a `tablet` / `mobile` key in its `$states`
  as a breakpoint variant, the shape the panel writes.
- **A figure is not a heading.** `e-heading`'s `tag` enum is h1–h6; a `p`
  fails publish (`tag: invalid_value`). `ui_display()` builds an
  `e-paragraph` for `p`.

Two suites had gone stale under the demos and were reporting the plugin
broken: `verify-loop-readouts.php` still read the grid's chips as bare strings
(they have been wrapped since the publish fix), and `verify-loop-demo-shop.php`
(2026-09-12 00:40, before the store demo) counted a site-wide catalogue of 24
where the page is scoped to 12, and looked for `.aae-a-loop-active-chip`, a
class the container rework removed. Both read the current shapes now. The
shop's category facet also gained `offer => chosen`: with the store's four
categories on the same site it was offering live controls that could only
return nothing — the exact failure the blog's `chosen` note warns about.

Suites after the rebuild: publishable 10, readouts 85, **shop 72**, woo 57,
interop 31, forms 35, date 19, counts 13, drawer 27, marker 16, forms-editor
9, instant 25, widget 22.

## Post Excerpt — an atomic widget with word / char / line limits (FREE, 2026-09-13)

`e-aae-a-post-excerpt` (`inc/AtomicWidgets/Widgets/PostExcerpt/`), category
`aae-atomic-post`, dashboard card under `blog`. Same three modes as the Post
Title's `limit_by` — `none` / `word` / `char` / `line` (a pure-CSS clamp
emitted inline from the twig, so it holds identically in the canvas) — plus
`tag` (p / div / span) and `more`, the ending a word/char trim appends.

**Where the text comes from depends on the mode, and that is the point.**
`none` / `line` read `get_the_excerpt()` — WordPress's own excerpt, every
filter honoured, capped at the site's `excerpt_length`. `word` / `char` read
the manual excerpt when there is one and otherwise the CONTENT as plain text
(`full_text()`), because a limit of 80 words on a post with no manual excerpt
would otherwise be silently capped at 55 with nothing to say so.

Three things measured while building it:

- **Decode EVERY entity, not `wp_specialchars_decode()`'s five.** WordPress's
  excerpt ends in ` [&hellip;]`; the twig escapes plain text on output, so an
  undecoded entity reaches the visitor as the literal characters `[&hellip;]`.
  `html_entity_decode( …, ENT_QUOTES | ENT_HTML5 )` is safe here because
  nothing is printed raw — the opposite call from `Widget_Text::plain()`,
  which protects names a user typed on purpose.
- **Under `WP_ADMIN`, core's Post Excerpt BLOCK hooks `excerpt_length`** (101
  on this site). A suite asserting a literal 55 fails on a correct widget;
  `verify-post-excerpt.php` asserts relative to `apply_filters( 'excerpt_length', 55 )`.
- **Chromium computes `display: flow-root` for a clamped `-webkit-box`.**
  Assert `-webkit-line-clamp` itself, never `display === '-webkit-box'`.

**The editor canvas needed the same mirror the Post Title has** —
`inc/AtomicWidgets/assets/js/atomic-editor/post-excerpt-limit.js`, installed
from `atomic-editor.js`, nudged from `command-bridge.js` on every settings
write. The canvas renders the widget client-side from the schema default (the
sample post's excerpt) and PHP never runs, so without it the panel's limit did
nothing live. Loop-grid CLONES are painted by `fillClone()` from a per-post
`excerpt` / `excerpt_full` pair `ajax_loop_post_data` / `ajax_loop_sample_post`
now return (`Atomic::excerpt_preview_data()`, empty when the widget is off) —
the same two sources the PHP trims from, so the canvas ends on the same word.
Measured: five of six blog-demo cards read identically to the front end, card
for card; card 0 is the authored item and previews the sample post, as the
Post Title beside it does.

The four demos' cards carried a Post CONTENT widget as their excerpt — the
whole article in every card. `ui_card_add_excerpt()` seeds this widget with a
3-line clamp now. Tests: `verify-post-excerpt.php` (27), `verify-post-excerpt.mjs`
(18 — front end, canvas, and the panel driven through the real controls).

## Loop Filters — a part could not be CLICKED in the canvas (2026-09-13)

"checkbox still not editable/styleable, backend e radio show kore, frontend e
checkbox." Three separate causes, all in Pro, all measured on the properties
demo's Property Type facet.

**1. The Option twig's root was the `<li>`, and Elementor attaches children
only where the placeholder is a DIRECT child of the root.** `editor-canvas`'s
`attachBuffer` walks `root.childNodes` for the `elementor-children-placeholder`
comment and otherwise APPENDS the children to the root. Our placeholder sat
inside the `<a>`, so the canvas rendered an empty 14px link with every part
after it. The `<li>` is written by `print_content()` per repeat now, with the
row's state classes (`is-selected` / `is-empty` / `is-overflow`); the twig's
root is the `<a>`. The canvas therefore shows `ul > a` (one placeholder row,
no state to carry) and the front end `ul > li > a` — the same link either way.
**A container template whose children placeholder is not a direct child of
the root renders its children outside their wrapper in the canvas, silently.**

**2. Elementor draws the overlay handles of EVERY hovered ancestor, each at
its own top-left corner.** The list starts at its corner, the row at the
list's, the 16px marker at the row's: three handle stacks over one checkbox,
and the topmost took the click — measured, the click target was the `<ul>`'s
`eicon-handle`. `loop-filters.scss` now hides a container's handles while
something inside it is hovered (`.elementor-element:has(.elementor-element:hover)
> .elementor-element-overlay …`, canvas only); its padding and the Structure
panel still select it. The `display: contents` wrappers of atomic parts take
`:hover`, which is what makes the selector work.

**3. The "radio" was the Swatch part.** The canvas drew a neutral `#c9ccd1`
chip beside every option of any taxonomy facet with `swatches` on; the front
end draws one only for a term with a stored colour. `Assets::enqueue_editor()`
now ships `swatch_taxonomies` (one query over `color` / `image` term meta) and
the mirror gates the chip on it — the store's Colour facet keeps its chip,
every other facet on the site hides it. What a term's colour IS stays
unknowable in the canvas; that the taxonomy has none is not.

Also found: **a bare `href="#"` throws in the editor on every click.**
`handleAnchorClick` runs `document.querySelector( href )` on any hash href and
`querySelector( '#' )` is a SyntaxError — one per element view the click
bubbled through (22 on one click). The Option and Clear placeholders carry
`#aae-option` / `#aae-clear`; any valid, unmatched fragment is fine.

Test: `verify-loop-filter-canvas-parts.mjs` (15) — real clicks on the marker,
label and clear each select their own part; the swatch gate on both a
swatch-less and a swatch taxonomy; the front end's `li > a` intact.

## Loop Filters — the readouts never followed an instant filter (2026-09-13)

"page reload dile Filtering by show kore" — the Active Filters bar (and the
Result Count) only updated on a full page load. The endpoint had re-rendered
both since M2 (`RERENDER_TYPES`, and the response's `filters_html` carried
their ids — measured), but Pro's `swapFilters()` looked the replacement up
with `[data-aae-loop-filter][data-id=…]`, and a readout carries
`data-aae-loop-readout`. So the bar stayed `hidden` and the count kept saying
"1–6 of 12" over a grid of 4, with nothing in the console. The bar's own
chip-remove and Clear links were never intercepted either (`onClick` matched
links under `[data-aae-loop-filter]` only), so they hard-navigated.

Three selectors in `loop-filters.js` now match BOTH attributes: `swapFilters()`,
`onClick()` and `filterRootsFor()` (the loading dim). **Two attributes, one
runtime: anything that walks "the widgets a filter change touches" must name
`[data-aae-loop-filter], [data-aae-loop-readout]`** — the readout attribute
exists so the authoriser never reads a value from a widget that offers no
choices, not so the runtime can skip it. `verify-loop-filter-instant.mjs`
gained an act on the blog demo (28): bar revealed with the chip, count
changed, chip removed instantly, no reload at any step.

## Loop Filters — the chip ✕ and the Clear label (2026-09-13)

"why filter clear cross ✕ and html code not accept" — three things, all in Pro.

**A `String_Prop_Type` runs `sanitize_text_field()` at SAVE.** So `<b>` typed
into the Clear part's Label was stripped before the twig ever saw it, and
`&times;` survived as six characters the twig then escaped — the visitor read
`&times;`. The label is `Support\Inline_Text_Prop_Type` now: still
`$$type: string` on the wire, but its save keeps Elementor's inline allow-list
(`Html_Prop_Type::get_base_allowed_tags()` through `wp_kses`: b/i/em/strong/
span/br…, `<svg onload>` and `onclick` measured gone) and the twig prints
`| raw` behind a `striptags` allow-list.

**DANGER — do NOT switch a shipped prop to `Html_Prop_Type`.** That was the
first version, and it refused every publish of the properties demo: `html` is
a different `$$type`, so every value already saved as `{ $$type: 'string' }`
failed `is_transformable()` — `Settings validation failed. text: invalid_value`
— and the panel's `Text_Control` logged `Prop type is missing` from
`resolveUnionPropType`, because the control is typed for `string`. Changing a
prop's `$$type` is a data migration; changing what its sanitiser keeps is not.

**A ✕ is an icon, not a character.** The Clear part has `icon_position`
(none / before / after, `none` by default so no page changes) and an `icon`
Svg control — an uploaded, sanitised SVG as an `<img>`, or the drawn ✕ in
`currentColor` when empty. An empty Label with an icon keeps "Clear" as the
link's clipped accessible name. That is the route for "html code": the media
library's SVG sanitiser, not a text field.

**The Active Filters chip's ✕ was a `::after` — nothing in the panel could
reach it.** It is the row's Mark part in a new **`remove`** shape now: the bar's
context resolves `marker => 'remove'`, the Mark twig prints the ✕ (or its own
uploaded `icon`), and the stylesheet gives that shape no box, `order: 10` (the
Option row seeds the Mark FIRST; a removal control sits after its label) and
the dim-until-hover the pseudo-element had. Its `is-selected` chain rule is
restated for `--remove` at the same specificity so the chip keeps no border.
The bold-suppression rule (`:has(.aae-a-loop-filter-mark)`) excludes the
remove shape, so a chip stays 600 as before.

**And the bar was INVISIBLE in the canvas.** It renders `hidden` whenever
nothing is applied, and in the canvas nothing ever is — so its chip, ✕ and
Clear could never be selected or styled. `loop-filters-editor.js` un-hides
that one node (DOM only, never saved) and paints the `remove` glyph the canvas
twig cannot know about. `verify-loop-filter-canvas-parts.mjs` asserts it (16).

## Loop Filters — the slider is SIX ELEMENTS (PRO, 2026-09-13)

Three asks in one afternoon — "why is the slider not in the editor", "colour
option chai", "atomic support dao" — and the third is the one that was right
all along. The rail, fill, thumbs and value bubbles were markup the runtime
appended to the Range Form, so nothing in the Style tab could reach them; the
first two answers (a canvas preview drawn by the twig, then Content-tab
colour pickers) treated the symptom. They are gone. The slider is now the
Range Form's **Slider** child (`e-aae-a-loop-range-track`, a container) holding
six LEAF parts — `-rail`, `-fill`, `-thumb` ×2 (`role` min/max), `-bubble` ×2
(`role`) — each with a Style tab. `pro/inc/AtomicV4/Widgets/LoopFilters/Parts/`.

**The runtime MOVES what the builder styled; it no longer draws a slider.** It
still appends the two native `<input type="range">` handles (keyboard, screen
reader) but their thumbs are transparent and sized to the Thumb element
through `--aae-range-thumb-size`, which the runtime measures off the real
thumb — a builder who makes the circle 28px in the panel gets a 28px hit
target under it, same centre. Thumb and bubble get the same inline
`inset-inline-start` (the browser's own centre arithmetic, half a thumb pulled
in at the ends); PHP writes the visitor's current range for the first paint,
the canvas draws 25–75%.

**Paint in the base style, placement in the stylesheet, never both.** Every
colour, size, radius, border and shadow is the part's `define_base_styles()`
(that is what the panel overrides); `loop-filters.scss` carries only what a
base style must not — absolute positioning, `display: none` until `is-live`,
and the hover/focus/moving states, which key on the NATIVE handle through
`:has()` on the track (`.aae-a-loop-range-track:has(> .aae-a-loop-range-handle--min:hover)
.aae-a-loop-range-bubble--min`) because the handle is appended AFTER the parts
and a sibling selector cannot reach back. `is-active` from the runtime covers a
keyboard user mid-adjustment. The fill lost its stylesheet gradient: a
`background-image` there would have painted OVER any colour picked in the
panel. Rail/fill default to `currentColor` mixes (Color_Prop_Type is a plain
string and passes `color-mix(...)` through), so an untouched slider still
inherits the form's ink.

**DANGER — a container part cannot be selected by a click on it.** The Thumb
shipped for one revision as a container holding its bubble (the bubble then
follows for free). Measured: a real mouse click on an atomic container's own
box — a stock `e-div-block` included — selects NOTHING; containers select
through their overlay handle, and a 20px circle under a handle toolbar is the
"cannot click the checkbox" complaint again. Leaves select on a direct click.
So thumb and bubble are both leaves of the track, and the bubble is placed by
the same arithmetic instead of by nesting. `verify-loop-filter-forms-editor.mjs`
clicks Fill, Thumb and Bubble with `page.mouse` at page coordinates — NOT
`locator.click({ force })`, which lands on the element whatever covers it and
so cannot detect this.

Two smaller ones: `e-con` is NOT on these containers — Elementor's own
`.e-con` rules (`position: var(--position)`, `width: 100%`, `border-radius: 0`)
would fight the parts' placement at (0,1,0) by load order; the Option row
never carried it either. And the Date filter seeds its custom-range form
WITHOUT the slider (`default_children_list( false )`) — two dates have no
track, and the Track renders nothing on a live render whose range has no
`has_track` anyway.

The Content-tab **Slider colours** section and the twig-drawn preview are
gone; free's `aae-color` control (below) stays as infrastructure. Suites:
forms **41**, forms-editor **16** (a Style-tab write through
`elementorV2.editorElements.createElementStyle`, the call the panel makes,
paints the canvas Fill and resizes a Thumb), a real `document/save/publish`
of the properties demo kept all six parts.

Doc for builders: `pro/docs/atomic-v4/loop-filters-manual-setup.md` — the page
by hand, which widget for which question, and how the Field filter finds an
ACF field (paste the FIELD KEY; type/mode/choices/bounds come from ACF at
render time) or a plain meta key (Compare as / Stored as decide the SQL cast).
Known gap it records: a sort by an ACF number is only reachable through the
Sort widget's `options` JSON prop, which has no panel control.

## Loop Filters — the ACF dropdown, and REAL rows in the canvas (2026-09-13)

"acf field key dropdown chai … real filter options value o show korte parbo
editor e." Two halves; the second was only possible once the first had told
the editor which post type it was looking at.

### The ACF field is picked, not pasted — `aae-acf-field` (FREE)

`inc/AtomicWidgets/Controls/class-aae-acf-field-control.php` +
`src/modules/atomic/element-controls/AcfFieldControl.jsx`, prop-bound to the
SAME String prop the `Text_Control` wrote (`acf_field`, the `field_…` key), so
no saved page changed shape and `Loop_Filter_Auth::resolve_acf()` is untouched.
The Field and Date filters (Pro) bind it; the Date filter offers only
`date_picker` / `date_time_picker`, the Field filter the ten types
`resolve_acf()` answers for (`AAE_A_Loop_Filter_Meta::ACF_FIELD_TYPES`).

**The list is narrowed to ONE post type, resolved per ELEMENT in the
browser** — controls are built once per widget TYPE, so PHP cannot do it:

1. the sibling `acf_post_type` (a plain `Select_Control`, "From the Loop
   Grid" by default — `Loop_Filter_Widget_Base::acf_post_type_control()`);
2. the Loop Grid this filter targets — `target_grid` is the grid's ELEMENT
   id, empty means the page's only grid — and its `post_type`, unless that is
   `related` / `current_query`;
3. the document's Preview Settings (`elementor.settings.page` →
   `preview_type`, `single/<type>` or `post_type_archive/<type>`), for a
   theme-builder or loop template.

Re-read on every `document/elements/settings` (useListenTo, the
BtnHoverStyleControl pattern), so changing the grid's post type re-scopes the
list live. **A key not in the narrowed list is never blanked** — the control
falls back to a text box holding it, and "Type a key…" opens that box on
purpose. `resolvePostType()` is exported on `window.AAEAcfField` so a canvas
mirror can ask the same question and never disagree with the panel.

The catalogue is `Loop_Filter_Auth::acf_field_catalogue()` (free, beside
`resolve_acf()`): every top-level field of every active group, with `key /
name / label / type / group / post_types / choices / min / max`. Served by
`aae_loop_query_options` with `kind=acf_field`, fetched once per editor
session. `acf_group_post_types()` reads ACF's location rules: `post_type ==`
names the type, a `page_*` rule means `page`, any other post-side rule means
ANY (`*`), and a group whose every OR-branch is a taxonomy / user / options
page / comment / widget / menu / block rule is LEFT OUT — that is term or
user meta, and the Field filter compares post meta. Inactive groups too.

**The panel prints a prop-bound control's label itself** (SettingsField), so
the component must not — it shipped one revision reading "ACF field / ACF
field". And `set_description()` on an `Atomic_Control_Base` subclass renders
nothing for a custom type; the component's own caption is the description.

### The canvas draws the rows a visitor will see — `aae_loop_filter_preview` (PRO)

`pro/inc/AtomicV4/LoopFilters/Preview.php`. The mirror
(`loop-filters-editor.js`) sends, per filter, a MINIMAL tree off the live
model — every Loop Grid on the page and the one filter, each `{ id, elType,
settings }` — and the endpoint PRIMES that tree into the authoriser in place
of the saved document (`prime_document()`), switches to the document,
instantiates the filter from the same data and returns
`preview_rows()` = its own `filter_context()['rows']`. Same code as the front
end, computed from UNSAVED settings; nothing here is a second row builder.
`edit_post` on the document is required; a half-configured filter answers
`[]`, never a 500, because it is asked on every keystroke. **Require the grid
class before touching the authoriser in admin-ajax** — `reset_memo()` calls
`AAE_A_Loop_Grid::reset_summaries()`, and admin-ajax has loaded neither.

In the canvas the Options list keeps its ONE real Option row (the element a
builder styles) and paints the first row's words into it; the rest are deep
CLONES of that row, tagged `data-aae-lf-canvas-clone`, stripped of `data-id`
/ `data-interaction-id` / `href` / the `elementor-element*` classes,
`pointer-events: none`, `aria-hidden` — nothing in Elementor can select or
save them, and a re-render simply drops them until the next paint. **The
overlay is REMOVED from a clone, not declassed** (2026-09-13, "first option
er sathe other option left alignment not okay"): a row's
`.elementor-element-overlay` — the handle toolbar — is `position: absolute`,
out of flow, but a clone that merely lost the overlay's CLASS kept the div as
a flex item in front of the marker, so every clone sat one `gap` (8px) right
of the first. `cloneRow()` deletes the `.elementor-element-overlay` /
`.elementor-editor-element-settings` nodes outright. Painting is idempotent
by a signature on the `<ul>` (`data-aae-lf-rows`) so the childList observer
settles; that signature now also carries the real row's SHAPE — every part's
classes and inline styles (`shapeSig()`, the overlay excluded) — because the
first Style-tab write on a row or one of its parts adds a local style class,
and a clone taken before it would keep the unstyled look. Re-cloning when the
shape changes is what makes "style one row, every row follows" hold in the
canvas the way it does on the front end. Requests are debounced per filter by
a signature of the whole tree, so a grid post-type change re-asks every
filter. A filter
whose rows go away gets its placeholder words back (`data-aae-lf-orig`) — the
first version kept the last real label it had shown. Rows past the filter's
own Limit are not drawn (they sit behind "Show all"); the Search widget and a
list-less filter (slider, dropdown Sort) are never asked. `window.
__aaeLoopFilterRows` exposes the cache for a suite.

Measured on the properties demo: Houses / Flats / Cottages with their real
counts, For sale / To let from ACF's own labels, the four bedroom brackets,
Furnished only — and a Field filter whose picked field has nothing to list
shows "Option" again, not "For sale".

**Suite trap:** the rows land a moment AFTER the document loads and push
everything below them down, so a `boundingBox()` measured before that clicks
the wrong part — `verify-loop-filter-forms-editor.mjs` lost its Fill click
this way. Wait on `window.__aaeLoopFilterRows` settling before a real-mouse
click in the canvas. And write ONE `createElementStyle` per tick when driving
the Style tab from a suite: the first write re-renders the row and destroys
its part views, so a second call in the same tick hits a destroyed view
(Elementor's own `ViewDestroyedError`, not ours) — space them with a wait.

**A Sort DROPDOWN is mirrored ENHANCED** (2026-09-13, "editor mode e sort by
er dan pase apply button ase, frontend e show kore na"): a dropdown submits on
`change` and the front-end runtime adds `is-enhanced` to the `.aae-a-loop-sort`
root, which the stylesheet uses to hide the Apply button — so a real visitor
never sees it. The mirror does not run that runtime, so the canvas kept the
Apply. `walk()` now toggles `is-enhanced` on the sort root for a dropdown
(DOM-only, nothing saves it; removed for an inline/list Sort, which keeps its
Apply). The Apply part stays reachable in the Structure panel for the
no-script fallback. Same principle as every other mirror gate — show what the
visitor sees — with the Drawer the one deliberate exception (its enhanced
state is CLOSED, which would hide the filters a builder must style, so the
canvas leaves it open).

Tests: `verify-loop-filter-acf-dropdown.mjs` (29 — the canvas rows and their
inertness, the marker/label at the same x on the real row and every clone, a
Style-tab background on the Option row and a border on the Mark part reaching
every clone and clearing on delete, the panel's grouped menu, a pick writing
the KEY and the rows following, the Post type override keeping the key in a
text box, undo) and
seven catalogue checks in `verify-loop-filter-seam.php` (146), which register
three throwaway local groups — post-type / status-only / taxonomy — rather
than asserting on whatever the site happens to hold.

## A colour picker on the CONTENT tab — `aae-color` (FREE, 2026-09-13)

Measured against 4.2.4: the atomic panel registers NO colour control type for
the Content tab (`controlTypes` in `editor-editing-panel` is image / svg-media
/ text / textarea / size / select / chips / link / query / … / email); every
picker Elementor draws is a Style-tab control.
`inc/AtomicWidgets/Controls/class-aae-color-control.php` (`aae-color`) +
`src/modules/atomic/element-controls/ColorControl.jsx` register Elementor's
OWN `ColorControl` (from `@elementor/editor-controls`) as a prop-bound control
with `propTypeUtil: colorPropTypeUtil`, layout `two-columns`. Bind it to a
`Color_Prop_Type::make()->default( '' )` and the value is the same
`{ $$type: 'color', value: '#hex' }` a style colour stores — a real publish
accepted it. The twig decides what the colour paints; emit a CSS custom
property and have the stylesheet read it with a fallback, so an untouched
control changes nothing.

**Nothing uses it today.** Its first use was the slider's colours, and the
slider became elements the same day (above) — a Content-tab colour is the
answer only for something that genuinely cannot be an element. Reach for it
before reaching for a twig-drawn part, never instead of making the part one.

## The editor bridge's CodeMirror split (2026-09-12)

**778 KB → 408 KB.** Measured from webpack's own module stats, not guessed:
CodeMirror and its Lezer parsers were **1,053 KB of 2,089 KB** — more than half
the bundle — for ONE panel control, on ONE extension, that most editor sessions
never open.

`responsive-section/inputs/CodeInput.jsx` now loads them with `import()`. Three
things worth keeping:

- **The fallback is a `<textarea>`, not a spinner.** Until the chunk lands — and
  permanently if it never does, which is real on a slow connection or behind a
  CSP that blocks the fetch — the builder edits the same value through the same
  `onChange` and drives the same live preview. A worse editor, not a broken one.
  It is also what makes the swap safe: the value lives in the parent's state, so
  whatever was typed before CodeMirror arrived is the doc it opens on.
- **The promise is per SESSION, not per mount.** Custom CSS can be opened on
  several elements in one sitting; re-fetching a megabyte each time would be
  worse than shipping it eagerly. A failed load clears it so a later mount
  retries.
- **`publicPath` resolves itself.** The runtime computes
  `dir(currentScript) + "../../"`, so a chunk emitted to `assets/build/` is
  found from an entry at `assets/build/modules/atomic/`. Nothing in
  `webpack.config.js` had to change.

Test: `verify-editor-codemirror.mjs` (10). It asserts the two ways a code split
fails while the NUMBER looks right — a chunk whose URL the runtime computes
wrongly 404s, and a control that never finishes mounting leaves an empty box —
so it drives the real editor: no CodeMirror chunk on boot, a real `.cm-editor`
with its gutter after the section is opened, the textarea gone, and the chunk
fetched at that moment.

**Trap when driving that panel:** the code control is gated behind the *Enable
Custom CSS* switch, and `panel.querySelector('input[type=checkbox]')` grabs
whichever switch is first in the panel — Conditional Display's, on a paragraph.
Find it by its label. Also: clicking an element in the canvas is the faithful
gesture and is not usable here, because this theme's preloader overlay sits over
the iframe; select through `$e.run('document/elements/select')`.

## A core widget's text prop is a MOVING TARGET — `Atomic_Text` (2026-09-24)

Elementor 4.3 retyped the three core text props. `e-heading.title`,
`e-paragraph.paragraph` and `e-button.text` are now a **union whose only value
member is `Escaped_Html_Prop_Type`** — a flat string:

```php
[ '$$type' => 'escaped-html', 'value' => 'Hello' ]
```

Up to 4.2 the same props took the nested `html-v3`:

```php
[ '$$type' => 'html-v3', 'value' => [ 'content' => [ '$$type' => 'string', 'value' => 'Hello' ], 'children' => [] ] ]
```

Measured on the installed 4.3.0: that union **refuses** `html-v3`, refuses a
bare `string` envelope and refuses a plain PHP string. Both failures it caused
here were SILENT:

| where | symptom |
|---|---|
| `define_default_children()` in 24 of our element types (47 children) | the child drops in with **no text** and renders Elementor's own placeholder ("Type your paragraph here"). Nothing is logged |
| `aae/create-page` / `aae/update-page-elements` | the WHOLE page is refused with `title: invalid_value` |
| `Aaeaddon_A_Post_Image`'s caption (a render-time `set_settings`) | a blank caption on the front end |

**`Wealcoder\AnimationAddons\AtomicWidgets\Atomic_Text` is the one answer, and
it ASKS rather than assumes.** It builds the candidate envelopes and runs them
through the prop type's own `validate()`, memoised per `type.prop`:

```php
Atomic_Text::prop( 'e-heading', 'title', $text )   // or ::heading() / ::paragraph() / ::button()
Atomic_Text::children( $nodes )                    // a default-children tree
Atomic_Text::one( $node )                          // a single node
Atomic_Text::settings( $type, $settings )          // one settings array
```

Every `define_default_children()` / `build_default_inner_children()` that seeds
a child wraps its return in `Atomic_Text::children( … )`. That is one edit per
method, it is idempotent, and it corrects whatever the nodes inside happen to
contain — including props nobody enumerated.

### DANGER — "replace html-v3 with escaped-html" is WRONG, and the site measures it

**Our own text props were not retyped.** Measured on this site:

| prop | accepts html-v3 | accepts escaped-html |
|---|---|---|
| `e-aae-a-nav-item.text` | **yes** | no |
| `e-aae-a-toggle-switcher-tab.text` | **yes** | no |
| `e-aae-a-progressbar-label.text` | **yes** | no |
| `e-aae-a-social-share-item-title.paragraph` (extends `Atomic_Paragraph`) | no | **yes** |
| `e-heading.title`, `e-paragraph.paragraph`, `e-button.text` | no | **yes** |

A blanket rewrite breaks the first three; a rule keyed on the ELEMENTOR VERSION
is a second thing to keep in step and says nothing about a widget that extends
a core one. Asking the schema is correct for all of them at once, and stays
correct through the next retyping. `Atomic_Text` therefore returns an
**already-valid value untouched** — that is what keeps the html-v3-only props
working.

An unresolvable target (the type is not registered yet) falls back to
`html-v3`, the shape every release before 4.3 took: an unknown answer is the
OLD answer, never a guess at a new one.

### The PRO side, and the JS side

- **Pro** goes through `Wealcoder\AnimationAddonsPro\Compat\Atomic_Text`, which
  delegates to free's class and carries the same probe as a fallback for a free
  older than 4.2.4 — Pro is updated by hand, so that pairing is real, and on it
  Pro must still write an envelope 4.3 accepts. Pro has no autoloader, so it is
  `require_once`d **inside** the methods that need it (editor / MCP paths),
  never at file load — see the lazy-load budgets.
- **`Site\Pages::save()` is the choke point for every ability write.** It runs
  `Atomic_Text::children()` right after `fresh_ids()`, so a model sending the
  old envelope (from its training data, or from a doc written before 4.3) gets
  a page that saves. The tools are forgiving on the way IN and exact on the way
  out.
- **The model-facing example is generated, not typed.** `page_building_guide()`
  builds its heading with `Atomic_Text::heading( 'Hello' )`, so the JSON a model
  copies is always what this site accepts. A sentence naming one shape is how
  the guidance goes stale and the model copies the dead one.
- **In the editor (JS) the same question is asked of `elementor.widgetsCache`**:
  `popup-editor.js`'s `textEnvelope()` reads the prop's DEFAULT out of
  `atomic_props_schema` — a default is by definition a valid envelope — and
  falls back to the union's member list, then to html-v3.

### What was NOT affected, and why the grep lies

`Html_V3_Prop_Type::generate()` appears at 40 call sites, and most of them are
still correct: the target is one of OUR props. A grep for `html-v3` cannot tell
those apart, which is why the fix is a per-node conversion against the schema
rather than a textual replace. Also unaffected: `Aaeaddon_Rich_Text_Prop_Type`
(the Advanced Heading's own `html-v3` type), `inc/wpml-atomic.php` (its
`TEXT_PROPS` map already listed `escaped-html => value`), `Pages::scalar()` (a
flat value falls through its `default` branch and reads correctly), and the
bundled presets — the only live one carrying `html-v3` targets
`e-aae-a-progressbar-label.text`, which still takes it.

Test: `E:\Local Testing\verify-atomic-text.php` (43). It freezes **no shape**:
every assertion requires that what the helper writes is what that prop's own
parser accepts, so it passes on 4.2 and on 4.3 and fails the moment the two
disagree. Its central check walks EVERY registered AAE element's default
children and runs each through the core type's `Props_Parser` — reverting a
single widget makes it fail and name that widget.

## Base styles that never reached the page (2026-09-12)

`verify-atomic-base-styles.php` resolves every declared key through Elementor's
REAL props resolver rather than trusting that a valid-looking key works. It was
reporting **34 dead declarations across 24 widgets**; 13 are now fixed and 21
remain, and the split between them is deliberate.

**Fixed — the repair provably changes nothing that renders.** `width` is a
`Size_Prop_Type` and eleven base styles declared it as a `String`, which the
resolver drops in silence, so `width: 100%` had never once reached the page on
post-title, post-image, post-content, posts, search-query, post-pagination,
accordion, accordion-item, image-hotspot, the nested slider or the loop grid
slider — plus Pro's stack-cards pair. Verified rather than assumed: **555
elements across the three demo pages, before and after, identical to the pixel.**
That is what you expect — `width: 100%` on a block-level element is what it
already computed to.

Also fixed: the Icon List's `list-style: none`, which is **not a schema key at
all** and was dropped outright. That one was visible — the widget renders a real
`<ul>`, and a theme's own content CSS outranks a widget's by a lot (this site's
is `.page-template-default .builder--page-details ul li { list-style: disc }` at
(0,3,1)), so an icon list inside page content rendered with BULLETS beside its
icons and nothing in the panel could switch them off. Moved to
`icon-list.scss` at armour specificity. **Any atomic widget rendering a `ul`
needs the same treatment** — this is the third time that rule has been paid for.

**NOT fixed — every one of these changes what existing pages render, and that is
a decision, not a cleanup:**

| | |
|---|---|
| `aae-a-accordion-item` (10) | most of its background / border / padding / colour is dead across all three variants of four style keys |
| the nested slider's five text and dot parts | `color`, `line-height`, `opacity`, `border`, `box-sizing` — all declared as Strings where the schema wants typed props, same root cause as `width` |
| `aae-a-menu` | `width: fit-content` would SHRINK a nav that is full width today |
| `aae-a-post-pagination-preview-image` | `calc(100% + 24px)` is a deliberate bleed that has never bled |
| `social-share-item`, `progressbar-fill` | see below |

**`transition` accepts only `all`.** Read out of
`Transition_Transformer::get_allowed_properties()`: the core list is literally
`[ 'all' ]`, widened only through
`elementor/atomic-widgets/styles/transitions/allowed-properties`. So
`background-color`, `opacity` and every other property is dropped — which is why
`toggle-switcher-tab`'s transition works (`value => 'all'`) and
`social-share-item`'s, with an identical shape, does not. Either declare `all`
or register the filter; do not spend time looking for a shape bug.

## DO NOT move `Loop_Query_Woo` to Pro (decided 2026-09-12)

It was on the backlog and it is the wrong move. Free's Loop Grid calls it in ten
places across `class-atomic.php`, `class-loop-filter-auth.php` and
`class-aae-a-loop-grid.php` to build a correct product query at all — catalog
visibility, the price lookup-table clause, the lookup-table sorts, the rating and
stock rules.

Measured on the store demo with the shop's own *Hide out of stock items* setting
on: **the grid shows 11 products with the adapter and 12 without** — the twelfth
being the one the shop owner told WooCommerce to hide. Gating that behind a
licence is a correctness regression, not a feature gate: a free site's product
grid would contradict every other product listing on the same shop.

It is the same argument already written down for keeping `Loop_Filter_Auth`
free — *"the Loop Grid itself depends on it, so it must keep working whatever
happens to a licence"* — and it applies here word for word.

## Caching computed artifacts — and why option VALUES are not one (2026-08-06)

Asked directly: "what would we gain by file-caching the option values?" The
measured answer is **nothing**, and the reasoning generalises to every future
cache proposal here, so it is written down rather than re-derived.

### Option values are already cached, by WordPress, in one query

Measured on the dev site:

| | |
|---|---|
| AAE's autoloaded options | ~21 keys, **6.3 KB total** (largest: `aae_animation_settings`, 2.9 KB) |
| The whole site's autoload | 103 options / 30.5 KB — healthy |
| AAE options NOT autoloaded | 4 (`aae_pp_cache_versions`, `aae_speed_preview_secret`, two popup migration markers) |

Autoloaded means `wp_load_alloptions()` fetches all of them in **one** query at
boot, so `get_option('aae_atomic_widgets')` costs **zero** additional queries —
it is already in memory. A file cache can only remove a per-option query, and
there is no per-option query to remove.

It also is not where the time goes. On that site a static file answered in 6 ms
while `robots.txt` — full WP boot, no theme, no render — took **720 ms**, and
the cause was 1,444 PHP files recompiling per request with OPcache absent. The
DB was not measurably involved. Option file-caching moves ~1 ms of that; OPcache
moves ~400-550 ms.

**`config.php` is already this pattern, done correctly**: a 128 KB static file,
versioned by shipping with the release, read with `require`. With OPcache it is
approximately free, and it cannot go stale because it is code.

### If you DO cache a computed artifact, these are the rules

Worth caching is something **expensive to COMPUTE**, not something expensive to
fetch — the flattened config index (`wcf_config_index()`), a generated
stylesheet, a resolved registry. Never a raw option value.

1. **Put the version in the FILENAME, not the contents.** A version inside the
   file has to be read before it can be checked, which is the cost you were
   avoiding.
2. **Write atomically** — temp file plus `rename()`. Two concurrent requests
   writing the same path produce a truncated PHP file, and the next `include`
   is a fatal, not a cache miss.
3. **`var_export()`, never string concatenation.** Generated PHP that is later
   included is an arbitrary-code-execution surface, and WP.org review flags
   runtime PHP generation.
4. **Accept that it does not work multi-server.** A file written on one node is
   not on the others. Redis is shared; the filesystem is not.
5. **Assume the directory may be read-only.** Managed hosts (WP Engine, Kinsta)
   restrict plugin directories, and `uploads` can be synced or wiped.

### DANGER — OPcache makes a written PHP cache STALER, not fresher

On a server with `opcache.validate_timestamps=0`, a cache file you just wrote is
**not read** until the PHP process reloads. The faster the server is configured,
the longer the stale copy survives, and nothing errors. This is the same trap
that makes a plugin update keep running its previous code, which is why
`Server_Advisor::maybe_reset_after_update()` exists.

### DANGER — do not hook the option/meta write hooks to keep a cache fresh

This has already cost a day once. The Loop Grid count cache (previous section)
was written and removed the same day because keeping it correct meant hooking
`updated_post_meta` / `added_post_meta`, which fire many times per save — every
save and every bulk import became a storm of `update_option()` writes, to avoid
a query core was already caching. *"It cost more than it saved."*

The same shape applies to option values: another plugin, WP-CLI, or the user can
write the option, and a file cache has no way to know without subscribing to
those hooks.

### What was done instead (2026-08-06)

Per-request memoisation, which has none of the above failure modes because it
cannot outlive the request: the atomic registry, the registerable-class
classification, `is_widget_active()`, asset path/version resolution, and
`wcf_config_index()`. Measured on `/aae-v4-widgets/`: registry builds per page
view went from ~459 (446 rendered elements, each rebuilding it) to **1**.

`wcf_get_config()` moved from `wp_cache_get()` to a `static` in the same pass.
That was a **correctness fix, not just a speed one** — it cached the config
under a key with no version, so on a site with Redis or Memcached a plugin
update could keep serving the previous release's config until someone flushed
the cache by hand. A static cannot outlive the request, so it cannot be stale.

Regression tests: `E:\Local Testing\verify-perf-{registry-memo,classify,active-widgets,config-index}.php`.

### Redis / Memcached compatibility — audited 2026-08-06

Both plugins are safe with a persistent object cache. Pro contains **no**
`wp_cache_*` calls at all; free's remaining ones are one `wp_cache_set` in
`inc/admin/page-import.php` (own group, 60 s TTL, admin only — fine) and the
transients, which are core's API and genuinely benefit from Redis.

**Two defects found and FIXED in `inc/admin/Notices/Notices.php`.** They were the
same incident: one caused a visible symptom, the other was the wrong cure.

1. **Snoozing a notice did nothing on any site with a persistent object cache.**
   `snooze()` writes with `set_transient()`, but `is_dismissed()` read
   `get_option( '_transient_' . $id )` — the transient's underlying option row.
   That row only exists while transients live in `wp_options`; with Redis or
   Memcached `set_transient()` writes to the cache and creates **no row at all**,
   so the read returned false forever and the notice reappeared on the next page
   load. Now `get_transient()`, which is correct in both storage modes and also
   honours the expiry the raw option read ignored.
2. **`wp_cache_flush()` on notice dismissal, removed.** It emptied the entire
   site's object cache — every option, query and term — because someone closed a
   notice, and on a shared Memcached instance could reach beyond this site. It
   was almost certainly added to fight defect 1, and could never have fixed it:
   under an object cache the row it wanted does not exist, so flushing just makes
   the next read miss and find nothing again. `update_option()` and
   `set_transient()` maintain their own cache entries, so nothing needed manual
   invalidation.

`inc/admin/base/AaeaddonWXRImporter.php:621` still flushes, deliberately — that is after
a full demo import, where the blast radius is proportionate.

**The generalisable rule:** never read a transient through its option row. Write
with `set_transient()`, read with `get_transient()`. The option-row shortcut
works on exactly the sites that have no object cache, which is why it survives
testing and then fails on the customer running Redis.

Test: `E:\Local Testing\verify-notice-object-cache.php` (6 checks). It flips
`wp_using_ext_object_cache( true )` to take the Redis code path without
installing Redis, and asserts the OLD read path is blind in that mode — so a
future refactor cannot quietly reintroduce it and still pass.

## Cache / optimization plugin compatibility

**Slice 1 SHIPPED 2026-08-01** (the image gate + box reservation).
**Slice 2 SHIPPED 2026-08-02** (the LiteSpeed/Rocket filter fencing).
**Slice 3 SHIPPED 2026-08-02** (the skip-lazy opt-out marker + the per-page
admin-bar modal). All three slices are done; everything below the "SHIPPED"
blocks is the original design, kept for the research and the source citations
— check it against the SHIPPED blocks before trusting a detail, since two of
its instructions turned out to be wrong (the `data-no-optimize`-only fence and
the static `API::purge_post()` call).

### SHIPPED — the image gate (Slice 1)

Measured on the real plugin (LiteSpeed 7.8.1, image lazyload on, logged out):
**5/5 atomic reveal animations ran on a placeholder → 0/5**, on both the cold
and the warm view, with no added latency (median enter→first-style-write 2-3ms).

| File | What |
|---|---|
| `pro/src/modules/atomic-v4/effects/image-gate.js` | the whole gate — detection, promotion, per-image shared promise, debounced `ScrollTrigger.refresh()` backstop, and the `window.AAEImageGate` seam |
| `pro/…/effects/animation/triggers.js` | `wireTrigger` wraps its `play` via `gatePlay()`; prebuilt-`animation` and `scrub` modes promote at bind instead (they cannot be deferred) |
| `pro/…/effects/{parallax,tilt,sticky,image-hover,cursor-hover-effect,mouse-move-effect,horizontal-scroll-anim}/index.js` | `promoteLazyImagesIn(el)` at bind — these measure or move a box and never call `wireTrigger` |
| `free/src/modules/atomic/common.js` | `Registry.register()` wraps `kind.play` through the seam — belt for the EDITOR replay path only |
| `free/…/Widgets/PostImage/{class,twig}` | `image_width`/`image_height` props → `<img width height>` + an aspect-ratio fallback when the ratio prop is `auto` |
| `free/…/Widgets/Posts/{class,twig}` | same for `aae-a-post-thumb`, which was the only lazy + unsized + **0px-tall** image in the atomic line |

Verified on the frontend: the thumb now ships `width="768" height="512"` and
LiteSpeed generates a correctly-sized placeholder from it instead of collapsing
to zero.

**Tests / fixtures** (`E:\Local Testing\`): `verify-cache-compat.mjs` (5
checks), `make-cache-compat-page.php` (fixture 9852 — five cases incl. nested
animated ancestors and the same attachment animated twice), `set-litespeed.php`
+ `_run-ls.mjs` (toggle LiteSpeed settings; **`wp litespeed-option` fatals on
this machine**, so write the `litespeed.conf.*` options directly),
`clear-elementor-cache.php`.

**GOTCHA — `currentSrc` alone cannot prove promotion happened.** After the swap
the browser picks a **srcset candidate**, so `currentSrc` is a different sized
file than `data-src` forever. Compare the `src` ATTRIBUTE too, or a correct
promotion reads as "still lazy" — this produced a full false-alarm cycle in the
probe. The gate does compare both.

**GOTCHA — a finished Regular Animation is invisible to sampling.** fadeUp ends
at opacity 1 / transform none and `clearProps` wipes the inline style, so the
computed values equal an element that never ran. `verify-extension-effects.mjs`
sampled for distinct states and started FAILING when LiteSpeed made the page
render faster (tween ran at 404ms, cleared at 1462ms — before the first
sample). It now latches style mutations from `document_start` and passes on
either signal. **Any assertion of the form "did this animate" needs the latch,
not a sample.**

### SHIPPED — the JS/CSS fence (Slice 2)

Plan steps 3, 4 and 6 below. Measured on the real plugin (LiteSpeed 7.8.1, JS
Combine + Minify + **Defer mode 2 "Delayed"**, logged out, fixture
`aae-cache-compat`), driving the page with **scroll only** — never a pointer or
key, because LiteSpeed promotes every delayed script on the first
`mouseover/click/keydown/wheel/touchmove/touchstart` (`assets/js/js_delay.js:1`)
and a test that touches the page measures nothing. `scroll` is deliberately not
in that list, which is what makes the test possible.

| | without the fence | with it |
|---|---|---|
| AAE runtime files present as tags | **0 of 11** (all swallowed into the parked combined file) | 11 |
| `window.gsap` / `ScrollTrigger` / `AAEADDON` | **all undefined** | all defined |
| image animation played | **no**, 0 style writes | yes |
| inline `<style>` blocks left in place | **0 of 11** | 11 |

| File | What |
|---|---|
| `pro/inc/Performance/class-cache-compat.php` | the whole fence — path fragments + inline markers on 6 LiteSpeed/Rocket filters, and the per-page `comb_ext_inl` opt-out |
| `pro/class-plugin.php` | `Cache_Compat::instance()` in `include_files()` — must stay on `plugins_loaded` |
| `pro/…/class-lazy-scripts.php` | `data-no-optimize`/`data-no-defer` on the performance loader |
| `free/inc/Atomic/InteractionsMap.php` | same attributes on the interaction maps — **in FREE**, since free ships the runtime that reads them |
| `pro/…/{TriggerMap,LazyAssets,FormConditions\Renderer,Popup\Registry}.php` | same, for the v4 trigger map, the popup lazy loader, the form-condition map and the popup critical CSS |

**GOTCHA — inline scripts are matched by CONTENT, not by URL.** `_js_inline_defer()`
(`optimize.cls.php:983`) runs `str_hit_array($con, $cfg_js_defer_exc)` against
the script BODY, so a path fragment can never protect an inline block. This
produced a real, silent break: `wcf-addons-ex.js` is on the protected path list
and stayed live, but it reads `WCF_ADDONS_JS`, which is localized onto the FREE
v3 core handle (`free/class-plugin.php:187`) and prints as that handle's
`-js-extra` block. v3 is out of scope, so the block was delayed and the live
file threw `WCF_ADDONS_JS is not defined` — taking ScrollSmoother down and
leaving every scroll-driven animation unplayed, with the runtime itself loading
perfectly. Hence `Cache_Compat::INLINE_MARKERS`, and the rule behind it: **the
fence follows the dependency graph, not the scope boundary.**

**GOTCHA — LiteSpeed intermittently ends up DEACTIVATED mid-session.** Happened
twice on 2026-08-02. `\LiteSpeed\Base` stops existing on the front end, lazyload
silently stops, and the fixture page comes back clean — which reads exactly like
"the fence worked". `active_plugins` in the DB genuinely loses the row; there is
no `deactivate_plugins` call anywhere in LiteSpeed's source and nothing in
`debug.log`. **Cause NOT identified** — it was first blamed on `guest-on`, but it
recurred without Guest Mode, and a deliberate replay (activate → write
`litespeed.conf.*` → frontend request → `clearElementorCache` → `set-v3-state`)
would not reproduce it. Recovery: `wp plugin activate litespeed-cache`. This is
why `verify-cache-jsopt.mjs` asserts `parked > 0` FIRST — never trust a green
cache run that did not prove the optimizer ran.

Guest Mode is still not worth using here: `js-delay` gives the same defer mode 2
behaviour Guest Optimization forces, without the guest branch.

**GOTCHA — the optimizer never runs here by default, and it looks like a pass.**
`Optimize::_finalize()` bails on `!Control::is_cacheable()`, which needs
`LITESPEED_ON`, which `conf.cls.php:459` only defines when `LITESPEED_ALLOWED`
is set — i.e. on a real LiteSpeed server. Before the plugin was re-activated the
fixture page came back with zero combined files and zero parked scripts, which
reads exactly like "the fence worked". Always assert that the optimizer DID
something (`verify-cache-jsopt.mjs` checks `parked > 0` first) before believing
a green run.

**GOTCHA — never assert "did it animate" against one effect's signature.** The
first version of the probe checked for a `clip-path` write, which is only true
while fixture case B is configured as `reveal`. The fixture was re-saved with
`elasticPop` (transform/opacity) mid-session and a perfectly animating page
reported as broken. Assert the effect's own played marker (`__aaeImgPlayed`)
and print which effect ran. Same family of trap as the finished-Regular-Animation
row above.

**Deliberately NOT registered: `litespeed_optimize_css_excludes` /
`rocket_exclude_css`.** Combining deletes the member `<link>`s and re-emits one
file at head-top, so an EXCLUDED sheet keeps its old position while everything
else collapses — excluding is what MOVES our CSS against Elementor's (0,2,0)
atomic base styles. The order-neutral `litespeed_optm_css_comb_ext_inl` => false
is used instead. See the cascade DANGER below before adding one.

**Verified in the v4-only state too** — every v3 widget and extension off, so
`has_active_legacy_assets()` is false and `get_library_scripts()` returns []:
11/11, image animation played. In that state neither `wcf--addons-ex` nor
`WCF_ADDONS_JS` is emitted at all, so the `WCF_ADDONS_JS` inline marker goes
inert (a substring matching nothing) and the remaining v4 runtime — `gsap`,
`ScrollTrigger`, `SplitText`, `aae-atomic-common`, the effect bundles — is
covered entirely by the path fragments. **The fence does not depend on v3.**

**DANGER — `set-v3-state.php` destroyed a real site's v3 enablement.** On
2026-08-02 its snapshot read `wcf_save_extensions` / `wcf_save_widgets` as `''`
in one WP-CLI process moments after a `status` run in another reported 31 and 93
active, so `restore` wrote empties back over the originals. Root cause never
found. The script now ABORTS rather than proceeding when the snapshot is not a
populated array. Note `Animation_Settings::maybe_enable_used_v3_widgets()` will
NOT heal this: it bails unless the option is `false` (absent), and an empty
string is not absent — `delete_option()` first, and even then it only restores
the slugs the content references (36 here, not 93).

**Gated on a cache plugin actually being present** (changed 2026-08-02, revising
the "hook unconditionally" decision). `Cache_Compat::litespeed_active()` reads
`LSCWP_V` / `\LiteSpeed\Core`, `rocket_active()` reads `WP_ROCKET_VERSION`, and
only that plugin's filters are hooked. Timing is safe because WordPress includes
every active plugin's main file BEFORE `plugins_loaded`, where we construct.
The original argument still holds for the PATHS — they are self-scoping, since
they only ever match our own asset URLs, so on a page with no atomic content
they match nothing. It does NOT hold for `INLINE_MARKERS`: `WCF_ADDONS_JS` is a
v3 global, so an ungated entry reaches pages this feature has no business
touching. Never use `is_plugin_active()` here — it only exists in admin.

**Hardening pass (2026-08-02), all three found by reading, all now covered by
`pro/tests/atomic-v4/image-gate.test.js` (12 tests, `npm run test:atomic-v4`):**

- **Leak — the per-image promise could never settle.** Neither `load` NOR
  `error` is guaranteed: a hung request, or a lazyloader re-assigning `src`
  before ours lands, leaves both silent. The listeners then stay attached for
  the life of the document and every later play awaits a promise that will
  never resolve — burning the gate timeout on every play, forever, which is the
  exact failure the detection rules exist to prevent, re-entered from behind.
  Fixed with `PROMOTE_TIMEOUT` (10s, deliberately far longer than the gate's own
  1s so a slow connection does not trip it). **Verified by disabling the fix and
  watching the test fail** — and note the test races the promise against a
  resolved sentinel rather than awaiting it, because a bare `await` turns this
  defect into a hung suite with no output instead of a named failure.
- **`push(...nodeList)` in `unsettledImagesIn`.** A loop-grid/archive subtree
  with thousands of images passes every node as a separate argument and throws
  RangeError past the engine's limit — works on every page you test, dies on the
  one page with a big archive. Now `Array.from`.
- **`page_has_animations()` memoised a NEGATIVE.** Enqueues land during render,
  so an early caller legitimately sees false; caching that answered for the
  whole request from the one moment it could not know, and failed in the
  safe-looking direction (page silently combined, no error). Only a positive is
  memoised now; `wp_script_is()` is an array lookup, so re-asking is free.
- `add_js_exclusions()` also now drops non-strings before `array_unique`, which
  compares by string cast — one nested array in a third party's list would
  otherwise raise "Array to string conversion" on every request, in a filter we
  do not own, on a page that was working.

Checked and found sound: the promotion→`ScrollTrigger.refresh()`→`onEnter`→play
path cannot recurse (each image promotes once, the refresh is debounced, and the
shared promise short-circuits re-entry); `InteractionsMap::print_maps()` clears
`$entries` after printing; `protected_paths()` memoisation runs the filter once.

**Tests** (`E:\Local Testing\`): `verify-cache-jsopt.mjs` (11 checks),
`check-cache-compat-filters.php` (are the filters registered, do they emit the
right paths, does a string setting survive), `set-litespeed.php` +
`_run-ls.mjs` gained `js-defer` / `js-delay` / `inline-comb` / `js-off` /
`guest-on` / `guest-off` modes.

**Known gap, accepted:** the fence is Pro-only, so a free-only site with JS
delay on still loses its animations. Free carries the inline-tag attributes
(which is why those live in `InteractionsMap`), but nothing registers the file
paths. Revisit with slice 3's Pro-only trap discussion.

### SHIPPED — the skip-lazy opt-out marker (Slice 3, step 5)

Performance > **Cache Compatibility**, default OFF. When on, every `<img>`
inside an animated element gets `class="skip-lazy" data-no-lazy="1"` and the
cache plugin leaves it eager. Measured on the fixture with LiteSpeed lazyload
on: 6 images inside animated elements marked and served with real URLs, the 1
image outside any animated element still lazy-loaded — so it is scoped, not a
site-wide "turn lazy loading off". Setting off → 0 marked, lazy loading fully
restored.

| File | What |
|---|---|
| `pro/inc/Performance/class-skip-lazy.php` | the whole feature |
| `pro/inc/Performance/class-performance.php` | `cache_compat` schema group |
| `free/inc/Atomic/InteractionsMap.php` · `pro/…/Support/TriggerMap.php` | `has( $id )` — "is this element animated" |

**The field is named `enable` for a reason.** `Performance::is_active()` reads
that exact key and then applies the shared display-conditions control, so the
naming is what gives the marker per-page targeting without building anything —
which is most of what step 7's modal was for.

**Why output buffering, when that is not the obvious choice.** The marker must
land on the `<img>` ITSELF (Rocket has no parent-class mechanism, so a class on
the wrapper passes a LiteSpeed test and does nothing on the commoner plugin).
But we do not render those images: `data-interaction-id` comes from Elementor
and the tag is built in Elementor's own Twig
(`modules/atomic-widgets/elements/atomic-image/atomic-image.html.twig`), so
there is no attribute filter to hook, and `wp_get_attachment_image_attributes`
never runs. The images are also usually DESCENDANTS of the animated element, so
a per-widget filter would miss them anyway. Buffering between
`elementor/frontend/before_render` (`element-base.php:500`) and `after_render`
(`:583`) is what is left.

Three rules make that safe, and each is load-bearing:

1. **Nothing hooks unless it will do work** — no cache plugin, setting off,
   admin, or editor preview → `ob_start()` is never called. An always-on buffer
   around every element would be a real cost paid by every site for a feature
   almost none enable.
2. **Only the OUTERMOST animated element is buffered** (`$open_id` doubles as
   the "already inside" flag). Animated elements nest — fixture case C is fadeUp
   inside fadeUp — and nested buffers would rewrite the same `<img>` repeatedly.
3. **The close is keyed by element id, never a counter.** If another plugin's
   `after_render` bails early or an element renders nothing, a counter pairs the
   close with the wrong element and swallows its output.

**Hook priority is not arbitrary:** `open` runs at `before_render` **100**
because every extension registers its interactions on that same hook at
10-25, so only by 100 can the maps answer for this element. `close` runs at
`after_render` **0** so we rewrite exactly what the element rendered.

`mark_images()` uses regex, not DOMDocument — a fragment parse/serialise
normalises markup, mangles HTML5 void elements and drops what it thinks is
invalid, which is a destructive amount of change for adding one class. It also
returns the ORIGINAL html when `preg_replace_callback` returns null (PCRE limits
on a huge element): an unmarked image is a missed optimisation, an empty one is
a broken page. 17 cases in `E:\Local Testing\verify-skip-lazy-marker.php` —
quoting styles, self-closing, uppercase, idempotence, foreign `data-no-lazy`,
empty input, and a 4000-node subtree.

Toggle it with `wp eval-file set-cache-compat.php on|off|status`.

### SHIPPED — the per-page override modal (Slice 3, step 7)

Front-end admin-bar node **AAE Cache** → modal for the page you are looking at.
Three states (`inherit` / force on / force off) stored as `_aae_cache_compat`
post meta, saved over AJAX with the established contract (nonce
`wcf_admin_nonce`, `manage_options`).

| File | What |
|---|---|
| `pro/inc/Performance/class-cache-compat-page.php` | meta, precedence, admin-bar node, AJAX, purge, the live report |
| `pro/inc/Performance/class-cache-scope.php` | page-wise caching — writes LiteSpeed's own include/exclude lists |
| `pro/src/modules/atomic-v4/cache-compat-page.js` | the modal |
| `pro/assets/css/cache-compat-page.css` | its styling |
| `pro/inc/Performance/class-skip-lazy.php` | `Cache_Compat_Page::resolve()` wins over the global answer |

**Standalone modal, NOT `popup-settings-core.js`** (decided 2026-08-02).
`buildSettingsModal()` hardcodes its own title and iterates module-level
`PSET_TABS`/`PSET_FIELDS`, so reuse meant parameterising a shipped, working
module for a second caller with a different field set — regression surface for
no gain. The `aae-v4-pset-*` CLASS NAMES are reused so it reads as the same UI;
the container ids are its own, because the popup CSS is id-scoped and only
enqueued where that UI loads.

**`inherit` deletes the row, it does not store the string.** Keeps "never
touched" and "explicitly back to default" identical, and stops the meta table
filling with rows that mean "do nothing".

**The report reads LIVE values, not just our settings** — including whether
Guest Optimization is forcing lazyload on. A panel that mirrors only our own
option confidently shows the wrong answer on the commonest visitor path.

`current_post_id()` uses `get_queried_object_id()`, not `get_the_ID()`: inside a
loop the latter answers for whichever post is rendering, which on an archive is
not the page you are on. Singular only — an archive has no post to hang meta
from, and writing onto its first post would be worse than offering nothing.

**Tests:** `verify-cache-compat-page.php` (15 — precedence, garbage meta,
report shape, purge does not fatal) and `verify-cache-compat-page.mjs` (16 —
admin-bar node, modal, three radios, Escape writes nothing, save round-trip,
force-on marks images with the global setting OFF, inherit deletes the row,
logged-out visitors get no UI and no config).

#### Per-file asset controls — RESEARCH, measured 2026-08-02

For the modal's Files tab. Everything below was verified on the running site,
not read off documentation. Three findings decide the design.

**FINDING 1 — combining DESTROYS every per-file attribute.** Measured on the
same handle, same page:

| | LiteSpeed off | Combine + Delay on |
|---|---|---|
| `contact-form-7` tag | `<script data-wp-strategy="defer" defer fetchpriority="high" id="contact-form-7-js" src=…>` in HEAD | **tag ABSENT** — swallowed into the combined file |

So head/footer, defer/async and fetchpriority are **meaningless unless that file
is also excluded from combine**. A UI offering them independently would let
someone set defer on a combined file and watch nothing happen, with no error.
**Selecting any per-file attribute must imply "do not combine" for that file.**

**FINDING 2 — `print_scripts_array` reordering works, and WordPress does NOT
re-resolve dependencies afterwards.** Reversing the array changed the emitted
document order as asked — and produced `aae-effect-scroll-to` BEFORE
`ScrollToPlugin`, which `Assets.php:44` declares as its dependency. That is the
`Cannot read properties of undefined (reading 'getScrollFunc')` failure mode,
reproduced on demand. Reordering is only safe between handles that are mutually
independent, and it can never protect against UNDECLARED deps. **Do not ship
free-form drag-sort.**

**FINDING 3 — core polices defer/async for us, so those are safe to expose.**
`filter_eligible_strategies()` (`class-wp-scripts.php:1084`) recurses into every
dependent and downgrades to blocking unless all of them can also be delayed, and
refuses any handle with an inline `after` script. Proven: `defer` on jQuery
emitted `data-wp-strategy="defer"` with **no** `defer` attribute. The user
cannot break the page with this control. `fetchpriority` likewise propagates via
`get_highest_fetchpriority_with_dependents()`.

Supporting mechanics, all verified:

- **head ↔ footer both work** via `wp_script_add_data( $h, 'group', 0|1 )`.
  `wp_register_script()` in WP 7.0.2 calls `add()` WITHOUT `$args`, so every
  handle has `args = null` and `set_group()`'s legacy `args === 1` branch never
  fires — the data value always wins. Moving a file to head **drags its whole
  dependency chain with it** (observed: `swv-js` followed `contact-form-7`).
- **Styles DO have a footer group** (`WP_Styles::do_footer_items()` →
  `do_items( false, 1 )`), so CSS can be moved too — but moving CSS to the
  footer causes FOUC, so it is not worth exposing.
- **CSS has no defer/async and no fetchpriority** — `WP_Styles` has zero
  fetchpriority support. The only per-file levers are `style_loader_tag`,
  `media` and `conditional`, so "async CSS" means the
  `media="print" onload="this.media='all'"` swap, which is our code.
- **No core preload API.** Nothing emits `rel=preload` for enqueued assets; we
  would print it at `wp_head` ourselves. An unused preload logs a console
  warning, so it only earns its place on the GSAP core, which is 71 KB and gates
  everything.
- **Third-party "lazy" is the riskiest item.** Our Performance module already
  does it for AAE handles; extending it to arbitrary handles bypasses exactly
  the protection core provides in Finding 3 — inline `-js-extra` / `-js-after`
  blocks still print immediately and would reference globals the lazy file has
  not defined yet.

**Recommended scope:** per-file **head/footer**, **defer/async**,
**fetchpriority** for JS (each implying no-combine), plus the existing
no-combine / do-not-load. Skip drag-sort and third-party lazy — they are the two
that break a page silently, and neither has a core safety net.

#### Per-page LiteSpeed controls (added 2026-08-02)

The modal grew two more tabs: **LiteSpeed** (four kill switches) and **Files**
(live per-file combine exclusion). Stored in their own row,
`_aae_cache_compat_ls` — NOT folded into `_aae_cache_compat`, which shipped as a
scalar three-state string and would have needed a migration for every saved
page, for no gain.

| Switch | Lever | Verified at |
|---|---|---|
| Image lazy load | `LITESPEED_NO_LAZY` + mirror LiteSpeed's own `litespeed_no_image_lazy` meta | `media.cls.php:778`, `:832` |
| CSS/JS optimization | `LITESPEED_NO_PAGEOPTM` | `optimize.cls.php:235` |
| HTML minify | `litespeed_html_min` filter | `optimizer.cls.php:35` |
| Combine inline CSS/JS | `litespeed_optm_{css,js}_comb_ext_inl` | `optimize.cls.php:1043`, `:869` |
| Per-file combine | `litespeed_optimize_{js,css}_excludes` | `optimize.cls.php:869`, `:1043` |

All are checked BEFORE any guest branch, so they hold under Guest Optimization.
`do_action( 'litespeed_conf_force', … )` is deliberately unused for exactly the
opposite reason: the guest branches read
`defined( 'LITESPEED_GUEST_OPTM' ) || $this->conf( … )`, which short-circuits
before `conf()` is consulted, so a forced value is invisible on the commonest
logged-out path.

**Writing LiteSpeed's own `litespeed_no_image_lazy` meta is supported, not a
hack** — `Metabox::setting()` is a bare `get_post_meta()`
(`metabox.cls.php:144`). Side effect by design: their metabox and our modal
share one row.

**The file list is discovered LIVE** from `WP_Scripts::$done` / `WP_Styles::$done`
at `wp_footer` PHP_INT_MAX, printed as `window.AAE_CACHE_COMPAT_ASSETS`. It
cannot be localized — `wp_localize_script` runs at enqueue time, long before the
page knows what it printed. Selections are stored as site-relative paths because
that is what both plugins match on.

**GOTCHA — read that global LAZILY.** The modal bundle is an enqueued footer
script and the inventory prints AFTER it, so capturing
`window.AAE_CACHE_COMPAT_ASSETS` at module scope yields an empty list forever.
Measured: the Files tab rendered 0 checkboxes on a page with 48 scripts and 37
stylesheets. Read it inside the function that needs it.

**GOTCHA — do not count `litespeed/javascript` as a substring.** LiteSpeed's own
delay-JS library contains the literal `script[type="litespeed/javascript"]`
inside a `querySelectorAll`, so a raw substring count never reaches zero and
reports a working kill switch as broken. Match the `<script …>` TAG. Same class
of error as the clip-path assumption above: measure the thing, not a proxy.

**Server-side, selections are intersected against the paths the CLIENT reports.**
The server cannot recompute the inventory in an admin-ajax request — no template
renders, so `$done` is empty — so the client sends the list it was shown and
each path must additionally look like a real asset (site-relative, no `..`,
ends `.js`/`.css`, ≥8 chars). Without that the endpoint is an "add any string to
LiteSpeed's exclusion list" writer, and a substring of `/` would exclude every
asset on the site.

**The CSS list carries an in-UI warning, and it is not decoration.** Excluding a
stylesheet from combine MOVES it (combined output is re-emitted at head-top), and
our overrides tie Elementor's atomic base styles at (0,2,0), so document order
decides the winner. A flip looks like a styling opinion, not a bug. Shipped
because it was explicitly asked for, with the risk stated where the choice is
made.

**Tests:** `verify-cache-ls-controls.mjs` (15) — asserts against RENDERED HTML,
not our stored value, since "stored off but LiteSpeed ignored it" is the failure
being tested for. Includes the scope check that another URL is still optimized.

**GOTCHA — `wp eval-file` runs the file inside a function.** The script body is
NOT global scope, so a top-level `$pass = 0` and a `global $pass` in a helper
are different variables and the summary prints "0 passed, 0 failed" whatever
happened — a test that cannot fail. Use `$GLOBALS[...]` in these scripts.

#### SHIPPED — page-wise caching, the Cache tab (2026-08-02)

The brief: **"cache 2–4 pages, usually just the homepage, and control it all
from the front-end modal."** Answered with LiteSpeed's own settings — the
feature adds a UI, not a mechanism. `pro/inc/Performance/class-cache-scope.php`
plus a fourth tab (first in the row, and the one that opens).

| Control | Writes | LiteSpeed reads it at |
|---|---|---|
| "Cache only the pages I pick" | `/` into `litespeed.conf.cache-exc` | `control.cls.php:871` |
| "Always cache this page" | two lines into `litespeed.conf.cache-force_uri` | `control.cls.php:729` |
| "Never cache this page" | `litespeed_no_cache` post meta (theirs) | `control.cls.php:706` |
| Cache lifetime | a TTL appended to both include lines | `Utility::str_hit_array($uri,$list,true)` |

**Precedence, all three of them, measured — not assumed:**

1. **Force Cache URIs BEATS Do Not Cache URIs.** `control.cls.php:869` reads the
   exclude list only `if ( ! self::is_forced_cacheable() )`. That is the entire
   reason "exclude everything, then include four pages" is expressible.
2. **`litespeed_no_cache` post meta beats Force Cache URIs** — the metabox check
   at `:706` returns before the force-URI check at `:729` runs. So "never" wins
   over "always", and `Cache_Scope::state_for()` checks it first for that reason.
3. **`/` in the exclude list matches every URI** — it falls through to the plain
   `strpos()` branch of `Utility::str_hit_array()`. Anchoring it would defeat it.

**THE COST, and it must stay in the UI.** A page kept out of the cache is also
kept out of **every optimization**. `Media::finalize()` and
`Optimize::_finalize()` both bail on `! Control::is_cacheable()`. Measured:

| | parked | combined | lazy |
|---|---|---|---|
| `/aae-cache-compat/` (included) | 6 | 2 | 7 |
| `/aae-v4-widgets/` (excluded) | **0** | **0** | **0** |

**GOTCHA — the ordering that makes that true is counter-intuitive.** I first
concluded the opposite from reading the source: the optimizer runs inside the ob
callback (`litespeed_buffer_finalize`, Media at 4, Optimize at 20) while
`Control::finalize()` is hooked to `shutdown` 0, which *looks* later. It is not.
**PHP flushes output-buffer handlers only after every shutdown function has
run**, so `shutdown` 0 really is earlier and the cache decision is already final
when the optimizer looks. The probe recorded `is_cacheable()` at both moments and
they agree. Do not "fix" this back.

**Two lines per page, not one.** `^/path/$` is an exact match — and the needle is
the raw `$_SERVER['REQUEST_URI']`, query string included, so a visitor landing on
`/?utm_source=fb` would miss the include list and hit the exclude-everything line
instead: the one page you asked to cache, uncached for exactly the traffic a
landing page gets. The second line `^/path/?` has no closing `$`, so it is a
starts-with test on the literal `/path/?` — every query-string variant, and
nothing else (`/path/team/` does not start with `/path/?`). The TTL goes on
**both** or the variant silently uses the site default.

**Plain permalinks disable the control.** `path_for()` returns `''` when the
permalink contains `?`, and the tab says why: `?p=12`, `?page_id=12` and
`?p=12&utm=x` are all the same page and no single line covers them without also
covering something else.

**Only our own lines are ever touched.** `set_selective()` adds/removes the `/`
sentinel and nothing else; `set_included()` filters out lines matching this
post's patterns and re-adds. A hand-written WooCommerce cart rule survives every
toggle. `normalise()` accepts the raw textarea STRING shape too — older versions
and imports have both stored it that way, and a malformed option degrades to "no
rules" instead of fatalling in `array_search`.

**`set_selective()` purges the WHOLE cache** and is a no-op when already in the
requested state — every page on the site just changed cacheability, and
re-sending the same value from an unrelated tab must not throw the cache away.

**GOTCHA — `esc_html__()` is the WRONG escaper for `wp_localize_script` strings.**
They are JSON-encoded (correct for a JS context) and assigned with `textContent`
(which cannot execute markup), so `esc_html()` only double-escapes: the panel
rendered `LiteSpeed&#039;s Force Cache URIs` literally. Use `__()`. Fixed for the
whole `i18n` array and `report()`; the pre-existing `&quot;` in the Files tab's
note came from the same cause.

**GOTCHA — Playwright: `waitForLoadState('load')` after clicking Save is a
no-op.** The page is already loaded, so it resolves immediately and the options
are read before the POST lands — reported "nothing was written" while the very
next assertion showed everything saved. Use `page.waitForEvent('load')`, armed
BEFORE the click.

**Tests:** `verify-ls-force-uri.mjs` (11 — the precedence and the cost, with a
throwaway probe mu-plugin recording `is_cacheable()` at both moments),
`verify-cache-scope.php` (36 — asserts matches through LiteSpeed's OWN
`Utility::str_hit_array()`, not the strings we stored; foreign lines survive;
garbage options), `verify-cache-scope-modal.mjs` (17 — admin-bar → tab → radio →
save → options → what the two pages actually serve). `set-ls-uri.php` toggles the
lists by hand.

#### SHIPPED — the private-mode speed panel (2026-08-02)

**The in-page cache modal is GONE.** Its controls now live in a floating,
draggable panel that only exists on a tokenized preview URL. Admin bar
**AAE Cache** is a link into it, opening in a new tab.

The reason is a measurement, not a preference:

| | logged in | logged out |
|---|---|---|
| requests | **97** | **30** |
| JS files | 49 | 14 |
| CSS files | 40 | 6 |

A logged-in request is never cacheable and `Router::can_optm()` gates the CSS/JS
pipeline, so **LiteSpeed applies no combine, minify or delay at all while you
are logged in**. Every control in the old modal was being operated from the one
view that could not show its effect. (Image lazyload is the exception — it runs
for logged-in users too, because `Media::finalize()` gates on `is_cacheable()`
alone. "LiteSpeed does nothing when logged in" is too strong.)

| File | What |
|---|---|
| `pro/inc/Performance/class-speed-preview.php` | token, guest forcing, URLs, panel assets + config |
| `pro/src/modules/atomic-v4/speed-panel.js` | the floating panel (replaces `cache-compat-page.js`) |
| `pro/assets/css/speed-panel.css` | shell + the carried-over `.aae-cc-*` control styles |

**Two URLs, deliberately.** `?aae_preview=<token>` is guest render + panel;
`?aae_guest=<token>` is guest render with *nothing* of ours in it. The panel is
CSS and JS that would land in a Lighthouse report, so it does not try to hide
itself — **Audit mode** navigates to the second URL and the Back button returns.
There is NO measurement UI in the panel: the browser ships Lighthouse, and a
worse instrument competing for trust is worth less than nothing. What the panel
adds is the two things Lighthouse cannot do — change settings live, and report
whether LiteSpeed acted on this render at all.

**DANGER — `Speed_Preview` must be constructed at plugin FILE-LOAD time**, which
is why `animation-addons-for-elementor-pro.php` requires it in the main class
constructor instead of the `plugins_loaded` block with everything else.
`Router::is_logged_in()` MEMOISES `is_user_logged_in()` into a static, and
LiteSpeed calls it from its own `plugins_loaded` callback; this plugin's `init`
is priority 11. Register the `determine_current_user` filter there and LiteSpeed
has already cached "logged in", so `Vary::after_user_init()` calls
`Control::set_nocache( 'logged in user' )`. The symptom is maddening: WordPress
agrees you are a guest (no admin bar) while LiteSpeed does not (0 delayed, 0
combined) — and the same URL fetched server-side with no cookie shows 6 and 2.
Plugin files are all included before any `plugins_loaded` callback, so
registering there beats every plugin regardless of load order.

**Consequence — `Speed_Preview::secret()` never CREATES the secret.**
`wp_generate_password()` lives in `pluggable.php`, which does not exist yet at
file-load time. `secret()` is read-only and returns `''`; only `make_token()`
(called at `admin_bar_menu`) calls `ensure_secret()`. No secret means no token
was ever issued, so refusing to verify is the correct answer, not a degradation.

**Auth is the token, not a nonce.** `wp_create_nonce()` is seeded from the user
id and session token, so for a logged-out visitor it returns the same string for
everybody and authenticates nothing. `Cache_Compat_Page::guard()` therefore
accepts EITHER nonce + `manage_options` OR a valid preview token, and the AJAX
actions are registered on `wp_ajax_nopriv_` as well. The token is
`<expiry>.<hmac-sha256 truncated to 32 hex>`, compared with `hash_equals`,
expiry checked first, secret rotatable to kill every outstanding link. For its
lifetime the link carries this page's cache-settings access — that is the
feature, and the panel says so.

**Simulated vs true visitor.** With your login cookie still in the browser the
render is faithful but the session is not; the panel badges this and offers
**Copy link**, because no page can open a private window for you. A cookieless
browser is badged "true visitor". Copy uses `execCommand` as the primary path,
not a legacy fallback — `navigator.clipboard` is unavailable on insecure origins,
which is exactly where this gets used.

**GOTCHA — `window.AAE_SPEED` DOES NOT EXIST at module-eval time.** The bundle is
an enqueued footer script (`wp_footer` 20); its config prints at `wp_footer`
PHP_INT_MAX because the asset inventory inside it needs `wp_scripts()->done` to
be complete. `var CFG = window.AAE_SPEED` at module scope is *guaranteed*
undefined — the script loads, the global is in the page, and no panel appears
with nothing in the console. Read it inside `build()`. Same trap as
`AAE_CACHE_COMPAT_ASSETS`; it will happen again.

**GOTCHA — do not assert on `link[href*="speed-panel.css"]`.** LiteSpeed combines
stylesheets, so the panel's own `<link>` is swallowed into
`/wp-content/litespeed/css/<hash>.css` and the tag is gone while the rules
apply. Assert `getComputedStyle(panel).position === 'fixed'`.

**Playwright rules for anything that saves through this panel**, all three
learned from failures that looked like product bugs:

1. Wait on the save **response** (`waitForResponse` on `admin-ajax.php`), never a
   load event. `waitForLoadState('load')` resolves instantly on an
   already-loaded page; `waitForEvent('load')` settles when the reload paints,
   which is not ordered against the server finishing its write. Both reported
   "nothing was written" for saves that had plainly worked.
2. Do **not** call `page.reload()` afterwards — the panel reloads itself and you
   get `net::ERR_ABORTED; maybe frame was detached?`. Wait for
   `#aae-speed-panel` instead; that IS the reload.
3. Scope the save button to `.aae-sp-foot`. The header's **Audit mode** button
   carries the same `.aae-cc-btn.is-primary` and navigates away.
4. You cannot read the response BODY — the page navigates and Playwright loses
   it. Assert the written row instead.

**Tests:** `verify-speed-panel.mjs` (30 — forged/expired/absent tokens, guest
render, audit mode shipping no trace of the panel, all four tabs, drag +
persistence, a save from a genuinely cookieless browser, and the same save
refused with no credential). The three older suites were ported to open the
panel via `openSpeedPanel()` in `lib/aae-harness.mjs` rather than the modal:
`verify-cache-compat-page.mjs` (16, rewritten), `verify-cache-ls-controls.mjs`
(15), `verify-cache-scope-modal.mjs` (17).

#### SHIPPED — Files tab: search, sizes, per-file loading (2026-08-02)

Three additions to the panel's Files tab, all measured before shipping.

**Search + "only changed".** The fixture page lists 55 assets. Matches handle
AND path, because people look for `contact-form-7` and `/plugins/contact-form-7/`
about equally. Filters by HIDING rows, never by rebuilding the list — every row
owns live `<select>` state bound to `ls` on change, and re-rendering per
keystroke is how a filtered-out choice gets silently dropped on save. A group
whose rows are all hidden gets `.is-empty`.

**Measured sizes, and the honest answer about coverage.**

| | possible in-page? | what the panel shows |
|---|---|---|
| **CSS** unused % | yes, as an ESTIMATE | `86 KB · 91% unused (est.)` |
| **JS** coverage | **NO** | size only, plus a pointer to DevTools > Coverage |

Per-file JS coverage needs V8's counters via `Profiler.startPreciseCoverage`
over CDP — that is what the DevTools Coverage panel drives. There is no web API.
`window.Profiler` EXISTS and looks like the answer; it is the JS Self-Profiling
API, needs a `Document-Policy` header, and samples call stacks, not per-file
bytes. Measured, not assumed. Do not try again.

The CSS estimate fetches each file BY PATH (so it works even though LiteSpeed
combined it away), parses it into a `media="not all"` `<style>` — which
populates `cssRules` without affecting the page — and tests each selector
against the live DOM. Measured on the fixture: 1821 rules, 91% unused for the
combined bundle; 58% for `advance-tooltip.css`. Both plausible.

**It always reads HIGH and the UI says so.** Rules that only apply on `:hover`,
or to classes JavaScript adds later, match nothing in a static document and
count as unused. It is a hint about where to look, never permission to delete.

**GOTCHA — test `selectorText` BEFORE recursing into `cssRules`.** Chrome
supports CSS nesting, so a plain `CSSStyleRule` now HAS an (empty) `cssRules`
list. Checking that first recurses into nothing and `continue`s past every style
rule — the probe reported "0 rules" on a 228 KB stylesheet, which reads like a
parse failure rather than a logic bug. Also: a constructed `CSSStyleSheet` +
`replace()` parsed nothing here; a real `<style>` element does.

**Per-file position and strategy (JS only).** `wp_script_add_data($h,'group',0|1)`
and `…,'strategy','defer'|'async'`, applied at `wp_enqueue_scripts` PHP_INT_MAX.
Styles get neither — `WP_Styles` has no strategy and no fetchpriority, and
moving CSS to the footer causes FOUC.

**The combine-exclusion is DERIVED, not stored.** Combining deletes the
individual tag and every attribute on it, so "put this in the footer, deferred"
and "combine this" are contradictory. `paths_needing_exclusion()` computes the
exclusion from the attributes themselves — one source of truth, and values
stored before the rule existed still behave. Verified by watching the tag
reappear when a position is set, and fall back into the bundle when the value is
rejected.

**Core is the safety net, and it fires.** Verified on the live page: `defer` on
`jquery-core` emitted `data-wp-strategy="defer"` with **no** `defer` attribute,
because `filter_eligible_strategies()` refuses a handle whose dependents carry
inline `after` scripts — while a leaf script got the real attribute. This is why
defer/async is safe to expose and free-form drag-sort is not.

**GOTCHA for tests — do not hardcode `jquery-core` as "a combined file".**
LiteSpeed excludes jQuery from combine by default, so it always has its own tag;
and WordPress correctly REFUSES to move it to the footer because head scripts
declare it as a dependency and `WP_Scripts::set_group()` clamps a dependency to
its dependent's group. Two assertions failed on a working feature. Pick the
victim dynamically: an inventory path that is absent from the rendered HTML.

**Why jQuery loads is a dependency question, not an enqueue one.** On
`/test-ac/` it is queued by nobody and pulled in by three handles that name it
in `deps`: `aaeal-essential--global-core` (animation-addons-al-extension) and
the hello-animation theme's `skip-link-focus-fix` and `hello-animation-script`.
Dequeuing all three removes jQuery entirely — verified. This is the Files tab's
whole purpose, and the reason "Do not load" is best-effort by design: WordPress
still prints anything a still-queued script depends on.

**Tests:** `verify-file-controls.mjs` (22 — search by handle and by path,
only-changed, sizes measured, CSS reports a percentage and JS does not,
position/strategy reaching the RENDERED tag, core's refusal to defer jQuery, a
leaf getting the real attribute, dequeue winning over a strategy, and
out-of-allow-list values never reaching the page).

#### The Files list must only show what actually loads (2026-08-02)

**The panel listed itself.** `asset_inventory()` reads the page the panel is
standing on, and that page carries the panel — so `aae-speed-panel` appeared as
a row offering "Do not combine" and "Defer" for a file that does not exist on a
visitor's page. `Cache_Compat_Page::SELF_HANDLES` now filters it, matched by
HANDLE (ours, stable) rather than path (changes with the build directory).

Audited on `/test-ac/` by fetching the logged-out page and checking each listed
handle three ways — own `<script>` tag, code present inside LiteSpeed's combined
file, or absent entirely. Result: **10 of 10 remaining handles genuinely load;
only `aae-speed-panel` did not.** Worth keeping that distinction in mind when
someone reports "this file isn't on my page": a combined file has NO tag of its
own, so view-source is not evidence of absence.

**"Do not combine" now tells the truth when combine is off.** `combine_state()`
reads `litespeed.conf.optm-js_comb` / `optm-css_comb` live, and the panel relabels
the option to "Do not combine (nothing is combined)" plus a banner naming which
of JS/CSS is off. An enabled control that cannot do anything is worse than an
absent one — you set it, nothing changes, and you debug the wrong thing.

#### What the UI does when there is NO cache plugin (2026-08-04)

Same rule as the row above, applied to every surface at once: **a control that
cannot act is hidden, and the hiding is explained where it is visible.** The
gates, and what each one is gated on:

| Surface | Gate | Behaviour without it |
|---|---|---|
| Performance → Cache Compatibility panel | `Cache_Compat::is_active()` | already hidden (`schema_for_ui()`), value kept in the option |
| Admin bar → **AAE Cache** | `Cache_Compat::is_active()` in `can_edit()` | node absent |
| Panel → Cache tab, LiteSpeed tab | `CFG.hasLs`, per tab | tab not built at all |
| Panel → "What LiteSpeed did to this render" | `CFG.hasLs` | block not built |
| Panel → Files tab | **not gated** | stays; only "Do not combine" is disabled |

**`is_active()`, not `litespeed_active()`, for the admin bar** — a WP Rocket
site has a real use for the Animation tab's marker override, and narrowing the
gate to LiteSpeed would hide the node from them too.

**The Files tab was the bug, and it is the one worth remembering.** It used to
open with `if ( ! CFG.hasLs ) return noLs;`, which was too broad by three
controls: "Do not load" is `wp_dequeue_script()` and Position/Strategy are
`wp_script_add_data()` — plain WordPress, no cache plugin involved. Dropping a
script a page does not need is the most useful thing in the panel for a site
with no cache plugin, and it was unreachable. Gate per CONTROL, not per panel.

**The disabled option is disabled, not removed.** A page saved while LiteSpeed
was active can still carry `nocombine`; removing the option would make the row
read "Load normally" and misreport a stored choice that returns the moment
LiteSpeed does. The exclusion list is left untouched for the same reason.

**Saying `noLs` three times is not an explanation.** "No LiteSpeed Cache
detected on this site." answered none of the questions someone actually has —
is this broken, can I get it back, is anything here still usable. One notice at
the top (`noLsTitle`/`noLsBody`/`noLsStill`) answers all three, and `howStart`
swaps to `howStartNoLs` because the original names the Cache tab, which is no
longer on screen. **A first step pointing at a tab that does not exist is worse
than no first step.**

#### Cache_Advisor — which cache plugin, and can this server use it (2026-08-04)

`pro/inc/Performance/class-cache-advisor.php`, rendered by `<CacheAdvice>` at the
top of the free Performance screen. Rides the existing
`aae/performance/dashboard_payload` filter as a `cache` key — no second seam.

**The recommendation is a server × plugin matrix, and the server half is the
part nobody is told.** LSCache's page cache runs ONLY on LiteSpeed/OpenLiteSpeed
or through QUIC.cloud (`conf.cls.php:459` defines `LITESPEED_ON` only when
`LITESPEED_ALLOWED` is set). On nginx or Apache every settings screen renders and
nothing caches. So:

| server | LiteSpeed Cache | state | says |
|---|---|---|---|
| LiteSpeed | active | `good` | "Your setup is ideal." |
| LiteSpeed | absent | `warn` | the one real recommendation |
| LiteSpeed | installed, off | `warn` | "…but LiteSpeed Cache is switched off." |
| other | active | `info` | works, but page caching does not run here |
| other | absent/off | `info` | informational only — never nag |

Three things that are load-bearing, each of which was wrong first:

- **`detect` delegates to `Cache_Compat`**, never re-tests the constants. Those
  checks are what the whole fence hangs off; a second copy that drifted would put
  the advice and the behaviour out of step.
- **Installed-but-inactive is its own case.** The action link resolves to
  Plugins / install-search / wordpress.org, and its `kind` is threaded INTO the
  copy — an "install LiteSpeed Cache" headline over a "Go to Plugins" button
  reads as the plugin not knowing what is already installed. `verify-cache-advice.mjs`
  asserts the headline never says "install" when the kind is `activate`.
- **Green must keep meaning "nothing to do".** LiteSpeed on nginx is `info`, not
  `good` — green under "this server cannot use all of it" contradicts the
  sentence it tints.

**Adding W3 Total Cache (or any plugin) is one entry in `plugins()`** —
`slug`/`name`/`detect`/`support`/`note`. It is already listed with
`SUPPORT_PLANNED`, which reports it if running and never recommends it: someone
on W3TC today needs to know AAE does not fence its files there yet, because
that is the difference between "my animations broke when I turned on JS combine"
being a mystery and being a known limitation with a stated workaround.

**Tests:** `verify-cache-advice.mjs` (14 — payload shape, all three states, the
rendered card matching the server's own headline and tone, the Cache
Compatibility tab absent, and the admin-bar node gone with a guard against the
false pass where the whole admin bar is missing) and `verify-panel-nols.mjs`
(20 — tab set, which tab opens, the notice, the Files tab surviving with only
"Do not combine" disabled). Both run against a site with LiteSpeed deactivated.

#### Custom asset bundles — BUILT, PROVEN, THEN REMOVED (2026-08-02)

**DO NOT REBUILD THIS.** A full custom concatenator shipped and was deleted the
same day. It worked; that was not the problem.

It let you define N groups, send files to each by searching, and give each group
a position and a defer/async strategy. `Asset_Groups` handled the four things a
concatenator must: dependency order via `all_deps()`, dependents kept alive by
leaving members registered with `src = false` and a dep on the bundle, inline
`data`/`before` blocks moved onto the bundle (the `WCF_ADDONS_JS is not defined`
class of bug), and relative `url()` rewriting. Tests: 27 + 21 assertions, all
green, including a purpose-built fixture of three stylesheets in a deep
directory pointing up one level, sideways and up two.

**Why CSS bundles were dropped first — MEASURED, and not the failure anyone
predicts.** The URL rewriting was fine; all three hostile paths survived
byte-for-byte. What broke was ORDER. A CSS bundle must be excluded from
LiteSpeed's combine or the combine swallows it — and an excluded stylesheet
keeps its old position while every other sheet collapses to the top of `<head>`,
so the cascade changes:

| | before | after |
|---|---|---|
| body font | `Manrope` | `"DM Sans"` |
| body colour | `#111` | `#000` |
| page height | 9542px | 11317px |

No error, no console warning, no failed request. And there was nothing to win:
LiteSpeed already merges every stylesheet into one, CSS has no defer or async,
and footer CSS causes FOUC.

**Why the whole feature went.** With CSS out, a JS bundle's only real gain is
narrow: pulling a set of scripts out of the blocking combine so they can be
deferred while still costing ONE request instead of N. That is genuinely useful
on a page with fifteen plugin scripts. On the pages here — 3 delayed scripts, 1
combined file — it cannot produce a measurable difference, and it added a whole
concatenator, a cache directory, a sweeper and a repeater UI to maintain. The
per-file controls that survive (no-combine / do-not-load / head-footer /
defer-async) cover the same intent without owning a build step.

**If it is ever wanted again**, the constraints are: JS only; the bundle must be
excluded from LiteSpeed's combine or its position and strategy are deleted with
its tag; members must stay registered with `src = false` or anything depending
on them silently never prints; `data` and `before` inline blocks move to the
bundle while `after` stays on the member; refuse handles that are external,
conditional, or (for CSS) contain `@import`.

### Design for the remaining slices (PLANNED — researched 2026-08-01)

Users install WP Rocket / LiteSpeed / Perfmatters to make pages fast, and those
plugins are currently free to reach in and break every animation on the page.
There is **no compat code at all** today: grepping both plugins' `inc/` for
`rocket|litespeed|skip-lazy|no-lazy|lazyload` returns nothing but a v3
changelog line.

**Decisions taken — do not re-litigate:**

- **LiteSpeed Cache first, one plugin at a time.** Free, installs from wp.org
  (7.8.1 is already installed on the dev site, deactivated), and it does all
  three risky things — image lazyload, JS defer/delay, CSS combine/UCSS. The
  compat layer is plugin-neutral by design, so the second plugin is mostly
  extra TESTING, not extra code.
- **The opt-out marker is a Performance-panel setting, default OFF.** Marking
  our images `skip-lazy` silently cancels the lazy loading the user installed a
  plugin to get. Fix 1 keeps both, so most sites should never need the marker.

### The evidence — measured, not assumed (`home-2`, top to bottom)

A 3rd-party lazyloader was simulated exactly as they all work (`src` →
`data-src`, then an IntersectionObserver with `rootMargin: 200px` swaps it
back):

| | CLS | shifts | ST refresh | height grew | **animations that fired on a not-yet-loaded image** |
|---|---|---|---|---|---|
| native `loading="lazy"` | 0.087 | 19 | 20 | +1293px | **0 / 24** |
| 3rd-party JS lazyload | **0.657** | 31 | 5 | +1813px | **23 / 23** |

**23/23 is the headline, not the CLS.** The plugin assigns `src` ~200px before
the viewport; ScrollTrigger fires at `top 85%`, before the bytes land. Every
reveal animation plays on an empty box and the image then pops in unanimated —
the animation is not "slightly off", it is destroyed. CLS 0.657 is a distant
second (Google's "poor" starts at 0.25). Note the refresh count went DOWN (5 vs
20) while the height grew MORE: stale trigger positions also stay stale longer.

For comparison, native lazy on a page whose images reserve their box (`home`)
moved 3 of 83 triggers by ≤19px and grew 0px. **The root cause is unreserved
space, not laziness** — laziness only decides whether the reflow lands at load
or mid-scroll.

### Four independent failure axes

| # | Plugin feature | What it breaks | Owner |
|---|---|---|---|
| 1 | Image/iframe/video lazyload | the animation itself (23/23 above) + CLS | ours to fix |
| 2 | JS defer / delay / combine | GSAP + ScrollTrigger never initialise in time | ours to exclude |
| 3 | CSS combine / minify / UCSS | **Elementor V4 atomic styles** — a known, widespread 2026 issue | Elementor's, but we inherit it |
| 4 | **HTML Minify** | whitespace inside headings → **SplitText** | ours, and it has no per-tag opt-out |

Axis 3 is not ours but lands on us anyway: V4 splits styles across many more
files, and combine can drop or reorder them; UCSS ("Remove Unused CSS") is the
single most-reported Atomic-CSS culprit since atomic became the default for new
sites in April 2026. Our `define_base_styles()` output rides that same pipeline.
**Unverified and must be tested, not assumed:** whether UCSS also strips the
Custom CSS extension's generated `[data-interaction-id="…"]` rules and its
top-level `@keyframes` — those selectors do appear in the DOM, so they may well
survive; `@keyframes` is the more likely casualty.

### The exclusion mechanisms — read out of LiteSpeed 7.8.1's own source

Do not take these from the docs. The docs describe the SETTINGS screens and are
silent or misleading on the developer-facing half; every name below was read
from `wp-content/plugins/litespeed-cache/src/`, which ships as plain PHP (no
build step — the installed copy IS the source, unlike Elementor).

| Need | LiteSpeed 7.8.1 | WP Rocket |
|---|---|---|
| skip image lazyload — attribute | `data-no-lazy`, `data-skip-lazy`, `data-lazyloaded`, `data-src`, `data-srcset` (`media.cls.php:1053`) | `data-no-lazy`, `data-skip-lazy`, `skip-lazy`, `loading="eager"`, … |
| skip image lazyload — by class | `litespeed_media_lazy_img_cls_excludes` | class on the `<img>` |
| skip image lazyload — by parent class | `litespeed_media_lazy_img_parent_cls_excludes` | **none** |
| skip image lazyload — by src | `litespeed_media_lazy_img_excludes` | `rocket_lazyload_excluded_src` |
| skip JS defer | `data-no-defer` attr (`optimize.cls.php:977`); `litespeed_optm_js_defer_exc` | `rocket_exclude_defer_js` |
| skip JS delay | `litespeed_optm_js_delay_inc` — an **include** list, see below; `litespeed_optm_gm_js_exc` (Guest Mode) | `rocket_delay_js_exclusions` |
| skip JS/CSS optimize (incl. inline) | `data-no-optimize` attr (`optimize.cls.php:889/1135/1169`) | — |
| skip JS combine | `litespeed_optimize_js_excludes` | `rocket_exclude_js` |
| skip CSS combine | `litespeed_optimize_css_excludes` | `rocket_exclude_css` |
| skip UCSS | `litespeed_optimize_ucss_file_exc_inline`, `litespeed_optm_css_to_be_removed` | — |

Three things the documentation got wrong or left out, each of which would have
produced a broken implementation:

1. **The `skip-lazy` class works on BOTH plugins** — LiteSpeed hardcodes it
   into the class excludes at `media.cls.php:1002` (WP core ticket 44427)
   before the settings list is even consulted. *(An earlier revision of this
   section claimed the class does nothing on LiteSpeed — refuted by review;
   `:1064` is where the merged list is checked, `:1002` is where `skip-lazy`
   enters it.)* So the portable marker is `class="skip-lazy"` +
   `data-no-lazy="1"` belt-and-braces; no custom-class filter registration is
   needed for parity.
2. **JS Delay: the include list only matters in defer=1 mode.** Under defer=2
   ("Delayed") — which **Guest Optimization forces** (`optimize.cls.php:85-87`)
   — EVERY parsed script is delayed regardless of `litespeed_optm_js_delay_inc`
   (`:1263`, `:1002` for inline). What protects a file there is the **exclude**
   lists, checked first (`:1258`, fed by `litespeed_optm_js_defer_exc` /
   `litespeed_optm_gm_js_exc`) or `data-no-defer`. Absence from the include
   list is NOT safety.
3. **LiteSpeed's own lazyload threshold is 300px** (`litespeed_lazyload_threshold`,
   `media.cls.php:892`), not the 200 the simulation used — slightly more
   generous, and the 23/23 race still happens well inside it.

**DANGER — the marker must go on the `<img>` itself, never only the wrapper.**
WP Rocket has no parent-class mechanism at all; a class on a parent `<div>`
does nothing there. LiteSpeed does have one, so a wrapper-only implementation
would pass a LiteSpeed test and fail silently on the more widely-installed
plugin. Our animated element IS the wrapper, so the marker has to be written
onto its descendant images.

**`data-no-optimize="1"` is LiteSpeed's own convention for exactly our case** —
it stamps it on every inline script it injects itself (`gui.cls.php:1167,1184`,
`media.cls.php:892,897`). Step 4 below is not a workaround, it is the intended
API.

### The plan, in order

**1. Wait for the image before playing (Pro, runtime, no setting).**

**DANGER — the dispatcher is NOT the choke point.** An earlier revision said
"`common.js` funnels every kind through one dispatcher, so wrap `kind.play` in
`Registry.register()`". Review refuted it: what `scan()` funnels is **`bind`**
(`common.js:325`); the frontend play is a **private closure built inside each
effect's bind** and handed to `wireTrigger` (`regular.js:361-381` →
`triggers.js:102`). `kind.play` on the registry object is called only by the
editor replay paths (`common.js:610-612`, `:552-554`). A register-time wrap
ships a gate that no visitor ever runs — it passes when the admin tests and
does nothing in production.

The real wiring is three call-site classes, all in Pro
(`src/modules/atomic-v4/effects/`, shared module `image-gate.js`):

1. **`wireTrigger`'s play callback** (`triggers.js:102`) — covers regular, text
   (`text.js:729`) and image-animation (`index.js:348`): wrap the callback in
   `whenImagesSettled(el, play)` with a **~1s timeout** so a broken image can
   never block an animation forever. The deferral must stay invisible to
   `chainCompletionDrain`/`stillRunning` (`common.js:268-283`, `:580`) or
   children drain before their gated parent; skip completion hooks on
   `repeat:-1` tweens entirely (onComplete never fires).
2. **Scrub mode** (`triggers.js:241-262`) has no play callback — ScrollTrigger
   drives a prebuilt tween. Promote the images at bind time instead; a scrub
   cannot be deferred.
3. **Geometry effects** (parallax/tilt/sticky/image-hover/cursor-hover/
   mouse-move/horizontal) never call `wireTrigger` — promote at bind time so
   they measure real geometry, not a placeholder's.

Free's `Registry.register()` still gets the `kind.play` wrap as a cheap belt
for the editor replay path — harmless (LiteSpeed never rewrites the editor) but
correct if a cache-rewritten page is ever replayed. Defer only the PLAY, never
the ScrollTrigger creation — the one-shot `once: true` retirement in
`triggers.js` is decided from the trigger's own config, and moving the trigger
would change which instances qualify. After a promoted image loads with no
reserved box, schedule one debounced `ScrollTrigger.refresh()` — otherwise this
fix recreates the "settles after load, nothing refreshes" bug it exists to
solve.

**DANGER — `complete` and `naturalWidth` both LIE on a real lazyloader.** The
markup LiteSpeed actually emits is (`placeholder.cls.php:275-289`):

```html
<img data-lazyloaded="1" src="<PLACEHOLDER>" data-src="<REAL>" data-srcset="…" width=… height=…>
```

`src` holds a *real* placeholder — an SVG data-URI of exactly the declared
width×height, or an LQIP base64 — so `img.complete` is **true** and
`naturalWidth` is **non-zero**, and with the responsive placeholder it is even
the correct size. Both obvious "has it loaded" tests return a false positive and
the animation plays on the placeholder. (The measurement above did not hit this
only because the simulation stripped `src` entirely; real-world detection is
harder than the simulation, even though its CLS is better.)

**Detect by marker + URL comparison, never by pixels — and never by marker
presence alone.** LiteSpeed's client lib keeps `data-lazyloaded`/`data-src` on
the element **forever after loading** and signals completion via class
`litespeed-loaded` / `data-ll-status="loaded"` (`lazyload.lib.js:51,121,493`).
"Marker present ⇒ not final" therefore burns the full gate timeout on every
play of every already-loaded image, forever — a gate that silently adds 1s to
everything. The correct test: not-final only when the **resolved** known source
attribute (`data-src`, `data-lazy-src`, `data-litespeed-src`, `data-lazyload`,
`data-orig-src`; compare via `new URL(v, baseURI).href`) differs from
`currentSrc`, or the image is genuinely incomplete; done =
`complete || litespeed-loaded || ll-status="loaded"`. Treat
`img.closest('picture')` as final — `<source>` elements stay live, so
`currentSrc` never equals `data-src` there and the comparison would false-flag
every picture-wrapped image.

Then **promote it ourselves**: copy `data-src`→`src`, `data-srcset`→`srcset`
**and `data-sizes`→`sizes`** (LiteSpeed renames all three,
`placeholder.cls.php:276-281`; missing `sizes` makes srcset pick the 100vw
candidate) and await `load`/`error`, sharing **one in-flight promise per
`<img>`** as an expando — the same image under two animated ancestors must not
re-derive state from markers mid-flight, or the second ancestor plays on bytes
still in transit. This is exactly what the plugin was about to do a moment
later; we only move it earlier, and only for elements we are about to animate.
Awaiting `load` without promoting is not enough — a placeholder never fires
another `load`, so the timeout would just replay today's bug. **Iframes are out
of scope**: LiteSpeed's delay lib re-assigns their `src` on first interaction
(`media.cls.php:876-898`), so promoting one early means it reloads mid-view.

**2. Reserve the box (free plugin, markup).** Half the CLS in both modes, and it
is what makes a stripped `src` harmless. `aae-a-post-image` already gets this
right — its wrapper carries `aspect-ratio` — and it is the only atomic image
shape that survives. Measured on `aae-v4-widgets`:

| image | `loading` | space reserved |
|---|---|---|
| `aae-a-post-image` | eager | **yes** (`aspect-ratio: 16/9` wrapper) |
| `e-image-base`, `aae-site-logo-img`, image-compare before/after | eager | no |
| **`aae-a-post-thumb`** | **lazy** | **no — and renders 0px tall** |

Emit `width`/`height` where the attachment size is known, and give
`aae-a-post-thumb` the same wrapper treatment. Note `aae-a-post-image`'s twig
only emits `aspect-ratio` when the prop is set and not `'auto'` — `auto` needs a
fallback or it joins the unsized list.

**3. Register JS/CSS exclusions automatically (Pro, `inc/Performance/`).** No
user configuration — one small `Cache_Compat` class that answers the filters in
the table above. Match on **file path, not handle**: the GSAP handles are
literally `gsap` / `ScrollTrigger` / `SplitText` and would collide with any
other plugin shipping GSAP. The paths are
`assets/lib/{gsap,ScrollTrigger,ScrollSmoother,SplitText,DrawSVGPlugin,MotionPathPlugin,TextPlugin}.min.js`
(all `WCF_ADDONS_PRO_URL`) plus `assets/build/modules/atomic*` and
`assets/js/wcf-addons-ex.js`.

Register against every filter, not the one that seems sufficient — combine,
defer and Guest Mode are separate code paths and a file excluded from one is
still processed by the others:
`litespeed_optimize_js_excludes`, `litespeed_optm_js_defer_exc`,
`litespeed_optm_gm_js_exc`, `litespeed_optimize_css_excludes`,
`litespeed_optimize_ucss_file_exc_inline`; and Rocket's `rocket_exclude_js`,
`rocket_exclude_defer_js`, `rocket_delay_js_exclusions`, `rocket_exclude_css`.
Hook them unconditionally — an unused filter on a site without the plugin costs
nothing, and a `class_exists`/`defined` guard would only add a way to get the
detection wrong.

**4. `data-no-optimize="1"` on the inline performance loader.** `print_loader()`
emits `<script id="aae-performance-loader">` with no guard
([class-lazy-scripts.php:650](animation-addons-for-elementor-pro/inc/Performance/class-lazy-scripts.php)).
JS *Delay* covers inline scripts, so under LiteSpeed/Rocket delay-JS the loader
waits for the first user interaction and **nothing on the page animates until
the visitor touches it**. One attribute fixes it.

**5. The opt-out marker setting (Performance panel, default OFF).** Last,
because steps 1–2 should make it unnecessary; it exists for the site that still
has a problem. What it writes onto every `<img>` descendant of an animated
element:

```html
<img data-no-lazy="1" class="… skip-lazy" …>
```

Both halves work on both plugins (see correction #1 above: LiteSpeed hardcodes
the `skip-lazy` class at `media.cls.php:1002` and bypasses on `data-no-lazy`
at `:1054`; Rocket honours both). No filter registration needed.

**6. Per-page inline-combine opt-out (Pro, same class as step 3).** Answer
`litespeed_optm_css_comb_ext_inl` / `…_js_comb_ext_inl` with `false` on pages
that actually carry AAE animations, reusing the signal the Performance module
already computes for on-demand asset loading. This is what protects Elementor's
inline atomic styles and our Custom CSS extension without touching any other
page — see the per-page section below for why this filter and NOT
`litespeed_optm_uri_exc`.

**7. Front-end admin-bar modal — per-page overrides, saved over AJAX (DECIDED).**
Step 6 picks a sensible default automatically; this is how a site owner
overrides it for one page. It belongs where the problem is visible: an admin-bar
node on the FRONT END opening a modal for the page currently being viewed.

- **Reuse the existing modal, do not write a second one.** The Popup module
  already ships one shared tabbed settings modal driven from three entry points
  (`src/modules/atomic-v4/popup-settings-core.js` — see the Popup section). Same
  shape here. It currently lives in Pro; if this UI ships free, the core module
  has to move or be duplicated deliberately — decide that before building, not
  during.
- **AJAX contract is already established** — mirror
  `aae_get_animation_settings` / `aae_save_animation_settings`: nonce
  `wcf_admin_nonce`, `manage_options`, whole-object save. Do not invent a new
  one.
- **Storage is post meta, not an option** (DECIDED). Key `_aae_cache_compat`:
  `aae_` matches the modern option naming, the leading underscore keeps it out
  of the Custom Fields UI. It is read at render time by the step-3/6 filters. An
  option keyed by post id would work and is worse — it does not travel with an
  export or a duplicate.
- **Three states, never a boolean:** `inherit` (default) / `force on` /
  `force off`. `get_post_meta()` returns `''` for a page nobody has touched, and
  a boolean cannot tell that apart from a deliberate "off" — so a boolean makes
  the global default unreachable the moment anyone opens the modal.
- **The Pro-only trap that DOES apply.** If the whole layer is Pro, a lapsed
  licence means Pro's modules never load, the filters never register, and the
  page silently goes back to being combined and lazy-loaded — animations break
  while the saved meta sits there doing nothing. That is why **steps 1–2 belong
  in FREE** (the runtime image gate and the reserved box, which are what
  actually save the animation) and only the integration, filters, settings and
  UI are Pro. Keep that line.
- **The trap that does NOT apply, though it looks like it should.** The
  migration plan's hard rule — *"`Schema.php` must stay free or saved data is
  destroyed"* — is about atomic widget PROPS: `Props_Parser::validate()`
  iterates the schema, so a prop the schema does not declare is erased from
  `_elementor_data` on the next save. Post meta never goes through that parser.
  A Pro-owned `_aae_cache_compat` meta survives a licence lapse untouched. Do
  not "solve" a problem this storage choice does not have.
- **DANGER — the save MUST purge that URL's cache.** The setting changes the
  rendered HTML, so with page cache on, saving does nothing visible until the
  page is purged. That arrives as "the setting doesn't work" (see the page-cache
  section). **CORRECTED 2026-08-02 — the call this section used to prescribe is
  a fatal.** `LiteSpeed\API::purge_post()` (`api.cls.php:240`) is `public
  function`, NOT static, and `method_exists()` returns true for non-static
  methods, so the obvious guard does not protect the obvious call: PHP 8 throws
  "Non-static method cannot be called statically" and takes the save with it.
  Use the **action** — `do_action( 'litespeed_purge_post', $post_id )` —
  which LiteSpeed binds its own instance to at `api.cls.php:111` and which is a
  silent no-op when the plugin is absent. `LiteSpeed\Purge::purge_ucss()`
  (`purge.cls.php:326`) genuinely IS static; verify with `is_callable`, not
  `method_exists`. `rocket_clean_post()` behind `function_exists`. And purge
  `_elementor_element_cache` too, or the render cache replays the old HTML with
  no page cache involved at all.
- **The modal must show what is actually in effect, not just our own settings.**
  Guest Optimization overrides the plugin's own config (see the DANGER box
  below), so a panel that only reflects our meta will confidently show the wrong
  answer. Read LiteSpeed's live conf where we can and label the row accordingly.

#### What the modal can control — combine, order, priority, defer

Asked for: which assets combine, what loads after what, priority, defer. Most of
it is real; one part is not, and building a control for it would ship a switch
that does nothing.

| Ask | Possible? | Mechanism |
|---|---|---|
| which of OUR files are combined | yes, per file | `litespeed_optimize_{css,js}_excludes`. All-or-nothing per file — LiteSpeed emits **one** combined file per type, there is no API for combine *groups* |
| order among our own assets | yes | our own `$deps` + enqueue order. Combine preserves document order (`$src_list[]` is filled in match order), so our order survives into the combined file |
| order **inside** LiteSpeed's combined file | **no** | no API, and nothing to hook. If a specific order matters, that file must be excluded, not reordered |
| order relative to other plugins' assets | only by excluding ours | and see the cascade DANGER below — excluding is what MOVES it |
| defer / async per handle | yes, ours already | `script_loader_tag` at `PHP_INT_MAX - 10` (`class-lazy-scripts.php:125`) already rewrites our tags last. Add `data-no-defer` so LiteSpeed does not re-defer what we just decided |
| enqueue priority | yes | ordinary WP hook priority |
| network priority | yes | `<link rel=preload fetchpriority="high">` for the GSAP core, which is 71 KB and gates everything |

**Design rule: the modal drives OUR pipeline and tells LiteSpeed "hands off".**
Do not build a UI that negotiates with the cache plugin — its behaviour differs
between versions, and Guest Optimization overrides even its own saved config, so
a control that reads "combine: off" would be lying on the most common visitor
path. We already own `script_loader_tag` last and already reorder the chain (the
lazy loader hoists every library handle to the front — see the two-lane section
in Performance). Extend that mechanism; use LiteSpeed's filters purely as a
fence.

**DANGER — never expose free-form "load after X".** The dependency graph is not
a preference, and this exact failure already happened here: `wcf--addons-ex` used
ScrollTrigger without declaring it, WordPress printed ScrollTrigger *after* it,
and the result was `Cannot read properties of undefined (reading
'getScrollFunc')` — see the numbered constraint in the Performance two-lane
section. A UI that lets someone put `ScrollTrigger` before `gsap` reintroduces
that class of bug with no error at save time. Order rows must be constrained by
the declared `$deps`: reorder only among handles that are independent of each
other, and refuse anything that violates the graph.

### How CSS/JS minify + combine is actually kept working

There are two layers, and the attribute layer is the one to build on — it is
per-tag, needs no settings, and LiteSpeed checks it before anything else.

**What LiteSpeed's parser skips, read from `optimize.cls.php`:**

| Tag | Skipped when |
|---|---|
| `<script>` | **`type` is anything but `text/javascript`** (`:895`) · `data-no-optimize` · `data-optimized` · `data-cfasync="false"` |
| `<link rel=stylesheet>` | `data-no-optimize` · `data-optimized` (`:1132`) · external host, unless "combine external and inline" is on |
| inline `<style>` | `data-no-optimize` (`:1169`) · always, unless "combine external and inline" is on |
| inline JS defer | `data-no-defer` (`:977`) |

Four consequences worth internalising:

1. **Inline `<style>` and inline `<script>` ARE combined**, not just files —
   whenever "combine external and inline" is on. That is the setting that
   reaches Elementor's atomic styles and our Custom CSS extension's generated
   `[data-interaction-id="…"]` blocks. Any inline CSS/JS we print and care about
   needs `data-no-optimize="1"` on the tag.
2. **Combine RELOCATES the combined block.** *(An earlier revision said "order
   is preserved… combine alone should not reorder atomic styles" — refuted by
   review.)* Order is preserved only WITHIN the combined block; the block
   itself is deleted from its positions and re-emitted — CSS **prepended to
   head-top** ("Move all css to top", `optimize.cls.php:348-352`), JS appended
   to the footer (`:394-397`). Everything NOT combined (excluded files,
   external-host sheets, `data-no-optimize` tags) keeps its position, so
   combine changes the relative order between combined and uncombined assets
   even when nothing is dropped. That alone can flip the (0,2,0) specificity
   ties against Elementor atomic base styles — see the cascade DANGER below.
3. **`litespeed_optimize_ucss_file_exc_inline` does not "exclude" — it INLINES.**
   `:1103-1107` replaces the matching `<link>` with a `<style>` holding the file
   verbatim, which is *how* it escapes UCSS. The name reads like an exclude
   list; the behaviour is a substitution. Do not expect the `<link>` to survive.
4. **UCSS runs on QUIC.cloud** (`ucss.cls.php:372`, `Cloud::post(SVC_UCSS…)`).
   With no QUIC.cloud connection it never executes at all. **A local "UCSS test"
   on a disconnected dev site proves nothing** — it will pass because the
   feature never ran. Either connect QUIC.cloud for that one axis or test it on
   a staging site, and never report axis 3 as green from a local run alone.

**DANGER — excluding our CSS from combine can itself cause the bug.** Combining
removes the member `<link>`s and emits one file in their place, so an excluded
stylesheet keeps its own position while everything else collapses to a single
point. That MOVES our CSS relative to Elementor's atomic styles. This codebase
already documents the failure that follows: atomic base styles compile as
`.elementor .e-<widget>-base` — specificity (0,2,0) — and our overrides tie at
(0,2,0), so **the winner is decided purely by document order** (see the
"reveal class doesn't override a base style" row in
[Common breakage points](#common-breakage-points)). Flip the order and rules
silently swap winners, with no error and no missing file.

So prefer the **order-neutral** lever: `litespeed_optm_css_comb_ext_inl` =>
`false` leaves inline blocks exactly where they are and moves nothing. Reach for
`litespeed_optimize_css_excludes` only for a file that genuinely must not be
merged, and when you do, verify with the styleSheet-walk diagnostic from that
same Common-breakage row rather than by eye — a cascade flip looks like a
styling opinion, not a bug.

### HTML Minify — the one axis with no per-tag escape hatch

Read from `lib/html-min.cls.php` (LiteSpeed's vendored Minify_HTML) and
`optimizer.cls.php::html_min()`. Runs on the final output buffer, so it sees
everything we rendered.

**Safe, confirmed:** `<script>`, `<style>`, `<pre>` and `<textarea>` bodies are
swapped for placeholder hashes *before* any whitespace pass and restored after
(`:107-139`), so inline JS/CSS is untouched. Tag attributes are never rewritten,
so every `data-aae-*` / `data-interaction-id` survives.

**The risk is text whitespace, and it lands on Text Animation.** After the
placeholders go in, it trims every line (`:143`) and strips whitespace around
~50 **block** elements (`:146-154`). Inline elements — `span`, `a`, `strong`,
`em` — are deliberately NOT in that list, which is what protects most inline
markup. But SplitText splits a heading's text into chars/words/lines, so any
change to the whitespace inside it changes the split: words can join, or an
empty char can appear. **Measure it, do not reason about the regex** — compare
the rendered char/word counts with HTML Minify on and off. Text Animation is
our most-used effect, so this is the axis-4 test that matters.

**HTML comments are removed** (`:121`) except IE conditionals and any listed in
the "HTML Skip Comments" setting. Nothing of ours depends on a comment marker
today; keep it that way.

**DANGER — there is no `data-no-optimize` for HTML minify.** The only lever is
`apply_filters('litespeed_html_min', true)` (`optimizer.cls.php:35`), a global
boolean for the whole page. If minify does break SplitText, we cannot exempt
one heading — the fix has to be on our side (normalise the text before
splitting), because switching the filter off would silently disable a feature
the site owner turned on. Do not reach for that filter as the fix.

Note LiteSpeed always appends `<!-- Page optimized by LiteSpeed Cache @… -->`,
so the HTML differs on every run even when nothing else changed — never diff
raw HTML to decide whether minify altered something.

### Scope — ATOMIC ONLY (decided)

Everything here targets the V4 atomic line: the atomic effect bundles, the
atomic widgets' markup, `aae-atomic-common` and the GSAP family they pull in.
The ~70 v3 widgets are **out of scope** — they are in maintenance, they have
their own asset pipeline, and widening this would double the test matrix for
code we are not extending. One v3 note is kept because it will surface during
testing and must not be mistaken for a new bug:
`src/js/aae-scroll-to-ele.js:1` is a bare `DOMContentLoaded` listener and dies
under any delay-JS plugin. Known, out of scope, do not "fix" it as part of this.

### Two levers found in the source that beat everything above

**1. `do_action( 'litespeed_conf_force', $key, $value )`** (`conf.cls.php:63`
→ `force_option()` at `:401`) — overrides **any** LiteSpeed setting for the
current request, for any key `has_conf()` recognises. One action instead of a
per-feature filter hunt: force `optm-css_comb_ext_inl`, `media-lazy`,
`optm-html_min` off on the pages that need it. This is the "intelligent"
mechanism — we read what is on, decide, and force only what actually conflicts.

Two conditions on it: fire it **before** the feature reads its conf (they read
during `init`/buffer setup, so hook early), and know its blind spot — under
Guest Optimization the `cfg_*` flags are set from
`defined('LITESPEED_GUEST_OPTM') || $this->conf(…)`, which short-circuits
**before** `conf()` is consulted. `conf_force` cannot reach those.

**The levers that DO close the guest blind spot are two per-request
constants** *(an earlier revision said no such lever exists — refuted by
review)*, both checked before any guest branch:

- `LITESPEED_NO_PAGEOPTM` (`optimize.cls.php:235-238`) — skips the ENTIRE
  optimization pass, Guest Optimization included.
- `LITESPEED_NO_LAZY` (`media.cls.php:778-781`) — kills image+iframe lazyload
  unconditionally, and unlike the `litespeed_no_image_lazy` meta below it also
  works on archive/taxonomy URLs (the metabox resolves a post ID only on
  singular / page_for_posts, `metabox.cls.php:133-150`).

Blunt — whole request — but for a per-page "force off" they are the correct,
guest-proof enforcement. Define them early (`plugins_loaded`) from our own
per-page decision.

**2. `litespeed_no_image_lazy` — LiteSpeed's OWN per-page post meta**
(`metabox.cls.php:40`). Three native per-page switches exist: `litespeed_no_cache`,
`litespeed_no_image_lazy`, `litespeed_no_vpi`.

The lazy one is the important one, and it is better than anything we could
build, because of exactly where the check sits (`media.cls.php:832`):

```php
$cfg_lazy = ( defined('LITESPEED_GUEST_OPTM') || $this->conf(O_MEDIA_LAZY) )
            && ! $this->cls('Metabox')->setting('litespeed_no_image_lazy');
```

The metabox test is **outside** the guest short-circuit, so **it is honoured in
every mode, Guest Optimization included** — unlike `litespeed_optm_uri_exc`,
which is not. So where a page genuinely must not lazy-load, write LiteSpeed's
own meta rather than fencing with filters: it is their supported per-page API,
it survives their config changes, and it cannot be overridden by Guest mode.

**Prefer their native lever over ours wherever one exists.** Our `_aae_cache_compat`
meta stays the source of truth for the user's intent; on save it *projects* that
intent onto `litespeed_no_image_lazy` (and forces conf where no native switch
exists). One UI, native enforcement.

### Per-page control from our own settings — yes, and which hook to use

Every filter below is evaluated DURING the request, so the callback can read
`is_page()`, the queried object, or our own per-page setting and answer
differently per URL. Page cache is keyed per URL too, so a per-PAGE decision
caches correctly; only per-VISITOR variation is unsafe (see the page-cache note
above).

| Lever | Scope | Survives Guest Optimization? |
|---|---|---|
| `litespeed_optm_css_comb_ext_inl` / `…_js_comb_ext_inl` | boolean — stop **inline** CSS/JS being combined, keep file combining | **yes** (`:1050`, `:872`) |
| `litespeed_optimize_css_excludes` / `…_js_excludes` | our own files | **yes** — unconditional in `_parse_css/_parse_js` (`:1043`, `:869`) |
| `litespeed_html_min` | boolean, whole page | **yes** (`optimizer.cls.php:35`) |
| `litespeed_media_lazy_img_*` | images | yes |
| `litespeed_optm_js_defer_exc` | defer list | **NO** — replaced by `litespeed_optm_gm_js_exc` |
| `litespeed_optm_uri_exc` | nuclear: skips the WHOLE optimization pass for that URI | **NO** |

**DANGER — Guest Optimization ignores the settings AND the URI excludes.** When
`LITESPEED_GUEST_OPTM` is defined:

- the URI-exclude check at `optimize.cls.php:245` is inside `if (! defined(…))`
  and is skipped entirely. A per-page opt-out built on `litespeed_optm_uri_exc`
  therefore does nothing for guests — i.e. for nearly every real visitor —
  while an admin testing it logged in watches it work perfectly. This is the
  worst possible failure shape; do not build on that filter.
- `:287-291` forces every `cfg_*` TRUE regardless of the saved setting —
  minify, combine, `css_async`, all of it. "I turned CSS Combine off" is not
  true under Guest Optimization.
- defer exclusions come from `litespeed_optm_gm_js_exc`, not
  `litespeed_optm_js_defer_exc` (`:114-128`). Always register both.

**The shape to build:** we already know which pages carry AAE animations — the
Performance module computes exactly that for on-demand asset loading. Feed that
same signal into `litespeed_optm_{css,js}_comb_ext_inl` and return `false` on
those pages only. Inline atomic styles and inline scripts stay untouched where
it matters, every other page keeps full optimization, it works in all modes, and
the user configures nothing.

### Feature review — where each LiteSpeed feature lands for us

Read out of the setting registry (`base.cls.php`, ~200 keys / 15 groups), not
the settings screens, which hide anything the current server or licence does not
support.

**Helps us — worth recommending ON:**

| Setting | Why |
|---|---|
| `media-add_missing_sizes` | adds `width`/`height` to images that lack them — that IS step 2 of our plan, done for us |
| `media-placeholder_resp` | reserves a correctly-shaped placeholder box, **but only when width/height exist** — pairs with the above, useless alone |
| `media-vpi` | QUIC.cloud marks above-fold images and excludes them from lazyload |

**Breaks animations — and it is all ONE bug: the layout settles after
ScrollTrigger measured.**

| Setting | Effect |
|---|---|
| `media-lazy`, `media-iframe_lazy` | measured: 23/23 animations fire on an empty box |
| `optm-css_async` (+ CCSS) | page paints on critical CSS, the real stylesheet lands later, everything below reflows |
| `optm-ggfonts_async`, `optm-ggfonts_rm`, `optm-css_font_display` | font swap changes text metrics — SplitText's line splitting and every trigger below the heading move |
| **`optm-html_lazy`** | injects `content-visibility:auto; contain-intrinsic-size:1px 1000px` for any selector listed (`css.cls.php:62`). Point it at an animated container and the browser skips rendering it — ScrollTrigger then measures 1000px of nothing. Nobody will connect this setting to broken animations. |

**The distinction that decides how bad each one is:** fonts and async CSS
normally settle around the `load` event, and ScrollTrigger auto-refreshes on
`load`, so those mostly self-correct. **Lazy images settle AFTER `load`** —
nothing refreshes for them. That is why laziness alone is unrecoverable without
our own fix, and why the others are second-order.

**Breaks our JS:** `optm-js_defer`, JS delay (`optm-js_delay_inc`),
`optm-js_comb` + `optm-js_comb_ext_inl`. Plus `optm-qs_rm` (Remove Query
Strings) — it strips `?ver=`, so visitors keep stale JS after a plugin update,
and it removes the `filemtime` stamp CLAUDE.md relies on to date a bad build.

**Breaks Elementor atomic CSS:** `optm-css_comb` + `optm-css_comb_ext_inl`,
`optm-ucss` (+ `ucss_inline`).

**Editor and diagnostic traps — not animation bugs, but they generate the
tickets:**

| Setting | Trap |
|---|---|
| `misc-heartbeat_editor` | Elementor's autosave and post lock ride the heartbeat; throttling it degrades the editor |
| `guest`, `guest_optm`, `optm-guest_only`, `optm-exc_roles` | a logged-in admin is served a DIFFERENT page from a visitor. The single biggest source of "works for me" |
| `crawler` | pre-warms the cache from a BOT request, so any PHP-side per-request decision is frozen from the bot's view, not a browser's |
| `debug-disable_all` | the support kill switch — name it first in any troubleshooting doc we write |

**Irrelevant to us:** everything under `cache-*`, `purge-*`, `esi-*`, `cdn-*`,
`object-*`, `db_optm-*`, `discuss-*`, `img_optm-*`. One exception worth
remembering: `img_optm-webp_attr` lists which attributes get their URL swapped
for the WebP/AVIF one — if we ever put an image URL in a custom `data-` attribute,
it must be added there or that copy stays the original format.

### Already checked — do not re-investigate

- **`<script type="text/aae-lazy">` is structurally invisible to LiteSpeed's JS
  optimizer** — `optimize.cls.php:895` skips any script whose `type` is not
  `text/javascript`, before it looks at anything else. Not luck: this is the
  same trick LiteSpeed's own JS-delay placeholders use. Keep the custom `type`,
  and never give the placeholder a real `src`.
- **The atomic core survives late injection.** `common.js` checks
  `document.body` before falling back to a `DOMContentLoaded` listener, so a
  delay-JS plugin injecting it post-DCL still boots it.
- **v3's `aae-scroll-to-ele.js` does NOT** — line 1 is a bare
  `document.addEventListener("DOMContentLoaded", …)`, the same silently-fatal
  shape `wcf-addons-ex.js` was fixed for. Under delay-JS it never runs.

### Page cache is a separate thing, and it freezes our PHP decisions

LSCache's **page cache** — the only part that reduces server time — runs only on
LiteSpeed Web Server / OpenLiteSpeed, or through QUIC.cloud. On Apache or nginx
it is inert: the settings render, nothing caches. The dev site is
`nginx/1.26.1`, so **page cache never runs here**. That does not weaken the test
plan: everything in the three axes above is an *optimization* feature
(lazyload, CSS/JS combine/defer/delay, UCSS), all of which run on any server.

It does add one constraint for real sites, and it is a support-ticket shape:

- **Everything decided in PHP gets baked into the cached HTML.** The step-3
  filters and the step-5 markers run once on a cache MISS; that HTML is then
  served to everyone. A settings change therefore does nothing until the cache
  is purged — which arrives as "the setting doesn't work". Purge on save, or
  say so in the panel description.
- **Anything that varies per VISITOR must not be decided in PHP.** Reduced
  motion is already safe — the inline loader decides it client-side. **Unverified:**
  whether `gsap_deferrable()`'s per-request walk of the enqueued dependency
  graph is deterministic per URL. If it can differ between two requests for the
  same URL, page cache will serve one visitor's answer to everyone. Check this
  before shipping, and prefer a client-side decision wherever a per-visitor
  signal is involved.

### Verification

Install LiteSpeed, then sweep its three feature groups independently — one at a
time, because a page broken by CSS combine and a page broken by JS delay look
identical:

| state | assert |
|---|---|
| lazyload ON | animations fire on LOADED images (the 23/23 metric goes to 0/N), CLS back near the native-lazy figure |
| JS defer ON | GSAP + ScrollTrigger present, trigger count unchanged |
| JS delay ON | animations run **without any user interaction** |
| CSS combine + UCSS ON | atomic base styles intact; Custom CSS `@keyframes` presets still animate. UCSS needs QUIC.cloud — see above, a local pass is meaningless |
| HTML Minify ON | **SplitText char/word counts unchanged** vs minify off, on a heading with multi-line source markup |
| all OFF (control) | byte-identical to today |

Reuse the probe shape from the measurement above — instrument
`ScrollTrigger.create`'s `onEnter` and count how many fired while a descendant
`<img>` was still `!complete`. A "does it animate" assertion cannot see this
bug: the animation *does* run, just on nothing.

### The two suites, and how to measure a LiteSpeed render honestly

`verify-litespeed-server.php` (92 assertions, run through the harness' `wpEval`)
and `verify-litespeed-e2e.mjs` (69 assertions) in `E:\Local Testing`. The server
one asserts through **LiteSpeed's own code** wherever LiteSpeed owns the answer
— `Utility::str_hit_array()` for every URI match, `Base::O_*` for the option
names, `Metabox::setting()` for the rows we mirror — because a suite that
re-implements the matcher keeps passing after LiteSpeed changes it. Both
snapshot and restore every option and meta row they touch, including on a fatal.

Three measurement traps, all of which produced a confidently wrong answer first:

- **Count parked scripts as TAGS.** LiteSpeed's own delay loader contains the
  literal `document.querySelectorAll('script[type="litespeed/javascript"]')`, so
  a substring count never reaches zero and "no optimization at all" reads as
  "one delayed script". Match `<script[^>]*type="litespeed/javascript"` — the
  character class cannot cross the `>`.

- **CSS/JS optimization and image lazyload are different axes with different
  gates.** Measured on a logged-in render: 0 optimized files, 0 parked scripts,
  and **3 lazyloaded images**. Any single boolean called "was this optimized"
  is therefore nonsense; ask per axis.

- **Never read the logged-in page with `page.content()`.** That serialises the
  DOM after scripts ran, and LiteSpeed's lazyload library rewrites image
  attributes at runtime — so a post-JS snapshot credits the server with the
  client's work and cannot be compared against a raw guest `fetch`. Pull the
  Playwright cookie jar and `fetch` with a `Cookie` header instead.

And one setup trap: the fixtures are real pages with real saved settings.
`/test-ac/` had `js_optm: off` stored on it, so a suite that set only the cache
state measured a page whose optimization an unrelated control had already
switched off — and blamed the cache state. Clear the page's own overrides first.

The bimodal signal these produce on `/test-ac/`: cacheable → 22 optimized files
and 4 parked scripts; not cacheable → 0 and 0. Not a threshold, so no tolerance
is needed.

### `wp_make_link_relative()` strips ANY host, not just yours

```php
function wp_make_link_relative( $link ) {
	return preg_replace( '|^(https?:)?//[^/]+(/?.*)|i', '$2', $link );
}
```

So `https://fonts.googleapis.com/css?family=Roboto…` comes back as
`/css?family=Roboto…`, which passes a `0 === strpos( $path, '/' )` test that was
written as the off-site filter. Found by test: the speed panel's Files tab was
listing `elementor-gf-roboto` and `elementor-gf-robotoslab` and offering
per-file controls over two files it cannot affect — and which the save endpoint
would have rejected anyway, since `known_assets()` requires a path ending in
`.js`/`.css`. **Test the host before relativising**, with `wp_parse_url( $src,
PHP_URL_HOST )` against `home_url()`'s host. See `asset_inventory()`.

The generalisable rule this is an instance of: a UI must never offer a control
the server would refuse. `verify-litespeed-e2e.mjs` asserts exactly that — every
path the panel lists must satisfy `known_assets()`'s own pattern.

### Head + Defer: core moves the script to the FOOTER

`WP_Scripts::do_item()` (`wp-includes/class-wp-scripts.php:321-338`) moves a
head-group script to the footer when its **intended** strategy is delayed, the
**actual** strategy was downgraded because a dependent cannot be delayed, and
every dependent is in the footer. Measured with `elementor-v2-frontend-handlers`:

| attrs | tag idx | `</head>` | where |
|---|---|---|---|
| `{pos: head}` | 16360 | 18081 | head |
| `{pos: head, strategy: defer}` | 23516 | 17859 | footer, `data-wp-strategy="defer"`, no `defer` |

Core is right — the footer is the next-best non-blocking place — but two
controls that each work alone and cancel each other together is the "you set it
and nothing happened" shape. The Files tab now raises a row-level warning the
moment both are picked (`clashHead`), and the suite asserts the documented
footer behaviour rather than an expectation the platform will never meet.

### A third suite: every control, driven from the UI

`verify-panel-controls.mjs` (94 assertions) clicks each control, saves, reloads,
and then asks the server and the render what happened. The other two suites call
our PHP and write meta directly — which proves the mechanism and says nothing
about a control wired to the wrong key or a change handler that never fires.

Two of its controls are inert by default, so it turns them on for the run and
restores them: "Do not combine" does nothing while combine is off, and the HTML
minify override does nothing while minify is off. Its probe mu-plugin reports
the **levers** (`LITESPEED_NO_PAGEOPTM`, what `litespeed_html_min` resolves to,
what the exclusion filters return) because HTML minify and inline-combine leave
no clean fingerprint in the delivered HTML — "assert something changed
somewhere" is not a test of them.

Its `restore()` reads the state back and compares it against the snapshot. One
run silently no-opped its restore and the next run then snapshotted the mess as
its baseline; a restore that cannot prove itself is worse than none.

### The preview token must be bound to its post — and the site-wide switch needs a session

Found by asking "how far does one token actually reach". Measured, with a token
minted for `/test-ac/`:

```
cross-page write to /about/   accepted   mark -> off, ls -> {lazy:off, js_optm:off}
write to an unrelated post    accepted
site-wide "selective" flip    accepted   is_selective no -> yes, exclude -> ["/"]
```

Two problems in one. The token authorised writes to **every post on the site**,
and it could flip the one setting that is not per-page at all — which excludes
every page from cache and therefore from minify/combine/defer/lazyload, and
fires `litespeed_purge_all`. This is a link the UI tells you to copy into other
browsers, so it travels.

Fixed by signing the post id into the token
(`aae-speed|<post>|<expiry>`, token shape `<expiry>.<post>.<sig>`) and having
`guard()` compare it against the post being written; and by requiring
`current_user_can( 'manage_options' )` for the site-wide field specifically.
That second check costs nothing in practice — admin-ajax is `is_admin()`, so
`Speed_Preview::mode()` returns `''` there and the login cookie is honoured, so
a "simulated visitor" still passes. Only a genuine private window is refused,
and the panel disables the checkbox there rather than letting the save fail
silently.

Old two-part tokens are rejected, not grandfathered — they live an hour at most.

The generalisable rule: **a credential scoped to one object must say which
object, inside the signature.** A token that only proves "someone was allowed to
mint this" proves nothing about what it may touch.

### User-facing documentation

`animation-addons-for-elementor-pro/docs/performance/`:
`speed-panel-user-guide.md` (for whoever owns the site — no caching knowledge
assumed) and `speed-panel-developer.md` (levers, precedence, traps, and what
this nginx stack cannot show).

---

## Auto-preset — giving a widget a default preset on drop

Some widgets are unusable bare. A Loop Grid Slider drops as a plain Post Image
+ Post Title card. An Image Compare drops as **six children stacked
vertically**, because its `define_base_styles()` styles only the root and every
bit of the actual layout — the before image's `position:absolute` +
`clip-path`, divider/thumb placement, caption positioning, the z-index stack —
lives in its preset JSONs.

`src/modules/atomic/editor-bridge/auto-preset.js` (booted from
`editor-bridge.js`) applies a chosen preset the first time such a widget is
created. It is **not a second apply implementation**: it calls the same
`applyPresetModel()` the "Apply Preset" dropdown runs, so the outcome is
identical to picking that preset by hand.

### Adding a rule for another widget

One entry in `AUTO_PRESETS`, keyed by element type, then `npm run build`.

```js
// Self-target: the preset root IS this widget type, so the dropped widget is
// replaced by the styled one.
'e-aae-a-image-compare': {
  presetId: 'image-compare-horizontal',
  defaultMarker: 'aae-ic-default',
},

// Descendant target: the preset lands on a child, the dropped widget stays.
'e-aae-a-loop-grid-slider': {
  targetType: 'e-aae-a-loop-slide-item',
  presetId: 'bold-overlay-zoom',
  defaultChildren: ['e-aae-a-post-image', 'e-aae-a-post-title'],
  settings: { aae_ns_slides_per_view: 1, aae_ns_peek: 0, aae_ns_gap: 16 },
},
```

| Field | Required | Meaning |
|---|---|---|
| `presetId` | yes | The preset's sanitized json basename. **Falls back to `presets[0]` when it doesn't match** — a typo degrades silently to "some preset", it never errors. |
| `targetType` | no | The DESCENDANT type that receives the preset. Omit → the dropped widget receives it on **itself** and is replaced in place. |
| `defaultChildren` | no | Freshness test by shape: untouched only while the target holds exactly these widget types, nothing else. |
| `defaultMarker` | no | Freshness test by class: untouched only while **every** child carries this class. |
| `settings` | no | Props seeded *before* the apply, in the `aae-rj` envelope. Ignored for a self-target rule — see gotchas. |

### Which freshness test — this is the part that bites

**Does your preset seed a DIFFERENT set of child widget types than
`define_default_children()`?**

- **Yes** → `defaultChildren`. Shape alone tells "fresh" from "already styled".
- **No** → `defaultMarker`, **and** add that marker class to every child in the
  widget's `define_default_children()`. Image Compare's preset seeds the exact
  same six types (image/image/divider/div-block/paragraph/paragraph) as its
  defaults, so only `aae-ic-default` separates them.

Get this wrong and **the watcher re-applies to its own output forever**: the
`handled` Set is keyed by element id, every apply mints a NEW id, so `handled`
can never catch the replacement. The marker works precisely because preset
children don't carry it.

### Why it polls instead of hooking the drop

Atomic-widget creation in this Elementor version emits **no catchable command**
— verified: `run:after` never fires for an atomic drop, and the parent's model
collection emits no `add`. So it's baseline + heartbeat:

1. `establishBaseline()` waits until the document model is non-empty, then marks
   every already-present eligible widget `handled`. **Baselining against an
   empty tree would make existing widgets look new and clobber the user's own
   work** — that's why it waits rather than running at bootstrap.
2. `setInterval(tick, 1000)` scans the model tree; eligible + not in `handled`
   = a fresh drop.

Four guards stack, because one bad apply destroys user work: the `handled` Set
(once per element), the baseline (never touch what was already there),
`isUntouched()` (belt-and-braces if the baseline lost a model-ready race), and a
re-check after the async preset fetch resolves.

Because the interval is registered through `track()`, a document switch tears it
down and `startAutoPreset()` re-baselines against the new document.

### Gotchas

- **`settings` is skipped for a self-target rule.** `applyPresetModel` replaces
  that very element, so anything written there dies with it. Put root settings
  in the preset JSON instead — Image Compare's presets carry their own
  `direction` / `default_position` / `enable_click_move`, which is what makes
  the vertical preset actually render vertically.
- **`settings` values need the `aae-rj` envelope** —
  `{ $$type: 'aae-rj', value: { desktop: N } }`. A bare `{ desktop: N }` is
  rejected as `invalid_value` and corrupts the settings so publish throws. See
  [Writing atomic settings from the editor](#writing-atomic-settings-from-the-editor-the-aae-rj-prop-shape).
- **A marker class that nothing reads is dead weight.** Image Compare shipped
  `aae-ic-default` on every child, with a docblock pointing at this watcher,
  for its whole life before the rule existed — the class was rendered on every
  page and read by nobody. It also cited an `AAE_A_Progressbar` `aae-pb-default`
  precedent that has never existed. Grep the JS before trusting a comment that
  says a marker is wired.
- Presets are fetched on demand over REST (`ensurePresetsLoaded`); the fetch
  starts in parallel with the descendant poll, so it's normally settled by the
  time the target appears.
- Regression tests (`E:\Local Testing\`):
  `verify-image-compare-autopreset.mjs` (self-target, re-apply-loop guard,
  baseline protection of an existing widget) and
  `verify-loopgrid-autopreset.mjs` (descendant target + `aae-rj` settings
  seeding). Run both after touching this file — the two paths fail
  independently.

---

## Conventions

### Data-attribute naming

Standardise `data-aae-<feature>-<setting>`. Per-breakpoint variants get
`-<breakpoint>` appended:

```
data-aae-text-delay              ← desktop
data-aae-text-delay-mobile       ← mobile variant
data-aae-text-delay-mobile-extra ← (snake_case kept literal)
```

### Naming

| Layer | Style |
|---|---|
| PHP class names | `PascalCase` |
| PHP constants  | `UPPER_SNAKE_CASE` |
| Atomic prop names | `aae_<feature>_<setting>` (snake_case) |
| JS exports     | `camelCase` |
| Data-attrs     | `data-aae-<feature>-<setting>` (kebab-case) |
| CSS classes for runtime | `aae-<feature>-bound`, `aae-<feature>-played` |

### Float vs integer Number controls

The Number_Control's underlying `<input type="number">` ships with
`step="1"`, which rounds decimals. For decimal-accepting fields:

1. Add the label string to `FLOAT_LABEL_BASES` in
   `editor-bridge/float-step-fix.js`.
2. The MutationObserver rewrites `step="any"` automatically.

### Responsive props

Use `Schema::register_responsive_string()` / `register_responsive_number()`
helpers. They register `<base>` + `<base>_<breakpoint>` for every active
breakpoint and gate variants behind the same dependencies as the base.

`editor-bridge/responsive-config.js` lists which bases are responsive
(`AAE_RESPONSIVE_BASES`) and maps each base label → schema key
(`LABEL_TO_BASE`). Add new responsive settings to both.

### Writing atomic settings from the editor (the `aae-rj` prop shape)

When you set an AAE atomic prop **programmatically** in the editor — e.g. via
`$e.run('document/elements/settings', { container, settings, options })` from an
editor-bridge module — the value must be wrapped in the prop-type's `$$type`
envelope, **not** passed raw. Passing a raw value throws
`Settings validation failed. <prop>: invalid_value` and, worse, leaves the
element's settings corrupted so the whole document fails to **publish**.

The slider's `Responsive_JSON_Prop_Type` (used for every `aae_ns_*` slider
setting — slidesPerView, peek, gap, …) serialises as `$$type: 'aae-rj'` with a
per-breakpoint `value`:

```js
// WRONG — rejected as invalid_value, breaks publish:
settings[ 'aae_ns_slides_per_view' ] = { desktop: 3 };

// RIGHT — the shape a live slider actually stores:
settings[ 'aae_ns_slides_per_view' ] = {
  $$type: 'aae-rj',
  value: { desktop: 3 },
};
```

**How to find the right `$$type` for any prop:** select a real element that has
the prop set and read it back — `container.settings.toJSON()[ propKey ]` prints
the exact envelope (`{ $$type: '…', value: … }`) Elementor expects. Mirror that
shape when writing. (Other prop types have their own `$$type`, e.g. `image-src`,
`dimensions`, `size`, `classes` — never assume `aae-rj`; read it back.)

Real usage: `editor-bridge/auto-preset.js` → `applySliderSettings()` seeds
slider settings on drop using this exact envelope.

### Cleanup

Anything that adds a listener / observer / timer must call `track(fn)` from
`editor-bridge/disposables.js`. `disposeAll()` runs on document switch and
on `beforeunload`.

---

## Build & development

```bash
npm install
npm run start    # webpack --watch
npm run build    # production build
```

Output goes to `assets/build/`. Each entry produces:
- `<name>.js`
- `<name>.asset.php` (deps + version, generated by @wordpress/scripts)
- `<name>.js.map` (in dev)

### Packaging / SVN — `vendor/` is HALF required (audited 2026-08-12)

`vendor/` is not one thing. Split it before deciding what ships:

| Part | Ships to .org SVN? | Why |
|---|---|---|
| `vendor/autoload.php` + `vendor/composer/**` (~90 KB) | **YES — mandatory** | The PSR-4 map `Wealcoder\AnimationAddons\ → inc/` lives ONLY here. |
| `vendor/squizlabs`, `wp-coding-standards`, `phpcsstandards`, `dealerdirect`, `bin` (~255 MB, 3 964 files) | **NO** | Pure `require-dev` (PHPCS/WPCS). Zero runtime code. |

**Why the autoloader is not optional.** `composer.json`'s `require` block is
`ext-simplexml/json/dom/xmlreader` only — no runtime PHP packages at all — so
it *looks* like `vendor/` is disposable. It isn't: **~450 files under `inc/`
declare `namespace Wealcoder\AnimationAddons…` and the plugin's only
`spl_autoload_register` of its own is the compat alias for the pre-4.2 name
(`inc/Compat/namespace-alias.php`), which itself relies on Composer to load
the new class.** Composer's `ClassLoader` is the only real autoloader.
`class-plugin.php::include_files()`
hand-requires perhaps two dozen of those files; everything else resolves
through the PSR-4 map in `vendor/composer/autoload_psr4.php`.

Worse, the bootstrap guards it:

```php
// animation-addons-for-elementor.php:72
if ( file_exists( __DIR__ . '/vendor/autoload.php' ) ) {
	require __DIR__ . '/vendor/autoload.php';
}
```

so a vendor-less build does **not** fail loudly at line 72 — it boots, then
fatals later with `Class "Wealcoder\AnimationAddons\…" not found` on whichever namespaced
class is touched first. Never conclude "vendor isn't needed" from the plugin
activating.

**The bug in the current release script.** `gulp zip` (`gulpfile.js:175`)
excludes `node_modules/`, `src/`, `public/`, `dist/`, maps and configs — but
has **no `!vendor/**` line**. As written, `npm run release` packs the entire
255 MB PHPCS/WPCS tree into the shipped zip. `composer.json` does define
`"build": "@composer install --no-dev"`, but nothing calls it —
`release = build-win + production = gulp build + gulp zip`.

**Correct release sequence** (`--no-dev` prunes the dev packages while keeping
the root package's own autoloader, so the PSR-4 map survives):

```bash
composer install --no-dev --optimize-autoloader   # vendor/ → ~90 KB
npm run release                                    # gulp build + gulp zip
composer install                                   # restore phpcs for local dev
```

Do **not** "fix" this by adding a blanket `!vendor/**` to the zip task — that
drops the autoloader too and ships a plugin that fatals. If you exclude, you
must exclude the packages and keep `vendor/autoload.php` + `vendor/composer/**`.

### `assets/atomic/js/` belongs to WEBPACK — never raw-copy sources into it

Atomic widget frontend JS (`inc/AtomicWidgets/Widgets/*/assets/js/*.js`) is
built ONLY by webpack (`npm run build` / `npm run start`): the
`getAtomicWidgetEntries()` loop in `webpack.config.js` emits each file to
`assets/atomic/js/<basename>.js`, resolving `@elementor/frontend-handlers`
imports via `externals` → `window.elementorV2.frontendHandlers`, inlining
SCSS imports and the Form widget's `lib/` modules, and skipping `-prev`/
`_prev` widgets. `npm run build` then has gulp `minify:atomic-js` minify
that webpack output to `.min.js` (the file served when
`is_dev_environment()` is false).

**Incident 2026-07-20:** a legacy gulp task (`compile:atomic-js`, since
deleted from `gulpfile.js`) flatten-copied the RAW sources over webpack's
bundles in the same directory. Every widget script on the site broke with
two console-error flavors, both from unbundled source served as classic
scripts: `Cannot use import statement outside a module` (files with ES
imports) and `Identifier 'register' has already been declared` (files
using top-level `const { register } = window.elementorV2?… ` — classic
scripts share one global lexical scope, so only the FIRST such script
survives; every later one throws and its widget handler is dead). The raw
copy also collided `Posts/posts.js` with `Posts_prev/posts.js` (gulp
didn't exclude `-prev`) and dumped Form's `lib/` internals as stray
standalone files. **Fix/recovery: `npm run build` regenerates everything;
never reintroduce a gulp task with `gulp.dest('assets/atomic/js')` for
JS.** Diagnose this class of failure fast: `head` the served file in
`assets/atomic/js/` — a healthy bundle starts with webpack boilerplate
(`!function(){"use strict"…`), never a bare `import` or
`const { register }`; the `?ver=` timestamp in the console is the file's
`filemtime`, which tells you exactly when the clobbering write happened.

### Console logging — what may stay (2026-09-17)

Reported from a browser console on a real page: `Binding horizontal scroll {…}`,
twice, from Pro's horizontal-scroll effect. A sweep of both plugins removed **24
debug calls**; the rule applied, and the one to keep applying:

> **Remove every console call that fires when nothing is wrong. Keep the ones
> that only fire on a genuine failure** — a `catch`, a `.fail()` handler, a
> missing-dependency notice. Those print nothing in normal use and are the only
> trace anyone has when something breaks.

So these stayed, deliberately: `console.warn('AAE slider refresh failed…')`,
`console.info('ScrollToPlugin not found for nav widget')`, `console.info('Failed
to fetch live copy ID:')`, every `catch (error) { console.log(error) }` in the
React admin, `video.play().catch(e => console.log('Video play failed:', e))`, and
`registerPreset.js`'s log (already behind `WCF_ADDONS_ANIMATION_BUILDER.debug`).

**Four call sites could not be deleted line-wise** — the log WAS the whole body,
and removing only the log leaves an empty `if`, an empty `.then()` or a no-op
callback. Those had the enclosing block removed instead: a GSAP Draggable
`onLockAxis(){}` in both plugins' image-compare, the `.then()` after
`handlePostsQuery()` in `adv-posts-pro.js`, a `success:` handler in free's
`editor.js`, the trailing `.then()` in `ShowIconList.jsx`, and `DropIcon.jsx`'s
`if (cancelled)` — whose `cancelled` flag then had no reader at all and went with
it.

**DANGER — `console.log('Code is Poetry.')` in `assets/src/code-snippet/code-snippet.js`
is NOT code.** It is inside a template literal holding the DEFAULT JavaScript
snippet the Code Snippet editor shows the user. Deleting it silently removes
sample content from a screen. Read the context of every hit before removing it;
a grep cannot tell a log from a string that looks like one.

`loop-builder/frontend.js`'s `this.log()` is gated on `this.debug` and its
branches are already empty — it prints nothing, and its `'… clicked'` strings are
not console calls.

#### A full JS rebuild is also a STALENESS AUDIT — three files were caught by it

`gulp compile:js && gulp minify:js` rewrites every bundle, so anything that
differs was already out of date. Running it over sources touched by one small
change turned up three files nobody had rebuilt:

| file | committed | after |
|---|---|---|
| free `assets/js/starter-animations.min.js` | **52 bytes** — a blank line and a sourcemap comment | 2,080 bytes of real code |
| free `assets/js/widgets/mailchimp.min.js` | posts `wcf_mailchimp_ajax` | posts `aaeaddon_mailchimp_ajax` |
| free `assets/js/widgets/social-share.min.js` | posts `aae_post_shares` | posts `aaeaddon_post_shares` |
| Pro `assets/js/dynamic-tags/select2-control.js` | `@package WCFAddonsPro` | `@package Wealcoder\AnimationAddonsPro` |

The middle two are the **prefix pass's built-file gap**: the source renames
landed, the `.min.js` never did. Production serves `.min.js`
(`is_dev_environment()` is false off a `.local` host), so those pages posted the
pre-4.2 action names — working only because `Ajax_Alias` still registers them,
and due to break in 4.4 when the aliases are dropped. The first is worse and
unrelated: a minified bundle that was effectively empty, so Starter Animations
did nothing at all on a production site.

**Keep changes like these; do not `git checkout --` them.** The revert-untouched
rule in the Tier 1 notes is about build NOISE (sourcemap comments, formatting).
A built file whose content genuinely disagrees with its source is a bug the
rebuild just found. Check the diff before reverting: for a `.min.js` the whole
file is one line, so `diff <(git show HEAD:f | tr ',' '\n') <(tr ',' '\n' < f)`
is what makes the real delta visible.

Build commands for this shape of change, and which output is tracked:

| source | built by | output | tracked? |
|---|---|---|---|
| free `src/modules/**`, Pro `src/modules/**` | `npx wp-scripts build` | `assets/build/` | **gitignored in both** |
| free `inc/**/assets/js/*.js` | `npx wp-scripts build` + `npx gulp minify:atomic-js` | `assets/atomic/` | **gitignored in free** |
| free `assets/src/**`, Pro `src/js/**` | `npx gulp compile:js` then `minify:js` | `assets/js/` | **tracked** |

Free's gulp runs in **development** mode (no `--production`): its committed
bundles carry `//# sourceMappingURL`, and the production flag strips it and
dirties every file. Pro's tasks emit no sourcemaps at all and are deterministic
either way.

### Testing on a real page

1. `npm run build`
2. Open Elementor editor on a test page
3. Add a heading, set Text Animation = Character
4. Save, view the published page
5. Inspect — should see `data-aae-text-anim="char"` on the heading
6. View source — `aae-effect-animation` script should be enqueued only on
   pages with at least one AAE effect

### Common breakage points

| Symptom | Likely cause |
|---|---|
| The "Elementor V3" or "Elementor V4 (Atomic)" tab is missing from Widgets/Extensions, or "Animation Settings" is gone from the menu | Working as designed — the dashboard hides the era this site does not use, and drops the switcher entirely when only one is on offer. See [Which ERA the dashboard offers](#which-era-the-dashboard-offers--v3--v4-tab-visibility-2026-08-17) for the table. Reach a hidden V3 with the **"Legacy (V3)" link** on the V4 tab row (or `&system=v3`), a hidden V4 with `&system=atomic`, and the Settings screen with `?tab=animation-settings`. Note it reads the SAVED state at page load, so toggling switches does not move the tabs until you reload — and that a site whose CONTENT uses `wcf--*` widgets keeps V3 regardless of the toggles, via the `aae_v3_usage` transient. |
| A card shows no usage count after a scan, while its neighbours do | Working as designed for a **site-level extension** — Custom Fonts, Post Type Builder, Custom Icon, Code Snippet, Template Library, Dynamic Tags, Create User write nothing into a page, so `usage_prop` is `false` and they get no line rather than a false "Not used". For a **v3 widget** it means the map cannot resolve its slug: today that is only `cube-scroll-reveal`, which has no file in either plugin. See [A v3 widget has TWO ids](#a-v3-widget-has-two-ids--and-neither-may-ever-change-fixed-2026-08-17). |
| A brand-new atomic extension always reports 0 pages | Its `usage_prop` is wrong or points at a renamed Schema constant. `verify-extension-usage.php` checks every declared prop still exists in a `Schema.php` — run it. Remember the prop is NOT derivable from the slug (`parallax` → `aae_plx_enable`). |
| Widget/extension missing from the dashboard entirely | A registration list is out of sync — see [Registering a new widget or extension](#registering-a-new-widget-or-extension--what-must-stay-in-sync). Most likely no `$widgets_registry` entry (widget unreachable), or the slug is in the JS `INTERNAL_WIDGET_SLUGS` / `DEMO_ONLY_SLUGS` / `-main` hide list. |
| Dashboard toggle does nothing | Either the slug is in `ALWAYS_ACTIVE_WIDGETS` (force-active, switch inert), or nothing in the codebase actually calls `is_extension_active()` for it — audit both directions with the grep in that section. |
| Card shows "off" but the widget still works | `get_dashboard_config()` reports `is_active` from the raw saved option, not `is_widget_active()`. A force-active slug that was never saved reads as off. |
| New widget arrives disabled on an existing site | Expected: `'default' => true` is documentation-only for widgets — there is no seeder. Only extensions get auto-enabled, via `migrate_newly_offered_extensions()`. |
| Dashboard category heading shows a raw slug, or sorts last | Missing from `CATEGORY_LABELS` / `CATEGORY_ORDER` in `atomicWidgetService.js` or `atomicExtensionService.js` — and remember to `npm run build`. |
| Extension/widget icon is an empty circle | Icon class not in the font. Names are case-sensitive: `wcf-icon-Dynamic-Tags` resolves, `wcf-icon-parallax` matches nothing. |
| The "Presets" control vanishes from a widget's panel, and only a full editor reload brings it back | A preset read FAILED and was mistaken for "this type has no presets". `aae/v1/presets` always answers **200**, so an outage and a genuinely-empty type look identical from the list alone — `remote_failed` in the response is the only thing that separates them (`Rest.php` ← `Cache::get_presets_for_type()` ← `Remote_Client::fetch_presets_for_type()` returning **null** on a failed request, `[]` on an empty answer). Client-side, `loadPresetsForType()` in `preset-apply.js` must never memoise a failed read into `_fetchedPresetsByType` — that cache is checked *before* any fetch, so one blip both hid the control (an empty list is how it decides it has nothing to show) and guaranteed nothing ever retried. Note `is_dev_environment()` (any `.local` host) bypasses the transient entirely, so a dev site hits the network on *every* panel open and sees this far more often than production. |
| A widget drops into the canvas looking broken/unstyled, but picking a preset by hand fixes it | It has no layout of its own — all of it lives in the presets — and no [auto-preset](#auto-preset--giving-a-widget-a-default-preset-on-drop) rule. Add an `AUTO_PRESETS` entry. Don't be misled by a `*-default` marker class on the children or a docblock claiming the watcher is wired: grep the JS, the marker may be read by nobody (Image Compare shipped exactly that way). |
| Panel shows "Some classes are missing" on a widget's own parts | A functional hook class is sitting in the `classes` prop. Render it from the element's twig instead — and never tell the user to dismiss the alert, its ✕ unapplies the class. See [Never put a functional hook class in the `classes` prop](#never-put-a-functional-hook-class-in-the-classes-prop). |
| A freshly-dropped widget keeps getting re-presetted, spawning copies forever | The auto-preset rule's freshness test can't tell "untouched" from "just applied" — the preset seeds the same child widget types as `define_default_children()`, so `defaultChildren` (shape) always reads as fresh. Use `defaultMarker` instead and put that class on every default child. `handled` can't save you: each apply mints a new element id. |
| Fatal `Class "Wealcoder\AnimationAddons\…" not found` on a fresh install / from the released zip, even though the plugin activated fine | `vendor/autoload.php` is missing from the build. It carries the ONLY PSR-4 map for `Wealcoder\AnimationAddons\ → inc/`, and the bootstrap's `file_exists()` guard swallows its absence — see [Packaging / SVN](#packaging--svn--vendor-is-half-required-audited-2026-08-12). |
| `Attempt to read property "…" on null` from a v3 widget that reads the global post | Something called Elementor's `Db::switch_to_post()` with an id that resolves to nothing — see [switch_to_post() nulls the global post](#switch_to_post-nulls-the-global-post-fixed-2026-08-19). The reader is rarely the bug. |
| Effect controls not appearing | `Controls::inject_controls()` not adding the section for that widget type |
| Settings don't save | Prop not in Schema, or wrong $$type wrapper |
| A widget drops in with EMPTY text where it used to carry its own words ("Type your paragraph here"), or a page written over MCP is refused with `title: invalid_value` | Elementor 4.3 retyped `e-heading.title` / `e-paragraph.paragraph` / `e-button.text` to `escaped-html`; the old `html-v3` envelope is refused. Seed text through `Atomic_Text::children()` / `::prop()` — see [A core widget's text prop is a MOVING TARGET](#a-core-widgets-text-prop-is-a-moving-target--atomic_text-2026-09-24). Do NOT rewrite html-v3 globally: our own nav / toggle / progress-bar props refuse `escaped-html`. |
| `Settings validation failed … invalid_value` on publish (after a programmatic settings write) | Wrote a prop value RAW instead of in its `$$type` envelope. Responsive_JSON props need `{ $$type: 'aae-rj', value: { desktop: N } }`, not `{ desktop: N }`. See [Writing atomic settings from the editor](#writing-atomic-settings-from-the-editor-the-aae-rj-prop-shape). |
| A whole `define_base_styles()` silently does nothing | One invalid key/value fails the entire definition. `width`/`height` are `Size_Prop_Type` — a `String_Prop_Type('fit-content')` is invalid. For CSS keywords/functions use the `custom` unit: `Size_Prop_Type::generate([ 'size' => 'fit-content', 'unit' => 'custom' ])` (transformer emits the `size` verbatim). `auto` → `[ 'size' => 'auto', 'unit' => 'auto' ]`. Another killer: `background` must be `Background_Prop_Type::generate([ 'color' => Color_Prop_Type::generate(…) ])` — a bare `Color_Prop_Type` voids the definition (shipped as a colorless Form submit button). **Full verified key/format tables + shape cookbook: `animation-addons-for-elementor-pro/docs/atomic-v4/atomic-style-schema-reference.md` — check it BEFORE writing any base style.** |
| Base-style change shows in the editor but the frontend is unstyled / wrong | Atomic base styles are generated per-request, but the frontend renders them from a **cached** state; deleting `wp-content/uploads/elementor/` alone leaves it empty until a rebuild. After editing any `define_base_styles()`, **clear Elementor's cache** (wp-admin → Elementor → Tools → "Clear Files & Data", i.e. `#elementor-clear-cache-button`) then reload the frontend. The editor always renders live from PHP, so an editor-only check hides this. (Seen as a nav that's a perfect 44px circle in the editor but a full-width `position:static` block on the frontend.) |
| A theme-builder header/footer is styled on the frontend but BARE in every other page's editor | Two separate causes, both fixed in `WCF_Theme_Builder::defer_builder_template_styles()` — read its docblock before touching anything here. (1) The editor canvas DELETES any `<link>` whose id matches `/^local-\d+-(preview\|frontend)-[a-zA-Z_-]+-css$/` from its **head** (`removeProviderPregeneratedLinks`, `editor-styles-repository.js`). That is right for the document being edited — the editor re-renders those styles live — but the pattern matches EVERY post id, so it takes theme-builder documents with it. (2) Even a surviving link loses the cascade: the editor re-renders the atomic BASE styles into `<style>` tags appended to the canvas head, so `.elementor .e-div-block-base` beats `.elementor .e-<id>-<hash>` on a (0,2,0) tie by document order — the header keeps its markup and falls back to `padding:10px; display:block`. Both are answered by printing those stylesheets from `wp_footer` (body > any head sheet) in preview mode only. **Never assert this with a network check** — before the fix the files were fetched and then discarded. Test: `E:\Local Testing\verify-theme-builder-editor-css.mjs`. |
| Slider nav arrow one size in editor, another on frontend (and/or a huge ellipse at slidesPerView=1) | The nav badge USED to be icon-driven (`width/height: fit-content`), so it sized to whatever the SVG happened to be — 20px on a fresh drop (the `aae-a-svg` utility) but 65px on an element saved before that class existed → different footprint per element age, and `auto`/content-driven width could stretch into an ellipse in a single full-width slide. Fix: pin the nav to a **fixed** `width/height: 44px` in `class-aae-a-slider-nav-{prev,next}.php` (constant everywhere, can't stretch) and cap the SVG to fit inside via each slider stylesheet — `.aae-a-navigator-{prev,next} .e-svg-base, svg { max-width/height: 24px }` in BOTH `nestedslider.scss` and `loop-grid-slider.scss` (the two sliders load different CSS; the Loop Grid Slider deliberately does not load the Nested Slider's stylesheet, so the rule is duplicated). |
| A "reveal" class you toggle at runtime (`aae-form-step-active`, etc.) doesn't override a base style's `display:none`, even though the class IS present in the DOM (`classList` has it, but `getComputedStyle().display` still says `none`) | **CSS specificity tie, not a JS/runtime bug.** Atomic base styles compile as `.elementor .e-<widget>-base { display: none; … }` — specificity (0,2,0). A plain `.your-class.active-class { display: flex }` override is ALSO (0,2,0) — a tie, and the base-styles sheet happens to cascade after your own, so the tie silently goes to `display:none`. Fix: add `.elementor` to your override selector so it matches the base rule's specificity (`.elementor .your-class.active-class { display: flex }`), not `!important`. Diagnose by walking `document.styleSheets` for every rule matching the element and setting `display` (see the `e-aae-a-form-step` Multi-Step Forms fix, 2026-07-19, for the exact Playwright snippet) — don't assume the DOM/model layer is broken just because content "isn't showing"; check computed style + winning rule first. |
| Data-attrs not on rendered HTML | `Render::inject_into_html()` not handling the widget type, or `$attrs` empty |
| Animation works in preview but not on frontend | `Render.php` not calling `wp_enqueue_script()` |
| Animation works on frontend but not in editor preview | `editor-bridge/features.js` missing widget type in `widgetTypes` |
| Per-breakpoint values don't preview | `applySettingsToDom()` writing only desktop attrs — check `AAE_RESPONSIVE_BASES` includes the base |
| Number input rounds decimals | Add label to `FLOAT_LABEL_BASES` in `float-step-fix.js` |
| Two tabs visually selected | Don't fight React on `aria-selected` / `Mui-selected` — use `!important` on the indicator, not class strips |
| The whole dashboard goes BLANK on a click (a tab switch, Legacy (V3)), console says `NotFoundError: Failed to execute 'removeChild' on 'Node'` + `TypeError: c is not a function` in react-dom | **The browser translated the page.** Chrome wraps every text node in `<font>`, React's next commit tries to remove a node that is no longer where it left it, throws, and unmounts the root. Reported from a WPML site (2026-09-20): its admin `<html lang>` was not English while this UI is, so Chrome offered to translate. Fixed twice over: the four React mount nodes carry `translate="no"` + `.notranslate` (`dashboard.php`, `setup-wizard.php`, `page-import.php`), and `AppErrorBoundary.jsx` wraps the dashboard root so any future commit error shows a message + Reload instead of nothing. `E:\Local Testing\verify-dashboard-translate-guard.mjs` (9) reproduces it by wrapping the text nodes itself. |
| The editor locks up solid — no error, empty console — right after clicking the **eye** (Show/hide Element) in the Structure panel | The preview-removal `MutationObserver` in `editor-bridge.js` read `removedNodes` as "deleted". Elementor HIDES an atomic element by `$el.wrap('<div data-type="hide-atomic-widget" style="display:none">')` (`views/base.js::toggleVisibilityClass`), and jQuery's `.wrap()` detaches + re-inserts — so a hide arrived as a removal and reset every `[data-interaction-id]` under it (387 from one click on the `aae-v4-widgets` fixture). Each reset re-parents more nodes, which feeds the same callback: measured gain ~5×, so capping real resets at 500 still produced 2990 calls and uncapped it never terminated. A MutationObserver callback is a microtask, so the queue never drains — hence no paint, no console output. Fixed with three guards (`isConnected` = re-parented not deleted, a `seen` set for overlapping subtrees, a `sweeping` re-entry flag) plus one-observer-per-preview-window. **A removal record is not proof of a deletion — always test `isConnected`.** Repro/regression: `E:\Local Testing\verify-eye-toggle-hang.mjs` (10 checks), `probe-eye-stack.mjs` (CDP stack of the hung thread), `probe-eye-proof.mjs`. |
| Console floods with `Cannot use import statement outside a module` + `Identifier 'register' has already been declared` across many widget scripts at once | RAW widget sources got copied over webpack's bundles in `assets/atomic/js/` — see [`assets/atomic/js/` belongs to WEBPACK](#assetsatomicjs-belongs-to-webpack--never-raw-copy-sources-into-it). Recover with `npm run build`. |

---

## The editor-bridge must not load on a V3 site (fixed 2026-08-19)

Every Elementor editor load on a V3-era site printed this across the top of the
screen:

> Function `WP_Scripts::add` was called incorrectly. The script with the handle
> "aae-atomic-common-editor-bridge" was enqueued with dependencies that are not
> registered: `elementor-v2-editor-canvas`, `elementor-v2-editor-controls`,
> `elementor-v2-editor-editing-panel`, `elementor-v2-editor-elements`,
> `elementor-v2-editor-props`, `elementor-v2-editor-styles`

The notice was the visible half. The real problem is that ~700 KB of editor JS
was being shipped into an editor that had nothing for it to attach to.

**The six named handles are not arbitrary — they are exactly one list.** From
Elementor's own source:

| Handles | Where | Registered when |
|---|---|---|
| `editor-canvas`, `editor-controls`, `editor-editing-panel`, `editor-elements`, `editor-props`, `editor-styles` | `Atomic_Widgets\Module::PACKAGES` | only if that module is active — its constructor returns early otherwise |
| `editor-responsive`, `editor-ui`, `editor-v1-adapters`, `schema`, `ui` | `Editor_V2_Loader::LIBS` | always |

Both reach `wp_register_script()` through the `elementor/editor/v2/packages`
filter. That split matches the notice's list exactly, which is the confirmation
it is the real boundary and not a guess — so `Assets::EDITOR_BRIDGE_ELEMENTOR_DEPS`
was split into `EDITOR_BRIDGE_ATOMIC_DEPS` and `EDITOR_BRIDGE_CORE_DEPS`.

**Two gates, and the first one is the one that matters most.**

1. **Is there anything of OURS to drive?** `Atomic::has_active_atomic()` (made
   public for this). The bundle powers panel controls, the preset picker, the
   mask picker and the responsive rows for AAE's atomic widgets and extensions;
   with every one switched off in the dashboard there is nothing on screen it
   could attach to. **Extensions count as well as widgets** — an extension adds
   sections to Elementor's OWN atomic widgets, so a site with every AAE atomic
   widget off but one extension on still needs the bridge.
2. **Does the editor it bridges TO exist?** Every handle in
   `EDITOR_BRIDGE_ATOMIC_DEPS` must be registered. One missing is enough to skip
   entirely: the webpack externals resolve against globals those packages
   define, so the bundle would load and then silently do nothing.

**Ask WordPress, not our own experiment flag.** Those are different questions —
a site can have AAE's atomic widgets off while Elementor's atomic editor is
loaded, and the reverse. The literal precondition is "do the handles this script
declares exist", and `wp_script_is()` answers exactly that, so a future
Elementor that renames a package degrades to a missing feature rather than a
notice on every editor load. Priority 100 on
`elementor/editor/after_enqueue_scripts` is late enough for Elementor to have
registered them if it is going to.

**A missing CORE package is treated differently from a missing atomic one.** It
is dropped from the declared list and logged under `WP_DEBUG` rather than
killing the bridge — those five are unconditional today, so anything missing
there is a rename, and losing the whole bridge over one renamed package costs
more than it saves. The symptom otherwise is one panel section quietly absent
with nothing on screen to explain it, which is why it logs.

**The rest of the plugin was audited and is clean.** Two other handles look like
the same bug in a static scan and are not: `codemirror-core`
(`CodeSnippet.php`) is enqueued one line before its dependents, and
`ScrollSmoother` (`global-elements.php`) goes through `ensure_lib()`, which
registers it first. Note the audit trap — scanning for `wp_register_script`
alone misses handles created by `wp_enqueue_script`, and reports both as
unregistered.

Test: `verify-atomic-editor-deps.php` in `E:/Local Testing` (18 checks). WP-CLI
is itself a no-atomic-editor environment, which is the state being tested — but
the suite asserts that BEFORE relying on it, or a future environment that does
register those packages would make every case vacuous. It stands in fake
registrations for the other direction, and restores `aae_atomic_widgets`
through `write_widget_option()` on a shutdown handler, ABSENT vs empty included.

**GOTCHA for anything testing enqueues:** `wp_deregister_script()` removes the
registration but leaves the handle in the QUEUE, so `wp_script_is( …,
'enqueued' )` keeps answering true and the next case reads a stale enqueue as
its own result. Dequeue as well as deregister between cases.

---

## `switch_to_post()` nulls the global post (fixed 2026-08-19)

Reported as `Attempt to read property "post_author" on null` in
`widgets/post-meta-info.php`, from the Elementor editor. The named line was a
symptom; the cause was two rooms away.

**Elementor's `Db::switch_to_post()` does not validate.** `includes/db.php`:

```php
$GLOBALS['post'] = get_post( $post_id );
setup_postdata( $GLOBALS['post'] );
```

No check on either line. Hand it an id that resolves to nothing — `0`, a trashed
post, `get_the_ID()` returning `false` inside an editor preview — and the switch
does not fail. It **replaces the global post with `null`** for the rest of the
render, and every reader downstream warns on a null in turn. Post Meta Info's
`render_author()` was simply the first of ten readers to touch it.

**So guard the SWITCH, not the reader.** `Post_Meta_Info::switch_post()` now
refuses to switch unless `get_post( $id )` returns something. Declining leaves
the template's own post in place — a worse preview than a real post, and a far
better one than none.

**A widget must only restore a post it actually switched.** `switched_post_data`
is a stack SHARED by everything rendering on the page. `render()` called
`restore_current_post()` unconditionally while `switch_post()` only switched on
`wcf-addons-template`, so on every other post type this widget popped an entry
belonging to whatever had switched around it — a Loop Grid item, a theme-builder
document — restoring the outer loop's post an iteration early, so every later
item described the wrong post with nothing in the output to say so. A
`$wcf_switched_post` flag now pairs the two.

**Normalise a repeater row ONCE, at dispatch.** Controls get ADDED to a repeater
over time and rows are stored as they were saved, so a row written by an older
release genuinely lacks the newer keys and every read raises "Undefined array
key". `normalize_meta_row()` runs `wp_parse_args()` in `render()` before
dispatch, which is why ten renderers can go on reading `$meta['list_title']`
directly — one guard covering forty reads, rather than forty `isset()` calls
that have to be kept in step with each other. The dispatch key defaults to `''`
deliberately: an empty `list_type` matches no renderer, so an unreadable row
draws nothing rather than drawing the first item in the list.

**Do the work INSIDE the type check.** `render_reading_time()` called
`get_the_content()` and `str_word_count()` *before* testing `list_type`, so a
ten-item meta list read and word-counted the whole post body ten times to use
the answer at most once — and passed `null` to both on PHP 8.1+, a second
deprecation in the same place as the warning being fixed.

Test: `verify-post-meta-info-guards.php` in `E:/Local Testing` (17 checks). It
drives all ten renderers through Reflection **with no post at all** and fails on
any diagnostic PHP emits, not only the reported one — a warning nobody asserted
on is how the next one ships. Its harness normalises the row and the settings
exactly as `render()` does, because a renderer never receives a raw row in
production and a harness that passed one would report the normaliser's own job
as a missing guard.

---

## V3 reference for porting

When porting a V3 extension to atomic, the source files are at:

```
animation-addons-for-elementor-pro/
├── inc/extensions/wcf-*.php           (PHP control declarations)
└── src/js/                            (frontend runtime)
```

The V3 register pattern uses `elementor/element/<type>/section_*/after_section_end`
with `add_responsive_control`; this maps directly to our `Schema::register_responsive_*`
helpers. Frontend handlers use `elementorFrontend.elementsHandler.addHandler()`
which we replace with our `KINDS` scan/bind dispatcher.

---

## AAE Atomic Form Builder (planned — new widget family)

Spec sources, in order of authority (newer/more implementation-specific wins
on conflict):
1. `C:\Users\UseR\Documents\atomic-form\AAE_Atomic_Form_Builder_Claude_PRD_SSR_Pack\` —
   **primary reference.** `AAE_Atomic_Form_Builder_Complete_PRD_for_Claude.md`
   (product, v2.0) + `AAE_Atomic_Form_Builder_SSR_SRS_for_Claude.md`
   (technical/SRS, v1.0) — both written specifically for coding agents, dated
   July 12 2026, and far more concrete (literal REST routes, DB columns,
   prop names, response-code table) than the doc below.
2. `C:\Users\UseR\Documents\atomic-form\` root — PRD v1.6 + Test Cases v1.1.
   Broader product rationale (pain points, accessibility/i18n detail, exact
   UX copy) not repeated in the SSR pack; still valid where it doesn't
   conflict with #1.

This section is a working distillation for coding purposes — re-read the
source docs for anything not captured here or for product (not architecture)
questions.

This is a **new atomic widget family**, not an animation effect. Do not use
the [Adding a new effect](#adding-a-new-effect) recipe (Schema/Controls/Render
layered onto an *existing* widget) — instead follow the **Widgets/** pattern
used by `Offcanvas`, `NestedSlider`, `FlipBox` (container widget + real child
element widgets registered independently in `class-atomic.php`'s
`widgets_registry`, PHP twig render via `Has_Element_Template`, own JS bundle).
See [File map](#file-map) and `inc/AtomicWidgets/Widgets/` for the shape to
copy.

### Why not use Elementor's native `e-form` instead

Elementor is actively building its own atomic form (`e-form` container +
`e-form-input`/`-label`/`-textarea`/`-checkbox`/`-radio-button`/`-select`/
`-date-picker`/`-time-picker`/`-file-upload`/`-submit-button`, each an
independently-styleable atomic widget — confirmed live in installed
Elementor Pro 4.1.2 behind the hidden, active-by-default `e_pro_atomic_form`
experiment; free core only shows a "Pro feature" paywall placeholder for it).
Investigated 2026-07-12 — see git history in `elementor-src-repo` under
`modules/atomic-widgets/elements/atomic-form/` for how actively it's still
changing (commits within the prior ~30 days touching required-children
behavior, default children, and the free/Pro boundary itself).

**Decided: build AAE's own form independently, not on top of `e-form`.**
Reason: the target client will not run Elementor Pro, so they would only
ever see Pro's paywall placeholder for `e-form` — there is no native form
for AAE to extend or coexist with on this project. This also isn't a loss
relative to what Pro's version offers: confirmed by direct code inspection,
Elementor's native form has no honeypot/CAPTCHA/bot-shield of its own (only
optional Akismet, itself gated behind a further paid tier + a separate
plugin dependency), runs all actions synchronously in one request (no async
queue), has no true save-before-actions guarantee (submission storage is
just another action in the list, skippable), and has no multi-step or
conditional-field logic at all — so every differentiator already planned
below (Bot Shield, async action queue, save-before-actions, schema
versioning, presets, multi-step, conditional logic) remains genuinely
additive, not duplicative. If a future project needs the free/Pro-agnostic
version reconsidered, re-run this investigation rather than trusting this
note blindly — the native feature is pre-GA and changing fast.

### Packaging decision

The SSR doc's stated *preference* is a separate `aae-form-builder` plugin
(namespace `AAEFB\`), but it explicitly allows building inside Animation
Addons with this repo's own conventions instead. **Decided: build inside
`animation-addons-for-elementor`.** Concretely, that means translating the
SSR doc's separate-plugin scaffolding onto this repo's real conventions:

| SSR doc says | Use instead, in this repo |
|---|---|
| Separate plugin `aae-form-builder` | `animation-addons-for-elementor` (this plugin) |
| Namespace `AAEFB\` | `Wealcoder\AnimationAddons\Forms\` (sibling to `Wealcoder\AnimationAddons\AtomicWidgets\`, `Wealcoder\AnimationAddons\Atomic\`) |
| `aae-form-builder.php`, `includes/`, `assets/`, `templates/elementor/elements/` | `inc/AtomicWidgets/Widgets/Form*/` per element (matching `Offcanvas/`, `NestedSlider/`), plus `inc/Forms/` for the non-widget backend (Schema Sync, Submission Core, Queue, Admin) — mirror `inc/Atomic/` vs `inc/AtomicWidgets/` split already used for effects vs. widgets |
| DB tables `aaefb_forms`, `aaefb_form_schemas`, `aaefb_submissions`, `aaefb_submission_values`, `aaefb_action_jobs`, `aaefb_action_logs` | Same columns, prefixed `aae_` to match this plugin's existing option-name convention (`aae_atomic_widgets`, `aae_atomic_extensions`) → `aae_forms`, `aae_form_schemas`, `aae_submissions`, `aae_submission_values`, `aae_action_jobs`, `aae_action_logs` |
| REST namespace `aaefb/v1` | `aae/v1` (or whatever namespace the rest of this plugin already registers under — check before Milestone 5 REST work; grep for `register_rest_route` first) |
| `data-aaefb-ready="true"` ready marker | `data-aae-form-ready="true"`, consistent with this repo's `data-aae-<feature>-<setting>` convention (see [Conventions](#conventions)) |

Everything else below (props, table columns, endpoints, response codes,
milestones) is otherwise a direct port of the SSR doc's content with names
adjusted per this table.

### Core product principles (non-negotiable, PRD §5 + v1.4 security addendum)

1. **Security first, then UI/UX polish.** Public submission must be safe by
   default; the submit pipeline must not depend on Elementor editor classes —
   it must keep working even if the editor layer breaks.
2. **Never lose a lead** — default submission mode is Store + Admin Email.
3. **Save-before-actions, and its inverse, fail-before-save**: a valid
   submission is saved before any email/webhook/Sheets/notification/redirect
   action runs; a request blocked by Bot Shield/validation creates **zero**
   clean submission and **zero** action jobs — it only ever produces a
   spam/security log entry.
4. Backend validation always repeats frontend validation before saving —
   never trust the frontend alone.
5. Actions must be observable: failures need logs and retry where supported.
6. Accessibility, i18n/RTL, privacy, and performance are MVP requirements,
   not later polish.
7. No raw personal data shared with third parties unless the admin enables
   the feature and sees a disclosure.
8. No global frontend bloat — load assets conditionally (reuses
   [On-demand asset loading](#on-demand-asset-loading)).
9. Elementor editor previews must not create real submissions unless the
   admin explicitly uses **Test Submit** / "Test All Actions" mode.
10. Future integrations plug into adapters, not hardcoded one-off code.

### Element family

- `e-aae-a-form` — container element (`Atomic_Element_Base` + `Has_Element_Template`,
  `meta('is_container', true)`, like `AAE_A_Btn_Pro`/`Offcanvas`)
- `e-aae-a-form-field` — child element. Owns its own error-message slot
  render-side (see "Validation message ownership" below) — never a separate
  draggable widget.
- `e-aae-a-form-submit` — child element, normally the last element on the
  final step. **Locked**: deleting it must be blocked or require a restore
  warning — a form must never become silently unsubmittable.
- `e-aae-a-form-step` — **Pro/later** (Multi-Step). Step container holding
  fields, headings, paragraphs, div blocks, and optional review/summary
  content. Don't build this until the Multi-Step milestone.

The form is a container with real child elements, visible in the
Navigator/structure panel — do not build a monolithic repeater-only widget
(i.e. do not model fields as a repeater control on a single widget the way
V3/Elementor Pro forms do). Allowed non-field children (heading/paragraph/
div wrappers) must still be walked in DOM order by the schema builder
regardless of wrapper nesting. **Nested `e-aae-a-form` inside another
`e-aae-a-form` must be rejected or warned at save time.**

### Validation message ownership

Field/form/step error and success messages are **built-in slots owned by the
element itself**, not separate widgets a user can drag away. This is a
deliberate accessibility guard — the panel/Render layer for
`e-aae-a-form-field` must always render its own error container
non-optionally.

### Free vs. Pro split (PRD §24, verbatim boundary)

Follow the split already established by `Btn` (free) / `Btn_Pro` (free
plugin, `inc/AtomicWidgets/Widgets/BtnPro/class-aae-a-btn-pro.php`, type
`e-aae-a-btn-pro`) and by the pro plugin's own extension modules
(`animation-addons-for-elementor-pro/inc/AtomicV4/<Feature>/{Schema,Controls,Renderer,Assets}.php`,
e.g. `FlexboxChildHover`). Gate with `class_exists` guards, not an inline
capability flag inside the free widget. Prefer extending the same
`e-aae-a-form`/`e-aae-a-form-field` family from the pro plugin (matching how
`FlexboxChildHover` extends `e-flexbox`) over forking a second
`e-aae-a-form-pro` container.

**Free:** Basic Form widget; Visual Preset Popup; Contact/Newsletter/Lead/
Support presets; base fields — **Text, Email, Textarea, Phone (basic format
only), URL, Number, Select, Radio, Checkbox, Acceptance, Hidden, Submit**;
AJAX/REST submit; Store Submission; Admin Email (To/CC/BCC/Reply-To); Auto
Reply; basic Submission Dashboard + CSV export; basic Webhook (URL, POST
JSON, all fields, test button); Honeypot + basic reCAPTCHA option;
accessibility/i18n/RTL/privacy/performance foundations.

**Pro:** advanced field types — **Date, Time, Range, Rating** (shipped, see
[Advanced Field Types — Batch 1](#advanced-field-types--batch-1-datetimerangerating-shipped-2026-07-20)),
**File Upload (advanced), Country, Address, Password** (shipped, see
[Advanced Field Types — Batch 2](#advanced-field-types--batch-2-started-country-shipped-2026-07-20)
— Address is a preset + an `autocomplete` prop on Input, not a widget;
Password ships with the PRO Create User action), **Signature, Repeater,
HTML, Calculation, Step** (not yet built); Premium presets; Private Storage +
Google Drive/AWS S3 adapters; Google Sheets (OAuth); Advanced Webhook
(custom headers/auth/mapping/conditions/retry, n8n/Zapier/Make presets);
Action Logs + Retry Queue UI; **Validation Pro** (regex, real phone
validation API, country restriction, disposable email, domain rules);
Telegram/WhatsApp/Slack; **Conditional Display Engine**; **Multi-Step
Forms**; Calculator/Quote forms; Analytics/Lead Management; AI Copilot;
HTML Email Template Builder.

Open/unresolved per the spec (flag to product owner, don't guess): whether
Bot Shield presets are Free or Pro (recommendation only: basic protections
Free, advanced presets/logs Pro).

### Atomic element requirements (SSR §4 — authoritative prop names)

**`e-aae-a-form`** — `Atomic_Element_Base` + `Has_Element_Template`, HTML tag
`form`. Props: `form_key` (hidden), `actions_json` (hidden), `behavior`
(`store_email` | `store` | `email`), `msg_success`, `msg_error`,
`msg_invalid`, `spam_honeypot`, `spam_min_seconds`, `captcha_provider`,
`classes`, `attributes`. Allowed children: `e-aae-a-form-field`,
`e-aae-a-form-submit`, `e-heading`, `e-paragraph`, `e-div-block`. Default
children on drop: Name field, Email field, Message field, Submit button.

**`e-aae-a-form-field`** — one element class, behavior branches on a
`field_type` prop (do not make a separate element per field type). Props:
`field_type`, `field_key`, `label`, `placeholder`, `help`, `required`,
`width`, `default_value`, `autocomplete`, `inputmode`, `options`, `rows`,
`min`, `max`, `step`, `consent_text`, `validation_rules` (later). MVP
`field_type` values: `text`, `email`, `textarea`, `tel`, `url`, `number`,
`select`, `radio`, `checkbox`, `acceptance`, `hidden`.

**`e-aae-a-form-submit`** — props: `label`, `loading_label`, `success_label`
(later), `error_label` (later), `icon`, `alignment`. **Locked by default** —
must not become silently unsubmittable via accidental deletion.

### Editor controls (SSR §5)

- **`aae-form-fields`** control — projects real child field elements into a
  list; add/reorder/duplicate/delete; edits label/type/key/required/
  placeholder/width inline; warns on duplicate `field_key`; warns if
  `field_key` is locked because submissions already reference it.
- **`aae-form-actions`** control — opens a modal that reads/writes the
  hidden `actions_json` prop; configures Store/Email/Auto-Reply/Webhook/
  Sheets(later); validates against an action-registry schema; test
  email/webhook buttons call admin REST routes (see below).
- **Preset picker** — reuse the existing
  [preset picker](#to-add-presets-to-a-native-atomic-widget-e-heading-e-button-)
  pattern: search/filter, apply subtree, **regenerate `form_key`** on apply,
  keep current page context.

### Form identity (SSR §6 — simpler than the older PRD's 5-field identity
table; this is the version to implement)

Every form instance has one **`form_key`** (hidden prop on `e-aae-a-form`,
not user-facing by default), tied to `post_id` + `element_id`.

- On create: if `form_key` is empty, generate one.
- On duplicate: regenerate if the key already exists elsewhere.
- On paste/import: regenerate if a collision is detected.
- On Elementor document save: **server-side reconciliation** re-verifies
  uniqueness as a safety net for programmatic imports/edge cases that bypass
  the editor-bridge regeneration path.
- Do not let duplicated forms share submissions unless a future explicit
  "linked/global form" feature supports it.

(The older root-level PRD additionally describes `form_template_id` /
`form_instance_id` / `runtime_instance_id` as separate concepts — treat that
as design *rationale*, not the schema to implement; the SSR doc's single
`form_key` is the authoritative, simpler version actually meant for coding.)

Field-level: changing a `field_key` after submissions exist against it must
**warn** — it creates a new field identity rather than silently rewriting
history.

### Schema sync (SSR §7 — exact steps, runs on Elementor document save)

```
1. Locate e-aae-a-form elements.
2. Walk the form subtree recursively.
3. Read form-level props.
4. Read field child elements.
5. Read submit element.
6. Validate actions_json.
7. Build canonical schema JSON.
8. Hash schema.
9. If hash changed, create new schema version.
10. Mark latest schema active.
```

Schema JSON fields: form key, form version, fields, actions, messages, spam
settings, submit settings, `source = "elements"`, `schema_format`. Every
submission stores its schema version/snapshot so old submissions keep
rendering correctly after the form is edited (including deleted/renamed
fields, which retain their historical label/value).

### Database (SSR §8 — table names adjusted per the packaging table above:
`aaefb_*` → `aae_*`)

**`aae_forms`**: id, form_key, post_id, element_id, status, created_at, updated_at.

**`aae_form_schemas`**: id, form_id, version, schema_hash, schema_json, source, active, created_at.

**`aae_submissions`**: id, form_id, form_key, schema_version, status, source_url, referrer_url, utm_json, ip_hash, user_agent, created_at.

**`aae_submission_values`**: id, submission_id, field_key, field_label, field_type, field_value, created_at.

**`aae_action_jobs`**: id, submission_id, action_type, status, attempts, next_run_at, payload_json, created_at, updated_at.

**`aae_action_logs`**: id, job_id, submission_id, action_type, status, message, request_snapshot, response_snapshot, created_at.

**`aae_attachments`** — later, Pro (file upload).

Dashboard requirements: pagination, search, filter by form/status/date, CSV
export, bulk delete, single-submission drawer (values, source, metadata,
action logs), find-by-email for DSAR/support. No unbounded row loads —
paginate + index, must not timeout or spike memory at scale.

### REST API (SSR §9–10 — namespace adjusted per packaging table:
`aaefb/v1` → `aae/v1`; confirm no collision with an existing namespace
before Milestone 5 by grepping for `register_rest_route` in this plugin)

**Public:**
```
POST /aae/v1/forms/{form_key}/token   — no-store headers, returns a fresh single-use submit token, itself rate-limited
POST /aae/v1/forms/{form_key}/submit  — validates token, runs Bot Shield, runs server validation, saves submission, creates action jobs, returns success
```

**Admin** (cookie auth + nonce + capability checks required):
```
GET  /aae/v1/submissions
GET  /aae/v1/submissions/{id}
POST /aae/v1/actions/test-email
POST /aae/v1/actions/test-webhook
POST /aae/v1/action-jobs/{id}/retry
GET  /aae/v1/form-health/{form_id}
```

### Response codes (SSR §10 — the complete, authoritative table; supersedes
the partial 403/409/429-only list from the older PRD)

| Code | Meaning |
|---|---|
| 200 | success |
| 400 | malformed request |
| 401 | unauthorized admin request |
| 403 | invalid token / security failure |
| 409 | duplicate/replay submission |
| 422 | validation error |
| 429 | rate limit |
| 500 | server error |

Frontend must handle every one of these distinctly.

### Submit runtime requirements (SSR §11)

Initialize forms once (prevent duplicate init with a ready marker —
`data-aae-form-ready="true"`, see packaging table); must work inside hidden
containers; fetch a fresh token on interaction or submit; prevent page
reload; disable submit button while in flight; show loading state; run
frontend validation; submit to REST; show field + global errors; focus
first invalid field; **reveal parent accordion/tab/popup** if the invalid
field is hidden; keep user input after failure; prevent double submit;
respect `prefers-reduced-motion`.

### Submission architecture — exact 10-step pipeline (PRD §3, v1.4)

```
1. Render form with form_key, active schema_version, timestamp, one-time submit token.
2. Visitor submits via REST endpoint ONLY — public admin-ajax is not allowed.
3. Server verifies token, nonce/session context, form identity, schema version, timestamp.
4. Bot Shield checks: honeypot, minimum time, rate limit, duplicate submit, optional CAPTCHA/Turnstile.
5. Server validates all fields against the active schema snapshot.
6. Security/validation failure → log as spam/security, return a safe generic message, create NO clean submission.
7. Validation passes → save submission FIRST.
8. Create async action jobs (email, webhook, Sheets, notification, cloud storage).
9. Return success to visitor AFTER save, NOT after third-party actions complete.
10. Queue processes actions; stores action logs/retry status for admin review.
```

### Bot Shield (PRD §2/§4/§5, v1.4)

| Layer | Purpose | Tier |
|---|---|---|
| Submit token | single-use, prevents duplicate/replayed submit | MVP |
| Nonce / REST permission | verifies request origin + route validity | MVP |
| Honeypot | silently catches automated fillers | MVP |
| Minimum submit time | blocks unrealistically fast submits | MVP |
| Rate limit | by hashed IP + `form_key` | MVP |
| CAPTCHA/Turnstile escalation | challenges suspicious/high-frequency requests | MVP/Pro |
| Email/domain/keyword blocklist | blocks low-quality patterns | Pro |
| Country restriction | allow/block by policy | Pro |
| Real phone validation adapter | validates phone quality/country match | Pro |
| Spam reason log | shows admin why blocked, never stored as a clean lead | — |

Admin defaults: Protection Mode = **Recommended**; Honeypot On; Minimum
Submit Time = **3 seconds**; Rate Limit per Form On; Rate Limit by Hashed IP
On; Duplicate Submit Token On; CAPTCHA Escalation on when connected (shown
only on suspicion or High mode); Spam Log On; generic Block Message; Admin
Alert on Attack Spike = Pro.

**Protection modes:**
- **Low** — nonce/token, honeypot, basic validation. Small low-risk forms.
- **Recommended** (default) — + min time, rate limit, spam log, optional
  CAPTCHA escalation. Default for most contact/lead forms.
- **High** — + stricter rate limits, CAPTCHA/Turnstile challenge,
  domain/keyword blocking, country restrictions. High-traffic/lead-gen forms.

Rate limiting is scoped by **`form_key` + hashed visitor signal**, never a
permanent raw IP, by default. Disabling raw-IP storage must **not** disable
hashed rate limiting — they're independent switches.

### Duplicate-submit prevention (three overlapping layers)

1. Single-use submit token — reused token → 409-style response + spam/security log.
2. Frontend button-state guard — submit button disables immediately on
   click/while sending, before the token round-trip even starts.
3. **Cache-proofing** — fetch a fresh, `no-store` submit token when the user
   interacts with/begins the form, specifically to defeat CDN/cache-plugin
   stale-token 403s (this is the direct fix for the "cache plugins break
   forms" pain point).

### Async action queue (PRD §12 — exact contract)

States: **Pending, Processing, Success, Failed, Retrying, Cancelled.**

Retry schedule: attempt 1 immediate → attempt 2 after **5 minutes** →
attempt 3 after **30 minutes** → attempt 4 after **2 hours** → final failure
marks **Failed** with a manual **Retry** button in admin.

Job record: provider, action type, submission id, payload summary, status,
attempts, last error, next retry time, created/updated time. Store summaries
and redacted payloads, not raw PII, where possible. Redirect must not wait
for queued actions (explicit future carve-out: payment flows requiring
synchronous confirmation).

**Open/unresolved:** Action Scheduler vs. WP Cron vs. custom queue table vs.
hybrid — not decided by the spec; flag before building this milestone.

### Actions after submit (PRD §10, tiers)

| Action | Tier | Priority |
|---|---|---|
| Store in Database | Free | P0 |
| Admin Email (To/CC/BCC/Reply-To/subject/message/smart tags) | Free | P0 |
| Auto Reply | Free | P1 |
| Redirect | Free | P1 |
| Basic Webhook | Free | P1 |
| Advanced Webhook | Pro | P2 |
| Google Sheets | Pro | P2 |
| Telegram/WhatsApp/Slack | Pro | P2 |
| Google Drive/AWS S3 | Pro | P2 |

Auto-reply only fires when a valid email field exists (with a "Include
submitted copy" option). From-domain mismatch (From email ≠ site domain)
must trigger a UI deliverability warning + SMTP-setup suggestion. Google
Sheets requires OAuth + mapping UI + test row + retry on failure;
expired/revoked OAuth token must fail the job safely, prompt reconnect in
the dashboard, and leave the submission saved.

**Smart tags (SSR §22 — exact MVP syntax, resolved this time, not left to
design):**
```
{{field.name}}  {{field.email}}  {{field.phone}}  {{field.message}}
{{site.title}}  {{site.url}}  {{site.admin_email}}
{{page.title}}  {{page.url}}
{{submission.id}}  {{submission.date}}  {{submission.time}}
```
The parser must sanitize/escape based on output context (HTML email body vs.
plain text vs. webhook JSON).

**Action registry (SSR §19)** — implement actions behind a common interface,
not one-off handlers: `id`, `label`, `settings schema`, `validation`,
`run()` method, `log formatter`, `retry support`. Action types: `store`,
`admin_email`, `auto_reply`, `webhook`, `google_sheets` (later), `telegram`
(later), `whatsapp` (later), `redirect`. All actions run through the async
queue **except** immediate UX actions like `redirect`.

### UX requirements

- AJAX/REST submit, no page reload; loading state on submit.
- Inline validation: validate on blur, not while typing unless already
  interacted; validate everything on submit + optional error summary; map
  backend errors back to field-level; hidden conditional fields don't block
  submit by default.
- Focus first invalid field; **reveal parent accordion/tab/popup before
  focusing a field hidden inside one** ("Reveal-Before-Focus" — a named
  differentiator, not just a nice-to-have).
- Never clear user input after a failed submit.
- Slow-network/offline messaging, exact copy from the spec:
  - Slow: "Your connection seems slow. Please wait a moment."
  - Offline: "You appear to be offline. Please reconnect and try again."
  - Timeout: "We could not submit the form. Your information is still here. Please try again."
  - Duplicate: "This form was already submitted."
  - Rate limit: "Too many attempts. Please wait a moment and try again."
- Retry after a network failure uses a **fresh** submit token.
- Native autocomplete/inputmode: `name`, `email`, `tel`, `organization`,
  `street-address`, `address-level1/2`, `postal-code`, `country-name`, `url`
  where appropriate; mobile keyboard matches field type (email/tel/numeric/
  url); editor should warn on conflicting field-type/autocomplete pairs.
- Accessibility (WCAG 2.1 AA-inspired, MVP not later polish): every input
  has an accessible label; required state announced; errors linked via
  accessible descriptions; ARIA live/status for success/error messages;
  full keyboard navigation; focus moves to first invalid field after failed
  submit; usable inside Elementor popups; presets meet contrast requirements.
- i18n/RTL: all strings translatable, consistent text domain, RTL-safe
  layout, WPML/Polylang/TranslatePress compatibility, submissions store
  locale metadata.

### Motion policy

MVP motion scope only: error reveal, success fade/slide, button spinner,
conditional field show/hide transition, preset popup open/close. **No GSAP
dependency for core form submit** — this is repeated emphatically throughout
the spec and is a hard MVP constraint, distinct from the rest of this plugin
where GSAP is already used for animation effects. Respect
`prefers-reduced-motion`; validation clarity must never depend on animation.

**Multi-Step Forms' step-change transition (fade/slide/fade-slide, per-step
selectable) is a pure CSS `transform`/`opacity` transition** — see the
"Step-change animation" entry under
[Multi-Step Forms](#multi-step-forms--shipped-2026-07-19-free-plugin-not-pro-gated-in-code)
above. It briefly used GSAP (2026-07-20, at the user's request) as a
deliberate scoped exception, then was rebuilt CSS-only the same day (also
user-requested, after a residual visual issue) — so the "no GSAP" rule now
holds without exception across the entire Form Builder, including this
transition.

### Milestone order (SSR §33 — authoritative; supersedes the older PRD's
v1.4 sprint reprioritization, which grouped things slightly differently)

Implement and get one milestone reviewed before starting the next; do not
build the whole feature in one pass.

1. **Atomic skeleton** — register `e-aae-a-form`, `-form-field`,
   `-form-submit`; add default children (Name/Email/Message/Submit); render
   basic form; no submit logic yet.
2. **Fields control** — `aae-form-fields` list control; add/reorder/
   duplicate/delete; edit field settings.
3. **Preset popup** — preset registry; popup UI; apply subtree; regenerate
   `form_key` on apply.
4. **Identity and schema sync** — generate `form_key`; regenerate on
   duplicate/paste/import; schema walker; versioning.
5. **REST submit runtime** — frontend submit intercept; token fetch; REST
   submit; UI states (loading/success/error/rate-limited/offline).
6. **Submission DB** — create the six `aae_*` tables; save submission +
   values.
7. **Email action** — admin email; auto reply; smart tags; test email.
8. **Bot Shield** — honeypot; min submit time; token replay prevention;
   rate limit.
9. **Dashboard and health check** — submissions UI; single view; Form
   Health Check.
10. **Basic webhook and action logs** — webhook action; action jobs; logs.

**Note on ordering vs. the older PRD:** the root-level PRD's v1.4 addendum
argues for moving Bot Shield earlier (position 2, right after the skeleton)
because security should precede UI polish. The SSR doc — newer, and written
explicitly as the implementation milestone list for Claude — puts Bot Shield
at position 8, after fields/presets/identity/REST/DB/email are already
built. Follow the **SSR numbering above** since it's the more recent,
implementation-specific source, but build the REST submit endpoint (M5) and
the token/nonce/honeypot checks it depends on together — don't ship an
insecure REST endpoint in M5 and defer all security to M8. At minimum, single-
use tokens + nonce verification belong in M5; rate-limit/honeypot escalation
can wait for M8.

**Pro (separate track, after M10, per Free vs. Pro split above):** advanced
field types, Conditional Display Engine, Multi-Step Forms
(`e-aae-a-form-step`), Calculator/Quote, abandonment tracking/partial save,
Analytics, AI Copilot, HTML Email Template Builder, advanced Bot Shield
(Turnstile/reCAPTCHA v3, disposable-email/keyword/country blocking).

### Advanced Field Types — Batch 1: Date/Time/Range/Rating (shipped 2026-07-20)

First slice of the Pro "advanced field types" list — split into batches by
risk rather than shipped as one large change (Country followed in Batch 2;
Signature/Repeater/HTML/
Calculation/Address/Country remain unbuilt). Two different implementation
shapes, chosen per the same free/Pro registry constraint documented under
[Multi-Step Forms](#multi-step-forms--shipped-2026-07-19-free-plugin-not-pro-gated-in-code):

- **Date, Time** are new `type` enum values on the EXISTING
  `AAE_A_Form_Input` widget, added entirely from Pro
  (`animation-addons-for-elementor-pro/inc/AtomicV4/FormFields/Schema.php`)
  via a filter hook the free widget already exposed and documented for this
  exact purpose (`aae_form/input_types` — its own docblock said "Pro adds
  date/time here" before any Pro code used it). No new widget class, no new
  props, no JS bundle — one `add_filter` call. Registered in
  `inc/AtomicV4/Bootstrap.php` alongside the other AtomicV4 modules.
- **Rating and Range are each a genuinely new element type**
  (`e-aae-a-form-rating`, `e-aae-a-form-range`), so — same reasoning as
  `e-aae-a-form-step`/`-next`/`-prev` — both live in the FREE plugin
  unconditionally, with `is_pro => true` in `class-atomic.php`'s dashboard
  metadata marking them premium-tier (upsell badge only, not a functional
  gate; new optional widgets default to inactive until toggled on in the
  Atomic Widgets dashboard, same as any other non-seeded widget).
  - **Rating** (`inc/AtomicWidgets/Widgets/Form/class-aae-a-form-rating.php`):
    the real control is a plain `<input type="number">` (min 0, max = star
    count, required/error_message all work exactly like any other number
    field to Validator.php and Schema_Walker), progressively enhanced by
    `lib/rating.js` (mirrors `lib/multi-select.js`'s pattern) into a
    clickable star row that mirrors clicks onto the hidden input's value and
    fires `change` — so the rest of the form runtime never needs
    special-case Rating logic. Clicking the currently-set star again clears
    the rating (toggle off). CSS in `form.scss` (`.aae-a-form-rating-*`); no
    framework, no GSAP.
  - **Range** (`class-aae-a-form-range.php`) — originally shipped as a
    THIRD Pro `type` value on the Input widget (like Date/Time), then split
    into its own widget the same day after the user asked to set the
    slider's own colour, independently, from the Style panel. Root problem:
    `accent-color` — the one CSS property that actually recolors a native
    range's track/thumb consistently across browsers — has **no
    equivalent key in Elementor's atomic Style-panel schema at all**
    (confirmed by listing every file in
    `elementor/modules/atomic-widgets/controls/types/` — there is also no
    generic "Color" Content-tab control to fall back to; atomic widgets
    only expose color pickers through `Style_Definition`/`Color_Prop_Type`,
    i.e. the Style tab). Solution: Range gets its own `background` prop on
    its own base style (Style tab → Background Color, same mechanism
    Select's background uses), and `lib/range.js` bridges that to
    `accent-color` by reading the rendered input's own **computed**
    `background-color` at init and copying it onto `input.style.accentColor`
    — a live runtime bridge, not a build-time one (mirrors
    `lib/multi-select.js`'s `applyStyle()`, which does the identical
    computed-style-copy trick for the multi-select trigger). Defaults to
    `#69727D` (the same neutral gray Checkbox's `:checked` state uses), not
    transparent — transparent would make the accent invisible until a
    builder explicitly paints a colour, which reads as broken rather than
    "using the default". Because Range moved to its own widget, Pro's
    `FormFields` module shrank back down to Date/Time only — `Controls.php`
    and `Renderer.php` (which existed only to splice a `step` attribute onto
    the shared Input widget) were deleted entirely; `step` is now a plain
    prop directly on the Range widget itself, no splicing needed.
- `Validator.php` gained `date`/`time` format/range checks inside
  `check_format()` (dispatched by the Input widget's `type` string — works
  regardless of which plugin registered that type) plus one new filter,
  `aae_form/validator/check_format`, for any FUTURE type this switch
  doesn't handle. `rating` and `range` are each their OWN top-level `case`
  in `Validator::validate()`'s main switch instead (they're separate field
  TYPES from `Schema_Walker::FIELD_TYPES`, not Input `type` values, so they
  never reach `check_format()` at all) — `range` reuses the same
  `check_range()` helper the input family's own min/max check uses, and
  never fires a required error (a native range always posts a value).
  `Schema_Walker::FIELD_TYPES` gained `e-aae-a-form-rating` → `rating` and
  `e-aae-a-form-range` → `range` mappings, each with a matching case in
  `build_field()` — Rating's carries `max` into the schema as the star-count
  ceiling, Range's carries `min`/`max` (its `step` is display-only, not a
  submission-security concern, so it isn't in the schema at all).
- New preset: `presets/advanced-fields.json` — Date, Time, Range, Rating,
  Submit, plus the required Field Error / Success / Error message widgets
  (same "every preset needs these three" pattern as `all-fields.json`).
  Deliberately a NEW preset rather than a retrofit of `all-fields.json` (
  which would have required regenerating the derived
  `all-fields-columns.json` too, per the [Form presets](#form-presets)
  note that the columns version is script-generated, not hand-edited).
- **Verified end-to-end** via a WP-CLI fixture (`make-form-advfields-page.php`,
  mirrors `make-form-allfields-page.php`) + Playwright
  (`verify-form-advfields.mjs`, `E:\Local Testing\`): all four field types
  render with correct attributes (native `date`/`time`/`range` inputs, 5
  painted stars for Rating's default max), required-field errors fire
  correctly (range never fires one — a native range input always has a
  value), star clicks mirror to the real input and clear its error, and a
  full REST submit reaches `form-state-success` — proving the whole
  pipeline (Schema_Walker → Validator → Rest.php) accepts all four new
  types.
- **Gotcha — a WP-CLI fixture builder using `Document::save()` alone left
  the page rendering as plain `post_content` (wpautop-wrapped `<p>`/`<br>`,
  no `<form>`/div-block wrappers at all), even though `_elementor_data` and
  the schema-sync DB row were both correct.** Root cause: a freshly
  `wp_insert_post()`-created plain `page` has no `_elementor_edit_mode` meta
  yet, and `Document::save()` doesn't set it — so WordPress never hands the
  page to Elementor's frontend renderer, no matter how correct the saved
  element tree is. This affected the EXISTING `make-form-allfields-page.php`
  fixture too (not something Batch 1 introduced) — it had simply never been
  re-run since being written, so the bug was latent. Fixed in both scripts
  by explicitly `update_post_meta( $post_id, '_elementor_edit_mode',
  'builder' )` BEFORE calling `$document->save()` (mirrors
  `make-host-page.php`, which writes `_elementor_data` directly and always
  set this meta itself — the one fixture-builder pattern in this codebase
  that never hit the bug). Diagnose this class of "children render but the
  container doesn't, and there's no PHP error anywhere" failure by checking
  for a literal `<form`/`<div class="e-div-block"` tag in the raw response
  HTML, not just `data-element_type` attribute counts — Elementor's own
  `render_content` filter still fires per-widget even when the parent
  document isn't being rendered as a document at all, which is what made
  the child widgets appear to "work" while the root silently didn't.
- Bot Shield's minimum-submit-time default (3s) will reject a same-request
  fixture test that fills every field and submits in well under a second —
  this is Bot Shield doing its job, not a bug; any new form-submit
  Playwright test needs a `waitForTimeout` of at least that long before
  clicking Submit (see `verify-form-advfields.mjs`).
- **Bug found + fixed same day (2026-07-20), reported live via screenshot:
  the Rating field's required-error message rendered INLINE next to the
  stars (squeezing Submit onto the same line) instead of on its own line
  below.** Root cause, two independent gaps: (1) `errorAnchor()` in
  `form.js` didn't know about the Rating wrapper — for every other
  enhanced-control field (multi-select, checkbox row, radio group) it walks
  up to the wrapper via `.closest(...)` before inserting the error, but
  Rating's hidden `<input>` fell through to the default case, so
  `insertAdjacentElement('afterend', el)` inserted the error INSIDE
  `.aae-a-form-rating` (next to the visible star row) instead of as a
  sibling of the wrapper — breaking the `:where(.aae-form-field-error) {
  flex-basis: 100% }` row-break, since that rule only forces a line break
  for direct flex children of the `<form>`, not something nested one level
  deeper. Fixed by adding `control.closest('.aae-a-form-rating')` to the
  same lookup chain. (2) Separately, `AAE_A_Form_Rating::define_base_styles()`
  never set `width: 100%` (unlike Input/Select/Textarea, which all do) — so
  the wrapper shrank to its star row's own width, leaving room for Submit to
  tuck in beside it even before the error-anchor fix. Both were required;
  fixing only one still left a layout bug. Verify this class of bug by
  checking computed `getBoundingClientRect()` Y-positions of the field,
  its error, and the next control — not just that the error text exists
  somewhere in the DOM.

### Date / Time fields get a real calendar — flatpickr (PRO, shipped 2026-09-10)

`animation-addons-for-elementor-pro/inc/AtomicV4/FormDatepicker/` (Assets +
Renderer, the FormValidation shape) + `pro/src/modules/atomic-v4/form-datepicker.{js,css}`
+ `pro/assets/lib/flatpickr-l10n/` (65 locale files). No Schema, no Controls:
it enhances the Input widget's existing `date`/`time` types and reads its
`min`/`max`/`placeholder`. **The library is Elementor core's own flatpickr
4.6.13** — `elementor/includes/frontend.php:388/509` register handle
`flatpickr` (script + style) for the editor's `Date_Time` control, and Elementor
Pro's form date field depends on the same handle — so this costs an Elementor
site zero bytes and never puts a second calendar on a page.
`Assets::ensure_flatpickr_registered()` re-registers the same file from
`ELEMENTOR_ASSETS_URL` if the handle is ever missing, because a dependency on an
unregistered handle does not warn — WordPress silently skips printing OUR script.

**The server contract did not move, and that is the whole design.** flatpickr
runs in `altInput` mode: the REAL input keeps its `name` and keeps posting
`Y-m-d` / `H:i` (it becomes `type=hidden`), and a visible twin shows the site's
`date_format`, localised. `Validator.php:378/386`, `Schema_Walker`, storage and
email are untouched; a page without Pro, or with JS off, falls back to the
browser's native picker and posts the identical value. Verified: the stored row
is `2026-09-15` / `14:30` whichever way it was entered.

Five things the free runtime and flatpickr disagree about, each fixed on the
Pro side unless noted:

1. **Focus.** `focusFirstInvalid()` focuses the control it validated — the
   hidden original — which does nothing, silently. Free form.js gained ONE
   neutral filter, `aae_form/focus_target` (control, form), and the Pro runtime
   answers with the twin. With nothing hooked the control itself is used.
2. **Error placement.** `showFieldError()` inserts AFTER the control; flatpickr
   puts the twin after the original, so the message would land *between* them —
   above the visible field. The runtime moves the original behind the twin once
   (`[twin][hidden original]`), and the message falls where it does for every
   other field. No wrapper element, so the form's flex row-break still applies.
3. **Invalid state.** `.aae-form-invalid` / `aria-invalid` / `aria-describedby`
   are set on the original; a MutationObserver mirrors them onto the twin so the
   red border paints on what the visitor sees.
4. **`<label for>`.** Still names the hidden original, and activating it focuses
   nothing. Labels are resolved BEFORE flatpickr rewrites the type (a hidden
   input is not labelable, `input.labels` comes back empty afterwards) and a
   click on them focuses the twin + opens the picker. `id` is deliberately NOT
   moved to the twin: Conditional Display looks a field's label up by `el.id`
   (`form-conditions.js:157`) and would stop hiding the label with the field.
5. **Reset.** `form.reset()` (the success path, and the Reset button) empties
   the original but not flatpickr's selection; a `reset` listener calls
   `fp.clear(false)` on every instance, or yesterday's date stays on screen
   over an empty value.

**Editor is a different mode, on purpose.** No `altInput`: the original carries
`data-id`, which is how the canvas selects the widget, so it stays the visible
element and flatpickr just formats it (display format — nothing submits there).
Renderer's PHP filter never runs in the canvas (Twig-in-JS), so the runtime also
matches on `type` and Assets blanket-enqueues on `elementor/preview/enqueue_scripts`.
Elementor re-renders a widget on ANY setting change, replacing the node, so the
editor path re-scans on a 1 s tick (form.js's multi-step cadence) and
**destroys instances whose input has left the document** — flatpickr appends its
calendar to `<body>`, so without the sweep every setting change leaves one more
calendar behind. Measured: count stays at 2 across a `$e` settings write.

**Skin, not settings.** `form-datepicker.css` scopes to
`.flatpickr-calendar.aae-fp` (added in `onReady`, so Elementor Pro's own date
field keeps stock flatpickr) and is all custom properties. The runtime fills
them from computed style on every open: text/font/radius/border from the twin,
background from the first solid one of twin → form → parent, and the
selected-day accent from the **submit button's background** — the one element a
builder always paints in the form's primary colour. A dark form gets a dark
calendar with no panel control for it.

**Config goes out through `wp_add_inline_script` + `wp_json_encode`, NOT
`wp_localize_script`** — that one casts every scalar to a string, so `firstDay`
arrived as `"1"`, `Number.isInteger()` said no, and the week started on Sunday
with nothing in the console. Caught by the suite; the runtime also coerces
(`parseInt`, `'1' === time24`) so a stringified config still works.

**Locale.** Elementor ships no `l10n/` (its date field is English everywhere).
`Assets::locale_file()` maps `determine_locale()` to a flatpickr file with an
alias table for the codes that are not ISO (`ca→cat`, `el→gr`, `vi→vn`,
`kk→kz`, `uz→uz_latn`, `de-at→at`, `zh-hk→zh-tw`, `sr-rs→sr-cyr`) and checks
the disk, so a bad guess degrades to English rather than a 404 in the dependency
chain. The files register under keys that differ from their names
(`ar-dz.js` → `l10ns.ar`, `zh-tw.js` → `l10ns.zh_tw`), so the runtime tries the
spellings and then "whichever non-default key exists" — only one file is ever
loaded. `Assets::to_flatpickr_format()` translates the PHP `date_format`
(flatpickr borrowed PHP's letters: `g→h`, `a/A→K`, `s→S`, `jS→J`) and falls back
to `F j, Y` / `h:i K` for anything it cannot render (timezone tokens, a
backslash-escaped letter — flatpickr has no escape). 16 mapping cases + 15
locales are asserted in the scratch probe that shipped with it.

Tests: `E:\Local Testing\verify-form-datepicker.mjs` (32 — the whole list
above, on the live page, ending in the stored row and the post-reset twin) and
`verify-form-datepicker-editor.mjs` (10 — the editor mode and the sweep).
Fixture `make-form-datepicker-page.php` (`cleanup` arg removes it),
`read-submission-values.php <form_key>`. **Playwright cannot `fill()` the
twin** — it is readonly; drive the value with `input._flatpickr.setDate(v, true,
fmt)`. The older `verify-form-advfields.mjs` still does `page.fill('#aae-adv-date', …)`
and will need the same change when it is next run against a Pro-licensed site.

### Advanced Field Types — Batch 2 started: Country (shipped 2026-07-20)

**Country** (`e-aae-a-form-country`,
`inc/AtomicWidgets/Widgets/Form/class-aae-a-form-country.php`) — a
single-value sibling of the Select widget: same "value|Label|selected"
options format, same base styles/twig mechanics, but the `options` prop
**defaults to the full built-in ISO 3166-1 list** (239 entries,
`inc/Forms/Countries.php` — translatable names, `aae_form/countries`
filter), values submit as ISO alpha-2 codes, and the `<select>` carries
`autocomplete="country-name"`. No JS bundle (`has_script: false` — native
select). Free plugin + `is_pro => true` badge, same reasoning as
Rating/Range. Priority countries = builder reorders/prunes the pre-filled
options textarea; `|selected` pre-picks one.

- **Why the list is a prop DEFAULT, not render-time PHP context:** atomic
  twigs also render client-side in the editor preview
  (`Has_Template::get_initial_config` ships `twig_templates`), where only
  settings + prop defaults exist — injecting extra context in a `render()`
  override would leave the editor's select empty. Defaults flow through
  both pipelines.
- **Schema/Validator:** `Schema_Walker::FIELD_TYPES` maps to its own
  `country` type whose `build_field()` case falls back to
  `Countries::options_string()` when the prop is untouched — so the schema
  snapshot always carries the full whitelist. `Validator::validate()` adds
  `case 'country':` as a bare fallthrough into `case 'select':` (identical
  required + options-whitelist mechanics, `multiple` absent → false).
- Verified end-to-end (`E:\Local Testing\verify-form-country.mjs` +
  `make-form-country-page.php` + `enable-form-country-widget.php`):
  inventory (240 options incl. placeholder, autocomplete attr, BD label),
  required error with per-field message, **tampered DOM-injected option →
  server 422 whitelist rejection mapped back onto the field**, then valid
  BD → success.

**Address (shipped same day) is a PRESET, not a widget** —
`presets/address.json`: Street / Apartment(optional) / City / State(optional)
/ Postal + the Country widget + Submit + the three message parts. Deliberate
call: an "Address field" has no server-side semantics of its own (it's five
plain text values), so a composite widget would only have re-implemented
Label+Input layout while LOSING per-part styling, reordering, and
conditional-display support. The one thing genuinely missing was native
autofill, so that was added to the shared Input widget instead:

- **New `autocomplete` prop on `e-aae-a-form-input`** (Content → "Autofill",
  `Select_Control`) with a curated token list —
  `AAE_A_Form_Input::autocomplete_options()`: name/given-name/family-name,
  email, tel, url, organization, street-address, address-line1/2,
  address-level2 (City), address-level1 (State), postal-code, country-name,
  off. `''` = browser default → attribute not rendered at all. Enum values
  come from `array_column(autocomplete_options(), 'value')` so control and
  prop can't drift. **Display-only — deliberately NOT in the schema
  snapshot** (same reasoning as Range's `step`: no submission-security
  meaning). Benefits every form, not just Address.
- Verified: `E:\Local Testing\verify-form-address.mjs` +
  `make-form-address-page.php` — all 6 autocomplete tokens land on the
  rendered fields, required errors fire on exactly the 4 required parts
  (line2/state stay optional), full fill + BD → success. Regression
  (allfields/country/regex) re-run green after the Input change.
- **Test-writing note:** the schema stores an input field's SUBTYPE
  (`text`, `email`, …) as its `type`, NOT the widget-family name `input` —
  an assertion expecting `input*` fails against the correct `text*`.

**Password (shipped 2026-07-20) — a SEPARATE widget, not the Input widget's
`password` type.** `e-aae-a-form-password` + `lib/password.js` (reveal-eye
toggle only; min-length/match validation lives in `form.js`'s
`validateFrontend` next to the other rules). The Input widget keeps its own
`password` type for the legacy/simple case; the new widget is the
privacy-correct one, and the split exists **because storage behavior must be
schema-driven**: deriving "never store this" from an Input's mutable `type`
prop would leave already-stored plaintext behind the moment a builder flips
Text→Password. Props: `min_length`, `match_field` (the partner field's
`_cssid`, set on the *confirm* field), `show_toggle`, `store_mode`,
`mismatch_message`. Twig wraps the input in a `.aae-a-form-password` div
that carries the base style, so the eye button sits INSIDE the field box —
which also means `errorAnchor()` in form.js needed the wrapper added to its
`.closest()` chain (same bug class as Rating's, same day).

- **Redaction is central and unconditional.** `store_mode` has NO `plain`
  value by design: `never` (default) records `********`, `hash` stores a
  `wp_hash_password()` digest. `Validator::redact_passwords()` runs in
  `Rest.php` **before** `submission_validated`/storage/the action queue/CSV,
  so no downstream consumer can see a readable password. Note the Validator
  case deliberately does NOT `sanitize_text_field()` the value (it would
  strip legal password characters) — safe because the value is never
  rendered as HTML, only discarded or hashed. Confirm-match uses
  `hash_equals`.
- **Create User action (PRO, `inc/AtomicV4/FormUser/`)** — turns a signup
  submission into a real WP account. Free ships ONE new seam:
  `aae_form/submission_raw`, fired in `Rest.php` immediately BEFORE
  redaction, synchronously (the raw credential must never reach the async
  job queue, which persists its payload). Pro's `Engine` hooks it;
  `Fields.php` maps payload keys onto user fields by **alias**
  (`fname`/`f_name`/`firstname`, `lname`/`l_name`/`lastname`,
  `user_name`/`username`, `email`/`user_email`/`mail`, …). Config is a
  `create_user` block in `actions_json`, edited in the Actions dialog's new
  **Create User** tab, which shows live ✓/! readiness rows naming the exact
  field keys this form has/needs. Safety: role is re-checked against
  `ALLOWED_ROLES` server-side (subscriber/customer only — an edited
  `actions_json` can never mint an admin); an email that already exists is
  SKIPPED, never updated; every failure is caught and logged so a
  submission is never lost.
- **Alias matching is exact-then-suffix, never substring.** Exact normalised
  match first (`email`), then a suffix match so real-world prefixed keys
  (`aae-signup-email`, `billing_email`) resolve — anchored to the END
  specifically so `email_consent` can never be mistaken for the address.
  The same two-pass logic is mirrored in the editor dialog's
  `matchedAlias()`; change one, change both.
- **Gotcha found while testing: `AAE_A_Form_Input` has NO `name` prop** (only
  Select/Country do), yet its twig and `Schema_Walker` both read one. Setting
  `name` on an Input in a preset/fixture is silently dropped at render while
  the schema still records it → the posted key can never match its own
  schema (422 on every submit). Use `_cssid` to control an Input's field key.
- **`presets/signup.json` ("User Registration") is the registration preset** —
  Name / Username (optional) / Email / Password / Confirm, and it ships with
  `create_user` ALREADY ENABLED in its `actions_json` (plus admin email), so
  applying it gives a working registration form with no dialog trip. Its
  field `_cssid`s are deliberately named for the aliases (`name`,
  `user_name`, `email`, `password`, `password_confirm`) — a preset whose keys
  don't match the aliases would apply cleanly and then silently fail to
  create users. Username blank → login derives from the email's local part;
  filled → used verbatim. (`autocomplete` gained a `username` token for it.)
- Verified: `verify-form-password.mjs` (25 checks) + `make-form-signup-page.php`
  — reveal toggle, both frontend blocks with zero network requests, error
  placement below the wrapper, `********` read straight out of
  `aae_submission_values`, the created account's password actually
  authenticating via `wp_check_password`, a duplicate-email re-submit proving
  the existing user is untouched, and BOTH username paths (blank → email
  local part, filled → verbatim).

**GOTCHA — retry-after-failure got 403 `too_fast`, a general form.js bug
this test exposed (fixed 2026-07-20).** The server's minimum-submit-time
check measures from TOKEN ISSUE (`Rest.php`), and form.js's
interaction-prefetch listeners were `{ once: true }` — after the first
submit consumed the token, nothing re-armed them, so a retry's token was
fetched at click time (age ~0s) and Bot Shield blocked an honest retry.
Re-arming the listeners alone is NOT enough: the 422 path auto-focuses the
invalid field (`focusFirstInvalid`) BEFORE the re-arm runs, so a
re-armed `focusin` never fires (focusing an already-focused element is a
no-op). Fix in form.js: on ANY failed submit (non-ok response or catch),
`prefetch()` a fresh token IMMEDIATELY — its age then measures the real
time the visitor spends fixing input. Success path only re-arms the
interaction listeners (covers the success-reset → fill-again flow without
fetching a token nobody may use). Diagnose this class of block via the
spam log: `wp eval` on `wp_aae_action_logs` shows `bot_shield | blocked |
too_fast` with timestamps (the `wp db query` CLI path is broken on this
Local install — no mysql binary in PATH).

### Range Group — composite labelled slider (shipped 2026-08-19)

`e-aae-a-form-range-group`: the "Total area to be cleaned: **250 Sq.**" row —
caption, live readout and slider. Built the composite way
(`.claude/skills/aae-v4-complex-widget`), so it is a CONTAINER
(`Atomic_Element_Base` + `Has_Element_Template`, `is_container`) whose twig is
a shell plus `{{ children_placeholder }}`, and whose three default children are
real, separately-selectable elements:

| child | type | why |
|---|---|---|
| caption | core `e-heading` (`h6`) | already has a full Style/typography panel and inline editing; `h6` so a field caption doesn't outrank real page headings |
| readout | `e-aae-a-form-range-value` (NEW leaf) | needs a durable runtime hook — see below |
| slider | `e-aae-a-form-range` (EXISTING) | reused whole, so submission behaviour is unchanged |

- **The readout had to be its own element type.** Seeding a core Paragraph and
  finding it by a class means putting that class in the `classes` prop — which
  the panel reports as "Some classes are missing" and whose ✕ *unapplies* it
  (see [Never put a functional hook class in the `classes` prop](#never-put-a-functional-hook-class-in-the-classes-prop)).
  One click would have broken the readout. Its own type means its own twig, so
  `data-aae-range-value` is rendered markup nothing in the panel can strip. It
  renders a real `<output>` (the semantic element for a value computed from
  other controls), so updates are announced without an aria-live hack.
- **Reusing the Range widget for the slider is what keeps the backend
  untouched.** `Schema_Walker::FIELD_TYPES` still sees `e-aae-a-form-range`,
  Validator.php still re-checks min/max server-side, no new field type, no new
  case. The group itself is NOT a field — an earlier draft mapped
  `e-aae-a-form-range-group => 'range'`, which was wrong the moment the slider
  became a child.
- **No wrapper element for the caption row.** The group is `flex-wrap: wrap` +
  `justify-content: space-between` and the slider's own base style is
  `width: 100%`, so the slider wraps to line two and the caption/readout land at
  the two ends of line one — the same mechanism the Form widget already uses for
  label+field pairs. One fewer node in the Structure panel than a header
  flexbox, and zero external CSS for the layout.
- **The caption becomes the field's schema label.** A Range Group's caption is a
  heading CHILD, not a Label widget pointing at the field's `_cssid`, so
  `build()`'s `$labels` map can never resolve it. `collect()` threads a
  `$group_label` down the recursion (exactly like `$current_step`), read with
  the same recursive `first_label_text()` the Submit button uses — so a caption
  nested inside a flexbox still resolves, and an explicit Label widget still
  wins. Without it, emails and the submissions table show the bare field key.
- **Its own JS/CSS bundle** (`assets/js/form-range-group.js`,
  `assets/scss/form-range-group.scss` → `form-range-group.{js,css}`), NOT
  form.js/form.css: a slider with a live readout is a perfectly good page
  element with no `<form>` around it, and `form.js` only ever initialises what
  it finds inside `.aae-a-form`. The shared logic lives in `lib/range.js`
  (`syncRangeGroup()` / `applyAccentColor()`), imported by both entry points, so
  the in-form and standalone paths cannot drift.
- **The input listener is DELEGATED to the group root**, not bound to the
  slider. In the editor, changing any setting on the slider re-renders that
  child and replaces the very node a direct listener would sit on; the root
  survives its children re-rendering, so delegation keeps the readout live with
  no polling, observer or re-init (compare Nav's editor reconciler, which needs
  all three for state the DOM doesn't carry).
- Everything the runtime keys on is a rendered data-attribute
  (`data-aae-range-group` / `-value` / `data-aae-range`), never a class —
  edit-mode strips base and custom classes off atomic elements (gotcha §3), so
  attribute hooks are what make one code path correct in both modes.
- Verified against the real install (WP-bootstrapped, `php.exe` from Local's
  `lightning-services` with `-d extension=mysqli` and `DB_HOST` overridden to
  `localhost:<site mysql port>` BEFORE `wp-load.php`): 44 checks on
  registration/composition/base-style-key validity/the walker's label bridge,
  10 more rendering the whole tree through `create_element_instance()` +
  `print_element()` and asserting on the delivered HTML, plus the twig rendered
  through Elementor's own vendored Twig for escaping and the `'0'`-is-empty
  Twig trap.

> **Migration note:** this element started life (same day) as a single leaf
> WIDGET with `label`/`min`/`max` props. Moving to a container changed its
> `elType` from `widget` to `e-aae-a-form-range-group`, so any instance placed
> before the rework must be deleted and re-dropped — an elType change is not
> backwards compatible, and there were no shipped instances to migrate.

### Hide Form After Success (shipped 2026-07-20)

Two props on `e-aae-a-form`, next to the existing "Reset After Success":
`success_hide_form` (Switch) + `success_hide_delay` (Number, seconds; 0 =
hide immediately). Rendered as `data-aae-form-hide-on-success` /
`data-aae-form-hide-delay`; runtime is `scheduleSuccessHide()` in `form.js`,
called next to `scheduleSuccessReset()` on a successful submit.

- **Hiding the `<form>` itself is wrong** — the authored success/error
  message widgets are its CHILDREN, so hiding the form takes the message
  with it and the visitor sees nothing. Instead every DIRECT child EXCEPT
  the status-message containers gets `.aae-form-body-hidden`; the message
  keeps its authored styling and position.
- **The CSS rule needs `.elementor` on the selector** — atomic base styles
  compile as `.elementor .e-<widget>-base { display: … }` (0,2,0), so a bare
  `.aae-form-body-hidden` (0,1,0) loses to them and nothing hides. Same trap
  as `e-aae-a-form-step` (see [Common breakage points](#common-breakage-points)).
- **Hide and Reset are independent and must cooperate**: the reset path calls
  `showFormBody()` so a form with BOTH settings comes back instead of
  resetting into an empty box, and a real Reset/Clear click cancels a pending
  hide timer. Verified as its own case.
- **GOTCHA — `dataset.elementType` does NOT read `data-element_type`.** The
  attribute has an UNDERSCORE, so `dataset` (which maps `data-element-type`,
  hyphen) always returns undefined; `getAttribute('data-element_type')` is
  the only correct read. This silently made every child look like a
  non-message element, so the success message got hidden along with the
  fields — caught only because the test asserted the message stays VISIBLE
  (computed style), not merely that the fields disappeared.
- Verified: `verify-form-success-hide.mjs` + `set-form-success-hide.php` —
  four cases: delayed hide (message still visible), immediate hide (delay 0),
  hide-then-reset-restores, and switch-off leaves the default behaviour
  unchanged.

### Conditional Display Engine (PRO — shipped 2026-07-19)

Lives in `animation-addons-for-elementor-pro/inc/AtomicV4/FormConditions/`
(FlexboxChildHover module pattern). Free ships ONLY neutral plumbing:

- **JS hook registry** — free `form.js` exposes `window.AAEFormHooks`
  (WP-style addAction/addFilter; `aae_form/init` fires per form, late
  registrations replay). Pro runtime
  (`src/modules/atomic-v4/form-conditions.js`, handle
  `aae-pro-form-conditions`, depends on `aae-a-form-js`) binds there.
  Free validation/collect skip anything under `[data-aae-cond-hidden]`.
- **PHP filters (free)** — `aae_form/schema_walker/field` (per-field extras),
  `aae_form/schema_walker/schema` (whole schema + raw tree — used to attach
  ancestor row conditions to inner fields as `conditions_parents`),
  `aae_form/validator/skip_field` (skipped = not validated, not stored).
- **Config delivery** — field/content WIDGETS get `data-aae-cond` spliced
  into their first tag via `elementor/widget/render_content`;
  flexbox/div-block CONTAINERS can't (elements, not widgets) so their
  configs ride `window.AAE_FORM_COND` keyed by `data-id` (collected at
  `before_render`, printed at `wp_footer` prio 5). Runtime enqueued only
  when something actually carries conditions.
- **Rule semantics live in THREE mirrored places** — PHP `Engine.php`,
  runtime `form-conditions.js`, dialog `FormConditionsControl.jsx`
  (free editor-bridge, dormant without pro — Integrations-tab pattern;
  PHP control stub type `aae-form-conditions`). Operators: equals /
  not_equals / empty / not_empty / contains / greater_than / less_than;
  logic all/any; action show/hide. Change one → change all three.
- Editor canvas never hides conditioned elements (styling access); reveal
  animation class `aae-cond-reveal` lives in free `form.scss` behind
  `prefers-reduced-motion`.

### Calculation field — shipped 2026-07-20 (free plugin, `is_pro` badge only)

`e-aae-a-form-calculation`: a read-only field whose value is computed from
OTHER fields by a builder-authored formula (`round(({package} *
{quantity} + {support}) * 1.15, 2)`). Same free-plugin/pro-badge
arrangement as Rating/Range/Country/Password — the element type must be
registered from the free plugin (Elementor's atomic registry has no
outside-registration path), `is_pro => true` is marketing only.

**The security model is the whole point.** The posted value is
DISCARDED: `Validator::validate()`'s `case 'calculation'` recomputes the
total from the other posted values using the formula in the ACTIVE SCHEMA
SNAPSHOT, so editing the hidden input in DevTools changes nothing about
what gets stored or emailed. Verified end-to-end (a submit with the input
rewritten to `1.00` stored the correct `2298.85`).

- **Two mirrored evaluators, and they MUST agree**: `inc/Forms/Formula.php`
  and `Widgets/Form/assets/js/lib/calculation.js`. Hand-written tokenizer +
  shunting-yard, **never `eval()`** (a formula is untrusted input that runs
  server-side on every submit). Supported: numbers, `{field_key}`, `+ - *
  / %`, unary minus, parens, and `round/floor/ceil/abs/min/max`. Anything
  else fails to parse → null → nothing stored (never an error: a builder's
  typo must not block a submission the visitor can't fix). Division by zero
  returns null on BOTH sides (not Infinity). `round()` is half-away-from-zero
  on both — JS routes through a string exponent shift (`roundHalfUp`) because
  `Math.round(-2.5)` is `-2` while PHP's is `-3`, and `1.005` drifts in
  binary.
  - **Parity is regression-tested**: 56 cases (incl. `round(1.005,2)`,
    `round(-2.5)`, `0.1+0.2`, `-10 % 3`, div-by-zero, every syntax error
    shape) run through both implementations and compared —
    `scratchpad/formula-{cases.json,php.php,js.mjs}` pattern. Re-run it
    after ANY change to either evaluator.
- **Empty-form placeholder is a JS-only concern**: an untouched form would
  total 0 and read as a real quote of "$0.00", so `syncCalculations()` holds
  the `empty_text` placeholder until at least one REFERENCED field is
  non-empty. The server has no equivalent case (it only computes at submit
  time). A preset whose first select option is a real value therefore looks
  "already filled" — give such selects a `placeholder` so a genuine empty
  state exists (quote-calculator.json does).
- Value reading (`valuesOf`): unchecked checkbox contributes nothing, a
  checked one contributes ITS OWN value (so `{support}` with value `199`
  works), multi-select sums its picked values, and anything under
  `[data-aae-cond-hidden]` (pro Conditional Display) is skipped — a hidden
  field must not feed a total the visitor can't see.
- Runtime binds ONE delegated `input`/`change` pair on the `<form>` (not
  per-dependency listeners) so it survives fields being added/removed by
  conditional display or a preset apply; `reset` re-syncs on the next tick.
- **Gotcha — Input/Textarea have NO `name` prop** (their submission key IS
  `_cssid`), while Select/Checkbox/Rating/Calculation DO. A formula
  referencing `{quantity}` therefore needs the Input's **ID** set to
  `quantity`, not a `name` setting — a preset that sets `name` on an Input
  silently gets `_cssid` as the real key instead (cost a full e2e debug
  cycle; the panel description for Calculation's Name field says "the key
  this total is saved under" for the same reason).
- **Chained calculations work**: a formula may reference an EARLIER
  calculation field (`{subtotal}` → `{rush_surcharge}` → `{project_total}`).
  Both sides feed each result back into the working value map as they go —
  `Validator.php` writes into `$posted`, `calculation.js` into its `values`
  object — so resolution is strictly DOCUMENT ORDER: a formula can only read
  calculations declared above it, which is also why a circular reference is
  impossible. (Without the feed-back the chain silently produced 0 on the
  server while working in the browser, since the browser reads the previous
  field's rendered DOM value.)
- **Multi-value fields SUM**: `number_of()`/`numberOf()` add up an array, so
  a multi-select's picks total into one number (`{addons}` = 600+900+450).
  **Name normalisation matters here**: a multi-select's DOM name carries the
  PHP array suffix (`addons[]`) but the SCHEMA keys it without one
  (`addons`) — the browser and server would otherwise disagree on the key.
  Both spellings resolve on both sides (`valuesOf()` registers both;
  `Formula::tokenize()` falls back from `{addons[]}` to `addons`). Prefer
  the plain `{addons}` form in presets/docs.
- A multi-select with NOTHING picked leaves its key ABSENT rather than
  reading 0 — otherwise the placeholder check would see a present-but-zero
  value and treat an untouched form as filled.
- Presets (7): `quote-calculator.json` (select-as-price + quantity + priced
  checkbox), `booking-calculator.json` (RANGE slider as quantity, plus a
  second calculation used purely as a slider read-out), `loan-calculator.json`
  (three chained calculations: interest → repayable → monthly),
  `web-project-estimate.json` (the advanced showcase: multi-select summing,
  three priced checkboxes, and a subtotal → percentage-surcharge → total
  chain), plus three INDUSTRY presets:
  `doctor-appointment.json` (3-step multi-step form: patient details →
  appointment → medical info; radio groups, date+time, a NEGATIVE option
  value for a video-call discount wrapped in `max(…, 0)`, multi-file upload,
  consent checkbox, submit inside the last step's nav row),
  `salon-booking.json` (multi-select services + stylist-surcharge select,
  per-guest multiplication, home-visit checkbox, reference-photo upload),
  `hotel-booking.json` (Country widget, check-in/out dates, nights DERIVED
  from those dates via `days_between`, room-type select, rooms RANGE,
  multi-select extras, and a five-calculation chain: nights → room subtotal
  → extras subtotal → taxed total, plus a slider read-out).
  - **Date arithmetic goes through `days_between(a, b)`, never `-`.** Plain
    subtraction still evaluates to 0: `{field}` tokens carry a NUMERIC
    reading and "2026-09-04" has none. `days_between` is the one function
    whose operands are dates — tokens therefore keep a third slot with the
    RAW posted string, and the RPN evaluator runs a parallel `raw` stack so
    date functions can reach it (computed values have no raw form and store
    ''). Hotel's nights field uses it:
    `days_between({check_in}, {check_out})` → 3 for Sep 1 → Sep 4.
    - Returns null (⇒ whole formula uncomputable, nothing stored) when
      either side isn't a real calendar date — including a nonexistent one
      like `2026-02-30`. A BACKWARDS range returns a NEGATIVE number, not
      null; guard with `max(days_between(…), 1)` when a minimum makes sense.
    - Accepts an ISO date with or without a time part (the time is ignored).
    - Both sides count whole days from Y-M-D via the same civil-from-days
      algorithm — deliberately NOT `strtotime`/`Date`, so DST and timezones
      can't shift a night boundary and neither side needs to know the site's
      timezone.
  Fixtures/tests: `verify-industry-presets.mjs` (all three), plus
  `make-form-calc-page.php` +
  `verify-form-calculation.mjs` (tamper case), `make-form-estimate-page.php` +
  `verify-form-estimate.mjs` (multi-select + chain, compares stored values
  against what the page displayed), `read-last-submission.php`,
  `enable-form-calculation-widget.php`.
- **Writing Playwright tests against these long preset forms — two traps
  that both LOOK like product bugs and are not:** (1) a `page.click()` on a
  submit button sitting past the viewport bottom silently no-ops (Playwright
  still reports the click as successful), so dispatch
  `form.requestSubmit()` instead — same code path, no hit-testing; (2) the
  success state is erased ~5s later by Reset After Success, so
  `waitForSelector('.form-state-success')` can miss it entirely — arm a
  MutationObserver latch BEFORE submitting. Also clear Bot Shield's rate
  limiter between submits (`clear-form-rate-limit.php` — transients keyed
  `aae_frl_*`; 5 submits per 5 minutes per visitor+form), or a multi-form
  suite trips it legitimately and it reads as a broken form. Each of these
  cost a full debug cycle chasing a non-existent bug.

### Validation Pro — regex rules (PRO — shipped 2026-07-20)

First slice of Validation Pro. Same free-hooks/pro-engine split as
Conditional Display: free ships two neutral filter points, the regex
engine lives entirely in
`animation-addons-for-elementor-pro/inc/AtomicV4/FormValidation/`
(Schema/Controls/Renderer/Engine/Assets — module registered in
`AtomicV4/Bootstrap.php`).

- **Free plumbing (the only free changes):** PHP filter
  `aae_form/validator/value_error` (Validator.php — runs for input-family +
  textarea AFTER every built-in check passed; return a message string to
  fail) and JS filter `aae_form/validate/value_error` (form.js
  validateFrontend — same contract, only applied when the control's
  built-in checks passed). Both are generic extension points, not
  regex-specific.
- **Props** `aae_regex_pattern` + `aae_regex_message` on
  `e-aae-a-form-input`/`-textarea` (message dep-gated on pattern non-empty);
  panel controls land in the widget's native **Settings** section at filter
  prio 24 — one before Conditional Display (25), so the section reads
  ID → Regex → Conditional Display.
- **Match semantics mirrored in TWO places** — PHP `Engine.php` and runtime
  `src/modules/atomic-v4/form-validation.js` (handle
  `aae-pro-form-validation`, dep `aae-a-form-js`, register-only +
  on-demand enqueue when the Renderer actually splices). Change one →
  change both. Semantics: **partial match** (users anchor with `^ $`),
  pattern accepted bare (`^\d{5}$`) or as `/pattern/flags` (flags
  whitelisted per engine), an **invalid pattern always passes** (never
  blocks a visitor on a builder's typo). Message precedence:
  `regex_message` > field `error_message` > translated default.
- Rule rides the schema snapshot as `regex`/`regex_message` (walker filter
  `aae_form/schema_walker/field`) and the rendered control as
  `data-aae-regex`/`data-aae-regex-message` (first-tag splice, same as
  Conditional Display's Renderer).
- Verified end-to-end: `E:\Local Testing\make-form-regex-page.php` (server:
  schema carries rule, Validator rejects bad value with custom message,
  good value clean) + `verify-form-regex.mjs` (frontend blocks with custom
  message and ZERO network requests; good value → form-state-success).

### Form "Reset After Success" (free — shipped 2026-07-20)

`success_reset_delay` Number prop on `e-aae-a-form` (default **5** seconds,
`0` = keep success state until reload; control in the Content section under
Submission Behavior) → twig `data-aae-form-reset-delay` →
`scheduleSuccessReset()` in form.js: after a successful submit (skipped on
redirect), waits the delay then restores the resting state — success
message/class cleared, field errors cleared, and a multi-step form returns
to its FIRST step (`form.__aaeStepState.current = 0` + `resyncSteps`).
Fields themselves were already cleared by `form.reset()` at success time.
Verified: `E:\Local Testing\verify-form-success-reset.mjs` (multi-step
contact preset — submits on step 2, auto-returns to step 1 with message
cleared).

### Multi-Step Forms — shipped 2026-07-19 (free plugin, not pro-gated in code)

Hard requirements (all live-verified end-to-end on development.local: applied
via a real preset, published, driven on the actual frontend — Next blocked
with 2 field errors on empty required fields, advanced to step 2 once filled,
Previous appeared):

1. **Next only after the current step validates** — advancing to the next
   step MUST run that step's field validation first and block on errors
   (user requirement, non-negotiable). ✅ Confirmed.
2. **A Multi-Step preset must ship with the feature** (user requirement).
   ✅ Two presets: `multi-step-contact.json` (2 steps) and
   `multi-step-lead.json` (3 steps) — see below.
3. Panel copy/UX — the Step widget's Content section labels/describes
   `step_title` clearly (shown in the step-nav progress indicator, not
   inside the step itself).

> **SUPERSEDED — do not carry this rule into new work (noted 2026-09-11).**
> The claim below, that a Pro plugin cannot own an atomic element type, was
> true when `e-aae-a-form-step` was built and is not true now.
> `WCFAddonsPro\AtomicV4\Widgets\Bootstrap` owns twelve slugs from Pro via four
> `aae/atomic/*` filters free exposes, and `e-aae-a-loop-filter-tax` joined
> them. It cost a wrong decision once: read that class's header — including its
> data-loss WARNING — before deciding where a new atomic widget lives. What
> follows is still the correct description of why the FORM STEP is in free.

**Architecture decision (verified via Explore agent before building — see
also `AAE_A_Btn_Pro` precedent, which has since MOVED to Pro):
Elementor's atomic widget registry (`inc/AtomicWidgets/class-atomic.php`'s
`get_available_widgets()`) is 100% free-plugin territory — a Pro plugin
cannot register a brand-new element TYPE from outside it.** So
`e-aae-a-form-step` is a normal FREE-plugin element
(`inc/AtomicWidgets/Widgets/Form/class-aae-a-form-step.php`, container:
`Atomic_Element_Base` + `Has_Element_Template`, unrestricted children like
the parent form) registered in `class-atomic.php` in all three places new
Form children need: the "always-active internal widgets" list (~line 327,
alongside the other form parts), the Widgets-dashboard metadata (`is_pro:
true` — marketing/upsell badge ONLY, exactly like `aae-a-btn-pro`; the code
itself is NOT license-gated), and the class/file registry (`has_script:
false` — step-nav JS rides inside the existing `aae-a-form-js` bundle, not
a separate script).

**Runtime**: `inc/AtomicWidgets/Widgets/Form/assets/js/lib/multi-step.js`
(new module, mirrors `lib/multi-select.js`'s pattern) — `initSteps(form,
validateStep, onBlocked)` toggles `aae-form-step-active` on exactly one
`[data-aae-form-step="true"]` at a time (same class-toggle-reveal trick as
`form-state-{value}`). Runs in the editor preview too (builders need to
see/style every step) — only the Next-button VALIDATION gate is
frontend-only (`validateStep`/`onBlocked` null in `isEditMode()`).
`form.js` reuses its own private `validateFrontend`/`showFieldError`/
`focusFirstInvalid` for this (no duplicated validation logic) —
`controlsOf()` was generalized to accept ANY root element (not just
`form.elements`) so validation can scope to one step's controls via
`querySelectorAll`.

**Next/Previous are REAL atomic widgets (added 2026-07-19), not
runtime-injected DOM buttons** — `e-aae-a-form-next` /
`e-aae-a-form-prev` (`class-aae-a-form-next.php` / `-prev.php`, leaf
`Atomic_Widget_Base`, same free-plugin reasoning as the Step element
above), rendering `<button data-aae-form-step-nav="next"|"prev">`. This
gives builders full Style-tab control (colors, borders, spacing, hover
state) — something a JS-injected `<div>` never had. `e-aae-a-form-step`
seeds a Prev+Next pair (`e-flexbox.aae-form-step-nav-row`) as its
`define_default_children()`, so a fresh Step drops in ready to navigate;
builders can delete/move/restyle them freely.

- **Detection, not injection, is the default path.** `multi-step.js`'s
  `initSteps` scans each step for its OWN `[data-aae-form-step-nav]`
  widgets (`ownNavButtons()`) and delegates clicks to them via one listener
  on the `<form>` (event delegation — covers both author-placed widgets
  present at initial render AND any fallback button appended later).
  `render()` toggles the `hidden` attribute on whichever Prev/Next widgets
  exist per step (Prev hidden on step 0, Next hidden on the last step) —
  `.aae-a-form-next[hidden], .aae-a-form-prev[hidden] { display: none
  !important }` in `form.scss` is required because the widgets' own atomic
  base style sets `display: flex`, which otherwise beats the UA `[hidden]`
  rule (same specificity class of bug as the entry in [Common breakage
  points](#common-breakage-points) — a `!important` here is the deliberate,
  narrow exception).
- **Fallback only when a step has neither widget.** Gated by the
  **PER-STEP "Auto Step Navigation" switch** (`step_nav_auto` prop on
  `e-aae-a-form-step` — moved here 2026-07-20 from the Form widget, so a
  builder doing fully custom navigation on ONE particular step, e.g. a
  review/confirm step, can turn it off there without affecting the rest of
  the wizard) — read via `data-aae-form-step-nav-auto` on the step element
  itself (see `aae-a-form-step.html.twig`). ON (default): a step missing
  both widgets gets `multi-step.js`'s own injected Prev/Next/`N / M` bar
  (`buildFallbackNav()`, appended at the end of that step's content, tagged
  with the same `data-aae-form-step-nav` attrs so the SAME click-delegation
  path handles it — no separate injected-button code path). OFF: no
  fallback ever for that step — un-advanceable without its own widget,
  which is the point.

**GOTCHA #2 — toggling ANY setting on the form (not just the Auto Step
Navigation switch) made the ENTIRE multi-step form vanish in the editor.**
Root cause, confirmed via a diagnostic that flipped `step_nav_auto`
programmatically and inspected the preview iframe DOM: Elementor's editor
repaints a form's `innerHTML` from scratch on ANY settings change to the
form or its children (not just "Apply Preset") — the `<form>` node itself
is reused (so its `data-aae-form-ready`/`data-aae-steps-bound` dataset
survives), but every STEP node inside gets freshly re-rendered with NO
`aae-form-step-active` class. The original `initSteps()` closed over the
OLD step elements and the "already bound" guard (`aaeStepsBound === true`)
made it skip re-running entirely — so the new step nodes sat there
permanently `display:none` (their own base style), nothing ever reapplied
the active class to any of them, and the whole form looked empty. Fix
(`lib/multi-step.js`, rewritten 2026-07-20): step-navigation state
(current index) now lives on `form.__aaeStepState`, not a closure over
stale DOM references, and a new exported `resyncSteps(form)` always
re-queries fresh step nodes and reapplies active/hidden state — cheap and
idempotent, so it's safe to call unconditionally. `form.js`'s existing
editor-only 1-second polling loop (added for the preset-apply gotcha
below) now calls `resyncSteps()` on EVERY tick for EVERY already-bound
multi-step form, not just unbound ones — this is what actually heals a
form after Elementor repaints its steps out from under it. Verified with
a regression test that flips an intentionally UNRELATED setting
(`behavior`, not `step_nav_auto`) and confirms the form stays visible —
proving the fix isn't specific to one switch, it's general re-render
resilience.
- **Icon**: `Svg_Src_Prop_Type` + `Svg_Control` (`icon` prop) — empty by
  default, Twig falls back to a built-in inline chevron (`→` for Next,
  rendered AFTER the text; `←` for Previous, rendered BEFORE the text).
  Uploading an SVG via the Icon control replaces the chevron. Same
  empty-prop-falls-back-to-glyph pattern as
  `class-aae-a-offcanvas-trigger.php`. Icon sized `1em` in the twig so it
  scales with the button's own Font Size style, no separate icon-size prop.

**Step-change animation (added 2026-07-20, rebuilt CSS-only later the same
day)** — plays when Next/Previous change the active step. Originally used
GSAP as a deliberate, explicit exception to Motion policy's "no GSAP for
core form submit" rule (at the user's direct request, "gsap use koro"),
then was **fully removed and rebuilt as a pure CSS transition** (also
user-requested: "use css animation, remove gsap , it still has issue") —
there is no GSAP dependency anywhere in the Form Builder now, and Motion
policy's "no GSAP" rule holds without exception.

- **Per-step selectable**, not a global form setting: `step_transition`
  prop on `e-aae-a-form-step` (enum `none` / `fade` / `slide` /
  `fade-slide`, default `fade-slide`) — read via
  `data-aae-form-step-transition` on the ARRIVING step (see
  `aae-a-form-step.html.twig`), so a wizard can mix effects per step (e.g.
  a punchier slide on most steps, `none` on a review step for instant
  feedback). Direction (`+1` Next / `-1` Prev) is inferred at runtime, not
  stored — Next always reads as moving forward, Previous as moving back,
  regardless of which step's transition is playing.
- **Implementation**: `animateStepChange()` in `lib/multi-step.js` sets the
  FROM state on the incoming step's inline styles (`transitionDuration`,
  `opacity`, `transform: translateX(...)`), forces a reflow
  (`toStep.offsetHeight`), then flips to the TO state one `requestAnimationFrame`
  later (double-rAF, so the browser commits the FROM state as a real paint
  before starting the transition — a same-frame write would get coalesced
  into a single paint and never animate). Completion is detected via a
  `transitionend` listener scoped to `toStep`'s `transform`/`opacity`
  properties, with a `setTimeout` safety net (`TRANSITION_MS + 120`) in case
  `transitionend` never fires (hidden tab, ancestor `display:none` mid-
  transition, etc.) — the form must never get stuck mid-transition forever.
  `prefersReducedMotion()` and `step_transition === 'none'` both fall back
  to an instant class-toggle swap, calling `onDone()` synchronously.
- **CSS side** (`form.scss`): `transition-property: transform, opacity` is
  scoped to `form.aae-form-step-anim-run .aae-form-step-active` — a class
  added by the runtime only for the animation's duration (removed on
  finish) — specifically so a step's transform/opacity never transitions
  outside an explicit Next/Previous action. This matters because
  `resyncSteps()`'s instant reconciliation (editor polling, GOTCHA #2)
  toggles the SAME `aae-form-step-active` class on unrelated repaints; if
  the transition-property applied unconditionally, every poll-tick
  class-toggle would visibly animate too.
- **Layout containment during the transition**: both the outgoing and
  incoming step are briefly `aae-form-step-active` at once (so they can
  cross-fade/slide against each other), which would otherwise fight the
  form's own `flex-direction: row; flex-wrap: wrap` base style (two
  flex-item steps visible → layout jump/height jump for the transition's
  duration). Fixed with a transition-scoped class pair in `form.scss`:
  `form.aae-form-step-transitioning` (added/removed only for the
  animation's duration) pins the OUTGOING step `position: absolute`
  (`:not(.aae-form-step-incoming)` — the incoming one stays in normal
  flow, so the form keeps the arriving step's real height throughout,
  never collapsing to 0). Both classes are removed in `finish()` (the
  `transitionend`/safety-timer completion handler), at which point
  `resyncSteps()` also runs to reconcile nav-button hidden-state/labels —
  normal flex flow resumes immediately.

**GOTCHA #3 — the outgoing step visibly overlapped/misaligned with the
incoming one during the cross-fade (reported live on a real page,
2026-07-20).** Root cause: the FIRST version of the containment fix above
set `top: 0; left: 0; width: 100%` in plain CSS on the outgoing step —
those percentages/offsets resolve against the form's own BORDER box once
`position: absolute` applies, but the form has `padding: 20px` in its base
style, so the outgoing step's edges landed 20px further out than its
sibling (which stays in normal, padding-respecting flex flow). Confirmed
via Playwright: outgoing step measured `1110px` wide starting at the
form's left edge while the incoming one was `1070px` inset by 20px — a
visible edge mismatch during the overlap window, exactly matching the
"overlap/conflict" report. **Fix**: `animateStepChange()` captures the
outgoing step's REAL `getBoundingClientRect()` a moment before switching
it to `position: absolute` (while it's still in normal flow) and sets
`top`/`left`/`width` inline from that, converted to form-relative
coordinates — pixel-perfect regardless of the form's padding/border/gap,
and immune to future Style-panel edits. `form.scss`'s rule now only sets
`position: absolute` itself, nothing else. Verified with a Playwright
regression across desktop/tablet/mobile: outgoing/incoming widths match
to 0.00px at every sampled frame of the transition; the LEFT position
legitimately drifts during a `slide`/`fade-slide` transition — that's the
animation's own intended motion (the CSS `translateX` offset), not a bug,
and settles back to the exact pre-transition position once the transition
completes (confirmed: `opacity: 1`, `position: relative` — fully reset;
Chromium reports the resting `transform` as the identity matrix
`matrix(1, 0, 0, 1, 0, 0)` rather than the literal string `none` on an
element with a reachable `transition-property: transform` — visually
identical, not a residual transform).

**GSAP removed entirely (2026-07-20, same day, user-requested: "use css
animation, remove gsap , it still has issue")** — after the GOTCHA #3 fix
above, the user asked for GSAP to be dropped in favor of pure CSS despite
the fix being verified. `getGsap()`/`gsap.timeline()`/`gsap.set()` were all
deleted from `lib/multi-step.js`; `class-atomic.php`'s `aae-a-form` entry
no longer declares `'gsap'` in `script_deps`. The rect-capture fix from
GOTCHA #3 (form-relative `top`/`left`/`width` on the outgoing step) was
KEPT as-is — it's independent of which animation engine drives the
transition. Re-verified with the same Playwright regression (desktop/
tablet/mobile): 0.00px width drift, no horizontal overflow, correct
final-state reset, and a real mid-flight opacity/transform sample
confirming the CSS transition actually runs (not an instant swap).
- `resyncSteps()` (the editor re-render healing path, GOTCHA #2 above)
  deliberately NEVER animates — it's the instant, idempotent
  ground-truth reconciliation the polling loop calls every tick, and must
  stay side-effect-free w.r.t. motion or every poll tick would replay a
  transition. Only the explicit `goNext()`/`goPrev()` user-action paths
  call `animateStepChange()`.
- Both new/changed files: `lib/multi-step.js` (rewritten twice — first to
  add GSAP, then to remove it in favor of `transitionend` + inline
  `transform`/`opacity` styles), `class-aae-a-form-step.php`
  (`step_transition` prop + `Select_Control`), `aae-a-form-step.html.twig`
  (data attr), `form.scss` (containment rules + the scoped
  `transition-property` declaration), `class-atomic.php` (no longer
  declares a `gsap` script dependency for `aae-a-form`).
- Both preset JSONs (`multi-step-contact.json`, `multi-step-lead.json`)
  were updated to place explicit `e-aae-a-form-next` / `-prev` widgets in
  every step (in an `aae-form-step-nav-row` flexbox), demonstrating the
  real-widget path rather than relying on the fallback.

**GOTCHA #1 — applying a preset to an ALREADY-initialized form never bound
steps via the MutationObserver.** `initForm`'s one-time `aaeFormReady` guard
means `bindStepsFor` (the shared helper wiring `initSteps`) never re-runs
once a form has already initialized — and empirically, Elementor's
canvas re-render after "Apply Preset" does NOT surface the new step nodes
as an observable `childList` mutation on `document.body` (confirmed via a
diagnostic MutationObserver: 87 nodes added during a preset apply, ZERO of
them contained `[data-aae-form-step]` — the existing form container is
reused/repainted, not replaced as a discrete addable node). Fixed with an
**editor-only 1-second polling fallback** (`isEditMode()` gate) that
re-scans `form.aae-a-form` and calls `bindStepsFor` on any not yet
`aaeStepsBound` — safe because `initSteps`/`bindStepsFor` are fully
idempotent and cheap (early-return under 2 steps). The existing
"late-added `select[multiple]`" MutationObserver branch right above this
one in `form.js` was NOT changed/removed — it may or may not have the same
underlying issue, untested; the step-specific late-MutationObserver branch
is ALSO still present (harmless, just apparently never the one that fires)
alongside the polling fallback that actually does the job.

**Schema**: `Schema_Walker::collect()` threads a `$current_step` accumulator
down the recursion (same technique as the pro Conditional Display engine's
`Engine.php::walk_containers()` ancestor walk) — entering an
`e-aae-a-form-step` sets `$step_scope` to that element's raw id and appends
`{key, title}` to a new `$steps` array; every field built while inside that
scope gets a `'step' => (string) $step` entry. The top-level schema gains a
`'steps'` key (empty array for ordinary single-page forms — no migration
needed, no separate is-multi-step flag). Validator/Rest.php were NOT
changed — final submit still re-validates every field regardless of step
(existing safety-net behavior), the new `step` field is additive metadata
only, not yet consumed server-side (no per-step server gate exists — the
non-negotiable requirement is specifically about the FRONTEND Next-button
gate, confirmed sufficient by re-reading the requirement wording).

### Form presets

`inc/AtomicWidgets/Widgets/Form/presets/`: `contact`, `newsletter`,
`all-fields` (every field type, single column), `all-fields-columns`
(same fields, paired into two-column `e-flexbox` rows with
`e-div-block` columns — desktop `width: calc(50% - 8px)` via the
custom-unit trick, mobile variant `width: 100%`; ids re-keyed
`aae-cols-*` so both all-fields presets can coexist on a page).
`all-fields-columns.json` is GENERATED from `all-fields.json` — script:
scratchpad `make-columns-preset.js` pattern (pairs list + row/column
wrappers). Regenerate rather than hand-editing both.

### Hard "do not" rules (SSR §34, consolidated with the PRD's own list)

- Build the full product in one pass.
- Use public `admin-ajax.php` for submissions.
- Modify unrelated widgets/modules, or refactor the whole plugin, while
  building this feature.
- Depend on Elementor Pro form controls.
- Load assets globally — load form assets only on pages/previews that
  actually have an AAE Form (reuses
  [On-demand asset loading](#on-demand-asset-loading)).
- Add GSAP to MVP submit.
- Run external actions (email/webhook/Sheets) synchronously inside the
  submit request, and never let one of them failing delete or lose an
  already-saved submission.
- Make validation messages removable widgets.
- Store raw IP by default — only with explicit admin opt-in.
- Hide security failures behind a generic "success" in admin logs — log the
  real reason for admins even when the visitor sees a safe generic message.

---

## AAE Popup — global popup system (PRO, AtomicV4, shipped 2026-07)

Site-wide popup system for atomic elements, lives in the PRO plugin:
`animation-addons-for-elementor-pro/inc/AtomicV4/Popup/` +
`inc/AtomicV4/Support/TriggerMap.php` +
`src/modules/atomic-v4/popup{,-editor,-settings-core,-list}.js`. Full
design/data contract:
`animation-addons-for-elementor-pro/docs/atomic-v4/popup-developer.md`.
**Feature-frozen as of 2026-07-16** — consolidation only (tests,
performance, simplification, docs); no new popup features without an
explicit product decision.

Key facts (read the doc before touching):

- Popups are **AAE Builder templates** (this plugin's `wcf-addons-template`
  CPT), template type `aae-popup` ("Popup — Atomic") registered via the
  existing `wcf_builder_template_types` filter. Distinct from the legacy v3
  `popup` type — do not merge them.
- Trigger = "AAE Popup" panel section (`aae_v4_popup_{enabled,action,target}`
  props) on the canonical atomic types; renders NO custom attrs — configs go
  into `window.AAE_V4_POPUP` keyed by `data-interaction-id` via `TriggerMap`
  (atomic widgets are Twig-rendered, custom wrapper attrs are impossible).
  `TriggerMap` is the shared engine a future Click Reveal reuses.
- **Atomic CSS for footer-rendered documents does NOT happen by itself**
  (Elementor Pro's own popup is broken this way — elementor#35397).
  `Popup/Registry.php` fixes it two ways: Tier 1 re-fires
  `do_action('elementor/post/render', $popup_id)` during the host post's
  render pass (mirrors core's Components module; cached via `Cache_Validity`
  root key `aae-v4-popup-refs`); Tier 2 prints inline CSS at `wp_footer` via
  the public `Styles_Renderer` for theme-builder/archive contexts. Any new
  feature that renders an Elementor document outside the main loop needs the
  same treatment.
- wp_footer order: popups print at prio 3, trigger maps at prio 5, scripts 20.
- **One shared settings modal, three entry points:** the premium tabbed
  modal (`popup-settings-core.js`, shared ES module) is the ONLY chrome
  editing UI — opened from the editor's floating button
  (`popup-editor.js`, editor-only seams via `opts`), the popup-list row
  action, and the classic edit screen's metabox launcher button (both via
  `popup-list.js` + `AAE_V4_POPUP_LIST`). The old metabox form is gone.
- **Every popup asset has a tracked SOURCE** (`assets/css/` and
  `assets/build/` are gitignored): modal CSS source is
  `src/modules/atomic-v4/popup-settings-modal.css` (CSS-only webpack
  entry); frontend chrome CSS source is `src/scss/atomic-v4-popup.scss`
  (gulp). After a pull: `npm run build` + `npx gulp buildCss`. A
  hand-authored file directly under `assets/` will be missing on every
  other machine (caused the "modal styles break on another PC" bug).
- Animation: 4 CSS presets (stagger/blur/spring/pop) + none; per-popup
  `anim_duration` (150–900 ms) / `anim_easing` (smooth/spring/ease) ride
  as inline `--dur`/`--ease` vars; runtime close-fallback reads `--dur`.
- Usage tab (list/metabox modal): on-demand host scan
  (`Registry::hosts_of_popup` — SQL LIKE prefilter matching BOTH target
  shapes, query `"id":{"$$type":"number","value":N}` AND string
  `"aae_v4_popup_target":{"$$type":"string","value":"N"}`, verified by
  `parse_post_refs`, revisions excluded) — NOT the volatile render cache.
- Teardown pattern (leak fixes 2026-07-16): timers/listeners armed by an
  open/close cycle must be cancellable by the next cycle —
  `cancelCloseFinish()` in popup.js, `psetCloseTimer` in
  popup-settings-core.js, `disposeEditorHooks()` in popup-editor.js.
- Verified end-to-end via WP-CLI selftest + Playwright; regression suite:
  `E:\Local Testing\run-popup-sweep.mjs` runs all `verify-popup-*.mjs`
  (~19 tests). Suite conventions (learned from a fixture-drift sweep,
  2026-07-16 — keep them when writing new tests): tests SET their own
  fixture state up front (`set-popup-chrome.php`,
  `set-popup-auto-fixtures.php`, `make-host-page.php`) instead of assuming
  it; list-screen navigation uses `edit.php?...&s=<popupId>` (the popup's
  title must contain its ID — pagination breaks bare list URLs as junk
  templates accumulate); every page sets
  `page.setDefaultTimeout(120_000)` (slow editor boots; also rescues the
  `waitForFunction(fn, {timeout})` misuse — options is the 3rd arg, a
  2nd-arg object is silently treated as `arg` leaving the 30s default).
- Fixtures on the dev site: popup 8244 ("AAE Popup Selftest #8244") +
  page 8245; popup 9074; auto popups 8304/8305/8306 + page 8303; popup
  8662 (atomic ✕). Trigger-host pages are GENERATED by
  `make-host-page.php <popupId> <slug> <heading>` (idempotent by slug):
  9161 `aae-popup-scan-host`→9074, 9265 `aae-close-host`→8662. The helper
  wraps the heading in an `e-div-block` (bare root widgets don't render)
  and uses the `html-v3` title envelope (a raw string title renders
  empty); host page titles must never contain the trigger heading text
  (the theme's H1 steals `text=` clicks in Playwright).

## Elementor core reference (Atomic v4 architecture)

A full clone of the official Elementor development repo lives at:

```
e:\Local Sites\app\public\wp-content\plugins\elementor-src-repo\
```

- **What it is:** `github.com/elementor/elementor`, branch `main` — the
  development version, generally ahead of the installed runtime plugin
  `elementor/` (installed is 4.2.0 as of 2026-07-21 — this is when `e-grid`
  shipped in core and became live, see [Adding a new effect](#adding-a-new-effect)'s
  `e-grid` mentions). `git log` / `git pull` it to track upcoming
  architecture. This is the source of truth for **Atomic v4** APIs.
- **Where to look:**
  - PHP atomic core: `modules/atomic-widgets/` — prop types
    (`prop-types/*.php`), the style schema (`styles/style-schema.php`),
    style transformers (`props-resolver/transformers/styles/`), element
    base classes (`elements/base/`), styles manager + base-styles cache
    (`styles/atomic-styles-manager.php`, `styles/atomic-widget-base-styles.php`).
  - Editor (TS/React): `packages/packages/core/*` — `editor-canvas`,
    `editor-editing-panel`, `editor-styles-repository`, `editor-elements-panel`, …
  - Docs: `docs/`, `AGENTS.md` at repo root.
- **When an atomic API question comes up** (valid style keys, prop-type
  shapes, base-style pipeline, why a definition silently fails), read the
  answer HERE first instead of guessing. Example: "why doesn't my
  `define_base_styles()` work" → `styles/style-schema.php` shows there is
  no `flex-grow`/`flex-shrink`/`flex-basis` key, only the `flex` shorthand
  (`Flex_Prop_Type`), and `height` must be a `Size_Prop_Type` — one invalid
  key fails the whole definition silently.
- **Style-key/format quick answer:** the complete verified tables (every
  valid key, its prop type, every enum value, generate() shapes for
  Background/Dimensions/Border_Radius/Flex/gap, and the list of keys that
  DON'T exist) are pre-digested in
  `animation-addons-for-elementor-pro/docs/atomic-v4/atomic-style-schema-reference.md` —
  check there before grepping the schema.
- **Caveat:** the RUNTIME is the installed `elementor/` plugin, which is
  older than this repo. Before using an API found here, confirm it exists
  in the installed version too.
- **Search the editor JS, not just the PHP.** A surprising amount of Elementor's
  behaviour has no PHP seam at all and is owned entirely by the editor client —
  panel visibility, panel layout, canvas state. "No PHP filter exists" is never
  the end of the search; grep `assets/dev/js/editor/` here (readable sources)
  and `plugins/elementor/assets/js/editor.js` (what actually ships) before
  concluding something is impossible or needs an expensive workaround. Real
  case: hiding widgets from the panel looked like a 70-file codemod from the PHP
  side and turned out to be ~20 lines of JS using Elementor's own pattern — see
  the DANGER box under [Animation Settings](#animation-settings-v4-dashboard-vs-the-v3-legacy-surface).
  Check call ORDER too, not just hook existence: a filter that fires after the
  thing you want to influence is as useless as no filter.

---

## Quick reference

### To add a control to an existing effect
1. Schema.php — add const + prop registration
2. Controls.php — add control to the relevant section
3. Render.php — add data-attr in the relevant `build_*_attrs()` method
4. editor-bridge/features.js — add to the feature's `attrMap`
5. Effect JS — read the new data-attr in `read*()`

### To add a new widget type to an existing effect
1. Controls.php — add type to the `in_array()` check in `inject_controls()`
2. Render.php — add type to the `in_array()` check in `inject_into_html()`
3. editor-bridge/features.js — add type to the feature's `widgetTypes`

### To turn auto-replay on/off for an effect
- Set `autoReplaySetting` to the Boolean prop name in `features.js` (e.g.
  `'aae_text_enable_editor'`) to enable, or `null` to disable.

### To build the AAE Form Builder
See [AAE Atomic Form Builder (planned — new widget family)](#aae-atomic-form-builder-planned--new-widget-family).
Follow the **Widgets/** container+children pattern, not the effect recipe —
implement one milestone at a time from the SSR-doc order listed there. Full
spec: `C:\Users\UseR\Documents\atomic-form\AAE_Atomic_Form_Builder_Claude_PRD_SSR_Pack\`.

### Local vs. remote presets — bundled files are a fallback, not the source
Presets come from a **remote server** (`Remote_Client`, `crowdytheme.com` — not
an animation-addons host, which matters when you simulate an outage) **merged**
with whatever local `presets/*.json` are bundled. Merge, not fallback-only: a
local file for a type the remote doesn't know still shows up. The stated
direction of travel is remote-only, with local files deleted over time.

Consequences worth knowing before adding a JSON:

- **A local copy of a preset the remote ALREADY serves would list the design
  twice.** Ids can't collide by construction (`remote-<n>` vs a filename slug),
  so ids can't detect it either. `Cache::drop_shadowed_remote()` removes the
  overlap by slug of the *name* — the only field both halves share — so a
  deliberate local copy must be **named after the remote preset it mirrors**, or
  it is treated as a different design and shown alongside it.
- **On an overlap the LOCAL file wins**, inverting the usual remote-first rule.
  A bundled file ships with the plugin and is version-matched to it — the
  Progress Bar presets reference `e-aae-a-progressbar-{dot,fill,label}`, part
  widgets the remote copies predate. Preferring remote would mean the *applied*
  preset is the older one on every online site, i.e. always. Cost: a genuinely
  improved remote preset stays masked until the local file is deleted — which is
  the intended lifecycle, and needs no code change.
- Four widgets bundle local presets: **Accordion** (3), **FlipBox** (11),
  **ImageCompare** (2) and **StackCards** (1, and that one lives in the PRO
  plugin — see the native-preset section for why widget-owned presets resolve
  cross-plugin) — plus Progress Bar's three
  (`progressbar-{circle,dot,line}.json`), which are local copies of remote
  presets rather than local-only designs. **LoopGrid's `presets/` folder is
  deliberately EMPTY**: its designs have already completed the move to remote,
  which is the intended end state for all of them.
- **An empty `presets/` folder does NOT make its `presets/css/` orphaned.**
  LoopGrid still ships five stylesheets there, mapped by marker class in
  `Atomic\StyleManager\Preset_Styles::map()`, and they are live — the five
  REMOTE `e-aae-a-loop-item` presets carry `aae-{hover,split,glass,slideup,bold}-card`,
  verified against the running server. Deleting that CSS because the JSONs
  next to it are gone would silently strip the hover interactions from every
  loop card. A preset's CSS and its model can live in different places.
  (Querying `e-aae-a-loop-slide-item` directly returns 0 — that is expected,
  not a gap: `PRESET_TYPE_ALIASES` in `preset-apply.js` maps it to
  `e-aae-a-loop-item`, so only a raw REST call misses them.)
- `is_dev_environment()` (any `.local` host) bypasses the transient entirely, so
  a dev site hits the network on every panel open — see the "Presets control
  vanishes" row in [Common breakage points](#common-breakage-points).

### Never put a functional hook class in the `classes` prop
Elementor's panel resolves **every** entry in an element's `classes` prop
against the style repository and reports anything unknown as *"Some classes are
missing"* (`useMissingClassesIds`, editor-editing-panel/components/css-classes).
A plain CSS/JS hook class is never a registered style, so it always lands there
— and **the alert's dismiss (✕) button calls `unapplyClasses()` on exactly those
ids**, silently stripping the hook. One click can kill a widget's JS.

So a class that CSS or JS selects on must be rendered by the element's own
twig, never seeded into `classes`:

```twig
{%- set classes = ['aae-progressbar-dot', base_styles.base] | merge( settings.classes | default([]) ) | join(' ') -%}
```

That is only possible for AAE-owned element types, which is a real reason to
give a composite widget's parts their own types instead of reusing native
`e-div-block`/`e-paragraph`. Progress Bar does this (Track/Fill/Label/Dot, all
`is_internal`), and its presets were rebuilt onto those parts — a fresh drop and
every preset now report **zero** missing classes.

**Toggle Switcher Tab hit the exact failure this section warns about** (fixed
2026-08-10): `AAE_A_Toggle_Switcher_Tabs::build_default_inner_children()` was
seeding `aae-ts-label-before` / `aae-ts-label-after` / `active` / `e--selected`
straight into Tab's `classes` prop for the two default children. The panel
flagged all four as missing, and ✕ stripped them from the DOM — exactly the
classes `toggle-switcher.js` delegates clicks on and toggles at runtime, so
dismissing the alert broke the widget. Fixed by adding a real `is_after`
Boolean prop (structural identity — which of the two tabs this is — not
runtime state) and having `aae-a-toggle-switcher-tab.html.twig` render the
position + default active/e--selected classes unconditionally from that prop,
never from `settings.classes`. `toggle-switcher.js` itself is unchanged — it
still just looks for those class names on whatever rendered them, so presets
that assign the same hook classes onto a different widget's `classes` prop
(the Image Compare tradeoff) still work, at the cost of the same warning.

**Image Compare is the counter-example and still open**: its parts are native
`e-image`/`e-divider`/`e-paragraph`, whose twigs Elementor owns, so its 7 hook
classes (`aae-a-image-compare-before`, `-thumb`, `-caption-*`, …) can't move and
are all one ✕ away from being unapplied. Fixing it means giving it real part
widgets too.

Measure any widget with `E:\Local Testing\probe-missing-classes.mjs`, which
reproduces Elementor's own calculation against the live providers.

### To auto-apply a preset when a widget is dropped
Add one entry to `AUTO_PRESETS` in
`src/modules/atomic/editor-bridge/auto-preset.js`, then `npm run build`. Pick
the freshness test by asking whether the preset seeds the same child widget
types as `define_default_children()` — same → `defaultMarker`, different →
`defaultChildren`. Full rules, field table and gotchas:
[Auto-preset](#auto-preset--giving-a-widget-a-default-preset-on-drop).

### To add presets to a NATIVE atomic widget (e-heading, e-button, …)

**OFF by default, and it takes TWO steps — the folder alone does nothing.**
`Atomic\Presets\Controls::ALLOWED_NATIVE_TYPES` is **empty**, so no native
widget shows a "Presets" section at all today. Both halves are required:

1. **Whitelist the type** — add it to `ALLOWED_NATIVE_TYPES`
   (`inc/Atomic/Presets/Controls.php`). This is a PHP `const` in the FREE
   plugin, so it cannot be extended from Pro or by a filter.
2. **Give it presets** — a remote entry for that `element_type`, or JSONs at
   `inc/AtomicWidgets/Presets/<element-type>/*.json` (**folder name IS the
   type key** — no `detect_primary_widget_type()`, which would file every
   native preset under `e-flexbox` since that is what their roots are).

Neither half fails loudly. Whitelisted with no presets gives an empty
section; presets with no whitelist entry are unreachable files. The whitelist
replaced an older rule — "inject wherever ≥1 preset exists" — which surfaced
"Presets" on widgets nobody had opted in (`e-paragraph`, `e-image`); older
comments and the add-widget-presets skill still described that rule, and the
five bundled sample presets it had been serving (`e-button/glow-lift`,
`e-button/shine-pulse`, `e-heading/hero-title`, `e-flexbox/pill-button`,
`e-flexbox/team-card`) sat unreachable until they were **deleted 2026-08-03**,
along with the four `tests-wp-local/native-*preset*.spec.js` suites that drove
the picker through them. `inc/AtomicWidgets/Presets/` no longer exists; the
scan is guarded by `is_dir()` and `Local_Fallback` is contracted to work with
no local files at all, so its absence is normal.

- JSON format: same two formats as AAE-widget presets (Elementor native
  export with a flex wrapper preferred). Reload the editor — no build.
- **Which plugin can own them.** Widget-OWNED presets work cross-plugin
  already: `Local_Fallback` derives each preset directory from that widget's
  own registry `file`, which is ABSOLUTE for a widget registered by Pro —
  `pro/inc/AtomicV4/Widgets/StackCards/presets/` resolves today. The NATIVE
  root does not: it is hardcoded to `WCF_ADDONS_PATH` with no filter (the
  only filter in the whole preset pipeline is `aae_preset_cache_ttl`), so a
  native-type preset cannot live in Pro without adding that seam.
- **A local preset can never be PRO.** `Local_Fallback` hardcodes
  `'pro' => false` on every entry it builds; only REMOTE entries carry their
  own `pro` flag, which is what `PresetPickerControl` reads to badge the card
  and send a click to the upgrade page. So "make this preset Pro-only" means
  putting it on the remote server, not moving the file into the Pro plugin.
- `{{AAE_ASSET_URL}}` in a preset JSON expands to the FREE plugin's
  `inc/AtomicWidgets/` URL (`parse_preset_file()`), so a preset hosted
  anywhere else must not use it for its own assets.
- **Model shape:** native atomic widgets inside the JSON must keep the
  export shape `{ "elType": "widget", "widgetType": "e-heading", … }`
  (exports produce this automatically). Do NOT hand-convert to
  `"elType": "e-heading"` — atomic containers' `getChildType()` whitelists
  `'widget'`, not the native atomic type names, so the atomic shape makes
  the v1 `addElement` delegate into a widget view and crash
  (`addElement is not a function` → apply silently does nothing).
- AAE's own widgets (`e-aae-a-*`) are deliberately skipped by the injector;
  they place the section themselves in `define_atomic_controls()` and keep
  their JSONs in `Widgets/<Name>/presets/` (see the add-widget-presets skill).
- **Animated presets** (keyframes, ::before/::after layers, descendant
  :hover — things atomic styles can't express): bake the CSS into the
  preset via the AAE **Custom CSS extension** props on the element that
  owns the effect — `aae_custom_css_enable: {$$type:'aae-rj',
  value:{desktop:true}}` + `aae_custom_css_css: {…value:{desktop:'<css>'}}`.
  Use the literal token `selector` in the CSS; the runtime replaces it with
  `[data-interaction-id="<id>"]`, so `selector:hover .child {…}` and
  top-level `@keyframes` both work. To target a child, give it a plain hook
  class in `classes` (e.g. `aae-team-overlay`) — hook classes survive style
  id regeneration. NO .css files, no Preset_Styles entry. (The two bundled
  examples this used to point at, `e-button/shine-pulse.json` and
  `e-flexbox/pill-button.json`, were deleted with the rest of the native
  preset folder — read the props in `inc/Atomic/CustomCss/Schema.php`
  instead.) Note the dependency this creates: a preset animated this way is
  a static element wherever the **Custom CSS extension** is switched off,
  with no error — which is why `Atomic\Bootstrap` keeps that extension in
  the free plugin.

---

## Starter template / page import for Elementor V4 content (2026-09-07)

A V4 (atomic) page's style lives in two places OUTSIDE `_elementor_data` —
global classes (`e_global_class` posts + kit meta) and global variables (kit
meta `_elementor_global_variables`) — so the WXR + options import that carries
a V3 demo delivers a V4 demo unstyled: every element still says
`class="g-063569e"` and nothing on the site defines it. Four pieces close that,
all server-side, all additive, all researched against Elementor 4.2.4's own
source (the plan with the code paths:
https://claude.ai/code/artifact/b8725cb3-2c62-422e-8661-61b809ea30ac).

| Piece | Where | Runs on |
|---|---|---|
| Widget auto-enable | `Atomic::enable_used_atomic()` | `import_end`, final import step |
| Attachment id remap | `inc/admin/atomic-attachment-remap.php` | `wp_import_insert_post`, `import_end` (prio 9) |
| Kit zip → design system | `inc/admin/atomic-kit-import.php` | `install-elementor-settings` step, `type: kit-zip` |
| Page JSON → design system | same class, `import_template_json_from_url()` | same step, `type: template-json` |

The template server (`org-starter-templates` on themecrowdy) sends `type:
'kit-zip'` in `elementor_settings` for a V4 template and an
`elementor_template` (`type: 'template-json'`) for a V4 page, plus
`builder_version` (`v3` / `v4`, absent == v3). V3 templates are untouched —
their `type: 'json'` branch is exactly what it was.

### Two blockers that have nothing to do with classes — read these first

**An unregistered atomic widget renders nothing**, wrapper included, and
nothing on the import path ever wrote `aae_atomic_widgets`. `Atomic::
enable_used_atomic()` is the V4 twin of `maybe_enable_used_v3_widgets()` with
two deliberate differences: it MERGES into the saved option and only ever
switches ON (an explicit switch-off survives for everything the imported
content does not use), and it matches **`elType` as well as `widgetType`** —
the slider, counter, button and every offcanvas part save as their own elType,
so a widgetType-only scan enables the leaves and leaves every container blank.
Internal children resolve to their parent through `WIDGET_PARENT_MAP`;
extensions are found through the registry's `usage_prop` on DECODED data
(`boolean` must be `true`, a switched-off section leaves `"value":false`
behind). Test: `verify-atomic-autoenable.php` (20).

**WXR delivers every atomic image broken.** `Image_Src_Prop_Type` is `id XOR
url`, so a media-library image stores ONLY the attachment id; at render
`Image_Transformer` throws on a missing id and the props resolver returns
null — the widget renders nothing, or the WRONG image if the demo's id happens
to exist locally. There is no url fallback once an id is set, and AAE's
`AaeaddonWXRImporter::process_post_meta()` copies `_elementor_data` verbatim
(`url_remap` only touches `post_content`). V3 hid this for years because a
classic widget hot-links the demo url when the id fails. URL re-download is
impossible — there is no url, and `Image_Src_Import_Transformer` returns null
for a url-less value, which would ERASE the image. The fix is the importer's
own map: `wp_import_insert_post` fires for attachments with (new id, original
id); `Atomic_Attachment_Remap` records the pairs per import and at `import_end`
rewrites every `image-attachment-id` / `video-attachment-id` in the posts that
arrived. Unknown ids are left alone. State is an option, not importer memory,
because the importer is CHUNKED (new AJAX every ~25 s) and `import_start`
fires on every chunk — the reset hangs on `aaeaddon/content_import/fresh_start`,
fired by `OneClickImport` only when `use_existing_importer_data()` is false.
Test: `verify-atomic-attachment-remap.php` (17).

### Classes + variables go through the template-library chain, NEVER the kit runners

Verified in 4.2.4 and worth not re-deriving: Elementor's kit import
(`import_kit()`) does not rewrite element class ids, does not rewrite the
variable ids referenced INSIDE classes (`transform_snapshot` exists only on the
template-library path, `modules/variables/hooks.php:158`), and its variables
runner drops the id map on an id-only collision. All three bite on demos
cloned from one base site — the shape of the `v4sites` multisite — where ids
are identical across demos. Its `override-all` also `delete_all()`s the
previous demo's classes after `create_new_kit()` cloned them in, so three
imports leave one styled demo.

`elementor/template_library/import/process_content` does all of it, and reads
exactly what the kit files contain: `global-variables.json` IS the
`{data}` snapshot; `global-classes/order.json` + `<id>.json` become
`{items, order}` in a ten-line loop (`Atomic_Kit_Import::build_snapshots()`).
`apply_design_system()` runs the filter ONCE over every imported post's
elements concatenated and slices back by count — once, because `keep_create`
creates a fresh copy of every class each time it runs. `Template_Library_
Element_Iterator` is a plain array walk, so structure and count survive.

| Import | Site settings | Classes + variables |
|---|---|---|
| first (`aae_site_has_atomic` = 0) | `import_kit()` with `customization.settings = {theme:false, classes:false, variables:false}` | chain, `match_site` — free ids kept verbatim |
| later | not touched | chain, `keep_create` — new ids, `DUP_` on a label clash |
| starter page | never | chain, `keep_create` (`aae_page_mode = match_site` to opt out) |

`aae_site_has_atomic` is snapshotted into `$template_data` at step 1: asked at
the kit step it is always true, because this import's own pages are in the DB
by then. `$template_data` round-trips every step, so no option is needed.

**Settings shape** (`Design_System_Import_Context`): `include: ['settings']`
→ `customization.settings.classesOverrideAll` truthy is `override-all`, else
`merge`; `include: ['design-system']` → `customization['design-system']
['conflict_resolution']` (default `skip`). Neither is used — the runners are
switched off. `import_kit()` also resets every experiment the manifest lists to
its `default` state (all 29 in the sample kit), which deletes any explicit
override the site had.

**Downloads use `wp_remote_get`, not `download_url()`** — the latter is
`wp_safe_remote_get` and refuses hosts resolving to a private address, i.e. the
local template server. Same trust model as the XML/JSON downloads beside it.

Tests: `verify-atomic-kit-import.php` (28 — real kit zip, both modes, both
demos coexisting, the site-settings half via a hand-registered component) and
`verify-atomic-page-import.php` (20). Both snapshot/restore kit meta, class
posts and — for the kit one — the active kit, the kit it creates and the
experiment options. **Deleting a kit post needs `$_GET['force_delete_kit']`
or Elementor `wp_die()`s mid-restore** — that cost one aborted run.

### Running the V4 import suites

There is no `wp` on this machine's PATH. Bootstrap WordPress directly with
Local's PHP and the site's MySQL port, overriding `DB_HOST` BEFORE `wp-load.php`
(the "Constant DB_HOST already defined" warning is expected):

```
AAE_DB_PORT=10005 ".../lightning-services/php-8.3.23+0/bin/win64/php.exe" \
  -c ".../Local/run/gXWQPVn4H/conf/php/php.ini" "E:\Local Testing\verify-atomic-kit-import.php"
```

`10005` is the development site; `10053` is themecrowdy.local
(`run/u7AN-E-6a`). Define `WP_ADMIN` so `dashboard.php`'s include block runs
and the import classes are loaded through the real path. The dev site already
holds the sample demo's variables from earlier work, so `match_site` reports 3
created rather than 45 — the tests assert by label, not by count, for that
reason.

### Template server (themecrowdy, `org-starter-templates`)

`inc/v4-fields.php` registers the three ACF fields as LOCAL groups
(`elementor_kit_zip` on `st-tempates`, `elementor_template_json` on
`starter-page`, `builder_version` on both) and `aae_st_builder_meta_query()`;
`tpl-rest-api.php` / `page-tpl-rest-api.php` gained the `kit-zip` /
`template-json` branches, the `?builder=` filter and `builder_version` in the
response. **The V3 branch must be `NOT EXISTS`** — an ACF default only applies
to posts saved after the field existed, and the ~960 older templates have no
row. And a template is only LISTED when `sort_order` meta EXISTS
(`tpl-rest-api.php:24`) — a V4 demo post without it is invisible with no error.
Test post `#12679` on themecrowdy.local carries the sample kit zip.

### The client half (built 2026-09-07, 35 checks)

Three things on the starter-template grid, in BOTH `src/modules/dashboard/` and
`src/modules/page-import/` — the modules are separate bundles by design, so
`lib/atomicImport.js` and `components/shared/V4ImportDialog.jsx` exist twice
and must be kept in step:

| | dashboard (templates) | page-import (pages) |
|---|---|---|
| V4 badge | `TemplateShow.jsx`, top-LEFT (Pro/Free owns top-right), `data-aae-v4-badge` | same |
| Import withheld | disabled + tooltip when `atomic_import.available` is false | same |
| Second-import dialog | Continue / Cancel, **no mode picker** | Continue / Cancel + **mode picker** |
| BY VERSION filter | fifth column of the Filter menu (`filterData.builder`) | "Elementor Version" accordion in the sidebar |

**The signal is asked FRESH at click time, not read from the payload, and not
from `dependency_status()` as first planned.** Two reasons, both found while
building. `in_use` changes during a session — the first V4 import makes every
later one a "second import", and a payload snapshot would show the dialog one
page load too late. And Required Features only calls `dependency_status()` when
the template has plugin dependencies; with none it goes STRAIGHT to Demo
Importing, so a signal riding that response would silently never arrive for
exactly the templates that need no plugins. Hence
`wp_ajax_aaeaddon_atomic_import_status` (`plugin-installer.php`), which returns
`Atomic::import_signal()` — `available` (Elementor's atomic experiment on) and
`in_use` (`has_atomic_usage()`, the SAME cached signal the importer snapshots
into `aae_site_has_atomic`, so the dialog and the mode the server picks cannot
disagree). The payload carries only `addons_config.atomic_import.available`,
from `inject_dashboard_config()`, for the badge/disabled state at render time.

**Only V4 is badged.** V3 is what ~960 templates have been until now; a "V3"
mark on all of them would say nothing.

**The dialog is information, not a gate.** A second V4 import cannot break the
first — `keep_create` creates every class as a new entry and renames a label
clash `DUP_` — so it is tinted indigo like the badge, never
`DisableAllV3Dialog`'s red. The licence gate (`ProConfirmDialog`) still runs
first, exactly as before; a failed status request proceeds without the dialog,
because the importer picks the same mode server-side anyway.

**The page mode rides the URL.** `keep_create` (default, "keep the page's
original design") or `match_site` → `navigate()` sets `v4mode`; page-import's
`RequiredFeatures.jsx` and `DemoImporting.jsx` both rebuild the query from
scratch, so each re-adds it; `DemoImporting` then writes it onto
`tpldata.aae_page_mode`, which round-trips every import step and is
whitelisted server-side. The dialog's two options are one `<label>` each — a
nested `<label>` inside the wrapper shipped for one build and doubled the
click target (Playwright strict-mode caught it).

**Test: `E:\Local Testing\verify-v4-import-ui.mjs` (35).** Real dashboard,
real template server, and NOTHING is imported: every Continue is preceded by a
`page.route` answering the `tplid=` fetch with `{}`, because Required Features
goes straight to Demo Importing when a template has no plugin dependencies.
Three traps it documents: the seeded V4 posts sit at `sort_order` 999 on an
infinite-scroll grid ordered ASC, so filter to V4 BEFORE looking for the card;
the page-import fetch is debounced, so after clicking V3 on an already-V3 page
wait for the REQUEST (`waitForRequest`), never for the grid, which already
satisfies the condition; and `auth-aae.json` expires — a suite that lands on
wp-login is not a broken dashboard, run `refresh-auth.mjs`. Fixtures on
themecrowdy.local: template #12679 and page #12681 (`tc-seed-page.php`), both
gated by `sort_order` AND `wcf_template_xml_file` (the `if($file)` in the REST
loop — a page with no XML id is silently unlisted).

### The real import, end to end (2026-09-07, both lanes, 14/14)

Driven through the actual dashboard — `E:\Local Testing\run-v4-import.mjs`
clicks the card, the V4 dialog and Required Features exactly as a user would,
nothing stubbed — against template #12679 on themecrowdy.local, which carries
the real Design Studio WXR (201 items: 10 pages, 69 attachments, 61
`e_global_class` posts, 129 `image-attachment-id` references) AND the kit zip.
`v4-import-e2e.php before | report | cleanup` brackets it: `before` snapshots
the id watermark, the kit's `_elementor_global_*` rows, the class posts and the
atomic options (absent-vs-empty preserved); `report` asks the one question the
unit suites cannot — do the imported PAGES resolve; `cleanup` force-deletes what
arrived and restores every row.

| lane | trigger | classes | variables | posts rewritten | result |
|---|---|---|---|---|---|
| first (`match_site`) | `aae_site_has_atomic` = 0 | 58 created (+3 kept by label) | 41 | 31 | 13/14 → fixed → n/a |
| later (`keep_create`) | `aae_site_has_atomic` = 1 | 61 created | 45 | 31 | **14/14** |

What the report proves on the rendered front page, not just in the DB: 26 of 26
global-class labels present in the markup, a `.elementor .<label>` rule in
`global-<home>-frontend-*.css` for every class that carries props, every local
image served (the remapped attachment ids resolve), every AAE widget the content
uses active, ~60 s wall clock for the whole import. **The markup never carries
`g-…` ids** — `Atomic_Global_Styles::transform_classes_names()` swaps each id
for its LABEL and the per-document global CSS is keyed the same way, so a grep
for `g-` in the HTML finds nothing on a perfectly styled page. Assert the label.

**The one defect the real run found, fixed the same day:** the WXR ships the
demo site's own 61 `e_global_class` posts, and the content importer created
every one of them. Elementor never reads a class post directly — only through
the active kit's `_elementor_global_classes_post_ids` map, which the
template-library chain writes for the class posts IT creates — so the WXR copies
were unreachable dead rows: 39 orphans after one import, doubling on every
re-import, invisible to the editor and never cleaned up.
`Atomic_Kit_Import::skip_class_posts()` now drops that post type on
`wxr_importer.pre_process.post` (`WXR_SKIP_TYPES`; wired by `init()` beside
`Atomic_Attachment_Remap::init()` in `dashboard.php`). Second run: 0 orphans.

Side effect to know about on the dev site: the WXR importer matches an existing
post by title + date and updates it IN PLACE — page #3133 "About" (an earlier,
class-less import of the same demo) had its `_elementor_data` overwritten and
its pre-import revision was removed by `cleanup`. It referenced 30 class ids
that resolved nowhere before and 29 that resolve nowhere now; nothing rendered
differently. `cleanup` restores rows, not content below the watermark.

**Three things the runner had to learn, all of which looked like product bugs:**

- Both stops between the card and the import are CONDITIONAL. The V4 dialog
  appears only when `in_use` is already true (a SECOND V4 import), and Required
  Features is skipped outright when the template has no plugin dependencies.
  The first run waited on the dialog unconditionally and timed out while the
  import completed underneath it. `Promise.race` the dialog, "Continue to next"
  and the `tab=demo-importing` URL, and click whichever turns up.
- `_elementor_global_variables` is a JSON **string** on the kit, not a
  serialised array — read it as an array and a kit holding 45 reports 0.
- A class with no props (Design Studio's `service-pin-end`, an anchor for
  ScrollTrigger) legitimately has no CSS rule. Assert rules only for styled
  classes, or one hook class fails a correct page.

**The unit suites must not assume a clean baseline — and did.** This dev site
owns `step-title` / `step-label` / `secondary-btn` from a real dashboard page
import (posts 3366–3368, 06:16 UTC that day), and the kit carries the same three
labels. `match_site` merges BY LABEL, so `verify-atomic-kit-import.php`'s
hardcoded "61 created" read 58, and `verify-atomic-page-import.php` picked
exactly those three as its fixture classes and got `DUP_` where it asserted
"no clash". Both now read the site first: the kit suite counts `$COLLISIONS`
and asserts `61 - collisions` / `122 - collisions`; the page suite skips any
kit class whose label the site already owns. Same lesson as the variables note
above — assert relative to what the site had. Both also lost their fixture zip
to a tidied Downloads folder ("kit zip missing", 0 assertions run, exit 0 —
which reads as a pass in a loop); they now open the template server's own copy
under `themecrowdy/…/uploads/2026/09/v4-design-studio.zip`, the file the real
import downloads.

### A V4 template import switches V3 off (2026-09-07)

A V4 demo is a whole site, and a V3 preloader, cursor, scroll-to-top button,
scroll indicator or popup saved before it keeps painting OVER it — plus ~70
widgets registering and every extension's control sections for nothing. So a
V4 starter TEMPLATE import ends with `Atomic_V3_Switch_Off::run()`
(`inc/admin/atomic-v3-switch-off.php`), called from the importer's
`install-elementor-settings` step, gated on `builder_version === 'v4'` AND
`import_type !== 'page'` AND no `elementor_template` — a starter PAGE drops
into an existing site and never touches its V3.

| what | where it is on | off means |
|---|---|---|
| widgets | `wcf_save_widgets` | **empty array** (absent = "never decided" to `maybe_enable_used_v3_widgets()`) |
| extensions | `wcf_save_extensions` | empty array |
| preloader / cursor / to-top / indicator | ACTIVE kit, `wcf_enable_*` | key cleared via `Document::update_settings()` |
| popups | published `wcf-addons-template` with `wcf-addons-template-meta_type = popup` | **draft** — there is no site switch; `render_popup_global()` renders whatever is published |
| Site Settings tabs | `aae_animation_settings[legacy_v3]` | `Animation_Settings::set_legacy_v3(false)` |

**The one exception is the DANGER box applied:** widgets that pre-existing V3
pages use stay on — `keep = (on before) ∩ (used by a page)`. The INTERSECTION,
not the used set: the first version wrote the whole used set and turned four
used-but-off widgets ON during a step called "off" (measured: 3 on → 5 on).
"Used" comes from `Animation_Settings::used_v3_widget_slugs()`, extracted from
`maybe_enable_used_v3_widgets()` so the two directions share one scan.
`aae_site_had_v3` is snapshotted at step 1 beside `aae_site_has_atomic`, for
the same reason: asked at the end it would count the demo's own pages.

`set_legacy_v3()` deliberately does NOT set `legacy_v3_user_set` — that flag is
a person's hand on the switch and what stops the Rule-5 ratchet; if the site
still holds V3 content the ratchet is RIGHT to bring the tabs back.

Everything switched off is recorded in `aae_v4_import_v3_off` (previous
options with absent-vs-empty, the kit keys as they were, the drafted ids) and
`restore()` replays it — absent options deleted, popups republished only if
still drafts. Both verified: the e2e report (`seed-v3` mode: 3 widgets, 2
extensions, preloader+cursor, a published popup, `legacy_v3` on → 23/23 after
a real import, "2 widgets off, 5 kept, 31 extensions off, 2 site features off,
1 popup drafted"), plus a direct probe of the intersection and of `restore()`.

### Exporting a demo — the guide

`animation-addons-for-elementor-pro/docs/atomic-v4/v4-starter-template-export-guide.md`
— the two files each kind needs, the `wp export --url` / `wp elementor kit
export --include=settings` commands (the CLI docblock says `site-settings`;
the runner tests `settings`, `runners/export/site-settings.php:30`), why a page
must be "Save as Template" first (`validate_template_export_permissions()`
accepts only `elementor_library`), the themecrowdy fields including the
`sort_order` trap, and the five demo-site rules. Elementor's kit-export and
template-export paths were re-read in the src repo for it (2026-07-29 clone).

### Linked images — "Copy the images into my Media Library" (2026-09-07)

A V4 demo's images are mostly LINKED, not picked from a library: 99 `image-src`
values in Design Studio are `{"id":null,"url":"https://crowdytheme.com/assets/…"}`
(95 in `e-image`, 4 as `background-image-overlay`), 47 distinct urls. That is
how the demo builders work and it is not a defect — the page renders the
hot-linked file exactly as a V3 demo always has — but nothing on the import
path can touch it (no id to remap, and `url_remap` never sees
`_elementor_data`), so the customer's site depends on the demo host forever.

So it is the CUSTOMER's choice, per import: the V4 dialog carries a checkbox,
off by default, and ticking it adds a repeating importer step.

| | |
|---|---|
| Server | `inc/admin/atomic-image-localize.php` — `Atomic_Image_Localize::run_batch()` |
| Step | `localize-images`, after `install-elementor-settings`, gated on `builder_version === 'v4'` AND `aae_localize_images` |
| Client | the checkbox in both `V4ImportDialog.jsx`; rides the URL as `v4images=1` through Required Features / Demo Importing; `aae_localize_images` on the request |
| State | `aae_import_image_localize` (cursor, per-url cache, failed urls, counters); reset on `aaeaddon/content_import/fresh_start` |

**It is its own REPEATING step, not a hook on `import_end`.** One download per
distinct url against a remote host does not fit in one admin-ajax request on a
shared host (measured: 47 images, 43 s, three requests at an 18 s budget).
Each request does what fits, saves its cursor, and hands `next_step =
'localize-images'` back; the client already re-posts until `done`. Progress
climbs 95 → 99 with the count so the bar never looks stuck, and the settings
step's summary is carried in `$template_data['aae_import_summary']` so the
final message still names the design system and the V3 switch-off.

**Elementor does the file handling.** `templates_manager->get_import_images_instance()->import(['id'=>0,'url'=>…])`
— sanitised SVG, attachment metadata, the `_elementor_source_image_hash` meta —
so a localised image is indistinguishable from one Elementor's own
template-library import would have created. The url-shaped value becomes
`{id:{$$type:image-attachment-id,value:N}, url:null}`, which is exactly what
`Image_Src_Import_Transformer` would have produced had our WXR path ever called
`on_import()`.

Two things it must get right, both measured in `verify-atomic-image-localize.php`
(26 checks, real downloads):

- **Dedupe BEFORE downloading.** `Import_Images::import()` only consults its
  hash meta when the incoming value carries an id — ours never do — so left to
  it the hero image used on eight pages is downloaded eight times into eight
  attachments. The hash lookup (`sha1(url)` against `_elementor_source_image_hash`)
  is done here first, plus a per-import cache; a second import of the same demo
  reuses the library (`reused`, 0 downloads).
- **A dead url is remembered, never retried within the import.** It stays
  url-shaped — the page keeps rendering the hot-link, the state the user started
  from — and is counted ("1 could not be downloaded and stay linked"). Without
  the memory a single 404 makes the step spin forever, since the re-scan on
  every request finds it "pending" again.

**The dialog now appears on EVERY V4 import**, not only a second one — the
image choice applies to a first import as much as a second. `data-aae-v4-in-use`
on the dialog says whether it is also explaining a second import; the page
dialog offers the mode picker only then (nothing to match otherwise).
`run-v4-import.mjs` ticks the box with `V4_IMAGES=1`; `v4-import-e2e.php report`
asserts the outcome with `AAE_E2E_IMAGES=1` (0 url-shaped left, attachments =
downloads, message names the copy) and, without it, that the option off leaves
every linked image linked.

**A timing lesson the extra requests exposed:** the import switches
`legacy_v3` off without claiming `legacy_v3_user_set`, so on a site that still
holds V3 content the Rule-5 ratchet is entitled to bring the tabs back on the
next `admin_init` — and the image step adds several of those after the
switch-off. The 23/23 run had passed "legacy_v3 is off" only because the
switch-off was the LAST request. The assertion now accepts "switched off by the
import, re-armed by the ratchet on a site with V3 content".

### Lottie JSON is copied ALWAYS — a hot-linked Lottie is broken by design (2026-09-20)

"Remote hoile kaj kore na, local hoile kaj kore." Every `e-aae-a-lottie` on the
imported Creative Agency home page failed with **blocked by CORS policy: No
'Access-Control-Allow-Origin' header** while every image beside it rendered.
An `<img>` may hot-link any host; lottie-web fetches its JSON with XHR
(`path: cfg.src`), so the host must opt in, and
`v4sites.animation-addons.com` sends no CORS header (measured: `curl -I` with
an `Origin`, and the browser console). The customer cannot fix someone else's
server, and the same file under their own uploads is same-origin.

So `Atomic_Image_Localize` also copies a remote `source_url` on an
`e-aae-a-lottie` element, **whatever the images checkbox says** — the step now
runs on every V4 import and `enable_images()` carries the checkbox into its
state; a page with no images ticked and no Lotties costs one request that
finds nothing. Not `Import_Images`: it refuses `.json` on a stock site and
trusts the bytes. `download_lottie()` decodes the body, requires `v` +
`layers`, writes the RE-ENCODED document through `wp_upload_bits()` with
`json` allowed only around that one call (Elementor's `Uploads_Manager`
already allows it for an admin on this dev site, so assert the mime set is
*unchanged*, not that json is absent), and writes the same
`_elementor_source_image_hash` meta so one `find_by_hash()` dedupes both
kinds. Same-host, relative and empty sources are left alone; the Lottie
Player child has no source of its own. A Lottie is a CONTAINER, so the walk
falls through into its children after rewriting it.

Tests: `verify-lottie-localize.php` (37 — own fixture, images off; assert
relative to whether the library already holds the file, because the apply
script below leaves it there). `localize-lottie-now.php` runs the same code
over pages imported BEFORE this existed — it fixed the four pages on this
site: 6 files, 0 CORS errors, all six rendering.

### Still open

- **No images in global classes** — a class variant's background image id is
  remapped by nobody, and the localiser walks `_elementor_data`, not class
  posts. Rule for demo builders.
- **The demo host should still send CORS for `uploads/*.json`**
  (`Access-Control-Allow-Origin: *` on v4sites.animation-addons.com, a
  Cloudflare response-header rule or nginx `add_header`). That is the only
  thing that helps a site imported with an OLDER free plugin, and it costs
  nothing.


## A demo's custom post types register AFTER the import that needs them (fixed 2026-09-16)

"CPT content sometimes does not import." Measured on a real demo WXR: the
`aaeptypebilder` definition at item #11, its six `portfolio` posts at #163,
and on a clean site **none of the six imported** — no error, no log line.

`AaeaddonWXRImporter::process_post()` drops any post whose type
`get_post_type_object()` does not know. `CustomCpt_Lite::register_cpt()`
registers the builder's types on `init`, ONCE per request, from
`aae_cpts_032153` — a cache built from definition rows already in the
database. The definitions arrive as items of the same file, so within the
request that imports them the type cannot be registered before the content
that follows. Three things compounded it, all fixed together:

- **The cache was stale AND sticky.** `register_cpt()` returns early on any
  non-empty cache, and only the CPT Builder screen's AJAX handlers cleared
  it. The template importer did clear it — at `install-wp-options`, BEFORE
  the content step. Measured: a re-import with the definition already in the
  DB still imported 0 of 3, until someone opened the CPT Builder.
- **`latest_data()` never saw more than five definitions.** `get_posts()`
  defaults to `numberposts = 5`; a site with six or more CPTs could never
  register the oldest. Now `-1`.
- **`'hidden'` is not a registered status, and stays that way.** WP_Query
  keeps only statuses `get_post_stati()` knows, so the builder's
  `post_status => ['hidden']` query carried NO status clause and returned
  trash too — a trashed definition kept registering its type. The query
  asks for `'any'` now (everything but the internal statuses, an
  unregistered one included). Registering `hidden` was tried first and
  reverted the same day: a generic name in the global status namespace is
  exactly what the WP.org prefix rule flags, and the literal is stored in
  every demo export and read by Pro's `PresetRequires\Engine`, so a
  prefixed name would be a data migration plus a template-server re-export.

The fix is `CustomCpt_Lite::register_from_import()` on
`wxr_importer.processed.post` (fires after `process_post_meta()`, so the
definition's meta is readable): a definition post lands → both caches are
dropped and the types and taxonomies re-registered in the SAME request.
`st-init.php::final_response()` also drops both caches after the content
step, the side of it the old flush should have been on.

**Why it read as "sometimes":** a site that had imported the demo before
already held the definition, so the rebuilt cache included the type and the
content came through — the developer's machine, every time. A clean site
failed every time. A chunk boundary (`newAJAX`) landing between the
definition and the content rescued it by accident on a slow server.

**On a multisite network it is worse, not different.** Both the cache and
the definitions are per-site, so each subsite hits it on its own — and a
fresh subsite has neither `wcf_save_extensions` nor `aae_atomic_extensions`,
so `is_extension_active('custom-cpt')` is false, `class-plugin.php` never
includes the builder, and NO CPT registers at all. The extension must be on
for the subsite before any of the above can help.

Test: `E:\Local Testing\verify-cpt-import-registration.php` (9 checks) —
the unregistered status, the five-cap, the trash exclusion, and a
single-request import with a stale non-empty cache. Run against HEAD it
fails, "5 of 7" and "0 of 3" among them.

## Escaping late — `aaeaddon_kses_builder_html()` and the end of `phpcs:ignore EscapeOutput` (2026-09-16)

The Plugins Team's "variables and options must be escaped when echo'd" reply
listed 27 sites. Their analyser reads THROUGH `phpcs:ignore`, so the 36
suppressed `WordPress.Security.EscapeOutput` sites plus three bare
`// phpcs:ignore` echoes were the population. All are gone: the sniff runs
clean over `inc/` and `widgets/` with **zero** suppressions.

**Most of what this plugin echoes is markup it did not write** — Elementor's
`get_builder_content()`, a theme-builder document, a Loop Item's Twig output,
`the_content` — and `wp_kses_post()` cannot carry it. `inc/Kses.php`
(`Wealcoder\AnimationAddons\Kses::builder_html()`, exposed as the plain function
`aaeaddon_kses_builder_html()` in `inc/helper.php`) is the one escaper for
that, and it was tuned against **every real Elementor render on the dev site**
(22 templates and pages, then the four Loop Filter demos live, HEAD vs now)
until the only difference left was whitespace inside one CSS comment:

- `wp_kses_allowed_html( 'post' )` plus inline SVG (the whole family), iframe,
  video/audio/source, the form family, `<bdi>` (WooCommerce wraps every price
  in it), `<template>`, and the ARIA states core's global list omits.
  **A tag added to the list gets none of kses's global attributes** (`class`,
  `id`, `style`, `data-*`, `role`…) — those are merged into the post list at
  load time only. Copy `$allowed['span']` onto every added tag.
- **`<style>` blocks cannot go through kses at all**: kses turns a stray `>`
  in TEXT into `&gt;`, which breaks every child selector. They are lifted out
  first, their CSS `wp_strip_all_tags()`'d, and put back after.
- **A data `<script>` is kept, an executable one removed WITH its contents.**
  kses alone strips the tag and leaves the source on the page as text. The
  Woo Variation widget's swatch map is `<script type="application/json"
  data-aae-woo-variations>` — three per store page, measured gone under a
  blanket removal, which is why `is_data_script()` exists. `</` inside a kept
  body becomes `<\/`, what `wp_json_encode()` emits anyway.
- **`style` attributes go through `safecss_filter_attr()`, whose property
  list is core's** and lacked `touch-action` / `perspective` /
  `transform-style` (our Nested Slider track), `inset-inline-*` (the Loop
  Filter range slider), `-webkit-line-clamp` / `-webkit-box-orient` (the Post
  Excerpt clamp). `Kses::safe_style_css()` adds them through the
  `safe_style_css` filter hooked around the ONE `wp_kses()` call and removed
  after — a plain `wp_kses_post()` elsewhere on the site is not widened.
- **A value with a function call other than `var/calc/min/max/clamp/url`
  cannot pass `safecss`** — no filter. The Menu's inline
  `--aae-menu-transition: 250ms cubic-bezier(…)` was that; the widget emits
  the DURATION only now and `menu.scss` carries the easing in the fallback
  (`--t: var(--aae-menu-transition, 250ms) cubic-bezier(…)`). `menu.js`
  `parseInt()`s the value, so it reads the same. Compiled copies in
  `assets/atomic/css/menu{,.min}.css` and the widget's own `assets/css` were
  edited in place rather than rebuilt (a build churns `assets/atomic/**`).

**Measuring a page that holds a Loop Grid does not measure the loop items** —
they are escaped INSIDE the render, so the page's "raw" is already post-kses
for them. The honest comparison is the live page, HEAD vs now
(`git stash`, curl, `git stash pop`, curl, structural diff). That is what found
the JSON scripts and `<bdi>`.

**WPCS never treats `Class::method()` as an escaper** — it flags the class
token before it reaches the method name — which is why the helper is also a
plain function, registered in `phpcs.xml.dist` under
`customEscapingFunctions` beside `wp_strip_all_tags` (core has no escaper for
CSS text; `esc_html` would rewrite `a > b`).

Plain values got core escapers: `wp_kses_post( apply_filters( 'the_date', … ) )`,
`esc_html()` on a label, Elementor's own `print_render_attribute_string()` /
`print_text_editor()` / `Group_Control_Image_Size::print_attachment_image_html()`,
`wp_print_inline_script_tag()` for the interaction maps, the menu bootstrap and
the Code Snippet JS — which also fixes a real bug: `wp_strip_all_tags()` was
running over the snippet's CODE, and `strip_tags()` eats everything between a
`<` and the next `>`, so `if ( a < b ) { … } c > d` lost its middle.

The Nav/Menu responsive CSS printers now refuse an element id that is not
`[a-z0-9_-]` before it reaches a selector (the reviewer's one hand-written
note), and print through `wp_strip_all_tags()`.

Suite: `E:\Local Testing\verify-kses-builder-html.php` (45) — keeps, removes,
style properties, filter scoping, and a round trip on three real templates.

Three traps from the session:

- **The call-site rewrite rewrote the wrapper's own body** and the helper
  called itself: every front-end page fataled on memory. If a global replace
  touches the file that DEFINES the thing, exclude it.
- **`git stash` / `stash pop` under `core.autocrlf=true` checks the changed
  files back out as CRLF** — phpcs then reports `+1` on every file. `sed -i
  's/\r$//'` before counting; git normalises on commit either way.
- **The dev site is served by Apache now** (port 10004, behind Local's nginx
  router), so `.htaccess` matters — and `permalink_structure` had been reset
  to plain, which made WordPress write an EMPTY `# BEGIN WordPress` block. Every
  suite that addresses a page by slug 404'd at the web server. Restored to
  `/%postname%/` and the standard rewrite block written by hand
  (`flush_rewrite_rules()` cannot write it from CLI — `got_mod_rewrite()` is
  false there).

## Plugin Check at zero errors — print through CORE, verify through CORE (2026-09-17)

The reviewer's tool is the **Plugin Check plugin** (2.1.0, installed at
`plugins/plugin-check/`), and it does not read `phpcs.xml.dist`: the
`customEscapingFunctions` entry for `aaeaddon_kses_builder_html` and the
`Nonce::check_ajax()` helper were both invisible to it. Measured on the source
tree: **39 errors / 422 warnings**, of which 23 errors were "found
`aaeaddon_kses_builder_html`/`wp_strip_all_tags`" and 265 of 267 nonce warnings
were handlers that DID verify, through the helper. On the built zip it now
reports **0 errors / 105 warnings**. Three rules fall out of it:

- **An `echo` site names a core function or a plain-function printer, never
  a helper that returns a string.** `aaeaddon_print_builder_html( $html )`
  (`Kses::print_builder_html()`) is the echo form of the kses helper: same
  lifting, same allow-list, but each markup segment is `echo wp_kses()`, a
  lifted `<style>` goes through `Kses::print_css()` and a data `<script>`
  through `wp_print_inline_script_tag()`. `aaeaddon_kses_builder_html()` still
  exists for a caller that needs the STRING (a JSON response). Asserted equal
  block for block in `verify-kses-builder-html.php` (59).
- **CSS is printed by WP_Styles, wherever it is printed.**
  `aaeaddon_print_css( $css, $id )` tag-strips, registers a src-less style
  handle `aae-css-<id>`, `wp_add_inline_style()`s it and calls
  `wp_styles()->print_inline_style()` — core's own inline printer, which works
  in the head, the body, the footer and an admin-ajax response. The element's
  id is therefore `aae-css-<id>-inline-css`; the Nav/Menu editor mirrors look
  up that id first and their own bare id second (both `*-responsive-preview.js`
  — rebuilt). The handle's data is cleared after each print, so two prints
  under one id do not repeat; it is never enqueued. There is NO core escaper
  CSS text survives (`esc_html` rewrites `a > b`, kses turns a lone `>` into
  `&gt;`), so this is the only honest route, and `print_inline_style()` is
  what makes the reviewer's tool read it as core's print.
- **A nonce is verified by `check_ajax_referer()` / `wp_verify_nonce()` /
  `check_admin_referer()` in the handler itself**, with
  `Nonce::action( $action, $query_arg )` / `Nonce::action_for( $nonce,
  $action )` deciding only WHICH spelling core checks (current, or the pre-4.2
  one a cached page still posts; garbage → current, so core refuses it).
  `WordPress.Security.NonceVerification` skips any call with `::` or `->`
  before the name, so `Nonce::check_ajax()` — still there, still correct —
  reads as no check at all. 76 call sites rewritten; `verify-ajax-prefix.php`
  (124) scans the tree and fails on any new `Nonce::check_ajax|check_admin|verify(`.

Smaller things the same run found: the ABSPATH guard must be within the
**first 50 raw lines** (`Direct_File_Access_Check` slices before it strips
comments) — six files had it under a long file docblock, and the docblock now
follows the guard; a src-less `wp_register_style()` still wants a version
string or `NoExplicitVersion` fires; `$wpdb->prepare( '… FROM %i', $table )`
is what clears `PluginCheck.Security.DirectDB.UnescapedDBParameter` on a
table-name variable. The zip task now also excludes `.claude/`, `CLAUDE.md`,
`**/presetssss/**` (a stray export with spaces in its file names, read by
nothing) and `verify-*.mjs` in the root.

#### A WHERE built from fragments is "unsafe" to `PluginCheck.Security.DirectDB` (2026-09-17)

`Admin_Rest::query_submissions()` assembled its WHERE from literal fragments
(`$where[] = 'status = %s'`, values in `$args`) and `implode()`d them — every
value went through `prepare()`, and the reviewer's tool flagged it anyway:
`implode` is a NEUTRAL function to that sniff (as safe as its input) and it
cannot track an array built by `[]` appends, so `$where_sql` reads as
"assigned unsafely". A `phpcs:ignore` changes nothing — the tool reads through
them. The shape that passes with no ignore is ONE literal template where every
optional filter is a pair: `( %s = '' OR status = %s )` — the empty filter
makes the left side true and MySQL folds the clause away (EXPLAIN with all
filters empty never visits the values table; with `s` set it does).

Two things that shape needs, both measured:

- **A DATETIME column is type-checked even inside a folded OR.** Under strict
  SQL mode `created_at >= ''` is a hard error, not false, so the comparison
  value must always be a valid DATETIME — the type's range edge
  (`1000-01-01 00:00:00` / `9999-12-31 23:59:59`) when the filter is empty,
  which the OR then discards. Found by the differential probe, not by reading.
- **List every prepare() value literally.** `WordPress.DB.PreparedSQLPlaceholders
  .ReplacementsWrongNumber` counts what it can see: an `array_merge()`, a
  shared `$args`, or a `...$spread` each count as ONE. Two 17-value lists
  are the price of a clean count; Plugin Check reported those two sites as
  warnings until they were literal.

`verify-admin-rest-static-sql.php` (43) is the proof: it `eval()`s the
pre-rewrite method out of `git show HEAD:` and requires identical ids and
totals for sixteen filter shapes, a paged filtered set, an injection-shaped
value, plus the two EXPLAINs. The same shape applies to any future optional
filter here — never go back to fragments.

**Run it on the ZIP, not the tree:** `E:\Local Testing\plugin-check-run.php` (recovered from the scratchpad 2026-09-17) (a
subclass of `Abstract_Check_Runner` with `allow_runtime_checks()` false)
takes a directory; the tree carries `.eslintrc`, `phpcs.xml.dist` and the
export folder, all of which are errors there and absent from the package.
What stays on the zip: 63 `aae/…` / `aae_form/…` hook names (Tier 3 with the
option keys), the documented direct queries, the readme title ≠ header
"Animation Addons", and a >2,500-character readme description.

**DANGER — a codemod that writes `preg_replace_callback()`'s result must
refuse a non-string.** One bad regex made every replace return `null`, the
`$s !== $o` test was true, and `file_put_contents( $f, null )` emptied 26
files in one run. Everything came back from HEAD (the user had just
committed), and two edits had to be redone. Compile every pattern first,
refuse to write `''`, and never combine "changed?" with "valid?" in one test.

## The public surface — what a visitor can reach, and the rules it keeps (2026-09-17)

Nine `wp_ajax_nopriv_` actions (live search, Mailchimp subscribe, popup content,
loop-grid page, post shares, post reaction, loop-builder load-more/load-page,
plus their pre-4.2 aliases) and three public REST routes (form token, submit,
upload). `E:\Local Testing\verify-public-endpoints.php` (14) drives them
in-process as a logged-out visitor; `scratchpad/cap-audit.php` reflects over
every registered `wp_ajax_*` callback and reports nonce/capability per handler
(120 admin handlers: all both). Rules every public handler keeps:

- **The front-end nonce proves nothing about the sender** — it is printed on
  every public page. So each handler validates its TARGET (a real published
  post the visitor may read; a value that becomes a meta key is whitelisted)
  and carries a **per-visitor limit** where it writes or costs:
  `aaeaddon_public_counter_throttled()` (one per window — a vote) or
  `aaeaddon_public_rate_limited( $bucket, $limit, $window )` (N per window —
  a search, a subscribe). Both in `inc/hook.php`, keyed by hashed IP+UA.
- **The SAVED document is the authority, never the request.** Three loopholes
  closed this pass, all the same shape: loop-builder `template_id` rendered any
  document by number (now `Template_Manager::is_public_loop_template()` —
  published `wcf-addons-template` of type `loop-builder`); Mailchimp `listId`
  / `doubleOpt` / `listTags` were read from the request BEFORE the widget
  (now the widget wins whenever `postId`+`widgetId` resolve); the Mailchimp
  editor endpoint wrote the site-wide API key with `edit_posts` (now
  `manage_options` for the write only).
- **A request value that becomes a PATH is `sanitize_key()`, never
  `sanitize_text_field()`** — the latter keeps `../`. The icon-pack delete
  handler was one `id=../../..` away from `WP_Filesystem::delete( uploads/.., true )`.
- Free evaluates no PHP: Code Snippet only fires `wcf_code_snippet_execute_php`;
  the Formula field is a hand-written parser. No eval/exec/unserialize-of-input
  anywhere; every redirect is `wp_safe_redirect()`; every `$wpdb` call is
  prepared or literal (`%i` for table names).

## The PRO surface — audited the same way (2026-09-20)

Same three instruments as free (`scratchpad/cap-audit.php` reflected over
Pro's registered `wp_ajax_*` callbacks, Plugin Check 2.1 static checks over
the tree, every public entry point read), Pro commit `7ae363a9`. What it
found, and the rules it leaves:

- **Pro's Mailchimp `Ajax_Handler` is a free-4.1 fallback and nothing else.**
  Free owns `aaeaddon_mailchimp_api` / `_list_fields` / `_ajax` (its editor
  bundle is the only caller of the first two, and free's subscribe carries the
  hardening); free registers at `plugins_loaded` 10 and Pro at 11, so wherever
  both are hooked free answers first and `wp_send_json()` ends the request.
  Pro's copies had become a latent FATAL — they referenced
  `Widgets\Mailchimp\Mailchimp_Api` relative to the add-on's namespace, a
  class that stopped existing at the namespace rename — masked entirely by
  that ordering. **A relative class reference that crosses the plugin
  boundary must be written fully qualified**; the namespace rename turned
  every such reference into a name nobody declares. Pro now registers only
  the subscribe handler and only `if ( ! has_action( 'wp_ajax_aaeaddon_mailchimp_ajax' ) )`.
- **An editor-only endpoint is never `nopriv`, and a nonce alone authorises
  nothing.** `get_terms_by_taxonomy` (every term of any taxonomy, logged out)
  and the dynamic-tags autocompletes (titles of drafts and private posts, on
  a nonce with no capability) both take `edit_posts` now.
- **A REST route open to `edit_posts` may not write a site option.** The
  YouTube `/status?key=` route replaced — and on a failed ping deleted — the
  site-wide API key for any editor user; the writes are `manage_options`.
- **Never `unserialize()` a remote body.** `Template_Dependencies` did, over
  plain HTTP from api.wordpress.org; it is core's `plugins_api()` now.
- Still true and re-read: the licence-deactivate REST route (`__return_true`
  permission, authorised inside by the site's own key via `hash_equals`),
  post reactions and post rating (published post + throttle), the speed-panel
  token (post-bound), the PHP snippet path (`edit_plugins` +
  `DISALLOW_FILE_MODS`, `manage_options` on save, CPT `supports => title`
  only so no other role can set `code_type`), every `$wpdb` call prepared
  or literal, no file write from request input, no eval outside the snippet.

Plugin Check on the Pro TREE reads 209 errors / 496 warnings and most of it
is not for us: `plugin_updater_detected`, the commercial licence header,
`load_plugin_textdomain`, the 63 hook names — Pro is not a wp.org plugin.
The 149 `OutputNotEscaped` are widget `echo`s of builder-authored settings
and Elementor render-attribute strings; no request-derived value reaches
`echo` unescaped (grepped, and `get_search_query()` escapes itself). Left:
`sslverify => false` on the custom-font download in `hook.php` (import time,
admin) and `'timeout'`-less `wp_remote_get`s in the YouTube cache.

## Elementor's atomic YouTube / Tabs handlers never run on a V4-only page (fixed 2026-09-17)

"atomic video widget, popup e frontend e kaj kore na" — and it was Elementor's
`e-youtube`, not ours, and it was broken OUTSIDE the popup on the same page
too. Measured on 4.2.4 (unchanged on Elementor `main`, 2026-07-29):

- `youtube-handler.min.js`, `tabs-handler.min.js`, `tabs-preview-handler.min.js`
  and `atomic-widgets-action-link-handler.min.js` are entries of Elementor's
  `frontend` webpack build, compiled with `runtimeChunk: 'webpack.runtime'`.
  Each file is a bare chunk — `self.webpackChunkelementorFrontend.push([…])`
  — whose entry only executes once `webpack.runtime.js`
  (`elementor-webpack-runtime`) has installed the chunk loader.
- They are registered with `elementor-v2-frontend-handlers` (+ Alpine) as
  their only dependency. The runtime rides along on a classic page because
  every classic element declares `elementor-frontend` as a global script; an
  ATOMIC element returns `[]` from `get_global_scripts()`. So a page built only
  from V4 elements — every AAE Popup template, every V4 demo — never loads it,
  the chunk sits in a plain array, `register()` never runs, and `e-youtube`
  renders an empty `div` with nothing in the console. One classic container on
  the page "fixes" it, which is why it reads as intermittent.

`Atomic\Compat\Elementor_Chunk_Runtime` (free, wired from `Atomic\Bootstrap`)
adds `elementor-webpack-runtime` to those four handles' `deps` on
`elementor/frontend/after_register_scripts`. A DEPENDENCY, not an enqueue on a
hook — it holds for a popup enqueued at wp_footer 3, an admin-ajax render and a
theme-builder template alike — and it costs 5.8 KB on exactly the pages that
print one of the handlers. Webpack's runtime replays chunks already pushed, so
print order would not even matter, but WordPress orders the dependency first
anyway. No-op once Elementor fixes it upstream.

AAE's own `e-aae-a-video` was never affected: `video.js` is a self-contained
bundle that calls `elementorV2.frontendHandlers.register` directly. Test:
`E:\Local Testing\verify-elementor-chunk-runtime.mjs` (12) — a V4-only fixture
(`make-video-popup-page.php`, cleaned after) with `e-youtube` and our video
both inline and inside an AAE Popup; asserts the legacy runtime is absent, the
runtime chunk present, both YouTube players built, our video playing inside
the opened popup, and a control page not paying for the runtime. The registry
half is asserted through PHP (`check-elementor-chunk-deps.php`) because this
dev site is not always V4-only: with any v3 AAE extension on, `wcf--addons-ex`
depends on `elementor-frontend-modules` and the runtime ships everywhere anyway.

**Popup close: embedded players are PAUSED, never muted** (Pro `popup.js`,
same day). `silenceFrame()` sent `mute` + `pauseVideo` to a YouTube frame and
`setVolume:0` + `pause` to Vimeo, and a mute sent into a cross-origin frame is
permanent — the visitor's own mute state in there is unreadable, so `restoreMedia()`
could never undo it the way `__aaeMutedBefore` does for a real `<video>`. Every
re-open came back silent ("popup close korle sound off hoye jay"). A paused
player makes no sound. `verify-popup-media-embeds.mjs` (8): play `e-youtube` +
`e-aae-a-video` in a popup → ✕ → re-open, read the players through `YT.get()`,
assert paused and still unmuted. Its fixture uses a 10-minute clip — the
widget's default 15 s one ENDS during the waits and reads as state 0.

## Query profile — what one request costs, and the six things that cost it (2026-09-17)

`E:\Local Testing\profile-queries.php /path/ [--ajax "action=…"] [--admin]`
(`profile-queries.sh` runs it twice and reports the warm run) boots one URL
with `SAVEQUERIES` and attributes every query to the **first non-core frame
walking outward from wpdb** — a query Elementor makes inside our `wp_head()`
is Elementor's, one our widget makes inside Elementor's render is ours. The
old "innermost plugin frame" rule blamed 344 of the home page's queries on
`templates/header.php:15`, which is a `wp_head()` call. Measured warm, both
plugins together were **10–15 % of queries and ~10 % of query time** on every
page shape; Elementor is 60–70 %. Six repeatable wastes were found and fixed:

| | was | fix |
|---|---|---|
| Loop Grid card N+1 | 2 queries per card (attachment post + meta), page AND every AJAX page | `update_post_thumbnail_cache( $query )` in `Aaeaddon_A_Loop_Item::print_content()` |
| Pro option lists on the front end | `page-loop-settings.php` 30-post WP_Query ×3–5 per request, `scroll-indicator.php` `get_pages()` every request | `is_admin() ? … : []` — the control must exist, its options need not |
| Post views counted twice | free `aaeaddon_set_postview` + Pro's counter on the same key, 3 writes per view | free stands down when Pro's function exists |
| 8 absent-option reads | one miss query per request per name without an object cache | `Key_Bridge::EVERY_REQUEST` primed once via `wp_prime_option_caches()` in `boot()` |
| theme-builder resolver | `fields => ids` + `get_post_meta()` per template per TYPE | `update_meta_cache( 'post', $ids )` after each resolver query |
| Code Snippet "before/after content" | printed on every `loop_start` — inside every loop-grid card, Pro's or ours | main-query only + once-per-location latch |

Ours after: home 43→35, blog demo 66→47, store 84→53, single 69→50, category
57→36, loop-grid AJAX page 40→27.

**Two things Elementor does that make a widget's render cost what it does:**
`define_props_schema()` is NOT cached — `Has_Atomic_Base::get_props_schema()`
calls it on every `get_atomic_settings()`, so a DB read inside it (Post
Image's `get_the_post_thumbnail_url()`) runs once per card; and a document's
CONTROLS are registered on the front end (`get_settings_for_display()`
filters by them), so anything computed into an `options` array runs for
every visitor. The atomic Menu widget's 15–35 ms is core's
`wp_get_nav_menu_items()` priming ALL meta of every target page,
`_elementor_data` included — every theme's menu pays it.

**Not fixed, worth knowing:** Pro's Stats dynamic tag counts by loading every
id (`posts_per_page => -1` then `count()`); the Post Rating average loads every
rating post to average it; `register_uninstall_hook()` costs one
non-autoloaded read per request (`uninstall.php` costs none).

**The editor does not load posts forever.** `E:\Local Testing\probe-editor-requests.mjs`:
45 s idle = heartbeat only; selecting the grid = nothing of ours; a
`per_page` change = one burst of `aae_loop_filter_preview` (one per filter
widget), then silence. `loop_post_data` never fired.

### Elementor Pro Loop Grid / Loop Carousel beside AAE's — measured, not assumed

`E:\Local Testing\verify-epro-loop-conflict.mjs` builds `/aae-conflict-check/`
(`scratchpad/make-conflict-page.php`: Pro Loop Grid with load-more, Pro Loop
Carousel, core Nested Carousel, AAE atomic Loop Grid with pagination, AAE
Nested Slider) and drives all five on the front end and in the editor. AAE's
Nested Slider is transform-based and never touches Swiper; the atomic
widgets register handlers by element type. What IS a conflict:

- **The v3 Loop Builder stands down entirely when Elementor Pro is active**
  (`widgets/loop-builder/init.php`, commit `cd73bfd7`) because its document
  type is also called `loop-item` — but the v3 `aae--loop-grid` WIDGET stays
  registered, so a page saved with it **fataled** on its first render after
  Elementor Pro was activated (`Class Query_Manager not found`, white page).
  `widgets/loop-grid.php::render()` now renders nothing when the module is
  absent. The Loop Builder tab and its templates' Type column still vanish
  under Pro — the "mark, never remove" rule from the legacy-tabs section is
  not honoured there, and the proper fix (rename the document type, migrate
  `_elementor_template_type`) is a data migration nobody has decided on.
- `aaeaddon_filter_search_by_date_and_category` and the loop builder's
  `pre_get_posts` are main-query only; our `posts_clauses` is scoped by query
  vars; nothing of ours filters Pro's loop queries.

## WPML — the atomic (V4) widgets and Custom Fields, verified against the real plugin (2026-09-22)

`inc/wpml-manager.php` hand-lists the classic widgets' text controls. The
atomic line is DERIVED instead: `inc/wpml-atomic.php` (`Atomic_Widgets::map()`)
walks every registered `e-aae-a-*` element's `get_atomic_controls()` +
`get_props_schema()` and emits one `wpml_elementor_widgets_to_translate`
entry per type — a text / textarea / inline-editing / `aae-inline-text`
control bound to a string-family prop (through a `string|dynamic` union),
no enum, no identifier-shaped name (`SKIP_NAMES` / `SKIP_SUFFIXES`), line
lists (`options` / `choices` / `buckets`) as AREA, containers with an
`elType` twin. A widget shipped later is covered the day it ships. Pro's
Custom Fields side (`Fields\Integrations\Wpml`) is documented in
`pro/docs/fields/platform.md` → "WPML".

WPML 4.6.8 + String Translation 3.2.4 are INSTALLED on development.local
(from `D:\gpl subscriptions downloads`; no licence key needed — it gates
updates and ATE only; `scratchpad/wpml-activate.php` + `wpml-setup.php`
did the setup: en default, bn active, `?lang=` mode, classic translation
editor). `E:\Local Testing\verify-wpml-live.php` (50) drives WPML's own
classes end to end; `verify-wpml-new-strings.php` (43) is the same contract
on stubs. Three rules came out of the live run, each measured:

- **A field is a `>` PATH into the saved `{$$type, value}` envelope, never
  the bare prop.** `WPML_Elementor_Translatable_Nodes::get()` does
  `Obj::pathOr( …, explode( '>', $field ), $element['settings'] )` and keeps
  only a string; a bare name lands on the array and is skipped in silence —
  the first map was invisible to WPML. `TEXT_PROPS` carries the path per
  prop-type key (`string`/`html`/`escaped-html` → `value`, `html-v2` →
  `value>content`, `html-v3` → `value>content>value` AND `value` for the
  Elementor 4.3 shape, both under one `field_id` so the string keeps its
  name across the update — WPML's own e-heading entry does the same).
- **Never VISUAL for an inline text.** WPML `wpautop()`s a one-line VISUAL
  translation when it writes it back (`StringFormat::useWpAutoP`), so a
  heading came back as `<p>…</p>`. `inline-editing` is LINE, `html` /
  `aae-inline-text` are AREA.
- **WPML < 4.7 never reaches an atomic CONTAINER's own text** —
  `Node::isTranslatable()` accepts elType `widget` / `container` only. That
  is WPML's gap (4.9+ reads e-flexbox and friends; the elType twin is for
  them); the suite's assertion flips when a newer WPML registers it.

Proven in the real UI too: page 20911 "AAE WPML demo" → WPML's classic
Translation Editor lists "Advanced Heading: Content", "Search Input:
Placeholder", "Filter Apply: Label" → Save & Close → bn post 20912 carries
the translations INSIDE the envelopes → `/aae-wpml-ডেমো/?lang=bn` renders
them (screenshots in `E:\Local Testing\_shots\`).

Two things about running that WPML build here: it predates Elementor 4 and
PHP 8.3, so `mu-plugins/aae-wpml-legacy-shim.php` stubs the removed
`Elementor\Core\Schemes\Color` its Language Switcher widget fatals on and
turns `display_errors` off (its deprecations otherwise land inside every
admin-ajax JSON body and the editor never boots) — delete the shim with the
plugins; and its notices print AHEAD of a child probe's JSON, so
`verify-fields-modules.php` / `verify-admin-extension-cards.php` parse the
LAST `{…}` block now. `verify-lazy-load.php front` reads ~20 KB higher with
WPML active (`inc/wpml-manager.php` + `compatible/wpml.php` load) — measure
budgets with it deactivated.

## WPML — the twelve user stories, and RTL (2026-09-22)

`E:\Local Testing\verify-wpml-stories.php` (47) builds a bilingual site the
way an owner does — category + posts with bn translations, a WP menu and its
translated twin, a page with a heading, the Menu widget, an imported Nav, a
Loop Filter, a Loop Grid, a Result Count, a Form, a popup trigger and a
builder header — translates it through WPML's own editor path and reads the
rendered pages back. Every story is a report from WPML's forum or
StackOverflow. **Six were real**, and each is a shape to watch for:

| # | report | cause | fix |
|---|---|---|---|
| 1 | "the translated page shows the theme's default header" | a template's TYPE and display conditions are post meta WPML does not copy unless declared | `wcf-addons-template-meta_{type,location,splocation}` + `_aae_v4_popup_{chrome,auto}` are `action="copy"` in Pro's `wpml-config.xml` |
| 2 | "a header assigned to About does not show on À propos" | a specific-page condition stores the id the builder picked — the DEFAULT language's post | `Aaeaddon_Theme_Builder::current_post_ids_for_conditions()` matches the viewed post's translations too |
| 3 | "the popup opens in English on the French page" | a trigger's target id is copied into the translated page's data | `Popup\Registry::localize_id()` at RENDER time — never inside `parse_post_refs()`, which is cached per host post |
| 4 | "load more comes back in the wrong language" | WPML reads admin-ajax's language from `$_REQUEST['lang']` and otherwise a cookie a PHP page view wrote — missing or stale behind a page cache | `Aaeaddon_A_Loop_Grid::ajax_url()` puts the page's language on the endpoint URL |
| 5 | "the imported menu is untranslatable" | a Nav item's label is edited INLINE on the canvas, so it has no panel control and a panel-driven scan never saw it | `Atomic_Widgets::canvas_edited()` offers every `html-v3`/`html-v2` prop |
| 6 | "I changed a translation and the page still shows the old text" | WPML writes the translated `_elementor_data` with a bare `update_post_meta()`, so no document save runs and `_elementor_element_cache` replays the previous one | `WPML_Manager::invalidate_render_cache()` on `wpml_pb_finished_adding_string_translations` |

**A DERIVED prop must not be offered twice.** `content_html` is recomputed
from `content` on every render, so translating it lists one heading twice and
the translation is overwritten at render; `canvas_edited()` skips a
`<base>_html` whose `<base>` is itself offered.

Confirmed working with no change, and worth not re-investigating: the Menu
widget stores a menu SLUG and WPML's `wp_nav_menu_args` filter swaps it for
the translated menu; the Loop Grid's category chips resolve to the translated
term; a filter link keeps `lang=`; a form submit from the translation is
accepted (the identity is shared); the translated page carries its own
Elementor CSS.

**Fixture traps** (each reads as a product bug): a translated TERM is only
deletable with its own language active (WPML's `get_term` filter maps an id to
the current language's term); a nav menu's items must be added with that
menu's language active, and `wp_get_nav_menu_items()` answers `[]` while the
term's `count` is 0 — a CLI insert does not update it; and WPML re-applies
every package it has touched on each
`wpml_pb_finished_adding_string_translations` **within one request**, so a
suite that hand-edits a translation and then translates something else loses
the edit. In the product each save is its own request, which is why the
re-translation story runs in a child process.

### RTL — and the stylesheets that were built and never served

`verify-wpml-rtl.php` (12). Both plugins BUILT `-rtl.css` twins for part of
their atomic stylesheets and **nothing ever served one**:
`wp_style_add_data( $handle, 'rtl', 'replace' )` appeared nowhere in either
tree, so an Arabic or Hebrew site was sent the LTR sheet and every physical
`left` / `margin-right` in it pointed the wrong way.

- `Atomic::add_style_rtl()` declares it at all three registration points (the
  front-end registrar, the preview-context late registration,
  `register_editor_style()`), passing the widget's own base path so a PRO
  widget's twin is found where it lives. It sets `suffix` when the `.min.css`
  was registered — WP_Styles turns `<name>{suffix}.css` into
  `<name>-rtl{suffix}.css`, so without it production asks for a file that is
  not there. A twin that is not on disk is left alone.
- Free's widget SCSS is built by **gulp**, not wp-scripts, so it had no twins
  at all. `gulp rtl:atomic-css` (gulp-rtlcss, already a dependency) runs
  between `compile:atomic-scss` and `minify:atomic-css`, so the minified twins
  are produced too. 25 sheets in free, 4 in Pro.
- **`WP_Styles` caches the direction on itself at construction**
  (`get_bloginfo('text_direction')`), so a suite that flips the locale must
  also set `wp_styles()->text_direction = 'rtl'` — without it a correct
  implementation reads as broken.

### The Arabic demo — where you LOOK at the RTL work (2026-09-22)

`E:\Local Testing\make-wpml-arabic-demo.php build` publishes `/aae-arabic-demo/`
and its Arabic translation (`?lang=ar`), and
`verify-wpml-arabic-demo.mjs` (24) asserts them against each other. Both
documents come out of ONE tree builder fed two copy dictionaries, so they are
structurally identical and only the words differ — which is what makes every
assertion RELATIONAL. A suite that froze a pixel value would pass on a page
that never flipped.

Measured, English against Arabic on the same page: the icon list's icon at
x=34 vs x=1230 (the label at 60 / 1065); the progress bars anchored `left` vs
`right` at the same 82 / 64 / 91; the accordion glyph and the submit button's
arrow each on the other side of their words; the six AAE stylesheets on the
page served as `-rtl` twins with the LTR sheet NOT printed beside them.

Two things `build` does because the demo is worthless without them:

- **Arabic has to be an ACTIVE WPML language.** There is no
  `SitePress::set_active_languages()`; the writer is
  `wpml_get_setup_instance()->set_active_languages( array( … ) )`
  (`WPML_Installation`), and it takes the WHOLE active set — codes left out are
  switched off.
- **`is_rtl()` reads the direction out of the LOCALE'S .mo file.** Without
  `wp-content/languages/ar.mo` WordPress answers `dir="ltr"` on a perfectly
  good RTL site, no `-rtl` twin is ever asked for, and the implementation reads
  as broken. `wp_download_language_pack( 'ar' )` installs it.

**WPML 4.6.8 cannot translate Elementor's OWN atomic widgets, and the demo is
shaped around that.** Measured on the live map: `e-heading`, `e-paragraph` and
`e-button` are absent from `wpml_elementor_widgets_to_translate` while every
`e-aae-a-*` is present (ours are derived). So a page whose headlines and
running text are core atomic widgets has no translatable strings for them at
all — WPML's own gap, closed in 4.9. The Arabic side is therefore a real WPML
translation (same trid, `source_language_code` en) carrying its OWN Elementor
tree, which is WPML's "translate independently" route and what a studio does
for a landing page anyway.

**Screenshot trap, and it is the theme's, not ours:** hello-animation runs GSAP
ScrollSmoother, which pins `#smooth-wrapper` and translates `#smooth-content`
instead of scrolling the document — so `fullPage: true` captures one screen and
white below it, and anything waiting on a scroll-triggered runtime (the
progress fill) never fires. Kill the smoother and unpin the wrapper first.
Also: an accordion item carries BOTH glyphs and hides one with `display:none`,
whose rect is 0×0 AT THE ORIGIN — measuring the first match reports the origin
and reads as a broken page.

### The admin screens go blank when the browser translates them

The dashboard was fixed for this in 2026-09-20 (see the `NotFoundError` row in
[Common breakage points](#common-breakage-points)). **Nine more React mount
points had never been given the same guard**: free's Post Type Builder,
Custom Fonts (two) and Custom Icons (two), and Pro's Custom Fields builder,
AI & Connections and Animation Builder (two). All nine carry `translate="no"`
+ `.notranslate` now, and `verify-wpml-rtl.php` scans BOTH plugins for a
printed `<div id="…">` whose id a React entry point mounts into and fails on
any that lacks it — an ancestor's guard counts, since it inherits.

## Prefix rules for new code — `aaeaddon_` (Tier 1 shipped 2026-09-16)

The Plugins Team's "Generic function/class/define/namespace/option names"
reply (analyser: `clb` 9, `wxr` 14, `aae` 116, `wcf` 149, 17 named items) is
answered in three tiers; this is the first. The full plan — key map, two-phase
option bridge, consent migration, the namespace rename to
`Wealcoder\AnimationAddons\` — is `.claude-vscode\plans\aae-and-aae-pro-cozy-hellman.md`
and item 37 of `C:\Users\UseR\Pictures\aae-fixing.txt`.

**Every NEW global symbol uses `aaeaddon_` / `AAEADDON_` / `aaeaddon-`:**
functions, `wp_ajax_*` actions, script/style handles, transients, cron hooks,
option keys, JS globals. Never `aae_` or `wcf_` for anything new — those are the
three-letter legacy families the reviewer counts. Never register a
`wp_ajax_` action without the prefix; `verify-ajax-prefix.php` (77) greps the
tree for the old generic spellings and fails on any registration that is not
an `Ajax_Alias` line.

**Renaming a shipped admin-ajax action goes through `inc/Ajax_Alias.php`:**

```php
\Wealcoder\AnimationAddons\Ajax_Alias::register( 'old_name', 'aaeaddon_new_name', $callback, $nopriv );
```

Both names reach the one callback; the old one fires
`aaeaddon/ajax_alias/deprecated_call` and logs under `WP_DEBUG`. It is
deliberately NOT `_deprecated_hook()` — that `trigger_error()`s into the JSON
response on any dev site with `WP_DEBUG_DISPLAY`. The alias exists because a
page cache or JS-combine plugin keeps serving the previous bundle, which posts
the OLD action, until the site owner purges: front-end (`nopriv`) aliases
(`live_search`, `clb_load_more`, `clb_load_page`, `mailchimp_api`) are removed
in **4.4**, admin-only ones in **4.3** — each call site carries the date.

**Three things that were flagged and are kept, with the reason to give:**
the GSAP-family handles (`gsap`, `ScrollTrigger`, `SplitText`, …), `select2`,
`codemirror-*` — conventional library handles shared with Elementor Pro so the
library loads once; the `wxr_importer.*` hooks — the vendored humanmade
importer's API, and **Elementor core hooks them by name**
(`AaeaddonWXRImporter.php` `remove_action`s Elementor's callback); dashboard slugs,
widget names, control/prop names, option and meta keys — customer data, Tier 3
or never.

**What Tier 1 found while renaming:** `clb_get_template_preview` had never
worked (registered on Elementor's ajax manager, posted to admin-ajax as a plain
action — now a real `wp_ajax` action); `save_setup_wizard_settings` wrote any
option name the request carried with no allow-list and had no caller (deleted);
`assets/config.php` and `assets/js/atomic-editor.js` were dead files (deleted);
the `aadaddon_*` transient typos and `aadaddon/st/import_memory_limit` filter
are `aaeaddon_`. Pro's twins (`admin-post-rating` handle, `weather_*`
transients, `handle_post_rating_submission()`) were renamed in the same pass
and Pro answers `aaeaddon_mailchimp_api` beside the old name.

**Built files:** `assets/src/js` → `assets/js` is gulp `compile:js` +
`minify:js` in **development** mode (the committed bundles carry
`//# sourceMappingURL`; `--production` strips it and dirties every file).
Rebuild, then `git checkout --` every built file whose source you did not touch
— the run rewrites all of them.

## The namespace is `Wealcoder\AnimationAddons\` — and `WCF_ADDONS\` is an alias (2026-09-16)

Every file under `inc/` (450), `widgets/` and `class-plugin.php` declares or
imports `Wealcoder\AnimationAddons\…` (the reviewer's vendor\product shape);
`composer.json` maps it to `inc/`. **Nothing in this plugin may spell the old
root again** — `verify-namespace-alias.php` fails on any symbol-shaped
`WCF_ADDONS\` left outside `inc/Compat/namespace-alias.php`. The global class
`WCF_ADDONS_Plugin` and the `WCF_ADDONS_*` constants are NOT part of this:
their prefix is `WCF_ADDONS_` (ten characters) and Pro reads the constants on
57 lines. (The admin menu slugs were left alone at this point and renamed in
*Prefix pass 2* below, behind `Admin_Page_Alias`.)

**Why the old root still resolves.** Pro is updated by hand, weeks after a
wp.org auto-update; the released Pro imports 39 free classes on 159 lines
(`use`, `extends`, trait `use` inside class bodies, static calls). So free
keeps ONE literal `WCF_ADDONS\` in source: an `spl_autoload_register`
callback (appended, so Composer answers the new names first) that, asked for
`WCF_ADDONS\X`, `class_exists()`es `Wealcoder\AnimationAddons\X` — which makes
Composer load it — and `class_alias()`es the old name to it. Covers classes,
interfaces and traits. Two things an alias does NOT do, both measured and
both harmless here: `get_class()`/`::class` report the REAL name (Pro
compares no class names as strings), and a class in a `class-*.php` file that
is not PSR-4 loadable under either spelling resolves only after its file is
`require_once`d by path — which is exactly how Pro reaches those five.

**Pro carries the mirror image** (`pro/inc/Compat/namespace-alias.php`,
required at file-load time in `animation-addons-for-elementor-pro.php`):
asked for a `Wealcoder\AnimationAddons\X` nobody loads, it aliases the OLD
`WCF_ADDONS\X` if that exists — so the new Pro also runs on free 4.1. Pro's
159 imports now spell the new root; its own two `namespace WCF_ADDONS` files
(`inc/global-elements.php`, `inc/health-status.php`) moved to `WCFAddonsPro`
— and `global-elements.php` needed an explicit
`use Wealcoder\AnimationAddons\WCF_Theme_Builder;` because it had been
reaching that class UNQUALIFIED through the shared namespace. The dead twin
`widgets/button.php` is deleted. **Both loaders carry a `static $busy`
re-entrancy flag**: with both installed, a class that exists under NEITHER
spelling would otherwise bounce free→Pro→free forever.

**A trap on this machine — Windows is case-insensitive.** Ask Composer for a
name that does not exist but whose PSR-4 path matches an existing file in a
different case (`Wealcoder\AnimationAddons\Admin\Dashboard` →
`inc/admin/dashboard.php`) and it INCLUDES that hand-required file a second
time: "Cannot declare class … WCF_Admin_Init". Never probe the alias with a
guessed class name; read the names off the old Pro tree.

Three suites, all in `E:\Local Testing`:

- `verify-namespace-alias.php` (21) — Composer alone refuses the old name and
  the alias file answers it (child processes, so the negative is real); the
  source scan; the 39-name contract read off the old-Pro worktree; alias
  identity; no serialised `O:"WCF_ADDONS\…"` object in `wp_options`.
- `verify-namespace-skew.php oldfree | oldpro` (19 each) — boots WordPress
  with `WP_PLUGIN_DIR` pointed at a junction folder in `%TEMP%\aae-skew\`
  where ONE plugin is a `git worktree` of its pre-rename commit
  (`free-old` = free `d31a1f3a`, `pro-old` = Pro `e5ea9863`). Both
  directions must stay green until Pro requires free ≥ 4.2.
- The regular suites are unaffected: ajax-prefix 77, kses 45, seam 146,
  readouts 85, post-excerpt 27/18, canvas-parts 16, instant 28.

## Every `AAE_*` / `WCF_*` CLASS is `Aaeaddon_*` (2026-09-16)

Same review item, the other half of it. 203 classes, traits and interfaces
carried one of the three-letter families in the NAME, whatever namespace they
sat in; all 203 are renamed by one rule — **`Aaeaddon_` + the name with its old
`WCF_ADDONS_` / `WCF_` / `AAE_` stripped**. `AAE_A_Loop_Grid` →
`Aaeaddon_A_Loop_Grid`, `WCF_Theme_Builder` → `Aaeaddon_Theme_Builder`,
`WCF_ADDONS_Plugin` → `Aaeaddon_Plugin`. **A new class NEVER carries `AAE_` or
`WCF_`** — `verify-class-rename.php` fails on any declaration that does.

**One pair could not follow the rule, and it is the only exception.**
`AAE_Post_Handler_Trait` and `WCF_Post_Handler_Trait` are two near-identical
copies in the SAME namespace, so both cannot become
`Aaeaddon_Post_Handler_Trait`. The one Pro builds on (21 references) and free's
Loop Grid widget use keeps the plain name; the older copy — four v3 widgets
here, nothing in Pro — is `Aaeaddon_Post_Handler_Legacy_Trait`. **Do not merge
them**: they differ, and a rename is the wrong place to change behaviour.

**Two compat files, and only they may spell an old class name.**
`inc/Compat/class-alias-map.php` holds the 203 pairs;
`inc/Compat/namespace-alias.php` now translates the NAMESPACE and the CLASS
NAME in one lookup, so `WCF_ADDONS\WCF_Post_Query_Trait` (the shipped Pro) and
`Wealcoder\AnimationAddons\WCF_Post_Query_Trait` (a Pro built between the two
renames) both land on `…\Aaeaddon_Post_Query_Trait`. It reads the map only when
a miss actually carries an old class prefix — an ordinary miss is two
`strncmp()`. Pro carries the exact inverse map and the mirror loader; the suite
asserts the two maps are flips of each other, because a pair on one side only
resolves in one skew direction and fatals in the other.

**The classes are NOT PSR-4 reachable** (they live in `class-*.php`), so an
alias exists only once the boot has `require_once`d the file. Unchanged from
the namespace rename, and it is how Pro has always reached them — but it means
a suite that probes an old name must require the file **by its CURRENT
declaration**: `verify-namespace-alias.php` searched for the pre-rename `class
<short>` and reported four working aliases as broken until it was taught to
translate through the map first.

**Four files were renamed with their class** — the only four whose filename WAS
the class name, i.e. the only four Composer could load by PSR-4:
`inc/Aaeaddon_Post_Handler_Trait.php`, `inc/Aaeaddon_Post_Handler_Legacy_Trait.php`,
`inc/Aaeaddon_Extension_Widgets_Trait.php`,
`inc/Atomic/Presets/Aaeaddon_A_Preset_Picker_Control.php`. Every other file name
is unchanged, which is what keeps Pro's five by-path `require_once WCF_ADDONS_PATH
. 'inc/AtomicWidgets/…'` calls working. No `composer dump-autoload` is needed —
the plugin's own tree is PSR-4 only, and the classmap holds dev packages.

### The two shims this rename is allowed to keep

Nothing else. Both are guarded on both sides, so whichever plugin loads first
wins and the other stands down.

| shim | where | why |
|---|---|---|
| `class_alias( 'Aaeaddon_Plugin', 'WCF_ADDONS_Plugin' )` | free bootstrap, right after the class | the name everything OUTSIDE uses to ask whether free is installed — Pro's boot gate, Pro's diagnostics, the Crowdy theme's "essential plugins" panel |
| `wcf_addons_get_saved_template_list()` → `aaeaddon_get_saved_template_list()` | `inc/helper.php` | Pro calls it on seven lines with **no `function_exists()`** around any of them |

**PHP has no `function_alias()`** — `class_alias()` has no function twin outside
the `runkit7`/`uopz` PECL extensions, which no host has. A one-line wrapper is
the whole technique, and it is the shape every Tier-2 function rename will use.

**DANGER — Pro declares an empty `WCF_ADDONS_Plugin` when free is ABSENT, so
nothing in Pro may test for that class any more.** Pro's boot gate
(`animation-addons-for-elementor-pro.php`) and `Diagnostics::blocker()` both ask
`defined( 'WCF_ADDONS_VERSION' )` now. Left as `class_exists( 'WCF_ADDONS_Plugin' )`
they would find Pro's own stub and report a site with no free plugin at all as
fine — the gate would be self-satisfying. The stub is declared on `plugins_loaded`
at `PHP_INT_MAX`, after that gate has run, and only when nothing else declared
the name. Pro also carries its own guarded copy of the template-list helper for
the opposite skew.

**Pro's own `AAE_*` / `WCF_*` classes are deliberately NOT renamed** — 97 of
them, in `WCFAddonsPro\`, and Pro is not the plugin under review. Two names
(`AAE_Post_Handler_Trait`, `AAE_A_Preset_Picker_Control`) exist in BOTH plugins
under different namespaces; the codemod skipped them in Pro by name, and the
suite asserts Pro's copies are untouched.

**`WCF_Theme_Builder` was a PHP class AND a localized JS global.** Both moved
together (`wp_localize_script( 'wcf-theme-builder', 'Aaeaddon_Theme_Builder', … )`
plus `assets/src/js/theme-builder.js`, its built copy and its `.min.js`). Safe
because the screen is admin-only and `?ver=` is `filemtime`-based, so the new
bundle and the new localize land in the same request — a front-end global could
not be renamed this way (cached HTML keeps the old `var`).

**Not renamed, and they look like they should be:** `AAE_INTERACTIONS_*`,
`AAE_TemplateQueryControl`, `AAE_LoopBuilder`. Those are JS globals, not PHP
classes — Tier 2, and a front-end one at that.

### The constants moved with them — and `wp-config.php` must still win

All ten `define()`s are `AAEADDON_*` now, same rule. Seven keep their old name
as an **alias** in one block at the top of the bootstrap — Pro reads
`WCF_ADDONS_PATH` ×37 (eleven of its files `require_once` OURS by that path),
`WCF_ADDONS_VERSION` ×11 (its whole free-presence test), plus `_URL` and
`_DASHBOARD_V2`; an undefined constant is a fatal in PHP 8. The three nobody
outside reads (`_TEMPLATE_STARTER_BASE_URL`, the two `_FEATURE_REQUEST_*`) get
no alias — an alias nothing needs is a name the analyser counts for free.

**DANGER — a renamed `define()` silently drops a `wp-config.php` override.**
`wp-config.php` runs before any plugin, so a site pinning `WCF_TEMPLATE_STARTER_BASE_URL`
(this dev site does, pointing the template server at `themecrowdy.local`) has
ALREADY defined the old name. Reading the built-in default instead keeps the
site working and quietly talks to the wrong server — no error anywhere. Every
constant therefore goes through **`aaeaddon_define( $name, $default, $legacy )`**,
which prefers the pre-4.2 spelling when it is already defined. A function
rename has no equivalent trap; a constant rename always does.

**Global variables needed nothing** — free owns exactly two
(`$aaeaddon_header_smoother`, `$aaeaddon_header_smoother_offsety`), both renamed
in Tier 1; everything else is WordPress's own.

After this, `WordPress.NamingConventions.PrefixAllGlobals` over `inc/`,
`widgets/` and the two root files reports **no function, class, constant,
namespace or variable finding at all** — only `do_action`/`apply_filters` names,
which are not in the rule. **Do not read that count as a to-do list**: about a
quarter of the entries are core's or WPML's hooks that we fire on purpose, and
the rest are a two-plugin change — the breakdown is in *What those hook findings
actually are*, above. That sniff run is the check to repeat before submitting:

```bash
php vendor/bin/phpcs --standard=WordPress \
  --sniffs=WordPress.NamingConventions.PrefixAllGlobals \
  --runtime-set prefixes "Wealcoder,aaeaddon,Aaeaddon,AAEADDON" \
  --report=source --ignore="*/vendor/*,*/node_modules/*" \
  inc widgets class-plugin.php animation-addons-for-elementor.php
```

Note it must NOT list `WCF_ADDONS` as an allowed prefix — doing so hides
exactly what the reviewer counts.

Tests: `verify-class-rename.php` (36 — the rule, map completeness both
directions, the source scan over both plugins, the two maps being flips,
runtime alias identity, both shims, Pro's untouched copies + its gates, and the
constants including a REAL wp-config override) and `check-theme-builder.mjs`
(6 — the renamed JS global on the real screen). The editor suite
`verify-loop-filter-forms-editor.mjs` (17) is the broad proof: it boots the real
Elementor editor, which registers every renamed atomic class, with no console
error.

## Every global FUNCTION is `aaeaddon_*` — and 24 old names live in PRO (2026-09-16)

Same review item, last of the three-letter families. Free declares 50 global
functions; 36 carried `wcf_*` / `wcf_addons_*` / `wcfaddon_*` / `aae_*`, and 35
are renamed here by the class rule — `aaeaddon_` + the name with its old family
stripped (`wcf_get_config` → `aaeaddon_get_config`,
`aae_handle_aae_post_shares_count` → `aaeaddon_handle_post_shares_count`). The
36th, `wcf_addons_get_saved_template_list`, was already a wrapper from the class
pass. **A new global function NEVER carries `aae_` or `wcf_`** —
`verify-function-rename.php` fails on any declaration that does.

**Rename by tokenised whole-word match, never by call site.** Three of these
names are STRING callbacks, not calls — `wp_list_comments( [ 'callback' =>
'aaeaddon_comment_style' ] )` in `templates/comments.php`, two hook callbacks —
and a call-site rename leaves them pointing at a function that no longer exists.
WordPress does not error: the comment list silently falls back to the default
walker. `scratchpad/fn-scan.php` (token-based) + `fn-rename.pl` did the pass;
**`Foo::class` tokenizes as `T_CLASS`**, so any scanner tracking brace depth must
skip a `T_CLASS` whose previous non-whitespace token is `T_DOUBLE_COLON` or the
class stack corrupts and methods report as global functions.

**All 50 are `function_exists`-guarded** (23 were bare). `add-guards.php` used
the alternative `if (…) : … endif;` syntax so a guard is two added lines, not a
whole-function re-indent diff.

### Only TWO old names stayed in free at first — and the count is what decided it

> **Superseded 2026-09-17: both moved to Pro too** (see *The Pro prefix pass*
> below) — **and reversed 2026-09-20: both are back in free as thin shims.**
> Free 4.2.1 reached wp.org on 2026-09-17 without them, and every Pro site
> whose free auto-updated before its Pro fataled at include time. See *The two
> wcf_addons_* shims* under the release gate for the rule that now holds.

| shim that WAS in `inc/helper.php` | Pro's unguarded call lines |
|---|---|
| `wcf_addons_get_settings()` | 16 — incl. the released Pro's include-time and boot path |
| `wcf_addons_get_saved_template_list()` | 8 |

A **guarded** Pro call degrades (the feature stands down); an **unguarded** one
is a fatal. Measure before deciding where a wrapper lives — `wcf_config_index`
looked like it had to stay and turned out to be fully guarded in Pro
(`inc/Diagnostics/class-widget-catalog.php` early-returns), so it moved.

### The other 24 live in `pro/inc/Compat/legacy-functions.php`

User's call (2026-09-16): *"free er kisu function pro te rakha jete pare, legecy
support hisebe, theme er essential e use er possibility thakle."* The reviewer
counts free's source either way, and the audience that might still call an old
name is a site running a Crowdy theme — which ships Pro as a **required** plugin.
Free's source is then clean. Accepted trade, stated in the reply: a free-only
site whose theme hand-calls one of those 24 loses it.

- **Declared on `plugins_loaded` `PHP_INT_MAX`**, required at Pro's file-load
  time. That ordering is the whole safety argument: free's `init()` runs at
  `plugins_loaded` **10** and includes `inc/helper.php` from there, so Pro can
  never redeclare a name free 4.1 declares BARE (`wcf_get_config`,
  `wcf_asset_version`) — and it still beats the theme's `functions.php`.
- Every wrapper is `function_exists`-guarded AND guards its own delegation.
- **A by-reference parameter must be repeated in the wrapper's own signature**,
  or the caller's variable is never written and the function silently does
  nothing. Five of the 24 take one (`aaeaddon_get_nested_config_keys`,
  `…_get_nested_active_config_keys`, `…_get_db_updated_config`,
  `…_get_total_config_elements_by_key`, `…_get_search_active_keys`).

`pro/inc/hook.php:546` now prefers `aaeaddon_public_counter_throttled()` and
falls back to the old name — the one Pro call site that had to move.

### 15 stale `phpcs:disable` suppressions removed

They suppressed `…NonPrefixedFunctionFound` — exactly the finding under review —
and **the reviewer's analyser reads through them**, so they hid the work from us
and nothing from them.

### `templates/comments.php` — the variable finding is a false positive, the bug wasn't

`comments_template()` does `require $include;` INSIDE the function
(`wp-includes/comment-template.php:209`), so every variable there is a local of
THAT function — `NonPrefixedVariableFound` is wrong. But being its locals is the
real hazard: the file assigned `$id` and `$user_identity`, two globals
`comments_template()` imports, and was corrupting them. Now `$aaeaddon_*`, with
the seven scattered per-line ignores replaced by one block disable carrying the
reason. `$commenter` and `$req` keep core's spelling on purpose — core assigns
both, to these values, a few lines before the require.

### Pre-existing defect surfaced, deliberately NOT fixed

`aaeaddon_get_all_widgets_count()` returns **0**. Verified byte-identical at HEAD
under the old name, so the rename did not cause it: it iterates
`$config['widgets']` one level too shallow (the real shape is
`$config['widgets']['elements'][<category>]['elements'][<slug>]`), so
`$group['elements']` is never set. Its only free caller is
`aaeaddon_get_inactive_widgets_count()`, which has no caller. A rename may not
change what a function returns, so the suite asserts the RELATIONSHIP
(`wcf_addons_get_all_widgets_count() === aaeaddon_get_all_widgets_count()`) with
the reason written beside it. Fix it as its own change.

Tests: `verify-function-rename.php` (38) — it reads the 50 pre-rename
declarations out of `git show HEAD:<file>` rather than a hand-typed list, then
requires every pre-4.2 name to be a free shim, a Pro wrapper, or on an explicit
`$dropped` list with a reason; it counts Pro's unguarded call sites itself and
fails if either kept shim is no longer justified; it checks by-reference parity
via `ReflectionFunction::isPassedByReference()` and writes through one wrapper
for real. `verify-function-skew.php` (oldfree 12 / oldpro 14) asserts **which
file declared** each old name — the only way to tell "the guard worked" from
"the guard never had to fire". **Trap:** the skew dir reaches free through a
junction to a git worktree, so `getFileName()` returns
`%TEMP%/aae-skew/free-old/inc/helper.php`; assert on `/inc/helper.php` plus the
absence of `legacy-functions`, never on the plugin directory name.

After this, `PrefixAllGlobals` over `inc/`, `widgets/`, `templates/` and the two
root files — **without** `WCF_ADDONS` in the allowed prefixes — reports hook
names and nothing else: **56 non-prefixed plus one dynamic** as of 2026-09-17.
No function, class, constant, namespace or variable finding at all.

### What those hook findings actually are — read before "fixing" any of them

The count is not a to-do list. Roughly **eleven of them are not our hooks**, and
renaming any would break the feature that fires it:

| flagged | whose | why we fire it |
|---|---|---|
| `the_content` ×2 | core | rendering saved content |
| `option_{$option}`, `updated_option`, `added_option`, `update_option_{$option}`, `add_option_{$option}` | core | **`Key_Bridge`'s hook replay** — firing CORE's names under the caller's spelling is the entire mechanism |
| `check_admin_referer` | core | `Nonce::check_admin()` mirrors core's own function, action included |
| `wpml_object_id`, `wpml_switch_language_for_post` | WPML | its documented API |
| `self::RULES_FILTER` | ours | a class CONSTANT the sniff cannot resolve — not a literal at all |

The remaining ~45 are genuinely ours (`aae/…`, `aae_form/…`, `aae_*`) and are
**deliberately not renamed** — see Tier 1 §4c: hook names are not in the
reviewer's rule (their template lists functions, classes, defines, namespaces
and options), their analyser flagged none, and **Pro hooks 37 of them**, so a
rename is a two-plugin lock-step change plus a fire-both-names window.

**`wcf_plugins_loaded` was the one exception, fixed 2026-09-17** — it is fired in
the bootstrap and, measured, listened to by *nothing*: not free, not Pro, not the
Crowdy theme, not mu-plugins. It is now `aaeaddon_plugins_loaded`, with the old
spelling kept as:

```php
do_action_deprecated( 'wcf_plugins_loaded', array(), '4.2.1', 'aaeaddon_plugins_loaded' );
```

Two properties worth knowing, both measured:

- **`PrefixAllGlobals` does not flag `do_action_deprecated`**, so the warning is
  gone while the old name still works. That is the pattern for any future hook
  rename here.
- **It costs nothing when nobody listens.** Core's `do_action_deprecated()`
  returns early on `! has_action()`, so `did_action( 'wcf_plugins_loaded' )` is
  `0` on a normal site and no notice is printed — that zero is the proof it is
  free, not a sign it is broken. With a listener registered it runs, and
  `WP_DEBUG` prints "deprecated since 4.2.1! Use aaeaddon_plugins_loaded".

Remove the deprecated call in 4.4, with the AJAX aliases.

## Prefix pass 2 — AJAX families, nonces, admin slugs, file names (2026-09-17)

Tier 1 renamed the GENERIC names; this pass took the whole `aae_` / `wcf_`
families off the remaining global surfaces, in BOTH plugins. Rules, in the
order they bite:

- **Every admin-ajax action is `aaeaddon_*` and registered through
  `Ajax_Alias::register( old, new, cb, nopriv )`** — free's
  `Wealcoder\AnimationAddons\Ajax_Alias`, Pro's own copy
  `WCFAddonsPro\Compat\Ajax_Alias` (Pro has NO Composer autoload; its three
  compat classes are `require_once`d at file-load time in the bootstrap — a
  missing require there is a fatal on every page, measured). A direct
  `add_action( 'wp_ajax_aae_…' )` fails `verify-ajax-prefix.php` §8.
- **Nonce actions are spelled in ONE file per plugin** — free `inc/Nonce.php`,
  Pro `inc/Compat/Nonce.php` (same strings for the four shared ones: ADMIN
  `aaeaddon_admin_nonce`, FRONTEND `aaeaddon_frontend`, EDITOR
  `aaeaddon_editor`, LOOP_GRID `aaeaddon_loop_grid`). A nonce has no alias
  mechanism, so `verify()` / `check_ajax()` / (Pro) `check_admin()` accept the
  LEGACY spelling for good — a page-cached nonce is valid for a day — and
  `create()` follows a minting rule: free mints the OLD spelling for the four
  actions the shipped Pro verifies by literal while `WCF_ADDONS_PRO_VERSION <
  4.3.0` (its licence activation is one of them); Pro delegates the shared four
  to free's class when it exists and mints the old spelling on an older free.
  Never call `wp_create_nonce()` / `check_ajax_referer()` with a literal again.
- **Each plugin PUBLISHES the action names it answers; the other plugin's JS
  reads them with the pre-rename spelling as fallback.** Free: `WCF_ADDONS_JS.
  actions` (front), the grid config's `action` (`endpoint_config()`), and Pro's
  own `AAE_ADMIN.getDynamicSettingsAction`. Pro: `addons_config.pro_actions`
  through the dashboard-config filter, read by free's
  `src/modules/dashboard/lib/proAction.js`. That is what keeps new-free+old-Pro
  and old-free+new-Pro working through the update window; a literal in the
  other plugin's JS is the bug.
- **Admin page slugs**: `aaeaddon_page` / `aaeaddon_settings` /
  `aaeaddon_setup_page` / `aaeaddon-page-importer` / `aaeaddon-cpt-builder` /
  `aaeaddon-code-snippet` (Pro: `aaeaddon-anim-builder`). `inc/Compat/Admin_Page_Alias.php` 301s an
  old `?page=` with the query kept and sets `$_wp_real_parent_file[ old ] =
  new` — core's own alias table — so an older Pro's `add_submenu_page(
  'wcf_addons_page', … )` still attaches. Pro asks
  `Compat\Free_Pages::slug( old )` rather than carrying a map. The `?aae-license=1`
  QUERY FLAG is not a slug and stays. **The Code Snippet page slug is
  `CodeSnippet::PAGE_SLUG`, and it is NOT `CodeSnippet::CPTTYPE`** — both
  used to be the one string `wcf-code-snippet`, and only the page moved: the
  CPT name is the `post_type` on every saved snippet (Pro's execute guard
  tests it by literal) and never changes. Registering the submenu under
  CPTTYPE again is a 403 on the new slug with nothing in the log.
- **The Code Snippet hooks** (`code_type_list`, `load_location_list`,
  `allow_php_snippets`, `code_snippet_settings` / `_default_settings` /
  `_should_load` / `_before_execute` / `_after_execute` /
  `_list_table_column_*`, `code_snippet_execute_php`) are `aaeaddon_*` ONLY,
  in both plugins — the `wcf_*` spellings are gone, not aliased (user's call,
  2026-09-17). So a pre-4.2 free with the new Pro offers and runs no PHP
  snippets; accepted, both plugins ship together. **Rename a hook in BOTH
  plugins in one pass**: renaming free's `wcf_code_type_list` alone dropped
  Pro's `add_php_code_type`, `php` left the type list, and every saved PHP
  snippet opened with an EMPTY Code Type dropdown (measured). If a legacy
  spelling is ever re-added for `code_snippet_execute_php`, free must fire
  exactly ONE of the two — that action runs the snippet's PHP.
- **PHP file names** dropped the family (`inc/class-custom-cpt.php`, Pro
  `inc/extensions/<slug>.php`, `inc/settings/<slug>.php`…); the loaders that
  derived `class-wcf-<slug>.php` from a slug are an explicit map
  (`Aaeaddon_Plugin::EXTENSION_MODULES`) or the bare slug. The atomic widget
  files `class-aae-a-*.php` are deliberately NOT renamed: Pro `require_once`s
  five of them by path, and the reviewer counts symbols, not files. Asset
  (js/css) file names stay by the user's call ("not important").
- **Every transient is `aaeaddon_*`** (free) / `aaeaddon_pro_*` (Pro-only) —
  the first sweep took the six named ones, the second (same day) the computed
  keys: `aaeaddon_ftok_*` / `_ftok_used_*` (form tokens), `_pp_*` (post
  pagination), `_video_thumb_*`, `_pc_*` (public counter throttle),
  `_rate_lock_*` (both plugins), `_feature_request_*`, `_code_snippet_flash_*`,
  `_templates_data_*`, `_notice_*`; Pro's licence cache, trial-notice
  dismissal, `yt_*`, `tiktok_feed_*` (was unprefixed) and the store health
  cache. All short-lived, so they are simply renamed — with ONE exception:
  `Forms\Token::consume()` reads the pre-4.2 `aae_ftok_*` row as a fallback
  because a submit token is in flight for up to 20 minutes across the update
  (remove in 4.3). The key map's `transients` list carries both spellings for
  uninstall.
- The admin `Notices` id prefix is `aaeaddon_notice` (ids `aaeaddon_notice_<md5>`,
  ajax action + nonce `aaeaddon_notice_dismiss_notice`). A permanent dismissal
  is an OPTION row named by the id, so the key map's `prefixes` group bridges
  `aae_notice__` → `aaeaddon_notice_` — nobody's dismissed notices come back.
- Four class names that carried the family without an underscore
  (`AAEImporter`, `AAEAddon_Importer`, `AAEAddon_Row_Actions`,
  `WCFAddon_BlackList_Notice`) are `Aaeaddon_*`; the alias loader's family
  test is three characters (`AAE`/`WCF`, case-sensitive) for that reason.
- **Class METHODS carry no family prefix at all** (`wrap_first_n_words`,
  `popup_content`, `get_paged`, `post_type_list`…) — a method is not a global,
  so a prefix on it only keeps the analyser's count up. The two
  `*_Post_Handler_*` traits and the three widgets that shadow
  `wrap_first_n_words()` were renamed together; Pro's own trait has its own
  copy, so nothing crosses the plugin boundary by that name. Pro's remaining
  `wcf_addon_pro_*` / `aae_*` GLOBALS (the licence functions in `update.php`,
  `dashboard_config`, `aae_print`, …) are `aaeaddon_pro_*`; two functions
  shared a name with a filter HOOK (`aae_widget_wp_query_type`,
  `wcf_animation_builder_body_class`) — the hook strings stay, only the
  callables moved. `wcf__addons__pro__status()` and Pro's guarded
  `wcf_addons_get_saved_template_list()` skew copy are the deliberate leftovers.
- The first nonce sweep missed seven actions that were not spelled as
  `*_nonce` literals; they are `Nonce::CODE_SNIPPET` / `CODE_SNIPPET_FORM` /
  `FORM_SUBMIT` / `FORM_CSV` / `CATEGORY_META` / `CATEGORY_MEDIA` /
  `LOOP_BUILDER` now, with `Nonce::check_admin()` (mirrors core's
  `check_admin_referer`) for the classic POST forms. The admin-post ACTIONS
  `aaeaddon_form_csv` and `aaeaddon_add_code_snippet` are renamed outright — a
  classic form and a server-built link post in the same request, so there is
  nothing cached to alias. `form.js`'s reCAPTCHA v3 action label
  `aae_form_submit` is a string sent to Google, not a nonce, and stays.
- **Left as is**: script/style handles, `WCF_ADDONS_JS` / `WCF_ADDONS_ADMIN` /
  `AAEADDON` JS globals, `do_action`/`apply_filters` hook names, cron hooks
  `aae_form/*`, REST `aae/v1`, options/meta/CPT (bridged). Pro's own classes,
  namespace and constants followed in the same day — see *The Pro prefix pass*
  below.

Suites: `verify-ajax-prefix.php` **114** (§8 action families, §9 nonces incl.
the minting rule in a child process with `WCF_ADDONS_PRO_VERSION` 4.2.0, §10
slugs incl. a real admin_init redirect), class-rename 36, function-rename 39,
namespace-skew 19/19, function-skew 12/14, key-bridge 80, lazy-load budget
re-armed 234 / 2,660,000 (`inc/Nonce.php` + `inc/Ajax_Alias.php` are front-end
code now). `verify-system-visibility.mjs` and `verify-perf-wizard-reversible.mjs`
fail on PRE-EXISTING stale selectors/state, not on this pass.

## The Pro prefix pass — `Wealcoder\AnimationAddonsPro\`, `Aaeaddon_*`, `AAEADDON_PRO_*` (2026-09-17)

Pro is not the plugin under review, but it now follows the same rules as free,
by decision. What moved, and the contract each half keeps:

- **Namespace**: `WCFAddonsPro\` (and the two stray roots `WCFAddonsPros\`,
  `WCFAddonsEX\`) → `Wealcoder\AnimationAddonsPro\`, one root. Pro has no
  autoloader — every file is `require_once`d by path — so the rename is purely
  textual. A second `spl_autoload_register` in `pro/inc/Compat/namespace-alias.php`
  aliases any OLD FQCN (all three roots, plus the class map) onto the new class
  when it is already declared, and invents nothing otherwise. Free < 4.2.1 calls
  `\WCFAddonsPro\Plugin::get_widget_skins()`; the loader is what keeps that
  working. New free asks for the new name first, the old as fallback.
- **Classes**: 103 `AAE_*`/`WCF_*` → `Aaeaddon_*` (same strip rule as free; the
  pairs are `pro/inc/Compat/pro-class-alias-map.php`). The global bootstrap
  class is `Aaeaddon_Plugin_Pro` with `class_alias( …, 'AAE_ADDONS_Plugin_Pro' )`
  right after it — every free so far tests that name. The empty
  `WCF_ADDONS_Plugin` stub stays. Two names now exist in BOTH plugins under
  different namespaces (`Aaeaddon_Post_Handler_Trait`,
  `Aaeaddon_A_Preset_Picker_Control`); that is fine, and `verify-class-rename.php`
  §7 asserts it instead of asserting Pro untouched.
- **Constants**: `WCF_ADDONS_PRO_*` / `WCF_ADDON_PRO_*` / `AAE_ADDONS_PRO_MIN` /
  `AAE_SMOOTHER_ACTIVE` → `AAEADDON_PRO_*` through `aaeaddon_pro_define( new,
  value, legacy )`, which — like free's `aaeaddon_define()` — prefers a value
  already defined under the OLD name (a wp-config override), then defines the
  new name, then the old as an alias. **Every old name stays defined for good**:
  free reads `WCF_ADDONS_PRO_VERSION` ×36 until 4.2.1, and the test suites read
  them. Free now reads them through `aaeaddon_pro_constant( 'VERSION' )` /
  `aaeaddon_pro_defined()` (new name first, old as fallback) and spells no
  `WCF_ADDONS_PRO_*` outside that helper. Pro reads FREE's constants the same
  way: `aaeaddon_pro_free_constant( 'PATH' )` — free 4.1 defines only the old
  names.
- **Options**: every `get/update/delete_option()` on a mapped key goes through
  `Wealcoder\AnimationAddonsPro\Compat\Options` (`get` / `update` / `delete` /
  `add` / `setting`, the last being the twin of free's `aaeaddon_get_settings()`).
  It spells the NEW name and decides once per request whether free's
  `Key_Bridge` exists: bridged → the new name is right in either phase; free
  4.1 → the old row is the only row, so `name()` maps back through
  `Options::MAP`, a subset of free's key map that `verify-pro-prefix.php`
  asserts against it. **An option hook must be registered under
  `Options::name( new )`** — the bridge replays hooks for the name a writer
  used, and free 4.1 only ever writes the old row (`Performance::flush_cache`,
  `hook.php`'s `option_…save_extensions` filter). The three licence keys stay
  on plain `get_option( 'wcf_addon_sl_license_*' )` — free's `keep` group.
  The Performance wizard's two backup rows (`aae_v3_widgets_backup` /
  `_extensions_backup`) were in no map at all; they are now.
- **Both remaining old function names moved to Pro** (user decisions, same
  day): `wcf_addons_get_saved_template_list()` first, then
  `wcf_addons_get_settings()` — both are wrappers in `legacy-functions.php`
  now, the guarded copy of the template-list helper is
  `pro/inc/helper.php::aaeaddon_get_saved_template_list()`, and **free declares
  NO pre-4.2 function name at all** (the `WCF_ADDONS_Plugin` class alias is the
  one shim left). Cost, stated in the reply and asserted by
  `verify-function-skew.php oldpro`: the RELEASED Pro calls `get_settings` on
  16 unguarded lines — `inc/live-event-handler.php:8` at include time, then its
  `plugins_loaded` boot and every front page — so **new-free + released-Pro is
  a fatal on every request, not a supported pairing**. Accepted because
  customers get both plugins together, Pro first, and the wp.org submission
  waits for that window. `verify-namespace-skew.php oldpro` stands the two
  names in itself so the namespace contract is still proven on its own.
  **REVERSED 2026-09-20** — the window did not exist: 4.2.1 was already live
  on wp.org, the pairing fataled on real sites, and both names are shims in
  free again. See *The two wcf_addons_* shims* under the release gate.
- **Deleted**: `inc/image-selector-control.php` — a control in `Elementor\CustomControl`
  that nothing registered and no widget used.
- **Left**: Pro's JS globals (`AAE_CHROME`, `AAE_SPEED`, …), script handles,
  hook names, `wcf__addons__pro__status()`, and the extension file
  `wcf-smooth-scroller.php`, which is named after its dashboard slug.
  The 1,067 Pro strings that sat on the FREE text domain moved to
  `animation-addons-for-elementor-pro` on 2026-09-20 (Pro `51c41669`, with
  `aaeaddon_pro_load_textdomain()` on `init` -- a non-wp.org plugin gets no
  automatic .mo loading -- and the Pro POT regenerated, 1,302 -> 2,682).

**Two traps from the pass.** A bash heredoc collapses `\\` to `\` — the alias
loader shipped for one lint with `'WCFAddonsPro\'` and parsed as an unterminated
string; write namespace literals with the Edit tool. And a `\s*` in front of a
codemod's `defined(` match eats the space before it: `return defined(` became
`returnaaeaddon_pro_defined(` in six files and lint caught none of them until the
suite ran (a function call glued to `return` is a parse error only when hit).

Suites: **`verify-pro-prefix.php` (46)** — namespace, classes and the loader,
every constant pair, the wp-config precedence in a child process, no old
option name outside `Compat\Options`, the map against free's key map, the
bridged runtime; `verify-class-rename` 38, `verify-function-rename` 39 (its
unguarded-call count now runs against the `pro-old` worktree, since the working
tree calls neither shim any more), `verify-namespace-skew` 19/19,
`verify-function-skew` 12/13 (the 13th is the measured six-file cost),
`verify-namespace-alias` 21, ajax-prefix 114, lazy-load re-armed 236 /
2,700,000 (the root is 16 characters longer × ~700 occurrences parsed), seam 146,
readouts 85, woo 57, interop 31, forms-editor 17, instant 28.

## The release gate — one command for the whole skew matrix (2026-09-17)

`E:\Local Testing\run-skew-matrix.mjs`. Everything the free↔Pro contract rests on,
run in every pairing it can be run in, reported as one table. Versions for this
release: **free 4.2.1, Pro 4.3.1**.

```
node run-skew-matrix.mjs              every row
node run-skew-matrix.mjs --list       the matrix, without running it
node run-skew-matrix.mjs --env oldpro | --row ajax-prefix | -v
```

| pairing | free | Pro | the customer it describes |
|---|---|---|---|
| `new` | 4.2.1 | 4.3.1 | where every site ends up |
| `oldfree` | 4.1.0 | 4.3.1 | Pro updated first — the bundle's own order |
| `oldpro` | 4.2.2 | released | free auto-updated, Pro ignored (boots on free's two shims, asserted) |

17 rows: alias · class-rename · function-rename · pro-prefix · ajax-prefix ·
key-bridge · the three parse budgets · bundle-notice · legacy-hooks, then the
skew suites in both directions (legacy-hooks again under oldfree). **All 17
green as of 2026-09-17.**

**Windows cleans `%TEMP%`, and the whole skew harness lives there.** When it
does, both worktrees (`free-old` @ `d31a1f3a`, `pro-old` @ `e5ea9863`) and the
two junction folders vanish together, `git worktree list` shows them as
"prunable", and every oldfree/oldpro row is BLOCKED. `E:\Local Testing\make-skew-dirs.ps1` puts all of it back (idempotent); `/tmp` under Git Bash is
the same folder, so a scratch script kept there dies with it — keep tooling in
`E:\Local Testing`.

**It refuses to call three things green, and that is the whole point of the
file.** Each is a failure this codebase has already paid for once:

1. **An environment that is not what the row claims.** Preflight decides which
   side is OLD from the trees themselves — Composer's PSR-4 root for free, the
   presence of `inc/Compat/namespace-alias.php` / `legacy-functions.php` for Pro
   — never from a commit hash, because a worktree can be checked out anywhere. A
   mismatch is **BLOCKED**, never a pass. It reads nothing about version
   NUMBERS, so a release bump needs no change here.
2. **A run that asserted nothing.** `verify-atomic-kit-import.php` once exited 0
   having made zero assertions, its fixture having been tidied off disk. Every
   row carries a `min` floor; under it is **VACUOUS**.
3. **A count that dropped without failing.** Three assertions vanished from
   `verify-loop-grid-perf.php` and it still printed a clean 12/12. Below the
   recorded `seen` baseline is **DRIFT**, with the delta named.

**Read a baseline off a green run, never off prose.** The runner's very first run
reported a correct suite as VACUOUS because its `seen` was copied from a line in
this file that predated the suite being reworked — 13 where the suite now makes
10. Measure, then record.

Only the two AAE plugins are inspected. The skew folders carry junctions to
whatever else was installed when they were made (`motionpage` is stale there);
that says nothing about the rename and is deliberately not checked.

### The two `wcf_addons_*` shims — back in free, five releases (2026-09-20)

Free **4.2.1 went live on wp.org on 2026-09-17 15:54 GMT** declaring neither
`wcf_addons_get_settings()` nor `wcf_addons_get_saved_template_list()`. The
released Pro calls the first unguarded at include time
(`inc/live-event-handler.php:8`) and the second from six widgets, so every Pro
site whose free auto-updated before its Pro went down on every request — the
"not a supported pairing" the gate had accepted is a pairing wp.org creates by
itself. Commit `d16b3fda` (Abu Riad) put both names back into
`inc/helper.php`; they are **thin guarded wrappers** delegating to the
`aaeaddon_` name (a duplicated body drifts), with the removal date in their
docblocks. Pro 4.3's guarded copies in `legacy-functions.php` stand down
because free's load first.

- **Exactly two, in `inc/helper.php`, and nothing in free calls them.**
  `verify-function-rename.php` asserts the pair, the file, and the thin-wrapper
  shape; a third pre-4.2 name in free fails it.
- **Remove five releases after 4.2.2**, and only once
  `verify-function-rename.php`'s measured unguarded-call count against the
  `pro-old` worktree reads 0 — i.e. the released Pro no longer calls them.
- `verify-function-skew.php oldpro` now asserts the pairing **BOOTS** and that
  the declaring file is free's `inc/helper.php`; its child probe reports FATAL
  types only, because `error_get_last()` also returns the harness's own
  `Constant DB_HOST already defined` warning. The `debug.log` fatal that row
  used to leave behind is gone with it.
- **4.2.2 must reach wp.org SVN as soon as it is built** — every day 4.2.1 is
  the live version is a day the auto-update keeps taking Pro sites down.

### A renamed free hook needs a Pro listener on BOTH spellings — `Compat\Legacy_Hooks` (2026-09-17)

Free 4.2 renamed its `aae/…` / `aae_…` / `wcf_…` hooks to `aaeaddon…`, and each
free release fires exactly ONE spelling: 4.1 the old, 4.2 the new. Pro renamed
its listeners to match — and, measured in the `oldfree` pairing, new Pro beside
released free 4.1 then registered **zero** atomic widgets: 4.1 fires
`aae/atomic/widgets_registry`, Pro listened only on `aaeaddon/…`. That pairing
is the bundle's own Pro-first window, not an edge case, and it fails with
nothing in the log. Twenty-one hooks had the same shape (the four atomic
registries, the two dashboard payloads, preset-requires, starter-template
plugin install, the three Code Snippet hooks, ten `form/*` seams).

`pro/inc/Compat/Legacy_Hooks.php` — an EXPLICIT `MAP` of current => pre-4.2
spelling, and `Legacy_Hooks::add_filter()` / `add_action()` (same signature as
core's) that registers the callback under both. Listening on a name nobody
fires costs one array entry. Rules:

- **Pro registers a listener on a free hook through the helper, never bare.**
  `verify-legacy-hooks.php` scans Pro for a bare `add_filter( 'aaeaddon…' )`
  whose tail free 4.1 fires under another prefix, and fails on it — that is
  the next silent gap.
- **Free fires ONE spelling, never both.** A `do_action_deprecated` of the old
  name beside the new one would run a dual listener twice. The suite asserts
  neither free tree fires both members of any pair (only `wcf_plugins_loaded`
  is dual, and Pro does not listen on it).
- **Free's own listeners are not mirrored** — free registers on whichever
  spelling that release fires; the suite compares PRO's callbacks only.
- The pairs are read off the two trees, never derived from the name: a
  spelling that looks right and was never fired is a listener that never runs.

`verify-legacy-hooks.php new|oldfree` (11 / 15): the map against both free
trees, the bypass scan, identical Pro callbacks under both spellings at
runtime, and — in `oldfree` — free 4.1's own `get_widgets_registry()` and
registrar carrying Pro's cards and classes. Both rows are in the release gate.

Found while wiring it: the manual rename had left
`aaeaddon_aaeaddon_animation_addons_header_builder_content` (a sed applied
twice) in free's `templates/header.php` + `theme-builder.php` — fixed to one
prefix. Pro's `global-elements.php` listens on `wcf_header_builder_content`,
which **no free release has ever fired** (4.1 fired the unprefixed
`animation_addons_header_builder_content`); `header_settings()` there has been
dead since it was written and is left as is — switching it on is a behaviour
change, not a rename.

### `Pro_Bundle_Notice` — the second half of the bundle delivery (PRO)

`pro/inc/Compat/class-pro-bundle-notice.php`, booted beside `Free_Version_Notice`
in `class-plugin.php`'s `is_admin()` block. Pro customers get both plugins from
the licence server before free reaches wp.org, in the order Pro-then-free; this
notice lives in the gap between the two installs.

**Free carries not one line of it, on purpose.** The listing was closed once over
the free plugin installing things, and a notice pointing at a paid landing page
is that same objection. It also could not work there: the window this addresses
is *new Pro beside old free*, and old free is already released — only the plugin
that has just been updated can speak.

**The condition can only ever be "free is behind".** The plan called for
`Pro < bundle OR free < 4.2`; the first half is unimplementable — if Pro is older
than the bundle, this file does not exist on that site. Do not add it back.
Likewise the ORDER instruction ("update Pro first") belongs in the mail and on
the landing page, which are read *before* anything is installed: by the time this
renders, Pro is updated and the order is spent. `verify-pro-bundle-notice.php`
asserts the notice never says it.

**Two version constants, and collapsing them is the bug they prevent.**
`BUNDLE_FREE_VERSION` (4.2.1) is the release the copy NAMES and the button links
to; `FREE_MIGRATION_VERSION` (4.2.0) is the floor the SHOW condition tests. One
constant would re-open the notice on every site running the previous PATCH of
free, about a gap that closed at `.0`. `free_is_behind()` takes an optional
version so the rule is testable against versions this site does not have.

**The primary button follows what WordPress is really offering.** During the
bundle window wp.org does not have free yet, so `plugins.php` would offer an
update that is not there and read as the notice being wrong about its own
subject. It reads `update_plugins` (read-only — `get_site_transient` triggers no
check) and points at the one-click path only when an update **at or past the
bundle version** is genuinely on offer; otherwise at the landing page, which is
correct in both worlds. Absent or stale update data falls to the landing page.

It is `notice-info`, never a warning — nothing is broken in this window — and it
**stands down while `Free_Version_Notice` is speaking** (below free 4.0, where Pro
modules genuinely switch off): both conditions are true on such a site and two
banners asking for the same update is noise. Snooze is 7 days and records the
free version it was taken at, so it cannot outlive its own subject. The nonce
action is `Compat\Nonce::BUNDLE_SNOOZE`, new in 4.3 and therefore absent from
`Nonce::LEGACY`.

Test: `verify-pro-bundle-notice.php new|oldfree` (15 / 28). Both directions are
the test — a notice that never renders passes the silent pairing, and one that
always renders passes the speaking one. It renders for REAL and reads the markup,
because the button is decided at render time; and it restores the
`update_plugins` transient it fabricates, which is WordPress's row, not ours.

### Changelog + version sites

Free: the plugin header, `aaeaddon_define( 'AAEADDON_VERSION', … )`, `readme.txt`'s
`Stable tag`, and a `readme.txt` changelog entry. Pro: the header, the
`aaeaddon_pro_define(…)` call, and `changelog.txt`. **Leave every `@since` and
`Ajax_Alias::register`'s `$version` default alone** — those record when something
arrived, not what is current.

**Every Pro change gets its changelog bullet IN THE SAME COMMIT** (user rule,
2026-09-20). `changelog.txt` and `readme.txt`'s `== Changelog ==` carry the identical
block, under the version in the plugin header (or the next version's block, opened at
the top, when the header is not bumped yet). Labels `Added` / `Changed` / `Fixed` /
`Security` / `Removed`, customer-facing wording. It had drifted to one bullet for a
release that shipped Loop Filters, the Woo widgets and the security pass, and the
release note had to be rebuilt from 258 commits; 4.0.2 / 4.1.0 / 4.2.0 were backfilled
that day. Consolidated site notes live in `pro/docs/release-notes/`.

**Pro has TWO changelogs and neither is a superset.** `changelog.txt` is the
maintained one (to v4.3.1); `readme.txt`'s copy had rotted at v2.5.2 but holds 14
old versions `changelog.txt` never had. Replacing one with the other destroys
history — the missing entries are PREPENDED instead.

## The option key bridge — it must redirect HOOKS, not only values (2026-09-16)

`inc/Compat/Key_Bridge.php` makes one option row answer to both its pre-4.2 name and its
`aaeaddon_` name. Two phases: before the user consents to the migration the OLD row is
live and every NEW name is redirected onto it; after consent it is the other way round,
with the old row kept current as a mirror so a downgrade is a real rollback.

**Reading and writing are only half the contract. The requested name's own HOOKS have to
fire too, and they did not.** Both holes are in WordPress's own short-circuit semantics:

| path | why the hook was lost |
|---|---|
| write | `redirect_write()` returns `$old_value`, which is what stops WP writing a second row — and equally stops it firing `update_option_{name}` / `add_option_{name}` for the name the CALLER used |
| read | a `pre_option_{name}` short-circuit returns **before** `option_{name}` is applied, so the requested name's read filter never ran |

Before consent the live row is the old one and every caller inside the plugin uses the NEW
name, so the write hole killed every one of our own listeners. There are exactly two, both
cache flushes on `update_option_ . self::OPTION_NAME` — free's `Animation_Settings` and
Pro's `Performance`. Measured: after
`update_option( 'aaeaddon_animation_settings', [ 'legacy_v3' => true ] )`,
`Animation_Settings::get()` still answered **false**; `flush_cache()` by hand fixed it. So a
save wrote the row correctly and then served the PRE-save value for the rest of that
request — the settings screen read back what the user had just replaced, and Pro's renderer
was handed the stale answer through the same cache. The read hole is the mirror image and
has a live consumer: Pro filters `option_wcf_save_extensions`, the redirected spelling once
the new rows go live.

Both paths replay the requested name's hooks now. Two rules for anyone editing this:

- **Replay only where we did not already write that row.** In phase B the mirror write
  targets the old row and fires its hooks naturally; replaying there runs every listener
  twice.
- **Match `update_option()`'s own semantics** — nothing fires for an unchanged value, and a
  row that did not exist fires `add_option_{name}`, not `update_option_{name}`.

**This is the failure shape to watch for in every bridged surface: the VALUES were right
the whole time.** `verify-key-bridge.php` passed 70/70 across the defect because every
assertion it made was about a value. It covers hooks now (80), and 3 of the 10 new checks
fail against the commit before the fix. It was found by reading `debug.log`, not by a suite.

### A mirror copies the autoload CLASS, not only the value (2026-09-17)

Every bridge mirror — `mirror_added`, `mirror_updated`, and the downgrade write
inside `redirect_write` — called `update_option( $other, $value )` with no
autoload hint, so WordPress decided (`auto` = autoloaded) whenever the twin row
did not exist yet. Every deliberately NON-autoloaded option therefore gained an
autoloaded twin under its other name: the two popup migration markers, the
speed-preview secret, `aae_pp_cache_versions`, and the import's 1.2 KB V3
restore record — in `alloptions` on every request. Measured on the dev site:
old row `auto`, live row `off`, same value; `verify-key-bridge.php` reported it
as a copy "mismatch" and the gate went red on one assertion.

`Key_Bridge::write_like( $name, $value, $like )` is the one writer now: it reads
the raw `autoload` string of the row the caller actually wrote and passes it
through untouched (`auto`, `on`, `off`, `yes`, `no` are all accepted by
`wp_determine_option_autoload_value()`), so the class is copied, never
rewritten, and an existing row keeps its own. One `SELECT autoload` per
mirrored WRITE; reads are untouched (the 0-query parity assertions still hold).
`Migration::start()` reconciles the other half: a value-equal "already
current" copy with the wrong class gets `wp_set_option_autoload()` to the old
row's, because `update_option()` never touches autoload on an unchanged value.
Suite: 92 (was 88) — the mirror of a non-autoloaded live row is `off` in both
directions.

### Multisite — the phase follows the SITE, not the process (2026-09-17)

The bridge memoises its phase and `Migration` its state, and both are
properties of ONE site's option rows. On a network, `switch_to_blog()` (a
network loop, an importer, WooCommerce) would keep redirecting reads with the
previous site's answer — so `Key_Bridge::on_switch_blog()` (hooked on
`switch_blog`, multisite only) re-decides the phase from the site now current
and drops `Migration`'s memo. A network-wide activation fires the activation
hook ONCE on the main site, so `plugin_activation_hook( $network_wide )` runs
`activate_site()` through `Migration::for_each_site()`; `plugin_unregister_hook()`
does the same with `uninstall_site()`. A site created later needs nothing: its
first request runs the version bump, finds no old rows and completes as fresh.
The Network Admin's plugin row cannot report one state for every site, so it
counts the pending ones and points at each site's own Migration screen. Section
9 of `verify-key-bridge.php` (88) drives the re-decide and both loop shapes on
this single-site install.

## Lazy loading — what a request actually PARSES (2026-09-16)

`E:\Local Testing\verify-lazy-load.php front | admin | ajax [-v]` counts the PHP files each
plugin includes on one request and their bytes, and **carries a BUDGET that fails the run
when the number goes back up**. Full plan, rejected candidates and what is left:
`C:\Users\UseR\.claude-vscode\plans\aae-architecture-lazy-load.md`.

| | before | after slice 1 |
|---|---|---|
| free, front end | 114 files / 1,625.6 KB | **109 / 1,421.5 KB** |
| both plugins | 240 / 2,918.9 KB | **235 / 2,714.9 KB** |

`admin` and `ajax` are unchanged by design — every gate is `is_admin()`.

**Bytes parsed, never wall-clock.** With OPcache warm, parse time bounces between runs by
more than the thing being measured. Bytes is the honest proxy and is the whole cost on a
host with no OPcache. The gain lands on uncached requests and on **admin-ajax and REST,
which are never page-cached and boot the whole plugin**; it buys nothing for a page-cached
visitor, where PHP never runs.

### The three rules

1. **Move the file load, never the hook registration.** The cheapest correct form is a
   class-STRING callable — `[ Admin_Rest::class, 'register_routes' ]` — because PHP does not
   resolve it, and so does not autoload, until the hook fires.
2. **`class_exists( $x, false )` starts answering false** once a class is no longer eager.
   Grep every `class_exists(` in BOTH plugins before moving one.
3. **DANGER — a file that registers Elementor CONTROLS is not editor-only.**
   `get_settings_for_display()` filters settings by ACTIVE controls, so a control not
   registered on the front end is dropped and its saved value is invisible at render.
   `inc/class-wcf-starter-animations.php` (37 KB; `inc/class-blacklist.php` was the other one,
   removed 2026-12-19) hooks only `elementor/element/*/after_section_end` and `elementor/editor/after_enqueue_scripts`,
   reads as pure editor code, and **must stay eager**. The ATOMIC side is the opposite — panel
   Controls are separate from the props Schema and the render reads the Schema — which is why
   `Atomic\Editor\Schema_Trim` and `Atomic\Presets\Requires` *are* safely gated. Check which
   layer the render reads; do not generalise either way.

### The card registries left class-atomic.php

`class-atomic.php` was 332.8 KB and built both dashboard registries in its CONSTRUCTOR,
which runs on every request. The seam: **`is_widget_active()` and `is_extension_active()`
never read them** — the first answers from `always_active_lookup()`, the parent map and the
saved option, the second from the saved option alone, and registration reads the separate
`get_available_widgets()`. Every card-list reader is admin, editor or import.

So the two literals are now `inc/AtomicWidgets/registry/{widgets,extensions}.php`, `require`d
on first ask by `widgets_registry()` / `extensions_registry()`; the class is **232.6 KB**.
Adding a widget still means an entry in the data file AND one in `build_available_widgets()`
— see [Registering a new widget or extension](#registering-a-new-widget-or-extension--what-must-stay-in-sync).

**`assert_registry_integrity()` is `is_admin()` now too.** It returns unless `WP_DEBUG`, but
on a WP_DEBUG site it asked for the card registry on every front-end request — defeating the
split on exactly the machines developers use. It diffs two STATIC lists, so it cannot answer
differently on a visitor's request; the `error_log` still arrives on the next admin load.

Test: `verify-atomic-registry-lazy.php` (23). It asserts BOTH halves, because each fails
silently alone — *lazy but wrong* (a caller reads a null property, the dashboard renders no
cards, nothing errors) and *correct but not lazy* (something asks on the front end and the
change buys nothing, with the site behaving identically). The laziness half runs in a CHILD
PROCESS: this suite must read the registry to check the first half, after which
`get_included_files()` can never answer the question again.

### Two harness traps this pass paid for

- **Do not add `-d auto_prepend_file=_wp-bootstrap.php` to a suite that defines `WP_ADMIN`
  itself.** The prepend boots WordPress as a front-end request first, so the suite's own
  `define()` lands too late. `verify-ajax-prefix` read 66/11 instead of 77/0 and
  `verify-cpt-import-registration` 4/9 purely from that. Only the genuinely legacy suites
  need it.
- **`verify-function-rename.php` read its "pre-rename" baseline from `HEAD`**, which stopped
  being true the moment the rename was committed — a green plugin failing its own suite. It
  resolves `git merge-base HEAD dashboard` now (`AAE_BASELINE_REF` overrides), and its
  failure message says so. Any suite that compares against "before" needs a ref that is not
  HEAD.

### Slice 2 — the traits, and the Builder's admin half (2026-09-16)

| | files | free parses |
|---|---|---|
| before the pass | 114 | 1,625.6 KB |
| after slice 1 | 109 | 1,421.5 KB |
| **after slice 2** | **105** | **1,270.9 KB** |

−354 KB on free, −22%. `admin` and `ajax` are unchanged throughout: every gate is
`is_admin()`. Budget re-armed at 233 files / 2,640,000 bytes.

**The four widget traits are PSR-4 files now, not includes.**
`inc/trait-wcf-{post-query,button,slider,nested-slider}.php` were `include_once`d in
`include_files()` — 123 KB on every request, including REST, admin-ajax and any page with
no Elementor content. They are `inc/Aaeaddon_{Post_Query,Button,Slider,Nested_Slider}_Trait.php`
now, so Composer's PSR-4 map loads each one at the moment a widget class that `use`s it is
DECLARED, which is what PHP already does for a trait. Every consumer already imported the
fully-qualified name, so nothing at a call site changed.

It also makes the pre-4.2 ALIASES for those trait names resolve on demand: they used to
work only because the `include_once` had already run. Note the legacy name of the nested
slider one is `AAE_Nested_Slider_Trait`, not `WCF_*` — read `inc/Compat/class-alias-map.php`
rather than guessing. Guard: `verify-widget-traits-lazy.php` (13) asserts none is eager,
each autoloads, all four aliases resolve, and a real widget file declares with the trait
resolved at class-declaration time.

**`theme-builder.php` was SPLIT, not gated.** It registers the `wcf-addons-template` CPT
and the header/footer/single/archive overrides (front end) *and* draws the Builder list
table (admin), so no gate fits. `inc/theme-builder/theme-builder-admin.php` holds the 30 KB
that can only ever run in wp-admin — `admin_menu`, `admin_footer`, `admin_enqueue_scripts`,
`views_edit-`, the two `manage_<cpt>_` columns hooks and three `wp_ajax_` writers — and the
constructor requires it under `is_admin()`. admin-ajax IS `is_admin()`, so the writers still
answer.

What made it safe to cut there: the six helpers the admin half calls
(`get_template_type()`, `get_offered_template_type()`, the four `*_location_selections()`)
are all **`public static`** and stay in the main class, because the front end, Pro's
`global-elements.php` and the Code Snippet edit screen read them. Every `$this->` reference
inside the moved code pointed at another moved method; only `self::` references had to be
rewritten. Check that before cutting any class in half — one `$this->` into the half that
stays is a fatal that only fires on the screen nobody tested.

Guard: `verify-theme-builder-admin-split.php` (38 admin / 30 front). It asserts the hook
wiring in both directions AND **runs the moved bodies** — a hook-only test sleeps through a
missed `self::` rewrite, since that fatals only when an administrator opens the screen.

**Rejected again, with the measurement:** `class-animation-settings.php` (88.7 KB) — `get()`
resolves defaults from `schema()`, so the schema is front-end work; `class-loop-filter-auth.php`
(74.4 KB) — required by the Loop Grid widget itself, not eagerly; Pro's
`class-cache-compat-page.php` (80.3 KB) — its `wp` / `wp_enqueue_scripts` hooks are the
per-page cache overrides every visitor needs, so it is a split like the Builder, not a gate.

**Suite harness gained `_wp-bootstrap.php`** in the scratchpad: the legacy `wp eval-file`
suites want `$args` and a booted WordPress, and there is no `wp-cli.phar` on this machine.
It boots as a FRONT END deliberately — see the trap above about suites that define
`WP_ADMIN` themselves. It gained a small `WP_CLI` stand-in (log/success/warning/
error/halt) in the same spirit, because the legacy suites report through it.

### Slice 3 — the custom-* trio (2026-09-17)

`class-custom-icon.php`, `class-custom-fonts.php` and `class-custom-cpt.php` each
registered something the front end needs AND drew a wp-admin screen, so each was SPLIT the
way the Builder was: the front half stays on the `*_Lite` class, the admin half moves to a
new `*_Admin` singleton (same namespace, NOT PSR-4 named) that the main constructor
requires under `is_admin()`. Front kept: the CPT/taxonomy registration and the import
re-register, `@font-face` printing and every `elementor/fonts/*` filter, the icon CPT and
its frontend scripts. Shared helpers became `public static` on the main class, or are
reached through `MainClass::instance()->method()`. Main files: icon 30.7 → 7.9 KB, fonts
28.5 → 22.1, cpt 38.5 → 23.1. Commit `7cef6dbd`.

### Slice 4 — `class-atomic.php` → `Atomic_Admin`, and the class-string callable (2026-09-17)

The biggest single file left, 241.9 KB parsed on every request, a third of it unreachable
from a front-end render. 37 methods (71.7 KB) moved to `inc/AtomicWidgets/Atomic_Admin.php`
— dashboard payload, the six settings AJAX writers/readers, the opt-in signal and its undo
snapshot/restore, the editor AJAX, the front-end loop-grid pagination endpoint, the editor
bundle's enqueue, the import data-loss guard, the WP_DEBUG registry drift check. Commit
`bd9f358b`. Front-end request 2,593.9 → **2,523.1 KB**; the free plugin alone, A/B'd
against the pre-split build, 1,253.7 → 1,182.8 KB with the median boot moving 689.8 →
691.6 ms, i.e. inside this machine's ±80 ms spread. Budget re-armed at 2,625,000 bytes.

**Nothing here is loaded by a gate, and that is the point.** Every hook stays registered
from `Atomic::init_hooks()` at the same priority and in the same order; only the callable
changes, from `[$this,'x']` to **`[ Atomic_Admin::class, 'x' ]`**, which PHP does not
resolve — and therefore does not autoload — until the hook actually fires. This is rule 1
taken all the way, and it is strictly SAFER than `is_admin()`: `import_end` fires under
WP-CLI, where `is_admin()` is false, so gating it would silently switch off the
import-time data-loss guard. admin-ajax IS `is_admin()`, so every AJAX body — the nopriv
loop-grid endpoint a visitor posts to included — is parsed only where it can be called.
The cost is that the moved methods must be **static**, so the class is PSR-4 named and the
moved bodies reach shared state through `Atomic::instance()->…` / `Atomic::…`.

**Three things were deliberately NOT moved, each with its measurement:**

| kept | KB | why |
|---|---|---|
| `build_available_widgets()` | 47.2 | registration reads it on the front end |
| `migrate_newly_offered_extensions()` + the two backfills | 6.9 | they run INLINE on `plugins_loaded` in EVERY context. An `is_admin()` gate would leave a newly offered extension switched OFF on the front end between a plugin update and the next admin visit — a silent regression, and not worth 6.9 KB |
| `build_nav_menu_tree()` | ~1 | `Aaeaddon_A_Nav_Menu_Sync` calls it by name, unconditionally |

The four memo caches (`active_widgets`, `active_extensions`, `registerable_classes`,
`widget_active_cache`) stay **private** — every READ of them is still on Atomic — and the
split half resets them through one new `Atomic::flush_active_caches( 'widgets'|'extensions'|'all' )`
instead of four public properties. Nine private/protected helpers became public because
the moved code calls them.

#### DANGER — a class split is only proven by RUNNING the moved bodies

Both defects this split introduced are invisible to `php -l`, to a hook-wiring assertion
and to a laziness check, because they fire only when a body executes:

1. **`self::` that meant the OTHER class.** A codemod that rewrites `$this->x()` leaves
   `self::x()` alone — and in the original those meant Atomic's STATIC helpers
   (`has_atomic_usage`, `is_elementor_atomic_active`, `get_sample_post`,
   `count_atomic_usage`, `load_loop_grid_class`). After the move `self::` is the new class.
2. **A constant that was `private` on the class you cut away from.** `PARKED_WIDGETS` and
   `PANEL_CATEGORY_ORDER` were private; `Atomic::PARKED_WIDGETS` from the split half is a
   fatal, and it took **the whole of wp-admin** down through `assert_registry_integrity()`
   on `elementor/init` under WP_DEBUG — a method no suite called.

So the guard is two-part and both halves are needed: a **static cross-class check** (every
`Atomic::` member the split half touches must be public — constants, methods and
properties) and **`smoke-atomic-exec.php`**, which calls every safe moved body in an admin
context with `WP_DEBUG` on and fails on any PHP diagnostic, not only on the one being
hunted. `smoke-atomic.php` covers the other half: the hooks are registered as class-string
callables, registering them does NOT autoload, and the class resolves when asked.

#### A suite that sets its fixture with `delete_option()` cannot reach a bridged key

Three of the five atomic suites failed after the split and **none of them because of it**.
They set up their fixtures with a plain `delete_option()`, and WordPress fires no hook for
a delete of a row that does not exist — so with `Key_Bridge` live and the pre-4.2 row still
the live one, deleting the `aaeaddon_*` spelling is a silent no-op and the read redirect
keeps serving the old value. That is precisely why `Key_Bridge::delete_option()` exists,
and the plugin's own code (`restore_atomic_undo()`, `forget_atomic_undo()`) already used
it. **Any suite that needs a renamed key ABSENT must delete through the bridge.**

`verify-atomic-editor-deps.php` had a second, older hole: it emptied the WIDGET option
alone and then asserted `has_active_atomic()` is false — but that is widgets **OR**
extensions, and this site has 27 extensions on, so the "off" case had never actually
reached the state it asserted. Its fixture now drives both options and restores both
ABSENT-vs-EMPTY.

Verified after the split: registry-lazy 23/0, autoenable 20/0, optin 61/0, usage-count
17/0, editor-deps 18/0, `verify-loop-filter-frontend.mjs` all-pass (the moved visitor
endpoint end to end, its 400 guards included), `verify-loop-filter-forms-editor.mjs` 17/0
with no JS error in the real editor, `smoke-atomic.php` 38/0, `smoke-atomic-exec.php` 18/0.

### Slice 5 — the PRO side, and why slice 4's trick does NOT travel (2026-09-17)

The four remaining candidates, done together (PRO commit `08f2bd42`). Pro front-end
1,331.5 → **1,181.5 KB**, 129 → 125 files; both plugins 2,523.1 → 2,373.1 KB. Re-measured
later the same day with this site's v3 options empty: **226 files / 2,384,589 bytes**,
stable across three runs. Budget re-armed at **230 files / 2,400,000 bytes**.

**PRO HAS NO COMPOSER AUTOLOADER — every class is `require_once`d by path.** So slice 4's
class-string callable is not available here: `[ Cache_Compat_Panel::class, 'ajax_get' ]`
would resolve to nothing and fatal. The equivalent with the same property — the file is
read at the moment a hook actually fires, never on a visitor's page view — is **one
`require_once` behind one static accessor**, with each hook registered as a closure:

```php
public static function panel(): Cache_Compat_Panel {
    require_once __DIR__ . '/class-cache-compat-panel.php';
    return Cache_Compat_Panel::instance();
}
// ...
add_action( 'admin_bar_menu', static function ( $bar ) { self::panel()->admin_bar_node( $bar ); }, 100 );
```

| change | effect |
|---|---|
| `class-cache-compat-page.php` split → new `class-cache-compat-panel.php` | 80.6 → 28.8 KB |
| `inc/trait-slider.php` require deleted — **nothing uses it** | −37.9 KB |
| `inc/core/plugin-updater.php` included behind the updater's own guards | −22.6 KB |
| `inc/Diagnostics` deferred to `wp` behind a capability gate | −38.4 KB |

**The dead trait is the one worth remembering.** All four slider widgets import FREE's
trait of the same short name and always have — before the 4.3 rename they said
`use WCF_ADDONS\WCF_Slider_Trait`, which is the same free file (verified at `e5ea9863`).
37.9 KB parsed on every request, cron and REST included, for a trait nothing uses.
**The file is DELETED** (`1117a179`), and the deletion has one asymmetric follow-up worth
knowing: `pro/inc/Compat/pro-class-alias-map.php` lost `AAE_Slider_Trait =>
Aaeaddon_Slider_Trait` (Pro's own pre-rename map, target gone), while
`pro/inc/Compat/class-alias-map.php` KEEPS `Aaeaddon_Slider_Trait => WCF_Slider_Trait` —
same short name, a different trait, and that one is the FREE-facing map the four widgets
need on a pre-4.2 free. Read which map before touching either.

**`asset_inventory()` deliberately stayed on the FRONT half** — `apply_overrides()`'s
`wp_footer` closure calls it on an ordinary page view. Map the cross-half calls before
cutting, not after.

**Diagnostics is a LOAD gate, not a second copy of `should_run()`.** `boot()` returns
early on the front end after hooking `wp`; `boot_frontend()` then loads only for a
logged-in `manage_options` user and only outside ajax/feed/REST. admin-ajax IS
`is_admin()`, so the AJAX handler and the import enabler never went near this.

Same proof rule as slice 4 — the moved bodies are RUN, not linted: scratchpad
`smoke-cache-panel.php` 50/0 (laziness, hook wiring, cross-class visibility, execution)
and `smoke-pro-lazy.php` 31/0, which declares all four slider widget classes for real
because a trait resolved wrongly fatals at class declaration. Suites:
`verify-cache-compat-page.php` 15/0 (updated for the split), `verify-cache-scope.php`
36/0, `verify-cache-compat-page.mjs` 16/0, `verify-cache-scope-modal.mjs` 17/0,
`verify-speed-panel.mjs` 30/0, `verify-pro-prefix.php` 46/0, `verify-ajax-prefix.php`
114/0.

**The pass is COMPLETE — all three budgets are armed** (2026-09-17). `admin` and `ajax`
both measure **257 files / 3,002.1 KB** and are armed at 263 / 3,180,000 bytes.

> **Re-armed later the same day**: front **233 files / 2,399.9 KB** (budget 238 /
> 2,530,000), admin + ajax **265 / 3,077.4 KB** (budget 270 / 3,250,000). The +7
> files are shipped code — `Atomic/Compat/Elementor_Chunk_Runtime.php`, Pro's
> `Compat/Legacy_Hooks.php`, and `Presets/Rest.php` + `Presets/Controls.php`,
> which now parse on a visitor request (7.6 KB; rule 1 — a class-constant read
> autoloads the file; a candidate for the next slice, not a regression worth a
> red row).

**The two admin shapes are identical, and that is the fact, not a copy-paste.**
admin-ajax IS `is_admin()`, so every `is_admin()` gate in both plugins opens for both
and the two requests parse the same tree. The rows are kept separate anyway: the day a
gate asks something finer than `is_admin()` — a screen id, `DOING_AJAX`, a capability —
the two numbers diverge, and one shared row would hide precisely that.

**The AJAX row is the one worth watching.** admin-ajax and REST are never page-cached,
so a visitor-facing endpoint — loop-grid pagination, a form submit, post reactions —
pays that whole parse on every hit, where a cached page pays nothing at all. That is
also where the next slice of this work would pay for itself, if there is ever one:
3,002 KB on a request a visitor can trigger is the largest number left in the file.

**The front budget is 232 files / 2,470,000 bytes, above the steady state on purpose.**
Two drifts were measured: running `verify-namespace-skew.php oldfree` makes the very next
front-end measurement read 228 files / 2,391.2 KB — once, reproduced three times, back to
226 / 2,336.6 KB on the run after — and this tree is edited by other sessions while the
suite runs (~8 KB between otherwise identical measurements). **Measure three times, use
the steady number, arm above the spike** — a budget pinned to the steady state alone goes
red because of an unrelated suite.

#### Three harness truths this slice paid for

1. **`wpEval` runs PHP out of `e:/Local Sites/app/public`** (`lib/aae-harness.mjs`'s
   `const WP`), a DIFFERENT and older plugin tree from the one `BASE` serves. They share
   only the database, so anything `wpEval` names by class must exist in BOTH.
2. **Another plugin's WP-CLI output lands ahead of your `echo`.** LiteSpeed purges on
   every CLI boot of that tree and prints `Success: Purged all caches successfully.`
   through `Admin_Display::success()`, deferred to `after_setup_theme` — which reached
   `JSON.parse` and killed `verify-speed-panel.mjs` at module level. `wpEval` passes
   `--quiet` now: it drops `WP_CLI::success`/`log` and keeps `Error:`, so a real fatal
   still comes through. Do not replace it with a line-filter heuristic.
3. **LiteSpeed is ACTIVE on development.local and `LITESPEED_ON` is defined** — what is
   off is the OPTIMIZER (`optm-css_comb` / `optm-js_comb` / `media-lazy` empty,
   `optm-js_defer` `'0'`). Any assertion of the form "LiteSpeed optimized this render"
   therefore fails on a correct plugin; `verify-speed-panel.mjs` now refuses to start and
   names the two commands (`node _run-ls.mjs js-delay`, `node _run-ls.mjs lazy-on`).
   **`all-off` is NOT a restore** — it also clears `optm-css_comb_ext_inl` /
   `optm-js_comb_ext_inl`, which are on here; put the exact scalars back.

Same family: `verify-ajax-prefix.php`'s ten loop-builder failures were the **extension
being switched off on this site**, not a missing alias — that block is conditional now
and prints a loud SKIP (114/0). And `verify-lazy-load.php`'s budget comments had been
quoting a KB figure while writing the byte budget as if KB were bytes/1000; `kb()` is
bytes/1024. Set that budget from the byte total.

**A debug.log line that is the harness, not the plugin:** a CLI probe that
`define( 'DB_HOST', … )` before `wp-load.php` makes wp-config's own `define()` emit
"Constant DB_HOST already defined", and with `display_errors` on that IS output — so any
later `header()`/`setcookie()` warns "headers already sent … wp-config.php:47"
(Pro's post-views `setcookie` at `inc/hook.php:528`, and WooCommerce's
`ComingSoonRequestHandler` from the same cause). Put
`ini_set( 'display_errors', '0' )` at the top of such a probe.

