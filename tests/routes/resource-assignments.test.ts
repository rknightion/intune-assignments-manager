// @vitest-environment happy-dom
// SPDX-License-Identifier: AGPL-3.0-only

import type { Component } from 'svelte';
import { tick } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
// Register the session mock before importing routes that use it.
import { clickButton, graphFetch, mountRoute, settleRoute } from './mount-route';
import { clearFilterCache } from '#lib/stores/filter-cache';
import { clearGroupCache } from '#lib/stores/group-cache';
import type { AssignmentTarget } from '#lib/types/graph';
import AppsDetail from '../../src/routes/apps/[id]/+page.svelte';
import AutopilotProfileDetail from '../../src/routes/autopilot/profiles/[id]/+page.svelte';
import ComplianceDetail from '../../src/routes/compliance/[id]/+page.svelte';
import ProfilesDetail from '../../src/routes/profiles/[id]/+page.svelte';
import RemediationsDetail from '../../src/routes/remediations/[id]/+page.svelte';
import ScriptsDetail from '../../src/routes/scripts/[id]/+page.svelte';
import SecurityDetail from '../../src/routes/security/[id]/+page.svelte';
import DriversDetail from '../../src/routes/updates/drivers/[id]/+page.svelte';
import FeatureUpdateDetail from '../../src/routes/updates/feature/[id]/+page.svelte';
import QualityUpdateDetail from '../../src/routes/updates/quality/[id]/+page.svelte';
import UpdateRingDetail from '../../src/routes/updates/rings/[id]/+page.svelte';

const ITEM_ID = 'fixture-item';
const GROUP_ID = '00000000-0000-4000-8000-000000000401';
const FILTER_ID = '00000000-0000-4000-8000-000000000501';

const noFilter = {
	deviceAndAppManagementAssignmentFilterId: null,
	deviceAndAppManagementAssignmentFilterType: 'none' as const
};

const groupTarget: AssignmentTarget = {
	'@odata.type': '#microsoft.graph.groupAssignmentTarget',
	groupId: GROUP_ID,
	...noFilter
};

const allDevicesTarget: AssignmentTarget = {
	'@odata.type': '#microsoft.graph.allDevicesAssignmentTarget',
	...noFilter
};

const filteredAllDevicesTarget: AssignmentTarget = {
	'@odata.type': '#microsoft.graph.allDevicesAssignmentTarget',
	deviceAndAppManagementAssignmentFilterId: FILTER_ID,
	deviceAndAppManagementAssignmentFilterType: 'exclude'
};

interface RouteScenario {
	name: string;
	route: Component;
	resourcePath: string;
	writePath: string;
	payloadKey:
		| 'mobileAppAssignments'
		| 'deviceHealthScriptAssignments'
		| 'deviceManagementScriptAssignments'
		| 'assignments';
	initialTab?: string;
	hasCsv: boolean;
	resourceBody: Record<string, unknown>;
	existingAssignment: Record<string, unknown>;
	expectedAddEntry: Record<string, unknown>;
	expectedEditEntry: Record<string, unknown>;
}

