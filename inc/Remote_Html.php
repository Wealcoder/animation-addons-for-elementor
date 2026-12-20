<?php
namespace Wealcoder\AnimationAddons;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Clean content that came from another server before this site stores it.
 *
 * A starter template is a whole design, so it holds more markup than a post:
 * inline SVG icons, a map in an iframe, a <style> block, form fields.
 * wp_kses_post() removes those. This list keeps them and still removes
 * everything that can run code: <script>, event attributes, srcdoc and
 * javascript: addresses.
 *
 * It runs for every user, also for an administrator: the content is not theirs.
 */
final class Remote_Html {

	/** Post types that ARE code. Cleaning would break it; they are imported switched off instead. */
	const CODE_TYPES = [ 'wcf-code-snippet', 'wpcode', 'elementor_snippet' ];

	/** @var array<string, array<string, bool>>|null */
	private static $allowed = null;

	/**
	 * Clean a value of any shape: text, JSON text, or a list of them.
	 *
	 * @param mixed $value Decoded or raw value.
	 * @return mixed The same shape. Text that holds nothing unsafe is returned unchanged.
	 */
	public static function clean( $value ) {
		if ( is_array( $value ) || $value instanceof \stdClass ) {
			return self::clean_list( $value );
		}

		if ( ! is_string( $value ) || '' === $value ) {
			return $value;
		}

		$first = substr( ltrim( $value ), 0, 1 );

		if ( '{' === $first || '[' === $first ) {
			// Objects stay objects, so an empty {} is not stored as [].
			$data = json_decode( $value );

			if ( is_array( $data ) || is_object( $data ) ) {
				$before = wp_json_encode( $data );
				$after  = wp_json_encode( self::clean_list( $data ) );

				return $before === $after ? $value : $after;
			}
		}

		return self::clean_text( $value );
	}

	/**
	 * @param array|\stdClass $items Decoded values.
	 * @return array|\stdClass
	 */
	private static function clean_list( $items ) {
		foreach ( $items as $key => $item ) {
			$item = 'custom_css' === $key ? self::clean_encoded_css( $item ) : self::clean( $item );

			if ( is_array( $items ) ) {
				$items[ $key ] = $item;
			} else {
				$items->{$key} = $item;
			}
		}

		return $items;
	}

	/**
	 * Custom CSS of an Elementor V4 style is stored encoded, in `raw`.
	 *
	 * @param mixed $css Custom CSS: plain text (V3) or an object with `raw` (V4).
	 * @return mixed
	 */
	private static function clean_encoded_css( $css ) {
		$sanitizer = '\Elementor\Modules\AtomicWidgets\Styles\Custom_Css_Sanitizer';
		$raw       = is_object( $css ) ? ( $css->raw ?? null ) : ( is_array( $css ) ? ( $css['raw'] ?? null ) : null );

		if ( ! is_string( $raw ) || '' === $raw || ! class_exists( $sanitizer ) ) {
			return self::clean( $css );
		}

		$raw = (string) $sanitizer::make()->sanitize_encoded( $raw );

		if ( is_object( $css ) ) {
			$css->raw = $raw;
		} else {
			$css['raw'] = $raw;
		}

		return $css;
	}

	private static function clean_text( string $text ): string {
		// The whole value is an address, as in the link of a button.
		if ( preg_match( '/^(?:javascript|vbscript|data:text\/html)/i', (string) preg_replace( '/[\x00-\x20]+/', '', $text ) )
			&& preg_match( '/^[\x00-\x20]*[a-z\x00-\x20]+:/i', $text ) ) {
			return '';
		}

		// Without a "<" there is no markup: CSS, sizes and plain text stay as they are.
		if ( false === strpos( $text, '<' ) ) {
			return $text;
		}

		// wp_kses() removes the tag but would leave the code behind as text.
		$text = (string) preg_replace( '@<script\b[^>]*>.*?</script\s*>@is', '', $text );
		// HTML inside an SVG. An icon does not need it, and left without its tag it would break the SVG.
		$text = (string) preg_replace( '@<foreignobject\b.*?</foreignobject\s*>@is', '', $text );

		// "Name <name@example.com>", the sender of a contact form, is not a tag.
		$mark = 'aaemail' . strtolower( wp_generate_password( 12, false ) );
		$text = (string) preg_replace( '/<([a-z0-9._%+-]+@[a-z0-9.-]+)>/i', $mark . 'o$1' . $mark . 'c', $text );

		add_filter( 'safe_style_css', [ self::class, 'allow_design_css' ] );
		$text = Kses::filter( $text, self::allowed() );
		remove_filter( 'safe_style_css', [ self::class, 'allow_design_css' ] );

		$text = strtr( $text, [ $mark . 'o' => '<', $mark . 'c' => '>' ] );

		// wp_kses() also encodes the ">" of "a > b" inside <style>.
		return (string) preg_replace_callback(
			'@(<style\b[^>]*>)(.*?)(</style>)@is',
			static function ( $part ) {
				return $part[1] . str_replace( '&gt;', '>', $part[2] ) . $part[3];
			},
			$text
		);
	}

