// SPDX-License-Identifier: AGPL-3.0-only

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createGraphClient, type GraphClient } from '#lib/graph/client';

const msal = vi.hoisted(() => ({
	active: null as null | { homeAccountId: string },
	scopes: [] as string[]
}));

vi.mock('#lib/auth/msal', () => ({
	getOrCreateMsalInstance: async () => ({
		handleRedirectPromise: async () => null,
		getActiveAccount: () => msal.active,
		getAllAccounts: () => [],
		setActiveAccount: () => {}
	}),
	signIn: async () => ({ account: msal.active, scopes: msal.scopes, accessToken: 'token' }),
	redirectSignIn: async () => {
		throw new Error('Unexpected redirect during a session-cache test');
	},
	signOut: async () => {}
}));

const stored = new Map<string, string>();
vi.stubGlobal('localStorage', {
	getItem: (key: string) => stored.get(key) ?? null,
	setItem: (key: string, value: string) => void stored.set(key, value),
	removeItem: (key: string) => void stored.delete(key)
});

async function freshStores() {
	vi.resetModules();
	const auth = await import('#lib/stores/auth.svelte');
	const { dashboardCache } = await import('#lib/stores/dashboard-cache.svelte');
	return { ...auth, dashboardCache };
}

async function signIn(stores: Awaited<ReturnType<typeof freshStores>>, id: string, scope: string) {
	msal.active = { homeAccountId: id };
	msal.scopes = [scope];
	await stores.login();
}

beforeEach(() => {
	stored.clear();
	msal.active = null;
});

describe('dashboard data and consent hints', () => {
	it('are removed on sign-out', async () => {
		const stores = await freshStores();
		await signIn(stores, 'first', 'Scope.First');
		stores.dashboardCache.setCounts(1, 2, 3, 4);

		await stores.logout();

		expect(stores.dashboardCache.appCount).toBeNull();
		expect([...stored.values()]).toEqual([]);
	});

	it('do not carry over when another account signs in', async () => {
		const stores = await freshStores();
		await signIn(stores, 'first', 'Scope.First');
		stores.dashboardCache.setCounts(1, 2, 3, 4);

		await signIn(stores, 'second', 'Scope.Second');

		expect(stores.dashboardCache.appCount).toBeNull();
		expect(stores.dashboardCache.loadFromLocalStorage()).toBe(false);
		expect(stores.auth.grantedScopes).toEqual(['Scope.Second']);
	});

	it('are not restored for a different account after a reload', async () => {
		const before = await freshStores();
		await signIn(before, 'first', 'Scope.First');
		before.dashboardCache.setCounts(1, 2, 3, 4);

		msal.active = { homeAccountId: 'second' };
		const after = await freshStores();
		await after.initAuth();

		expect(after.dashboardCache.loadFromLocalStorage()).toBe(false);
		expect(after.auth.grantedScopes).toEqual([]);
	});

	it('are restored for the same account after a reload', async () => {
		const before = await freshStores();
		await signIn(before, 'first', 'Scope.First');
		before.dashboardCache.setCounts(1, 2, 3, 4);

		const after = await freshStores();
		await after.initAuth();

		expect(after.dashboardCache.loadFromLocalStorage()).toBe(true);
		expect(after.dashboardCache.appCount).toBe(1);
		expect(after.auth.grantedScopes).toEqual(['Scope.First']);
	});
});

describe('group names', () => {
	it('are looked up again after a temporary failure, but not after a 404', async () => {
		const { resolveGroupNames } = await import('#lib/stores/group-cache');
		let healthy = false;
		const batch = vi.fn(async (requests: { id: string; url: string }[]) =>
			requests.map(({ id, url }) => {
				if (url.includes('gone')) return { id, status: 404 };
				return healthy
					? { id, status: 200, body: { id: 'busy', displayName: 'Finance' } }
					: { id, status: 429 };
			})
		);
		const client = { batch } as unknown as GraphClient;

		await resolveGroupNames(client, ['busy', 'gone']);
		healthy = true;
		const names = await resolveGroupNames(client, ['busy', 'gone']);

		expect(names.get('busy')).toBe('Finance');
		expect(batch.mock.calls[1][0]).toHaveLength(1);
	});
});

describe('page cap', () => {
	it('tells the caller when pages were left unread', async () => {
		const link = 'https://graph.microsoft.com/beta/things?$skiptoken=2';
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response(JSON.stringify({ value: [1], '@odata.nextLink': link })))
		);
		const onTruncated = vi.fn();

		const items = await createGraphClient(async () => 'token').fetchAll('/things', {
			maxPages: 2,
			onTruncated
		} as never);

		expect(items).toEqual([1, 1]);
		expect(onTruncated).toHaveBeenCalledTimes(1);
		vi.unstubAllGlobals();
	});
});