const scenarios: RouteScenario[] = [
	{
		name: 'Apps',
		route: AppsDetail,
		resourcePath: `/deviceAppManagement/mobileApps/${ITEM_ID}`,
		writePath: `/deviceAppManagement/mobileApps/${ITEM_ID}/assign`,
		payloadKey: 'mobileAppAssignments',
		hasCsv: true,
		resourceBody: {
			id: ITEM_ID,
			displayName: 'Fixture App',
			description: null,
			publisher: 'Fixture Publisher',
			'@odata.type': '#microsoft.graph.win32LobApp',
			largeIcon: null,
			isAssigned: true,
			appAvailability: 'lineOfBusiness'
		},
		existingAssignment: {
			id: 'existing-app-assign',
			intent: 'required',
			target: groupTarget,
			settings: { vpnOnDemand: true }
		},
		expectedAddEntry: {
			id: '',
			intent: 'available',
			target: allDevicesTarget,
			settings: null
		},
		expectedEditEntry: {
			id: 'existing-app-assign',
			intent: 'uninstall',
			target: {
				...groupTarget,
				deviceAndAppManagementAssignmentFilterId: FILTER_ID,
				deviceAndAppManagementAssignmentFilterType: 'exclude'
			},
			settings: { vpnOnDemand: true }
		}
	},
	{
		name: 'Profiles',
		route: ProfilesDetail,
		resourcePath: `/deviceManagement/configurationPolicies/${ITEM_ID}`,
		writePath: `/deviceManagement/configurationPolicies/${ITEM_ID}/assign`,
		payloadKey: 'assignments',
		hasCsv: true,
		resourceBody: {
			id: ITEM_ID,
			name: 'Fixture Profile',
			description: null,
			platforms: 'windows10',
			technologies: 'mdm',
			roleScopeTagIds: ['0'],
			settingCount: 1,
			isAssigned: true
		},
		existingAssignment: {
			id: 'existing-profile-assign',
			intent: null,
			target: groupTarget
		},
		expectedAddEntry: {
			id: '',
			intent: null,
			target: allDevicesTarget
		},
		expectedEditEntry: {
			id: 'existing-profile-assign',
			intent: null,
			target: {
				...groupTarget,
				deviceAndAppManagementAssignmentFilterId: FILTER_ID,
				deviceAndAppManagementAssignmentFilterType: 'exclude'
			}
		}
	},
	{
		name: 'Compliance',
		route: ComplianceDetail,
		resourcePath: `/deviceManagement/deviceCompliancePolicies/${ITEM_ID}`,
		writePath: `/deviceManagement/deviceCompliancePolicies/${ITEM_ID}/assign`,
		payloadKey: 'assignments',
		hasCsv: true,
		resourceBody: {
			id: ITEM_ID,
			displayName: 'Fixture Compliance',
			description: null,
			createdDateTime: '2026-01-01T00:00:00Z',
			lastModifiedDateTime: '2026-01-01T00:00:00Z',
			version: 1,
			roleScopeTagIds: ['0'],
			'@odata.type': '#microsoft.graph.windows10CompliancePolicy',
			isAssigned: true
		},
		existingAssignment: {
			id: 'existing-compliance-assign',
			target: groupTarget
		},
		expectedAddEntry: {
			id: '',
			target: allDevicesTarget
		},
		expectedEditEntry: {
			id: 'existing-compliance-assign',
			target: {
				...groupTarget,
				deviceAndAppManagementAssignmentFilterId: FILTER_ID,
				deviceAndAppManagementAssignmentFilterType: 'exclude'
			}
		}
	},
	{
		name: 'Security',
		route: SecurityDetail,
		resourcePath: `/deviceManagement/configurationPolicies/${ITEM_ID}`,
		writePath: `/deviceManagement/configurationPolicies/${ITEM_ID}/assign`,
		payloadKey: 'assignments',
		hasCsv: true,
		resourceBody: {
			id: ITEM_ID,
			name: 'Fixture Security',
			description: null,
			platforms: 'windows10',
			technologies: 'mdm',
			roleScopeTagIds: ['0'],
			settingCount: 1,
			isAssigned: true,
			templateReference: { templateFamily: 'endpointSecurityAntivirus' }
		},
		existingAssignment: {
			id: 'existing-security-assign',
			intent: null,
			target: groupTarget
		},
		expectedAddEntry: {
			id: '',
			intent: null,
			target: allDevicesTarget
		},
		expectedEditEntry: {
			id: 'existing-security-assign',
			intent: null,
			target: {
				...groupTarget,
				deviceAndAppManagementAssignmentFilterId: FILTER_ID,
				deviceAndAppManagementAssignmentFilterType: 'exclude'
			}
		}
	},
	{
		name: 'Scripts',
		route: ScriptsDetail,
		resourcePath: `/deviceManagement/deviceManagementScripts/${ITEM_ID}`,
		writePath: `/deviceManagement/deviceManagementScripts/${ITEM_ID}/assign`,
		payloadKey: 'deviceManagementScriptAssignments',
		initialTab: 'Assignments',
		hasCsv: true,
		resourceBody: {
			id: ITEM_ID,
			displayName: 'Fixture Script',
			description: null,
			scriptContent: null,
			createdDateTime: '2026-01-01T00:00:00Z',
			lastModifiedDateTime: '2026-01-01T00:00:00Z',
			runAsAccount: 'system',
			enforceSignatureCheck: false,
			fileName: 'fixture.ps1',
			runAs32Bit: false,
			roleScopeTagIds: ['0']
		},
		existingAssignment: {
			id: 'existing-script-assign',
			target: groupTarget
		},
		expectedAddEntry: {
			id: '',
			target: allDevicesTarget
		},
		expectedEditEntry: {
			id: 'existing-script-assign',
			target: {
				...groupTarget,
				deviceAndAppManagementAssignmentFilterId: FILTER_ID,
				deviceAndAppManagementAssignmentFilterType: 'exclude'
			}
		}
	},
	{
		name: 'Remediations',
		route: RemediationsDetail,
		resourcePath: `/deviceManagement/deviceHealthScripts/${ITEM_ID}`,
		writePath: `/deviceManagement/deviceHealthScripts/${ITEM_ID}/assign`,
		payloadKey: 'deviceHealthScriptAssignments',
		initialTab: 'Assignments',
		hasCsv: false,
		resourceBody: {
			id: ITEM_ID,
			displayName: 'Fixture Remediation',
			description: null,
			publisher: 'Fixture Publisher',
			detectionScriptContent: null,
			remediationScriptContent: null,
			runAsAccount: 'system',
			enforceSignatureCheck: false,
			runAs32Bit: false,
			createdDateTime: '2026-01-01T00:00:00Z',
			lastModifiedDateTime: '2026-01-01T00:00:00Z',
			isGlobalScript: false
		},
		existingAssignment: {
			id: 'existing-remediation-assign',
			target: groupTarget,
			runRemediationScript: false,
			runSchedule: { '@odata.type': '#microsoft.graph.dailySchedule', interval: 3 }
		},
		expectedAddEntry: {
			id: '',
			target: allDevicesTarget,
			runRemediationScript: true,
			runSchedule: null
		},
		expectedEditEntry: {
			id: 'existing-remediation-assign',
			target: {
				...groupTarget,
				deviceAndAppManagementAssignmentFilterId: FILTER_ID,
				deviceAndAppManagementAssignmentFilterType: 'exclude'
			},
			runRemediationScript: false,
			runSchedule: { '@odata.type': '#microsoft.graph.dailySchedule', interval: 3 }
		}
	},
	{
		name: 'Autopilot Profiles',
		route: AutopilotProfileDetail,
		resourcePath: `/deviceManagement/windowsAutopilotDeploymentProfiles/${ITEM_ID}`,
		writePath: `/deviceManagement/windowsAutopilotDeploymentProfiles/${ITEM_ID}/assign`,
		payloadKey: 'assignments',
		initialTab: 'Assignments',
		hasCsv: false,
		resourceBody: {
			id: ITEM_ID,
			displayName: 'Fixture Autopilot',
			description: null,
			deviceNameTemplate: 'CORP-%SERIAL%',
			language: 'en-GB',
			preprovisioningAllowed: true,
			outOfBoxExperienceSettings: null,
			createdDateTime: '2026-01-01T00:00:00Z',
			lastModifiedDateTime: '2026-01-01T00:00:00Z'
		},
		existingAssignment: {
			id: 'existing-autopilot-assign',
			target: groupTarget
		},
		expectedAddEntry: {
			id: '',
			target: allDevicesTarget
		},
		expectedEditEntry: {
			id: 'existing-autopilot-assign',
			target: {
				...groupTarget,
				deviceAndAppManagementAssignmentFilterId: FILTER_ID,
				deviceAndAppManagementAssignmentFilterType: 'exclude'
			}
		}
	},
	{
		name: 'Update Rings',
		route: UpdateRingDetail,
		resourcePath: `/deviceManagement/deviceConfigurations/${ITEM_ID}`,
		writePath: `/deviceManagement/deviceConfigurations/${ITEM_ID}/assign`,
		payloadKey: 'assignments',
		hasCsv: true,
		resourceBody: {
			id: ITEM_ID,
			displayName: 'Fixture Ring',
			description: null,
			qualityUpdatesDeferralPeriodInDays: 7,
			featureUpdatesDeferralPeriodInDays: 14,
			qualityUpdatesPaused: false,
			featureUpdatesPaused: false,
			deliveryOptimizationMode: null,
			driversExcluded: false,
			allowWindows11Upgrade: true,
			deadlineForQualityUpdatesInDays: null,
			deadlineForFeatureUpdatesInDays: null,
			engagedRestartDeadlineInDays: null,
			updateNotificationLevel: null,
			userPauseAccess: null,
			businessReadyUpdatesOnly: null,
			createdDateTime: '2026-01-01T00:00:00Z',
			lastModifiedDateTime: '2026-01-01T00:00:00Z',
			'@odata.type': '#microsoft.graph.windowsUpdateForBusinessConfiguration'
		},
		existingAssignment: {
			id: 'existing-ring-assign',
			target: groupTarget
		},
		expectedAddEntry: {
			id: '',
			target: allDevicesTarget
		},
		expectedEditEntry: {
			id: 'existing-ring-assign',
			target: {
				...groupTarget,
				deviceAndAppManagementAssignmentFilterId: FILTER_ID,
				deviceAndAppManagementAssignmentFilterType: 'exclude'
			}
		}
	},
	{
		name: 'Feature Updates',
		route: FeatureUpdateDetail,
		resourcePath: `/deviceManagement/windowsFeatureUpdateProfiles/${ITEM_ID}`,
		writePath: `/deviceManagement/windowsFeatureUpdateProfiles/${ITEM_ID}/assignments`,
		payloadKey: 'assignments',
		hasCsv: true,
		resourceBody: {
			id: ITEM_ID,
			displayName: 'Fixture Feature Update',
			description: null,
			featureUpdateVersion: 'Windows 11, version 24H2',
			rolloutSettings: null,
			endOfSupportDate: null,
			createdDateTime: '2026-01-01T00:00:00Z',
			lastModifiedDateTime: '2026-01-01T00:00:00Z'
		},
		existingAssignment: {
			id: 'existing-feature-assign',
			target: groupTarget
		},
		expectedAddEntry: {
			id: '',
			target: allDevicesTarget
		},
		expectedEditEntry: {
			id: 'existing-feature-assign',
			target: {
				...groupTarget,
				deviceAndAppManagementAssignmentFilterId: FILTER_ID,
				deviceAndAppManagementAssignmentFilterType: 'exclude'
			}
		}
	},
	{
		name: 'Quality Updates',
		route: QualityUpdateDetail,
		resourcePath: `/deviceManagement/windowsQualityUpdateProfiles/${ITEM_ID}`,
		writePath: `/deviceManagement/windowsQualityUpdateProfiles/${ITEM_ID}/assignments`,
		payloadKey: 'assignments',
		hasCsv: true,
		resourceBody: {
			id: ITEM_ID,
			displayName: 'Fixture Quality Update',
			description: null,
			expeditedUpdateSettings: null,
			releaseDateDisplayName: '2026-12',
			createdDateTime: '2026-01-01T00:00:00Z',
			lastModifiedDateTime: '2026-01-01T00:00:00Z'
		},
		existingAssignment: {
			id: 'existing-quality-assign',
			target: groupTarget
		},
		expectedAddEntry: {
			id: '',
			target: allDevicesTarget
		},
		expectedEditEntry: {
			id: 'existing-quality-assign',
			target: {
				...groupTarget,
				deviceAndAppManagementAssignmentFilterId: FILTER_ID,
				deviceAndAppManagementAssignmentFilterType: 'exclude'
			}
		}
	},
	{
		name: 'Driver Updates',
		route: DriversDetail,
		resourcePath: `/deviceManagement/windowsDriverUpdateProfiles/${ITEM_ID}`,
		writePath: `/deviceManagement/windowsDriverUpdateProfiles/${ITEM_ID}/assignments`,
		payloadKey: 'assignments',
		hasCsv: true,
		resourceBody: {
			id: ITEM_ID,
			displayName: 'Fixture Driver Update',
			description: null,
			approvalType: 'manual',
			deviceReporting: 5,
			newUpdates: 2,
			deploymentDeferralInDays: 3,
			createdDateTime: '2026-01-01T00:00:00Z',
			lastModifiedDateTime: '2026-01-01T00:00:00Z'
		},
		existingAssignment: {
			id: 'existing-driver-assign',
			target: groupTarget
		},
		expectedAddEntry: {
			id: '',
			target: allDevicesTarget
		},
		expectedEditEntry: {
			id: 'existing-driver-assign',
			target: {
				...groupTarget,
				deviceAndAppManagementAssignmentFilterId: FILTER_ID,
				deviceAndAppManagementAssignmentFilterType: 'exclude'
			}
		}
	}
];

