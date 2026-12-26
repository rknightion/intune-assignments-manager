// SPDX-License-Identifier: AGPL-3.0-only
// @vitest-environment happy-dom

import { createRawSnippet, mount, tick, unmount, type ComponentProps } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AssignmentEditor from '#lib/components/assignments/AssignmentEditor.svelte';
import StepConfigure from '#lib/components/assignments/StepConfigure.svelte';
import Button from '#lib/components/ui/Button.svelte';
import SearchInput from '#lib/components/ui/SearchInput.svelte';

vi.mock('#lib/stores/graph', () => ({ getGraphClient: () => ({}) }));
vi.mock('#lib/stores/filter-cache', () => ({
	ensureFiltersLoaded: async () => [{ id: 'filter-1', displayName: 'Fixture filter' }]
}));

let mounted: ReturnType<typeof mount> | undefined;

afterEach(async () => {
	if (mounted) await unmount(mounted);
	mounted = undefined;
	document.body.replaceChildren();
});

async function settle(): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve, 0));
	await tick();
}

describe('form control accessible names and focus rings', () => {
	it('exposes a fallback accessible name on SearchInput when label is omitted', async () => {
		mounted = mount(SearchInput, {
			target: document.body,
			props: { placeholder: 'Filter apps by name...' }
		});
		await tick();

		const input = document.querySelector<HTMLInputElement>('input[data-search-input]');
		expect(input?.getAttribute('aria-label')).toBe('Filter apps by name');
	});

	it('forwards an explicit label prop on SearchInput to aria-label', async () => {
		mounted = mount(SearchInput, {
			target: document.body,
			props: {
				label: 'Filter devices by name',
				placeholder: 'Search...'
			} as Record<string, unknown>
		});
		await tick();

		const input = document.querySelector<HTMLInputElement>('input[data-search-input]');
		expect(input?.getAttribute('aria-label')).toBe('Filter devices by name');
	});

	it('forwards ariaLabel on Button to aria-label while preserving visible text', async () => {
		const children = createRawSnippet(() => ({ render: () => '<span>Grant</span>' }));
		mounted = mount(Button, {
			target: document.body,
			props: {
				ariaLabel: 'Grant Tier 2: Device Management',
				children
			} as Record<string, unknown> as ComponentProps<typeof Button>
		});
		await tick();

		const button = document.querySelector('button');
		expect(button?.textContent?.trim()).toBe('Grant');
		expect(button?.getAttribute('aria-label')).toBe('Grant Tier 2: Device Management');
	});

	it('gives AssignmentEditor group search an accessible name', async () => {
		mounted = mount(AssignmentEditor, {
			target: document.body,
			props: {
				open: true,
				mode: 'add',
				itemKind: 'app',
				onSave: () => {},
				onCancel: () => {}
			}
		});
		await tick();

		const groupSearch = document.querySelector<HTMLInputElement>('input[data-search-input]');
		expect(groupSearch?.getAttribute('aria-label')).toBe('Search groups');
	});

	it('gives AssignmentEditor intent radio cards focus-within rings and filter select an accessible name', async () => {
		mounted = mount(AssignmentEditor, {
			target: document.body,
			props: {
				open: true,
				mode: 'add',
				itemKind: 'app',
				onSave: () => {},
				onCancel: () => {}
			}
		});
		await tick();

		const intentRadios = [
			...document.querySelectorAll<HTMLInputElement>('input[type="radio"][name="editor-intent"]')
		];
		expect(intentRadios.length).toBeGreaterThan(1);
		for (const radio of intentRadios) {
			const card = radio.closest('label');
			expect(card?.className).toContain('focus-within:outline-2');
			expect(card?.className).toContain('focus-within:outline-offset-2');
			expect(card?.className).toContain('focus-within:outline-accent');
		}

		const filterToggle = document.querySelector<HTMLButtonElement>(
			'button[aria-label="Apply an assignment filter"]'
		);
		expect(filterToggle).not.toBeNull();
		filterToggle?.click();
		await settle();

		const filterSelect = document.querySelector<HTMLSelectElement>('select');
		expect(filterSelect?.getAttribute('aria-label')).toBe('Assignment filter');
	});

	it('gives StepConfigure intent radio cards focus rings and its filter select an accessible name', async () => {
		mounted = mount(StepConfigure, {
			target: document.body,
			props: {
				intent: 'required',
				filterConfig: null,
				items: [{ kind: 'app', id: 'app-1', name: 'Fixture App' }],
				selectedGroups: [{ type: 'group', groupId: 'group-1', displayName: 'Fixture Group' }],
				onUpdateIntent: () => {},
				onUpdateFilter: () => {},
				replaceMode: false,
				replaceConfig: { appIntents: [], policyInclusions: false, policyExclusions: false },
				onUpdateReplaceMode: () => {},
				onUpdateReplaceConfig: () => {}
			}
		});
		await tick();

		const intentRadios = [
			...document.querySelectorAll<HTMLInputElement>('input[type="radio"][name="intent"]')
		];
		expect(intentRadios.length).toBeGreaterThan(1);
		for (const radio of intentRadios) {
			const card = radio.closest('label');
			expect(card?.className).toContain('focus-within:outline-2');
			expect(card?.className).toContain('focus-within:outline-offset-2');
			expect(card?.className).toContain('focus-within:outline-accent');
		}

		const filterToggle = document.querySelector<HTMLButtonElement>(
			'button[aria-label="Apply an assignment filter"]'
		);
		expect(filterToggle).not.toBeNull();
		filterToggle?.click();
		await settle();

		const filterSelect = document.querySelector<HTMLSelectElement>('select');
		expect(filterSelect?.getAttribute('aria-label')).toBe('Assignment filter');
	});
});
