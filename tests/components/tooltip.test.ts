// SPDX-License-Identifier: AGPL-3.0-only

import { render } from 'svelte/server';
import { expect, it } from 'vitest';
import TopBar from '#lib/components/ui/TopBar.svelte';

it('associates the theme tooltip with its actual button', () => {
	const { body } = render(TopBar);
	const tooltip = body.match(/<[^>]+role="tooltip"[^>]*>/)?.[0];
	const themeButton = body.match(/<button\b[^>]*aria-label="Toggle theme:[^>]*>/)?.[0];
	const id = tooltip?.match(/\bid="([^"]+)"/)?.[1];

	expect(id).toBeTruthy();
	expect(themeButton).toContain(`aria-describedby="${id}"`);
});
