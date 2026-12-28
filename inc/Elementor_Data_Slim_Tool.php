<?php
/**
 * "Reduce Elementor data" — slims a page that was saved heavy.
 *
 * Elementor_Data_Slim makes a template small when it is INSERTED. A page that
 * got its sections before that existed still holds thousands of empty
 * settings, and the editor posts all of them back on every save: on a host
 * whose firewall caps a request at 1 MB (XServer's WAF, measured) that page
 * can no longer be saved at all — a 413 before WordPress runs. Saving from
 * the editor cannot fix it, because the save IS the request being refused.
 * So this runs on the server, from the posts list:
 *
 *  - a row action appears only on a page built with Elementor whose stored
 *    data is over the threshold (150 KB, filterable) — nothing is shown, and
 *    nothing runs, anywhere else;
 *  - it drops exactly what Elementor_Data_Slim drops (empty values whose
 *    control default is empty too), so the page renders the same;
 *  - the original data is kept in `_aaeaddon_elementor_data_backup`, and the
 *    row then offers "Restore original data" and "Delete backup".
 *
 * @package Wealcoder\AnimationAddons
 */

namespace Wealcoder\AnimationAddons;

defined( 'ABSPATH' ) || exit;

final class Elementor_Data_Slim_Tool {

	const ACTION     = 'aaeaddon_elementor_data';
	const BACKUP_KEY = '_aaeaddon_elementor_data_backup';
	const NOTICE_KEY = 'aaeaddon_elementor_data_notice_';

	public static function init() {
		if ( ! is_admin() ) {
			return;
		}
		/**
		 * Filters whether the "Reduce Elementor data" row actions are offered.
		 *
		 * @param bool $enabled Default true.
		 */
		if ( ! apply_filters( 'aaeaddon/elementor_data/slim_tool', true ) ) {
			return;
		}
		add_filter( 'page_row_actions', array( __CLASS__, 'row_actions' ), 20, 2 );
		add_filter( 'post_row_actions', array( __CLASS__, 'row_actions' ), 20, 2 );
		add_action( 'admin_post_' . self::ACTION, array( __CLASS__, 'handle' ) );
		add_action( 'admin_notices', array( __CLASS__, 'notice' ) );
	}

	/** Stored data size in bytes from which the action is offered. */
	private static function threshold() {
		/**
		 * Filters the stored `_elementor_data` size (bytes) from which a page is
		 * offered "Reduce Elementor data".
		 *
		 * @param int $bytes Default 150 KB.
		 */
		return (int) apply_filters( 'aaeaddon/elementor_data/slim_threshold', 150 * KB_IN_BYTES );
	}

	private static function url( $post_id, $op ) {
		return wp_nonce_url(
			add_query_arg(
				array(
					'action' => self::ACTION,
					'op'     => $op,
					'post'   => (int) $post_id,
				),
				admin_url( 'admin-post.php' )
			),
			Nonce::ELEMENTOR_DATA
		);
	}

	/**
	 * @param array    $actions Row actions.
	 * @param \WP_Post $post    The row's post.
	 * @return array
	 */
	public static function row_actions( $actions, $post ) {
		if ( ! $post instanceof \WP_Post || 'trash' === $post->post_status || ! current_user_can( 'edit_post', $post->ID ) ) {
			return $actions;
		}
		if ( 'builder' !== get_post_meta( $post->ID, '_elementor_edit_mode', true ) ) {
			return $actions;
		}

		if ( metadata_exists( 'post', $post->ID, self::BACKUP_KEY ) ) {
			$actions['aaeaddon_eds_restore'] = sprintf(
				'<a href="%s">%s</a>',
				esc_url( self::url( $post->ID, 'restore' ) ),
				esc_html__( 'Restore original Elementor data', 'animation-addons-for-elementor' )
			);
			$actions['aaeaddon_eds_keep'] = sprintf(
				'<a href="%s">%s</a>',
				esc_url( self::url( $post->ID, 'keep' ) ),
				esc_html__( 'Delete data backup', 'animation-addons-for-elementor' )
			);
			return $actions;
		}

		$raw  = get_post_meta( $post->ID, '_elementor_data', true );
		$size = is_string( $raw ) ? strlen( $raw ) : 0;
		if ( $size < self::threshold() ) {
			return $actions;
		}

		$actions['aaeaddon_eds_slim'] = sprintf(
			'<a href="%s" title="%s">%s</a>',
			esc_url( self::url( $post->ID, 'slim' ) ),
			esc_attr__( 'Removes empty settings that change nothing, so the page saves with a smaller request. A backup is kept.', 'animation-addons-for-elementor' ),
			/* translators: %s: stored data size, e.g. "812 KB". */
			esc_html( sprintf( __( 'Reduce Elementor data (%s)', 'animation-addons-for-elementor' ), size_format( $size ) ) )
		);
		return $actions;
	}

