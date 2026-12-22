<?php
/**
 * MailChimp api
 */

namespace Wealcoder\AnimationAddons\Widgets\Mailchimp;

use Wealcoder\AnimationAddons\Nonce;
defined('ABSPATH') || die();

class Mailchimp_Api {

    /** Core HTTP helper (uses Basic auth + keeps raw body for debugging) */
    private static function request($method, $url, $api_key, $body = null, $timeout = 45) {
        $args = [
            'method'  => $method,
            'timeout' => $timeout,
            'headers' => [
                // Mailchimp recommends Basic (or Bearer). Basic is simplest for API keys.
                'Authorization' => 'Basic ' . base64_encode('anystring:' . $api_key),
                'Content-Type'  => 'application/json; charset=utf-8',
                'Accept'        => 'application/json',
            ],
        ];

        if ($body !== null) {
            $args['body'] = wp_json_encode($body);
        }

        $args['redirection'] = 0; // Prevent redirect-based scheme bypass (e.g. → http://169.254.169.254)
        $resp = wp_safe_remote_request($url, $args);
        if (is_wp_error($resp)) {
            return ['http_code' => 0, 'body' => ['title' => __('Unable to connect to the subscription service.', 'animation-addons-for-elementor')], 'raw' => null];
        }
        $code = wp_remote_retrieve_response_code($resp);
        $raw  = wp_remote_retrieve_body($resp);
        $json = json_decode($raw, true) ?: [];

        return ['http_code' => $code, 'body' => $json, 'raw' => $raw];
    }

    /** Extract DC ("usX") from API key */
    private static function dc_from_key($api_key) {
        $parts = explode('-', (string) $api_key);
        $dc = $parts[1] ?? null;
        // Mailchimp DCs follow the pattern: us1, us20, eu1, etc.
        // Block anything else to prevent host injection (SSRF).
        if ( $dc && preg_match( '/^[a-z]{2,3}\d{1,2}$/', $dc ) ) {
            return $dc;
        }
        return null;
    }

    /** Keep only merge tags that exist in the audience */
    private static function filter_merge_fields(array $input, array $allowed_tags) {
        $clean = [];
        foreach ($allowed_tags as $tag) {
            if (isset($input[$tag])) {
                $clean[$tag] = is_string($input[$tag]) ? trim((string)$input[$tag]) : $input[$tag];
            }
        }
        return $clean;
    }

    /** Make sure an array encodes to JSON object ({}) instead of [] when empty */
    private static function as_json_object(array $arr) {
        return $arr ? (object) $arr : new \stdClass();
    }

    /** Pretty-print Mailchimp field-level errors */
    private static function pretty_mailchimp_error(array $body): string {
        if (!empty($body['errors']) && is_array($body['errors'])) {
            $lines = [];
            foreach ($body['errors'] as $e) {
                $f = isset($e['field']) ? (string)$e['field'] : '';
                $m = isset($e['message']) ? (string)$e['message'] : '';
                $lines[] = trim(($f ? "{$f}: " : '') . $m);
            }
            return implode(' | ', $lines);
        }
        return (string)($body['detail'] ?? $body['title'] ?? __('Mailchimp error', 'animation-addons-for-elementor'));
    }

    /** Normalize + validate email (returns lowercased email or WP_Error) */
    private static function normalize_and_validate_email($raw) {
        $email = sanitize_email((string)$raw);
        if (!$email || !is_email($email)) {
            return new \WP_Error('invalid_email', __('Please provide a valid email address.', 'animation-addons-for-elementor'), [
                'raw'       => $raw,
                'sanitized' => $email,
            ]);
        }
        return strtolower($email);
    }

