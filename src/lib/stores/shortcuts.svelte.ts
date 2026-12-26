// SPDX-License-Identifier: AGPL-3.0-only

import { browser } from '$app/env';
import { goto } from '$app/navigation';
import { commandPalette } from './command-palette.svelte';

const STORAGE_KEY = 'single-key-shortcuts';

let shortcutsDialogOpen = $state(false);
let singleKeyEnabled = $state(loadSingleKeyPreference());
let gPending = false;
let gTimeout: ReturnType<typeof setTimeout> | undefined;

function loadSingleKeyPreference(): boolean {
	try {
		return !browser || localStorage.getItem(STORAGE_KEY) !== 'off';
	} catch {
		return true;
	}
}

function clearGoShortcut(): void {
	gPending = false;
	clearTimeout(gTimeout);
}

export const shortcuts = {
	get singleKeyEnabled() {
		return singleKeyEnabled;
	},
	set singleKeyEnabled(enabled: boolean) {
		singleKeyEnabled = enabled;
		if (!enabled) clearGoShortcut();
		if (browser) {
			try {
				localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
			} catch {
				// The setting still works for this page if storage is unavailable.
			}
		}
	},
	get dialogOpen() {
		return shortcutsDialogOpen;
	},
	set dialogOpen(v: boolean) {
		shortcutsDialogOpen = v;
	}
};

const goRoutes: Record<string, string> = {
	d: '/',
	a: '/apps',
	p: '/profiles',
	l: '/audit',
	b: '/assign'
};

export function handleGlobalKeydown(e: KeyboardEvent): void {
	if (e.defaultPrevented || e.isComposing) return;
	const modalOpen = document.querySelector('dialog[open]') !== null;

	// Modifier shortcut stays available when single keys are disabled, but never opens over another modal.
	if (
		(e.metaKey || e.ctrlKey) &&
		!e.altKey &&
		e.key === 'k' &&
		(!modalOpen || commandPalette.isOpen)
	) {
		clearGoShortcut();
		e.preventDefault();
		commandPalette.toggle();
		return;
	}

	// Leave Escape and other keys to the active dialog, including from its buttons.
	if (modalOpen) {
		clearGoShortcut();
		return;
	}

	const target = e.target as HTMLElement | null;
	if (
		target?.isContentEditable ||
		target?.closest?.(
			'input, textarea, select, [role="textbox"], [role="searchbox"], [role="combobox"]'
		)
	) {
		clearGoShortcut();
		return;
	}

	if (e.key === 'Escape') {
		clearGoShortcut();
		if (commandPalette.isOpen) commandPalette.close();
		else if (shortcutsDialogOpen) shortcutsDialogOpen = false;
		return;
	}

	if (!singleKeyEnabled || e.metaKey || e.ctrlKey || e.altKey) {
		clearGoShortcut();
		return;
	}

	if (e.key === '?') {
		clearGoShortcut();
		e.preventDefault();
		shortcutsDialogOpen = true;
		return;
	}

	if (e.key === '/') {
		clearGoShortcut();
		e.preventDefault();
		document.querySelector<HTMLInputElement>('[data-search-input]')?.focus();
		return;
	}

	// G then ... — navigation.
	if (e.key === 'g' && !gPending) {
		gPending = true;
		gTimeout = setTimeout(clearGoShortcut, 500);
		return;
	}

	if (gPending) {
		clearGoShortcut();
		const route = goRoutes[e.key];
		if (route) {
			e.preventDefault();
			goto(route);
		}
	}
}
