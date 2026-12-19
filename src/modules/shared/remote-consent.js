/**
 * Save the administrator's answer to "may this site load X from our servers?".
 *
 * `remote` is what Remote_Consent::for_js() printed (inc/Remote_Consent.php).
 * It is updated in place, so every screen that reads it sees the new answer.
 * Resolves to the saved answer; rejects when it could not be saved.
 */
export function postRemoteConsent(remote, allowed) {
  return fetch(remote?.url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-WP-Nonce": remote?.nonce },
    body: JSON.stringify({ service: remote?.service, allowed }),
  })
    .then((res) => {
      if (!res.ok) {
        throw new Error(`remote-consent responded ${res.status}`);
      }
      return res.json();
    })
    .then((data) => {
      remote.allowed = !!data?.allowed;
      return remote.allowed;
    });
}
