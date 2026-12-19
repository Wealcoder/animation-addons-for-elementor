<?php
namespace Wealcoder\AnimationAddons;

defined( 'ABSPATH' ) || exit;

/**
 * May this site load designs or templates from our servers?
 *
 * Off until an administrator allows it, once per service, on the screen that
 * needs it. A request shows the address of the site (or of the browser) to that
 * service, so it is a decision for the whole site. Every PHP request to these
 * services asks given() first; the screens read for_js() before a browser one.
 */
final class Remote_Consent {

	/** Designs for Atomic Widgets: crowdytheme.com. */
	const PRESETS = 'presets';

	/** Starter templates and the editor's library: themecrowdy.com, block.animation-addons.com. */
	const TEMPLATES = 'templates';

	const OPTIONS = [
		self::PRESETS   => 'aaeaddon_remote_presets_allowed',
		self::TEMPLATES => 'aaeaddon_remote_templates_allowed',
	];

	const REST_NAMESPACE = 'aae/v1';
	const REST_ROUTE     = '/remote-consent';

	public static function init(): void {
		add_action( 'rest_api_init', [ self::class, 'register_route' ] );
	}

	public static function given( string $service ): bool {
		return isset( self::OPTIONS[ $service ] ) && 'yes' === get_option( self::OPTIONS[ $service ] );
	}

	public static function can_change(): bool {
		return current_user_can( 'manage_options' );
	}

	public static function save( string $service, bool $allowed ): void {
		if ( isset( self::OPTIONS[ $service ] ) ) {
			update_option( self::OPTIONS[ $service ], $allowed ? 'yes' : 'no' );
		}
	}

	/** What a message says when a request was refused for want of consent. */
	public static function refused_message(): string {
		return __( 'Loading templates from our servers is not allowed on this site yet. An administrator can allow it on the Starter Templates screen.', 'animation-addons-for-elementor' );
	}

	/**
	 * What a screen needs to ask the question and save the answer.
	 *
	 * @return array{service:string,allowed:bool,canChange:bool,url:string,nonce:string}
	 */
	public static function for_js( string $service ): array {
		return [
			'service'   => $service,
			'allowed'   => self::given( $service ),
			'canChange' => self::can_change(),
			'url'       => esc_url_raw( rest_url( self::REST_NAMESPACE . self::REST_ROUTE ) ),
			'nonce'     => wp_create_nonce( 'wp_rest' ),
		];
	}

	public static function register_route(): void {
		register_rest_route(
			self::REST_NAMESPACE,
			self::REST_ROUTE,
			[
				'methods'             => \WP_REST_Server::CREATABLE,
				'callback'            => [ self::class, 'handle' ],
				'permission_callback' => [ self::class, 'can_change' ],
				'args'                => [
					'service' => [
						'type'     => 'string',
						'enum'     => array_keys( self::OPTIONS ),
						'required' => true,
					],
					'allowed' => [
						'type'     => 'boolean',
						'required' => true,
					],
				],
			]
		);
	}

	public static function handle( \WP_REST_Request $request ): \WP_REST_Response {
		$service = (string) $request->get_param( 'service' );

		self::save( $service, (bool) $request->get_param( 'allowed' ) );

		return new \WP_REST_Response( [ 'allowed' => self::given( $service ) ], 200 );
	}
}
