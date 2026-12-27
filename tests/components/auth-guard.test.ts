// @vitest-environment happy-dom
// SPDX-License-Identifier: AGPL-3.0-only

import * as svelteRuntime from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AuthGuardInitial from '#lib/components/ui/AuthGuard.svelte';
import PermissionGuardInitial from '#lib/components/ui/PermissionGuard.svelte';
import * as authStoreInitial from '#lib/stores/auth.svelte';

const msal = vi.hoisted(() => ({
	loginPopup: vi.fn<(request: { scopes: string[] }) => Promise<unknown>>(),
	loginRedirect: vi.fn<(request: { scopes: string[] }) => Promise<void>>(),
	handleRedirectPromise: vi.fn(),
	getActiveAccount: vi.fn(),
	getAllAccounts: vi.fn(() => []),
	setActiveAccount: vi.fn(),
	acquireTokenSilent: vi.fn(),
	acquireTokenPopup: vi.fn()
}));

const MockInteractionRequiredAuthError = vi.hoisted(
	() => class InteractionRequiredAuthError extends Error {}
);

vi.mock('@azure/msal-browser', () => ({
	createStandardPublicClientApplication: async () => msal,
	InteractionRequiredAuthError: MockInteractionRequiredAuthError,
	BrowserAuthErrorCodes: {
		userCancelled: 'user_cancelled',
		popupWindowError: 'popup_window_error',
		emptyWindowError: 'empty_window_error'
	}
}));

const fixtureAccount = { name: 'Fixture operator', homeAccountId: 'fixture-account' };

let mounted: ReturnType<typeof svelteRuntime.mount> | undefined;
let svelte = svelteRuntime;
let session = authStoreInitial;
let AuthGuard = AuthGuardInitial;
let PermissionGuard = PermissionGuardInitial;

beforeEach(async () => {
	vi.resetModules();
	vi.resetAllMocks();
	msal.handleRedirectPromise.mockResolvedValue(null);
	msal.getActiveAccount.mockReturnValue(null);
	msal.getAllAccounts.mockReturnValue([]);
	msal.setActiveAccount.mockImplementation((account) => {
		msal.getActiveAccount.mockReturnValue(account);
	});
	svelte = await import('svelte');
	session = await import('#lib/stores/auth.svelte');
	AuthGuard = (await import('#lib/components/ui/AuthGuard.svelte')).default;
	PermissionGuard = (await import('#lib/components/ui/PermissionGuard.svelte')).default;
});

afterEach(async () => {
	if (mounted) await svelte.unmount(mounted);
	mounted = undefined;
	document.body.replaceChildren();
	localStorage.clear();
});

function button(name: string): HTMLButtonElement {
	const match = [...document.querySelectorAll('button')].find(
		(element) => element.textContent.trim() === name
	);
	if (!match) throw new Error(`Missing button: ${name}`);
	return match;
}

