<?php
/**
 * Email updates: the setup wizard's "Email me updates" box and the
 * Settings → Email Updates panel.
 *
 * What this file does, and what it never does:
 *
 * - It sends the email address, name, site address, plugin version and site
 *   language to animation-addons.com, and only after an administrator ticked
 *   the box (wizard) or pressed Subscribe (settings). Nothing is sent on
 *   activation, on a schedule or in the background (WordPress.org guideline 7).
 * - It never talks to Brevo and holds no key, list id or password. The Brevo
 *   key lives only on animation-addons.com, which adds the contact to the
 *   list and sends the welcome email (no confirmation step). Plugin code is
 *   public: whatever is written here, everyone can read.
 * - Stop emails and Delete my data are always one click away in Settings, and
 *   every email also has Brevo's own unsubscribe link.
 *
 * The server side (animation-addons.com) answers three POST routes under
 * aae/v1, each with a JSON body:
 *
 *   subscribe    { email, name, site, version, locale, token, consent_at }
 *   unsubscribe  { email, token }
 *   forget       { email, token }
 *
 * `token` is a random secret made on this site at subscribe time. The server
 * keeps only its hash, so only this site can stop or delete its own entry.
 *
 * @package Animation Addons
 */

namespace Wealcoder\AnimationAddons\Admin;

use Wealcoder\AnimationAddons\Nonce;

if ( ! defined( 'ABSPATH' ) ) {
	exit; // Exit if accessed directly.
}

/**
 * Email updates opt-in.
 */
class Aaeaddon_Subscribe {

	/**
	 * Base address of the relay. Filterable so a local test can point it at a
	 * mock: add_filter( 'aaeaddon/subscribe/endpoint', fn() => 'http://…/' ).
	 */
	const ENDPOINT = 'https://animation-addons.com/wp-json/aae/v1/';

	/**
	 * The stored state. The name already existed (an earlier, removed version
	 * of this feature) and uninstall already deletes it.
	 */
	const OPTION = 'aaeaddon_wizard_subscribed';

	/** Who may subscribe, stop or delete. */
	const CAPABILITY = 'manage_options';

	/**
	 * Registers the three admin-ajax actions.
	 */
	public static function init() {
		add_action( 'wp_ajax_aaeaddon_subscribe', array( __CLASS__, 'ajax_subscribe' ) );
		add_action( 'wp_ajax_aaeaddon_unsubscribe', array( __CLASS__, 'ajax_unsubscribe' ) );
		add_action( 'wp_ajax_aaeaddon_forget_me', array( __CLASS__, 'ajax_forget' ) );
	}

	/**
	 * The state the React screens need. Never includes the token.
	 *
	 * @return array{status:string,email:string,time:int}
	 */
	public static function status() {
		$state = self::state();

		return array(
			'status' => $state['status'],
			'email'  => $state['email'],
			'time'   => $state['time'],
		);
	}

	/**
	 * Wizard box ticked, or Subscribe pressed in Settings.
	 */
	public static function ajax_subscribe() {
		self::guard();

		// The wizard sends no address: it uses the logged-in admin's own email,
		// read here so it cannot be changed from the browser. Settings sends one.
		$email = isset( $_POST['email'] ) ? sanitize_email( wp_unslash( $_POST['email'] ) ) : '';
		if ( '' === $email && ! isset( $_POST['email'] ) ) {
			$email = sanitize_email( wp_get_current_user()->user_email );
		}

		if ( '' === $email || ! is_email( $email ) ) {
			wp_send_json_error( array( 'message' => esc_html__( 'Please enter a valid email address.', 'animation-addons-for-elementor' ) ) );
		}

		$state = self::state();

		// The wizard can be walked twice (Back, then Continue again). The same
		// address that is already subscribed is not sent again.
		if ( $state['email'] === $email && 'subscribed' === $state['status'] ) {
			wp_send_json_success( self::status() );
		}

		$user  = wp_get_current_user();
		$name  = trim( $user->first_name . ' ' . $user->last_name );
		$token = wp_generate_password( 32, false );

		$result = self::send(
			'subscribe',
			array(
				'email'      => $email,
				'name'       => '' !== $name ? $name : $user->display_name,
				'site'       => home_url( '/' ),
				'version'    => AAEADDON_VERSION,
				'locale'     => get_locale(),
				'token'      => $token,
				'consent_at' => gmdate( 'c' ),
			)
		);

		if ( is_wp_error( $result ) ) {
			wp_send_json_error( array( 'message' => $result->get_error_message() ) );
		}

		self::save(
			array(
				'status' => 'subscribed', // No confirmation step: the server adds the contact and sends the welcome email.
				'email'  => $email,
				'time'   => time(),
				'token'  => $token,
			)
		);

		wp_send_json_success( self::status() );
	}

