// SPDX-License-Identifier: AGPL-3.0-only

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

function readRepoFile(relativePath: string): string {
	return readFileSync(new URL(`../${relativePath}`, import.meta.url), 'utf8');
}

describe('scroll padding for sticky and fixed navigation bars', () => {
	const css = readRepoFile('src/app.css');
	const html = readRepoFile('src/app.html');
	const layout = readRepoFile('src/routes/+layout.svelte');
	const topBar = readRepoFile('src/lib/components/ui/TopBar.svelte');

	it('matches mobile fixed top/bottom bars and desktop sticky TopBar in src/app.css', () => {
		// Verify layout bar heights remain aligned with the scroll-padding offsets.
		expect(layout).toMatch(/fixed top-0[^\n]*\bh-14\b[^\n]*\bmd:hidden\b/);
		expect(layout).toMatch(/fixed right-0 bottom-0 left-0[^\n]*\bh-16\b[^\n]*\bmd:hidden\b/);
		expect(topBar).toMatch(/sticky top-0[^\n]*\bmd:block\b/);
		expect(topBar).toMatch(/\bh-12\b/);

		const baseIdx = css.indexOf('@layer base {');
		expect(baseIdx).toBeGreaterThanOrEqual(0);
		const baseSection = css.slice(baseIdx);

		expect(baseSection).toMatch(
			/html\s*\{[^}]*scroll-padding-top:\s*3\.5rem;[^}]*scroll-padding-bottom:\s*calc\(4rem \+ env\(safe-area-inset-bottom,\s*0px\)\);/s
		);
		expect(baseSection).toMatch(
			/@media\s*\(min-width:\s*48rem\)\s*\{\s*html\s*\{[^}]*scroll-padding-top:\s*calc\(3rem \+ 1px\);[^}]*scroll-padding-bottom:\s*0;/s
		);
	});

	it('does not duplicate scroll-padding utility classes on html in src/app.html', () => {
		expect(html).not.toMatch(/\bscroll-p[tb]-/);
	});
});
