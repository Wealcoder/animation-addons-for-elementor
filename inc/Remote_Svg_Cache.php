<?php
namespace Wealcoder\AnimationAddons;

defined( 'ABSPATH' ) || exit;

/**
 * Keeps a copy of the SVG icons that imported templates link to.
 *
 * An imported Elementor 4 page keeps the address of each icon on our template
 * server, and Elementor downloads that file again on every page view to print
 * it inline. A page with 50 icons waited for 50 downloads. This answers those
 * requests from a stored copy, so each icon is downloaded once.
 *
 * Only `.svg` files on our own template servers. A request that saves to a file
 * (the importer's) is left alone.
 */
final class Remote_Svg_Cache {

	const HOSTS = [
		'v4sites.animation-addons.com',
		'crowdytheme.com',
		'www.crowdytheme.com',
		'themecrowdy.com',
		'www.themecrowdy.com',
		'block.animation-addons.com',
	];

	const PREFIX   = 'aaeaddon_svg_';
	const MAX_SIZE = 204800;

	public static function init(): void {
		add_filter( 'pre_http_request', [ self::class, 'answer' ], 10, 3 );
		// Fires for failed requests too, unlike `http_response`.
		add_action( 'http_api_debug', [ self::class, 'remember' ], 10, 5 );
	}

	/**
	 * @param false|array|\WP_Error $pre  Answer of another filter, or false.
	 * @param array                 $args Request arguments.
	 * @param string                $url  Requested address.
	 * @return false|array|\WP_Error
	 */
	public static function answer( $pre, $args, $url ) {
		if ( false !== $pre || ! self::is_ours( $args, $url ) ) {
			return $pre;
		}

		$copy = get_transient( self::key( $url ) );

		if ( ! is_array( $copy ) || ! isset( $copy['svg'] ) ) {
			return $pre;
		}

		$found = '' !== $copy['svg'];

		return [
			'headers'  => [],
			'body'     => $copy['svg'],
			'response' => [
				'code'    => $found ? 200 : 404,
				'message' => $found ? 'OK' : 'Not Found',
			],
			'cookies'  => [],
			'filename' => null,
		];
	}

	/**
	 * @param array|\WP_Error $response Result of the request.
	 * @param string          $context  Always 'response'.
	 * @param string          $transport Transport class.
	 * @param array           $args     Request arguments.
	 * @param string          $url      Requested address.
	 */
	public static function remember( $response, $context, $transport, $args, $url ): void {
		$sanitizer = '\Elementor\Core\Utils\Svg\Svg_Sanitizer';

		if ( ! self::is_ours( $args, $url ) || ! class_exists( $sanitizer ) ) {
			return;
		}

		$svg = '';

		if ( 200 === (int) wp_remote_retrieve_response_code( $response ) ) {
			$body = wp_remote_retrieve_body( $response );

			if ( strlen( $body ) > self::MAX_SIZE ) {
				return;
			}

			$svg = (string) ( new $sanitizer() )->sanitize( $body );
		}

		// A missing file is asked for again after an hour, not on every view.
		set_transient( self::key( $url ), [ 'svg' => $svg ], '' === $svg ? HOUR_IN_SECONDS : YEAR_IN_SECONDS );
	}

	private static function is_ours( $args, $url ): bool {
		if ( ! empty( $args['stream'] ) || 'GET' !== strtoupper( (string) ( $args['method'] ?? 'GET' ) ) ) {
			return false;
		}

		$parts = wp_parse_url( (string) $url );

		return is_array( $parts )
			&& in_array( strtolower( $parts['host'] ?? '' ), self::HOSTS, true )
			&& '.svg' === strtolower( substr( $parts['path'] ?? '', -4 ) );
	}

	private static function key( $url ): string {
		return self::PREFIX . md5( $url );
	}
}
