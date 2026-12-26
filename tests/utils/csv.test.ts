// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
import type { GraphClient } from '#lib/graph/client';
import {
	exportAssignmentsCsv,
	loadImportWizard,
	parseAssignmentRows,
	validateImportRows
} from '#lib/utils/csv-assignments';
import { parseCsv, serializeCsv } from '#lib/utils/csv';

const cells = (values: string[]) =>
	parseCsv(
		serializeCsv(
			values.map((_, i) => `c${i}`),
			[values]
		)
	).rows[0];

/** A client whose group search finds the given names, each with an ID made from its position. */
function withGroups(...names: string[]): GraphClient {
	const value = names.map((displayName, i) => ({ id: `group-${i}`, displayName }));
	return { request: async () => ({ value }) } as unknown as GraphClient;
}

const importByGroupName = (client: GraphClient, groupName: string) => {
	const csv = `ItemType,ItemName,ItemId,TargetType,GroupName\napp,Example,item-1,group,${groupName}`;
	return validateImportRows(client, parseAssignmentRows(parseCsv(csv)).rows);
};

describe('assignment import by group name', () => {
	it('looks a name up exactly as it was written', async () => {
		const { valid } = await importByGroupName(withGroups("'-Pilot"), "'-Pilot");

		expect(valid.map((r) => [r.groupName, r.resolvedGroupId])).toEqual([["'-Pilot", 'group-0']]);
	});

	it('then tries it without the apostrophe an export adds', async () => {
		const { valid } = await importByGroupName(withGroups('-Pilot'), "'-Pilot");

		expect(valid.map((r) => [r.groupName, r.resolvedGroupId])).toEqual([['-Pilot', 'group-0']]);
	});

	it('does not choose when both forms are groups', async () => {
		const { valid, errors } = await importByGroupName(withGroups('-Pilot', "'-Pilot"), "'-Pilot");

		expect(valid).toEqual([]);
		expect(errors.map((e) => [e.field, e.message])).toEqual([
			['GroupName', expect.stringContaining('GroupId')]
		]);
	});
});

describe('wizard import', () => {
	it('round-trips built-in targets and loads scripts and rings from their own collections', async () => {
		const csv = exportAssignmentsCsv(
			['script', 'updateRing'].flatMap((kind) =>
				(
					[
						'#microsoft.graph.allDevicesAssignmentTarget',
						'#microsoft.graph.allLicensedUsersAssignmentTarget'
					] as const
				).map((type) => ({
					itemType: kind as 'script' | 'updateRing',
					itemId: kind,
					itemName: kind,
					intent: null,
					target: {
						'@odata.type': type,
						deviceAndAppManagementAssignmentFilterId: null,
						deviceAndAppManagementAssignmentFilterType: 'none' as const
					}
				}))
			),
			new Map(),
			new Map()
		);
		const parsed = parseAssignmentRows(parseCsv(csv.replace('allUsers', 'ALLUSERS')));
		expect(parsed.errors).toEqual([]);
		const client = {
			request: async (path: string) => ({ id: path.split('/').at(-1), displayName: path })
		} as unknown as GraphClient;
		const wizard = await loadImportWizard(
			client,
			(await validateImportRows(client, parsed.rows)).valid
		);
		expect(wizard.selectedGroups.map((g) => g.type)).toEqual(['allDevices', 'allUsers']);
		expect(wizard.selectedScripts[0].displayName).toBe(
			'/deviceManagement/deviceManagementScripts/script'
		);
		expect(wizard.selectedUpdateRings[0].displayName).toBe(
			'/deviceManagement/deviceConfigurations/updateRing'
		);
	});

	it.each(['other,required,,', 'one,available,,', 'one,required,group-0,exclude'])(
		'refuses a different target, intent or filter: %s',
		async (second) => {
			const csv = `ItemType,ItemName,ItemId,TargetType,GroupId,Intent,FilterId,FilterMode\napp,A,a,group,one,required,,\napp,B,b,group,${second}`;
			const result = await validateImportRows(
				{
					fetchAll: async () => [
						{ id: 'group-0', displayName: 'Filter', platform: 'windows10AndLater', rule: '' }
					]
				} as unknown as GraphClient,
				parseAssignmentRows(parseCsv(csv)).rows
			);
			expect(result.errors[0]?.message).toMatch(/same/i);
			expect(result.valid).toEqual([]);
		}
	);
});

describe('spreadsheet export', () => {
	it('writes text that looks like a formula as text', () => {
		const names = ['=1+1', '+SUM(A1)', '-2+3', '@cmd', '＝1+1', '=HYPERLINK("x","y")'];
		expect(Object.values(cells(names))).toEqual(names.map((name) => `'${name}`));
		expect(serializeCsv(['a'], [['\tx']])).toContain("'\tx");
	});

	it('leaves ordinary text and numbers alone', () => {
		const values = ['Sales - EMEA', "O'Brien", '-2016345612', '+1.5', '-', "'quoted'", ''];
		expect(Object.values(cells(values))).toEqual(values);
	});

	it('gives back the original names when an exported assignment file is imported', async () => {
		for (const name of ['=Finance', '-Pilot devices', "'=already quoted", "'plain"]) {
			const csv = exportAssignmentsCsv(
				[
					{
						itemType: 'app',
						itemName: name,
						itemId: 'item-1',
						target: {
							'@odata.type': '#microsoft.graph.groupAssignmentTarget',
							groupId: 'group-1',
							deviceAndAppManagementAssignmentFilterId: null,
							deviceAndAppManagementAssignmentFilterType: 'none'
						},
						intent: 'required'
					}
				],
				new Map([['group-1', name]]),
				new Map()
			);
			const { rows } = parseAssignmentRows(parseCsv(csv));
			const [row] = (await validateImportRows(withGroups(), rows)).valid;
			expect([row.itemName, row.groupName]).toEqual([name, name]);
		}
	});
});
