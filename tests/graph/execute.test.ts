// SPDX-License-Identifier: AGPL-3.0-only

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGraphClient } from '#lib/graph/client';
import { executeBulkAssignment } from '#lib/graph/execute';
import type { BatchRequestItem, BatchResponseItem } from '#lib/types/graph';
import type { BulkProgress } from '#lib/types/wizard';
import fixtures from '../fixtures/graph-assignments.json';

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(body === undefined ? null : JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' }
	});
}

const APP_ID = '00000000-0000-4000-8000-000000000101';
const PROFILE_ID = '00000000-0000-4000-8000-000000000102';
const COMPLIANCE_ID = '00000000-0000-4000-8000-000000000103';
const REMEDIATION_ID = '00000000-0000-4000-8000-000000000104';
const SCRIPT_ID = '00000000-0000-4000-8000-000000000105';
const SECURITY_ID = '00000000-0000-4000-8000-000000000108';
const UPDATE_RING_ID = '00000000-0000-4000-8000-000000000109';

const GROUP_EXISTING = '00000000-0000-4000-8000-000000000201';
const GROUP_EXISTING_EXCLUSION = '00000000-0000-4000-8000-000000000202';
const GROUP_NEW = '00000000-0000-4000-8000-000000000203';
const FILTER_ID = '00000000-0000-4000-8000-000000000301';

