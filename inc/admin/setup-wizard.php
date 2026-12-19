<?php

namespace Wealcoder\AnimationAddons\Admin;

use Wealcoder\AnimationAddons\Nonce;
if (! defined('ABSPATH')) {
	exit();
} // Exit if accessed directly

class Aaeaddon_Setup_Wizard_Init
{
	use \Wealcoder\AnimationAddons\Aaeaddon_Extension_Widgets_Trait;
	/**
	 * Parent Menu Page Slug
	 */
	const MENU_PAGE_SLUG = 'aaeaddon_setup_page';

	/**
	 * Menu capability
	 */
	const MENU_CAPABILITY = 'manage_options';

	/**
	 * [$_instance]
	 * @var null
	 */
	private static $_instance = null;

	/**
	 * [instance] Initializes a singleton instance
	 * @return [_Admin_Init]
	 */
	public static function instance()
	{
		if (is_null(self::$_instance)) {
			self::$_instance = new self();
		}

		return self::$_instance;
	}

	public function __construct()
	{
		$this->remove_all_notices();

		$this->init();
	}

	/**
	 * [init] Assets Initializes
	 * @return [void]
	 */
	public function init()
	{

		add_action('admin_menu', [$this, 'add_menu'], 999);
		add_action('admin_enqueue_scripts', [$this, 'enqueue_scripts']);

		// Hook to check the admin screen after it's loaded
		add_action('current_screen', [$this, 'maybe_remove_admin_footer']);

		// Step 1: the usage-data answer. Step 6: the opt-in MotionKit install.
		add_action('wp_ajax_aaeaddon_wizard_usage_optin', [$this, 'ajax_usage_optin']);
		add_action('wp_ajax_aaeaddon_wizard_install_motionkit', [$this, 'ajax_install_motionkit']);
	}

	/**
	 * Records the step 1 usage-data answer, "yes" or "no".
	 *
	 * Only the answer is stored. Nothing is sent anywhere from here: WordPress.org
	 * guideline 7 forbids contacting an external server without explicit consent,
	 * so anything that reports usage must check this option first and send
	 * nothing unless it is "yes".
	 */
	public function ajax_usage_optin()
	{
		check_ajax_referer( Nonce::action( Nonce::ADMIN, 'nonce' ), 'nonce' );

		if ( ! current_user_can( self::MENU_CAPABILITY ) ) {
			wp_send_json_error( array( 'message' => esc_html__( 'Permission denied.', 'animation-addons-for-elementor' ) ) );
		}

		$answer = isset( $_POST['optin'] ) && 'yes' === sanitize_key( wp_unslash( $_POST['optin'] ) ) ? 'yes' : 'no';
		update_option( 'aaeaddon_usage_optin', $answer, false );

		wp_send_json_success( array( 'optin' => $answer ) );
	}

