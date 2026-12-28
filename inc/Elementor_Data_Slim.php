<?php
/**
 * Drops the empty settings a V3 element tree carries, without changing what
 * the page renders.
 *
 * Many V3 files on the template server were exported with every control's
 * value baked in, mostly empty: 1,000–3,000 keys per element. Elementor's own
 * save strips a value only when it EQUALS the control's default, and an empty
 * value rarely does, so they all travel with every save. Measured: one section
 * made a 533 KB save request (39 KB without the empty values), and two
 * sections went over XServer's 1 MB WAF limit with a 413.
 *
 * Used in two places: Library_Source::get_data() (a template being inserted)
 * and Elementor_Data_Slim_Tool (a page that was saved heavy before this
 * existed).
 *
 * A value is dropped only when it changes nothing:
 *  - it is empty, AND
 *  - its control is known here AND that control's default is empty too.
 * An empty value whose default is NOT empty is kept: a switcher with default
 * 'yes' saved as '' is a deliberate "off", and dropping it would switch the
 * option back on. A key with no known control is kept as well — except an
 * EMPTY value named like one of this plugin's own V3 extension controls
 * (`wcf_…`): an extension switched off here registers no controls, so that
 * value does nothing now, and its control's default is empty too (measured,
 * see settings()). An element type this site does not know, and every atomic
 * (V4) element, is left untouched.
 *
 * @package Wealcoder\AnimationAddons
 */

namespace Wealcoder\AnimationAddons;

defined( 'ABSPATH' ) || exit;

final class Elementor_Data_Slim {

	/**
	 * Keys inside a value that only describe it (a unit, a link toggle, where an
	 * image came from) and say nothing on their own: `{unit:"px", size:""}` is
	 * as empty as `""`.
	 */
	const META_KEYS = [ 'unit', 'isLinked', 'source', 'sizes' ];

	/** Every breakpoint suffix Elementor can give a responsive control. */
	const DEVICES = 'mobile_extra|tablet_extra|mobile|tablet|laptop|widescreen';

	/** @var array<string, array|null> Controls per element type, for one request. */
	private $controls = [];

	/**
	 * @param array $elements Elements array.
	 * @return array
	 */
	public function elements( array $elements ): array {
		foreach ( $elements as $i => $element ) {
			if ( ! is_array( $element ) ) {
				continue;
			}
			if ( ! empty( $element['settings'] ) && is_array( $element['settings'] ) ) {
				$controls = $this->controls_for( $element );
				if ( null !== $controls ) {
					$elements[ $i ]['settings'] = $this->settings( $element['settings'], $controls );
				}
			}
			if ( ! empty( $element['elements'] ) && is_array( $element['elements'] ) ) {
				$elements[ $i ]['elements'] = $this->elements( $element['elements'] );
			}
		}
		return $elements;
	}

	/**
	 * The control definitions for an element, or null when its type is unknown
	 * here or atomic (then nothing about it is changed).
	 */
	private function controls_for( array $element ) {
		$el_type = isset( $element['elType'] ) ? (string) $element['elType'] : '';
		$type    = 'widget' === $el_type ? ( isset( $element['widgetType'] ) ? (string) $element['widgetType'] : '' ) : $el_type;
		if ( '' === $type ) {
			return null;
		}
		$key = $el_type . ':' . $type;
		if ( array_key_exists( $key, $this->controls ) ) {
			return $this->controls[ $key ];
		}
		$plugin   = \Elementor\Plugin::$instance;
		$stack    = 'widget' === $el_type
			? $plugin->widgets_manager->get_widget_types( $type )
			: $plugin->elements_manager->get_element_types( $type );
		$controls = null;

		// Atomic (V4) elements keep typed props, not V3 control values; their
		// own schema decides what is saved. Never touch them.
		if ( $stack && ! method_exists( $stack, 'get_props_schema' ) ) {
			// Outside wp-admin (front end, WP-CLI) Elementor files every STYLE
			// control under a separate `style_controls` list, and get_controls()
			// leaves them out unless a CSS pass asked for them. Read both, so the
			// answer does not depend on where the request came from.
			$data     = method_exists( $stack, 'get_stack' ) ? $stack->get_stack() : null;
			$controls = is_array( $data )
				? (array) ( $data['controls'] ?? [] ) + (array) ( $data['style_controls'] ?? [] )
				: $stack->get_controls();

			// A widget's common controls (Advanced tab: margin, background,
			// border, motion effects…) live on the `common` widget, and
			// get_stack() merges only that widget's get_controls() — so its
			// style controls are missing outside wp-admin for the same reason.
			if ( is_array( $controls ) && $stack instanceof \Elementor\Widget_Base && ! $stack instanceof \Elementor\Widget_Common_Base ) {
				$common_name = method_exists( $stack, 'has_widget_inner_wrapper' ) && ! $stack->has_widget_inner_wrapper() ? 'common-optimized' : 'common';
				$common      = $plugin->widgets_manager->get_widget_types( $common_name );
				if ( $common && method_exists( $common, 'get_stack' ) ) {
					$common_data = $common->get_stack( false );
					$controls   += (array) ( $common_data['controls'] ?? [] ) + (array) ( $common_data['style_controls'] ?? [] );
				}
			}
		}

		$this->controls[ $key ] = is_array( $controls ) && $controls ? $controls : null;
		return $this->controls[ $key ];
	}

