# Trumi OTP API

Use this OpenAPI 3.0.3 specification to integrate one-time passwords (OTPs) into a server application. Trumi supports email, SMS, and WhatsApp, depending on your account settings.

**Release candidate 0.1.0-rc.4** · [YAML](trumi-otp.yaml) · [JSON](trumi-otp.json)

Import either file into an OpenAPI client. Both describe the same API. Published versions will be available under [Releases](https://github.com/TrumiCPaas/trumi-openapi/releases).

## Verify a code

All five endpoints use `POST`. The first three accept JSON with `Content-Type: application/json`. Send a zero-byte body when resending or cancelling a challenge.

| Path | Request | What to check |
| --- | --- | --- |
| `/v1/challenges/send` | Channel, destination, and purpose | A 201 response identifies the challenge. Save `challengeId`, `expiresAt`, and `appliedTtlSec`. Confirm delivery separately. |
| `/v1/challenges/verify` | `challengeId` and `code` as strings, preserving leading zeros | A 200 response may indicate a previously verified challenge without a new assertion. An incorrect code may consume an attempt. |
| `/v1/challenges/validate-assertion` | `assertionToken` | Require `valid: true` and `status: verified`. Check the challenge, purpose, tenant, and API client against your server session before granting access. The assertion expires once more than 300 seconds have elapsed since verification. |
| `/v1/challenges/{id}/resend` | ID of a pending challenge, when the user requests another code | Observe the cooldown. After a 200 response, update the expiration time. The original challenge determines test mode. |
| `/v1/challenges/{id}/cancel` | ID of a challenge in the `PENDING` or `FAILED` state | Expect a 200 response with status `CANCELLED`. |

## Sign requests on your server

The specification uses `https://api.example.invalid` as a placeholder. Set the API origin authorized for your account. Importing the specification gives your client the header definitions. Configure HMAC signing separately on your server. For Node.js, see the [Trumi SDK](https://github.com/TrumiCPaas/trumi-node).

1. Serialize the request body once as UTF-8. Compute the SHA-256 digest of the exact bytes you will send and encode it as lowercase hexadecimal. Hash zero bytes for resend and cancel.
2. Join four lines with LF (`\n`) and omit the trailing newline. In order, use `POST`, the exact path with any ID filled in and the origin omitted, the Unix timestamp in seconds, and the body digest.
3. Sign these lines with your secret using HMAC-SHA256. Set `X-Signature` to `sha256=` followed by the lowercase hexadecimal signature. Include `X-API-Key` and the same timestamp in `X-Timestamp`. The maximum clock skew is 300 seconds.

### Check a signature offline

The [five signing vectors](vectors.json) use a synthetic key and a fixed timestamp. The sample purpose `inicio de sesión` includes an accented character to check that your client signs the exact UTF-8 bytes. Keep the sample data unchanged when reproducing the signatures. Never send the vectors to a live service.

Save this example in a CommonJS file at the repository root and run it with Node.js. It checks the first signature without sending a request or printing credentials.

```js
const assert = require('node:assert/strict')
const { createHash, createHmac } = require('node:crypto')
const { apiSecret, timestampSec, vectors } = require('./vectors.json')
const { method, path, bodyText, signature } = vectors[0]
const hash = createHash('sha256').update(bodyText, 'utf8').digest('hex')
const input = [method, path, timestampSec, hash].join('\n')
const mac = createHmac('sha256', apiSecret).update(input).digest('hex')
assert.equal('sha256=' + mac, signature)
```

For integration tests, use test credentials and `X-Test-Mode: true` for send and resend. Test mode skips delivery. Keep the secret on the server and avoid logging destinations, codes, credentials, signatures, or tokens.

## Handle send and resend retries

Assign a distinct `Idempotency-Key` to each user action. To repeat the same action, preserve the key, path, and exact body bytes. Each reservation is scoped to the tenant, operation, and key. A resend also checks the challenge ID. Without the header, the API evaluates each request independently.

| Response | How to handle it |
| --- | --- |
| 202 with `Processing` in plain text | The outcome is unknown. Keep the same key and check the outcome before deciding what to do next. Avoid automatic retries. |
| 403 with `SERVICE_NOT_CONTRACTED` | Check whether your account includes the service. |
| 409 in plain text | The key was reused with a different body or resend challenge ID. Legacy resend reservations without an associated ID also return 409 while they exist, even for the original ID. Check the outcome before starting a new action. |
| 409 in JSON | The attempt may already be recorded (`OTP_ATTEMPT_ALREADY_RECORDED`), or the challenge status may prevent the operation (`INVALID_STATUS`). |
| 429 | Observe `Retry-After` when present. With `X-Idempotency-Cached: true`, you receive the original response, including any error. Time values may be stale. |
| 503 | `CONTRACT_STATUS_UNAVAILABLE` means the service could not verify your subscription. `OTP_PUBLISH_UNCONFIRMED` means the send outcome is unknown. Check the status before retrying. |

## Local validation and CI

Run the checks from the repository root with Node.js 24 and npm.

```sh
npm ci --ignore-scripts
npm run check
```

To update the specification, edit [the JSON file](trumi-otp.json), run `npm run generate` to regenerate the YAML file, and run `npm run check` again.

CI runs the same checks on pull requests targeting `main` and on pushes to `main`. Once dependencies are installed, the tests run offline. They check both formats, local references, examples, and signatures. A fingerprint of the paths, security requirements, and components flags changes that require an HTTP compatibility review. Before updating the fingerprint in the [tests](test/contract.test.mjs), document the impact on existing clients and review the contract version.

## Contribute

[Contributing guide](CONTRIBUTING.md) · [Report a vulnerability privately](SECURITY.md) · [MIT license](LICENSE)
