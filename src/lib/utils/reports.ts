// SPDX-License-Identifier: AGPL-3.0-only

import { fetchAssignments, type GraphClient } from '#lib/graph/client';
import { AuthenticationError } from '#lib/graph/errors';
import { fetchAllReportRows, parseReportRows } from '#lib/graph/report-helpers';
import type {
	AppDeploymentReportItem,
	UnassignedItem,
	StaleDevice,
	FailedDeploymentItem,
	AssignmentCoverageItem,
	ReportConfig
} from '#lib/types/reports';
import type { BatchRequestItem, GraphPagedResponse } from '#lib/types/graph';
import { listApps } from '#lib/graph/apps';
import { listConfigPolicies } from '#lib/graph/configurations';
import { listCompliancePolicies } from '#lib/graph/compliance';
import { listSecurityPolicies } from '#lib/graph/security';

type CoveragePage = GraphPagedResponse<{ target?: { '@odata.type': string } }>;

// ─── Report Configs ─────────────────────────────────────────────────

export const REPORT_CONFIGS: ReportConfig[] = [
	{
		type: 'appDeployment',
		title: 'App Deployment Status',
		description:
			'View install counts across all deployed apps including installed, failed, and pending devices.',
		icon: 'BarChart3'
	},
	{
		type: 'failedDeployments',
		title: 'Failed Deployments',
		description: 'Identify apps with failed installations to prioritize troubleshooting efforts.',
		icon: 'AlertTriangle'
	},
	{
		type: 'unassignedItems',
		title: 'Unassigned Items',
		description:
			'Find apps, profiles, and policies that have no assignments and may need attention.',
		icon: 'PackageX'
	},
	{
		type: 'staleDevices',
		title: 'Stale Devices',
		description:
			'Discover devices that have not synced recently and may need remediation or cleanup.',
		icon: 'Clock'
	},
	{
		type: 'assignmentCoverage',
		title: 'Assignment Coverage',
		description:
			'Analyze assignment breadth across apps, profiles, and policies to identify coverage gaps.',
		icon: 'Target'
	},
	{
		type: 'complianceSummary',
		title: 'Compliance Summary',
		description:
			'Overview of compliance policy assignments and their coverage across your environment.',
		icon: 'ShieldCheck'
	}
];

// ─── Report Generators ──────────────────────────────────────────────

export async function generateAppDeploymentReport(
	client: GraphClient
): Promise<AppDeploymentReportItem[]> {
	const response = await fetchAllReportRows(
		client,
		'/deviceManagement/reports/getAppsInstallSummaryReport',
		{
			select: [
				'ApplicationId',
				'DisplayName',
				'Platform',
				'InstalledDeviceCount',
				'FailedDeviceCount',
				'PendingInstallDeviceCount',
				'NotApplicableDeviceCount',
				'NotInstalledDeviceCount'
			]
		}
	);

	return parseReportRows<AppDeploymentReportItem>(response, {
		ApplicationId: 'applicationId',
		DisplayName: 'displayName',
		Platform: 'platform',
		InstalledDeviceCount: 'installedDeviceCount',
		FailedDeviceCount: 'failedDeviceCount',
		PendingInstallDeviceCount: 'pendingInstallDeviceCount',
		NotApplicableDeviceCount: 'notApplicableDeviceCount',
		NotInstalledDeviceCount: 'notInstalledDeviceCount'
	});
}

export async function generateUnassignedItemsReport(
	client: GraphClient
): Promise<UnassignedItem[]> {
	const [apps, profiles, compliance, security] = await Promise.all([
		listApps(client),
		listConfigPolicies(client),
		listCompliancePolicies(client),
		listSecurityPolicies(client)
	]);

	const items: UnassignedItem[] = [];

	for (const app of apps) {
		if (!app.isAssigned) {
			items.push({
				id: app.id,
				displayName: app.displayName,
				itemType: 'app'
			});
		}
	}

	for (const profile of profiles) {
		if (!profile.isAssigned) {
			items.push({
				id: profile.id,
				displayName: profile.name,
				itemType: 'profile'
			});
		}
	}

	for (const policy of compliance) {
		if (!policy.isAssigned) {
			items.push({
				id: policy.id,
				displayName: policy.displayName,
				itemType: 'compliance',
				lastModified: policy.lastModifiedDateTime
			});
		}
	}

	for (const policy of security) {
		if (!policy.isAssigned) {
			items.push({
				id: policy.id,
				displayName: policy.name,
				itemType: 'security'
			});
		}
	}

	return items;
}

