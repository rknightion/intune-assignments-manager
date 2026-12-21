// SPDX-License-Identifier: AGPL-3.0-only

// Script, framing and network policy. Build time only: `vite.config.ts` hands it to SvelteKit,
// which sends it with rendered pages.

import { createHash } from 'node:crypto';

/** CSP hashes for the scripts written directly into `app.html`, which SvelteKit does not cover. */
export function inlineScriptHashes(html: string): `sha256-${string}`[] {
	return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
		([, body]) => `sha256-${createHash('sha256').update(body).digest('base64')}` as const
	);
}

export function contentSecurityPolicy(appHtml: string) {
	const graph = 'https://graph.microsoft.com' as const;
	const login = 'https://login.microsoftonline.com' as const;
	return {
		'default-src': ['self' as const],
		'script-src': ['self' as const, ...inlineScriptHashes(appHtml)],
		// Svelte transitions and `style` attributes need inline styles.
		'style-src': ['self' as const, 'unsafe-inline' as const],
		'img-src': ['self' as const, 'data:' as const],
		'font-src': ['self' as const, 'data:' as const],
		'connect-src': ['self' as const, graph, login],
		'frame-src': ['self' as const, login],
		'frame-ancestors': ['self' as const],
		'form-action': ['self' as const, login],
		'base-uri': ['self' as const],
		'object-src': ['none' as const]
	};
}
