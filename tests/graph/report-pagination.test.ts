// SPDX-License-Identifier: AGPL-3.0-only

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGraphClient, type GraphClient, type RequestOptions } from '#lib/graph/client';
import { GraphApiError, RateLimitError } from '#lib/graph/errors';
import { getAppDeviceInstallStatuses, getAppInstallSummaries } from '#lib/graph/status';
import { generateAppDeploymentReport, generateFailedDeploymentsReport } from '#lib/utils/reports';
import type { IntuneReportResponse } from '#lib/types/status';

interface ReportRequestBody {
	skip: number;
	top: number;
	select?: string[];
	filter?: string;
}

const DEVICE_STATUS_SCHEMA = [
	{ Column: 'DeviceName', PropertyType: 'String' },
	{ Column: 'DeviceId', PropertyType: 'String' },
	{ Column: 'UserName', PropertyType: 'String' },
	{ Column: 'UserPrincipalName', PropertyType: 'String' },
	{ Column: 'Platform', PropertyType: 'String' },
	{ Column: 'AppVersion', PropertyType: 'String' },
	{ Column: 'InstallState', PropertyType: 'String' },
	{ Column: 'InstallStateDetail', PropertyType: 'String' },
	{ Column: 'AppInstallState', PropertyType: 'String' },
	{ Column: 'AppInstallStateDetails', PropertyType: 'String' },
	{ Column: 'ErrorCode', PropertyType: 'Int32' },
	{ Column: 'HexErrorCode', PropertyType: 'String' },
	{ Column: 'LastModifiedDateTime', PropertyType: 'DateTime' }
];

const APP_SUMMARY_SCHEMA = [
	{ Column: 'ApplicationId', PropertyType: 'String' },
	{ Column: 'DisplayName', PropertyType: 'String' },
	{ Column: 'Platform', PropertyType: 'String' },
	{ Column: 'InstalledDeviceCount', PropertyType: 'Int32' },
	{ Column: 'FailedDeviceCount', PropertyType: 'Int32' },
	{ Column: 'PendingInstallDeviceCount', PropertyType: 'Int32' },
	{ Column: 'NotApplicableDeviceCount', PropertyType: 'Int32' },
	{ Column: 'NotInstalledDeviceCount', PropertyType: 'Int32' }
];

function makeDeviceRow(index: number): unknown[] {
	return [
		`Device-${index}`,
		`device-${index}`,
		`User ${index}`,
		`user-${index}@example.invalid`,
		'Windows',
		'1.0.0',
		'Installed',
		'None',
		'installed',
		'noAdditionalDetails',
		0,
		'0x00000000',
		'2026-01-01T00:00:00Z'
	];
}

function makeAppRow(index: number): unknown[] {
	return [`app-${index}`, `App ${index}`, 'Windows', index, index % 3, 1, 0, 2];
}

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			'Content-Type': 'application/json',
			...headers
		}
	});
}

