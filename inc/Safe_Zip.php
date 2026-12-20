<?php
namespace Wealcoder\AnimationAddons;

use WP_Error;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Extract a ZIP that came from outside this site.
 *
 * unzip_file() writes every entry it finds. So the entry names are checked
 * BEFORE anything is extracted: a working copy of the archive is reduced to
 * the file types the caller asked for, and only that copy is unzipped.
 *
 * A name that points outside the target folder, or an entry that is a symbolic
 * link, refuses the whole archive. An archive that cannot be read is refused too.
 */
final class Safe_Zip {

	/** A name with one of these anywhere in it can run as code on some servers (`x.php.css`). */
	const EXECUTABLE = '/(?:^web\.config|\.(?:php\d*|phtml|phps|pht|phar|shtml|cgi|pl|py|asp|aspx|jsp|htaccess|htpasswd|ini))(\.|$)/i';

	/**
	 * Unzip only the allowed file types of $zip into $dir.
	 *
	 * The caller has already set up WP_Filesystem. $zip itself is not changed.
	 *
	 * @param string   $zip     Absolute path to the archive.
	 * @param string   $dir     Absolute path to the target folder.
	 * @param string[] $allowed Lowercase file extensions to keep, without the dot.
	 * @return true|WP_Error
	 */
	public static function extract( string $zip, string $dir, array $allowed ) {
		if ( ! function_exists( 'unzip_file' ) ) {
			require_once ABSPATH . 'wp-admin/includes/file.php';
		}

		$copy = wp_tempnam( 'aaeaddon-zip' );

		if ( ! $copy || ! copy( $zip, $copy ) ) {
			return self::unreadable();
		}

		$clean  = class_exists( '\ZipArchive', false )
			? self::clean_with_ziparchive( $copy, $allowed )
			: self::clean_with_pclzip( $copy, $allowed );
		$result = is_wp_error( $clean ) ? $clean : unzip_file( $copy, $dir );

		if ( file_exists( $copy ) ) {
			wp_delete_file( $copy );
		}

		return $result;
	}

	/**
	 * Is this entry one of the file types the caller reads?
	 *
	 * @param string   $name    Entry name.
	 * @param string[] $allowed Lowercase file extensions.
	 */
	public static function is_allowed( string $name, array $allowed ): bool {
		$file = basename( str_replace( '\\', '/', $name ) );

		return in_array( strtolower( pathinfo( $file, PATHINFO_EXTENSION ) ), $allowed, true )
			&& ! preg_match( self::EXECUTABLE, $file );
	}

	/**
	 * Is this entry a symbolic link? WordPress would write it as a plain file,
	 * but no icon pack, font or template holds one.
	 *
	 * @param int $attributes External attributes of the entry. The upper half is the Unix file mode.
	 */
	private static function is_link( int $attributes ): bool {
		return 0120000 === ( ( $attributes >> 16 ) & 0170000 );
	}

	private static function link_found(): WP_Error {
		return new WP_Error( 'aaeaddon_zip_link', esc_html__( 'The ZIP file contains a link to another file.', 'animation-addons-for-elementor' ) );
	}

	/**
	 * Which entries have to go before extraction.
	 *
	 * @param array<int, string> $names   Entry index => entry name.
	 * @param string[]           $allowed Lowercase file extensions.
	 * @return int[]|WP_Error Indexes to remove.
	 */
	private static function unwanted( array $names, array $allowed ) {
		$remove = [];

		foreach ( $names as $index => $name ) {
			$path = str_replace( '\\', '/', $name );

			if ( 0 !== validate_file( $path ) || '/' === substr( $path, 0, 1 ) || false !== strpos( $path, "\0" ) ) {
				return new WP_Error( 'aaeaddon_zip_path', esc_html__( 'The ZIP file contains an unsafe file path.', 'animation-addons-for-elementor' ) );
			}

			// Folder entries go as well: unzip_file() creates the folders the
			// remaining files need.
			if ( ! self::is_allowed( $path, $allowed ) ) {
				$remove[] = $index;
			}
		}

		if ( count( $remove ) === count( $names ) ) {
			return new WP_Error( 'aaeaddon_zip_empty', esc_html__( 'The ZIP file contains no usable files.', 'animation-addons-for-elementor' ) );
		}

		return $remove;
	}

	/**
	 * @param string   $file    Working copy, changed in place.
	 * @param string[] $allowed Lowercase file extensions.
	 * @return true|WP_Error
	 */
	private static function clean_with_ziparchive( string $file, array $allowed ) {
		$archive = new \ZipArchive();

		if ( true !== $archive->open( $file ) ) {
			return self::unreadable();
		}

		$names = [];

		for ( $i = 0; $i < $archive->numFiles; $i++ ) { // phpcs:ignore WordPress.NamingConventions.ValidVariableName.UsedPropertyNotSnakeCase -- PHP's own property.
			$name = $archive->getNameIndex( $i );

			if ( false === $name ) {
				$archive->close();

				return self::unreadable();
			}

			$system     = 0;
			$attributes = 0;

			if ( $archive->getExternalAttributesIndex( $i, $system, $attributes ) && self::is_link( (int) $attributes ) ) {
				$archive->close();

				return self::link_found();
			}

			$names[ $i ] = $name;
		}

		$remove = self::unwanted( $names, $allowed );

		if ( is_wp_error( $remove ) ) {
			$archive->close();

			return $remove;
		}

		foreach ( $remove as $index ) {
			if ( ! $archive->deleteIndex( $index ) ) {
				$archive->close();

				return self::unreadable();
			}
		}

		return $archive->close() ? true : self::unreadable();
	}

	/**
	 * The same, for a server without PHP's zip extension. PclZip does not say
	 * which entry is a link, and it writes every entry as a plain file.
	 *
	 * @param string   $file    Working copy, changed in place.
	 * @param string[] $allowed Lowercase file extensions.
	 * @return true|WP_Error
	 */
	private static function clean_with_pclzip( string $file, array $allowed ) {
		if ( ! class_exists( '\PclZip' ) ) {
			require_once ABSPATH . 'wp-admin/includes/class-pclzip.php';
		}

		$archive = new \PclZip( $file );
		$entries = $archive->listContent();

		if ( ! is_array( $entries ) || ! $entries ) {
			return self::unreadable();
		}

		$remove = self::unwanted( array_column( $entries, 'filename', 'index' ), $allowed );

		if ( is_wp_error( $remove ) ) {
			return $remove;
		}

		if ( $remove && ! is_array( $archive->delete( PCLZIP_OPT_BY_INDEX, implode( ',', $remove ) ) ) ) {
			return self::unreadable();
		}

		return true;
	}

	private static function unreadable(): WP_Error {
		return new WP_Error( 'aaeaddon_zip_unreadable', esc_html__( 'The ZIP file could not be read.', 'animation-addons-for-elementor' ) );
	}
}
