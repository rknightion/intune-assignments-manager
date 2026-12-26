// SPDX-License-Identifier: AGPL-3.0-only

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGraphClient } from '#lib/graph/client';
import { executeBulkDeviceActions } from '#lib/graph/device-actions';
import type { BatchRequestItem, MobileAppAssignment } from '#lib/types/graph';
import { computeFullDiff } from '#lib/utils/diff';
import fixtures from '../fixtures/graph-assignments.json';

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' }
	});
}

const GROUP_EXISTING = '00000000-0000-4000-8000-000000000201';
const GROUP_EXCLUSION = '00000000-0000-4000-8000-000000000202';
const GROUP_NEW = '00000000-0000-4000-8000-000000000203';
const FILTER_ID = '00000000-0000-4000-8000-000000000301';

describe('bulk assignment dry-run planning (computeFullDiff)', () => {
	it('plans added, changed, unchanged, and replace-mode removed assignments from recorded fixtures', () => {
		const groupNames = new Map([
			[GROUP_EXISTING, 'Engineering Devices'],
			[GROUP_EXCLUSION, 'Pilot Exclusion Group'],
			[GROUP_NEW, 'Finance Devices']
		]);
		const filterNames = new Map([[FILTER_ID, 'Corp Windows']]);

		const diff = computeFullDiff([
			{
				itemId: '00000000-0000-4000-8000-000000000101',
				itemName: 'Example VPN Client',
				itemType: 'app',
				currentAssignments: fixtures.appAssignments.value as MobileAppAssignment[],
				newGroups: [
					{ type: 'group', groupId: GROUP_EXISTING, displayName: 'Engineering Devices' },
					{ type: 'group', groupId: GROUP_NEW, displayName: 'Finance Devices' }
				],
				newExclusionGroups: [],
				newIntent: 'required',
				newFilter: { filterId: FILTER_ID, filterName: 'Corp Windows', filterType: 'include' },
				groupNames,
				filterNames,
				replaceMode: true,
				replaceIntents: ['required'],
				replaceInclusions: false,
				replaceExclusions: false
			}
		]);

		expect(diff.summary).toEqual({
			added: 1,
			changed: 1,
			removed: 2,
			unchanged: 0
		});

		const entries = diff.items[0].entries;
		expect(entries.find((e) => e.targetKey === `group::${GROUP_NEW}`)?.status).toBe('added');
		expect(entries.find((e) => e.targetKey === `group::${GROUP_EXISTING}`)).toMatchObject({
			status: 'changed',
			currentIntent: 'available',
			newIntent: 'required',
			newFilterName: 'Corp Windows'
		});
		expect(entries.find((e) => e.targetKey === 'allUsers')?.status).toBe('removed');
		expect(entries.find((e) => e.targetKey === `exclusion::${GROUP_EXCLUSION}`)?.status).toBe(
			'removed'
		);
	});
});