describe('executeBulkAssignment contract', () => {
	const originalFetch = globalThis.fetch;

	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		globalThis.fetch = originalFetch;
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('preserves confirmed assignments when the second write chunk throws', async () => {
		const items = Array.from({ length: 21 }, (_, i) => ({
			id: `a${i}`,
			displayName: `Fixture ${i}`,
			kind: 'app' as const
		}));
		globalThis.fetch = async (_url, init) => {
			const { requests } = JSON.parse(String(init?.body)) as { requests: BatchRequestItem[] };
			if (requests[0].method === 'GET')
				return jsonResponse({
					responses: requests.map(({ id }) => ({ id, status: 200, body: { value: [] } }))
				});
			if (requests[0].id === 'a20') throw new Error('Disconnected');
			return jsonResponse({ responses: requests.map(({ id }) => ({ id, status: 204 })) });
		};
		const result = await executeBulkAssignment({
			client: createGraphClient(async () => 'token'),
			items,
			groups: [{ type: 'allDevices', displayName: 'All Devices' }],
			exclusionGroups: [],
			intent: 'required',
			filter: null,
			conflicts: [],
			replaceMode: false,
			replaceConfig: { appIntents: [], policyInclusions: false, policyExclusions: false }
		});
		expect(result.totalSuccess).toBe(20);
		expect(result.results.find((r) => r.itemId === 'a20')).toMatchObject({
			status: 'error',
			error: expect.stringMatching(/unknown outcome/i)
		});
	});

	it('fetches existing assignments, merges new targets without dropping existing ones, and applies kind-specific Graph payloads', async () => {
		const postedBatches: BatchRequestItem[][] = [];
		const fetchedBatches: BatchRequestItem[][] = [];

		const fetchSpy = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
			const payload = JSON.parse(String(init?.body)) as { requests: BatchRequestItem[] };
			const first = payload.requests[0];

			if (first.method === 'GET') {
				fetchedBatches.push(payload.requests);
				const responses: BatchResponseItem[] = payload.requests.map((req) => {
					if (req.id === APP_ID) {
						return { id: req.id, status: 200, body: fixtures.appAssignments };
					}
					if (req.id === COMPLIANCE_ID) {
						return { id: req.id, status: 200, body: fixtures.complianceAssignments };
					}
					if (req.id === REMEDIATION_ID) {
						return { id: req.id, status: 200, body: fixtures.remediationAssignments };
					}
					if (req.id === SCRIPT_ID) {
						return { id: req.id, status: 200, body: fixtures.scriptAssignments };
					}
					return { id: req.id, status: 200, body: fixtures.profileAssignments };
				});
				return jsonResponse({ responses });
			}

			postedBatches.push(payload.requests);
			return jsonResponse({
				responses: payload.requests.map((req) => ({ id: req.id, status: 204, body: null }))
			});
		});
		globalThis.fetch = fetchSpy as unknown as typeof fetch;

		const progressEvents: BulkProgress[] = [];
		const client = createGraphClient(async () => 'token-bulk');

		const result = await executeBulkAssignment({
			client,
			items: [
				{ kind: 'app', id: APP_ID, displayName: 'Example VPN Client' },
				{ kind: 'profile', id: PROFILE_ID, displayName: 'Baseline Profile' },
				{ kind: 'compliance', id: COMPLIANCE_ID, displayName: 'Baseline Compliance' },
				{ kind: 'security', id: SECURITY_ID, displayName: 'Firewall Policy' },
				{ kind: 'updateRing', id: UPDATE_RING_ID, displayName: 'Prod Ring' },
				{ kind: 'remediation', id: REMEDIATION_ID, displayName: 'Cert Check' },
				{ kind: 'script', id: SCRIPT_ID, displayName: 'Inventory Script' }
			],
			groups: [{ type: 'group', groupId: GROUP_NEW, displayName: 'Pilot Devices' }],
			exclusionGroups: [],
			intent: 'required',
			filter: { filterId: FILTER_ID, filterName: 'Corp Windows', filterType: 'include' },
			conflicts: [],
			replaceMode: false,
			replaceConfig: { appIntents: [], policyInclusions: false, policyExclusions: false },
			onProgress: (p) => progressEvents.push(p)
		});

		expect(result.totalSuccess).toBe(7);
		expect(result.totalError).toBe(0);
		expect(fetchedBatches).toHaveLength(1);
		expect(postedBatches).toHaveLength(1);

		const applyById = new Map(postedBatches[0].map((r) => [r.id, r]));

		// App: preserves existing 3 targets and adds GROUP_NEW under mobileAppAssignments
		const appPost = applyById.get(APP_ID);
		expect(appPost?.url).toBe(`/deviceAppManagement/mobileApps/${APP_ID}/assign`);
		const appBody = appPost?.body as {
			mobileAppAssignments: Array<{ intent: string; target: { groupId?: string } }>;
		};
		expect(appBody.mobileAppAssignments).toHaveLength(4);
		expect(
			appBody.mobileAppAssignments.find((a) => a.target.groupId === GROUP_EXISTING)?.intent
		).toBe('available');
		expect(appBody.mobileAppAssignments.find((a) => a.target.groupId === GROUP_NEW)).toMatchObject({
			intent: 'required',
			target: {
				'@odata.type': '#microsoft.graph.groupAssignmentTarget',
				groupId: GROUP_NEW,
				deviceAndAppManagementAssignmentFilterId: FILTER_ID,
				deviceAndAppManagementAssignmentFilterType: 'include'
			}
		});

		// Compliance: preserves All Devices and adds GROUP_NEW under assignments
		const compliancePost = applyById.get(COMPLIANCE_ID);
		expect(compliancePost?.url).toBe(
			`/deviceManagement/deviceCompliancePolicies/${COMPLIANCE_ID}/assign`
		);
		expect(
			(compliancePost?.body as { assignments: unknown[] } | undefined)?.assignments
		).toHaveLength(2);

		// Security & Profile use configurationPolicies; UpdateRing uses deviceConfigurations
		expect(applyById.get(PROFILE_ID)?.url).toBe(
			`/deviceManagement/configurationPolicies/${PROFILE_ID}/assign`
		);
		expect(applyById.get(SECURITY_ID)?.url).toBe(
			`/deviceManagement/configurationPolicies/${SECURITY_ID}/assign`
		);
		expect(applyById.get(UPDATE_RING_ID)?.url).toBe(
			`/deviceManagement/deviceConfigurations/${UPDATE_RING_ID}/assign`
		);

		// Only new targets opt into remediation by default.
		const remediationPost = applyById.get(REMEDIATION_ID);
		expect(remediationPost?.url).toBe(
			`/deviceManagement/deviceHealthScripts/${REMEDIATION_ID}/assign`
		);
		const remBody = remediationPost?.body as {
			deviceHealthScriptAssignments: Array<{ runRemediationScript?: boolean }>;
		};
		expect(remBody.deviceHealthScriptAssignments).toHaveLength(2);
		expect(remBody.deviceHealthScriptAssignments[0]).not.toHaveProperty('runRemediationScript');
		expect(remBody.deviceHealthScriptAssignments[1].runRemediationScript).toBe(true);

		// Script: deviceManagementScriptAssignments
		const scriptPost = applyById.get(SCRIPT_ID);
		expect(scriptPost?.url).toBe(`/deviceManagement/deviceManagementScripts/${SCRIPT_ID}/assign`);
		expect(
			(scriptPost?.body as { deviceManagementScriptAssignments: unknown[] } | undefined)
				?.deviceManagementScriptAssignments
		).toHaveLength(1);

		expect(progressEvents.map((p) => p.phase)).toContain('fetching');
		expect(progressEvents.map((p) => p.phase)).toContain('merging');
		expect(progressEvents.map((p) => p.phase)).toContain('applying');
	});

	it.each([
		['app', 'mobileApps', 'mobileAppAssignments'],
		['profile', 'configurationPolicies', 'assignments'],
		['security', 'configurationPolicies', 'assignments'],
		['compliance', 'deviceCompliancePolicies', 'assignments'],
		['updateRing', 'deviceConfigurations', 'assignments'],
		['remediation', 'deviceHealthScripts', 'deviceHealthScriptAssignments'],
		['script', 'deviceManagementScripts', 'deviceManagementScriptAssignments']
	] as const)(
		'resubmits both pages for %s and preserves target metadata',
		async (kind, collection, field) => {
			const settings = { notifications: 'showAll' };
			const runSchedule = { interval: 3, useUtc: true };
			const metadata =
				kind === 'app'
					? { settings }
					: kind === 'remediation'
						? { runRemediationScript: false, runSchedule }
						: {};
			const first = { ...fixtures.appAssignments.value[0], ...metadata };
			const second = fixtures.appAssignments.value[1];
			const link = 'https://graph.microsoft.com/beta/next';
			const page = { value: [first], '@odata.nextLink': link };
			let posted: unknown;
			let capped = false;
			globalThis.fetch = async (url, init) => {
				if (String(url) === link) return jsonResponse(capped ? page : { value: [second] });
				if (String(url).endsWith(`/${collection}/item/assignments`)) return jsonResponse(page);
				if (!String(url).endsWith('/$batch')) return jsonResponse({}, 404);
				const [req] = (JSON.parse(String(init?.body)) as { requests: BatchRequestItem[] }).requests;
				if (req.method === 'POST') posted = req.body;
				return jsonResponse({ responses: [{ id: req.id, status: 200, body: page }] });
			};
			const run = () =>
				executeBulkAssignment({
					client: createGraphClient(async () => 'token'),
					items: [{ kind, id: 'item', displayName: kind }],
					groups: [{ type: 'group', groupId: GROUP_EXISTING, displayName: 'Existing' }],
					exclusionGroups: [],
					intent: 'required',
					filter: null,
					conflicts: [],
					replaceMode: false,
					replaceConfig: { appIntents: [], policyInclusions: false, policyExclusions: false }
				});
			expect((await run()).totalSuccess).toBe(1);
			expect(posted).toMatchObject({
				[field]: [{ target: first.target, ...metadata }, { target: second.target }]
			});
			posted = undefined;
			capped = true;
			expect((await run()).totalError).toBe(1);
			expect(posted).toBeUndefined();
		}
	);

	it.each([
		{ scenario: 'missing body', body: undefined },
		{ scenario: 'missing collection', body: {} },
		{ scenario: 'non-array collection', body: { value: {} } },
		{ scenario: 'invalid assignment', body: { value: [null] } }
	])('refuses replacement ($scenario) but accepts an empty list', async ({ body }) => {
		const posted: string[] = [];
		globalThis.fetch = async (_url, init) => {
			const { requests } = JSON.parse(String(init?.body)) as { requests: BatchRequestItem[] };
			if (requests[0].method === 'GET') {
				return jsonResponse({
					responses: [
						{ id: APP_ID, status: 200, body },
						{ id: PROFILE_ID, status: 200, body: { value: [] } }
					]
				});
			}
			posted.push(...requests.map((r) => r.id));
			return jsonResponse({ responses: requests.map(({ id }) => ({ id, status: 204 })) });
		};
		const result = await executeBulkAssignment({
			client: createGraphClient(async () => 'token'),
			items: [
				{ kind: 'app', id: APP_ID, displayName: 'Invalid' },
				{ kind: 'profile', id: PROFILE_ID, displayName: 'Empty' }
			],
			groups: [{ type: 'group', groupId: GROUP_NEW, displayName: 'New' }],
			exclusionGroups: [],
			intent: 'required',
			filter: null,
			conflicts: [],
			replaceMode: false,
			replaceConfig: { appIntents: [], policyInclusions: false, policyExclusions: false }
		});
		expect(posted).toEqual([PROFILE_ID]);
		expect(result.results).toContainEqual(
			expect.objectContaining({ itemId: APP_ID, status: 'error' })
		);
		expect(result.totalSuccess).toBe(1);
	});

	it('never POSTs /assign when Phase A fetch fails or is omitted from batch response', async () => {
		const postedUrls: string[] = [];

		const fetchSpy = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
			const payload = JSON.parse(String(init?.body)) as { requests: BatchRequestItem[] };
			if (payload.requests[0].method === 'GET') {
				return jsonResponse({
					responses: [
						{ id: APP_ID, status: 404, body: fixtures.errors.notFound },
						{ id: PROFILE_ID, status: 200, body: fixtures.profileAssignments }
						// COMPLIANCE_ID intentionally omitted to test missing batch response guard
					]
				});
			}

			for (const req of payload.requests) {
				postedUrls.push(req.url);
			}
			return jsonResponse({
				responses: payload.requests.map((req) => ({ id: req.id, status: 204, body: null }))
			});
		});
		globalThis.fetch = fetchSpy as unknown as typeof fetch;

		const client = createGraphClient(async () => 'token-guard');
		const result = await executeBulkAssignment({
			client,
			items: [
				{ kind: 'app', id: APP_ID, displayName: 'Failed Fetch App' },
				{ kind: 'compliance', id: COMPLIANCE_ID, displayName: 'Missing Response Policy' },
				{ kind: 'profile', id: PROFILE_ID, displayName: 'Healthy Profile' }
			],
			groups: [{ type: 'group', groupId: GROUP_NEW, displayName: 'Pilot Devices' }],
			exclusionGroups: [],
			intent: 'required',
			filter: null,
			conflicts: [],
			replaceMode: false,
			replaceConfig: { appIntents: [], policyInclusions: false, policyExclusions: false }
		});

		expect(postedUrls).toEqual([`/deviceManagement/configurationPolicies/${PROFILE_ID}/assign`]);
		expect(result.totalSuccess).toBe(1);
		expect(result.totalError).toBe(2);
		expect(result.results.find((r) => r.itemId === APP_ID)).toMatchObject({
			status: 'error',
			error: 'Fetch failed (404): Assignment resource not found'
		});
		expect(result.results.find((r) => r.itemId === COMPLIANCE_ID)).toMatchObject({
			status: 'error',
			error: 'No response received from batch request'
		});
	});

	it('falls back to individual assignment fetch when batch response carries @odata.nextLink and aborts apply if fallback fails', async () => {
		const postedIds: string[] = [];
		let fallbackShouldFail = false;

		const fetchSpy = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
			const urlStr = String(url);
			if (urlStr.endsWith('/$batch')) {
				const payload = JSON.parse(String(init?.body)) as { requests: BatchRequestItem[] };
				if (payload.requests[0].method === 'GET') {
					return jsonResponse({
						responses: [{ id: APP_ID, status: 200, body: fixtures.appAssignmentsPagedTrigger }]
					});
				}
				for (const req of payload.requests) postedIds.push(req.id);
				return jsonResponse({
					responses: payload.requests.map((req) => ({ id: req.id, status: 204, body: null }))
				});
			}

			if (urlStr.includes(`/mobileApps/${APP_ID}/assignments`)) {
				if (fallbackShouldFail) {
					return jsonResponse(fixtures.errors.serverError, 500);
				}
				return jsonResponse(fixtures.appAssignments);
			}

			return jsonResponse({}, 404);
		});
		globalThis.fetch = fetchSpy as unknown as typeof fetch;

		const client = createGraphClient(async () => 'token-fallback');

		// Success path: fallback fetches full 3 existing assignments before adding GROUP_NEW
		const okResult = await executeBulkAssignment({
			client,
			items: [{ kind: 'app', id: APP_ID, displayName: 'Example VPN Client' }],
			groups: [{ type: 'group', groupId: GROUP_NEW, displayName: 'Pilot Devices' }],
			exclusionGroups: [],
			intent: 'required',
			filter: null,
			conflicts: [],
			replaceMode: false,
			replaceConfig: { appIntents: [], policyInclusions: false, policyExclusions: false }
		});
		expect(okResult.totalSuccess).toBe(1);
		expect(postedIds).toEqual([APP_ID]);

		// Failure path: paginated fallback throws, so POST /assign is never called
		postedIds.length = 0;
		fallbackShouldFail = true;
		const failResult = await executeBulkAssignment({
			client,
			items: [{ kind: 'app', id: APP_ID, displayName: 'Example VPN Client' }],
			groups: [{ type: 'group', groupId: GROUP_NEW, displayName: 'Pilot Devices' }],
			exclusionGroups: [],
			intent: 'required',
			filter: null,
			conflicts: [],
			replaceMode: false,
			replaceConfig: { appIntents: [], policyInclusions: false, policyExclusions: false }
		});
		expect(postedIds).toEqual([]);
		expect(failResult.totalError).toBe(1);
		expect(failResult.results[0].error).toContain('Paginated fetch failed');
	});

	it('respects conflict skip resolution and replace mode category boundaries', async () => {
		const postedPayloads = new Map<string, unknown>();

		const fetchSpy = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
			const payload = JSON.parse(String(init?.body)) as { requests: BatchRequestItem[] };
			if (payload.requests[0].method === 'GET') {
				return jsonResponse({
					responses: [
						{ id: APP_ID, status: 200, body: fixtures.appAssignments },
						{ id: PROFILE_ID, status: 200, body: fixtures.profileAssignments }
					]
				});
			}

			for (const req of payload.requests) {
				postedPayloads.set(req.id, req.body);
			}
			return jsonResponse({
				responses: payload.requests.map((req) => ({ id: req.id, status: 204, body: null }))
			});
		});
		globalThis.fetch = fetchSpy as unknown as typeof fetch;

		const client = createGraphClient(async () => 'token-merge');

		// 1) Conflict skip preserves existing GROUP_EXISTING ('available') while adding GROUP_NEW ('required')
		await executeBulkAssignment({
			client,
			items: [{ kind: 'app', id: APP_ID, displayName: 'Example VPN Client' }],
			groups: [
				{ type: 'group', groupId: GROUP_EXISTING, displayName: 'Existing Group' },
				{ type: 'group', groupId: GROUP_NEW, displayName: 'New Group' }
			],
			exclusionGroups: [],
			intent: 'required',
			filter: null,
			conflicts: [{ itemId: APP_ID, targetKey: `group::${GROUP_EXISTING}`, resolution: 'skip' }],
			replaceMode: false,
			replaceConfig: { appIntents: [], policyInclusions: false, policyExclusions: false }
		});

		const skippedAppBody = postedPayloads.get(APP_ID) as {
			mobileAppAssignments: Array<{ intent: string; target: { groupId?: string } }>;
		};
		expect(
			skippedAppBody.mobileAppAssignments.find((a) => a.target.groupId === GROUP_EXISTING)?.intent
		).toBe('available');
		expect(
			skippedAppBody.mobileAppAssignments.find((a) => a.target.groupId === GROUP_NEW)?.intent
		).toBe('required');

		// 2) Replace mode: app replaces only 'available' intent; policy replaces inclusions only
		postedPayloads.clear();
		await executeBulkAssignment({
			client,
			items: [
				{ kind: 'app', id: APP_ID, displayName: 'Example VPN Client' },
				{ kind: 'profile', id: PROFILE_ID, displayName: 'Baseline Profile' }
			],
			groups: [{ type: 'group', groupId: GROUP_NEW, displayName: 'New Group' }],
			exclusionGroups: [],
			intent: 'available',
			filter: null,
			conflicts: [],
			replaceMode: true,
			replaceConfig: {
				appIntents: ['available'],
				policyInclusions: true,
				policyExclusions: false
			}
		});

		const replacedAppBody = postedPayloads.get(APP_ID) as {
			mobileAppAssignments: Array<{ target: { '@odata.type': string; groupId?: string } }>;
		};
		// GROUP_EXISTING ('available') removed, allUsers ('required') + exclusion ('required') + GROUP_NEW kept
		expect(
			replacedAppBody.mobileAppAssignments.map((a) => a.target.groupId ?? a.target['@odata.type'])
		).toEqual([
			'#microsoft.graph.allLicensedUsersAssignmentTarget',
			GROUP_EXISTING_EXCLUSION,
			GROUP_NEW
		]);

		const replacedProfileBody = postedPayloads.get(PROFILE_ID) as {
			assignments: Array<{ target: { '@odata.type': string; groupId?: string } }>;
		};
		// Old inclusion (GROUP_EXISTING) removed, old exclusion (GROUP_EXISTING_EXCLUSION) preserved, GROUP_NEW added
		expect(replacedProfileBody.assignments.map((a) => a.target.groupId)).toEqual([
			GROUP_EXISTING_EXCLUSION,
			GROUP_NEW
		]);
	});

	it('retries Phase C 5xx with backoff but never repeats a 4xx or an unconfirmed write', async () => {
		let applyAttempt = 0;
		const posted: string[] = [];

		const fetchSpy = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
			const payload = JSON.parse(String(init?.body)) as { requests: BatchRequestItem[] };
			if (payload.requests[0].method === 'GET') {
				return jsonResponse({
					responses: [
						{ id: APP_ID, status: 200, body: fixtures.appAssignments },
						{ id: PROFILE_ID, status: 200, body: fixtures.profileAssignments },
						{ id: SCRIPT_ID, status: 200, body: fixtures.scriptAssignments }
					]
				});
			}

			posted.push(...payload.requests.map((r) => r.id));
			applyAttempt++;
			return jsonResponse({
				responses: payload.requests
					.filter((req) => req.id !== SCRIPT_ID)
					.map((req) => {
						if (req.id === PROFILE_ID) {
							return { id: req.id, status: 400, body: fixtures.errors.badRequest };
						}
						// Fail first two attempts with 503, succeed on third (attempt === 2)
						if (applyAttempt < 3) {
							return { id: req.id, status: 503, body: fixtures.errors.serverError };
						}
						return { id: req.id, status: 204, body: null };
					})
			});
		});
		globalThis.fetch = fetchSpy as unknown as typeof fetch;

		const client = createGraphClient(async () => 'token-retry');
		const promise = executeBulkAssignment({
			client,
			items: [
				{ kind: 'app', id: APP_ID, displayName: 'Retry App' },
				{ kind: 'profile', id: PROFILE_ID, displayName: 'Bad Profile' },
				{ kind: 'script', id: SCRIPT_ID, displayName: 'Missing response' }
			],
			groups: [{ type: 'group', groupId: GROUP_NEW, displayName: 'New Group' }],
			exclusionGroups: [],
			intent: 'required',
			filter: null,
			conflicts: [],
			replaceMode: false,
			replaceConfig: { appIntents: [], policyInclusions: false, policyExclusions: false }
		});

		// Backoff: 2000ms after attempt 0, 4000ms after attempt 1
		await vi.advanceTimersByTimeAsync(2000);
		await vi.advanceTimersByTimeAsync(4000);
		const result = await promise;

		expect(applyAttempt).toBe(3);
		expect(posted.filter((id) => id === SCRIPT_ID)).toEqual([SCRIPT_ID]);
		expect(result.results.filter((r) => r.itemId === SCRIPT_ID)).toMatchObject([
			{ status: 'error', error: expect.stringMatching(/unknown outcome/i) }
		]);
		expect(result.totalSuccess).toBe(1);
		expect(result.totalError).toBe(2);
		expect(result.results.find((r) => r.itemId === APP_ID)?.status).toBe('success');
		expect(result.results.find((r) => r.itemId === PROFILE_ID)).toMatchObject({
			status: 'error',
			error: 'Apply failed (400): Invalid assignment target payload'
		});
	});
});
