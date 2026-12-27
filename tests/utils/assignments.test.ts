// SPDX-License-Identifier: AGPL-3.0-only

import { afterEach, describe, expect, it } from 'vitest';
import type { GraphClient } from '#lib/graph/client';
import { clearFilterCache, ensureFiltersLoaded } from '#lib/stores/filter-cache';
import type { AssignmentTarget, MobileAppAssignment } from '#lib/types/graph';
import type { DeviceHealthScriptAssignment } from '#lib/types/remediation';
import {
	buildFilterNames,
	extractUniqueGroupIds,
	removeAssignmentByTarget,
	resolveFilterName,
	resolveTargetName,
	upsertAssignment
} from '#lib/utils/assignments';

const FILTER_A = '00000000-0000-4000-8000-0000000000a1';
const FILTER_MISSING = '00000000-0000-4000-8000-0000000000a2';
const GROUP_1 = '00000000-0000-4000-8000-0000000000b1';
const GROUP_2 = '00000000-0000-4000-8000-0000000000b2';
const GROUP_UNKNOWN = '00000000-0000-4000-8000-0000000000b3';

const filterFields = {
	deviceAndAppManagementAssignmentFilterId: null,
	deviceAndAppManagementAssignmentFilterType: 'none' as const
};

afterEach(() => {
	clearFilterCache();
});

