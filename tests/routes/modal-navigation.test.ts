// @vitest-environment happy-dom
// SPDX-License-Identifier: AGPL-3.0-only

import { createRawSnippet, mount, tick, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Layout from '../../src/routes/+layout.svelte';
import { commandPalette } from '#lib/stores/command-palette.svelte';

vi.mock('#lib/stores/auth.svelte', () => ({
	auth: { isAuthenticated: false, isInitializing: false },
	initAuth: () => {},
	login: () => {},
	logout: () => {}
}));

let layout: ReturnType<typeof mount>;

beforeEach(async () => {
	vi.stubGlobal('innerWidth', 390);
	const children = createRawSnippet(() => ({ render: () => '<p>Dashboard content</p>' }));
	layout = mount(Layout, { target: document.body, props: { children }, intro: false });
	await tick();
});

afterEach(async () => {
	commandPalette.close();
	await tick();
	await unmount(layout);
	vi.unstubAllGlobals();
});

describe('modal navigation', () => {
	it('opens the command palette as a named native modal', async () => {
		document.querySelector<HTMLButtonElement>('button[aria-label="Open command palette"]')?.click();
		await tick();

		expect(document.querySelector('dialog[open][aria-label="Command palette"]')).not.toBeNull();
	});

	it('names the keyboard shortcuts dialog after its visible title', async () => {
		document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }));
		await tick();

		const dialog = document.querySelector('dialog[open]');
		const titleId = dialog?.getAttribute('aria-labelledby');
		expect(titleId && document.getElementById(titleId)?.textContent?.trim()).toBe(
			'Keyboard Shortcuts'
		);
		document.querySelector<HTMLDialogElement>('dialog[open]')?.close();
	});

	it('disables the closed mobile drawer without disabling its open links', async () => {
		const toggle = document.querySelector<HTMLButtonElement>('button[aria-label="Toggle menu"]');
		const drawer = document.getElementById(toggle?.getAttribute('aria-controls') ?? '');

		expect(drawer?.hasAttribute('inert'), 'Closed mobile drawer must be inert').toBe(true);
		expect(toggle?.getAttribute('aria-expanded')).toBe('false');

		toggle?.click();
		await tick();
		expect(toggle?.getAttribute('aria-expanded')).toBe('true');
		expect(drawer?.hasAttribute('inert')).toBe(false);
	});
});