    /**
     * Add/Update a subscriber (idempotent)
     */
    public static function insert_subscriber_to_mailchimp($submitted_data) {

        // 0) Basic nonce check
        $nonce = isset($_REQUEST['nonce']) ? sanitize_text_field(wp_unslash($_REQUEST['nonce'])) : '';

        if (!isset($_REQUEST['nonce']) || !wp_verify_nonce( $nonce, Nonce::action_for( $nonce, Nonce::FRONTEND ) )) {
            wp_send_json_error('Invalid nonce');
        }

        // The front-end nonce is printed on every public page, so it proves
        // nothing about the sender. Without a limit one client can fill the
        // site owner's audience with addresses at network speed. Ten per
        // visitor per ten minutes leaves room for a typo and a retry.
        if ( function_exists( 'aaeaddon_public_rate_limited' ) && aaeaddon_public_rate_limited( 'mailchimp-subscribe', 10, 10 * MINUTE_IN_SECONDS ) ) {
            return ['status' => 0, 'msg' => esc_html__('Too many attempts. Please wait a moment and try again.', 'animation-addons-for-elementor')];
        }

        // 1) Retrieve API key securely on the server side
        $api_key         = '';
        $post_id         = ! empty( $_POST['postId'] ) ? absint( $_POST['postId'] ) : 0;
        $widget_id       = ! empty( $_POST['widgetId'] ) ? sanitize_text_field( wp_unslash( $_POST['widgetId'] ) ) : '';
        $widget_settings = [];

        // Only a published document is read: a draft or private post can hold
        // a widget a contributor configured but nobody published.
        if ( $post_id && $widget_id && 'publish' === get_post_status( $post_id ) && function_exists( 'aaeaddon_get_widget_settings' ) ) {
            $widget_settings = aaeaddon_get_widget_settings( $post_id, $widget_id );
            if ( ! empty( $widget_settings['mailchimp_api'] ) ) {
                $api_key = trim( (string) $widget_settings['mailchimp_api'] );
            }
        }

        // Fallback to global option if not set in widget settings
        if ( empty( $api_key ) ) {
            $global_api = get_option( 'aaeaddon_mailchimp_api', '' );
            if ( ! empty( $global_api ) ) {
                $api_key = trim( (string) $global_api );
            }
        }

        // The SAVED widget decides which audience, whether double opt-in is
        // on, and which tags apply. Those used to be read from the request
        // first, which let a visitor subscribe any address to ANY list in the
        // owner's account, switch the confirmation email off, and attach
        // arbitrary tags. There used to be a fallback to the posted values
        // when the request named no saved widget (a page built before the
        // widget printed its ids), but that fallback was the same hole: drop
        // the ids and the request again picked list, opt-in and tags for the
        // site-wide API key. It is gone -- a request must name a saved widget
        // on a published document, and an old cached page has to be
        // re-rendered (re-saved / cache cleared) to print the ids.
        $from_widget = $post_id && $widget_id && ! empty( $widget_settings );
        if ( ! $from_widget ) {
            return ['status' => 0, 'msg' => esc_html__('This form could not be submitted. Please reload the page and try again.', 'animation-addons-for-elementor')];
        }

        $list_id  = trim( (string) ( $widget_settings['mailchimp_lists'] ?? '' ) );
        $double   = 'yes' === ( $widget_settings['enable_double_opt_in'] ?? '' );
        $tags_raw = (string) ( $widget_settings['mailchimp_list_tags'] ?? '' );

        if ( ! $api_key || ! $list_id ) {
            return ['status' => 0, 'msg' => esc_html__('Missing API key or List ID.', 'animation-addons-for-elementor')];
        }

        // The list id goes into the API URL path; Mailchimp ids are alphanumeric.
        if ( ! preg_match( '/^[a-z0-9]+$/i', $list_id ) ) {
            return ['status' => 0, 'msg' => esc_html__('Invalid List ID.', 'animation-addons-for-elementor')];
        }

        $dc = self::dc_from_key($api_key);
        if (!$dc) {
            return ['status' => 0, 'msg' => esc_html__('Invalid API key.', 'animation-addons-for-elementor')];
        }

        // 2) Email: sanitize, validate, lowercase + hash
        $email_lc_or_error = self::normalize_and_validate_email($submitted_data['email'] ?? '');
        if (is_wp_error($email_lc_or_error)) {          
            return ['status' => 0, 'msg' => esc_html__('Please provide a valid email address.', 'animation-addons-for-elementor')];
        }
        $email           = $email_lc_or_error;
        $subscriber_hash = md5($email); // Mailchimp requires md5(lowercase email)

        // 3) Optional tags (array of strings)
        $tags = [];
        if ( '' !== trim( $tags_raw ) ) {
            $tags = array_filter( array_map( 'trim', preg_split( '/\s*,\s*/', sanitize_text_field( $tags_raw ) ) ) );
        }

        // 4) Build merge_fields safely
        // Read allowed merge tags from API so we never send invalid keys
        $merge_fields_allowed = self::get_merge_tags($api_key, $list_id); // ['FNAME','LNAME','PHONE',...]
        $default_merge        = [
            'FNAME' => isset($submitted_data['fname']) ? trim((string)$submitted_data['fname']) : '',
            'LNAME' => isset($submitted_data['lname']) ? trim((string)$submitted_data['lname']) : '',
            'PHONE' => isset($submitted_data['phone']) ? trim((string)$submitted_data['phone']) : '',
        ];

        $candidate_merge = $default_merge;

        // If user enabled advanced mapping, only copy keys that are valid merge tags
        if (isset($submitted_data['advanced-mailchimp'])) {
            $candidate_merge = self::filter_merge_fields($submitted_data, $merge_fields_allowed);
             
        }
      
        // Ensure JSON object for merge_fields ({} when empty)
        $merge_fields_obj = self::as_json_object(
            self::filter_merge_fields($candidate_merge, $merge_fields_allowed)
        );

        $payload = [
            'email_address' => $email,                          // correct key
            'status_if_new' => $double ? 'pending' : 'subscribed',
            'status'        => $double ? 'pending' : 'subscribed',
            'merge_fields'  => $merge_fields_obj,               // must be object
        ];

        // 5) PUT add-or-update
        $member_url = "https://{$dc}.api.mailchimp.com/3.0/lists/{$list_id}/members/{$subscriber_hash}";
        $res = self::request('PUT', $member_url, $api_key, $payload);    
	
        // 6) If tags requested, apply via the dedicated endpoint (reliable for both new & existing)
        if (!empty($tags) && $res['http_code'] >= 200 && $res['http_code'] < 300) {
            $tag_ops = array_map(fn($t) => ['name' => $t, 'status' => 'active'], $tags);
            $tags_url = "https://{$dc}.api.mailchimp.com/3.0/lists/{$list_id}/members/{$subscriber_hash}/tags";
            self::request('POST', $tags_url, $api_key, ['tags' => $tag_ops]);
        }

        // 7) Normalize response
        if ($res['http_code'] >= 400) {
            $msg = self::pretty_mailchimp_error($res['body']);
            return ['status' => 0, 'msg' => sanitize_text_field($msg)];
        }

        $member_status = $res['body']['status'] ?? '';
        if ($member_status === 'pending') {
            return ['status' => 'confirmation_message', 'msg' => esc_html__('Confirm your subscription from your email.', 'animation-addons-for-elementor')];
        }
        return ['status' => 'success_message', 'msg' => esc_html__('Your subscription updated.', 'animation-addons-for-elementor')];
    }