	/**
	 * Installs and activates MotionKit from WordPress.org.
	 *
	 * Only ever runs because the user ticked the (unchecked by default) box on
	 * the MotionKit step and pressed "Install MotionKit & Continue" — the Plugin
	 * Review Team's rule for plugins that install other plugins. The package
	 * comes from the WordPress.org API, never from anywhere else (guideline 8).
	 */
	public function ajax_install_motionkit()
	{
		check_ajax_referer( Nonce::action( Nonce::ADMIN, 'nonce' ), 'nonce' );

		if ( ! current_user_can( 'install_plugins' ) || ! current_user_can( 'activate_plugins' ) ) {
			wp_send_json_error( array( 'message' => esc_html__( 'You do not have permission to install plugins.', 'animation-addons-for-elementor' ) ) );
		}

		require_once ABSPATH . 'wp-admin/includes/plugin.php';

		$file = $this->find_plugin_file( 'motionkit' );

		if ( '' === $file ) {
			if ( ! wp_is_file_mod_allowed( 'aaeaddon_install_motionkit' ) ) {
				wp_send_json_error( array( 'message' => esc_html__( 'This site does not allow installing plugins. You can install MotionKit from WordPress.org yourself.', 'animation-addons-for-elementor' ) ) );
			}

			require_once ABSPATH . 'wp-admin/includes/file.php';
			require_once ABSPATH . 'wp-admin/includes/misc.php';
			require_once ABSPATH . 'wp-admin/includes/plugin-install.php';
			require_once ABSPATH . 'wp-admin/includes/class-wp-upgrader.php';

			$api = plugins_api(
				'plugin_information',
				array(
					'slug'   => 'motionkit',
					'fields' => array( 'sections' => false ),
				)
			);

			if ( is_wp_error( $api ) || empty( $api->download_link ) ) {
				wp_send_json_error( array( 'message' => esc_html__( 'Could not reach WordPress.org to download MotionKit. Please try again later.', 'animation-addons-for-elementor' ) ) );
			}

			$skin     = new \WP_Ajax_Upgrader_Skin();
			$upgrader = new \Plugin_Upgrader( $skin );
			$result   = $upgrader->install( $api->download_link );

			if ( is_wp_error( $result ) || is_wp_error( $skin->result ) || ! $result ) {
				$error = is_wp_error( $result ) ? $result : ( is_wp_error( $skin->result ) ? $skin->result : $skin->get_errors() );
				$text  = ( is_wp_error( $error ) && $error->has_errors() ) ? $error->get_error_message() : esc_html__( 'MotionKit could not be installed.', 'animation-addons-for-elementor' );
				wp_send_json_error( array( 'message' => wp_strip_all_tags( $text ) ) );
			}

			wp_clean_plugins_cache();
			$file = $this->find_plugin_file( 'motionkit' );

			if ( '' === $file ) {
				wp_send_json_error( array( 'message' => esc_html__( 'MotionKit was downloaded but its plugin file was not found.', 'animation-addons-for-elementor' ) ) );
			}
		}

		if ( ! is_plugin_active( $file ) ) {
			$activated = activate_plugin( $file );
			if ( is_wp_error( $activated ) ) {
				wp_send_json_error( array( 'message' => wp_strip_all_tags( $activated->get_error_message() ) ) );
			}
		}

		wp_send_json_success( array( 'plugin' => $file ) );
	}

	/**
	 * The installed plugin file inside `<slug>/`, or '' when not installed.
	 */
	private function find_plugin_file( $slug )
	{
		foreach ( array_keys( get_plugins() ) as $plugin_file ) {
			if ( 0 === strpos( $plugin_file, $slug . '/' ) ) {
				return $plugin_file;
			}
		}

		return '';
	}

	/**
	 * Remove Admin Footer Text if on the correct page.
	 */
	public function maybe_remove_admin_footer($screen)
	{

		if (!is_object($screen) || empty($screen->id)) {
			return;
		}

		//if ($screen->id === 'animation-addon_page_aaeaddon_setup_page') {
		if ($screen && strpos($screen->id, '_page_aaeaddon_setup_page') !== false) {
			add_filter('admin_footer_text', '__return_empty_string');
			add_filter('update_footer', '__return_empty_string', 11);
		}
	}

	/**
	 * Reports whether the starter theme is active, installed, or absent.
	 *
	 * Read only. This plugin does not install themes and does not change the
	 * site's active theme -- switching themes is the user's decision, taken in
	 * Appearance > Themes. The wizard uses this purely to label its link.
	 */
	public function theme_status($theme_slug)
	{

		$active_theme = wp_get_theme();
		if ($active_theme->get_stylesheet() === $theme_slug) {
			return 'activeted';
		}
		// Check if the theme is already installed
		$installed_themes = wp_get_themes();
		if (array_key_exists($theme_slug, $installed_themes)) {
			return 'installed';
		}

		return 'installnow';
	}

	/**
	 * [add_menu] Admin Menu
	 */
	public function add_menu()
	{

		add_submenu_page(
			'aaeaddon_page',
			esc_html__('Setup', 'animation-addons-for-elementor'),
			esc_html__('Setup', 'animation-addons-for-elementor'),
			self::MENU_CAPABILITY,
			self::MENU_PAGE_SLUG,
			[$this, 'render_wizard']
		);
	}

