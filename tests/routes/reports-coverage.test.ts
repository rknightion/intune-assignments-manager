// @vitest-environment happy-dom
// SPDX-License-Identifier: AGPL-3.0-only

import { beforeEach, describe, expect, it, vi } from 'vitest';
// Register the session mock before importing auth or route components.
import { clickButton, graphFetch, mountRoute, settleRoute } from './mount-route';
import { auth } from '#lib/stores/auth.svelte';
import { parseCsv } from '#lib/utils/csv';
import type { BatchRequestItem, BatchResponseItem } from '#lib/types/graph';

const mockPage = vi.hoisted(() => ({
	params: { type: 'assignmentCoverage' },
	url: new URL('https://example.invalid/reports/assignmentCoverage')
}));

vi.mock('$app/state', () => ({ page: mockPage }));

import ReportDetail from '../../src/routes/reports/[type]/+page.svelte';

function setReportType(type: 'assignmentCoverage' | 'complianceSummary'): void {
	mockPage.params.type = type;
	mockPage.url = new URL(`https://example.invalid/reports/${type}`);
}

function tableRowsByName(): Map<string, string[]> {
	const map = new Map<string, string[]>();
	for (const tr of document.querySelectorAll('tbody tr')) {
		const cells = [...tr.querySelectorAll('td')].map((td) => td.textContent?.trim() ?? '');
		if (cells.length > 0) map.set(cells[0], cells);
	}
	return map;
}

function summaryMap(): Map<string, string> {
	const map = new Map<string, string>();
	for (const labelEl of document.querySelectorAll('span.uppercase')) {
		const label = labelEl.textContent?.trim();
		const value = labelEl.nextElementSibling?.textContent?.trim();
		if (label && value !== undefined) map.set(label, value);
	}
	return map;
}

async function captureCsvExport(): Promise<ReturnType<typeof parseCsv>> {
	const blobs: Blob[] = [];
	const origCreateObjectURL = URL.createObjectURL;
	const origRevokeObjectURL = URL.revokeObjectURL;
	URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => {
		if (blob instanceof Blob) blobs.push(blob);
		return 'blob:fixture-report';
	});
	URL.revokeObjectURL = vi.fn();

	try {
		clickButton('Export CSV');
		await settleRoute();
		expect(blobs).toHaveLength(1);
		const text = await blobs[0].text();
		return parseCsv(text);
	} finally {
		URL.createObjectURL = origCreateObjectURL;
		URL.revokeObjectURL = origRevokeObjectURL;
	}
}