	/**
	 * @param array $settings Element (or repeater row) settings.
	 * @param array $controls Controls keyed by name.
	 * @return array
	 */
	private function settings( array $settings, array $controls ): array {
		foreach ( $settings as $key => $value ) {
			if ( '_id' === $key ) {
				continue;
			}
			// Global and dynamic maps: drop the empty entries, then the map if empty.
			if ( '__globals__' === $key || '__dynamic__' === $key ) {
				if ( is_array( $value ) ) {
					$value = array_filter(
						$value,
						static function ( $v ) {
							return ! ( '' === $v || null === $v || array() === $v );
						}
					);
					if ( $value ) {
						$settings[ $key ] = $value;
					} else {
						unset( $settings[ $key ] );
					}
				}
				continue;
			}

			$control = isset( $controls[ $key ] ) && is_array( $controls[ $key ] ) ? $controls[ $key ] : null;

			// A device variant (`_padding_tablet`) often has no control of its
			// own: with additional breakpoints on, Elementor registers ONE
			// responsive control and the editor makes the device copies in JS
			// (Controls_Stack::add_responsive_control). A device copy's default
			// is that control's `{device}_default`, or none — the desktop default
			// never applies to a device. Judge the variant by exactly that.
			if ( ! $control && is_string( $key ) && preg_match( '/^(.+)_(' . self::DEVICES . ')$/', $key, $device ) ) {
				$base = isset( $controls[ $device[1] ] ) && is_array( $controls[ $device[1] ] ) ? $controls[ $device[1] ] : null;
				if ( $base && ( ! empty( $base['is_responsive'] ) || isset( $base['responsive'] ) ) ) {
					$control = [
						'default'            => $base[ $device[2] . '_default' ] ?? '',
						'frontend_available' => ! empty( $base['frontend_available'] ),
					];
				}
			}

			// A frontend_available value is printed into the element's
			// data-settings for its JS, unit and all; leave those exactly as saved.
			if ( $control && ! empty( $control['frontend_available'] ) ) {
				continue;
			}

			// Repeater rows: slim each row against the repeater's own fields.
			if ( $control && isset( $control['type'] ) && 'repeater' === $control['type'] && is_array( $value ) && ! empty( $control['fields'] ) ) {
				$fields = [];
				foreach ( (array) $control['fields'] as $field_key => $field ) {
					if ( is_array( $field ) ) {
						$fields[ isset( $field['name'] ) ? $field['name'] : $field_key ] = $field;
					}
				}
				foreach ( $value as $row_index => $row ) {
					if ( is_array( $row ) ) {
						$value[ $row_index ] = $this->settings( $row, $fields );
					}
				}
				$settings[ $key ] = $value;
				continue;
			}

			// An empty value of one of OUR V3 extension controls that is not
			// registered here (the extension is switched off, or the feature no
			// longer exists) does nothing now, and its default is empty too.
			// Measured on a 2.2 MB page: 21,205 such values, 1.4 MB of the page;
			// with every extension switched on, 16,334 of them had a control and
			// only 2 a non-empty default — both switchers defaulting to 'no',
			// which reads as off exactly like ''. The other 4,871 belong to
			// controls that no longer exist anywhere (`wcf_sticky_*`).
			if ( ! $control && is_string( $key ) && self::is_blank( $value ) && self::is_own_orphan( $key ) ) {
				unset( $settings[ $key ] );
				continue;
			}

			if ( ! $control || ! self::is_blank( $value ) ) {
				continue;
			}
			if ( array_key_exists( 'default', $control ) && ! self::is_blank( $control['default'] ) ) {
				continue; // An empty value here switches a default OFF; keep it.
			}
			unset( $settings[ $key ] );
		}
		return $settings;
	}

	/** @var string[]|null Control-name prefixes owned by this plugin's V3 extensions. */
	private static $own_prefixes = null;

	/**
	 * Whether `$key` is named like one of this plugin's V3 extension controls.
	 *
	 * @param string $key Setting key.
	 */
	private static function is_own_orphan( string $key ): bool {
		if ( null === self::$own_prefixes ) {
			/**
			 * Filters the control-name prefixes whose EMPTY values are dropped even
			 * when no control by that name is registered on this site.
			 *
			 * @param string[] $prefixes Default [ 'wcf_' ].
			 */
			self::$own_prefixes = array_values( array_filter( (array) apply_filters( 'aaeaddon/elementor_data/slim_orphan_prefixes', [ 'wcf_' ] ), 'is_string' ) );
		}
		foreach ( self::$own_prefixes as $prefix ) {
			if ( '' !== $prefix && 0 === strpos( $key, $prefix ) ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Empty: null, '', an empty array, or an array whose every non-meta value is
	 * empty. 0, '0' and false are values, not empty.
	 *
	 * @param mixed $value Setting value.
	 */
	public static function is_blank( $value ): bool {
		if ( null === $value || '' === $value ) {
			return true;
		}
		if ( ! is_array( $value ) ) {
			return false;
		}
		foreach ( $value as $k => $v ) {
			if ( is_string( $k ) && in_array( $k, self::META_KEYS, true ) && ! is_array( $v ) ) {
				continue;
			}
			if ( 'sizes' === $k && array() === $v ) {
				continue;
			}
			if ( ! self::is_blank( $v ) ) {
				return false;
			}
		}
		return true;
	}
}