	public static function handle() {
		check_admin_referer( Nonce::action( Nonce::ELEMENTOR_DATA, '_wpnonce' ), '_wpnonce' );

		$post_id = isset( $_GET['post'] ) ? absint( wp_unslash( $_GET['post'] ) ) : 0;
		$op      = isset( $_GET['op'] ) ? sanitize_key( wp_unslash( $_GET['op'] ) ) : '';

		if ( ! $post_id || ! get_post( $post_id ) || ! current_user_can( 'edit_post', $post_id ) ) {
			wp_die( esc_html__( 'Sorry, you are not allowed to edit this item.', 'animation-addons-for-elementor' ), 403 );
		}

		switch ( $op ) {
			case 'slim':
				$message = self::slim( $post_id );
				break;
			case 'restore':
				$confirmed = isset( $_GET['confirm'] ) && '1' === sanitize_key( wp_unslash( $_GET['confirm'] ) );
				if ( ! $confirmed && self::edited_since( $post_id ) ) {
					self::ask_restore( $post_id );
				}
				$message = self::restore( $post_id );
				break;
			case 'keep':
				delete_post_meta( $post_id, self::BACKUP_KEY );
				$message = array( 'success', __( 'The backup of the original Elementor data was deleted.', 'animation-addons-for-elementor' ) );
				break;
			default:
				$message = array( 'error', __( 'Unknown action.', 'animation-addons-for-elementor' ) );
		}

		set_transient( self::NOTICE_KEY . get_current_user_id(), $message, 5 * MINUTE_IN_SECONDS );

		// After the question page the referer is that page, not the list.
		$back = isset( $_GET['confirm'] ) ? false : wp_get_referer();
		if ( ! $back ) {
			$back = admin_url( 'edit.php?post_type=' . get_post_type( $post_id ) );
		}
		wp_safe_redirect( $back );
		exit;
	}

	/**
	 * @return array{0:string,1:string} Notice type and text.
	 */
	private static function slim( $post_id ) {
		if ( metadata_exists( 'post', $post_id, self::BACKUP_KEY ) ) {
			return array( 'warning', __( 'This page was already reduced. Restore or delete the backup first.', 'animation-addons-for-elementor' ) );
		}

		$raw  = get_post_meta( $post_id, '_elementor_data', true );
		$data = is_string( $raw ) ? json_decode( $raw, true ) : null;
		if ( ! is_array( $data ) || ! $data || ! did_action( 'elementor/loaded' ) ) {
			return array( 'error', __( 'This page has no Elementor data that can be read.', 'animation-addons-for-elementor' ) );
		}

		$slim = wp_json_encode( ( new Elementor_Data_Slim() )->elements( $data ) );
		if ( ! is_string( $slim ) || strlen( $slim ) >= strlen( $raw ) ) {
			return array( 'info', __( 'Nothing to reduce: this page has no empty settings that can be removed safely.', 'animation-addons-for-elementor' ) );
		}

		// Back up first; never write the reduced copy without it.
		if ( ! update_post_meta( $post_id, self::BACKUP_KEY, wp_slash( $raw ) ) ) {
			return array( 'error', __( 'The backup could not be saved, so nothing was changed.', 'animation-addons-for-elementor' ) );
		}
		update_post_meta( $post_id, '_elementor_data', wp_slash( $slim ) );
		self::clear_caches( $post_id );

		return array(
			'success',
			sprintf(
				/* translators: 1: size before, 2: size after. */
				__( 'Elementor data reduced from %1$s to %2$s. The page renders the same; the original is kept as a backup (Restore from the same row).', 'animation-addons-for-elementor' ),
				size_format( strlen( $raw ) ),
				size_format( strlen( $slim ) )
			),
		);
	}

