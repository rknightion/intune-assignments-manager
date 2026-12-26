// SPDX-License-Identifier: AGPL-3.0-only
// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { clickButton, graphFetch, mountRoute, settleRoute } from './mount-route';
import Assign from '../../src/routes/assign/+page.svelte';
import type { GraphClient } from '#lib/graph/client';
import type { BatchRequestItem } from '#lib/types/graph';
import { clearFilterCache } from '#lib/stores/filter-cache';
import { clearGroupCache } from '#lib/stores/group-cache';
import { parseCsv } from '#lib/utils/csv';
import {
	loadImportWizard,
	parseAssignmentRows,
	validateImportRows,
	type ValidatedImportRow
} from '#lib/utils/csv-assignments';

vi.mock('svelte/transition', () => ({ fly: () => ({ duration: 0 }) }));
vi.mock('$app/state', () => ({ page: { url: new URL('https://example.invalid/assign') } }));

afterEach(() => {
	clearFilterCache();
	clearGroupCache();
});

const APP_FIXTURE = {
	id: 'app-1',
	displayName: 'Fixture App',
	'@odata.type': '#microsoft.graph.win32LobApp'
};

const PROFILE_FIXTURE = {
	id: 'profile-1',
	name: 'Fixture Profile',
	platforms: 'windows10',
	technologies: 'mdm',
	settingCount: 1
};

const FILTER_FIXTURE = {
	id: 'filter-1',
	displayName: 'Fixture Filter',
	platform: 'windows10AndLater',
	rule: '(device.osVersion -startsWith "10")'
};

function delay(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function findApplyButton(): HTMLButtonElement {
	const button = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
		(el) => el.textContent.trim() === 'Apply Assignments' && !el.closest('dialog')
	);
	expect(button, 'Missing Apply Assignments button').toBeDefined();
	return button!;
}

describe('CSV validation and hydration bounded concurrency', () => {
	it('runs independent validation reads concurrently within a conservative bound', async () => {
		const groupNames = Array.from({ length: 6 }, (_, i) => `Fixture Group ${i + 1}`);
		const csv = [
			'ItemType,ItemName,ItemId,TargetType,GroupName,GroupId,Intent,FilterName,FilterId,FilterMode',
			...groupNames.flatMap((groupName) => [
				`app,Fixture App,,group,${groupName},,required,Fixture Filter,,include`,
				`profile,Fixture Profile,,group,${groupName},,required,Fixture Filter,,include`
			])
		].join('\n');

		const { rows, errors: parseErrors } = parseAssignmentRows(parseCsv(csv));
		expect(parseErrors).toEqual([]);

		let active = 0;
		let peak = 0;
		let appsActive = false;
		const overlappedWithApps = new Set<string>();
		let groupRequests = 0;

		async function track<T>(kind: string, fn: () => T): Promise<T> {
			if (appsActive && kind !== 'apps') overlappedWithApps.add(kind);
			if (kind === 'apps') appsActive = true;
			peak = Math.max(peak, ++active);
			await delay(10);
			const result = fn();
			active--;
			if (kind === 'apps') appsActive = false;
			return result;
		}

		const client = {
			fetchAll: async (path: string) => {
				if (path === '/deviceAppManagement/mobileApps') {
					return track('apps', () => [APP_FIXTURE]);
				}
				if (path === '/deviceManagement/configurationPolicies') {
					return track('profiles', () => [PROFILE_FIXTURE]);
				}
				if (path === '/deviceManagement/assignmentFilters') {
					return track('filters', () => [FILTER_FIXTURE]);
				}
				throw new Error(`Unexpected fetchAll path: ${path}`);
			},
			request: async (path: string, options?: { params?: Record<string, string> }) => {
				if (path !== '/groups') throw new Error(`Unexpected request path: ${path}`);
				groupRequests++;
				const search = options?.params?.$search ?? '';
				const matched = groupNames
					.map((displayName, i) => ({ id: `group-${i + 1}`, displayName }))
					.filter((g) => search.includes(g.displayName));
				return track('groups', () => ({ value: matched }));
			}
		} as unknown as GraphClient;

		const result = await validateImportRows(client, rows);

		expect(result.errors).toEqual([]);
		expect(result.valid).toHaveLength(12);
		expect(groupRequests).toBe(6);
		expect(result.valid[0]).toMatchObject({
			resolvedItemId: 'app-1',
			resolvedGroupId: 'group-1',
			resolvedFilterId: 'filter-1'
		});
		expect(result.valid[1]).toMatchObject({
			resolvedItemId: 'profile-1',
			resolvedGroupId: 'group-1',
			resolvedFilterId: 'filter-1'
		});
		expect(peak, 'Validation should overlap independent Graph reads').toBeGreaterThan(1);
		expect(peak, 'Validation concurrency must stay conservatively bounded').toBeLessThanOrEqual(4);
		expect(overlappedWithApps.has('profiles')).toBe(true);
		expect(overlappedWithApps.has('filters')).toBe(true);
	});

	it('hydrates unique imported item IDs with bounded concurrency and preserves order', async () => {
		const itemIds = Array.from({ length: 8 }, (_, i) => `app-${i + 1}`);
		const rows: ValidatedImportRow[] = itemIds.flatMap((id, idx) =>
			(['allDevices', 'allUsers'] as const).map((targetType) => ({
				itemType: 'app',
				itemName: `Fixture App ${idx + 1}`,
				itemId: id,
				targetType,
				groupName: '',
				groupId: '',
				intent: 'required',
				filterName: '',
				filterId: '',
				filterMode: '',
				resolvedItemId: id,
				resolvedGroupId: '',
				resolvedFilterId: null
			}))
		);

		let active = 0;
		let peak = 0;
		const requestedPaths: string[] = [];

		const client = {
			request: async (path: string) => {
				requestedPaths.push(path);
				const id = path.split('/').at(-1) ?? '';
				peak = Math.max(peak, ++active);
				// Finish app-1 slower than app-2 to prove encounter order is preserved.
				await delay(id === 'app-1' ? 25 : 8);
				active--;
				return {
					id,
					displayName: `Hydrated ${id}`,
					'@odata.type': '#microsoft.graph.win32LobApp'
				};
			}
		} as unknown as GraphClient;

		const wizard = await loadImportWizard(client, rows);

		expect(requestedPaths).toHaveLength(8);
		expect(wizard.selectedApps.map((a) => a.id)).toEqual(itemIds);
		expect(wizard.selectedGroups.map((g) => g.type)).toEqual(['allDevices', 'allUsers']);
		expect(peak, 'Hydration should fetch multiple items concurrently').toBeGreaterThan(1);
		expect(peak, 'Hydration concurrency must stay conservatively bounded').toBeLessThanOrEqual(4);
	});
});