function openDialog(): HTMLDialogElement {
	const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
	expect(dialog).not.toBeNull();
	return dialog!;
}

function clickInDialog(label: string): void {
	const dialog = openDialog();
	const button = [...dialog.querySelectorAll('button')].find((b) => b.textContent.trim() === label);
	expect(button, `Missing dialog button: ${label}`).toBeDefined();
	button!.click();
}

afterEach(() => {
	clearFilterCache();
	clearGroupCache();
});

describe('resource detail assignment management across all 11 routes', () => {
	it.each(scenarios)(
		'$name preserves add, edit, delete payloads, target/filter names, and CSV capability',
		async (scenario) => {
			let currentAssignments: Record<string, unknown>[] = [scenario.existingAssignment];
			const writes: { path: string; body: Record<string, unknown> }[] = [];

			graphFetch((url, init) => {
				const path = url.pathname.replace(/^\/beta/, '');
				const method = (init?.method ?? 'GET').toUpperCase();

				if (path === '/deviceManagement/assignmentFilters') {
					return Response.json({
						value: [
							{
								id: FILTER_ID,
								displayName: 'Corp Windows',
								description: null,
								platform: 'windows10AndLater',
								rule: 'device.osVersion -startsWith "10"'
							}
						]
					});
				}
				if (path === '/$batch') {
					const batchBody = JSON.parse(String(init?.body)) as {
						requests: { id: string; url: string }[];
					};
					return Response.json({
						responses: batchBody.requests.map((req) => ({
							id: req.id,
							status: 200,
							body: { id: GROUP_ID, displayName: 'Engineering Devices', groupTypes: [] }
						}))
					});
				}
				if (method === 'GET' && path === scenario.resourcePath) {
					return Response.json(scenario.resourceBody);
				}
				if (method === 'GET' && path === `${scenario.resourcePath}/assignments`) {
					return Response.json({ value: currentAssignments });
				}
				if (method === 'POST' && path === scenario.writePath) {
					const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
					writes.push({ path, body });
					const nextList = body[scenario.payloadKey] as Record<string, unknown>[];
					currentAssignments = nextList.map((entry, idx) => ({
						...entry,
						id: (entry.id as string) || `server-id-${idx}`
					}));
					return new Response(null, { status: 204 });
				}

				throw new Error(`Unexpected Graph request: ${method} ${path}`);
			});

			mountRoute(scenario.route);
			await settleRoute();

			if (scenario.initialTab) {
				clickButton(scenario.initialTab);
				await settleRoute();
			}

			// Group name resolved from batch lookup
			expect(document.body.textContent).toContain('Engineering Devices');

			// CSV export presence matches route contract
			const csvButton = [...document.querySelectorAll('button')].find((b) =>
				b.textContent.includes('Export CSV')
			);
			expect(Boolean(csvButton)).toBe(scenario.hasCsv);

			// 1. Add assignment
			clickButton('Add Assignment');
			await tick();
			clickInDialog('All Devices');
			await tick();
			if (scenario.name === 'Apps') {
				const availableRadio = openDialog().querySelector<HTMLInputElement>(
					'input[name="editor-intent"][value="available"]'
				);
				availableRadio!.click();
				await tick();
			}
			clickInDialog('Add Assignment');
			await settleRoute();

			expect(writes[0]).toEqual({
				path: scenario.writePath,
				body: {
					[scenario.payloadKey]: [scenario.existingAssignment, scenario.expectedAddEntry]
				}
			});
			expect(document.body.textContent).toContain('All Devices');

			// 2. Edit first assignment (group) to attach filter (and intent on Apps)
			const editButtons = document.querySelectorAll<HTMLButtonElement>(
				'button[aria-label="Edit assignment"]'
			);
			expect(editButtons.length).toBe(2);
			editButtons[0].click();
			await settleRoute();

			if (scenario.name === 'Apps') {
				const uninstallRadio = openDialog().querySelector<HTMLInputElement>(
					'input[name="editor-intent"][value="uninstall"]'
				);
				uninstallRadio!.click();
				await tick();
			}
			const filterToggle = openDialog().querySelector<HTMLButtonElement>(
				'button[aria-label="Apply an assignment filter"]'
			);
			filterToggle!.click();
			await settleRoute();

			const filterSelect = openDialog().querySelector<HTMLSelectElement>(
				'select[aria-label="Assignment filter"]'
			)!;
			filterSelect.value = FILTER_ID;
			filterSelect.dispatchEvent(new Event('change', { bubbles: true }));
			await tick();

			const excludeRadio = openDialog().querySelector<HTMLInputElement>(
				'input[name="editor-filterType"][value="exclude"]'
			);
			excludeRadio!.click();
			await tick();

			clickInDialog('Save Changes');
			await settleRoute();

			expect(writes[1].path).toBe(scenario.writePath);
			const editedList = writes[1].body[scenario.payloadKey] as Record<string, unknown>[];
			expect(editedList[0]).toEqual(scenario.expectedEditEntry);
			expect(document.body.textContent).toContain('Filter: Corp Windows (exclude)');

			// 3. Delete the first assignment
			const deleteButtons = document.querySelectorAll<HTMLButtonElement>(
				'button[aria-label="Delete assignment"]'
			);
			deleteButtons[0].click();
			await tick();
			clickInDialog('Delete');
			await settleRoute();

			expect(writes[2].path).toBe(scenario.writePath);
			const afterDeleteList = writes[2].body[scenario.payloadKey] as Record<string, unknown>[];
			expect(afterDeleteList).toHaveLength(1);
			expect(afterDeleteList[0].target).toEqual(allDevicesTarget);
			const rowsPanel = document.querySelector('[role="tabpanel"] .panel');
			expect(rowsPanel?.textContent).not.toContain('Engineering Devices');
			expect(rowsPanel?.textContent).toContain('All Devices');
			expect(document.querySelectorAll('button[aria-label="Delete assignment"]')).toHaveLength(1);
		}
	);

	it('surfaces save errors and clears them on retry without dropping assignments', async () => {
		graphFetch((url, init) => {
			const path = url.pathname.replace(/^\/beta/, '');
			const method = (init?.method ?? 'GET').toUpperCase();
			if (path === '/deviceManagement/assignmentFilters') return Response.json({ value: [] });
			if (method === 'GET' && path === `/deviceManagement/deviceCompliancePolicies/${ITEM_ID}`) {
				return Response.json(scenarios[2].resourceBody);
			}
			if (
				method === 'GET' &&
				path === `/deviceManagement/deviceCompliancePolicies/${ITEM_ID}/assignments`
			) {
				return Response.json({ value: [{ id: 'a1', target: filteredAllDevicesTarget }] });
			}
			if (method === 'POST') {
				return Response.json({ error: { message: 'Write rejected' } }, { status: 403 });
			}
			throw new Error(`Unexpected Graph request: ${method} ${path}`);
		});

		mountRoute(ComplianceDetail);
		await settleRoute();

		const deleteBtn = document.querySelector<HTMLButtonElement>(
			'button[aria-label="Delete assignment"]'
		)!;
		deleteBtn.click();
		await tick();
		clickInDialog('Delete');
		await settleRoute();

		expect(document.body.textContent).toContain(
			'You do not have permission to perform this action'
		);
		expect(document.body.textContent).toContain('All Devices');

		clickButton('Try again');
		await tick();
		expect(document.body.textContent).not.toContain(
			'You do not have permission to perform this action'
		);
	});
});