    /** Get audience lists (unchanged but use GET helper) */
    public static function get_mailchimp_lists($api = null) {
        $dc = self::dc_from_key($api);
        if (!$dc) return 0;

        $url = "https://{$dc}.api.mailchimp.com/3.0/lists";
        $res = self::request('GET', $url, $api);
        if ($res['http_code'] >= 200 && !empty($res['body']['lists'])) {
            $options = [];
            foreach ($res['body']['lists'] as $item) {
                // preserve Elementor control ordering
                $options[sanitize_text_field($item['id'] ?? '')] = sanitize_text_field($item['name'] ?? '');
            }
            return $options;
        }
        return [];
    }

    /** Fetch merge tags (returns list of tag strings like ['FNAME','LNAME']) */
    public static function get_merge_tags($api, $list_id) {
        $dc = self::dc_from_key($api);
        if (!$dc) return [];

        $url = "https://{$dc}.api.mailchimp.com/3.0/lists/".trim($list_id)."/merge-fields?count=100";
        $res = self::request('GET', $url, $api);
        if ($res['http_code'] >= 200 && !empty($res['body']['merge_fields'])) {
            return array_values(array_map(fn($mf) => sanitize_text_field($mf['tag'] ?? ''), $res['body']['merge_fields']));
        }
        return ['FNAME','LNAME','PHONE']; // sensible fallbacks
    }

    /** Back-compat alias (kept for your existing UI) */
    public static function get_form_fields($api = null, $list_id = null) {
        $dc = self::dc_from_key($api);
        if (!$dc) return [];
        $url = "https://{$dc}.api.mailchimp.com/3.0/lists/".trim($list_id)."/merge-fields?count=30";
        $res = self::request('GET', $url, $api);
        if ($res['http_code'] >= 200 && !empty($res['body']['merge_fields']) && is_array($res['body']['merge_fields'])) {
            $fields = self::sanitize_deep($res['body']['merge_fields']);
            update_option('aaeaddon_mailchimp_form_field', $fields);
            return $fields;
        }
        return [];
    }

    /**
     * Recursively sanitize array keys and values from an API response.
     *
     * @param mixed $value Decoded response value.
     * @param int   $depth Current nesting depth.
     * @return mixed
     */
    private static function sanitize_deep($value, $depth = 0) {
        if (is_array($value)) {
            if ($depth >= 16) {
                return [];
            }
            $clean = [];
            foreach ($value as $key => $item) {
                if (!is_int($key)) {
                    $key = sanitize_text_field((string) $key);
                    if ('' === $key) {
                        continue;
                    }
                }
                $cleaned = self::sanitize_deep($item, $depth + 1);
                if (null === $cleaned && null !== $item) {
                    continue;
                }
                $clean[$key] = $cleaned;
            }
            return $clean;
        }
        if (is_string($value)) {
            return sanitize_text_field($value);
        }
        if (is_int($value) || is_float($value) || is_bool($value) || null === $value) {
            return $value;
        }
        return null;
    }
}
