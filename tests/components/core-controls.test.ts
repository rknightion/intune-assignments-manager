// SPDX-License-Identifier: AGPL-3.0-only

import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import CsvImportDialog from '#lib/components/csv/CsvImportDialog.svelte';
import ReportTable from '#lib/components/reports/ReportTable.svelte';
import DeviceRow from '#lib/components/ui/DeviceRow.svelte';
import type { ManagedDevice } from '#lib/types/device';

vi.mock('#lib/stores/graph', () => ({ getGraphClient: vi.fn() }));

const device = {
	id: 'fixture-device',
	deviceName: 'Test laptop',
	operatingSystem: 'Windows',
	complianceState: 'compliant',
	managedDeviceOwnerType: 'company',
	lastSyncDateTime: null
} as ManagedDevice;

const columns = [
	{ key: 'name', label: 'Name', sortable: true },
	{ key: 'result', label: 'Result', sortable: true },
	{ key: 'details', label: 'Details' }
];

describe('keyboard-accessible core controls', () => {
	it('renders device selection as a named checkbox outside the device link', () => {
		const { body } = render(DeviceRow, { props: { device, selectable: true, selected: true } });
		const checkbox = body.match(/<input\b[^>]*type="checkbox"[^>]*>/)?.[0];
		expect(checkbox).toContain('aria-label="Select Test laptop"');
		expect(checkbox).toContain('checked');
		expect(checkbox).not.toContain('tabindex="-1"');
		expect(body).toMatch(/<a\b[^>]*href="\/devices\/fixture-device"/);
		expect(body.match(/<a\b[^>]*>[\s\S]*?<\/a>/)?.[0]).not.toContain('<input');
	});

	it.each([
		['asc', 'ascending'],
		['desc', 'descending']
	] as const)(
		'reports %s sorting on the active column with native sort controls',
		(sortDir, ariaSort) => {
			const { body } = render(ReportTable, {
				props: { columns, rows: [], sortKey: 'result', sortDir, onsort: () => {} }
			});
			const [name, result, details] = body.match(/<th\b[^>]*>[\s\S]*?<\/th>/g) ?? [];
			expect(name).toContain('<button');
			expect(result).toContain('<button');
			expect(result).toContain(`aria-sort="${ariaSort}"`);
			expect(name).not.toContain('aria-sort');
			expect(details).not.toContain('<button');
		}
	);

	it('keeps the labelled CSV file input available to keyboard users', () => {
		const { body } = render(CsvImportDialog, {
			props: { open: true, onClose: () => {}, onImport: () => {} }
		});
		const label = body.match(/<label\b[^>]*>[\s\S]*?<\/label>/)?.[0];
		const file = label?.match(/<input\b[^>]*type="file"[^>]*>/)?.[0];
		expect(label).toContain('Choose a CSV file');
		expect(file).toContain('accept=".csv"');
		expect(file).not.toMatch(/\b(?:hidden|disabled)\s|\btabindex="-1"/);
		expect(file).not.toMatch(/class="[^"]*\bhidden\b/);
	});
});