describe('coverage report UI and CSV export unavailable vs zero', () => {
	beforeEach(() => {
		if (!auth.grantedScopes.includes('DeviceManagementApps.Read.All')) {
			auth.grantedScopes.push('DeviceManagementApps.Read.All');
		}
	});

	it('renders and exports exact counts, 0 for empty 200, and Unavailable for failed/missing items in Assignment Coverage', async () => {
		setReportType('assignmentCoverage');

		graphFetch((url, init) => {
			if (url.pathname === '/beta/deviceAppManagement/mobileApps') {
				return Response.json({
					value: [
						{
							id: 'app-assigned',
							displayName: 'Assigned App',
							'@odata.type': '#microsoft.graph.win32LobApp'
						},
						{
							id: 'app-empty',
							displayName: 'Empty App',
							'@odata.type': '#microsoft.graph.win32LobApp'
						}
					]
				});
			}
			if (url.pathname === '/beta/deviceManagement/configurationPolicies') {
				return Response.json({
					value: [{ id: 'profile-failed', name: 'Failed Profile' }]
				});
			}
			if (url.pathname === '/beta/deviceManagement/deviceCompliancePolicies') {
				return Response.json({
					value: [
						{
							id: 'policy-missing',
							displayName: 'Missing Compliance',
							'@odata.type': '#microsoft.graph.windows10CompliancePolicy'
						}
					]
				});
			}
			if (url.pathname === '/beta/$batch') {
				const parsed = JSON.parse(String(init?.body ?? '{}')) as { requests: BatchRequestItem[] };
				const responses: BatchResponseItem[] = parsed.requests.flatMap(
					(req): BatchResponseItem[] => {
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
									status: 500,
									body: { error: { code: 'InternalServerError', message: 'Backend failure' } }
								}
							];
						}
						return [];
					}
				);
				return Response.json({ responses });
			}
			throw new Error(`Unexpected Graph path: ${url.pathname}`);
		});

		mountRoute(ReportDetail);
		await settleRoute();
		clickButton('Generate Report');
		await settleRoute();

		const table = tableRowsByName();
		expect(table.get('Assigned App')).toEqual(['Assigned App', 'App', '2', 'Yes', 'No']);
		expect(table.get('Empty App')).toEqual(['Empty App', 'App', '0', 'No', 'No']);
		expect(table.get('Failed Profile')).toEqual([
			'Failed Profile',
			'Profile',
			'Unavailable',
			'Unavailable',
			'Unavailable'
		]);
		expect(table.get('Missing Compliance')).toEqual([
			'Missing Compliance',
			'Compliance',
			'Unavailable',
			'Unavailable',
			'Unavailable'
		]);

		const summary = summaryMap();
		expect(summary.get('Total Items')).toBe('4');
		expect(summary.get('No Assignments')).toBe('1');
		expect(summary.get('All Devices Target')).toBe('1');
		expect(summary.get('Unavailable')).toBe('2');

		const csv = await captureCsvExport();
		expect(csv.errors).toEqual([]);
		const csvByName = new Map(csv.rows.map((r) => [r['Name'], r]));
		expect(csvByName.get('Assigned App')).toEqual({
			Name: 'Assigned App',
			Type: 'App',
			Assignments: '2',
			'All Devices': 'Yes',
			'All Users': 'No'
		});
		expect(csvByName.get('Empty App')).toEqual({
			Name: 'Empty App',
			Type: 'App',
			Assignments: '0',
			'All Devices': 'No',
			'All Users': 'No'
		});
		expect(csvByName.get('Failed Profile')).toEqual({
			Name: 'Failed Profile',
			Type: 'Profile',
			Assignments: 'Unavailable',
			'All Devices': 'Unavailable',
			'All Users': 'Unavailable'
		});
		expect(csvByName.get('Missing Compliance')).toEqual({
			Name: 'Missing Compliance',
			Type: 'Compliance',
			Assignments: 'Unavailable',
			'All Devices': 'Unavailable',
			'All Users': 'Unavailable'
		});
	});

	it('renders and exports exact counts, 0 for empty 200, and Unavailable for failed/missing items in Compliance Summary', async () => {
		setReportType('complianceSummary');

		graphFetch((url, init) => {
			if (url.pathname === '/beta/deviceManagement/deviceCompliancePolicies') {
				return Response.json({
					value: [
						{
							id: 'pol-assigned',
							displayName: 'Assigned Policy',
							'@odata.type': '#microsoft.graph.windows10CompliancePolicy'
						},
						{
							id: 'pol-empty',
							displayName: 'Empty Policy',
							'@odata.type': '#microsoft.graph.windows10CompliancePolicy'
						},
						{
							id: 'pol-failed',
							displayName: 'Failed Policy',
							'@odata.type': '#microsoft.graph.windows10CompliancePolicy'
						},
						{
							id: 'pol-missing',
							displayName: 'Missing Policy',
							'@odata.type': '#microsoft.graph.windows10CompliancePolicy'
						}
					]
				});
			}
			if (url.pathname === '/beta/$batch') {
				const parsed = JSON.parse(String(init?.body ?? '{}')) as { requests: BatchRequestItem[] };
				const responses: BatchResponseItem[] = parsed.requests.flatMap(
					(req): BatchResponseItem[] => {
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
									status: 403,
									body: { error: { code: 'Forbidden', message: 'No access' } }
								}
							];
						}
						return [];
					}
				);
				return Response.json({ responses });
			}
			throw new Error(`Unexpected Graph path: ${url.pathname}`);
		});

		mountRoute(ReportDetail);
		await settleRoute();
		clickButton('Generate Report');
		await settleRoute();

		const table = tableRowsByName();
		expect(table.get('Assigned Policy')).toEqual(['Assigned Policy', '1', 'No', 'Yes']);
		expect(table.get('Empty Policy')).toEqual(['Empty Policy', '0', 'No', 'No']);
		expect(table.get('Failed Policy')).toEqual([
			'Failed Policy',
			'Unavailable',
			'Unavailable',
			'Unavailable'
		]);
		expect(table.get('Missing Policy')).toEqual([
			'Missing Policy',
			'Unavailable',
			'Unavailable',
			'Unavailable'
		]);

		const summary = summaryMap();
		expect(summary.get('Total Policies')).toBe('4');
		expect(summary.get('Unassigned')).toBe('1');
		expect(summary.get('All Devices Target')).toBe('0');
		expect(summary.get('Unavailable')).toBe('2');

		const csv = await captureCsvExport();
		expect(csv.errors).toEqual([]);
		const csvByName = new Map(csv.rows.map((r) => [r['Policy Name'], r]));
		expect(csvByName.get('Assigned Policy')).toEqual({
			'Policy Name': 'Assigned Policy',
			Assignments: '1',
			'All Devices': 'No',
			'All Users': 'Yes'
		});
		expect(csvByName.get('Empty Policy')).toEqual({
			'Policy Name': 'Empty Policy',
			Assignments: '0',
			'All Devices': 'No',
			'All Users': 'No'
		});
		expect(csvByName.get('Failed Policy')).toEqual({
			'Policy Name': 'Failed Policy',
			Assignments: 'Unavailable',
			'All Devices': 'Unavailable',
			'All Users': 'Unavailable'
		});
		expect(csvByName.get('Missing Policy')).toEqual({
			'Policy Name': 'Missing Policy',
			Assignments: 'Unavailable',
			'All Devices': 'Unavailable',
			'All Users': 'Unavailable'
		});
	});

	it('shows Unavailable instead of 0 in summary stats when all batch responses fail or are missing', async () => {
		setReportType('complianceSummary');

		graphFetch((url, init) => {
			if (url.pathname === '/beta/deviceManagement/deviceCompliancePolicies') {
				return Response.json({
					value: [
						{
							id: 'pol-1',
							displayName: 'Policy One',
							'@odata.type': '#microsoft.graph.windows10CompliancePolicy'
						},
						{
							id: 'pol-2',
							displayName: 'Policy Two',
							'@odata.type': '#microsoft.graph.windows10CompliancePolicy'
						}
					]
				});
			}
			if (url.pathname === '/beta/$batch') {
				const parsed = JSON.parse(String(init?.body ?? '{}')) as { requests: BatchRequestItem[] };
				return Response.json({
					responses: parsed.requests.slice(0, 1).map((req) => ({
						id: req.id,
						status: 503,
						body: { error: { message: 'Unavailable' } }
					}))
				});
			}
			throw new Error(`Unexpected Graph path: ${url.pathname}`);
		});

		mountRoute(ReportDetail);
		await settleRoute();
		clickButton('Generate Report');
		await settleRoute();

		const summary = summaryMap();
		expect(summary.get('Total Policies')).toBe('2');
		expect(summary.get('Unassigned')).toBe('Unavailable');
		expect(summary.get('All Devices Target')).toBe('Unavailable');
		expect(summary.get('Unavailable')).toBe('2');
	});
});
