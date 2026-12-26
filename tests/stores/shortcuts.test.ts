// SPDX-License-Identifier: AGPL-3.0-only

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { goto } from '$app/navigation';

const stored = new Map<string, string>();
const focusSearch = vi.fn();

beforeEach(() => {
	stored.clear();
	vi.clearAllMocks();
	vi.resetModules();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => stored.get(key) ?? null,
		setItem: (key: string, value: string) => void stored.set(key, value)
	});
	vi.stubGlobal('document', {
		querySelector: (selector: string) =>
			selector === '[data-search-input]' ? { focus: focusSearch } : null
	});
});

afterEach(() => vi.unstubAllGlobals());

async function load() {
	const { shortcuts, handleGlobalKeydown } = await import('#lib/stores/shortcuts.svelte');
	const { commandPalette } = await import('#lib/stores/command-palette.svelte');
	return {
		shortcuts,
		commandPalette,
		press(key: string, modifiers: KeyboardEventInit = {}) {
			const preventDefault = vi.fn();
			handleGlobalKeydown({
				key,
				preventDefault,
				target: { tagName: 'BUTTON', closest: () => null },
				...modifiers
			} as unknown as KeyboardEvent);
			return preventDefault;
		}
	};
}

it('leaves modifier shortcuts available when single-character shortcuts are off', async () => {
	const { shortcuts, press, commandPalette } = await load();
	// Exercise the Settings-facing property without requiring it to exist on the comparator.
	Reflect.set(shortcuts, 'singleKeyEnabled', false);

	expect(press('?')).not.toHaveBeenCalled();
	expect(press('/')).not.toHaveBeenCalled();
	press('g');
	expect(press('a')).not.toHaveBeenCalled();
	expect(shortcuts.dialogOpen).toBe(false);
	expect(focusSearch).not.toHaveBeenCalled();
	expect(goto).not.toHaveBeenCalled();

	press('k', { ctrlKey: true });
	expect(commandPalette.isOpen).toBe(true);
	press('Escape');
	expect(commandPalette.isOpen).toBe(false);
	press('k', { metaKey: true });
	expect(commandPalette.isOpen).toBe(true);
});

it('remembers the shortcut setting across a fresh module load', async () => {
	const before = await load();
	before.press('?');
	expect(before.shortcuts.dialogOpen).toBe(true);
	Reflect.set(before.shortcuts, 'singleKeyEnabled', false);

	vi.resetModules();
	const after = await load();
	after.press('?');
	expect(after.shortcuts.dialogOpen).toBe(false);
});
