// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
import { exportAssignmentsCsv, parseAssignmentRows } from '#lib/utils/csv-assignments';
import { parseCsv, serializeCsv } from '#lib/utils/csv';

const cells = (values: string[]) =>
	parseCsv(
		serializeCsv(
			values.map((_, i) => `c${i}`),
			[values]
		)
	).rows[0];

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

	it('gives back the original names when an exported assignment file is imported', () => {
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
			const [row] = parseAssignmentRows(parseCsv(csv)).rows;
			expect([row.itemName, row.groupName]).toEqual([name, name]);
		}
	});
});
