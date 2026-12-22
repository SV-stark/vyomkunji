# eMudhra emBridge (`localhost.emudhra.com:26769`) Integration Notes

## Observed Endpoints & Envelope
Public security research (including CVE-2026-125659 disclosures and community Linux troubleshooting notes) and local `emBridge` service logs document that eMudhra's `emBridge` local service listens on:

- `https://localhost.emudhra.com:26769/DSC/ListToken` (POST)
- `https://localhost.emudhra.com:26769/DSC/ListCertificate` (POST)
- `https://localhost.emudhra.com:26769/DSC/PKCSSign` (POST)

Some portal integrations wrap requests to these endpoints in a JSON envelope of the form:

```json
{
  "encryptedRequest": "<ciphertext>",
  "encryptionKeyId": "<key-id>"
}
```

## Clean-Room Boundary & Current Behavior
- The mapping from `encryptionKeyId` to the symmetric AES key is stored in an internal dictionary inside `emBridge`'s closed-source binary (`emBridge.exe`, which is obfuscated).
- Under VyomKunji's clean-room policy, VyomKunji does **not** extract, bundle, or reverse-engineer proprietary keys from `emBridge`.
- When `interceptor-main.js` intercepts a request to `https://localhost.emudhra.com:26769/DSC/...`:
  - Health checks (`/check`, `/status`, `/isalive`, `/version`) are answered locally.
  - Certificate- and token-list queries (`/DSC/ListToken`, `/DSC/ListCertificate`, `/GetCertificates`, etc.) are routed to `listTokens`.
  - Unencrypted signing requests (`/DSC/PKCSSign`, etc.) are routed to `sign`.
  - Requests carrying `{ "encryptedRequest": ..., "encryptionKeyId": ... }` are tagged in the extension trace as `encrypted-embridge-envelope` and return HTTP `422` with `errorCode: "ENCRYPTED_EMBRIDGE_ENVELOPE"` and the `encryptionKeyId`, instead of silently forwarding an empty payload to the hardware token.
