<?php
namespace Wealcoder\AnimationAddons\Atomic\Presets;

use Wealcoder\AnimationAddons\AtomicWidgets\Atomic;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * This plugin's own proxy REST route for the remote preset system. The
 * editor's JS calls THIS route (same-origin — no CORS involved) rather than
 * themecrowdy.com directly, because:
 *
 *  1. CORS: a direct browser fetch to themecrowdy.com would need it to send
 *     permissive CORS headers for every AAE install's domain — fragile.
 *  2. The transient/manifest-diff cache (Cache.php) has to live in PHP
 *     regardless, so the JS was always calling into this plugin's PHP.
 *  3. Matches this plugin's existing convention — Library_Source
 *     (inc/library-source.php) already proxies a remote fetch server-side,
 *     the JS never talks to block.animation-addons.com directly.
 */
final class Rest {

	const NAMESPACE = 'aae/v1';
	const ROUTE     = '/presets';

	public function register(): void {
		add_action( 'rest_api_init', [ $this, 'register_routes' ] );
	}

	public function register_routes(): void {
		register_rest_route(
			self::NAMESPACE,
			self::ROUTE,
			[
				'methods'             => \WP_REST_Server::READABLE,
				'callback'            => [ $this, 'get_presets' ],
				/*
				 * Editor-only. This route proxies a REMOTE fetch (Remote_Client ->
				 * the preset server), so a public permission callback let any
				 * anonymous visitor make this site issue outbound requests, and
				 * vary element_type/category to walk straight past the transient
				 * cache that is supposed to bound them. The only consumer is the
				 * editor panel's preset picker, which nobody without edit_posts
				 * can open.
				 */
				'permission_callback' => static function () {
					return current_user_can( 'edit_posts' );
				},
				'args'                => [
					'element_type' => [ 'type' => 'string', 'required' => true ],
					'category'     => [ 'type' => 'string', 'required' => false ],
				],
			]
		);
	}

	/**
	 * Attach "what does this site still need for this design to work".
	 *
	 * Computed here rather than fetched by the panel on demand, because the
	 * answer is what decides whether a card is offered plainly or with a
	 * requirement line, and a second round trip per card would arrive after the
	 * list had already painted. Every value it reads is a local lookup — an
	 * active-plugin check, post_type_exists(), ACF's own — so this costs no
	 * query and no request.
	 *
	 * The RAW `requires` is replaced by its normalised form on the way out: the
	 * panel and the installer must not be looking at two different readings of
	 * the same untrusted block.
	 */
	private function with_requires_status( array $entry ): array {
		if ( empty( $entry['requires'] ) ) {
			return $entry;
		}

		$entry['requires']        = Requires::normalize( $entry['requires'] );
		$entry['requires_status'] = Requires::status( $entry['requires'] );

		return $entry;
	}

	public function get_presets( \WP_REST_Request $request ): \WP_REST_Response {
		$type     = sanitize_text_field( (string) $request->get_param( 'element_type' ) );
		$category = sanitize_text_field( (string) $request->get_param( 'category' ) );

		if ( '' === $type ) {
			return new \WP_REST_Response(
				[
					'presets'       => [],
					'remote_failed' => false,
				],
				200
			);
		}

		$is_dev = class_exists( Atomic::class ) && Atomic::instance()->is_dev_environment_public();

		$cache  = new Cache();
		$result = $cache->get_presets_for_type( $type, $category, $is_dev );

		return new \WP_REST_Response(
			[
				'presets' => array_values( array_map(
					[ $this, 'with_requires_status' ],
					$result['presets']
				) ),
				/*
				 * A remote outage and a type that genuinely has no presets both
				 * produce an empty `presets` array on a 200 response, so the
				 * editor cannot tell them apart from the list alone — and it must,
				 * because it caches the answer for the whole session and hides the
				 * preset control on an empty one. This flag is that distinction:
				 * true means the remote half could not be read (and no cached copy
				 * existed), so the list is incomplete rather than authoritative.
				 */
				'remote_failed' => $result['remote_failed'],
			],
			200
		);
	}
}