	/**
	 * [enqueue_scripts] Add Scripts Base Menu Slug
	 *
	 * @param  [string] $hook
	 *
	 * @return [void]
	 */
	public function enqueue_scripts($hook)
	{
		$total_extensions = $total_widgets = 0;

		$screen = get_current_screen();
		if (!$screen || strpos($screen->id, '_page_aaeaddon_setup_page') === false) {
			return;
		}

		// Load config once
		$config = aaeaddon_get_config();

		// CSS
		wp_enqueue_style(
			'wcf-admin',
			AAEADDON_URL . 'assets/build/modules/dashboard/wizardSetup.css',
			array( \Wealcoder\AnimationAddons\Aaeaddon_Fonts::ensure() ),
			AAEADDON_VERSION
		);

		// JS
		wp_enqueue_script(
			'wcf-admin',
			AAEADDON_URL . 'assets/build/modules/dashboard/wizardSetup.js',
			array('wp-data', 'react', 'react-dom', 'react-jsx-runtime', 'wp-element', 'wp-i18n'),
			AAEADDON_VERSION,
			true
		);

		// Count extensions & widgets
		aaeaddon_get_total_config_elements_by_key($config['extensions'], $total_extensions);
		aaeaddon_get_total_config_elements_by_key($config['widgets'], $total_widgets);

		// Widgets
		$widgets       = get_option('aaeaddon_save_widgets');
		$saved_widgets = is_array($widgets) ? array_keys($widgets) : [];
		aaeaddon_get_search_active_keys($config['widgets'], $saved_widgets, $foundKeys, $awidgets);

		// Extensions
		$extensions       = get_option('aaeaddon_save_extensions');
		$saved_extensions = is_array($extensions) ? array_keys($extensions) : [];
		aaeaddon_get_search_active_keys($config['extensions'], $saved_extensions, $foundext, $activeext);

		$active_widgets = self::get_widgets();
		$active_ext     = self::get_extensions();

		$current_user = wp_get_current_user();

		$localize_data = [
			'ajaxurl'       => admin_url('admin-ajax.php'),
			'nonce'         => Nonce::create( Nonce::ADMIN ),

			'addons_config' => apply_filters(
				'wcf_addons_dashboard_config',  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
				$config
			),

			'extensions' => [
				'total'  => $total_extensions,
				'active' => is_array($active_ext) ? count($active_ext) : 0
			],

			'widgets' => [
				'total'  => $total_widgets,
				'active' => is_array($active_widgets) ? count($active_widgets) : 0
			],

			'adminURL' => admin_url(),
			'version'  => AAEADDON_VERSION,

			// Read only: the wizard shows the starter theme's state and links to
			// Appearance > Themes. Nothing here installs or activates a theme.
			'theme_status' => $this->theme_status('hello-animation'),

			'user' => [
				'email'        => $current_user->user_email,
				'roles'        => $current_user->roles,
				'display_name' => $current_user->display_name,
				'f_name'       => $current_user->first_name
			]
		];

		wp_localize_script('wcf-admin', 'WCF_ADDONS_ADMIN', $localize_data);
	}


	/**
	 * Render wizard
	 * @return [void]
	 */
	public function render_wizard()
	{
?>
		<?php // translate="no": see plugin_dashboard_entry_page() in dashboard.php -- browser page translation blanks a React tree. ?>
		<div class="wrap wcf-admin-wrapper notranslate" id="wcf-animation-addon-wizard" translate="no">
		</div>
<?php
	}


	/**
	 * [remove_all_notices] remove addmin notices
	 * @return [void]
	 */
	public function remove_all_notices()
	{
		add_action('in_admin_header', function () {

			$screen = get_current_screen();

			if (
				$screen &&
				(
					strpos($screen->id, '_page_aaeaddon_setup_page') !== false ||
					strpos($screen->id, '_page_aaeaddon-cpt-builder') !== false
				)
			) {
				remove_all_actions('admin_notices');
				remove_all_actions('all_admin_notices');
			}

		}, 1000);
	}
}

Aaeaddon_Setup_Wizard_Init::instance();
