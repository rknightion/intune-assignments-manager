// SPDX-License-Identifier: AGPL-3.0-only

import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildAssignmentFilter, buildAuditFilter, fetchAuditNextPage } from '#lib/graph/audit';
import { createGraphClient, type GraphClient } from '#lib/graph/client';
import { searchGroups } from '#lib/graph/groups';
import { getAppInstallSummary } from '#lib/graph/status';
import { validateImportRows, type CsvAssignmentRow } from '#lib/utils/csv-assignments';

const ID = '00000000-0000-4000-8000-000000000001';

function jsonResponse(body: unknown): Response {
	return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
}

function capturingClient(response: unknown) {
	const request = vi.fn(async () => response);
	return { request, client: { request } as unknown as GraphClient };
}

const originalFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = originalFetch;
});

describe('query literals', () => {
	it('escapes quotes and backslashes in a group search', async () => {
		const { client, request } = capturingClient({ value: [] });
		await searchGroups(client, 'Sales "EMEA" \\ North');

		expect(request).toHaveBeenCalledWith('/groups', {
			params: expect.objectContaining({
				$search: '"displayName:Sales \\"EMEA\\" \\\\ North"'
			})
		});
	});

	it('doubles apostrophes in OData string literals', async () => {
		expect(buildAuditFilter({ categories: ["O'Brien"] })).toBe("(category eq 'O''Brien')");

		const { client, request } = capturingClient({ Schema: [], Values: [] });
		await getAppInstallSummary(client, "a'b");
		expect(request).toHaveBeenCalledWith(
			'/deviceManagement/reports/getAppStatusOverviewReport',
			expect.objectContaining({
				body: expect.objectContaining({ filter: "(ApplicationId eq 'a''b')" })
			})
		);
	});

	it('rejects a date that is not YYYY-MM-DD', () => {
		expect(() => buildAuditFilter({ dateFrom: 'yesterday' })).toThrow(/date/i);
		expect(() => buildAssignmentFilter(undefined, '2026-01-01 or true')).toThrow(/date/i);
		expect(buildAssignmentFilter('2026-01-01')).toContain('ge 2026-01-01T00:00:00Z');
	});
});

describe('continuation links', () => {
	const elsewhere = 'https://example.com/beta/things?$skiptoken=2';

	it('does not follow a page link outside Microsoft Graph', async () => {
		const fetchSpy = vi.fn(async (input: RequestInfo | URL) =>
			String(input).startsWith('https://graph.microsoft.com/')
				? jsonResponse({ value: [1], '@odata.nextLink': elsewhere })
				: jsonResponse({ value: [2] })
		);
		globalThis.fetch = fetchSpy as unknown as typeof fetch;
		const client = createGraphClient(async () => 'token');

		await expect(client.fetchAll('/things')).rejects.toThrow(/page link/i);
		expect(fetchSpy).toHaveBeenCalledTimes(1);
	});

	it('rejects a foreign audit page link before requesting anything', async () => {
		const { client, request } = capturingClient({ value: [] });

		await expect(fetchAuditNextPage(client, elsewhere)).rejects.toThrow(/page link/i);
		expect(request).not.toHaveBeenCalled();
	});

	it('requests a Graph page link as given, as the list pages do', async () => {
		const fetchSpy = vi.fn(async () => jsonResponse({ value: [] }));
		globalThis.fetch = fetchSpy as unknown as typeof fetch;
		const client = createGraphClient(async () => 'token');
		const link = 'https://graph.microsoft.com/beta/things?$skiptoken=2';

		await client.request(link);

		expect(fetchSpy).toHaveBeenCalledWith(link, expect.objectContaining({ redirect: 'error' }));
		await expect(client.request(elsewhere)).rejects.toThrow(/page link/i);
		expect(fetchSpy).toHaveBeenCalledTimes(1);
	});
});

describe('CSV identifiers', () => {
	const row: CsvAssignmentRow = {
		itemType: 'app',
		itemName: 'Example',
		itemId: ID,
		targetType: 'group',
		groupName: '',
		groupId: ID,
		intent: 'required',
		filterName: '',
		filterId: '',
		filterMode: ''
	};

	it('reports malformed item and group IDs as row errors', async () => {
		const { client } = capturingClient({ value: [] });
		const result = await validateImportRows(client, [
			row,
			{ ...row, itemId: `${ID}/assign` },
			{ ...row, groupId: '../users' }
		]);

		expect(result.valid).toHaveLength(1);
		expect(result.errors.map((e) => [e.rowIndex, e.field])).toEqual([
			[3, 'ItemId'],
			[4, 'GroupId']
		]);
	});
});
