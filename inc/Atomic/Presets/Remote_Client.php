<?php
namespace Wealcoder\AnimationAddons\Atomic\Presets;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Thin wp_remote_get() wrapper against the AAE Preset Server REST API
 * (themecrowdy.com — see aae-preset-server plugin). Mirrors the existing
 * server-side-fetch pattern already used by Library_Source::request_template_data()
 * (inc/library-source.php) — this plugin's JS never talks to the remote
 * server directly; only PHP does, then this plugin exposes its own proxy
 * route (see Rest.php) for the editor's JS to call.
 *
 * Never throws. Any failure (network error, non-200, malformed JSON) is
 * reported through wp_trigger_error() (a no-op unless WP_DEBUG is on — this
 * codebase has no centralized logger) and resolved to null/[] so callers can
 * always fall through to the next tier of the fallback/merge chain without
 * special-casing exceptions.
 */
final class Remote_Client {

	const BASE_URL = 'https://crowdytheme.com/assets/wp-json/aae-preset-server/v1';

	const TIMEOUT = 8;

	/**
	 * GET /manifest — cheap, no JSON bodies. Returns [] on any failure,
	 * including a genuinely-empty-but-200 response (both are "nothing to
	 * show", callers don't need to distinguish them).
	 *
	 * @return array<int, array> Manifest entries, or [] on failure.
	 */
	public function fetch_manifest( string $element_type = '', string $category = '' ): array {
		$data = $this->request( '/manifest', $element_type, $category );

		return $this->clean_list( $data['presets'] ?? [] );
	}

	/**
	 * GET /presets — full list with resolved `model` bodies.
	 *
	 * Unlike fetch_manifest(), this one DOES distinguish "the server answered
	 * with nothing" from "the request failed": null means the request itself
	 * failed (network error, non-200, malformed JSON), an array means the
	 * server answered and may legitimately be empty. Callers must keep the two
	 * apart — caching or displaying a failure as "this type has no presets" is
	 * what made the editor's preset control vanish for an entire session on a
	 * single network blip.
	 *
	 * @return array<int, array>|null Preset entries, or null on failure.
	 */
	public function fetch_presets_for_type( string $element_type, string $category = '' ): ?array {
		$data = $this->request( '/presets', $element_type, $category );

		if ( null === $data ) {
			return null;
		}

		return $this->clean_list( $data['presets'] ?? [] );
	}

	/**
	 * GET /presets/{id} — single preset with body. Returns null on any
	 * failure (network error, 404, malformed response).
	 */
	public function fetch_single( int $id ): ?array {
		$response = wp_safe_remote_get(
			self::BASE_URL . '/presets/' . $id,
			[ 'timeout' => self::TIMEOUT ]
		);

		if ( is_wp_error( $response ) ) {
			$this->log( 'fetch_single(' . $id . ') failed: ' . $response->get_error_message() );
			return null;
		}

		if ( 200 !== (int) wp_remote_retrieve_response_code( $response ) ) {
			return null;
		}

		$decoded = json_decode( wp_remote_retrieve_body( $response ), true );

		return is_array( $decoded ) ? $this->clean_entry( $decoded ) : null;
	}

	/**
	 * @param mixed $entries Decoded list.
	 * @return array<int, array>
	 */
	private function clean_list( $entries ): array {
		if ( ! is_array( $entries ) ) {
			return [];
		}

		return array_map( [ $this, 'clean_entry' ], array_values( array_filter( $entries, 'is_array' ) ) );
	}

	/**
	 * Sanitize one answer of the server before it is cached or shown.
	 *
	 * Everything is plain text, except the design itself (`model`), where a
	 * text setting may hold the same markup as a post.
	 */
	private function clean_entry( array $entry ): array {
		$clean = [];

		foreach ( $entry as $key => $value ) {
			switch ( $key ) {
				case 'id':
					$clean[ $key ] = (int) $value;
					break;
				case 'pro':
					$clean[ $key ] = (bool) $value;
					break;
				case 'thumbnail_url':
					$clean[ $key ] = is_string( $value ) ? esc_url_raw( $value, [ 'https', 'http' ] ) : '';
					break;
				case 'model':
					$clean[ $key ] = $this->clean_value( $value, 'wp_kses_post' );
					break;
				default:
					$clean[ sanitize_text_field( (string) $key ) ] = $this->clean_value( $value, 'sanitize_text_field' );
			}
		}

		return $clean;
	}

	/**
	 * @param mixed    $value    Decoded JSON value.
	 * @param callable $sanitize For text that holds markup.
	 * @return mixed
	 */
	private function clean_value( $value, callable $sanitize ) {
		if ( is_array( $value ) ) {
			foreach ( $value as $key => $item ) {
				$value[ $key ] = $this->clean_value( $item, $sanitize );
			}

			return $value;
		}

		// Only text with a "<" can hold markup. The rest (CSS, sizes, URLs,
		// "&") stays exactly as the design was made.
		return is_string( $value ) && false !== strpos( $value, '<' ) ? $sanitize( $value ) : $value;
	}

	/**
	 * @return array|null Decoded JSON body, or null on any request failure.
	 */
	private function request( string $path, string $element_type, string $category ): ?array {
		$args = [];

		if ( '' !== $element_type ) {
			$args['element_type'] = $element_type;
		}

		if ( '' !== $category ) {
			$args['category'] = $category;
		}

		$url = self::BASE_URL . $path;
		if ( ! empty( $args ) ) {
			$url = add_query_arg( $args, $url );
		}

		$response = wp_safe_remote_get( $url, [ 'timeout' => self::TIMEOUT ] );

		if ( is_wp_error( $response ) ) {
			$this->log( 'request(' . $path . ') failed: ' . $response->get_error_message() );
			return null;
		}

		$code = (int) wp_remote_retrieve_response_code( $response );

		if ( 200 !== $code ) {
			$this->log( 'request(' . $path . ') returned HTTP ' . $code );
			return null;
		}

		$decoded = json_decode( wp_remote_retrieve_body( $response ), true );

		if ( ! is_array( $decoded ) ) {
			$this->log( 'request(' . $path . ') returned malformed JSON' );
			return null;
		}

		return $decoded;
	}

	private function log( string $message ): void {
		// Developer-facing only: wp_trigger_error() is a no-op unless WP_DEBUG is
		// on, and core keeps display_errors off for REST/AJAX/JSON requests, so
		// the editor's preset fetch never sees it in the response body.
		wp_trigger_error( '', '[AAE Preset Remote_Client] ' . $message );
	}
}
