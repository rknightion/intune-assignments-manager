// SPDX-License-Identifier: AGPL-3.0-only

// Sent with rendered pages by `src/hooks.server.ts`, and repeated in `_headers` for files served
// without it. This module runs in the worker, so it must not import Node built-ins.

export const responseHeaders = {
	// Same origin, not DENY: MSAL renews tokens in a hidden frame that ends on this app.
	'X-Frame-Options': 'SAMEORIGIN',
	'X-Content-Type-Options': 'nosniff',
	'Referrer-Policy': 'strict-origin-when-cross-origin'
};