describe('executeBulkDeviceActions contract', () => {
	const originalFetch = globalThis.fetch;

	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		globalThis.fetch = originalFetch;
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it.each([
		[403, 1],
		[429, 3]
	])('keeps a whole-batch %i rejection for each device', async (status, attempts) => {
		const send = vi.fn(async () => jsonResponse({ error: { message: 'Batch rejected' } }, status));
		globalThis.fetch = send;
		const running = executeBulkDeviceActions(
			createGraphClient(async () => 'fixture'),
			['a', 'b'].map((id) => ({ id, deviceName: 'Fixture' })),
			'syncDevice'
		);
		await vi.runAllTimersAsync();
		const progress = await running;
		expect(send).toHaveBeenCalledTimes(attempts);
		expect(progress.failed).toBe(2);
		expect(progress.results.map((r) => [r.deviceId, r.error, !!r.unconfirmed])).toEqual([
			['a', 'Batch rejected', false],
			['b', 'Batch rejected', false]
		]);
	});

	it.each(['disconnect', 'server error'])(
		'does not reuse an earlier rejection after a redispatched batch encounters a %s',
		async (failure) => {
			const send = vi
				.fn<typeof fetch>()
				.mockResolvedValueOnce(jsonResponse({ error: { message: 'Rejected' } }, 401))
				.mockImplementation(async () => {
					if (failure === 'disconnect') throw new Error('Interrupted');
					return jsonResponse({ error: { message: 'Unavailable' } }, 503);
				});
			globalThis.fetch = send;
			const running = executeBulkDeviceActions(
				createGraphClient(async () => 'fixture'),
				[{ id: 'd', deviceName: 'Fixture' }],
				'syncDevice'
			);
			await vi.runAllTimersAsync();
			const progress = await running;
			expect(send).toHaveBeenCalledTimes(2);
			expect(progress.failed).toBe(0);
			expect(progress.results[0].unconfirmed).toBe(true);
		}
	);

	it('counts an action rejected before dispatch as a retryable failure', async () => {
		const send = vi.fn<typeof fetch>();
		globalThis.fetch = send;
		const client = createGraphClient(async () => {
			throw new Error('Acquisition cancelled');
		});
		const progress = await executeBulkDeviceActions(
			client,
			[{ id: 'd', deviceName: 'Fixture' }],
			'syncDevice'
		);
		expect(send).not.toHaveBeenCalled();
		expect(progress).toMatchObject({
			completed: 1,
			failed: 1,
			succeeded: 0,
			results: [{ deviceId: 'd', status: 'error', error: expect.stringMatching(/not sent/i) }]
		});
		expect(progress.results[0].unconfirmed).not.toBe(true);
	});

	it.each([false, true])(
		'preserves throttling only until the retry is dispatched (redispatched: %s)',
		async (redispatched) => {
			const controller = new AbortController();
			const send = vi.fn(async () => {
				if (send.mock.calls.length === 1)
					return jsonResponse({
						responses: [
							{
								id: 'd',
								status: 429,
								headers: { 'Retry-After': '5' },
								body: { error: { message: 'Slow down' } }
							}
						]
					});
				controller.abort();
				throw new Error('Response interrupted');
			});
			globalThis.fetch = send;
			const running = executeBulkDeviceActions(
				createGraphClient(async () => 'fixture'),
				[{ id: 'd', deviceName: 'Fixture' }],
				'syncDevice',
				undefined,
				controller.signal
			);
			await vi.advanceTimersByTimeAsync(1000);
			expect(send).toHaveBeenCalledTimes(1);
			if (redispatched) await vi.advanceTimersByTimeAsync(4000);
			else controller.abort();
			const progress = await running;
			expect(send).toHaveBeenCalledTimes(redispatched ? 2 : 1);
			const [result] = progress.results;
			if (redispatched) {
				expect(result.unconfirmed).toBe(true);
				expect(progress.failed).toBe(0);
			} else {
				expect(result).toMatchObject({ deviceId: 'd', status: 'error', error: 'Slow down' });
				expect(result.unconfirmed).not.toBe(true);
				expect(progress.failed).toBe(1);
			}
		}
	);

	it.each([503, 429])('stops after cancellation during a batch with a %i retry', async (status) => {
		const controller = new AbortController();
		const devices = Array.from({ length: 21 }, (_, i) => ({
			id: `d${i}`,
			deviceName: `Fixture ${i}`
		}));
		const send = vi.fn(async () => {
			controller.abort();
			return jsonResponse({
				responses: [
					{ id: 'd0', status: 204 },
					{ id: 'd1', status, headers: { 'Retry-After': '0' } }
				]
			});
		});
		globalThis.fetch = send;
		const running = executeBulkDeviceActions(
			createGraphClient(async () => 'token'),
			devices,
			'syncDevice',
			undefined,
			controller.signal
		);
		await vi.runAllTimersAsync();
		const result = await running;
		expect(send).toHaveBeenCalledTimes(1);
		expect(result.results.find((r) => r.deviceId === 'd0')?.status).toBe('success');
		expect(result.results.find((r) => r.deviceId === 'd2')?.error).toMatch(/unconfirmed/i);
		expect(result.results.some((r) => r.deviceId === 'd20')).toBe(false);
	});

	it('chunks device actions into batches of 20, retries 5xx, and records 4xx errors', async () => {
		const devices = Array.from({ length: 22 }, (_, i) => ({
			id: `00000000-0000-4000-8000-0000000009${String(i).padStart(2, '0')}`,
			deviceName: `Device-${i}`
		}));

		const chunkSizes: number[] = [];
		const retryTargetId = devices[0].id;
		const clientErrorId = devices[1].id;
		let retryCount = 0;

		const fetchSpy = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
			const payload = JSON.parse(String(init?.body)) as { requests: BatchRequestItem[] };
			chunkSizes.push(payload.requests.length);

			return jsonResponse({
				responses: payload.requests.map((req) => {
					if (req.id === retryTargetId && retryCount === 0) {
						retryCount++;
						return { id: req.id, status: 503, body: fixtures.errors.serverError };
					}
					if (req.id === clientErrorId) {
						return { id: req.id, status: 400, body: fixtures.errors.badRequest };
					}
					return { id: req.id, status: 204, body: null };
				})
			});
		});
		globalThis.fetch = fetchSpy as unknown as typeof fetch;

		const client = createGraphClient(async () => 'token-dev');
		const promise = executeBulkDeviceActions(client, devices, 'syncDevice');
		await vi.advanceTimersByTimeAsync(2000);
		const progress = await promise;

		expect(chunkSizes).toEqual([20, 1, 2]);
		expect(progress.total).toBe(22);
		expect(progress.completed).toBe(22);
		expect(progress.succeeded).toBe(21);
		expect(progress.failed).toBe(1);
		expect(progress.results.find((r) => r.deviceId === clientErrorId)).toMatchObject({
			status: 'error',
			error: 'Invalid assignment target payload'
		});
	});
});