describe('Intune report pagination and row parsing', () => {
	const originalFetch = globalThis.fetch;

	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		globalThis.fetch = originalFetch;
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('keeps the 50-row v1.0 cap on getAppDeviceInstallStatuses while fetching pages with bounded concurrency in deterministic order', async () => {
		const totalRows = 325;
		const requests: { endpoint: string; options?: RequestOptions; body: ReportRequestBody }[] = [];
		let inFlight = 0;
		let peakInFlight = 0;

		const client = {
			request: vi.fn(async (endpoint: string, options?: RequestOptions) => {
				const body = options?.body as ReportRequestBody;
				requests.push({ endpoint, options, body });

				inFlight++;
				peakInFlight = Math.max(peakInFlight, inFlight);
				try {
					if (body.skip > 0) {
						// Resolve later pages faster than earlier pages to verify deterministic reassembly.
						const delayMs = Math.max(5, 80 - body.skip / 5);
						await new Promise((resolve) => setTimeout(resolve, delayMs));
					}
					const count = Math.max(0, Math.min(body.top, totalRows - body.skip));
					const values = Array.from({ length: count }, (_, i) => makeDeviceRow(body.skip + i));
					return {
						TotalRowCount: totalRows,
						Schema: DEVICE_STATUS_SCHEMA,
						Values: values
					} satisfies IntuneReportResponse;
				} finally {
					inFlight--;
				}
			})
		} as unknown as GraphClient;

		const promise = getAppDeviceInstallStatuses(client, '00000000-0000-4000-8000-000000000001');
		await vi.runAllTimersAsync();
		const rows = await promise;

		expect(rows).toHaveLength(totalRows);
		expect(rows.map((r) => r.deviceId)).toEqual(
			Array.from({ length: totalRows }, (_, i) => `device-${i}`)
		);

		// Every page must stay on v1.0 and respect the documented 50-row cap.
		expect(requests).toHaveLength(7);
		for (const req of requests) {
			expect(req.endpoint).toBe(
				'/deviceManagement/reports/microsoft.graph.retrieveDeviceAppInstallationStatusReport'
			);
			expect(req.options?.method).toBe('POST');
			expect(req.options?.version).toBe('v1.0');
			expect(req.body.top).toBe(50);
		}
		expect(requests.map((r) => r.body.skip).sort((a, b) => a - b)).toEqual([
			0, 50, 100, 150, 200, 250, 300
		]);

		// Must be concurrent (> 1) yet conservatively bounded (<= 4, not all 6 remaining pages at once).
		expect(peakInFlight).toBeGreaterThan(1);
		expect(peakInFlight).toBeLessThanOrEqual(4);
	});

	it.each([
		['generateAppDeploymentReport', generateAppDeploymentReport],
		['generateFailedDeploymentsReport', generateFailedDeploymentsReport]
	] as const)(
		'%s uses bounded concurrent pagination with deterministic ascending order',
		async (_name, generator) => {
			const totalRows = 3100;
			let inFlight = 0;
			let peakInFlight = 0;

			const client = {
				request: vi.fn(async (_endpoint: string, options?: RequestOptions) => {
					const body = options?.body as ReportRequestBody;
					inFlight++;
					peakInFlight = Math.max(peakInFlight, inFlight);
					try {
						if (body.skip > 0) {
							const delayMs = Math.max(5, 80 - body.skip / 50);
							await new Promise((resolve) => setTimeout(resolve, delayMs));
						}
						const count = Math.max(0, Math.min(body.top, totalRows - body.skip));
						return {
							TotalRowCount: totalRows,
							Schema: APP_SUMMARY_SCHEMA,
							Values: Array.from({ length: count }, (_, i) => makeAppRow(body.skip + i))
						} satisfies IntuneReportResponse;
					} finally {
						inFlight--;
					}
				})
			} as unknown as GraphClient;

			const promise = generator(client);
			await vi.runAllTimersAsync();
			const rows = await promise;

			expect(rows).toHaveLength(totalRows);
			expect(rows[0].applicationId).toBe('app-0');
			expect(rows[1500].applicationId).toBe('app-1500');
			expect(rows[totalRows - 1].applicationId).toBe(`app-${totalRows - 1}`);
			expect(peakInFlight).toBeGreaterThan(1);
			expect(peakInFlight).toBeLessThanOrEqual(4);
		}
	);

	it('adapts pagination step size when the server caps responses below the requested top', async () => {
		const seenSkips: number[] = [];
		const seenTops: number[] = [];
		const serverCap = 100;
		const totalRows = 250; // <= requested top of 500, yet spans 3 server-capped pages

		const client = {
			request: vi.fn(async (_endpoint: string, options?: RequestOptions) => {
				const body = options?.body as ReportRequestBody;
				seenSkips.push(body.skip);
				seenTops.push(body.top);
				const count = Math.max(0, Math.min(body.top, serverCap, totalRows - body.skip));
				return {
					TotalRowCount: totalRows,
					Schema: APP_SUMMARY_SCHEMA,
					Values: Array.from({ length: count }, (_, i) => makeAppRow(body.skip + i))
				} satisfies IntuneReportResponse;
			})
		} as unknown as GraphClient;

		const rows = await getAppInstallSummaries(client);

		expect(rows).toHaveLength(totalRows);
		expect(rows.map((r) => r.applicationId)).toEqual(
			Array.from({ length: totalRows }, (_, i) => `app-${i}`)
		);
		expect(seenSkips.sort((a, b) => a - b)).toEqual([0, 100, 200]);
		expect(seenTops[0]).toBe(500);
		expect(seenTops.slice(1)).toEqual([100, 100]);
	});

	it('adapts pagination step size without skipping rows when TotalRowCount exceeds requested top', async () => {
		const seenSkips: number[] = [];
		const serverCap = 200;
		const totalRows = 620;

		const client = {
			request: vi.fn(async (_endpoint: string, options?: RequestOptions) => {
				const body = options?.body as ReportRequestBody;
				seenSkips.push(body.skip);
				const count = Math.max(0, Math.min(body.top, serverCap, totalRows - body.skip));
				return {
					TotalRowCount: totalRows,
					Schema: APP_SUMMARY_SCHEMA,
					Values: Array.from({ length: count }, (_, i) => makeAppRow(body.skip + i))
				} satisfies IntuneReportResponse;
			})
		} as unknown as GraphClient;

		const rows = await generateAppDeploymentReport(client);

		expect(rows).toHaveLength(totalRows);
		expect(rows.map((r) => r.applicationId)).toEqual(
			Array.from({ length: totalRows }, (_, i) => `app-${i}`)
		);
		expect(seenSkips.sort((a, b) => a - b)).toEqual([0, 200, 400, 600]);
	});

	it('stops immediately without looping when the first page returns no rows despite a positive TotalRowCount', async () => {
		const request = vi.fn(async (): Promise<IntuneReportResponse> => ({
			TotalRowCount: 200,
			Schema: DEVICE_STATUS_SCHEMA,
			Values: []
		}));
		const client = { request } as unknown as GraphClient;

		const rows = await getAppDeviceInstallStatuses(client, 'app-empty');

		expect(rows).toEqual([]);
		expect(request).toHaveBeenCalledTimes(1);
	});

	it('stops dispatching trailing pages when a subsequent page comes back empty', async () => {
		const seenSkips: number[] = [];
		const actualRows = 75;
		const staleTotalRowCount = 500; // 10 planned pages of 50, but data ends after 75 rows

		const client = {
			request: vi.fn(async (_endpoint: string, options?: RequestOptions) => {
				const body = options?.body as ReportRequestBody;
				seenSkips.push(body.skip);
				if (body.skip > 0) {
					await new Promise((resolve) => setTimeout(resolve, 10));
				}
				const count = Math.max(0, Math.min(body.top, actualRows - body.skip));
				return {
					TotalRowCount: staleTotalRowCount,
					Schema: DEVICE_STATUS_SCHEMA,
					Values: Array.from({ length: count }, (_, i) => makeDeviceRow(body.skip + i))
				} satisfies IntuneReportResponse;
			})
		} as unknown as GraphClient;

		const promise = getAppDeviceInstallStatuses(client, 'app-shrinking');
		await vi.runAllTimersAsync();
		const rows = await promise;

		expect(rows).toHaveLength(actualRows);
		expect(rows.map((r) => r.deviceId)).toEqual(
			Array.from({ length: actualRows }, (_, i) => `device-${i}`)
		);
		expect(seenSkips.length).toBeLessThan(10);
		expect(seenSkips).not.toContain(450);
	});

	it('routes page requests through GraphClient so 429 responses retry and preserve deterministic order', async () => {
		const totalRows = 200;
		const attemptsBySkip = new Map<number, number>();

		globalThis.fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
			const body = JSON.parse(String(init?.body)) as ReportRequestBody;
			const attempt = (attemptsBySkip.get(body.skip) ?? 0) + 1;
			attemptsBySkip.set(body.skip, attempt);

			if (body.skip === 100 && attempt === 1) {
				return jsonResponse({ error: { code: 'TooManyRequests', message: 'Throttled' } }, 429, {
					'Retry-After': '1'
				});
			}

			const count = Math.max(0, Math.min(body.top, totalRows - body.skip));
			return jsonResponse({
				TotalRowCount: totalRows,
				Schema: DEVICE_STATUS_SCHEMA,
				Values: Array.from({ length: count }, (_, i) => makeDeviceRow(body.skip + i))
			} satisfies IntuneReportResponse);
		}) as unknown as typeof fetch;

		const client = createGraphClient(async () => 'token-report');
		const promise = getAppDeviceInstallStatuses(client, 'app-retry');
		await vi.runAllTimersAsync();
		const rows = await promise;

		expect(rows).toHaveLength(totalRows);
		expect(rows.map((r) => r.deviceId)).toEqual(
			Array.from({ length: totalRows }, (_, i) => `device-${i}`)
		);
		expect(attemptsBySkip.get(100)).toBe(2);
		expect(attemptsBySkip.get(0)).toBe(1);
		expect(attemptsBySkip.get(50)).toBe(1);
		expect(attemptsBySkip.get(150)).toBe(1);
	});

	it('propagates exhausted 429 RateLimitError and does not dispatch remaining queued pages', async () => {
		const totalRows = 500;
		const seenSkips: number[] = [];

		globalThis.fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
			const body = JSON.parse(String(init?.body)) as ReportRequestBody;
			seenSkips.push(body.skip);

			if (body.skip === 100) {
				return jsonResponse(
					{ error: { code: 'TooManyRequests', message: 'Still throttled' } },
					429,
					{ 'Retry-After': '1' }
				);
			}

			if (body.skip > 0) {
				await new Promise<void>((resolve, reject) => {
					const timer = setTimeout(resolve, 1500);
					init?.signal?.addEventListener(
						'abort',
						() => {
							clearTimeout(timer);
							reject(init.signal?.reason ?? new Error('aborted'));
						},
						{ once: true }
					);
				});
			}

			const count = Math.max(0, Math.min(body.top, totalRows - body.skip));
			return jsonResponse({
				TotalRowCount: totalRows,
				Schema: DEVICE_STATUS_SCHEMA,
				Values: Array.from({ length: count }, (_, i) => makeDeviceRow(body.skip + i))
			} satisfies IntuneReportResponse);
		}) as unknown as typeof fetch;

		const client = createGraphClient(async () => 'token-report');
		const promise = getAppDeviceInstallStatuses(client, 'app-rate-limit');
		const rejection = expect(promise).rejects.toBeInstanceOf(RateLimitError);
		await vi.runAllTimersAsync();
		await rejection;

		expect(seenSkips).not.toContain(450);
	});

	it('aborts in-flight sibling pages and stops dispatching when a page request fails', async () => {
		const totalRows = 500;
		const seenSkips: number[] = [];
		let siblingAborted = false;

		const client = {
			request: vi.fn(async (_endpoint: string, options?: RequestOptions) => {
				const body = options?.body as ReportRequestBody;
				seenSkips.push(body.skip);

				if (body.skip === 0) {
					return {
						TotalRowCount: totalRows,
						Schema: DEVICE_STATUS_SCHEMA,
						Values: Array.from({ length: 50 }, (_, i) => makeDeviceRow(i))
					} satisfies IntuneReportResponse;
				}

				if (body.skip === 50) {
					return await new Promise<IntuneReportResponse>((resolve, reject) => {
						const timer = setTimeout(() => {
							resolve({
								TotalRowCount: totalRows,
								Schema: DEVICE_STATUS_SCHEMA,
								Values: Array.from({ length: 50 }, (_, i) => makeDeviceRow(50 + i))
							});
						}, 100);
						options?.signal?.addEventListener(
							'abort',
							() => {
								siblingAborted = true;
								clearTimeout(timer);
								reject(options.signal?.reason ?? new Error('aborted'));
							},
							{ once: true }
						);
					});
				}

				if (body.skip === 100) {
					await new Promise((resolve) => setTimeout(resolve, 10));
					throw new GraphApiError({
						message: 'Backend failure',
						status: 500,
						code: 'InternalServerError'
					});
				}

				return await new Promise<IntuneReportResponse>((resolve, reject) => {
					const timer = setTimeout(() => {
						resolve({
							TotalRowCount: totalRows,
							Schema: DEVICE_STATUS_SCHEMA,
							Values: Array.from({ length: 50 }, (_, i) => makeDeviceRow(body.skip + i))
						});
					}, 100);
					options?.signal?.addEventListener(
						'abort',
						() => {
							clearTimeout(timer);
							reject(options.signal?.reason ?? new Error('aborted'));
						},
						{ once: true }
					);
				});
			})
		} as unknown as GraphClient;

		const promise = getAppDeviceInstallStatuses(client, 'app-fail');
		const rejection = expect(promise).rejects.toMatchObject({
			name: 'GraphApiError',
			status: 500,
			code: 'InternalServerError'
		});
		await vi.runAllTimersAsync();
		await rejection;

		expect(siblingAborted).toBe(true);
		expect(seenSkips).not.toContain(200);
		expect(seenSkips).not.toContain(450);
	});

	it('parses reordered, extra, missing, and duplicate schema columns without per-row indexOf scans', async () => {
		const extraSchema = [
			{ Column: 'UnmappedLead', PropertyType: 'String' },
			{ Column: 'FailedDeviceCount', PropertyType: 'Int32' },
			{ Column: 'DisplayName', PropertyType: 'String' },
			{ Column: 'ApplicationId', PropertyType: 'String' },
			{ Column: 'DisplayName', PropertyType: 'String' }, // duplicate column: first occurrence wins
			...Array.from({ length: 15 }, (_, i) => ({
				Column: `ExtraCol${i}`,
				PropertyType: 'String'
			})),
			{ Column: 'InstalledDeviceCount', PropertyType: 'Int32' }
			// PendingInstallDeviceCount, NotApplicableDeviceCount, NotInstalledDeviceCount, Platform intentionally omitted
		];

		const rowCount = 50;
		const values = Array.from({ length: rowCount }, (_, i) => [
			'ignored',
			i,
			`Primary App ${i}`,
			`app-${i}`,
			`Shadow App ${i}`,
			...Array.from({ length: 15 }, () => 'extra'),
			i * 2
		]);

		const reportClient = {
			request: vi.fn(async (): Promise<IntuneReportResponse> => ({
				TotalRowCount: rowCount,
				Schema: extraSchema,
				Values: values
			}))
		} as unknown as GraphClient;

		const deviceValues = Array.from({ length: rowCount }, (_, i) => makeDeviceRow(i));
		const statusClient = {
			request: vi.fn(async (): Promise<IntuneReportResponse> => ({
				TotalRowCount: rowCount,
				Schema: DEVICE_STATUS_SCHEMA,
				Values: deviceValues
			}))
		} as unknown as GraphClient;

		const indexOfSpy = vi.spyOn(Array.prototype, 'indexOf');
		let indexOfCalls: number;
		let deploymentRows: Awaited<ReturnType<typeof generateAppDeploymentReport>>;
		let deviceRows: Awaited<ReturnType<typeof getAppDeviceInstallStatuses>>;
		try {
			deploymentRows = await generateAppDeploymentReport(reportClient);
			deviceRows = await getAppDeviceInstallStatuses(statusClient, 'app-parse');
			indexOfCalls = indexOfSpy.mock.calls.length;
		} finally {
			indexOfSpy.mockRestore();
		}

		expect(indexOfCalls).toBe(0);

		expect(deploymentRows).toHaveLength(rowCount);
		expect(deploymentRows[0]).toEqual({
			applicationId: 'app-0',
			displayName: 'Primary App 0',
			failedDeviceCount: 0,
			installedDeviceCount: 0
		});
		expect(deploymentRows[49]).toEqual({
			applicationId: 'app-49',
			displayName: 'Primary App 49',
			failedDeviceCount: 49,
			installedDeviceCount: 98
		});

		expect(deviceRows).toHaveLength(rowCount);
		expect(deviceRows[0]).toMatchObject({
			deviceId: 'device-0',
			deviceName: 'Device-0',
			errorCode: 0,
			installState: 'Installed'
		});
		expect(deviceRows[49]).toMatchObject({
			deviceId: 'device-49',
			deviceName: 'Device-49',
			userPrincipalName: 'user-49@example.invalid'
		});
	});
});
