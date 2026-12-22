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

	/** The meta keys a saved snippet is made of. */
	const LOCKED_META_KEYS = array( 'code_type', 'load_location', 'code_content', 'is_active', 'priority', 'visibility_page', 'visibility_page_list' );

	public static function init() {
		self::lock_saved_snippets();
		if ( ! is_admin() ) {
			return;
		}
		add_action( 'admin_notices', array( __CLASS__, 'render' ) );
		add_action( 'admin_post_' . self::ACTION, array( __CLASS__, 'dismiss' ) );
	}

	/**
	 * Keeps the snippets saved by older versions locked while nothing else
	 * owns them.
	 *
	 * Up to 4.2.19 the free plugin registered the snippet post type with every
	 * capability set to manage_options and refused the generic custom-field
	 * paths (admin-ajax add-meta, post.php, XML-RPC) for the snippet keys.
	 * Without a registered type WordPress lets anyone with edit_others_posts
	 * edit those posts, so an Editor could rewrite a stored snippet that Pro
	 * would later run. The type registered here has no screen, no REST route
	 * and no front-end URL; it only keeps the stored rows as locked as they
	 * were. Pro 4.5.2 and newer register their own type first.
	 */
	private static function lock_saved_snippets() {
		foreach ( self::LOCKED_META_KEYS as $meta_key ) {
			add_filter( 'auth_post_meta_' . $meta_key . '_for_' . self::POST_TYPE, '__return_false' );
		}
		add_action( 'init', array( __CLASS__, 'register_locked_type' ), 99 );
	}

	public static function register_locked_type() {
		if ( post_type_exists( self::POST_TYPE ) ) {
			return;
		}
		register_post_type(
			self::POST_TYPE,
			array(
				'label'               => 'Code Snippet',
				'supports'            => array( 'title' ),
				'public'              => false,
				'show_ui'             => false,
				'show_in_menu'        => false,
				'show_in_admin_bar'   => false,
				'show_in_nav_menus'   => false,
				'show_in_rest'        => false,
				'can_export'          => false,
				'has_archive'         => false,
				'rewrite'             => false,
				'query_var'           => false,
				'exclude_from_search' => true,
				'publicly_queryable'  => false,
				'delete_with_user'    => false,
				'capability_type'     => 'page',
				'capabilities'        => array(
					'edit_post'          => 'manage_options',
					'read_post'          => 'manage_options',
					'delete_post'        => 'manage_options',
					'edit_posts'         => 'manage_options',
					'edit_others_posts'  => 'manage_options',
					'publish_posts'      => 'manage_options',
					'read_private_posts' => 'manage_options',
					'delete_posts'       => 'manage_options',
					'create_posts'       => 'manage_options',
				),
				'map_meta_cap'        => false,
			)
		);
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