describe('Bulk Assign wizard lazy category loading and review concurrency', () => {
	// If a broken effect loops on an empty collection, park the repeat so it cannot starve the runner.
	const parkedRequest = new Promise<Response>(() => {});

	it('loads only the active category on mount, fetches other tabs on demand, and reuses session cache', async () => {
		const requested: string[] = [];
		const counts = new Map<string, number>();
		graphFetch((url) => {
			requested.push(url.pathname);
			const nextCount = (counts.get(url.pathname) ?? 0) + 1;
			counts.set(url.pathname, nextCount);
			if (nextCount > 1) return parkedRequest;
			if (url.pathname.endsWith('/mobileApps')) return Response.json({ value: [APP_FIXTURE] });
			if (url.pathname.endsWith('/deviceConfigurations')) {
				return Response.json({ value: [{ id: 'ring-1', displayName: 'Fixture Ring' }] });
			}
			if (url.pathname.endsWith('/deviceManagementScripts')) {
				return Response.json({ value: [] });
			}
			return Response.json({ error: { message: 'Unavailable' } }, { status: 403 });
		});

		mountRoute(Assign);
		await settleRoute();

		expect(requested).toEqual(['/beta/deviceAppManagement/mobileApps']);
		expect(document.body.textContent).toContain('Fixture App');

		// Switch to Update Rings — fetches only update rings on demand
		clickButton('Update Rings');
		await settleRoute();
		expect(requested).toEqual([
			'/beta/deviceAppManagement/mobileApps',
			'/beta/deviceManagement/deviceConfigurations'
		]);
		expect(document.body.textContent).toContain('Fixture Ring');

		// Revisit Apps and Update Rings — no duplicate fetches
		clickButton('Apps');
		await settleRoute();
		clickButton('Update Rings');
		await settleRoute();
		expect(requested).toHaveLength(2);

		// Empty category (Scripts) is fetched once and cached as loaded
		clickButton('Scripts');
		await settleRoute();
		expect(requested).toEqual([
			'/beta/deviceAppManagement/mobileApps',
			'/beta/deviceManagement/deviceConfigurations',
			'/beta/deviceManagement/deviceManagementScripts'
		]);
		clickButton('Apps');
		await settleRoute();
		clickButton('Scripts');
		await settleRoute();
		expect(requested).toHaveLength(3);
	});

	it('starts the review assignment batch without waiting for cold filter loading', async () => {
		const pendingFilters = Promise.withResolvers<Response>();
		let filterRequests = 0;
		let batchRequests = 0;
		let filtersResolved = false;
		let batchStartedWhileFiltersPending = false;

		graphFetch((url, init) => {
			if (url.pathname.endsWith('/mobileApps')) {
				return Response.json({ value: [APP_FIXTURE] });
			}
			if (url.pathname.endsWith('/assignmentFilters')) {
				filterRequests++;
				return pendingFilters.promise;
			}
			if (url.pathname.endsWith('/$batch')) {
				batchRequests++;
				if (!filtersResolved) batchStartedWhileFiltersPending = true;
				const { requests } = JSON.parse(String(init?.body)) as { requests: BatchRequestItem[] };
				return Response.json({
					responses: requests.map(({ id }) => ({
						id,
						status: 200,
						body: {
							value: [
								{
									id: 'existing-1',
									intent: 'available',
									target: {
										'@odata.type': '#microsoft.graph.allDevicesAssignmentTarget',
										deviceAndAppManagementAssignmentFilterId: FILTER_FIXTURE.id,
										deviceAndAppManagementAssignmentFilterType: 'include'
									}
								}
							]
						}
					}))
				});
			}
			return Response.json({ error: { message: 'Unavailable' } }, { status: 403 });
		});

		mountRoute(Assign);
		await settleRoute();
		document.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
		await settleRoute();
		clickButton('Next');
		await settleRoute();
		const allDevices = [...document.querySelectorAll('label')].find((l) =>
			l.textContent.includes('All Devices')
		)!;
		allDevices.querySelector('input')!.click();
		await settleRoute();
		clickButton('Next');
		await settleRoute();
		clickButton('Review Changes');
		await settleRoute();

		expect(filterRequests).toBe(1);
		expect(batchRequests, 'Review batch must not wait for cold filter loading').toBe(1);
		expect(batchStartedWhileFiltersPending).toBe(true);
		expect(findApplyButton().disabled).toBe(true);

		filtersResolved = true;
		pendingFilters.resolve(Response.json({ value: [FILTER_FIXTURE] }));
		await settleRoute();

		expect(findApplyButton().disabled).toBe(false);
		clickButton('Change Preview');
		await settleRoute();
		expect(document.body.textContent).toContain('Fixture Filter');
	});

	it('still performs a fresh assignment fetch before replacement write instead of reusing review snapshot', async () => {
		const groupExisting = '00000000-0000-4000-8000-000000000201';
		const groupAddedAfterReview = '00000000-0000-4000-8000-000000000202';

		let getBatchCount = 0;
		let postedBody: {
			mobileAppAssignments: Array<{ target: { '@odata.type': string; groupId?: string } }>;
		} | null = null;

		graphFetch((url, init) => {
			if (url.pathname.endsWith('/mobileApps')) {
				return Response.json({ value: [APP_FIXTURE] });
			}
			if (url.pathname.endsWith('/assignmentFilters')) {
				return Response.json({ value: [] });
			}
			if (url.pathname.endsWith('/$batch')) {
				const { requests } = JSON.parse(String(init?.body)) as { requests: BatchRequestItem[] };
				if (requests[0].url.startsWith('/groups/')) {
					return Response.json({
						responses: requests.map(({ id }) => ({
							id,
							status: 200,
							body: { id: groupExisting, displayName: 'Fixture Existing Group' }
						}))
					});
				}
				if (requests[0].method === 'GET') {
					getBatchCount++;
					const assignments =
						getBatchCount === 1
							? [
									{
										id: 'a-1',
										intent: 'available',
										target: {
											'@odata.type': '#microsoft.graph.groupAssignmentTarget',
											groupId: groupExisting,
											deviceAndAppManagementAssignmentFilterId: null,
											deviceAndAppManagementAssignmentFilterType: 'none'
										}
									}
								]
							: [
									{
										id: 'a-1',
										intent: 'available',
										target: {
											'@odata.type': '#microsoft.graph.groupAssignmentTarget',
											groupId: groupExisting,
											deviceAndAppManagementAssignmentFilterId: null,
											deviceAndAppManagementAssignmentFilterType: 'none'
										}
									},
									{
										id: 'a-2',
										intent: 'required',
										target: {
											'@odata.type': '#microsoft.graph.groupAssignmentTarget',
											groupId: groupAddedAfterReview,
											deviceAndAppManagementAssignmentFilterId: null,
											deviceAndAppManagementAssignmentFilterType: 'none'
										}
									}
								];
					return Response.json({
						responses: requests.map(({ id }) => ({
							id,
							status: 200,
							body: { value: assignments }
						}))
					});
				}
				postedBody = requests[0].body as typeof postedBody;
				return Response.json({
					responses: requests.map(({ id }) => ({ id, status: 204, body: null }))
				});
			}
			return Response.json({ error: { message: 'Unavailable' } }, { status: 403 });
		});

		mountRoute(Assign);
		await settleRoute();
		document.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
		await settleRoute();
		clickButton('Next');
		await settleRoute();
		const allDevices = [...document.querySelectorAll('label')].find((l) =>
			l.textContent.includes('All Devices')
		)!;
		allDevices.querySelector('input')!.click();
		await settleRoute();
		clickButton('Next');
		await settleRoute();
		clickButton('Review Changes');
		await settleRoute();

		expect(getBatchCount).toBe(1);
		findApplyButton().click();
		await settleRoute();
		const confirm = [...document.querySelectorAll<HTMLButtonElement>('dialog[open] button')].find(
			(b) => b.textContent.trim() === 'Apply Assignments'
		)!;
		confirm.click();
		await settleRoute();

		expect(getBatchCount, 'Apply must re-fetch live assignments before POST /assign').toBe(2);
		expect(postedBody).not.toBeNull();
		expect(
			postedBody!.mobileAppAssignments.map((a) => a.target.groupId ?? a.target['@odata.type'])
		).toEqual([
			groupExisting,
			groupAddedAfterReview,
			'#microsoft.graph.allDevicesAssignmentTarget'
		]);
	});
});
