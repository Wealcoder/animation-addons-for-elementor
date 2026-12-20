<?php
/**
 * AAE Forms — reCAPTCHA v3: key store and check.
 *
 * Holds the site key and the secret key, and asks Google's siteverify endpoint
 * about the token of a submission. The site owner uses their own Google keys.
 * Nothing is sent unless a form has reCAPTCHA switched on and both keys are
 * saved. A check that cannot run blocks the submission: a form that asks for
 * reCAPTCHA must not quietly skip it.
 *
 * Unlike the Integrations providers, reCAPTCHA has ONE global config (one
 * Google reCAPTCHA v3 site), not one key per form — so this is a flat
 * site-key/secret-key pair, not a provider registry.
 *
 * @package AnimationAddonsForElementor
 * @since   4.0.0
 */

namespace Wealcoder\AnimationAddons\Forms;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Captcha {

	/** Single option holding [ 'site_key' => string, 'secret_key' => string ]. */
	const OPTION_KEYS = 'aaeaddon_form_recaptcha_keys';

	/** Google's default "human" threshold for v3 scores (0.0–1.0). */
	const DEFAULT_THRESHOLD = 0.5;

	const VERIFY_URL = 'https://www.google.com/recaptcha/api/siteverify';

	/** Seconds. The visitor waits for this answer. */
	const VERIFY_TIMEOUT = 10;

	/** @return array{site_key:string,secret_key:string} */
	private static function keys(): array {
		$keys = get_option( self::OPTION_KEYS, [] );
		$keys = is_array( $keys ) ? $keys : [];

		return [
			'site_key'   => (string) ( $keys['site_key'] ?? '' ),
			'secret_key' => (string) ( $keys['secret_key'] ?? '' ),
		];
	}

	public static function site_key(): string {
		return self::keys()['site_key'];
	}

	public static function secret_key(): string {
		return self::keys()['secret_key'];
	}

	public static function has_keys(): bool {
		$keys = self::keys();

		return '' !== $keys['site_key'] && '' !== $keys['secret_key'];
	}

	/** Store both keys at once. Either can be cleared with an empty string. */
	public static function set_keys( string $site_key, string $secret_key ): void {
		update_option(
			self::OPTION_KEYS,
			[
				'site_key'   => sanitize_text_field( $site_key ),
				'secret_key' => sanitize_text_field( $secret_key ),
			],
			false
		);
	}

	/** Masked secret key for UI display — same shape as Integrations::mask(). */
	public static function mask_secret(): string {
		$secret = self::secret_key();
		$len    = strlen( $secret );

		if ( 0 === $len ) {
			return '';
		}

		$tail = $len > 4 ? substr( $secret, -4 ) : $secret;

		return str_repeat( '•', 8 ) . $tail;
	}

	/**
	 * Check a v3 token with Google.
	 *
	 * @param string $token     Token the visitor's browser received from Google.
	 * @param string $remote_ip Optional visitor IP. Left out of the request when empty.
	 * @return array{ok:bool,score:float,available:bool,message:string}
	 *   `available` is false when no check could be made because the keys or the
	 *   token are missing.
	 */
	public static function verify( string $token, string $remote_ip ): array {
		if ( '' === $token || ! self::has_keys() ) {
			return [
				'ok'        => false,
				'score'     => 0.0,
				'available' => false,
				'message'   => 'reCAPTCHA not configured',
			];
		}

		/**
		 * Replace the built-in check with another callable: (string $token,
		 * string $secret_key, string $remote_ip) =>
		 * array{ok:bool,score:float,message:string}.
		 */
		$verifier = apply_filters( 'aaeaddon_form/recaptcha_verifier', null );

		$result = is_callable( $verifier )
			? (array) call_user_func( $verifier, $token, self::secret_key(), $remote_ip )
			: self::siteverify( $token, self::secret_key(), $remote_ip );

		return [
			'ok'        => (bool) ( $result['ok'] ?? false ),
			'score'     => (float) ( $result['score'] ?? 0.0 ),
			'available' => true,
			'message'   => (string) ( $result['message'] ?? '' ),
		];
	}

	/**
	 * One request to Google's siteverify endpoint.
	 *
	 * @param string $token      Token from the browser.
	 * @param string $secret_key The site owner's secret key.
	 * @param string $remote_ip  Optional visitor IP.
	 * @return array{ok:bool,score:float,message:string}
	 */
	private static function siteverify( string $token, string $secret_key, string $remote_ip ): array {
		$body = [
			'secret'   => $secret_key,
			'response' => $token,
		];

		if ( '' !== $remote_ip ) {
			$body['remoteip'] = $remote_ip;
		}

		$response = wp_safe_remote_post(
			self::VERIFY_URL,
			[
				'timeout' => self::VERIFY_TIMEOUT,
				'body'    => $body,
			]
		);

		if ( is_wp_error( $response ) ) {
			return [
				'ok'      => false,
				'score'   => 0.0,
				'message' => 'reCAPTCHA request failed: ' . $response->get_error_message(),
			];
		}

		$code = (int) wp_remote_retrieve_response_code( $response );
		$data = json_decode( wp_remote_retrieve_body( $response ), true );

		if ( 200 !== $code || ! is_array( $data ) ) {
			return [
				'ok'      => false,
				'score'   => 0.0,
				'message' => sprintf( 'reCAPTCHA HTTP %d', $code ),
			];
		}

		$ok = isset( $data['success'] ) && true === $data['success'];

		return [
			'ok'      => $ok,
			'score'   => isset( $data['score'] ) && is_numeric( $data['score'] ) ? (float) $data['score'] : 0.0,
			'message' => $ok ? 'ok' : 'reCAPTCHA rejected the token',
		];
	}

	/** The pass/fail score threshold — filterable per the spec's config knobs. */
	public static function threshold(): float {
		return (float) apply_filters( 'aaeaddon_form/recaptcha_threshold', self::DEFAULT_THRESHOLD );
	}
}