describe('assignment target and filter helpers', () => {
	it('resolves built-in, known group, unknown group, and unknown targets with optional fallbacks', () => {
		const groupNames = new Map([[GROUP_1, 'Engineering Devices']]);

		expect(
			resolveTargetName(
				{ '@odata.type': '#microsoft.graph.allDevicesAssignmentTarget', ...filterFields },
				groupNames
			)
		).toBe('All Devices');
		expect(
			resolveTargetName(
				{ '@odata.type': '#microsoft.graph.allLicensedUsersAssignmentTarget', ...filterFields },
				groupNames
			)
		).toBe('All Users');
		expect(
			resolveTargetName(
				{
					'@odata.type': '#microsoft.graph.groupAssignmentTarget',
					groupId: GROUP_1,
					...filterFields
				},
				groupNames
			)
		).toBe('Engineering Devices');
		expect(
			resolveTargetName(
				{
					'@odata.type': '#microsoft.graph.exclusionGroupAssignmentTarget',
					groupId: GROUP_UNKNOWN,
					...filterFields
				},
				groupNames
			)
		).toBe(GROUP_UNKNOWN);
		expect(
			resolveTargetName(
				{
					'@odata.type': '#microsoft.graph.exclusionGroupAssignmentTarget',
					groupId: GROUP_UNKNOWN,
					...filterFields
				},
				groupNames,
				{ unknownGroupLabel: (id) => `Unknown (${id})` }
			)
		).toBe(`Unknown (${GROUP_UNKNOWN})`);

		const unknownTarget = {
			'@odata.type': '#microsoft.graph.customAssignmentTarget',
			...filterFields
		} as unknown as AssignmentTarget;
		expect(resolveTargetName(unknownTarget, groupNames)).toBe('Unknown target');
		expect(resolveTargetName(unknownTarget, groupNames, { unknownTargetLabel: 'Unknown' })).toBe(
			'Unknown'
		);
	});

	it('extracts deduplicated group IDs across include and exclude targets', () => {
		const assignments = [
			{
				target: { '@odata.type': '#microsoft.graph.allDevicesAssignmentTarget', ...filterFields }
			},
			{
				target: {
					'@odata.type': '#microsoft.graph.groupAssignmentTarget',
					groupId: GROUP_1,
					...filterFields
				}
			},
			{
				target: {
					'@odata.type': '#microsoft.graph.exclusionGroupAssignmentTarget',
					groupId: GROUP_1,
					...filterFields
				}
			},
			{
				target: {
					'@odata.type': '#microsoft.graph.exclusionGroupAssignmentTarget',
					groupId: GROUP_2,
					...filterFields
				}
			}
		] satisfies { target: AssignmentTarget }[];

		expect(extractUniqueGroupIds(assignments)).toEqual([GROUP_1, GROUP_2]);
	});

	it('resolves filter names and builds unique filter maps from the filter cache', async () => {
		const client = {
			fetchAll: async () => [
				{
					id: FILTER_A,
					displayName: 'Corporate Windows',
					description: null,
					platform: 'windows10AndLater',
					rule: 'device.osVersion -startsWith "10"'
				}
			]
		} as unknown as GraphClient;

		await ensureFiltersLoaded(client);

		const withKnownFilter: AssignmentTarget = {
			'@odata.type': '#microsoft.graph.allDevicesAssignmentTarget',
			deviceAndAppManagementAssignmentFilterId: FILTER_A,
			deviceAndAppManagementAssignmentFilterType: 'include'
		};
		const withUnknownFilter: AssignmentTarget = {
			'@odata.type': '#microsoft.graph.allLicensedUsersAssignmentTarget',
			deviceAndAppManagementAssignmentFilterId: FILTER_MISSING,
			deviceAndAppManagementAssignmentFilterType: 'exclude'
		};
		const withoutFilter: AssignmentTarget = {
			'@odata.type': '#microsoft.graph.groupAssignmentTarget',
			groupId: GROUP_1,
			...filterFields
		};

		expect(resolveFilterName(withKnownFilter)).toBe('Corporate Windows');
		expect(resolveFilterName(withUnknownFilter)).toBe(FILTER_MISSING);
		expect(resolveFilterName(withoutFilter)).toBeNull();

		const filterMap = buildFilterNames([
			{ target: withKnownFilter },
			{ target: withKnownFilter },
			{ target: withUnknownFilter },
			{ target: withoutFilter }
		]);
		expect([...filterMap.entries()]).toEqual([[FILTER_A, 'Corporate Windows']]);
	});

	it('upserts and removes assignments while preserving resource-specific fields on edit', () => {
		const existingApp: MobileAppAssignment[] = [
			{
				id: 'assign-1',
				intent: 'available',
				target: { '@odata.type': '#microsoft.graph.allDevicesAssignmentTarget', ...filterFields },
				settings: { vpnOnDemand: true }
			}
		];

		const editedTarget: AssignmentTarget = {
			'@odata.type': '#microsoft.graph.allDevicesAssignmentTarget',
			deviceAndAppManagementAssignmentFilterId: FILTER_A,
			deviceAndAppManagementAssignmentFilterType: 'include'
		};

		const afterEdit = upsertAssignment(
			existingApp,
			editedTarget,
			(existing, target): MobileAppAssignment => ({
				id: existing?.id ?? '',
				intent: 'required',
				target,
				settings: existing?.settings ?? null
			})
		);
		expect(afterEdit).toEqual([
			{
				id: 'assign-1',
				intent: 'required',
				target: editedTarget,
				settings: { vpnOnDemand: true }
			}
		]);

		const addedTarget: AssignmentTarget = {
			'@odata.type': '#microsoft.graph.allLicensedUsersAssignmentTarget',
			...filterFields
		};
		const afterAdd = upsertAssignment(
			afterEdit,
			addedTarget,
			(existing, target): MobileAppAssignment => ({
				id: existing?.id ?? '',
				intent: 'uninstall',
				target,
				settings: existing?.settings ?? null
			})
		);
		expect(afterAdd).toHaveLength(2);
		expect(afterAdd[1]).toEqual({
			id: '',
			intent: 'uninstall',
			target: addedTarget,
			settings: null
		});

		const afterDelete = removeAssignmentByTarget(afterAdd, editedTarget);
		expect(afterDelete).toEqual([afterAdd[1]]);

		const existingRemediation: DeviceHealthScriptAssignment[] = [
			{
				id: 'rem-1',
				target: { '@odata.type': '#microsoft.graph.allDevicesAssignmentTarget', ...filterFields },
				runRemediationScript: false,
				runSchedule: { '@odata.type': '#microsoft.graph.dailySchedule', interval: 2 }
			}
		];
		const updatedRemediation = upsertAssignment(
			existingRemediation,
			editedTarget,
			(existing, target) => ({
				id: existing?.id ?? '',
				target,
				runRemediationScript: existing ? existing.runRemediationScript : true,
				runSchedule: existing ? existing.runSchedule : null
			})
		);
		expect(updatedRemediation[0]).toEqual({
			id: 'rem-1',
			target: editedTarget,
			runRemediationScript: false,
			runSchedule: { '@odata.type': '#microsoft.graph.dailySchedule', interval: 2 }
		});
	});
});
