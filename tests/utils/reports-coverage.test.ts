// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it, vi } from 'vitest';
import type { GraphClient } from '#lib/graph/client';
import type { BatchRequestItem, BatchResponseItem } from '#lib/types/graph';
import {
	generateAssignmentCoverageReport,
	generateComplianceSummaryReport
} from '#lib/utils/reports';

function makeCoverageClient(
	options: {
		apps?: { id: string; displayName: string }[];
		profiles?: { id: string; name: string }[];
		compliance?: { id: string; displayName: string }[];
		requestHandler?: (path: string) => Promise<unknown>;
	},
	batchResponder: (requests: BatchRequestItem[]) => BatchResponseItem[]
): GraphClient {
	return {
		fetchAll: vi.fn(async (path: string) => {
			if (path === '/deviceAppManagement/mobileApps') {
				return (options.apps ?? []).map((app) => ({
					...app,
					'@odata.type': '#microsoft.graph.win32LobApp'
				}));
			}
			if (path === '/deviceManagement/configurationPolicies') {
				return options.profiles ?? [];
			}
			if (path === '/deviceManagement/deviceCompliancePolicies') {
				return (options.compliance ?? []).map((policy) => ({
					...policy,
					'@odata.type': '#microsoft.graph.windows10CompliancePolicy'
				}));
			}
			if (options.requestHandler) {
				const result = (await options.requestHandler(path)) as { value: unknown[] };
				return result.value;
			}
			throw new Error(`Unexpected fetchAll path: ${path}`);
		}),
		request: vi.fn(async (path: string) => {
			if (options.requestHandler) return options.requestHandler(path);
			throw new Error(`Unexpected request path: ${path}`);
		}),
		batch: vi.fn(async (requests: BatchRequestItem[]) => batchResponder(requests))
	} as unknown as GraphClient;
}

