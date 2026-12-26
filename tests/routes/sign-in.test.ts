// @vitest-environment happy-dom
// SPDX-License-Identifier: AGPL-3.0-only

import { mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const msal = vi.hoisted(() => ({
	loginPopup: vi.fn<(request: { scopes: string[] }) => Promise<unknown>>(),
	loginRedirect: vi.fn<(request: { scopes: string[] }) => Promise<void>>(),
	handleRedirectPromise: vi.fn(),
	getActiveAccount: () => null,
	getAllAccounts: () => [],
	setActiveAccount: vi.fn(),
	acquireTokenSilent: async () => ({ accessToken: 'fixture-token' })
}));

vi.mock('@azure/msal-browser', async (importOriginal) => ({
	...(await importOriginal<typeof import('@azure/msal-browser')>()),
	createStandardPublicClientApplication: async () => msal
}));

const result = {
	account: { name: 'Fixture operator', homeAccountId: 'fixture-account' },
	accessToken: 'fixture-token',
	scopes: ['User.Read']
};

let dashboard: ReturnType<typeof mount> | undefined;
let session: typeof import('#lib/stores/auth.svelte');

beforeEach(async () => {
	vi.resetModules();
	vi.resetAllMocks();
	msal.handleRedirectPromise.mockResolvedValue(null);
	vi.stubGlobal('fetch', async () => Response.json({ value: [] }));
	session = await import('#lib/stores/auth.svelte');
});

afterEach(async () => {
	if (dashboard) await unmount(dashboard);
	dashboard = undefined;
	localStorage.clear();
	vi.unstubAllGlobals();
});

async function openDashboard() {
	const { default: Dashboard } = await import('../../src/routes/+page.svelte');
	await session.initAuth();
	dashboard = mount(Dashboard, { target: document.body, intro: false });
}

function button(name: string): HTMLButtonElement {
	const match = [...document.querySelectorAll('button')].find(
		(element) => element.textContent.trim() === name
	);
	if (!match) throw new Error(`Missing dashboard button: ${name}`);
	return match;
}

describe('dashboard sign-in', () => {
	it('offers same-tab sign-in after a blocked popup and waits for confirmation', async () => {
		msal.loginPopup.mockRejectedValueOnce(
			Object.assign(new Error('Fixture popup blocked'), { errorCode: 'popup_window_error' })
		);
		await openDashboard();

		button('Sign in with Microsoft').click();
		await vi.waitFor(() =>
			expect(document.body.textContent).toContain('blocked the sign-in pop-up')
		);
		expect(msal.loginRedirect).not.toHaveBeenCalled();
		button('Continue sign-in in this tab').click();
		await vi.waitFor(() => {
			expect(msal.loginRedirect).toHaveBeenCalledExactlyOnceWith(msal.loginPopup.mock.calls[0][0]);
		});
	});

	it('signs in with a normal popup without showing the redirect prompt', async () => {
		msal.loginPopup.mockResolvedValueOnce(result);
		await openDashboard();

		button('Sign in with Microsoft').click();
		await vi.waitFor(() => expect(session.auth.isAuthenticated).toBe(true));
		expect(document.body.textContent).not.toContain('blocked the sign-in pop-up');
		expect(msal.loginRedirect).not.toHaveBeenCalled();
	});

	it('restores the account and scopes supplied by the redirect response', async () => {
		msal.handleRedirectPromise.mockResolvedValueOnce(result);

		await session.initAuth();

		expect(session.auth.account).toEqual(result.account);
		expect(session.auth.grantedScopes).toEqual(result.scopes);
	});
});
