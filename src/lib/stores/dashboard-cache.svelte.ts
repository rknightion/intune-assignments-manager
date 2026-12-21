// SPDX-License-Identifier: AGPL-3.0-only

import type { AuditEvent } from '#lib/types/graph';

const CACHE_KEY = 'dashboard-cache';
const CACHE_TTL = 15 * 60 * 1000; // 15 minutes

export type CountKey = 'apps' | 'profiles' | 'compliance' | 'security';

interface DashboardCacheData {
	account: string;
	/** Counts that stopped at the page cap and are therefore lower bounds. */
	partial: CountKey[];
	appCount: number;
	profileCount: number;
	complianceCount: number;
	securityCount: number;
	recentActivity: AuditEvent[];
	timestamp: number;
}

function createDashboardCache() {
	let appCount = $state<number | null>(null);
	let profileCount = $state<number | null>(null);
	let complianceCount = $state<number | null>(null);
	let securityCount = $state<number | null>(null);
	let recentActivity = $state<AuditEvent[]>([]);
	let loading = $state(false);
	let error = $state<string | null>(null);
	let partial = $state<CountKey[]>([]);
	let account: string | null = null;

	function resetData() {
		appCount = null;
		profileCount = null;
		complianceCount = null;
		securityCount = null;
		recentActivity = [];
		partial = [];
		error = null;
	}

	function removeStored() {
		try {
			localStorage.removeItem(CACHE_KEY);
		} catch {
			// ignore
		}
	}

	function markPartial(key: CountKey, truncated: boolean) {
		const others = partial.filter((k) => k !== key);
		partial = truncated ? [...others, key] : others;
	}

	/** The stored entry, unless it has expired or belongs to someone else. */
	function readStored(): DashboardCacheData | null {
		try {
			const raw = localStorage.getItem(CACHE_KEY);
			if (!raw) return null;
			const data: DashboardCacheData = JSON.parse(raw);
			if (data.account === account && Date.now() - data.timestamp <= CACHE_TTL) return data;
		} catch {
			// Corrupt data; discard below
		}
		removeStored();
		return null;
	}

	function loadFromLocalStorage(): boolean {
		const data = readStored();
		if (!data) return false;
		appCount = data.appCount;
		profileCount = data.profileCount;
		complianceCount = data.complianceCount;
		securityCount = data.securityCount;
		recentActivity = data.recentActivity;
		partial = data.partial ?? [];
		return true;
	}

	function saveToLocalStorage() {
		if (account === null || appCount === null || profileCount === null) return;
		const data: DashboardCacheData = {
			account,
			partial,
			appCount: appCount ?? 0,
			profileCount: profileCount ?? 0,
			complianceCount: complianceCount ?? 0,
			securityCount: securityCount ?? 0,
			recentActivity,
			timestamp: Date.now()
		};
		try {
			localStorage.setItem(CACHE_KEY, JSON.stringify(data));
		} catch {
			// localStorage full or unavailable
		}
	}

	return {
		get appCount() {
			return appCount;
		},
		get profileCount() {
			return profileCount;
		},
		get complianceCount() {
			return complianceCount;
		},
		get securityCount() {
			return securityCount;
		},
		get recentActivity() {
			return recentActivity;
		},
		get loading() {
			return loading;
		},
		get error() {
			return error;
		},

		loadFromLocalStorage,

		isPartial(key: CountKey) {
			return partial.includes(key);
		},

		/** Called on every account change, including sign-out (`null`). */
		useAccount(id: string | null) {
			if (id !== account) {
				account = id;
				resetData();
			}
			readStored();
		},

		setLoading(v: boolean) {
			loading = v;
		},

		setError(e: string | null) {
			error = e;
		},

		setCounts(
			apps: number,
			profiles: number,
			compliance: number,
			security: number,
			truncated: CountKey[] = []
		) {
			partial = truncated;
			appCount = apps;
			profileCount = profiles;
			complianceCount = compliance;
			securityCount = security;
			saveToLocalStorage();
		},

		setRecentActivity(events: AuditEvent[]) {
			recentActivity = events;
			saveToLocalStorage();
		},

		/** Update app/profile counts as a side-effect from list pages */
		updateAppCount(count: number, truncated = false) {
			appCount = count;
			markPartial('apps', truncated);
			saveToLocalStorage();
		},

		updateProfileCount(count: number, truncated = false) {
			profileCount = count;
			markPartial('profiles', truncated);
			saveToLocalStorage();
		},

		clearCache() {
			resetData();
			removeStored();
		}
	};
}

export const dashboardCache = createDashboardCache();