describe('coverage report unavailable vs zero distinction', () => {
	it('distinguishes assigned, empty 200, failed batch, and missing batch in generateAssignmentCoverageReport', async () => {
		const client = makeCoverageClient(
			{
				apps: [
					{ id: 'app-assigned', displayName: 'Assigned App' },
					{ id: 'app-empty', displayName: 'Empty App' }
				],
				profiles: [{ id: 'profile-failed', name: 'Failed Profile' }],
				compliance: [{ id: 'policy-missing', displayName: 'Missing Compliance' }]
			},
			(requests) =>
				requests.flatMap((req): BatchResponseItem[] => {
					if (req.url.includes('app-assigned')) {
						return [
							{
								id: req.id,
								status: 200,
								body: {
									value: [
										{
											target: {
												'@odata.type': '#microsoft.graph.allDevicesAssignmentTarget'
											}
										},
										{
											target: {
												'@odata.type': '#microsoft.graph.groupAssignmentTarget'
											}
										}
									]
								}
							}
						];
					}
					if (req.url.includes('app-empty')) {
						return [{ id: req.id, status: 200, body: { value: [] } }];
					}
					if (req.url.includes('profile-failed')) {
						return [
							{
								id: req.id,
								status: 403,
								body: { error: { code: 'Forbidden', message: 'Denied' } }
							}
						];
					}
					// policy-missing intentionally omitted from batch responses
					return [];
				})
		);

		const report = await generateAssignmentCoverageReport(client);
		const byId = new Map(report.map((row) => [row.id, row]));

		expect(byId.get('app-assigned')).toEqual({
			id: 'app-assigned',
			displayName: 'Assigned App',
			itemType: 'App',
			assignmentCount: 2,
			hasAllDevices: true,
			hasAllUsers: false
		});

		expect(byId.get('app-empty')).toEqual({
			id: 'app-empty',
			displayName: 'Empty App',
			itemType: 'App',
			assignmentCount: 0,
			hasAllDevices: false,
			hasAllUsers: false
		});

		expect(byId.get('profile-failed')).toEqual({
			id: 'profile-failed',
			displayName: 'Failed Profile',
			itemType: 'Profile',
			assignmentCount: null,
			hasAllDevices: null,
			hasAllUsers: null
		});

		expect(byId.get('policy-missing')).toEqual({
			id: 'policy-missing',
			displayName: 'Missing Compliance',
			itemType: 'Compliance',
			assignmentCount: null,
			hasAllDevices: null,
			hasAllUsers: null
		});

		const jsonRows = JSON.parse(JSON.stringify(report)) as Record<string, unknown>[];
		const jsonFailed = jsonRows.find((r) => r.id === 'profile-failed');
		const jsonEmpty = jsonRows.find((r) => r.id === 'app-empty');
		expect(jsonFailed?.assignmentCount).toBeNull();
		expect(jsonEmpty?.assignmentCount).toBe(0);
	});

	it('distinguishes assigned, empty 200, failed batch, and missing batch in generateComplianceSummaryReport', async () => {
		const client = makeCoverageClient(
			{
				compliance: [
					{ id: 'pol-assigned', displayName: 'Assigned Compliance' },
					{ id: 'pol-empty', displayName: 'Empty Compliance' },
					{ id: 'pol-failed', displayName: 'Failed Compliance' },
					{ id: 'pol-missing', displayName: 'Missing Compliance' }
				]
			},
			(requests) =>
				requests.flatMap((req): BatchResponseItem[] => {
					if (req.url.includes('pol-assigned')) {
						return [
							{
								id: req.id,
								status: 200,
								body: {
									value: [
										{
											target: {
												'@odata.type': '#microsoft.graph.allLicensedUsersAssignmentTarget'
											}
										}
									]
								}
							}
						];
					}
					if (req.url.includes('pol-empty')) {
						return [{ id: req.id, status: 200, body: { value: [] } }];
					}
					if (req.url.includes('pol-failed')) {
						return [
							{
								id: req.id,
								status: 500,
								body: { error: { code: 'InternalServerError', message: 'Failed' } }
							}
						];
					}
					return [];
				})
		);

		const report = await generateComplianceSummaryReport(client);
		const byId = new Map(report.map((row) => [row.id, row]));

		expect(byId.get('pol-assigned')).toEqual({
			id: 'pol-assigned',
			displayName: 'Assigned Compliance',
			itemType: 'Compliance',
			assignmentCount: 1,
			hasAllDevices: false,
			hasAllUsers: true
		});

		expect(byId.get('pol-empty')).toEqual({
			id: 'pol-empty',
			displayName: 'Empty Compliance',
			itemType: 'Compliance',
			assignmentCount: 0,
			hasAllDevices: false,
			hasAllUsers: false
		});

		expect(byId.get('pol-failed')).toEqual({
			id: 'pol-failed',
			displayName: 'Failed Compliance',
			itemType: 'Compliance',
			assignmentCount: null,
			hasAllDevices: null,
			hasAllUsers: null
		});

		expect(byId.get('pol-missing')).toEqual({
			id: 'pol-missing',
			displayName: 'Missing Compliance',
			itemType: 'Compliance',
			assignmentCount: null,
			hasAllDevices: null,
			hasAllUsers: null
		});
	});

	it('marks coverage unavailable when a paginated assignment nextLink read fails', async () => {
		const client = makeCoverageClient(
			{
				compliance: [
					{ id: 'pol-paged-fail', displayName: 'Paged Failure Policy' },
					{ id: 'pol-ok', displayName: 'Healthy Policy' }
				],
				requestHandler: async () => {
					throw new Error('Next page read failed');
				}
			},
			(requests) =>
				requests.map((req) => {
					if (req.url.includes('pol-paged-fail')) {
						return {
							id: req.id,
							status: 200,
							body: {
								value: [
									{
										target: {
											'@odata.type': '#microsoft.graph.allDevicesAssignmentTarget'
										}
									}
								],
								'@odata.nextLink':
									'https://graph.microsoft.com/beta/deviceManagement/deviceCompliancePolicies/pol-paged-fail/assignments?$skiptoken=next'
							}
						};
					}
					return { id: req.id, status: 200, body: { value: [] } };
				})
		);

		const report = await generateComplianceSummaryReport(client);
		const byId = new Map(report.map((row) => [row.id, row]));

		expect(byId.get('pol-paged-fail')).toEqual({
			id: 'pol-paged-fail',
			displayName: 'Paged Failure Policy',
			itemType: 'Compliance',
			assignmentCount: null,
			hasAllDevices: null,
			hasAllUsers: null
		});
		expect(byId.get('pol-ok')?.assignmentCount).toBe(0);
	});
});
