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

function listboxElement(): HTMLElement {
	const controlsId = searchInput().getAttribute('aria-controls');
	if (!controlsId) throw new Error('Combobox is missing aria-controls');
	const listbox = document.getElementById(controlsId);
	if (!listbox) throw new Error(`No listbox element found for id "${controlsId}"`);
	return listbox;
}

function announcedOption(): HTMLElement | null {
	const activeId = searchInput().getAttribute('aria-activedescendant');
	if (!activeId) return null;
	return document.getElementById(activeId);
}

function selectedOptions(): HTMLElement[] {
	return [
		...document.querySelectorAll<HTMLElement>(
			`${openPalette} [role="option"][aria-selected="true"]`
		)
	];
}

function expectSyncedSelection(expectedLabel: string) {
	const input = searchInput();
	const active = announcedOption();
	const selected = selectedOptions();

	expect(input.getAttribute('role')).toBe('combobox');
	expect(input.getAttribute('aria-expanded')).toBe('true');
	expect(active, 'aria-activedescendant must resolve to an element').not.toBeNull();
	expect(active?.getAttribute('role')).toBe('option');
	expect(active?.getAttribute('aria-selected')).toBe('true');
	expect(active?.textContent?.trim()).toBe(expectedLabel);
	expect(selected).toHaveLength(1);
	expect(selected[0]).toBe(active);
	expect(highlighted()).toEqual([expectedLabel]);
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

	it('exposes combobox and listbox ARIA state matching visual highlight and Enter activation', async () => {
		const first = registerCommand('Fixture alpha', 'Fixtures');
		const second = registerCommand('Fixture beta', 'Fixtures');
		await tick();

		const input = searchInput();
		input.focus();
		expect(input.getAttribute('role')).toBe('combobox');
		expect(input.getAttribute('aria-autocomplete')).toBe('list');
		expect(input.getAttribute('aria-expanded')).toBe('true');

		const listbox = listboxElement();
		expect(listbox.getAttribute('role')).toBe('listbox');

		const options = [...listbox.querySelectorAll<HTMLElement>('[role="option"]')];
		const optionIds = options.map((option) => option.id);
		expect(optionIds.every((id) => id.length > 0 && !/\s/.test(id))).toBe(true);
		expect(new Set(optionIds).size).toBe(optionIds.length);

		const alphaOptionBefore = options.find((el) => el.textContent?.trim() === 'Fixture alpha');
		const betaOptionBefore = options.find((el) => el.textContent?.trim() === 'Fixture beta');
		expect(alphaOptionBefore).toBeDefined();
		expect(betaOptionBefore).toBeDefined();

		expectSyncedSelection('Dashboard');

		await press('ArrowDown');
		expectSyncedSelection('Applications');
		expect(document.activeElement).toBe(input);

		await filter('fixture');
		expectSyncedSelection('Fixture alpha');
		expect(announcedOption()?.id).toBe(alphaOptionBefore?.id);

		await press('ArrowDown');
		expectSyncedSelection('Fixture beta');
		expect(announcedOption()?.id).toBe(betaOptionBefore?.id);
		expect(document.activeElement).toBe(input);

		await press('Enter');
		expect(second).toHaveBeenCalledOnce();
		expect(first).not.toHaveBeenCalled();
	});

	it('clears active descendant and aria-expanded on empty results and restores them when results return', async () => {
		const activate = registerCommand('Fixture restore', 'Fixtures');
		await tick();

		const input = searchInput();
		await press('ArrowDown');
		expect(input.getAttribute('aria-activedescendant')).toBeTruthy();

		await filter('no-matching-command-xyz');
		expect(input.getAttribute('aria-expanded')).toBe('false');
		expect(input.getAttribute('aria-activedescendant')).toBeNull();
		expect(selectedOptions()).toHaveLength(0);
		expect(highlighted()).toHaveLength(0);
		expect(document.querySelector(`${openPalette} [role="status"]`)?.textContent?.trim()).toBe(
			'No results found'
		);

		await press('Enter');
		expect(activate).not.toHaveBeenCalled();

		await filter('restore');
		expectSyncedSelection('Fixture restore');

		await press('Enter');
		expect(activate).toHaveBeenCalledOnce();
	});

	it('clears combobox expansion and active descendant when closed and resets on reopen', async () => {
		await press('ArrowDown');
		expectSyncedSelection('Applications');

		commandPalette.close();
		await tick();

		const input = document.querySelector<HTMLInputElement>('dialog input');
		expect(input?.getAttribute('aria-expanded')).toBe('false');
		expect(input?.getAttribute('aria-activedescendant')).toBeNull();

		commandPalette.open();
		await tick();
		expectSyncedSelection('Dashboard');
	});
});
