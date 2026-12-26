// SPDX-License-Identifier: AGPL-3.0-only

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGraphClient } from '#lib/graph/client';
import {
	AuthenticationError,
	GraphApiError,
	PermissionError,
	RateLimitError,
	toFriendlyMessage
} from '#lib/graph/errors';
import type { BatchRequestItem, MobileApp } from '#lib/types/graph';
import fixtures from '../fixtures/graph-assignments.json';

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>): Response {
	return new Response(body === undefined ? null : JSON.stringify(body), {
		status,
		headers: {
			'Content-Type': 'application/json',
			...headers
		}
	});
}

describe('createGraphClient contract', () => {
	const originalFetch = globalThis.fetch;

	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		globalThis.fetch = originalFetch;
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('sends beta base URL, auth headers, and query parameters by default', async () => {
		const fetchSpy = vi.fn(async () => jsonResponse({ id: 'app-1' }));
		globalThis.fetch = fetchSpy as unknown as typeof fetch;

		const client = createGraphClient(async () => 'token-alpha');
		const res = await client.request<{ id: string }>('/deviceAppManagement/mobileApps', {
			params: { $top: '10', $select: 'id,displayName' }
		});

		expect(res).toEqual({ id: 'app-1' });
		expect(fetchSpy).toHaveBeenCalledTimes(1);

		const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
		expect(url).toBe(
			'https://graph.microsoft.com/beta/deviceAppManagement/mobileApps?%24top=10&%24select=id%2CdisplayName'
		);
		expect(init.method).toBe('GET');
		expect(init.headers).toEqual({
			Authorization: 'Bearer token-alpha',
			'Content-Type': 'application/json',
			ConsistencyLevel: 'eventual'
		});
	});

	it('supports v1.0 version override and 204 No Content responses', async () => {
		const fetchSpy = vi.fn(async () => new Response(null, { status: 204 }));
		globalThis.fetch = fetchSpy as unknown as typeof fetch;

		const client = createGraphClient(async () => 'token-v1');
		const res = await client.request<void>('/deviceManagement/managedDevices/dev-1/syncDevice', {
			method: 'POST',
			body: {},
			version: 'v1.0'
		});

		expect(res).toBeUndefined();
		const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
		expect(url).toBe(
			'https://graph.microsoft.com/v1.0/deviceManagement/managedDevices/dev-1/syncDevice'
		);
		expect(init.method).toBe('POST');
		expect(init.body).toBe('{}');
	});

	it('walks @odata.nextLink pagination across recorded pages and honours maxPages', async () => {
		const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
			const url = String(input);
			if (url.includes('$skiptoken=page2')) {
				return jsonResponse(fixtures.pagedApps.page2);
			}
			if (url.includes('$skiptoken=page3')) {
				return jsonResponse(fixtures.pagedApps.page3);
			}
			return jsonResponse(fixtures.pagedApps.page1);
		});
		globalThis.fetch = fetchSpy as unknown as typeof fetch;

		const client = createGraphClient(async () => 'token-page');
		const allApps = await client.fetchAll<MobileApp>('/deviceAppManagement/mobileApps');
		expect(allApps.map((a) => a.id)).toEqual([
			'00000000-0000-4000-8000-000000000101',
			'00000000-0000-4000-8000-000000000106',
			'00000000-0000-4000-8000-000000000107'
		]);
		expect(fetchSpy).toHaveBeenCalledTimes(3);

		fetchSpy.mockClear();
		const cappedApps = await client.fetchAll<MobileApp>('/deviceAppManagement/mobileApps', {
			maxPages: 2
		});
		expect(cappedApps.map((a) => a.id)).toEqual([
			'00000000-0000-4000-8000-000000000101',
			'00000000-0000-4000-8000-000000000106'
		]);
		expect(fetchSpy).toHaveBeenCalledTimes(2);
	});

	it.each([429, 401])('retries a %i on page two without repeating page one', async (status) => {
		const link = 'https://graph.microsoft.com/beta/items?$skiptoken=next';
		let attempts = 0;
		globalThis.fetch = async (input) => {
			if (String(input) !== link) return jsonResponse({ value: [1], '@odata.nextLink': link });
			if (++attempts === 1) return jsonResponse({}, status, { 'Retry-After': '1' });
			return jsonResponse({ value: [2] });
		};
		const client = createGraphClient(async () => 'token-page');
		const result = client.fetchAll('/items', { maxPages: 2 }).catch((error: unknown) => error);
		await vi.advanceTimersByTimeAsync(1000);
		expect(await result).toEqual([1, 2]);
		expect(attempts).toBe(2);
	});

	it('throws GraphApiError if a subsequent @odata.nextLink page fails', async () => {
		const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
			const url = String(input);
			if (url.includes('$skiptoken=page2')) {
				return jsonResponse(fixtures.errors.serverError, 500, {
					'x-ms-request-id': 'req-page-500'
				});
			}
			return jsonResponse(fixtures.pagedApps.page1);
		});
		globalThis.fetch = fetchSpy as unknown as typeof fetch;

		const client = createGraphClient(async () => 'token-page');
		await expect(client.fetchAll('/deviceAppManagement/mobileApps')).rejects.toMatchObject({
			name: 'GraphApiError',
			status: 500,
			code: 'InternalServerError',
			requestId: 'req-page-500'
		});
	});

	it('retries 429 using Retry-After and throws RateLimitError when retries are exhausted', async () => {
		let calls = 0;
		const fetchSpy = vi.fn(async () => {
			calls++;
			if (calls === 1) {
				return jsonResponse(fixtures.errors.rateLimited, 429, {
					'Retry-After': '2',
					'x-ms-request-id': 'req-429-1'
				});
			}
			return jsonResponse({ ok: true });
		});
		globalThis.fetch = fetchSpy as unknown as typeof fetch;

		const client = createGraphClient(async () => 'token-rl');
		const promise = client.request<{ ok: boolean }>('/deviceAppManagement/mobileApps');
		await vi.advanceTimersByTimeAsync(2000);
		await expect(promise).resolves.toEqual({ ok: true });
		expect(fetchSpy).toHaveBeenCalledTimes(2);

		// Now exhaust all 3 attempts
		const always429 = vi.fn(async () =>
			jsonResponse(fixtures.errors.rateLimited, 429, {
				'Retry-After': '1',
				'x-ms-request-id': 'req-429-exhausted'
			})
		);
		globalThis.fetch = always429 as unknown as typeof fetch;

		const failPromise = client.request('/deviceAppManagement/mobileApps');
		const assertion = expect(failPromise).rejects.toBeInstanceOf(RateLimitError);
		await vi.advanceTimersByTimeAsync(2000);
		await assertion;
		expect(always429).toHaveBeenCalledTimes(3);
	});

	it('retries 401 once with fresh token and throws AuthenticationError on second 401', async () => {
		let tokenIndex = 0;
		const getToken = vi.fn(async () => `token-${++tokenIndex}`);
		const fetchSpy = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
			const auth = (init?.headers as Record<string, string>)?.Authorization;
			if (auth === 'Bearer token-1') {
				return jsonResponse(fixtures.errors.unauthorized, 401, { 'x-ms-request-id': 'req-401' });
			}
			return jsonResponse({ refreshed: true });
		});
		globalThis.fetch = fetchSpy as unknown as typeof fetch;

		const client = createGraphClient(getToken);
		await expect(client.request('/deviceAppManagement/mobileApps')).resolves.toEqual({
			refreshed: true
		});
		expect(getToken).toHaveBeenCalledTimes(2);

		const always401 = vi.fn(async () =>
			jsonResponse(fixtures.errors.unauthorized, 401, { 'x-ms-request-id': 'req-401-perm' })
		);
		globalThis.fetch = always401 as unknown as typeof fetch;
		await expect(client.request('/deviceAppManagement/mobileApps')).rejects.toBeInstanceOf(
			AuthenticationError
		);
		expect(always401).toHaveBeenCalledTimes(2);
	});

	it('throws PermissionError immediately on 403 without retrying', async () => {
		const fetchSpy = vi.fn(async () =>
			jsonResponse(fixtures.errors.forbidden, 403, { 'x-ms-request-id': 'req-403' })
		);
		globalThis.fetch = fetchSpy as unknown as typeof fetch;

		const client = createGraphClient(async () => 'token-403');
		await expect(client.request('/deviceAppManagement/mobileApps')).rejects.toBeInstanceOf(
			PermissionError
		);
		expect(fetchSpy).toHaveBeenCalledTimes(1);
	});

	it.each([
		['GET', 3],
		['POST', 1]
	] as const)(
		'limits in-flight chunks to the expected peak when the final item is %s',
		async (method, expectedPeak) => {
			const requests: BatchRequestItem[] = Array.from({ length: 100 }, (_, i) => ({
				id: String(i),
				method: i === 99 ? method : 'GET',
				url: `/items/${i}`
			}));
			let active = 0;
			let peak = 0;
			globalThis.fetch = async (_url, init) => {
				const chunk = (JSON.parse(String(init?.body)) as { requests: BatchRequestItem[] }).requests;
				expect(chunk.length).toBeLessThanOrEqual(20);
				peak = Math.max(peak, ++active);
				await new Promise((resolve) => setTimeout(resolve, 1));
				active--;
				return jsonResponse({ responses: chunk.map(({ id }) => ({ id, status: 200 })) });
			};
			const client = createGraphClient(async () => 'token-batch');
			const result = client.batch(requests);
			await vi.runAllTimersAsync();
			expect((await result).map(({ id }) => id).sort()).toEqual(
				requests.map(({ id }) => id).sort()
			);
			expect(peak).toBe(expectedPeak);
		}
	);

	it('auto-chunks batch requests at 20 items and retries per-item 429 responses', async () => {
		const requests: BatchRequestItem[] = Array.from({ length: 25 }, (_, i) => ({
			id: `item-${i}`,
			method: 'GET',
			url: `/deviceAppManagement/mobileApps/app-${i}/assignments`
		}));

		const batchChunks: number[] = [];
		let attempt = 0;
		const fetchSpy = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
			attempt++;
			const parsed = JSON.parse(String(init?.body)) as { requests: BatchRequestItem[] };
			batchChunks.push(parsed.requests.length);

			return jsonResponse({
				responses: parsed.requests.map((r) => {
					// Rate-limit item-0 on first chunk only
					if (attempt === 1 && r.id === 'item-0') {
						return {
							id: r.id,
							status: 429,
							headers: { 'Retry-After': '1' },
							body: fixtures.errors.rateLimited
						};
					}
					return {
						id: r.id,
						status: 200,
						body: { value: [] }
					};
				})
			});
		});
		globalThis.fetch = fetchSpy as unknown as typeof fetch;

		const client = createGraphClient(async () => 'token-batch');
		const promise = client.batch(requests);
		await vi.advanceTimersByTimeAsync(1000);
		const responses = await promise;

		expect(batchChunks).toEqual([20, 5, 1]);
		expect(responses).toHaveLength(25);
		expect(responses.every((r) => r.status === 200)).toBe(true);
	});

	it('honours lower-case retry-after on a batch item', async () => {
		const times: number[] = [];
		globalThis.fetch = async () => {
			times.push(Date.now());
			return jsonResponse({
				responses: [
					{ id: 'item', status: times.length === 1 ? 429 : 200, headers: { 'retry-after': '7' } }
				]
			});
		};
		const client = createGraphClient(async () => 'token-batch');
		const result = client.batch([{ id: 'item', method: 'GET', url: '/items' }]);
		await vi.advanceTimersByTimeAsync(7000);
		expect(await result).toMatchObject([{ id: 'item', status: 200 }]);
		expect(times[1] - times[0]).toBe(7000);
	});

	it('returns synthetic 429 responses when batch item retries are exhausted', async () => {
		const requests: BatchRequestItem[] = [
			{ id: 'item-a', method: 'GET', url: '/deviceAppManagement/mobileApps/a/assignments' }
		];

		const fetchSpy = vi.fn(async () =>
			jsonResponse({
				responses: [
					{
						id: 'item-a',
						status: 429,
						headers: { 'Retry-After': '1' },
						body: fixtures.errors.rateLimited
					}
				]
			})
		);
		globalThis.fetch = fetchSpy as unknown as typeof fetch;

		const client = createGraphClient(async () => 'token-batch');
		const promise = client.batch(requests);
		await vi.advanceTimersByTimeAsync(5000);
		const responses = await promise;

		expect(fetchSpy).toHaveBeenCalledTimes(3);
		expect(responses).toEqual([
			{
				id: 'item-a',
				status: 429,
				body: {
					error: {
						code: 'TooManyRequests',
						message: 'Rate limited after max retries'
					}
				}
			}
		]);
	});

	it('formats friendly user messages for Graph error classes', () => {
		expect(
			toFriendlyMessage(new RateLimitError({ message: 'rl', retryAfterSeconds: 7 }))
		).toContain('7 seconds');
		expect(toFriendlyMessage(new AuthenticationError({ message: 'expired' }))).toContain(
			'session has expired'
		);
		expect(toFriendlyMessage(new PermissionError({ message: 'denied' }))).toContain(
			'do not have permission'
		);
		expect(
			toFriendlyMessage(
				new GraphApiError({ message: 'Bad filter', status: 400, code: 'BadRequest' })
			)
		).toBe('Microsoft Graph API error: Bad filter (BadRequest)');
		expect(toFriendlyMessage(new Error('Network down'))).toBe('Network down');
		expect(toFriendlyMessage('raw')).toBe('An unexpected error occurred.');
	});
});
