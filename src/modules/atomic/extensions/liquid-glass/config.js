/* eslint-env browser */

import { isEnabled, showPlayButton } from './predicates';

const PRESET_OPTIONS = [
	{ value: 'frosted', label: 'Frosted — even, fine grain (safe default)' },
	{ value: 'liquid-lens', label: 'Liquid Lens — wide, lens-like bend' },
	{ value: 'ripple', label: 'Ripple — horizontal water ripples' },
	{ value: 'crystal', label: 'Crystal — tight, sharp facets' },
	{ value: 'wave', label: 'Wave — long rolling waves' },
	{ value: 'prism', label: 'Prism — bend with extra colour' },
	{ value: 'soft-blur', label: 'Soft Blur — blur only, no bending' },
	{ value: 'jelly', label: 'Jelly — thick, soft wobble' },
];

const SHADOW_OPTIONS = [
	{ value: 'none', label: 'None — flat glass' },
	{ value: 'soft-glow', label: 'Soft Glow — light all round (default)' },
	{ value: 'bright-glow', label: 'Bright Glow — stronger all round' },
	{ value: 'wide-bloom', label: 'Wide Bloom — soft light far inwards' },
	{ value: 'top-light', label: 'Top Light — lit from above' },
	{ value: 'rim-light', label: 'Rim Light — crisp lit edge' },
	{ value: 'inner-shadow', label: 'Inner Shadow — thick, heavy glass' },
];

const PLAY_GROUP = 'aae_lg_';

// Every row repaints the canvas live (live_change) so the glass can be tuned
// by eye; the distortion needs Chromium, other browsers show the blur only.
const row = (bind, label, control, defaultValue, help, extra = {}) => ({
	bind,
	label,
	control,
	responsive: true,
	defaultValue,
	help,
	when: isEnabled,
	live_change: true,
	play_group: PLAY_GROUP,
	...extra,
});

const config = {

	anchorKey: 'aae-section-aae-liquid-glass',

	bindPrefix: PLAY_GROUP,

	fields: [
		{
			bind: 'enable',
			label: 'Enable Liquid Glass',
			control: 'switch',
			responsive: true,
			defaultValue: false,
			live_change: true,
			play_group: PLAY_GROUP,
			help: 'Turns this container into frosted glass: whatever sits behind it is blurred and bent. '
				+ 'It needs something behind it to show — put the container over an image, a video or a coloured '
				+ 'section, and give the container itself no background (or a very see-through one). '
				+ 'Switch "Enable in Editor" on below to see it while you build. '
				+ 'Per device: switch it off on Mobile to spare slower phones.',
		},

		row('preset', 'Glass Style', 'select', 'frosted',
			'The shape of the bending. Frosted is the safe one. Soft Blur bends nothing — use it when the '
			+ 'text behind the glass must stay readable. The bending itself only shows in Chrome, Edge and '
			+ 'other Chromium browsers; Safari and Firefox get the blur, so the glass still reads as glass.',
			{ options: PRESET_OPTIONS }),

		row('blur', 'Blur (px)', 'slider', 0,
			'Leave at 0 to use the glass style\'s own blur (5-16px, whichever suits it). '
			+ 'Move it only to override that: higher is more milky, lower is clearer.',
			{ min: 0, max: 50 }),

		row('distortion', 'Distortion (%)', 'slider', 100,
			'How hard the glass bends what is behind it. 100% is the style\'s own strength. '
			+ '0% turns the bending off and leaves the blur. Above 150% it reads as melted rather than glass, '
			+ 'and it costs the most to draw — keep it low on pages with many glass containers.',
			{ min: 0, max: 300 }),

		row('shadow', 'Glow', 'select', 'soft-glow',
			'The light inside the edge that makes the glass look thick. Set it to None for flat, plain glass.',
			{ options: SHADOW_OPTIONS }),

		row('border_width', 'Border Width (px)', 'slider', 1,
			'The lit rim of the glass. 1px is enough on most designs; 0 removes it. '
			+ 'This replaces any border set under Style.',
			{ min: 0, max: 20 }),

		row('border_color', 'Border Color', 'color', 'rgba(255,255,255,0.35)',
			'A see-through white reads as glass. Keep the transparency (the A slider) well under half — '
			+ 'a solid colour makes it look like a plain box with a blur.'),

		row('radius', 'Border Radius (px)', 'slider', 0,
			'Leave at 0 to use the glass style\'s own rounding (12-28px, whichever suits it) — '
			+ 'rounded corners are what make glass read as glass. Move it to override that: '
			+ 'half the height gives a pill, 1 gives square corners. '
			+ 'This replaces any radius set under Style.',
			{ min: 0, max: 500 }),

		{
			bind: 'enable_editor',
			label: 'Enable in Editor',
			control: 'switch',
			defaultValue: false,
			responsive: false,
			when: isEnabled,
			help: 'Shows the glass here in the editor as well, so you can tune it by eye. '
				+ 'Off by default because the bending is heavy to draw and slows the canvas down '
				+ 'when many containers use it. The glass always shows on the live page either way.',
		},
		{
			control: 'play-button',
			when: showPlayButton,
			play_group: PLAY_GROUP,
		},
	],
};

export default config;