	/**
	 * Stop emails. Keeps the address on this site so Settings can say what
	 * was stopped; the server marks the contact unsubscribed.
	 */
	public static function ajax_unsubscribe() {
		self::guard();

		$state = self::state();

		if ( '' !== $state['email'] && '' !== $state['token'] ) {
			$result = self::send(
				'unsubscribe',
				array(
					'email' => $state['email'],
					'token' => $state['token'],
				)
			);

			if ( is_wp_error( $result ) ) {
				wp_send_json_error( array( 'message' => $result->get_error_message() ) );
			}
		}

		$state['status'] = 'unsubscribed';
		$state['time']   = time();
		self::save( $state );

		wp_send_json_success( self::status() );
	}

	/**
	 * Delete my data: the server deletes the contact, this site deletes
	 * everything it kept.
	 */
	public static function ajax_forget() {
		self::guard();

		$state = self::state();

		if ( '' !== $state['email'] && '' !== $state['token'] ) {
			$result = self::send(
				'forget',
				array(
					'email' => $state['email'],
					'token' => $state['token'],
				)
			);

			if ( is_wp_error( $result ) ) {
				wp_send_json_error( array( 'message' => $result->get_error_message() ) );
			}
		}

		delete_option( self::OPTION );

		wp_send_json_success( self::status() );
	}

	/**
	 * Nonce and capability check shared by the three actions.
	 */
	private static function guard() {
		check_ajax_referer( Nonce::action( Nonce::ADMIN, 'nonce' ), 'nonce' );

		if ( ! current_user_can( self::CAPABILITY ) ) {
			wp_send_json_error( array( 'message' => esc_html__( 'Permission denied.', 'animation-addons-for-elementor' ) ), 403 );
		}
	}

	/**
	 * POSTs to one relay route.
	 *
	 * @param string $route subscribe, unsubscribe or forget.
	 * @param array  $body  JSON body.
	 * @return true|\WP_Error
	 */
	private static function send( $route, array $body ) {
		$base = (string) apply_filters( 'aaeaddon/subscribe/endpoint', self::ENDPOINT );

		$response = wp_remote_post(
			trailingslashit( $base ) . $route,
			array(
				'timeout' => 10,
				'headers' => array(
					'Content-Type' => 'application/json',
					'Accept'       => 'application/json',
				),
				'body'    => wp_json_encode( $body ),
			)
		);

		if ( is_wp_error( $response ) ) {
			return new \WP_Error( 'aaeaddon_subscribe', esc_html__( 'Could not reach animation-addons.com. Please try again later.', 'animation-addons-for-elementor' ) );
		}

		$code = (int) wp_remote_retrieve_response_code( $response );

		if ( $code < 200 || $code >= 300 ) {
			$data    = json_decode( wp_remote_retrieve_body( $response ), true );
			$message = is_array( $data ) && ! empty( $data['message'] ) && is_string( $data['message'] )
				? sanitize_text_field( $data['message'] )
				: esc_html__( 'animation-addons.com could not save this right now. Please try again later.', 'animation-addons-for-elementor' );

			return new \WP_Error( 'aaeaddon_subscribe', $message );
		}

		return true;
	}

	/**
	 * The stored state, always with every key.
	 *
	 * @return array{status:string,email:string,time:int,token:string}
	 */
	private static function state() {
		$raw = get_option( self::OPTION, array() );

		// The removed earlier version stored a plain flag here, not an array.
		if ( ! is_array( $raw ) ) {
			$raw = array();
		}

		$status = isset( $raw['status'] ) ? sanitize_key( $raw['status'] ) : '';
		if ( 'pending' === $status ) {
			$status = 'subscribed'; // Written by a local test build that had a confirmation step.
		}

		return array(
			'status' => in_array( $status, array( 'subscribed', 'unsubscribed' ), true ) ? $status : '',
			'email'  => isset( $raw['email'] ) && is_string( $raw['email'] ) ? sanitize_email( $raw['email'] ) : '',
			'time'   => isset( $raw['time'] ) ? absint( $raw['time'] ) : 0,
			'token'  => isset( $raw['token'] ) && is_string( $raw['token'] ) ? $raw['token'] : '',
		);
	}

	/**
	 * Saves the state, never autoloaded.
	 *
	 * @param array $state State from state() with changes.
	 */
	private static function save( array $state ) {
		update_option( self::OPTION, $state, false );
	}
}

Aaeaddon_Subscribe::init();
