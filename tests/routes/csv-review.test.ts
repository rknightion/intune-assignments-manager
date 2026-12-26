// SPDX-License-Identifier: AGPL-3.0-only
// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { clickButton, mountRoute, settleRoute } from './mount-route';
import Assign from '../../src/routes/assign/+page.svelte';
import type { BatchRequestItem } from '#lib/types/graph';

vi.mock('svelte/transition', () => ({ fly: () => ({ duration: 0 }) }));
vi.mock('$app/state', () => ({ page: { url: new URL('https://example.invalid/assign') } }));

const resources = [
	['script', 'deviceManagementScripts', 'Fixture script'],
	['remediation', 'deviceHealthScripts', 'Fixture remediation'],
	['updateRing', 'deviceConfigurations', 'Fixture ring']
];

async function importFile(batch: (requests: BatchRequestItem[]) => Promise<Response>) {
	vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
		const path = new URL(url).pathname;
		if (path.endsWith('/$batch')) return batch(JSON.parse(String(init.body)).requests);
		if (path.endsWith('/assignmentFilters')) return Response.json({ value: [] });
		for (const [id, collection, displayName] of resources) {
			if (path.endsWith(`/${collection}/${id}`)) return Response.json({ id, displayName });
			if (path.endsWith(`/${collection}`)) return Response.json({ value: [{ id, displayName }] });
		}
		return Response.json({ error: { message: 'Unavailable' } }, { status: 403 });
	});
	mountRoute(Assign);
	await settleRoute();
	clickButton('Import CSV');
	await settleRoute();
	const input = document.querySelector('dialog[open] input[type=file]')!;
	const csv = [
		'ItemType,ItemName,ItemId,TargetType,Intent',
		...resources.flatMap(([kind]) =>
			['allDevices', 'allUsers'].map((target) => `${kind},Example,${kind},${target},applicable`)
		)
	].join('\n');
	Object.defineProperty(input, 'files', { value: [new File([csv], 'assignments.csv')] });
	input.dispatchEvent(new Event('change', { bubbles: true }));
	await vi.waitFor(() =>
		expect(document.querySelectorAll('dialog[open] tbody tr')).toHaveLength(6)
	);
	clickButton('Import 6 valid rows');
	await settleRoute();
	return [...document.querySelectorAll('button')].find(
		(button) => button.textContent.trim() === 'Apply Assignments' && !button.closest('dialog')
	)!;
}

it('reviews both targets for every imported resource and offers a choice for each conflict', async () => {
	const reads: string[] = [];
	const apply = await importFile(async (requests) => {
		reads.push(...requests.map((req) => `${req.method} ${req.url}`));
		return Response.json({
			responses: requests.map(({ id }) => ({
				id,
				status: 200,
				body: {
					value: [
						{
							id: 'existing',
							target: {
								'@odata.type': '#microsoft.graph.allDevicesAssignmentTarget',
								deviceAndAppManagementAssignmentFilterId: 'prior',
								deviceAndAppManagementAssignmentFilterType: 'include'
							}
						}
					]
				}
			}))
		});
	});
	expect(reads.sort()).toEqual(
		resources
			.map(([id, collection]) => `GET /deviceManagement/${collection}/${id}/assignments`)
			.sort()
	);
	expect(apply.disabled).toBe(false);
	expect(document.body.textContent).toContain('3 new');
	expect(document.body.textContent).toContain('3 updates');
	const skip = document.querySelectorAll<HTMLInputElement>('input[value=skip]');
	expect(skip).toHaveLength(3);
	clickButton('Change Preview');
	await settleRoute();
	for (const [, , name] of resources) expect(document.body.textContent).toContain(name);
	expect(document.body.textContent).toContain('+3 added');
	expect(document.body.textContent).toContain('~3 changed');
	clickButton('Assignment List');
	await settleRoute();
	document.querySelector<HTMLInputElement>('input[value=skip]')!.click();
	await settleRoute();
	expect(document.body.textContent).toContain('1 skipped');
	expect(document.body.textContent).toContain('2 updates');
	clickButton('Change Preview');
	await settleRoute();
	expect(document.body.textContent).toContain('~2 changed');
	expect(document.body.textContent).toContain('=1 unchanged');
});

it('keeps Apply unavailable while imported assignments load and if a read fails', async () => {
	const pending = Promise.withResolvers<Response>();
	const apply = await importFile(() => pending.promise);
	expect(apply.disabled).toBe(true);
	pending.resolve(
		Response.json({
			responses: resources.map(([id]) => ({
				id,
				status: id === 'script' ? 403 : 200,
				body: { value: [] }
			}))
		})
	);
	await settleRoute();
	expect(apply.disabled).toBe(true);
	expect(document.body.textContent).toContain('Try again');
});
