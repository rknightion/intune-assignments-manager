// SPDX-License-Identifier: AGPL-3.0-only

import { mount, tick, unmount, type Component } from 'svelte';
import { afterEach, expect, vi } from 'vitest';

// Bypass interactive sign-in, but run the real guards, Graph client and route components.
vi.mock('#lib/stores/auth.svelte', () => ({
	auth: {
		account: { homeAccountId: 'fixture-account' },
		isAuthenticated: true,
		isInitializing: false,
		grantedScopes: [
			'DeviceManagementConfiguration.Read.All',
			'DeviceManagementManagedDevices.Read.All',
			'DeviceManagementServiceConfig.Read.All'
		]
	},
	login: () => Promise.reject(new Error('Unexpected interactive sign-in')),
	getToken: async () => 'fixture-token',
	getTokenWithScopes: () => Promise.reject(new Error('Unexpected consent request'))
}));

let route: ReturnType<typeof mount> | undefined;

export function mountRoute(component: Component): void {
	route = mount(component, { target: document.body, intro: false });
}

afterEach(async () => {
	if (route) await unmount(route);
	route = undefined;
	document.body.replaceChildren();
	localStorage.clear();
	vi.unstubAllGlobals();
});

export function graphFetch(
	respond: (url: URL, init?: RequestInit) => Response | Promise<Response>
) {
	const fetch = vi.fn(async (url: string, init?: RequestInit) => respond(new URL(url), init));
	vi.stubGlobal('fetch', fetch);
	return fetch;
}

export function clickButton(label: string | RegExp): void {
	const button = [...document.querySelectorAll('button')].find((element) => {
		const name = element.textContent.trim();
		return typeof label === 'string' ? name === label : label.test(name);
	});
	expect(button, `Missing button: ${label}`).toBeDefined();
	button?.click();
}

export async function settleRoute(): Promise<void> {
	// Let the fake request, its promise continuations and the Svelte effects settle.
	await new Promise((resolve) => setTimeout(resolve, 0));
	await tick();
}
