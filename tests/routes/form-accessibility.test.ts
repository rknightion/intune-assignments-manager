// SPDX-License-Identifier: AGPL-3.0-only
// @vitest-environment happy-dom

import { mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Devices from '../../src/routes/devices/+page.svelte';
import Settings from '../../src/routes/settings/+page.svelte';

const authState = vi.hoisted(() => ({
	account: { homeAccountId: 'fixture-account' },
	isAuthenticated: true,
	isInitializing: false,
	grantedScopes: [] as string[]
}));

vi.mock('#lib/stores/auth.svelte', () => ({
	auth: authState,
	login: () => Promise.reject(new Error('Unexpected interactive sign-in')),
	getToken: async () => 'fixture-token',
	getTokenWithScopes: () => Promise.reject(new Error('Unexpected consent request'))
}));

vi.mock('svelte/transition', () => ({ fly: () => ({ duration: 0 }) }));

let route: ReturnType<typeof mount> | undefined;

afterEach(async () => {
	if (route) await unmount(route);
	route = undefined;
	document.body.replaceChildren();
	localStorage.clear();
	vi.unstubAllGlobals();
});

async function settle(): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve, 0));
	await tick();
}

describe('route form control accessible names and states', () => {
	it('gives Devices search and select-all controls stable accessible names and indeterminate state', async () => {
		authState.grantedScopes = ['DeviceManagementManagedDevices.Read.All'];
		vi.stubGlobal(
			'fetch',
			vi.fn(async () =>
				Response.json({
					value: [
						{
							id: 'device-1',
							deviceName: 'Fixture Alpha',
							operatingSystem: 'Windows',
							complianceState: 'compliant',
							managedDeviceOwnerType: 'company',
							lastSyncDateTime: null
						},
						{
							id: 'device-2',
							deviceName: 'Fixture Beta',
							operatingSystem: 'Windows',
							complianceState: 'compliant',
							managedDeviceOwnerType: 'company',
							lastSyncDateTime: null
						}
					]
				})
			)
		);

		route = mount(Devices, { target: document.body, intro: false });
		await settle();

		const searchInput = document.querySelector<HTMLInputElement>('input[data-search-input]');
		expect(searchInput?.getAttribute('aria-label')).toBeTruthy();

		const selectAll = document.querySelector<HTMLInputElement>(
			'input[type="checkbox"][aria-label="Select all devices"]'
		);
		expect(selectAll).not.toBeNull();
		expect(selectAll?.checked).toBe(false);
		expect(selectAll?.indeterminate).toBe(false);

		const firstDevice = document.querySelector<HTMLInputElement>(
			'input[type="checkbox"][aria-label="Select Fixture Alpha"]'
		);
		expect(firstDevice).not.toBeNull();
		firstDevice?.click();
		await settle();

		expect(selectAll?.getAttribute('aria-label')).toBe('Select all devices');
		expect(selectAll?.checked).toBe(false);
		expect(selectAll?.indeterminate).toBe(true);

		const secondDevice = document.querySelector<HTMLInputElement>(
			'input[type="checkbox"][aria-label="Select Fixture Beta"]'
		);
		secondDevice?.click();
		await settle();

		expect(selectAll?.getAttribute('aria-label')).toBe('Select all devices');
		expect(selectAll?.checked).toBe(true);
		expect(selectAll?.indeterminate).toBe(false);
	});

	it('gives each Settings Grant button a distinct tier-specific accessible name', async () => {
		authState.grantedScopes = [];

		route = mount(Settings, { target: document.body, intro: false });
		await settle();

		const grantButtons = [...document.querySelectorAll('button')].filter(
			(button) => button.textContent?.trim() === 'Grant'
		);
		expect(grantButtons).toHaveLength(3);

		const names = grantButtons.map((button) => button.getAttribute('aria-label'));
		expect(names).toEqual([
			'Grant Tier 2: Device Management',
			'Grant Tier 3: Device Actions',
			'Grant Tier 4: Autopilot'
		]);
	});
});