	/**
	 * Properties a design uses in a style attribute, next to the ones WordPress allows.
	 *
	 * @param string[] $properties Allowed CSS properties.
	 * @return string[]
	 */
	public static function allow_design_css( $properties ) {
		return array_merge(
			(array) $properties,
			[ '-webkit-background-clip', '-webkit-box-orient', '-webkit-line-clamp', '-webkit-mask', '-webkit-mask-image', '-webkit-text-fill-color', '-webkit-text-stroke', 'animation', 'animation-delay', 'animation-duration', 'appearance', 'backdrop-filter', '-webkit-backdrop-filter', 'clip-path', 'content-visibility', 'display', 'enable-background', 'fill', 'fill-opacity', 'fill-rule', 'font-variant-numeric', 'inset', 'isolation', 'list-style', 'list-style-position', 'mask', 'mask-type', 'mix-blend-mode', 'object-fit', 'object-position', 'overflow-wrap', 'overflow-x', 'overflow-y', 'perspective', 'pointer-events', 'shape-rendering', 'stop-color', 'stop-opacity', 'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width', 'text-overflow', 'text-shadow', 'text-wrap', 'touch-action', 'transform', 'transform-origin', 'transform-style', 'transition', 'user-select', 'visibility', 'white-space', 'will-change', 'word-break', 'word-wrap' ]
		);
	}

	/** @return array<string, array<string, bool>> Tag => attributes, as wp_kses() wants it. */
	private static function allowed(): array {
		if ( null !== self::$allowed ) {
			return self::$allowed;
		}

		$list   = static function ( string $names ): array {
			return array_fill_keys( explode( ' ', $names ), true );
		};
		$global = $list( 'class id style title role tabindex dir lang hidden data-* aria-atomic aria-busy aria-checked aria-controls aria-current aria-describedby aria-details aria-disabled aria-expanded aria-haspopup aria-hidden aria-invalid aria-label aria-labelledby aria-level aria-live aria-modal aria-multiselectable aria-orientation aria-owns aria-placeholder aria-pressed aria-readonly aria-required aria-roledescription aria-selected aria-valuemax aria-valuemin aria-valuenow aria-valuetext itemprop itemscope itemtype itemid content' );
		$field  = $global + $list( 'name value type placeholder required disabled readonly checked selected multiple min max step minlength maxlength pattern rows cols size for form autocomplete label accept inputmode' );
		$svg    = $global + $list( 'xmlns xmlns:xlink xmlns:svg xml:space version viewbox preserveaspectratio width height x y x1 y1 x2 y2 cx cy r rx ry fx fy d points dx dy rotate startoffset method spacing side textlength lengthadjust transform gradienttransform gradientunits patterntransform patternunits patterncontentunits spreadmethod offset clippathunits maskunits maskcontentunits mask-type fill fill-opacity fill-rule clip-path clip-rule mask opacity stroke stroke-width stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset stroke-opacity stop-color stop-opacity color display visibility overflow enable-background focusable vector-effect shape-rendering color-interpolation color-interpolation-filters font-family font-size font-weight font-style letter-spacing text-anchor dominant-baseline pathlength href xlink:href filter filterunits primitiveunits in in2 result stddeviation mode values type operator k1 k2 k3 k4 flood-color flood-opacity scale basefrequency numoctaves seed stitchtiles xchannelselector ychannelselector tablevalues slope intercept amplitude exponent radius' );

		$extra = [
			'img'     => $list( 'srcset sizes decoding fetchpriority loading' ),
			'iframe'  => $global + $list( 'src width height name allow allowfullscreen frameborder loading referrerpolicy scrolling sandbox' ),
			'style'   => $list( 'type media id' ),
			'source'  => $global + $list( 'src srcset sizes type media width height' ),
			'track'   => $list( 'src kind srclang label default' ),
			'picture' => $global,
			'meta'    => $list( 'itemprop content' ),
			'video'   => $list( 'controlslist crossorigin disablepictureinpicture disableremoteplayback' ),
			'center'  => $global,
			'form'    => $global + $list( 'action method name target enctype novalidate accept-charset autocomplete' ),
		];

		foreach ( explode( ' ', 'input select option optgroup textarea button label output fieldset legend datalist progress meter' ) as $tag ) {
			$extra[ $tag ] = $field;
		}

		foreach ( explode( ' ', 'svg g image path rect circle ellipse line polyline polygon defs clippath mask pattern lineargradient radialgradient stop use symbol title desc text tspan textpath filter feblend fecolormatrix fecomponenttransfer fecomposite fedisplacementmap feflood fefunca fefuncb fefuncg fefuncr fegaussianblur femerge femergenode femorphology feoffset feturbulence' ) as $tag ) {
			$extra[ $tag ] = $svg;
		}

		$post = wp_kses_allowed_html( 'post' );

		foreach ( $extra as $tag => $attributes ) {
			$post[ $tag ] = ( isset( $post[ $tag ] ) && is_array( $post[ $tag ] ) ? $post[ $tag ] : [] ) + $attributes;
		}

		foreach ( $post as $tag => $attributes ) {
			$post[ $tag ] = ( is_array( $attributes ) ? $attributes : [] ) + $global;
		}

		self::$allowed = $post;

		return self::$allowed;
	}
}