export async function generateStaleDevicesReport(
	client: GraphClient,
	staleDays: number = 30
): Promise<StaleDevice[]> {
	const devices = await client.fetchAll<{
		id: string;
		deviceName: string;
		userDisplayName: string | null;
		operatingSystem: string;
		osVersion: string | null;
		lastSyncDateTime: string | null;
		complianceState: string;
	}>('/deviceManagement/managedDevices', {
		params: {
			$select:
				'id,deviceName,userDisplayName,operatingSystem,osVersion,lastSyncDateTime,complianceState'
		}
	});

	const now = Date.now();
	const threshold = staleDays * 24 * 60 * 60 * 1000;

	const stale: StaleDevice[] = [];
	for (const device of devices) {
		if (!device.lastSyncDateTime) continue;
		const lastSync = new Date(device.lastSyncDateTime).getTime();
		const diff = now - lastSync;
		if (diff >= threshold) {
			stale.push({
				id: device.id,
				deviceName: device.deviceName,
				userDisplayName: device.userDisplayName ?? undefined,
				operatingSystem: device.operatingSystem,
				osVersion: device.osVersion ?? '',
				lastSyncDateTime: device.lastSyncDateTime,
				daysSinceSync: Math.floor(diff / (24 * 60 * 60 * 1000)),
				complianceState: device.complianceState
			});
		}
	}

	stale.sort((a, b) => b.daysSinceSync - a.daysSinceSync);
	return stale;
}

export async function generateFailedDeploymentsReport(
	client: GraphClient
): Promise<FailedDeploymentItem[]> {
	const response = await fetchAllReportRows(
		client,
		'/deviceManagement/reports/getFailedMobileAppsReport',
		{
			select: ['ApplicationId', 'DisplayName', 'Platform', 'FailedDeviceCount']
		}
	);

	return parseReportRows<FailedDeploymentItem>(response, {
		ApplicationId: 'applicationId',
		DisplayName: 'displayName',
		Platform: 'platform',
		FailedDeviceCount: 'failedDeviceCount'
	});
}

function isCoveragePage(body: unknown): body is CoveragePage {
	return (
		typeof body === 'object' &&
		body !== null &&
		Array.isArray((body as Partial<CoveragePage>).value)
	);
}

function unavailableCoverageItem(item: {
	id: string;
	displayName: string;
	itemType: string;
}): AssignmentCoverageItem {
	return {
		id: item.id,
		displayName: item.displayName,
		itemType: item.itemType,
		assignmentCount: null,
		hasAllDevices: null,
		hasAllUsers: null
	};
}

async function resolveCoverageItems(
	client: GraphClient,
	items: { id: string; displayName: string; itemType: string; assignmentUrl: string }[]
): Promise<AssignmentCoverageItem[]> {
	const batchRequests: BatchRequestItem[] = items.map((item, idx) => ({
		id: String(idx),
		method: 'GET' as const,
		url: item.assignmentUrl
	}));

	const responses = batchRequests.length > 0 ? await client.batch(batchRequests) : [];
	const responseById = new Map(responses.map((r) => [r.id, r]));

	const results: AssignmentCoverageItem[] = [];
	for (let idx = 0; idx < items.length; idx++) {
		const item = items[idx];
		const resp = responseById.get(String(idx));

		if (!resp || resp.status < 200 || resp.status >= 300 || !isCoveragePage(resp.body)) {
			results.push(unavailableCoverageItem(item));
			continue;
		}

		try {
			const assignments = await fetchAssignments(client, resp.body);
			let hasAllDevices = false;
			let hasAllUsers = false;
			for (const assignment of assignments) {
				const targetType = assignment.target?.['@odata.type'] ?? '';
				if (targetType.includes('allDevicesAssignmentTarget')) hasAllDevices = true;
				if (targetType.includes('allLicensedUsersAssignmentTarget')) hasAllUsers = true;
			}

			results.push({
				id: item.id,
				displayName: item.displayName,
				itemType: item.itemType,
				assignmentCount: assignments.length,
				hasAllDevices,
				hasAllUsers
			});
		} catch (err) {
			if (err instanceof AuthenticationError) throw err;
			results.push(unavailableCoverageItem(item));
		}
	}

	return results;
}

export async function generateAssignmentCoverageReport(
	client: GraphClient
): Promise<AssignmentCoverageItem[]> {
	const [apps, profiles, compliance] = await Promise.all([
		listApps(client),
		listConfigPolicies(client),
		listCompliancePolicies(client)
	]);

	const items: { id: string; displayName: string; itemType: string; assignmentUrl: string }[] = [];

	for (const app of apps) {
		items.push({
			id: app.id,
			displayName: app.displayName,
			itemType: 'App',
			assignmentUrl: `/deviceAppManagement/mobileApps/${app.id}/assignments`
		});
	}

	for (const profile of profiles) {
		items.push({
			id: profile.id,
			displayName: profile.name,
			itemType: 'Profile',
			assignmentUrl: `/deviceManagement/configurationPolicies/${profile.id}/assignments`
		});
	}

	for (const policy of compliance) {
		items.push({
			id: policy.id,
			displayName: policy.displayName,
			itemType: 'Compliance',
			assignmentUrl: `/deviceManagement/deviceCompliancePolicies/${policy.id}/assignments`
		});
	}

	return resolveCoverageItems(client, items);
}

export async function generateComplianceSummaryReport(
	client: GraphClient
): Promise<AssignmentCoverageItem[]> {
	const policies = await listCompliancePolicies(client);

	return resolveCoverageItems(
		client,
		policies.map((policy) => ({
			id: policy.id,
			displayName: policy.displayName,
			itemType: 'Compliance',
			assignmentUrl: `/deviceManagement/deviceCompliancePolicies/${policy.id}/assignments`
		}))
	);
}