	/**
	 * Whether the page was saved again after it was reduced. Reducing the backup
	 * once more gives what was stored then; anything else means newer changes
	 * (or a changed widget set, where asking once too often does no harm).
	 */
	private static function edited_since( $post_id ) {
		$backup = get_post_meta( $post_id, self::BACKUP_KEY, true );
		$data   = is_string( $backup ) ? json_decode( $backup, true ) : null;
		if ( ! is_array( $data ) || ! did_action( 'elementor/loaded' ) ) {
			return false; // restore() reports the unusable backup.
		}
		$now = json_decode( (string) get_post_meta( $post_id, '_elementor_data', true ), true );
		return wp_json_encode( ( new Elementor_Data_Slim() )->elements( $data ) ) !== wp_json_encode( $now );
	}

	/** Restoring replaces the whole page, so newer changes are lost: ask first. Ends the request. */
	private static function ask_restore( $post_id ) {
		wp_die(
			sprintf(
				'<h1>%1$s</h1><p>%2$s</p><p><a class="button" href="%3$s">%4$s</a> <a class="button" href="%5$s">%6$s</a></p>',
				esc_html__( 'Restore the original Elementor data?', 'animation-addons-for-elementor' ),
				esc_html__( 'This page was changed after its data was reduced. Restoring brings back the older version, and the changes made since then are lost.', 'animation-addons-for-elementor' ),
				esc_url( admin_url( 'edit.php?post_type=' . get_post_type( $post_id ) ) ),
				esc_html__( 'Cancel', 'animation-addons-for-elementor' ),
				esc_url( add_query_arg( 'confirm', '1', self::url( $post_id, 'restore' ) ) ),
				esc_html__( 'Restore and lose the changes', 'animation-addons-for-elementor' )
			),
			esc_html__( 'Restore the original Elementor data?', 'animation-addons-for-elementor' ),
			array( 'response' => 200 )
		);
	}

	/**
	 * @return array{0:string,1:string}
	 */
	private static function restore( $post_id ) {
		$backup = get_post_meta( $post_id, self::BACKUP_KEY, true );
		if ( ! is_string( $backup ) || '' === $backup || ! is_array( json_decode( $backup, true ) ) ) {
			return array( 'error', __( 'No usable backup was found for this page.', 'animation-addons-for-elementor' ) );
		}
		update_post_meta( $post_id, '_elementor_data', wp_slash( $backup ) );
		delete_post_meta( $post_id, self::BACKUP_KEY );
		self::clear_caches( $post_id );
		return array( 'success', __( 'The original Elementor data was restored.', 'animation-addons-for-elementor' ) );
	}

	/** Elementor replays a render cache and a CSS file; both describe the old data. */
	private static function clear_caches( $post_id ) {
		delete_post_meta( $post_id, '_elementor_element_cache' );
		delete_post_meta( $post_id, '_elementor_page_assets' );
		if ( class_exists( '\Elementor\Core\Files\CSS\Post' ) ) {
			\Elementor\Core\Files\CSS\Post::create( $post_id )->delete();
		}
		clean_post_cache( $post_id );
	}

	public static function notice() {
		$key     = self::NOTICE_KEY . get_current_user_id();
		$message = get_transient( $key );
		if ( ! is_array( $message ) || 2 !== count( $message ) ) {
			return;
		}
		delete_transient( $key );
		$type = in_array( $message[0], array( 'success', 'error', 'warning', 'info' ), true ) ? $message[0] : 'info';
		printf(
			'<div class="notice notice-%1$s is-dismissible"><p>%2$s</p></div>',
			esc_attr( $type ),
			esc_html( $message[1] )
		);
	}
}
