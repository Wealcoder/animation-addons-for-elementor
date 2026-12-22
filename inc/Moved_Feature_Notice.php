<?php
namespace Wealcoder\AnimationAddons;

defined( 'ABSPATH' ) || exit;

/**
 * Tells an administrator that saved code snippets no longer run.
 *
 * Code Snippets was removed from the free plugin in 4.2.20. The snippets a
 * site saved before stay in its database (nothing is deleted); they run again
 * only with Animation Addons Pro 4.5.2 or newer, which ships the feature.
 *
 * Shown only to users who can manage options, only on the Plugins screen and
 * the plugin's own dashboard, only while saved snippets exist and nothing runs
 * them, and only until that user dismisses it.
 */
final class Moved_Feature_Notice {

	const POST_TYPE = 'wcf-code-snippet';
	const USER_META = 'aaeaddon_snippets_moved_notice_dismissed';
	const ACTION    = 'aaeaddon_dismiss_snippets_notice';

	public static function init() {
		if ( ! is_admin() ) {
			return;
		}
		add_action( 'admin_notices', array( __CLASS__, 'render' ) );
		add_action( 'admin_post_' . self::ACTION, array( __CLASS__, 'dismiss' ) );
	}

	/** Pro 4.5.2 and newer ship the feature themselves. */
	private static function pro_runs_snippets() {
		return defined( 'AAEADDON_PRO_PATH' ) && file_exists( AAEADDON_PRO_PATH . 'inc/CodeSnippet/Core/CodeSnippet.php' );
	}

	/**
	 * Counted straight from the posts table: once the free plugin stops loading
	 * Code Snippets nothing registers the post type, and wp_count_posts()
	 * returns an empty result for an unregistered type.
	 */
	private static function saved_snippets() {
		global $wpdb;
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- one small count, only on the Plugins and AAE settings screens.
		return (int) $wpdb->get_var(
			$wpdb->prepare(
				"SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_type = %s AND post_status IN ( 'publish', 'draft', 'private' )",
				self::POST_TYPE
			)
		);
	}

	public static function render() {
		if ( ! current_user_can( 'manage_options' ) || get_user_meta( get_current_user_id(), self::USER_META, true ) ) {
			return;
		}
		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
		if ( ! $screen || ( 'plugins' !== $screen->id && false === strpos( (string) $screen->id, 'aaeaddon_settings' ) ) ) {
			return;
		}
		if ( self::pro_runs_snippets() ) {
			return;
		}
		$count = self::saved_snippets();
		if ( $count < 1 ) {
			return;
		}

		$dismiss = wp_nonce_url( admin_url( 'admin-post.php?action=' . self::ACTION ), self::ACTION );
		$message = sprintf(
			/* translators: %d: number of saved code snippets. */
			_n(
				'Animation Addons: Code Snippets is no longer part of the free plugin. Your %d saved snippet is kept, but it does not run now.',
				'Animation Addons: Code Snippets is no longer part of the free plugin. Your %d saved snippets are kept, but they do not run now.',
				$count,
				'animation-addons-for-elementor'
			),
			$count
		);
		$next = defined( 'AAEADDON_PRO_PATH' )
			? __( 'Update Animation Addons Pro to version 4.5.2 or newer to run them again.', 'animation-addons-for-elementor' )
			: __( 'Animation Addons Pro 4.5.2 or newer runs them again. Nothing was deleted.', 'animation-addons-for-elementor' );

		printf(
			'<div class="notice notice-warning"><p>%1$s %2$s <a href="%3$s">%4$s</a></p></div>',
			esc_html( $message ),
			esc_html( $next ),
			esc_url( $dismiss ),
			esc_html__( 'Dismiss', 'animation-addons-for-elementor' )
		);
	}

	public static function dismiss() {
		check_admin_referer( self::ACTION );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( esc_html__( 'You are not allowed to do that.', 'animation-addons-for-elementor' ), '', array( 'response' => 403 ) );
		}
		update_user_meta( get_current_user_id(), self::USER_META, 1 );
		wp_safe_redirect( wp_get_referer() ? wp_get_referer() : admin_url( 'plugins.php' ) );
		exit;
	}
}
