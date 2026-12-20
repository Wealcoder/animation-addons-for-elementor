<?php

namespace Wealcoder\AnimationAddons\Admin\Base;

use Wealcoder\AnimationAddons\Remote_Html;
use WP_Error;
use XMLReader;

defined('ABSPATH') || die();

class AaeaddonWXRImporter extends \WP_Importer
{
	/**
	 * maybe_unserialize() for imported (remote) meta: never instantiates an
	 * object, so a crafted WXR cannot reach a PHP object-injection gadget.
	 *
	 * @param mixed $value Raw meta value from the WXR.
	 * @return mixed
	 */
	private static function safe_unserialize($value)
	{
		if (is_string($value) && is_serialized($value)) {
			$data = @unserialize(trim($value), array('allowed_classes' => false)); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged, WordPress.PHP.DiscouragedPHPFunctions.serialize_unserialize

			// allowed_classes only turns an object into __PHP_Incomplete_Class,
			// and serializing that again writes the ORIGINAL class name back --
			// so the meta write would store the object and core's
			// maybe_unserialize() would build it on the next read. Meta from a
			// WXR is never an object; drop the value if one is anywhere in it.
			return self::contains_object($data) ? '' : $data;
		}

		return $value;
	}

	/**
	 * Does an unserialized value hold an object at any depth?
	 *
	 * @param mixed $value Unserialized value.
	 * @return bool
	 */
	private static function contains_object($value)
	{
		if (is_object($value)) {
			return true;
		}
		if (is_array($value)) {
			foreach ($value as $item) {
				if (self::contains_object($item)) {
					return true;
				}
			}
		}

		return false;
	}

	/**
	 * Maximum supported WXR version
	 */
	const MAX_WXR_VERSION = 1.2;

