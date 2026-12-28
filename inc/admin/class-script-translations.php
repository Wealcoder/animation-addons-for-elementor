<?php
/**
 * Loads the JavaScript translations of the admin React screens.
 *
 * WordPress finds a script's translation file by the md5 of the script's own
 * path, for example `assets/build/modules/page-import/index.js`. A translation
 * made on translate.wordpress.org or with Loco Translate is saved per SOURCE
 * file instead (`src/modules/page-import/...jsx`), so each bundle has many
 * JSON files with other hashes and WordPress finds none of them. Every string
 * then shows in English, even after it is wrapped in __().
 *
 * For the plugin's own admin handles this merges every JSON file of the
 * plugin's text domain and the current locale into one, in this order (a later
 * file wins on the same string):
 *   1. the plugin's bundled /languages folder,
 *   2. wp-content/languages/plugins (translate.wordpress.org language packs),
 *   3. wp-content/languages/loco/plugins (Loco Translate custom files).
 *
 * Other scripts and other text domains are not touched. If no file exists the
 * filter returns null and WordPress loads translations as it always did.
 *
 * @package Wealcoder\AnimationAddons
 */

namespace Wealcoder\AnimationAddons\Admin;

defined( 'ABSPATH' ) || exit;

final class Aaeaddon_Script_Translations {

	const DOMAIN = 'animation-addons-for-elementor';

	/**
	 * Script handles of the admin React screens: dashboard and setup wizard
	 * (both `wcf-admin`), Page Import and the CPT Builder.
	 */
	const HANDLES = array(
		'wcf-admin',
		'aaeaddon-page-importer-admin',
		'wcf-addon-pro-cpt-builder',
	);

	/** @var array<string, string|false> Merged JSON per locale, built once per request. */
	private static $cache = array();

	public static function init() {
		add_filter( 'pre_load_script_translations', array( __CLASS__, 'filter' ), 10, 4 );
	}

	/**
	 * @param string|false|null $translations Translations from an earlier filter, or null.
	 * @param string|false      $file         The file WordPress is about to try.
	 * @param string            $handle       Script handle.
	 * @param string            $domain       Text domain.
	 * @return string|false|null
	 */
	public static function filter( $translations, $file, $handle, $domain ) {
		if ( null !== $translations || self::DOMAIN !== $domain || ! in_array( $handle, self::HANDLES, true ) ) {
			return $translations;
		}

		$locale = determine_locale();
		if ( 'en_US' === $locale ) {
			return null;
		}

		if ( ! array_key_exists( $locale, self::$cache ) ) {
			self::$cache[ $locale ] = self::merge( $locale );
		}

		// false = no file for this locale: let WordPress do its normal lookup.
		return false === self::$cache[ $locale ] ? null : self::$cache[ $locale ];
	}

	/**
	 * @param string $locale Locale, e.g. fa_IR.
	 * @return string|false JSON in the Jed format WordPress expects, or false.
	 */
	private static function merge( $locale ) {
		$dirs = array(
			AAEADDON_PATH . 'languages/',
			WP_LANG_DIR . '/plugins/',
			WP_LANG_DIR . '/loco/plugins/',
		);

		$messages = array();
		$header   = null;

		foreach ( $dirs as $dir ) {
			$files = glob( $dir . self::DOMAIN . '-' . $locale . '-*.json' );
			if ( empty( $files ) ) {
				continue;
			}
			sort( $files );

			foreach ( $files as $path ) {
				if ( ! is_readable( $path ) ) {
					continue;
				}
				// A local translation file found by glob() in a languages folder, never a URL.
				$data = json_decode( (string) file_get_contents( $path ), true ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents
				if ( ! is_array( $data ) || empty( $data['locale_data'] ) || ! is_array( $data['locale_data'] ) ) {
					continue;
				}
				// Jed files carry one domain key, "messages" by WordPress convention.
				$block = isset( $data['locale_data']['messages'] ) ? $data['locale_data']['messages'] : reset( $data['locale_data'] );
				if ( ! is_array( $block ) ) {
					continue;
				}
				if ( isset( $block[''] ) && is_array( $block[''] ) ) {
					$header = $block[''];
					unset( $block[''] );
				}
				$messages = array_merge( $messages, $block );
			}
		}

		if ( empty( $messages ) ) {
			return false;
		}

		if ( null === $header ) {
			$header = array( 'domain' => 'messages', 'lang' => $locale );
		}
		$header['domain'] = 'messages';

		return wp_json_encode(
			array(
				'domain'      => 'messages',
				'locale_data' => array( 'messages' => array( '' => $header ) + $messages ),
			)
		);
	}
}
