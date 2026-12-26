// @vitest-environment happy-dom
// SPDX-License-Identifier: AGPL-3.0-only

import { Circle } from 'lucide-svelte';
import { mount, tick, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CommandPalette from '#lib/components/ui/CommandPalette.svelte';
import { commandPalette } from '#lib/stores/command-palette.svelte';

let palette: ReturnType<typeof mount>;

beforeEach(async () => {
	palette = mount(CommandPalette, { target: document.body, intro: false });
	commandPalette.open();
	await tick();
});

afterEach(async () => {
	commandPalette.close();
	commandPalette.clearDynamicItems();
	await tick();
	await unmount(palette);
});

// The replay also exercises the earlier overlay, which used a dialog role instead of <dialog>.
const openPalette = ':is(dialog[open], [role="dialog"])[aria-label="Command palette"]';

function searchInput(): HTMLInputElement {
	const input = document.querySelector<HTMLInputElement>(`${openPalette} input`);
	if (!input) throw new Error('The command search is not open');
	return input;
}

async function filter(query: string) {
	const input = searchInput();
	input.value = query;
	input.dispatchEvent(new Event('input', { bubbles: true }));
	await tick();
}

async function press(key: string) {
	searchInput().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
	await tick();
}

function highlighted(): string[] {
	return [...document.querySelectorAll(`${openPalette} button.bg-accent`)].map((button) =>
		button.textContent.trim()
	);
}

function registerCommand(label: string, group: string) {
	const action = vi.fn();
	commandPalette.registerItems([{ id: label, label, group, icon: Circle, action }]);
	return action;
}

describe('command palette selection', () => {
	it('highlights and activates the first result after narrowing the search', async () => {
		const activate = registerCommand('Fixture repair', 'Fixtures');
		await press('ArrowDown');
		expect(highlighted()).toEqual(['Applications']);

		await filter('repair');
		expect(highlighted(), 'The filtered Enter target must be highlighted').toEqual([
			'Fixture repair'
		]);
		await press('Enter');
		expect(activate).toHaveBeenCalledOnce();
	});

	it('moves and activates selection in the displayed group order', async () => {
		const first = registerCommand('Fixture first', 'Fixtures');
		const last = registerCommand('Fixture last', 'Other');
		const second = registerCommand('Fixture second', 'Fixtures');
		await filter('fixture');

		await press('ArrowDown');
		expect(highlighted()).toEqual(['Fixture second']);
		await press('ArrowDown');
		await press('ArrowDown');
		expect(highlighted()).toEqual(['Fixture last']);
		await press('ArrowUp');
		expect(highlighted()).toEqual(['Fixture second']);
		await press('Enter');
		expect(second).toHaveBeenCalledOnce();
		expect(first).not.toHaveBeenCalled();
		expect(last).not.toHaveBeenCalled();
	});
});