	/**
	 * Regular expression for checking if a post references an attachment
	 *
	 * Note: This is a quick, weak check just to exclude text-only posts. More
	 * vigorous checking is done later to verify.
	 */
	const REGEX_HAS_ATTACHMENT_REFS = '!
		(
			# Match anything with an image or attachment class
			class=[\'"].*?\b(wp-image-\d+|attachment-[\w\-]+)\b
		|
			# Match anything that looks like an upload URL
			src=[\'"][^\'"]*(
				[0-9]{4}/[0-9]{2}/[^\'"]+\.(jpg|jpeg|png|gif)
			|
				content/uploads[^\'"]+
			)[\'"]
		)!ix';

	/**
	 * Version of WXR we're importing.
	 *
	 * Defaults to 1.0 for compatibility. Typically overridden by a
	 * `<wp:wxr_version>` tag at the start of the file.
	 *
	 * @var string
	 */
	protected $version = '1.0';

	// information to import from WXR file
	protected $categories = array();
	protected $tags       = array();
	protected $base_url   = '';

	// TODO: REMOVE THESE
	protected $processed_terms      = array();
	protected $processed_posts      = array();
	protected $processed_menu_items = array();
	protected $menu_item_orphans    = array();
	protected $missing_menu_items   = array();

	// NEW STYLE
	public    $options            = array();
	protected $mapping            = array();
	protected $requires_remapping = array();
	protected $exists             = array();
	protected $user_slug_override = array();

	protected $url_remap       = array();
	protected $featured_images = array();
	protected $background_attachments = array();

	/**
	 * Logger instance.
	 *
	 * @var WPImporterLogger
	 */
	protected $logger;

	/**
	 * Shortest gap between two writes of the progress option, in seconds.
	 *
	 * The import screen polls that option once every five seconds, so nothing
	 * on the other side can see a finer granularity than this. See
	 * report_progress() for what the per-node write used to cost.
	 */
	const PROGRESS_INTERVAL = 1.0;

	/**
	 * Nodes handled so far in THIS pass over the file.
	 *
	 * @var integer
	 */
	protected $progress_count = 0;

	/**
	 * Nodes the file is expected to yield, for the denominator.
	 *
	 * @var integer
	 */
	protected $progress_total = 0;

	/**
	 * Title of the demo being imported, shown beside the bar.
	 *
	 * @var string
	 */
	protected $progress_title = '';

	/**
	 * Highest count reported by an earlier chunk of this same import.
	 *
	 * @var integer
	 */
	protected $progress_floor = 0;

	/**
	 * When the progress option was last written, as a float timestamp.
	 *
	 * @var float
	 */
	protected $progress_written_at = 0.0;

	/**
	 * Constructor
	 *
	 * @param array $options {
	 *     @var bool $prefill_existing_posts Should we prefill `post_exists` calls? (True prefills and uses more memory, false checks once per imported post and takes longer. Default is true.)
	 *     @var bool $prefill_existing_comments Should we prefill `comment_exists` calls? (True prefills and uses more memory, false checks once per imported comment and takes longer. Default is true.)
	 *     @var bool $prefill_existing_terms Should we prefill `term_exists` calls? (True prefills and uses more memory, false checks once per imported term and takes longer. Default is true.)
	 *     @var bool $update_attachment_guids Should attachment GUIDs be updated to the new URL? (True updates the GUID, which keeps compatibility with v1, false doesn't update, and allows duplication and reimporting. Default is false.)
	 *     @var bool $fetch_attachments Fetch attachments from the remote server. (True fetches and creates attachment posts, false skips attachments. Default is false.)
	 *     @var bool $aggressive_url_search Should we search/replace for URLs aggressively? (True searches all posts' content for old URLs and replaces, false checks for `<img class="wp-image-*">` only. Default is false.)
	 *     @var int $default_author User ID to use if author is missing or invalid. (Default is null, which leaves posts unassigned.)
	 * }
	 */
	public function __construct($options = array())
	{
		// Initialize some important variables
		$empty_types = array(
			'post'    => array(),
			'comment' => array(),
			'term'    => array(),
			'user'    => array(),
		);

		$this->mapping = $empty_types;
		$this->mapping['user_slug'] = array();
		$this->mapping['term_id'] = array();
		$this->requires_remapping = $empty_types;
		$this->exists = $empty_types;

		$this->options = wp_parse_args($options, array(
			'prefill_existing_posts'    => true,
			'prefill_existing_comments' => true,
			'prefill_existing_terms'    => true,
			'update_attachment_guids'   => false,
			'fetch_attachments'         => true,
			'aggressive_url_search'     => false,
			'default_author'            => null,
		));
	}

	public function set_logger($logger)
	{
		$this->logger = $logger;
	}

	/**
	 * Get a stream reader for the file.
	 *
	 * @param string $file Path to the XML file.
	 * @return XMLReader|WP_Error Reader instance on success, error otherwise.
	 */
	protected function get_reader($file)
	{
		// Avoid loading external entities for security
		$old_value = null;
		if (function_exists('libxml_disable_entity_loader')) {
			// $old_value = libxml_disable_entity_loader( true );
		}

		$reader = new XMLReader();
		$status = $reader->open($file, null, LIBXML_NONET);

		if (! is_null($old_value)) {
			// libxml_disable_entity_loader( $old_value );
		}

		if (! $status) {
			return new WP_Error('wxr_importer.cannot_parse', __('Could not open the file for parsing', 'animation-addons-for-elementor'));
		}

		return $reader;
	}

	/**
	 * The main controller for the actual import stage.
	 *
	 * @param string $file Path to the WXR file for importing
	 *
	 * @return AaeaddonWXRImportInfo|WP_Error
	 */
	public function get_preliminary_information($file)
	{
		// Let's run the actual importer now, woot
		$reader = $this->get_reader($file);
		if (is_wp_error($reader)) {
			return $reader;
		}

		// Set the version to compatibility mode first
		$this->version = '1.0';

		// Start parsing!
		$data = new AaeaddonWXRImportInfo();
		while ($reader->read()) {
			// Only deal with element opens
			if ($reader->nodeType !== XMLReader::ELEMENT) {
				continue;
			}

			switch ($reader->name) {
				case 'wp:wxr_version':
					// Upgrade to the correct version
					$this->version = $reader->readString();

					// Handled everything in this node, move on to the next
					$reader->next();
					break;

				case 'generator':
					$data->generator = $reader->readString();
					$reader->next();
					break;

				case 'title':
					$data->title = $reader->readString();
					$reader->next();
					break;

				case 'wp:base_site_url':
					$data->siteurl = $reader->readString();
					$reader->next();
					break;

				case 'wp:base_blog_url':
					$data->home = $reader->readString();
					$reader->next();
					break;

				case 'wp:author':
					$node = $reader->expand();

					$parsed = $this->parse_author_node($node);
					if (is_wp_error($parsed)) {
						$this->log_error($parsed);

						// Skip the rest of this post
						$reader->next();
						break;
					}

					$data->users[] = $parsed;

					// Handled everything in this node, move on to the next
					$reader->next();
					break;

				case 'item':
					$node = $reader->expand();
					$parsed = $this->parse_post_node($node);
					if (is_wp_error($parsed)) {
						$this->log_error($parsed);

						// Skip the rest of this post
						$reader->next();
						break;
					}

					if ($parsed['data']['post_type'] === 'attachment') {
						$data->media_count++;
					} else {
						$data->post_count++;
					}
					$data->comment_count += count($parsed['comments']);

					// Handled everything in this node, move on to the next
					$reader->next();
					break;

				case 'wp:category':
				case 'wp:tag':
				case 'wp:term':
					$data->term_count++;

					// Handled everything in this node, move on to the next
					$reader->next();
					break;
			}
		}
		
		$data->version = $this->version;

		return $data;
	}

	/**
	 * The main controller for the actual import stage.
	 *
	 * @param string $file Path to the WXR file for importing
	 *
	 * @return array|WP_Error
	 */
	public function parse_authors($file)
	{
		// Let's run the actual importer now, woot
		$reader = $this->get_reader($file);
		if (is_wp_error($reader)) {
			return $reader;
		}

		// Set the version to compatibility mode first
		$this->version = '1.0';

		// Start parsing!
		$authors = array();
		while ($reader->read()) {
			// Only deal with element opens
			if ($reader->nodeType !== XMLReader::ELEMENT) {
				continue;
			}

			switch ($reader->name) {
				case 'wp:wxr_version':
					// Upgrade to the correct version
					$this->version = $reader->readString();

					if (version_compare($this->version, self::MAX_WXR_VERSION, '>')) {

						$this->logger->warning(sprintf(
							/* Translators: %s is the WXR file version, %s is the importer version. */
							__('This WXR file (version %1$s) is newer than the importer (version %2$s) and may not be supported. Please consider updating.', 'animation-addons-for-elementor'),
							$this->version,
							self::MAX_WXR_VERSION
						));
					}

					// Handled everything in this node, move on to the next
					$reader->next();
					break;

				case 'wp:author':
					$node = $reader->expand();

					$parsed = $this->parse_author_node($node);
					if (is_wp_error($parsed)) {
						$this->log_error($parsed);

						// Skip the rest of this post
						$reader->next();
						break;
					}

					$authors[] = $parsed;

					// Handled everything in this node, move on to the next
					$reader->next();
					break;
			}
		}

		return $authors;
	}



	/**
	 * Prepare the progress counters for one pass over the file.
	 *
	 * The denominator counts exactly the nodes the parse loop below reports on
	 * -- posts, media, terms and authors. `comment_count` is deliberately NOT
	 * in it: comments are imported as part of their post and never reach
	 * report_progress(), so including them meant the bar could never arrive,
	 * while the counter could still overshoot the total it was divided by. The
	 * option on the development site read `"total_items":197,"progress":198`.
	 *
	 * @param array|\WP_Error $data Result of get_preliminary_information().
	 */
	protected function start_progress($data)
	{
		$this->progress_count      = 0;
		$this->progress_written_at = 0.0;
		$this->progress_total      = 0;
		$this->progress_title      = '';

		if (! is_wp_error($data)) {
			$this->progress_total = (int) $data['post_count']
				+ (int) $data['media_count']
				+ (int) $data['term_count']
				+ (isset($data['users']) ? count((array) $data['users']) : 0);

			$this->progress_title = isset($data['title']) ? sanitize_text_field((string) $data['title']) : '';
		}

		// An import runs in several AJAX chunks and every chunk re-reads the
		// file from the top, so this pass's raw count starts at 1 again while
		// the import as a whole is much further along. Carry the last reported
		// figure forward as a floor; OneClickImport clears the option when a
		// genuinely new import starts, so a previous demo cannot leak in.
		$previous = get_option('aaeaddon_template_import_progress');

		$this->progress_floor = (is_array($previous) && isset($previous['progress']))
			? (int) $previous['progress']
			: 0;
	}

	/**
	 * Report one handled node to the import screen.
	 *
	 * Throttled, and written to a NON-autoloaded row. This is reached once per
	 * parsed node, and because each chunk re-walks the whole file a 217-node
	 * demo reaches it about 1085 times across five AJAX calls. Writing straight
	 * through to an autoloaded option cost ~4.4 s of a ~60 s import on the
	 * development site -- core re-serialises the entire alloptions blob (105 KB
	 * there) into the object cache on every write to an autoloaded row. The
	 * screen polls this value every five seconds, so the per-node granularity
	 * it was paying for was never visible to anyone.
	 *
	 * @param string $label Human label for the kind of node just handled.
	 */
	protected function report_progress($label)
	{
		$this->progress_count++;

		$now = microtime(true);

		// Unconditional, with no "but always write the last one" exception.
		// The denominator is a PREDICTION, so a count that runs past it would
		// make every remaining node take that exception and write unthrottled
		// -- the churn this exists to remove, reappearing exactly on the files
		// that predict badly. finish_progress() is what lands the bar on 100%.
		if (($now - $this->progress_written_at) < self::PROGRESS_INTERVAL) {
			return;
		}

		$this->progress_written_at = $now;
		$this->write_progress($label, max($this->progress_count, $this->progress_floor));
	}

	/**
	 * Write where this pass has got to, whatever the throttle was doing.
	 *
	 * Called when a chunk hands over to the next AJAX request. That is the
	 * moment the screen is most likely to poll -- the request it was watching
	 * has just returned -- and it is also the reading the NEXT chunk adopts as
	 * its floor, so a stale one here is carried forward rather than corrected.
	 */
	public function flush_progress()
	{
		$this->progress_written_at = microtime(true);
		$this->write_progress('📝 Imported', max($this->progress_count, $this->progress_floor));
	}

	/**
	 * Report the bar as full, whatever the throttle was doing.
	 *
	 * The throttle can swallow the last node -- and the "is this the last one"
	 * test cannot be trusted to catch it, because the denominator is a
	 * PREDICTION made by get_preliminary_information() and a node it skipped as
	 * malformed is one the parse loop never reports. That leaves a finished
	 * import sitting at 96%, which reads as a hang. Called once, at the end of
	 * the pass that actually completes the file.
	 */
	protected function finish_progress()
	{
		$done = max($this->progress_count, $this->progress_floor, $this->progress_total);

		$this->progress_written_at = microtime(true);
		$this->write_progress('📝 Imported', $done);
	}

	/**
	 * Put one progress reading in the option the import screen polls.
	 *
	 * @param string  $label Human label for the kind of node just handled.
	 * @param integer $done  Nodes handled so far.
	 */
	private function write_progress($label, $done)
	{
		update_option(
			'aaeaddon_template_import_progress',
			array(
				'type'        => 'single',
				'total_items' => $this->progress_total,
				'title'       => $this->progress_title,
				'progress'    => $this->progress_total > 0 ? min($done, $this->progress_total) : $done,
				'data'        => array($label . ': ' . $done),
			),
			false
		);
	}

	/**
	 * The main controller for the actual import stage.
	 *
	 * @param string $file Path to the WXR file for importing.
	 */
	public function import($file)
	{
		add_filter('aae_import_post_meta_key', array($this, 'is_valid_meta_key'));
		add_filter('http_request_timeout', array(&$this, 'bump_request_timeout'));

		/*
		 * Elementor fix for excessive use of `wp_slash` after our update v3.0.2.
		 * Method in Elementor: \Elementor\Compatibility::register_actions
		 * https://wordpress.org/support/topic/version-2-6-0-breaks-every-elementor-theme/
		 *
		 * This can be removed after Elementor skips the functionality in above method if our plugin is in use.
		 */
		if (method_exists('\Elementor\Compatibility', 'on_wxr_importer_pre_process_post_meta')) {
			remove_action('wxr_importer.pre_process.post_meta', array('Elementor\Compatibility', 'on_wxr_importer_pre_process_post_meta'));  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
		}

		$result = $this->import_start($file);
		if (is_wp_error($result)) {
			return $result;
		}
		$data = $this->get_preliminary_information($file);
		$this->start_progress(is_wp_error($data) ? $data : (array) $data);

		// Let's run the actual importer now, woot
		$reader = $this->get_reader($file);
		if (is_wp_error($reader)) {
			return $reader;
		}
	
		// Set the version to compatibility mode first
		$this->version = '1.0';

		// Reset other variables
		$this->base_url = '';

		// Start parsing!
		while ($reader->read()) {
			// Only deal with element opens
			if ($reader->nodeType !== XMLReader::ELEMENT) {
				continue;
			}
          
			switch ($reader->name) {
				case 'wp:wxr_version':
					// Upgrade to the correct version
					$this->version = $reader->readString();

					if (version_compare($this->version, self::MAX_WXR_VERSION, '>')) {

						$this->logger->warning(sprintf(
							/* Translators: %1$s is the WXR file version, %2$s is the importer version. */
							__('This WXR file (version %1$s) is newer than the importer (version %2$s) and may not be supported. Please consider updating.', 'animation-addons-for-elementor'),
							$this->version,
							self::MAX_WXR_VERSION
						));
					}

					// Handled everything in this node, move on to the next
					$reader->next();
					break;

				case 'wp:base_site_url':
					$this->base_url = $reader->readString();

					// Handled everything in this node, move on to the next
					$reader->next();
					break;

				case 'item':
					$node = $reader->expand();
					$parsed = $this->parse_post_node($node);
					$this->report_progress('📝 Posts');
					if (is_wp_error($parsed)) {
						$this->log_error($parsed);
						// Skip the rest of this post
						$reader->next();
						break;
					}

					$this->process_post($parsed['data'], $parsed['meta'], $parsed['comments'], $parsed['terms']);

					// Handled everything in this node, move on to the next
					$reader->next();
					break;

				case 'wp:author':
					$node = $reader->expand();

					$parsed = $this->parse_author_node($node);
					$this->report_progress('📝 Authors');
					if (is_wp_error($parsed)) {
						$this->log_error($parsed);

						// Skip the rest of this post
						$reader->next();
						break;
					}
					$status = $this->process_author($parsed['data'], $parsed['meta']);
					if (is_wp_error($status)) {
						$this->log_error($status);
					}

					// Handled everything in this node, move on to the next
					$reader->next();
					break;

				case 'wp:category':
					$node = $reader->expand();

					$parsed = $this->parse_term_node($node, 'category');
					$this->report_progress('📝 Category');
					if (is_wp_error($parsed)) {
						$this->log_error($parsed);

						// Skip the rest of this post
						$reader->next();
						break;
					}
					$status = $this->process_term($parsed['data'], $parsed['meta']);

					// Handled everything in this node, move on to the next
					$reader->next();
					break;

				case 'wp:tag':
					$node = $reader->expand();

					$parsed = $this->parse_term_node($node, 'tag');
					$this->report_progress('📝 Terms');
					if (is_wp_error($parsed)) {
						$this->log_error($parsed);

						// Skip the rest of this post
						$reader->next();
						break;
					}

					$status = $this->process_term($parsed['data'], $parsed['meta']);

					// Handled everything in this node, move on to the next
					$reader->next();
					break;

				case 'wp:term':
					$node = $reader->expand();

					$parsed = $this->parse_term_node($node);
					$this->report_progress('📝 Terms');
					if (is_wp_error($parsed)) {
						$this->log_error($parsed);

						// Skip the rest of this post
						$reader->next();
						break;
					}
					$status = $this->process_term($parsed['data'], $parsed['meta']);

					// Handled everything in this node, move on to the next
					$reader->next();
					break;

				default:
					// Skip this node, probably handled by something already
					break;
			}
		}

		// Now that we've done the main processing, do any required
		// post-processing and remapping.
		$this->post_process();		

		if ($this->options['aggressive_url_search']) {
			$this->replace_attachment_urls_in_content();
		}
		$this->remap_featured_images();

		// Only the chunk that reaches the end of the file gets here -- the
		// earlier ones leave through wp_send_json() inside the
		// wxr_importer.pre_process.post filter -- so this is the one honest
		// place to say the content import is complete.
		$this->finish_progress();

		$this->import_end();
	}

	/**
	 * Log an error instance to the logger.
	 *
	 * @param WP_Error $error Error instance to log.
	 */
	protected function log_error(WP_Error $error)
	{
		$this->logger->warning($error->get_error_message());
	}

	/**
	 * Parses the WXR file and prepares us for the task of processing parsed data
	 *
	 * @param string $file Path to the WXR file for importing
	 */
	protected function import_start($file)
	{
		if (! is_file($file)) {
			return new WP_Error('wxr_importer.file_missing', __('The file does not exist, please try again.', 'animation-addons-for-elementor'));
		}

		// Suspend bunches of stuff in WP core
		wp_defer_term_counting(true);
		wp_defer_comment_counting(true);
		wp_suspend_cache_invalidation(true);

		// Prefill exists calls if told to
		if ($this->options['prefill_existing_posts']) {
			$this->prefill_existing_posts();
		}
		if ($this->options['prefill_existing_comments']) {
			$this->prefill_existing_comments();
		}
		if ($this->options['prefill_existing_terms']) {
			$this->prefill_existing_terms();
		}

		/**
		 * Begin the import.
		 *
		 * Fires before the import process has begun. If you need to suspend
		 * caching or heavy processing on hooks, do so here.
		 */
		do_action('import_start');  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
	}

	/**
	 * Performs post-import cleanup of files and the cache
	 */
	protected function import_end()
	{
		// Re-enable stuff in core
		wp_suspend_cache_invalidation(false);
		wp_cache_flush();

		foreach (get_taxonomies() as $tax) {
			delete_option("{$tax}_children");
			_get_term_hierarchy($tax);
		}

		wp_defer_term_counting(false);
		wp_defer_comment_counting(false);

		flush_rewrite_rules();

		/**
		 * Complete the import.
		 *
		 * Fires after the import process has finished. If you need to update
		 * your cache or re-enable processing, do so here.
		 */
		do_action('import_end');  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
	}

	/**
	 * Set the user mapping.
	 *
	 * @param array $mapping List of map arrays (containing `old_slug`, `old_id`, `new_id`)
	 */
	public function set_user_mapping($mapping)
	{
		foreach ($mapping as $map) {
			if (empty($map['old_slug']) || empty($map['old_id']) || empty($map['new_id'])) {
				$this->logger->warning(__('Invalid author mapping', 'animation-addons-for-elementor'));
				continue;
			}

			$old_slug = $map['old_slug'];
			$old_id   = $map['old_id'];
			$new_id   = $map['new_id'];

			$this->mapping['user'][$old_id]        = $new_id;
			$this->mapping['user_slug'][$old_slug] = $new_id;
		}
	}

	/**
	 * Set the user slug overrides.
	 *
	 * Allows overriding the slug in the import with a custom/renamed version.
	 *
	 * @param string[] $overrides Map of old slug to new slug.
	 */
	public function set_user_slug_overrides($overrides)
	{
		foreach ($overrides as $original => $renamed) {
			$this->user_slug_override[$original] = $renamed;
		}
	}

	/**
	 * Parse a post node into post data.
	 *
	 * @param \DOMNode $node Parent node of post data (typically `item`).
	 * @return array|WP_Error Post data array on success, error otherwise.
	 */
	protected function parse_post_node($node)
	{
		$data = array();
		$meta = array();
		$comments = array();
		$terms = array();

		foreach ($node->childNodes as $child) {
			// We only care about child elements
			if ($child->nodeType !== XML_ELEMENT_NODE) {
				continue;
			}

			switch ($child->tagName) {
				case 'wp:post_type':
					$data['post_type'] = $child->textContent;
					break;

				case 'title':
					$data['post_title'] = $child->textContent;
					break;

				case 'guid':
					$data['guid'] = $child->textContent;
					break;

				case 'dc:creator':
					$data['post_author'] = $child->textContent;
					break;

				case 'content:encoded':
					$data['post_content'] = $child->textContent;
					break;

				case 'excerpt:encoded':
					$data['post_excerpt'] = $child->textContent;
					break;

				case 'wp:post_id':
					$data['post_id'] = $child->textContent;
					break;

				case 'wp:post_date':
					$data['post_date'] = $child->textContent;
					break;

				case 'wp:post_date_gmt':
					$data['post_date_gmt'] = $child->textContent;
					break;

				case 'wp:comment_status':
					$data['comment_status'] = $child->textContent;
					break;

				case 'wp:ping_status':
					$data['ping_status'] = $child->textContent;
					break;

				case 'wp:post_name':
					$data['post_name'] = $child->textContent;
					break;

				case 'wp:status':
					$data['post_status'] = $child->textContent;

					if ($data['post_status'] === 'auto-draft') {
						// Bail now
						return new WP_Error(
							'wxr_importer.post.cannot_import_draft',
							__('Cannot import auto-draft posts', 'animation-addons-for-elementor'),
							$data
						);
					}
					break;

				case 'wp:post_parent':
					$data['post_parent'] = $child->textContent;
					break;

				case 'wp:menu_order':
					$data['menu_order'] = $child->textContent;
					break;

				case 'wp:post_password':
					$data['post_password'] = $child->textContent;
					break;

				case 'wp:is_sticky':
					$data['is_sticky'] = $child->textContent;
					break;

				case 'wp:attachment_url':
					$data['attachment_url'] = $child->textContent;
					break;

				case 'wp:postmeta':
					$meta_item = $this->parse_meta_node($child);
					if (! empty($meta_item)) {
						$meta[] = $meta_item;
					}
					break;

				case 'wp:comment':
					$comment_item = $this->parse_comment_node($child);
					if (! empty($comment_item)) {
						$comments[] = $comment_item;
					}
					break;

				case 'category':
					$term_item = $this->parse_category_node($child);
					if (! empty($term_item)) {
						$terms[] = $term_item;
					}
					break;
			}
		}

		return compact('data', 'meta', 'comments', 'terms');
	}

	/**
	 * Create new posts based on import information
	 *
	 * Posts marked as having a parent which doesn't exist will become top level items.
	 * Doesn't create a new post if: the post type doesn't exist, the given post ID
	 * is already noted as imported or a post with the same title and date already exists.
	 * Note that new/updated terms, comments and meta are imported for the last of the above.
	 *
	 * @param array $data     Post data.
	 * @param array $meta     Meta data.
	 * @param array $comments Comments on the post.
	 * @param array $terms    Terms on the post.
	 */
	protected function process_post($data, $meta, $comments, $terms)
	{
		/**
		 * Pre-process post data.
		 *
		 * @param array $data Post data. (Return empty to skip.)
		 * @param array $meta Meta data.
		 * @param array $comments Comments on the post.
		 * @param array $terms Terms on the post.
		 */
		$data = apply_filters('wxr_importer.pre_process.post', $data, $meta, $comments, $terms);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
		if (empty($data)) {
			return false;
		}

		$original_id = isset($data['post_id'])     ? (int) $data['post_id']     : 0;
		$parent_id   = isset($data['post_parent']) ? (int) $data['post_parent'] : 0;

		// Have we already processed this?
		if (isset($this->mapping['post'][$original_id])) {
			return false;
		}

		$post_type_object = get_post_type_object($data['post_type']);

		// Is this type even valid?
		if (! $post_type_object) {
			return false;
		}

		// WordPress never writes these types to an export file. One of them, a
		// Customizer changeset, saves site settings as soon as it is published,
		// which would go around the list of options an import may change.
		if (! $post_type_object->can_export) {
			return false;
		}

		$post_exists = $this->post_exists($data);
		if ($post_exists) {

			// Even though this post already exists, new comments might need importing
			$this->process_comments($comments, $original_id, $data, $post_exists);

			return false;
		}

		// Map the parent post, or mark it as one we need to fix
		$requires_remapping = false;
		if ($parent_id) {
			if (isset($this->mapping['post'][$parent_id])) {
				$data['post_parent'] = $this->mapping['post'][$parent_id];
			} else {
				$meta[] = array('key' => '_wxr_import_parent', 'value' => $parent_id);
				$requires_remapping = true;

				$data['post_parent'] = 0;
			}
		}

		// Map the author, or mark it as one we need to fix
		$author = sanitize_user($data['post_author'], true);
		if (empty($author)) {
			// Missing or invalid author, use default if available.
			$data['post_author'] = $this->options['default_author'];
		} elseif (isset($this->mapping['user_slug'][$author])) {
			$data['post_author'] = $this->mapping['user_slug'][$author];
		} else {
			$meta[] = array('key' => '_wxr_import_user_slug', 'value' => $author);
			$requires_remapping = true;

			$data['post_author'] = (int) get_current_user_id();
		}

		// Does the post look like it contains attachment images?
		if (preg_match(self::REGEX_HAS_ATTACHMENT_REFS, $data['post_content'])) {
			$meta[] = array('key' => '_wxr_import_has_attachment_refs', 'value' => true);
			$requires_remapping = true;
		}

		// Whitelist to just the keys we allow
		$postdata = array(
			'import_id' => $data['post_id'],
		);
		$allowed = array(
			'post_author'    => true,
			'post_date'      => true,
			'post_date_gmt'  => true,
			'post_content'   => true,
			'post_excerpt'   => true,
			'post_title'     => true,
			'post_status'    => true,
			'post_name'      => true,
			'comment_status' => true,
			'ping_status'    => true,
			'guid'           => true,
			'post_parent'    => true,
			'menu_order'     => true,
			'post_type'      => true,
			'post_password'  => true,
		);
		foreach ($data as $key => $value) {
			if (! isset($allowed[$key])) {
				continue;
			}

			$postdata[$key] = $data[$key];
		}

		// The file comes from another server, so its markup is cleaned for every
		// user, also for one who may save raw HTML.
		if (! in_array($postdata['post_type'], Remote_Html::CODE_TYPES, true)) {
			foreach (array('post_title', 'post_content', 'post_excerpt') as $field) {
				if (isset($postdata[$field])) {
					$postdata[$field] = Remote_Html::clean($postdata[$field]);
				}
			}
		}

		// Code from another site never runs by itself. These plugins run a snippet
		// when it is published, so it waits as a draft. Our own snippets are
		// switched off in process_post_meta().
		if (in_array($postdata['post_type'], array('wpcode', 'elementor_snippet'), true)) {
			$postdata['post_status'] = 'draft';
		}

		$postdata = apply_filters('wp_import_post_data_processed', wp_slash($postdata), $data);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound

		if ('attachment' === $postdata['post_type']) {
			$remote_url = ! empty($data['attachment_url']) ? $data['attachment_url'] : $data['guid'];
			//$this->background_attachments[] = 
			if (! $this->options['fetch_attachments']) {
				Helpers::set_import_state( __('fetching attachments disabled', 'animation-addons-for-elementor'));
				return false;
			}

			$post_id = $this->process_attachment($postdata, $meta, $remote_url);
		} else {
			$post_id = wp_insert_post($postdata, true);
			do_action('wp_import_insert_post', $post_id, $original_id, $postdata, $data);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
			
		}

		if (is_wp_error($post_id)) {
			$this->logger->debug($post_id->get_error_message());

			/**
			 * Post processing failed.
			 *
			 * @param WP_Error $post_id Error object.
			 * @param array $data Raw data imported for the post.
			 * @param array $meta Raw meta data, already processed by {@see process_post_meta}.
			 * @param array $comments Raw comment data, already processed by {@see process_comments}.
			 * @param array $terms Raw term data, already processed.
			 */
			do_action('wxr_importer.process_failed.post', $post_id, $data, $meta, $comments, $terms);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
			return false;
		}

		// Ensure stickiness is handled correctly too
		if ($data['is_sticky'] === '1') {
			stick_post($post_id);
		}

		// map pre-import ID to local ID
		$this->mapping['post'][$original_id] = (int) $post_id;
		if ($requires_remapping) {
			$this->requires_remapping['post'][$post_id] = true;
		}
		$this->mark_post_exists($data, $post_id);

		// Handle the terms too
		$terms = apply_filters('wp_import_post_terms', $terms, $post_id, $data);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound

		if (! empty($terms)) {
			$term_ids = array();
			foreach ($terms as $term) {
				$taxonomy = $term['taxonomy'];
				$key = sha1($taxonomy . ':' . $term['slug']);

				if (isset($this->mapping['term'][$key])) {
					$term_ids[$taxonomy][] = (int) $this->mapping['term'][$key];
				} else {

					/**
					 * Fix for the post format "categories".
					 * The issue in this importer is, that these post formats are misused as categories in WP export
					 * (as the export data <category> item in the post export item), but they are not actually
					 * exported as wp:category items in the XML file, so they need to be inserted on the fly (here).
					 *
					 * Maybe something better can be done in the future?
					 *
					 * Original issue reported here: https://wordpress.org/support/topic/post-format-videoquotegallery-became-format-standard/#post-8447683
					 *
					 */
					if ('post_format' === $taxonomy) {
						$term_exists = term_exists($term['slug'], $taxonomy);
						$term_id = is_array($term_exists) ? $term_exists['term_id'] : $term_exists;

						if (empty($term_id)) {
							$t = wp_insert_term($term['name'], $taxonomy, array('slug' => $term['slug']));
							if (! is_wp_error($t)) {
								$term_id = $t['term_id'];
								$this->mapping['term'][$key] = $term_id;
							} else {
								continue;
							}
						}

						if (! empty($term_id)) {
							$term_ids[$taxonomy][] = intval($term_id);
						}
					} // End of fix.
					else {
						$meta[] = array('key' => '_wxr_import_term', 'value' => $term);
						$requires_remapping = true;
					}
				}
			}

			foreach ($term_ids as $tax => $ids) {
				$tt_ids = wp_set_post_terms($post_id, $ids, $tax);
				do_action('wp_import_set_post_terms', $tt_ids, $ids, $tax, $post_id, $data);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
			}
		}

		$this->process_comments($comments, $post_id, $data);
		$this->process_post_meta($meta, $post_id, $data);

		if ('nav_menu_item' === $data['post_type']) {
			$this->process_menu_item_meta($post_id, $data, $meta);
		}

		/**
		 * Post processing completed.
		 *
		 * @param int $post_id New post ID.
		 * @param array $data Raw data imported for the post.
		 * @param array $meta Raw meta data, already processed by {@see process_post_meta}.
		 * @param array $comments Raw comment data, already processed by {@see process_comments}.
		 * @param array $terms Raw term data, already processed.
		 */
		do_action('wxr_importer.processed.post', $post_id, $data, $meta, $comments, $terms);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
	}

	/**
	 * Attempt to create a new menu item from import data
	 *
	 * Fails for draft, orphaned menu items and those without an associated nav_menu
	 * or an invalid nav_menu term. If the post type or term object which the menu item
	 * represents doesn't exist then the menu item will not be imported (waits until the
	 * end of the import to retry again before discarding).
	 *
	 * @param int $post_id Menu item post ID.
	 * @param array $data  Menu item details from WXR file.
	 * @param array $meta  Menu item meta details.
	 */
	protected function process_menu_item_meta($post_id, $data, $meta)
	{

		$item_type = get_post_meta($post_id, '_menu_item_type', true);
		$original_object_id = get_post_meta($post_id, '_menu_item_object_id', true);
		$object_id = null;

		$this->logger->debug(sprintf('Processing menu item %s', $item_type));

		$requires_remapping = false;
		switch ($item_type) {
			case 'taxonomy':
				if (isset($this->mapping['term_id'][$original_object_id])) {
					$object_id = $this->mapping['term_id'][$original_object_id];
				} else {
					add_post_meta($post_id, '_wxr_import_menu_item', wp_slash($original_object_id));
					$requires_remapping = true;
				}
				break;

			case 'post_type':
				if (isset($this->mapping['post'][$original_object_id])) {
					$object_id = $this->mapping['post'][$original_object_id];
				} else {
					add_post_meta($post_id, '_wxr_import_menu_item', wp_slash($original_object_id));
					$requires_remapping = true;
				}
				break;

			case 'custom':
				// Custom refers to itself, wonderfully easy.
				$object_id = $post_id;
				break;

			default:
				// associated object is missing or not imported yet, we'll retry later
				$this->missing_menu_items[] = $data;
				break;
		}

		if ($requires_remapping) {
			$this->requires_remapping['post'][$post_id] = true;
		}

		if (empty($object_id)) {
			// Nothing needed here.
			return;
		}

		$this->logger->debug(sprintf('Menu item %d mapped to %d', $original_object_id, $object_id));
		update_post_meta($post_id, '_menu_item_object_id', wp_slash($object_id));
	}

	/**
	 * If fetching attachments is enabled then attempt to create a new attachment
	 *
	 * @param array  $post       Attachment post details from WXR.
	 * @param array  $meta       Attachment post meta details.
	 * @param string $remote_url URL to fetch attachment from.
	 *
	 * @return int|WP_Error Post ID on success, WP_Error otherwise
	 */
	protected function process_attachment($post, $meta, $remote_url)
	{

		// try to use _wp_attached file for upload folder placement to ensure the same location as the export site
		// e.g. location is 2003/05/image.jpg but the attachment post_date is 2010/09, see media_handle_upload()
		$post['upload_date'] = $post['post_date'];
		foreach ($meta as $meta_item) {
			if ($meta_item['key'] !== '_wp_attached_file') {
				continue;
			}

			if (preg_match('%^[0-9]{4}/[0-9]{2}%', $meta_item['value'], $matches)) {
				$post['upload_date'] = $matches[0];
			}
			break;
		}

		// if the URL is absolute, but does not contain address, then upload it assuming base_site_url
		if (preg_match('|^/[\w\W]+$|', $remote_url)) {
			$remote_url = rtrim($this->base_url, '/') . $remote_url;
		}

		$upload = $this->fetch_remote_file($remote_url, $post);
		if (is_wp_error($upload)) {
			return $upload;
		}

		$info = wp_check_filetype($upload['file']);
		if (! $info) {
			return new WP_Error('attachment_processing_error', __('Invalid file type', 'animation-addons-for-elementor'));
		}

		$post['post_mime_type'] = $info['type'];

		// WP really likes using the GUID for display. Allow updating it.
		// See https://core.trac.wordpress.org/ticket/33386
		if ($this->options['update_attachment_guids']) {
			$post['guid'] = $upload['url'];
		}

		// as per wp-admin/includes/upload.php
		$post_id = wp_insert_attachment($post, $upload['file']);
		if (is_wp_error($post_id)) {
			return $post_id;
		}

		$attachment_metadata = wp_generate_attachment_metadata($post_id, $upload['file']);
		wp_update_attachment_metadata($post_id, $attachment_metadata);

		// Map this image URL later if we need to
		$this->url_remap[$remote_url] = $upload['url'];

		// If we have a HTTPS URL, ensure the HTTP URL gets replaced too
		if (substr($remote_url, 0, 8) === 'https://') {
			$insecure_url = 'http' . substr($remote_url, 5);
			$this->url_remap[$insecure_url] = $upload['url'];
		}

		if ($this->options['aggressive_url_search']) {
			// remap resized image URLs, works by stripping the extension and remapping the URL stub.			
		}

		return $post_id;
	}

	/**
	 * Parse a meta node into meta data.
	 *
	 * @param \DOMNode $node Parent node of meta data (typically `wp:postmeta` or `wp:commentmeta`).
	 * @return array|null Meta data array on success, or null on error.
	 */
	protected function parse_meta_node($node)
	{
		foreach ($node->childNodes as $child) {
			// We only care about child elements
			if ($child->nodeType !== XML_ELEMENT_NODE) {
				continue;
			}

			switch ($child->tagName) {
				case 'wp:meta_key':
					$key = $child->textContent;
					break;

				case 'wp:meta_value':
					$value = $child->textContent;
					break;
			}
		}

		if (empty($key) || ! isset($value)) {
			return null;
		}

		return compact('key', 'value');
	}

	/**
	 * Process and import post meta items.
	 *
	 * @param array $meta List of meta data arrays
	 * @param int $post_id Post to associate with
	 * @param array $post Post data
	 * @return int|WP_Error Number of meta items imported on success, error otherwise.
	 */
	protected function process_post_meta($meta, $post_id, $post)
	{
		if (empty($meta)) {
			return true;
		}

		foreach ($meta as $meta_item) {
			/**
			 * Pre-process post meta data.
			 *
			 * @param array $meta_item Meta data. (Return empty to skip.)
			 * @param int $post_id Post the meta is attached to.
			 */
			$meta_item = apply_filters('wxr_importer.pre_process.post_meta', $meta_item, $post_id); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
			if (empty($meta_item)) {
				return false;
			}

			$key = apply_filters('aae_import_post_meta_key', $meta_item['key'], $post_id, $post);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
			$value = false;

			if ('_edit_last' === $key) {
				$value = intval($meta_item['value']);
				if (! isset($this->mapping['user'][$value])) {
					// Skip!
					continue;
				}

				$value = $this->mapping['user'][$value];
			}

			if ($key) {
				// export gets meta straight from the DB so could have a serialized string
				if (! $value) {
					$value = self::safe_unserialize($meta_item['value']);
				}

				// Code from another site never runs by itself: an imported snippet
				// stays switched off until an administrator has read it.
				if ('is_active' === $key && 'wcf-code-snippet' === get_post_type($post_id)) {
					$value = 'no';
				}

				if (! in_array(get_post_type($post_id), Remote_Html::CODE_TYPES, true)) {
					$value = Remote_Html::clean($value);
				}

				add_post_meta($post_id, wp_slash($key), wp_slash($value));
				do_action('aae_import_post_meta', $post_id, $key, $value);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound

				// if the post has a featured image, take note of this in case of remap
				if ('_thumbnail_id' === $key) {
					$this->featured_images[$post_id] = (int) $value;
				}
			}
		}

		return true;
	}

	/**
	 * Parse a comment node into comment data.
	 *
	 * @param \DOMNode $node Parent node of comment data (typically `wp:comment`).
	 * @return array Comment data array.
	 */
	protected function parse_comment_node($node)
	{
		$data = array(
			'commentmeta' => array(),
		);

		foreach ($node->childNodes as $child) {
			// We only care about child elements
			if ($child->nodeType !== XML_ELEMENT_NODE) {
				continue;
			}

			switch ($child->tagName) {
				case 'wp:comment_id':
					$data['comment_id'] = $child->textContent;
					break;
				case 'wp:comment_author':
					$data['comment_author'] = $child->textContent;
					break;

				case 'wp:comment_author_email':
					$data['comment_author_email'] = $child->textContent;
					break;

				case 'wp:comment_author_IP':
					$data['comment_author_IP'] = $child->textContent;
					break;

				case 'wp:comment_author_url':
					$data['comment_author_url'] = $child->textContent;
					break;

				case 'wp:comment_user_id':
					$data['comment_user_id'] = $child->textContent;
					break;

				case 'wp:comment_date':
					$data['comment_date'] = $child->textContent;
					break;

				case 'wp:comment_date_gmt':
					$data['comment_date_gmt'] = $child->textContent;
					break;

				case 'wp:comment_content':
					$data['comment_content'] = $child->textContent;
					break;

				case 'wp:comment_approved':
					$data['comment_approved'] = $child->textContent;
					break;

				case 'wp:comment_type':
					$data['comment_type'] = $child->textContent;
					break;

				case 'wp:comment_parent':
					$data['comment_parent'] = $child->textContent;
					break;

				case 'wp:commentmeta':
					$meta_item = $this->parse_meta_node($child);
					if (! empty($meta_item)) {
						$data['commentmeta'][] = $meta_item;
					}
					break;
			}
		}

		return $data;
	}

	/**
	 * Process and import comment data.
	 *
	 * @param array   $comments    List of comment data arrays.
	 * @param int     $post_id     Post to associate with.
	 * @param array   $post        Post data.
	 * @param boolean $post_exists Boolean if the post already exists.
	 *
	 * @return int|WP_Error Number of comments imported on success, error otherwise.
	 */
	protected function process_comments($comments, $post_id, $post, $post_exists = false)
	{

		$comments = apply_filters('wp_import_post_comments', $comments, $post_id, $post);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
		if (empty($comments)) {
			return 0;
		}

		$num_comments = 0;

		// Sort by ID to avoid excessive remapping later
		usort($comments, array($this, 'sort_comments_by_id'));

		foreach ($comments as $key => $comment) {
			/**
			 * Pre-process comment data
			 *
			 * @param array $comment Comment data. (Return empty to skip.)
			 * @param int $post_id Post the comment is attached to.
			 */
			$comment = apply_filters('wxr_importer.pre_process.comment', $comment, $post_id);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
			if (empty($comment)) {
				return false;
			}

			$original_id = isset($comment['comment_id'])      ? (int) $comment['comment_id']      : 0;
			$parent_id   = isset($comment['comment_parent'])  ? (int) $comment['comment_parent']  : 0;
			$author_id   = isset($comment['comment_user_id']) ? (int) $comment['comment_user_id'] : 0;

			// if this is a new post we can skip the comment_exists() check
			// TODO: Check comment_exists for performance
			if ($post_exists) {
				$existing = $this->comment_exists($comment);
				if ($existing) {
					$this->mapping['comment'][$original_id] = $existing;
					continue;
				}
			}

			// Remove meta from the main array
			$meta = isset($comment['commentmeta']) ? $comment['commentmeta'] : array();
			unset($comment['commentmeta']);

			// Map the parent comment, or mark it as one we need to fix
			$requires_remapping = false;
			if ($parent_id) {
				if (isset($this->mapping['comment'][$parent_id])) {
					$comment['comment_parent'] = $this->mapping['comment'][$parent_id];
				} else {
					// Prepare for remapping later
					$meta[] = array('key' => '_wxr_import_parent', 'value' => $parent_id);
					$requires_remapping = true;

					// Wipe the parent for now
					$comment['comment_parent'] = 0;
				}
			}

			// Map the author, or mark it as one we need to fix
			if ($author_id) {
				if (isset($this->mapping['user'][$author_id])) {
					$comment['user_id'] = $this->mapping['user'][$author_id];
				} else {
					// Prepare for remapping later
					$meta[] = array('key' => '_wxr_import_user', 'value' => $author_id);
					$requires_remapping = true;

					// Wipe the user for now
					$comment['user_id'] = 0;
				}
			}

			// Run standard core filters
			$comment['comment_post_ID'] = $post_id;
			$comment = Remote_Html::clean(wp_filter_comment($comment));

			// wp_insert_comment expects slashed data
			$comment_id = wp_insert_comment(wp_slash($comment));
			$this->mapping['comment'][$original_id] = $comment_id;
			if ($requires_remapping) {
				$this->requires_remapping['comment'][$comment_id] = true;
			}
			$this->mark_comment_exists($comment, $comment_id);

			/**
			 * Comment has been imported.
			 *
			 * @param int $comment_id New comment ID
			 * @param array $comment Comment inserted (`comment_id` item refers to the original ID)
			 * @param int $post_id Post parent of the comment
			 * @param array $post Post data
			 */
			do_action('wp_import_insert_comment', $comment_id, $comment, $post_id, $post);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound

			// Process the meta items
			foreach ($meta as $meta_item) {
				$value = Remote_Html::clean(self::safe_unserialize($meta_item['value']));
				add_comment_meta($comment_id, wp_slash($meta_item['key']), wp_slash($value));
			}

			/**
			 * Post processing completed.
			 *
			 * @param int $post_id New post ID.
			 * @param array $comment Raw data imported for the comment.
			 * @param array $meta Raw meta data, already processed by {@see process_post_meta}.
			 * @param array $post_id Parent post ID.
			 */
			do_action('wxr_importer.processed.comment', $comment_id, $comment, $meta, $post_id);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound

			$num_comments++;
		}

		return $num_comments;
	}

	/**
	 * Parse the category node.
	 *
	 * @param \DOMNode $node The category node.
	 *
	 * @return array|null
	 */
	protected function parse_category_node($node)
	{
		$data = array(
			// Default taxonomy to "category", since this is a `<category>` tag
			'taxonomy' => 'category',
		);
		$meta = array();

		if ($node->hasAttribute('domain')) {
			$data['taxonomy'] = $node->getAttribute('domain');
		}
		if ($node->hasAttribute('nicename')) {
			$data['slug'] = $node->getAttribute('nicename');
		}

		$data['name'] = $node->textContent;

		if (empty($data['slug'])) {
			return null;
		}

		// Just for extra compatibility
		if ($data['taxonomy'] === 'tag') {
			$data['taxonomy'] = 'post_tag';
		}

		return $data;
	}

	/**
	 * Callback for `usort` to sort comments by ID
	 *
	 * @param array $a Comment data for the first comment
	 * @param array $b Comment data for the second comment
	 *
	 * @return int
	 */
	public static function sort_comments_by_id($a, $b)
	{
		if (empty($a['comment_id'])) {
			return 1;
		}

		if (empty($b['comment_id'])) {
			return -1;
		}

		return $a['comment_id'] - $b['comment_id'];
	}

	protected function parse_author_node($node)
	{
		$data = array();
		$meta = array();
		foreach ($node->childNodes as $child) {
			// We only care about child elements
			if ($child->nodeType !== XML_ELEMENT_NODE) {
				continue;
			}

			switch ($child->tagName) {
				case 'wp:author_login':
					$data['user_login'] = $child->textContent;
					break;

				case 'wp:author_id':
					$data['ID'] = $child->textContent;
					break;

				case 'wp:author_email':
					$data['user_email'] = $child->textContent;
					break;

				case 'wp:author_display_name':
					$data['display_name'] = $child->textContent;
					break;

				case 'wp:author_first_name':
					$data['first_name'] = $child->textContent;
					break;

				case 'wp:author_last_name':
					$data['last_name'] = $child->textContent;
					break;
			}
		}

		return compact('data', 'meta');
	}

	/**
	 * Process author.
	 *
	 * @param array $data The author data from WXR file.
	 * @param array $meta The author meta data from WXR file.
	 */
	protected function process_author($data, $meta)
	{
		/**
		 * Pre-process user data.
		 *
		 * @param array $data User data. (Return empty to skip.)
		 * @param array $meta Meta data.
		 */
		$data = apply_filters('wxr_importer.pre_process.user', $data, $meta);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
		if (empty($data)) {
			return false;
		}

		// Have we already handled this user?
		$original_id = isset($data['ID']) ? $data['ID'] : 0;
		$original_slug = $data['user_login'];

		if (isset($this->mapping['user'][$original_id])) {
			$existing = $this->mapping['user'][$original_id];

			// Note the slug mapping if we need to too
			if (! isset($this->mapping['user_slug'][$original_slug])) {
				$this->mapping['user_slug'][$original_slug] = $existing;
			}

			return false;
		}

		if (isset($this->mapping['user_slug'][$original_slug])) {
			$existing = $this->mapping['user_slug'][$original_slug];

			// Ensure we note the mapping too
			$this->mapping['user'][$original_id] = $existing;

			return false;
		}

		// Allow overriding the user's slug
		$login = $original_slug;
		if (isset($this->user_slug_override[$login])) {
			$login = $this->user_slug_override[$login];
		}

		$userdata = array(
			'user_login'   => sanitize_user($login, true),
			'user_pass'    => wp_generate_password(),
		);

		$allowed = array(
			'user_email'   => true,
			'display_name' => true,
			'first_name'   => true,
			'last_name'    => true,
		);
		foreach ($data as $key => $value) {
			if (! isset($allowed[$key])) {
				continue;
			}

			$userdata[$key] = $data[$key];
		}

		$user_id = wp_insert_user(wp_slash($userdata));
		if (is_wp_error($user_id)) {
			$this->logger->debug($user_id->get_error_message());

			/**
			 * User processing failed.
			 *
			 * @param WP_Error $user_id Error object.
			 * @param array $userdata Raw data imported for the user.
			 */
			do_action('wxr_importer.process_failed.user', $user_id, $userdata);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
			return false;
		}

		if ($original_id) {
			$this->mapping['user'][$original_id] = $user_id;
		}
		$this->mapping['user_slug'][$original_slug] = $user_id;


		/**
		 * User processing completed.
		 *
		 * @param int $user_id New user ID.
		 * @param array $userdata Raw data imported for the user.
		 */
		do_action('wxr_importer.processed.user', $user_id, $userdata);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
	}


	/**
	 * Parse term node.
	 *
	 * @param \DOMNode $node The term node from WXR file.
	 * @param string   $type The type of the term node.
	 *
	 * @return array|null
	 */
	protected function parse_term_node($node, $type = 'term')
	{
		$data = array();
		$meta = array();

		$tag_name = array(
			'id'          => 'wp:term_id',
			'taxonomy'    => 'wp:term_taxonomy',
			'slug'        => 'wp:term_slug',
			'parent'      => 'wp:term_parent',
			'name'        => 'wp:term_name',
			'description' => 'wp:term_description',
		);
		$taxonomy = null;

		// Special casing!
		switch ($type) {
			case 'category':
				$tag_name['slug']        = 'wp:category_nicename';
				$tag_name['parent']      = 'wp:category_parent';
				$tag_name['name']        = 'wp:cat_name';
				$tag_name['description'] = 'wp:category_description';
				$tag_name['taxonomy']    = null;

				$data['taxonomy'] = 'category';
				break;

			case 'tag':
				$tag_name['slug']        = 'wp:tag_slug';
				$tag_name['parent']      = null;
				$tag_name['name']        = 'wp:tag_name';
				$tag_name['description'] = 'wp:tag_description';
				$tag_name['taxonomy']    = null;

				$data['taxonomy'] = 'post_tag';
				break;
		}

		foreach ($node->childNodes as $child) {
			// We only care about child elements
			if ($child->nodeType !== XML_ELEMENT_NODE) {
				continue;
			}

			$key = array_search($child->tagName, $tag_name);
			if ($key) {
				$data[$key] = $child->textContent;
			} else if ($child->tagName == 'wp:termmeta') {
				$meta_item = $this->parse_meta_node($child);
				if (! empty($meta_item)) {
					$meta[] = $meta_item;
				}
			}
		}

		if (empty($data['taxonomy'])) {
			return null;
		}

		// Compatibility with WXR 1.0
		if ($data['taxonomy'] === 'tag') {
			$data['taxonomy'] = 'post_tag';
		}

		return compact('data', 'meta');
	}

	/**
	 * Process term.
	 *
	 * @param array $data The term data from WXR file.
	 * @param array $meta The term meta data from WXR file.
	 */
	protected function process_term($data, $meta)
	{
		/**
		 * Pre-process term data.
		 *
		 * @param array $data Term data. (Return empty to skip.)
		 * @param array $meta Meta data.
		 */
		$data = apply_filters('wxr_importer.pre_process.term', $data, $meta);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
		if (empty($data)) {
			return false;
		}

		$original_id = isset($data['id']) ? (int) $data['id'] : 0;

		/*
		 * As of WP 4.5, export.php returns the SLUG for the term's parent,
		 * rather than an integer ID (this differs from a post_parent)
		 * wp_insert_term and wp_update_term use the key: 'parent' and an integer value 'id'
		 */
		$term_slug   = isset($data['slug']) ? $data['slug'] : '';
		$parent_slug = isset($data['parent']) ? $data['parent'] : '';

		$mapping_key = sha1($data['taxonomy'] . ':' . $data['slug']);
		$existing = $this->term_exists($data);
		if ($existing) {
			$this->mapping['term'][$mapping_key] = $existing;
			$this->mapping['term_id'][$original_id] = $existing;
			$this->mapping['term_slug'][$term_slug] = $existing;
			return false;
		}

		// WP really likes to repeat itself in export files
		if (isset($this->mapping['term'][$mapping_key])) {
			return false;
		}

		$termdata = array();
		$allowed = array(
			'slug' => true,
			'description' => true,
			'parent' => true, // The parent_id may have already been set, so pass this back to the newly inserted term.
		);

		// Map the parent comment, or mark it as one we need to fix
		$requires_remapping = false;
		if ($parent_slug) {
			if (isset($this->mapping['term_slug'][$parent_slug])) {
				$data['parent'] = $this->mapping['term_slug'][$parent_slug];
			} else {
				// Prepare for remapping later
				$meta[] = array('key' => '_wxr_import_parent', 'value' => $parent_slug);
				$requires_remapping = true;

				// Wipe the parent id for now
				$data['parent'] = 0;
			}
		}

		foreach ($data as $key => $value) {
			if (! isset($allowed[$key])) {
				continue;
			}

			$termdata[$key] = $data[$key];
		}

		$result = wp_insert_term($data['name'], $data['taxonomy'], $termdata);
		if (is_wp_error($result)) {
			$this->logger->debug($result->get_error_message());
			do_action('wp_import_insert_term_failed', $result, $data);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound

			/**
			 * Term processing failed.
			 *
			 * @param WP_Error $result Error object.
			 * @param array $data Raw data imported for the term.
			 * @param array $meta Meta data supplied for the term.
			 */
			do_action('wxr_importer.process_failed.term', $result, $data, $meta);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
			return false;
		}

		$term_id = $result['term_id'];

		// Now prepare to map this new term.
		$this->mapping['term'][$mapping_key] = $term_id;
		$this->mapping['term_id'][$original_id] = $term_id;
		$this->mapping['term_slug'][$term_slug] = $term_id;

		/*
		 * 
		 * The parent will be updated later in post_process_terms
		 * we will need both the term_id AND the term_taxonomy to retrieve existing
		 * term attributes. Those attributes will be returned with the corrected parent,
		 * using wp_update_term.
		 * Pass both the term_id along with the term_taxonomy as key=>value
		 * in the requires_remapping['term'] array.
		 */
		if ($requires_remapping) {
			$this->requires_remapping['term'][$term_id] = $data['taxonomy'];
		}

		// Actuall process of the term meta data.
		$this->process_term_meta($meta, $term_id, $data);

		do_action('wp_import_insert_term', $term_id, $data);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound

		/**
		 * Term processing completed.
		 *
		 * @param int $term_id New term ID.
		 * @param array $data Raw data imported for the term.
		 */
		do_action('wxr_importer.processed.term', $term_id, $data);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
	}

	/**
	 * Process and import term meta items.
	 *
	 * @param array $meta    List of meta data arrays.
	 * @param int   $term_id Term ID to associate with.
	 * @param array $term    Term data.
	 *
	 * @return int|bool Number of meta items imported on success, false otherwise.
	 */
	protected function process_term_meta($meta, $term_id, $term)
	{
		if (empty($meta)) {
			return true;
		}

		foreach ($meta as $meta_item) {
			/**
			 * Pre-process term meta data.
			 *
			 * @param array $meta_item Meta data. (Return empty to skip.)
			 * @param int $term_id Term the meta is attached to.
			 */
			$meta_item = apply_filters('wxr_importer.pre_process.term_meta', $meta_item, $term_id);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound

			if (empty($meta_item)) {
				continue;
			}

			$key = apply_filters('import_term_meta_key', $meta_item['key'], $term_id, $term);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
			$value = false;

			if ($key) {
				// Export gets meta straight from the DB so could have a serialized string.
				if (! $value) {
					$value = Remote_Html::clean(self::safe_unserialize($meta_item['value']));
				}

				$result    = add_term_meta($term_id, $key, $value);
				$log_value = is_string($value) ? $value : wp_json_encode($value, JSON_UNESCAPED_UNICODE);

				if (is_wp_error($result)) {
					do_action('wxr_importer.process_failed.termmeta', $result, $meta_item, $term_id, $term);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
				} else {
				}

				do_action('import_term_meta', $term_id, $key, $value);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
			}
		}

		return true;
	}

	/**
	 * Attempt to download a remote file attachment.
	 *
	 * @param string $url  URL of item to fetch.
	 * @param array  $post Attachment details.
	 *
	 * @return array|WP_Error Local file location details on success, WP_Error otherwise
	 */
	protected function fetch_remote_file($url, $post)
	{
		// extract the file name and extension from the url
		$file_name = basename($url);

		// Only file types WordPress accepts for media, whatever the user's rights
		// are: wp_upload_bits() skips this check with "unfiltered_upload".
		$type = wp_check_filetype($file_name);
		$ext  = strtolower((string) $type['ext']);
		if ('' === $ext || in_array($ext, array('htm', 'html', 'js', 'swf', 'exe'), true) || ! \Wealcoder\AnimationAddons\Safe_Zip::is_allowed($file_name, array($ext))) {
			return new WP_Error('import_file_error', __('Sorry, you are not allowed to upload this file type.', 'animation-addons-for-elementor'));
		}

		// get placeholder file in the upload dir with a unique, sanitized filename
		$upload = wp_upload_bits($file_name, null, '', $post['upload_date']);
		if ($upload['error']) {
			return new WP_Error('upload_dir_error', $upload['error']);
		}

		$url = esc_url_raw( $url );
		if ( ! wp_http_validate_url( $url ) ) {
			wp_delete_file( $upload['file'] );
			return new WP_Error( 'invalid_url', 'Invalid attachment URL' );
		}

		// fetch the remote url safely and write it to the placeholder file
		$response = wp_safe_remote_get($url, array(
			'stream' => true,
			'filename' => $upload['file'],
		));

		// request failed
		if (is_wp_error($response)) {
			wp_delete_file($upload['file']);
			return $response;
		}

		$code = (int) wp_remote_retrieve_response_code($response);

		// make sure the fetch was successful
		if ($code !== 200) {
			wp_delete_file($upload['file']);
			return new WP_Error(
				'import_file_error',
				sprintf(
					/* Translators: %1$d is the HTTP status code, %2$s is the status message, and %3$s is the requested URL. */
					__('Remote server returned %1$d %2$s for %3$s', 'animation-addons-for-elementor'),
					$code,
					get_status_header_desc($code),
					$url
				)

			);
		}

		$filesize = filesize($upload['file']);
		$headers = wp_remote_retrieve_headers($response);

		if (0 === $filesize) {
			wp_delete_file($upload['file']);
			return new WP_Error('import_file_error', __('Zero size file downloaded', 'animation-addons-for-elementor'));
		}

		// A 200 with an HTML body is not the file: a bot-protection challenge,
		// a soft-404 page, a login wall. Nothing below looks inside the file
		// (wp_check_filetype() reads the extension), so left alone that page
		// lands in the media library under an image's name and "imports"
		// as a broken picture. Only text/html is refused -- CDNs serve real
		// files under application/octet-stream all the time.
		$content_type = strtolower((string) wp_remote_retrieve_header($response, 'content-type'));
		$extension    = strtolower((string) pathinfo(wp_parse_url($url, PHP_URL_PATH) ?: '', PATHINFO_EXTENSION));
		if (0 === strpos($content_type, 'text/html') && ! in_array($extension, array('html', 'htm', ''), true)) {
			wp_delete_file($upload['file']);
			return new WP_Error(
				'import_file_error',
				sprintf(
					/* Translators: %s is the requested URL. */
					__('Remote server returned a web page instead of the file for %s (bot protection or a moved file?)', 'animation-addons-for-elementor'),
					$url
				)
			);
		}

		$max_size = (int) $this->max_attachment_size();
		if (! empty($max_size) && $filesize > $max_size) {
			wp_delete_file($upload['file']);
			/* Translators: %s is for max_size. */
			$message = sprintf(__('Remote file is too large, limit is %s', 'animation-addons-for-elementor'), size_format($max_size));
			return new WP_Error('import_file_error', $message);
		}

		if (! $this->clean_image($upload['file'], (string) $type['type'])) {
			wp_delete_file($upload['file']);
			return new WP_Error('import_file_error', __('The downloaded file is not a valid image.', 'animation-addons-for-elementor'));
		}

		return $upload;
	}

	/**
	 * Look inside a downloaded image: the name alone proves nothing.
	 *
	 * @param string $file Absolute path.
	 * @param string $mime Type that belongs to the file extension.
	 * @return bool False when the file must not be kept.
	 */
	private function clean_image($file, $mime)
	{
		if ('image/svg+xml' === $mime) {
			// An SVG can hold scripts. Without Elementor's sanitizer it is refused.
			$sanitizer = '\Elementor\Core\Utils\Svg\Svg_Sanitizer';

			return class_exists($sanitizer) && (new $sanitizer())->sanitize_file($file);
		}

		return 0 !== strpos($mime, 'image/') || false !== wp_get_image_mime($file);
	}

	protected function post_process()
	{
		// Time to tackle any left-over bits

		if (! empty($this->requires_remapping['post'])) {
			Helpers::set_import_state( esc_html__('Processing Posts', 'animation-addons-for-elementor'));
			$this->post_process_posts($this->requires_remapping['post']);
		}
		if (! empty($this->requires_remapping['comment'])) {
			Helpers::set_import_state( esc_html__('Processing Comments', 'animation-addons-for-elementor'));
			$this->post_process_comments($this->requires_remapping['comment']);
		}
		if (! empty($this->requires_remapping['term'])) {
			Helpers::set_import_state( esc_html__('Processing Terms', 'animation-addons-for-elementor'));
			$this->post_process_terms($this->requires_remapping['term']);
		}
	}

	protected function post_process_posts($todo)
	{
		foreach ($todo as $post_id => $_) {

			$data = array();

			$parent_id = get_post_meta($post_id, '_wxr_import_parent', true);
			if (! empty($parent_id)) {
				// Have we imported the parent now?
				if (isset($this->mapping['post'][$parent_id])) {
					$data['post_parent'] = $this->mapping['post'][$parent_id];
				}
			}

			$author_slug = get_post_meta($post_id, '_wxr_import_user_slug', true);
			if (! empty($author_slug)) {
				// Have we imported the user now?
				if (isset($this->mapping['user_slug'][$author_slug])) {
					$data['post_author'] = $this->mapping['user_slug'][$author_slug];
				}
			}

			$has_attachments = get_post_meta($post_id, '_wxr_import_has_attachment_refs', true);
			if (! empty($has_attachments)) {
				// The post can be gone by the time post-processing runs (deleted
				// mid-import, or a resumed import over a rolled-back batch), which
				// would leave $content null and hand null to str_replace().
				$post    = get_post($post_id);
				$content = $post instanceof \WP_Post ? (string) $post->post_content : '';

				if ('' !== $content) {
					// Replace all the URLs we've got
					$new_content = str_replace(array_keys($this->url_remap), $this->url_remap, $content);
					if ($new_content !== $content) {
						$data['post_content'] = $new_content;
					}
				}
			}

			if (get_post_type($post_id) === 'nav_menu_item') {
				$this->post_process_menu_item($post_id);
			}

			// Do we have updates to make?
			if (empty($data)) {
				$this->logger->debug(sprintf(
					/* Translators: %d is for post_id. */
					__('Post %d was marked for post-processing, but none was required.', 'animation-addons-for-elementor'),
					$post_id
				));
				continue;
			}

			// Run the update
			$data['ID'] = $post_id;
			$result = wp_update_post($data, true);
			if (is_wp_error($result)) {
				$this->logger->warning(sprintf(
					/* Translators: %1$s is the post title, %2$d is the post ID. */
					__('Could not update "%1$s" (post #%2$d) with mapped data.', 'animation-addons-for-elementor'),
					get_the_title($post_id),
					$post_id
				));
				$this->logger->debug($result->get_error_message());
				continue;
			}

			// Clear out our temporary meta keys
			delete_post_meta($post_id, '_wxr_import_parent');
			delete_post_meta($post_id, '_wxr_import_user_slug');
			delete_post_meta($post_id, '_wxr_import_has_attachment_refs');
		}
	}

	protected function post_process_menu_item($post_id)
	{
		$menu_object_id = get_post_meta($post_id, '_wxr_import_menu_item', true);
		if (empty($menu_object_id)) {
			// No processing needed!
			return;
		}

		$menu_item_type = get_post_meta($post_id, '_menu_item_type', true);
		switch ($menu_item_type) {
			case 'taxonomy':
				if (isset($this->mapping['term_id'][$menu_object_id])) {
					$menu_object = $this->mapping['term_id'][$menu_object_id];
				}
				break;

			case 'post_type':
				if (isset($this->mapping['post'][$menu_object_id])) {
					$menu_object = $this->mapping['post'][$menu_object_id];
				}
				break;

			default:
				// Cannot handle this.
				return;
		}

		if (! empty($menu_object)) {
			update_post_meta($post_id, '_menu_item_object_id', wp_slash($menu_object));
		} else {

			$this->logger->warning(sprintf(
				/* Translators: %1$s is the post title, %2$d is the post ID. */
				__('Could not find the menu object for "%1$s" (post #%2$d).', 'animation-addons-for-elementor'),
				get_the_title($post_id),
				$post_id
			));

			$this->logger->debug(sprintf(
				/* Translators: %1$d is the post ID, %2$d is the object ID, and %3$s is the menu item type. */
				__('Post %1$d was imported with object "%2$d" of type "%3$s", but could not be found.', 'animation-addons-for-elementor'),
				$post_id,
				$menu_object_id,
				$menu_item_type
			));
		}

		delete_post_meta($post_id, '_wxr_import_menu_item');
	}


	protected function post_process_comments($todo)
	{
		foreach ($todo as $comment_id => $_) {
			$data = array();

			$parent_id = get_comment_meta($comment_id, '_wxr_import_parent', true);
			if (! empty($parent_id)) {
				// Have we imported the parent now?
				if (isset($this->mapping['comment'][$parent_id])) {
					$data['comment_parent'] = $this->mapping['comment'][$parent_id];
				} else {
					$this->logger->warning(sprintf(
						/* Translators: %1$d is the comment ID. */
						__('Could not find the comment parent for comment #%1$d.', 'animation-addons-for-elementor'),
						$comment_id
					));

					$this->logger->debug(sprintf(
						/* Translators: %1$d is the comment ID, %2$d is the parent comment ID. */
						__('Comment %1$d was imported with parent %2$d, but could not be found.', 'animation-addons-for-elementor'),
						$comment_id,
						$parent_id
					));
				}
			}

			$author_id = get_comment_meta($comment_id, '_wxr_import_user', true);
			if (! empty($author_id)) {
				// Have we imported the user now?
				if (isset($this->mapping['user'][$author_id])) {
					$data['user_id'] = $this->mapping['user'][$author_id];
				} else {
					$this->logger->warning(sprintf(
						/* Translators: %1$d is the comment ID. */
						__('Could not find the author for comment #%1$d.', 'animation-addons-for-elementor'),
						$comment_id
					));

					$this->logger->debug(sprintf(
						/* Translators: %1$d is the comment ID, %2$d is the author ID. */
						__('Comment %1$d was imported with author %2$d, but could not be found.', 'animation-addons-for-elementor'),
						$comment_id,
						$author_id
					));
				}
			}

			// Do we have updates to make?
			if (empty($data)) {
				continue;
			}

			// Run the update
			$data['comment_ID'] = $comment_id;
			$result = wp_update_comment(wp_slash($data));
			if (empty($result)) {
				$this->logger->warning(sprintf(
					/* Translators: %1$d is the comment ID. */
					__('Could not update comment #%1$d with mapped data.', 'animation-addons-for-elementor'),
					$comment_id
				));
				continue;
			}

			// Clear out our temporary meta keys
			delete_comment_meta($comment_id, '_wxr_import_parent');
			delete_comment_meta($comment_id, '_wxr_import_user');
		}
	}


	/**
	 * There is no explicit 'top' or 'root' for a hierarchy of WordPress terms
	 * Terms without a parent, or parent=0 are either unconnected (orphans)
	 * or top-level siblings without an explicit root parent
	 * An unconnected term (orphan) should have a null parent_slug
	 * Top-level siblings without an explicit root parent, shall be identified
	 * with the parent_slug: top
	 * [we'll map parent_slug: top into parent 0]
	 *
	 * @param array $terms_to_be_remapped The terms to be remapped.
	 */
	protected function post_process_terms($terms_to_be_remapped)
	{
		$this->mapping['term_slug']['top'] = 0;
		// The term_id and term_taxonomy are passed-in with $this->requires_remapping['term'].
		foreach ($terms_to_be_remapped as $termid => $term_taxonomy) {
			// Basic check.
			if (empty($termid) || ! is_numeric($termid)) {
				$this->logger->warning(sprintf(
					/* Translators: %1$s is the faulty term ID. */
					__('Faulty term ID provided in terms-to-be-remapped array: %1$s.', 'animation-addons-for-elementor'),
					$termid
				));
				continue;
			}
			// This cast to integer may be unnecessary.
			$term_id = (int) $termid;

			if (empty($term_taxonomy)) {
				continue;
			}

			$parent_slug = get_term_meta($term_id, '_wxr_import_parent', true);

			if (empty($parent_slug)) {
				continue;
			}

			if (! isset($this->mapping['term_slug'][$parent_slug]) || ! is_numeric($this->mapping['term_slug'][$parent_slug])) {

				continue;
			}

			$mapped_parent = (int) $this->mapping['term_slug'][$parent_slug];

			$termattributes = get_term_by('id', $term_id, $term_taxonomy, ARRAY_A);
			// Note: the default OBJECT return results in a reserved-word clash with 'parent' [$termattributes->parent], so instead return an associative array.

			if (empty($termattributes)) {
				continue;
			}
			// Check if the correct parent id is already correctly mapped.
			if (isset($termattributes['parent']) &&  $termattributes['parent'] == $mapped_parent) {
				// Clear out our temporary meta key.
				delete_term_meta($term_id, '_wxr_import_parent');
				continue;
			}

			// Otherwise set the mapped parent and update the term.
			$termattributes['parent'] = $mapped_parent;

			$result = wp_update_term($term_id, $termattributes['taxonomy'], $termattributes);

			if (is_wp_error($result)) {
				$this->logger->debug($result->get_error_message());
				continue;
			}
			// Clear out our temporary meta key.
			delete_term_meta($term_id, '_wxr_import_parent');
		}
	}


	/**
	 * Use stored mapping information to update old attachment URLs
	 */
	protected function replace_attachment_urls_in_content()
	{
		global $wpdb;

		// Ensure we replace the longest URLs first
		uksort($this->url_remap, array($this, 'cmpr_strlen'));

		foreach ($this->url_remap as $from_url => $to_url) {
			// Remap URLs in post_content
			// Bulk one-time import write; object caching does not apply to a direct UPDATE.
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.NotPrepared
			$result_content = $wpdb->query(
				$wpdb->prepare(
					"UPDATE {$wpdb->posts} SET post_content = REPLACE(post_content, %s, %s) WHERE post_content LIKE %s",
					$from_url,
					$to_url,
					'%' . $wpdb->esc_like($from_url) . '%'
				)
			);


			// Remap enclosure URLs in postmeta
			// Bulk one-time import write; object caching does not apply to a direct UPDATE.
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.NotPrepared
			$result_meta = $wpdb->query(
				$wpdb->prepare(
					"UPDATE {$wpdb->postmeta} SET meta_value = REPLACE(meta_value, %s, %s) WHERE meta_key = %s AND meta_value LIKE %s",
					$from_url,
					$to_url,
					'enclosure',
					'%' . $wpdb->esc_like($from_url) . '%'
				)
			);
		}
	}



	/**
	 * Update _thumbnail_id meta to new, imported attachment IDs
	 */
	function remap_featured_images()
	{
	
		if (empty($this->featured_images)) {
			return;
		}

		Helpers::set_import_state( esc_html__('Starting remapping of featured images', 'animation-addons-for-elementor'));
		// Cycle through posts that have a featured image.
		foreach ($this->featured_images as $post_id => $value) {
			if (isset($this->mapping['post'][$value])) {
				$new_id = $this->mapping['post'][$value];

				// Only update if there's a difference.
				if ($new_id !== $value) {

					update_post_meta($post_id, '_thumbnail_id', $new_id);
				}
			}
		}
	}

	/**
	 * Decide if the given meta key maps to information we will want to import
	 *
	 * @param string $key The meta key to check
	 * @return string|bool The key if we do want to import, false if not
	 */
	public function is_valid_meta_key($key)
	{
		// skip attachment metadata since we'll regenerate it from scratch
		// skip _edit_lock as not relevant for import
		if (in_array($key, array('_wp_attached_file', '_wp_attachment_metadata', '_edit_lock'))) {
			return false;
		}

		return $key;
	}

	/**
	 * Decide what the maximum file size for downloaded attachments is.
	 * Default is 0 (unlimited), can be filtered via import_attachment_size_limit
	 *
	 * @return int Maximum attachment file size to import
	 */
	protected function max_attachment_size()
	{
		return apply_filters('import_attachment_size_limit', 0);  // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound
	}

	/**
	 * Added to http_request_timeout filter to force timeout at 60 seconds during import
	 *
	 * @param int $val Time in seconds.
	 * @access protected
	 * @return int 60
	 */
	function bump_request_timeout($val)
	{
		return 60;
	}

	// return the difference in length between two strings
	function cmpr_strlen($a, $b)
	{
		return strlen($b) - strlen($a);
	}

	/**
	 * Prefill existing post data.
	 *
	 * This preloads all GUIDs into memory, allowing us to avoid hitting the
	 * database when we need to check for existence. With larger imports, this
	 * becomes prohibitively slow to perform SELECT queries on each.
	 *
	 * By preloading all this data into memory, it's a constant-time lookup in
	 * PHP instead. However, this does use a lot more memory, so for sites doing
	 * small imports onto a large site, it may be a better tradeoff to use
	 * on-the-fly checking instead.
	 */
	protected function prefill_existing_posts()
	{
		global $wpdb;

		// Using prepare() with a fixed query to prevent PHPCS warnings.
		$query = $wpdb->prepare("SELECT ID, guid FROM {$wpdb->posts} WHERE post_type != %s", ''); // Empty condition just for compliance.

		// One-time import dedup prefill; results held in memory, object caching does not apply.
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.NotPrepared
		$posts = $wpdb->get_results($query);

		foreach ($posts as $item) {
			$this->exists['post'][$item->guid] = $item->ID;
		}
	}

	/**
	 * Does the post exist?
	 *
	 * @param array $data Post data to check against.
	 * @return int|bool Existing post ID if it exists, false otherwise.
	 */
	protected function post_exists($data)
	{
		// Constant-time lookup if we prefilled
		$exists_key = $data['guid'];

		if ($this->options['prefill_existing_posts']) {
			// fix for custom post types. The guids in the prefilled section are escaped, so these ones should be as well.
			$exists_key = htmlentities($exists_key);
			return isset($this->exists['post'][$exists_key]) ? $this->exists['post'][$exists_key] : false;
		}

		// No prefilling, but might have already handled it
		if (isset($this->exists['post'][$exists_key])) {
			return $this->exists['post'][$exists_key];
		}

		// Still nothing, try post_exists, and cache it
		$exists = post_exists($data['post_title'], $data['post_content'], $data['post_date']);
		$this->exists['post'][$exists_key] = $exists;

		return $exists;
	}

	/**
	 * Mark the post as existing.
	 *
	 * @param array $data Post data to mark as existing.
	 * @param int $post_id Post ID.
	 */
	protected function mark_post_exists($data, $post_id)
	{
		$exists_key = $data['guid'];
		$this->exists['post'][$exists_key] = $post_id;
	}

	/**
	 * Prefill existing comment data.
	 *
	 * @see self::prefill_existing_posts() for justification of why this exists.
	 */
	protected function prefill_existing_comments()
	{
		global $wpdb;
		Helpers::set_import_state( esc_html__('Comment checking', 'animation-addons-for-elementor'));
		// One-time import dedup prefill; results held in memory, object caching does not apply.
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.NotPrepared
		$posts = $wpdb->get_results("SELECT comment_ID, comment_author, comment_date FROM {$wpdb->comments}");

		foreach ($posts as $item) {
			$exists_key = sha1($item->comment_author . ':' . $item->comment_date);
			$this->exists['comment'][$exists_key] = $item->comment_ID;
		}
	}

	/**
	 * Does the comment exist?
	 *
	 * @param array $data Comment data to check against.
	 * @return int|bool Existing comment ID if it exists, false otherwise.
	 */
	protected function comment_exists($data)
	{
		$exists_key = sha1($data['comment_author'] . ':' . $data['comment_date']);

		// Constant-time lookup if we prefilled
		if ($this->options['prefill_existing_comments']) {
			return isset($this->exists['comment'][$exists_key]) ? $this->exists['comment'][$exists_key] : false;
		}

		// No prefilling, but might have already handled it
		if (isset($this->exists['comment'][$exists_key])) {
			return $this->exists['comment'][$exists_key];
		}

		// Still nothing, try comment_exists, and cache it
		$exists = comment_exists($data['comment_author'], $data['comment_date']);
		$this->exists['comment'][$exists_key] = $exists;

		return $exists;
	}

	/**
	 * Mark the comment as existing.
	 *
	 * @param array $data Comment data to mark as existing.
	 * @param int $comment_id Comment ID.
	 */
	protected function mark_comment_exists($data, $comment_id)
	{
		$exists_key = sha1($data['comment_author'] . ':' . $data['comment_date']);
		$this->exists['comment'][$exists_key] = $comment_id;
	}

	/**
	 * Prefill existing term data.
	 *
	 * @see self::prefill_existing_posts() for justification of why this exists.
	 */
	protected function prefill_existing_terms()
	{
		global $wpdb;

		// Since there are no user inputs, we don't need `prepare()`
		$query = "SELECT t.term_id, tt.taxonomy, t.slug 
				  FROM {$wpdb->terms} AS t 
				  JOIN {$wpdb->term_taxonomy} AS tt ON t.term_id = tt.term_id";

		// One-time import dedup prefill; results held in memory, object caching does not apply.
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.NotPrepared
		$terms = $wpdb->get_results($query);
		foreach ($terms as $item) {
			$exists_key = sha1($item->taxonomy . ':' . $item->slug);
			$this->exists['term'][$exists_key] = $item->term_id;
		}
	}


	/**
	 * Does the term exist?
	 *
	 * @param array $data Term data to check against.
	 * @return int|bool Existing term ID if it exists, false otherwise.
	 */
	protected function term_exists($data)
	{
		$exists_key = sha1($data['taxonomy'] . ':' . $data['slug']);

		// Constant-time lookup if we prefilled
		if ($this->options['prefill_existing_terms']) {
			return isset($this->exists['term'][$exists_key]) ? $this->exists['term'][$exists_key] : false;
		}

		// No prefilling, but might have already handled it
		if (isset($this->exists['term'][$exists_key])) {
			return $this->exists['term'][$exists_key];
		}

		// Still nothing, try comment_exists, and cache it
		$exists = term_exists($data['slug'], $data['taxonomy']);
		if (is_array($exists)) {
			$exists = $exists['term_id'];
		}

		$this->exists['term'][$exists_key] = $exists;

		return $exists;
	}

	/**
	 * Mark the term as existing.
	 *
	 * @param array $data Term data to mark as existing.
	 * @param int $term_id Term ID.
	 */
	protected function mark_term_exists($data, $term_id)
	{
		$exists_key = sha1($data['taxonomy'] . ':' . $data['slug']);
		$this->exists['term'][$exists_key] = $term_id;
	}
}
