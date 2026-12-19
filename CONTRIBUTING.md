# Contributing

Check the [open issues](https://github.com/TrumiCPaas/trumi-openapi/issues) before reporting a bug or suggesting an improvement. For a new issue, describe what you expected, what happened, and how to reproduce it.

Create a branch in your fork and open a pull request against `main`. Explain what changed and how you tested it. Check links in the preview and use synthetic data in examples.

## Changing the API contract

1. Install the development dependencies with `npm ci --ignore-scripts` on Node.js 24.
2. Edit [trumi-otp.json](trumi-otp.json), then run `npm run generate` to update the YAML file.
3. Run `npm run check` and include both formats in your pull request.

Explain how a change to the HTTP contract affects existing clients before updating the compatibility fingerprint. Review the contract version and coordinate any updates to the [signing vectors](vectors.json) with SDK maintainers.

For security issues, follow the [private reporting process](SECURITY.md).
