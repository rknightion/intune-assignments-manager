// SPDX-License-Identifier: AGPL-3.0-only

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, inlineScriptHashes } from '../../csp.config';
import { responseHeaders } from '../../response-headers';
import { handle } from '../../src/hooks.server';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('response headers', () => {
	it('are added to responses rendered by the function', async () => {
		const response = await handle({
			event: {} as never,
			resolve: async () => new Response('<html></html>')
		});

		for (const [name, value] of Object.entries(responseHeaders)) {
			expect(response.headers.get(name)).toBe(value);
		}
	});

	it('are added to files served without the function', () => {
		const rules = read('_headers');
		expect(rules).toContain('/*');
		for (const [name, value] of Object.entries(responseHeaders)) {
			expect(rules).toContain(`${name}: ${value}`);
		}
		expect(rules).toContain("Content-Security-Policy: frame-ancestors 'self'");
	});

	it('allow the inline theme script by its hash', () => {
		const body = /<script>([\s\S]*?)<\/script>/.exec(read('src/app.html'))![1];
		const hash = `sha256-${createHash('sha256').update(body).digest('base64')}`;

		expect(inlineScriptHashes(read('src/app.html'))).toEqual([hash]);
		expect(contentSecurityPolicy(read('src/app.html'))['script-src']).toEqual(['self', hash]);
	});
});