describe('AuthGuard', () => {
	it('withholds protected children while initializing, then renders them once initialized with an account', async () => {
		const pendingRedirect = Promise.withResolvers<null>();
		msal.handleRedirectPromise.mockReturnValueOnce(pendingRedirect.promise);
		msal.getActiveAccount.mockReturnValue(fixtureAccount);

		const children = svelte.createRawSnippet(() => ({
			render: () => '<p>Protected Intune content</p>'
		}));

		const initPromise = session.initAuth();
		mounted = svelte.mount(AuthGuard, { target: document.body, props: { children }, intro: false });
		await svelte.tick();

		expect(document.body.textContent).not.toContain('Protected Intune content');
		expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();

		pendingRedirect.resolve(null);
		await initPromise;
		await svelte.tick();

		expect(document.body.textContent).toContain('Protected Intune content');
		expect(document.querySelector('[aria-busy="true"]')).toBeNull();
		expect(document.body.textContent).not.toContain('Sign in required');
	});

	it('blocks protected children when signed out and unlocks after popup sign-in', async () => {
		await session.initAuth();

		const children = svelte.createRawSnippet(() => ({
			render: () => '<p>Protected Intune content</p>'
		}));

		mounted = svelte.mount(AuthGuard, { target: document.body, props: { children }, intro: false });
		await svelte.tick();

		expect(document.body.textContent).not.toContain('Protected Intune content');
		expect(document.body.textContent).toContain('Sign in required');

		msal.loginPopup.mockResolvedValueOnce({
			account: fixtureAccount,
			accessToken: 'fixture-token',
			scopes: ['User.Read']
		});

		button('Sign in with Microsoft').click();
		await vi.waitFor(() => {
			expect(document.body.textContent).toContain('Protected Intune content');
		});
		expect(document.body.textContent).not.toContain('Sign in required');
	});

	it('keeps children hidden on popup block or error and offers same-tab redirect fallback', async () => {
		await session.initAuth();

		const children = svelte.createRawSnippet(() => ({
			render: () => '<p>Protected Intune content</p>'
		}));

		mounted = svelte.mount(AuthGuard, { target: document.body, props: { children }, intro: false });
		await svelte.tick();

		msal.loginPopup.mockRejectedValueOnce(new Error('Fixture network error'));
		button('Sign in with Microsoft').click();
		await vi.waitFor(() => {
			expect(document.body.textContent).toContain('Fixture network error');
		});
		expect(document.body.textContent).not.toContain('Protected Intune content');

		msal.loginPopup.mockRejectedValueOnce(
			Object.assign(new Error('Fixture popup blocked'), { errorCode: 'popup_window_error' })
		);
		button('Sign in with Microsoft').click();
		await vi.waitFor(() => {
			expect(document.body.textContent).toContain('blocked the sign-in pop-up');
		});
		expect(document.body.textContent).not.toContain('Protected Intune content');

		button('Continue sign-in in this tab').click();
		await vi.waitFor(() => {
			expect(msal.loginRedirect).toHaveBeenCalledTimes(1);
		});
	});
});

describe('PermissionGuard', () => {
	it('withholds guarded content until required scopes are consented', async () => {
		msal.handleRedirectPromise.mockResolvedValueOnce({
			account: fixtureAccount,
			accessToken: 'fixture-token',
			scopes: ['User.Read']
		});
		await session.initAuth();

		const children = svelte.createRawSnippet(() => ({
			render: () => '<p>Protected device action controls</p>'
		}));

		mounted = svelte.mount(PermissionGuard, {
			target: document.body,
			props: {
				requiredScopes: ['DeviceManagementManagedDevices.Read.All'],
				featureName: 'Device Actions',
				children
			},
			intro: false
		});
		await svelte.tick();

		expect(document.body.textContent).not.toContain('Protected device action controls');
		expect(document.body.textContent).toContain('Additional permissions required');
		expect(document.body.textContent).toContain('Device Actions');

		// Declined incremental consent keeps children hidden and surfaces an error.
		msal.acquireTokenSilent.mockRejectedValueOnce(
			new MockInteractionRequiredAuthError('Consent required')
		);
		msal.acquireTokenPopup.mockRejectedValueOnce(new Error('Declined'));
		button('Grant Access').click();
		await vi.waitFor(() => {
			expect(document.body.textContent).toContain('Permission request was declined or failed');
		});
		expect(document.body.textContent).not.toContain('Protected device action controls');

		// Granted consent reveals the protected content.
		msal.acquireTokenSilent.mockResolvedValueOnce({
			account: fixtureAccount,
			accessToken: 'fixture-scoped-token',
			scopes: ['DeviceManagementManagedDevices.Read.All']
		});
		button('Grant Access').click();
		await vi.waitFor(() => {
			expect(document.body.textContent).toContain('Protected device action controls');
		});
		expect(document.body.textContent).not.toContain('Additional permissions required');
	});
});
