// SPDX-License-Identifier: AGPL-3.0-only

import type { AccountInfo } from '@azure/msal-browser';
import { browser } from '$app/env';
import { clearFilterCache } from '#lib/stores/filter-cache';
import { clearGroupCache } from '#lib/stores/group-cache';
import { dashboardCache } from '#lib/stores/dashboard-cache.svelte';

// ─── Constants ──────────────────────────────────────────────────────

const SCOPES_STORAGE_KEY = 'intune-granted-scopes';

// ─── State ──────────────────────────────────────────────────────────

let account = $state<AccountInfo | null>(null);
let isInitializing = $state(true);
let isSigningIn = $state(false);
let popupBlocked = $state(false);
let error = $state<string | null>(null);
let grantedScopes = $state<string[]>([]);

const isAuthenticated = $derived(account !== null);

// ─── Read-only Export ───────────────────────────────────────────────

export const auth = {
	get account() {
		return account;
	},
	get isAuthenticated() {
		return isAuthenticated;
	},
	get isInitializing() {
		return isInitializing;
	},
	get isSigningIn() {
		return isSigningIn;
	},
	get popupBlocked() {
		return popupBlocked;
	},
	get error() {
		return error;
	},
	get grantedScopes() {
		return grantedScopes;
	}
};

// ─── Scope Tracking Helpers ─────────────────────────────────────────

/**
 * Merge newly granted scopes into the accumulated set.
 * MSAL returns only the scopes for the specific resource requested,
 * so we union across acquisitions, never replace.
 */
function mergeScopes(newScopes: string[]): void {
	const normalized = newScopes.map((s) => s.trim()).filter(Boolean);
	const additions = normalized.filter((scope) => !grantedScopes.includes(scope));

	if (additions.length > 0) {
		grantedScopes = [...grantedScopes, ...additions];
		persistScopes();
	}
}

function persistScopes(): void {
	if (!browser) return;
	try {
		localStorage.setItem(
			SCOPES_STORAGE_KEY,
			JSON.stringify({ account: account?.homeAccountId, scopes: grantedScopes })
		);
	} catch {
		// localStorage may be full or restricted; non-critical
	}
}

function loadPersistedScopes(): void {
	if (!browser) return;
	try {
		const stored = localStorage.getItem(SCOPES_STORAGE_KEY);
		if (stored) {
			const parsed = JSON.parse(stored) as { account?: string; scopes?: unknown } | null;
			if (parsed?.account === account?.homeAccountId && Array.isArray(parsed?.scopes)) {
				grantedScopes = parsed.scopes.filter((s): s is string => typeof s === 'string');
			} else {
				localStorage.removeItem(SCOPES_STORAGE_KEY);
			}
		}
	} catch {
		// Corrupt data; ignore
	}
}

function clearScopes(): void {
	grantedScopes = [];
	if (browser) {
		localStorage.removeItem(SCOPES_STORAGE_KEY);
	}
}

// ─── Account Changes ────────────────────────────────────────────────

/** Everything cached belongs to one account, so drop it when the account changes. */
function setAccount(next: AccountInfo | null): void {
	if (account && account.homeAccountId !== next?.homeAccountId) {
		clearScopes();
		clearFilterCache();
		clearGroupCache();
	}
	account = next;
	dashboardCache.useAccount(next?.homeAccountId ?? null);
}

// ─── Actions ────────────────────────────────────────────────────────

export async function initAuth(): Promise<void> {
	if (!browser) {
		isInitializing = false;
		return;
	}

	try {
		const { getOrCreateMsalInstance } = await import('#lib/auth/msal');
		const instance = await getOrCreateMsalInstance();
		const redirect = await instance.handleRedirectPromise();
		if (redirect?.account) {
			instance.setActiveAccount(redirect.account);
			setAccount(redirect.account);
			loadPersistedScopes();
			mergeScopes(redirect.scopes);
			return;
		}

		const activeAccount = instance.getActiveAccount();
		if (activeAccount) {
			setAccount(activeAccount);
			loadPersistedScopes();
		} else {
			const allAccounts = instance.getAllAccounts();
			if (allAccounts.length > 0) {
				instance.setActiveAccount(allAccounts[0]);
				setAccount(allAccounts[0]);
				loadPersistedScopes();
			} else {
				setAccount(null);
				clearScopes();
			}
		}
	} catch (err) {
		console.error('Auth initialization failed:', err);
		error = err instanceof Error ? err.message : 'Authentication initialization failed';
	} finally {
		isInitializing = false;
	}
}

export async function login(): Promise<void> {
	if (!browser || isSigningIn) return;

	error = null;
	isSigningIn = true;
	try {
		const { signIn, redirectSignIn } = await import('#lib/auth/msal');
		if (popupBlocked) {
			await redirectSignIn();
			return;
		}
		const result = await signIn();
		if (result === 'popup-blocked') {
			popupBlocked = true;
		} else if (result) {
			setAccount(result.account);
			mergeScopes(result.scopes);
		}
	} catch (err) {
		console.error('Login failed:', err);
		error = err instanceof Error ? err.message : 'Sign-in failed';
	} finally {
		isSigningIn = false;
	}
}

export async function logout(): Promise<void> {
	if (!browser) return;

	error = null;
	try {
		const { signOut } = await import('#lib/auth/msal');
		await signOut();
		setAccount(null);
	} catch (err) {
		console.error('Logout failed:', err);
		error = err instanceof Error ? err.message : 'Sign-out failed';
	}
}

/**
 * Get an access token for the default Tier 1 scopes.
 * Used by the graph client factory.
 */
export async function getToken(forceRefresh = false): Promise<string> {
	if (!browser) throw new Error('Cannot acquire tokens during SSR');

	const { getAccessToken } = await import('#lib/auth/msal');
	return getAccessToken(forceRefresh);
}

/**
 * Get an access token with specific scopes, handling incremental
 * consent. Updates the granted scopes set.
 */
export async function getTokenWithScopes(scopes: string[]): Promise<string> {
	if (!browser) throw new Error('Cannot acquire tokens during SSR');

	const { acquireToken } = await import('#lib/auth/msal');
	const result = await acquireToken(scopes);
	mergeScopes(result.scopes);
	return result.accessToken;
}
