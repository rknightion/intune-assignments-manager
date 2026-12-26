// @vitest-environment happy-dom
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
// Register the session mock before importing routes that use it.
import { clickButton, graphFetch, mountRoute, settleRoute } from './mount-route';
import Dashboard from '../../src/routes/+page.svelte';
import Apps from '../../src/routes/apps/+page.svelte';
import Audit from '../../src/routes/audit/+page.svelte';
import Compliance from '../../src/routes/compliance/+page.svelte';
import Devices from '../../src/routes/devices/+page.svelte';
import Profiles from '../../src/routes/profiles/+page.svelte';
import Remediations from '../../src/routes/remediations/+page.svelte';
import Scripts from '../../src/routes/scripts/+page.svelte';
import Security from '../../src/routes/security/+page.svelte';
import Updates from '../../src/routes/updates/+page.svelte';

const graphFailure = 'Synthetic read failure';
const auditEvent = {
	id: 'fixture-event',
	activity: 'Fixture activity',
	activityDateTime: '2025-01-01T00:00:00Z',
	activityType: 'Assign',
	activityOperationType: 'Update',
	activityResult: 'Success',
	correlationId: 'fixture-correlation',
	actor: { type: 'Application' },
	category: 'Device'
};

// Both Autopilot tabs get the same failure/recovery check in tab-loaders.test.ts.
describe('resource list read errors', () => {
	it.each([
		{ name: 'Apps', route: Apps },
		{ name: 'Audit', route: Audit },
		{ name: 'Compliance', route: Compliance },
		{ name: 'Devices', route: Devices },
		{ name: 'Profiles', route: Profiles },
		{ name: 'Remediations', route: Remediations },
		{ name: 'Scripts', route: Scripts },
		{ name: 'Security', route: Security },
		{ name: 'Updates', route: Updates }
	])(
		'$name shows a retry instead of an empty list after the first read fails',
		async ({ route }) => {
			let failing = true;
			graphFetch(() => {
				if (failing) throw new Error(graphFailure);
				return Response.json({ value: [] });
			});
			mountRoute(route);
			await settleRoute();

			expect(document.body.textContent).toContain(graphFailure);
			expect(document.querySelector('h3'), 'Empty list shown after a failed read').toBeNull();

			failing = false;
			clickButton('Try again');
			await settleRoute();
			expect(document.querySelector('h3')?.textContent).toMatch(/^No /);
			expect(document.body.textContent).not.toContain(graphFailure);
		}
	);

	it.each([
		{
			name: 'Profiles',
			route: Profiles,
			item: { id: 'fixture-profile', name: 'Fixture profile' },
			row: 'Fixture profile'
		},
		{
			name: 'Compliance',
			route: Compliance,
			item: {
				id: 'fixture-policy',
				displayName: 'Fixture policy',
				'@odata.type': '#microsoft.graph.windows10CompliancePolicy'
			},
			row: 'Fixture policy'
		},
		{
			name: 'Devices',
			route: Devices,
			item: { id: 'fixture-device', deviceName: 'Fixture device' },
			row: 'Fixture device'
		},
		{ name: 'Audit', route: Audit, item: auditEvent, row: auditEvent.activity }
	])('$name keeps the first page when loading more fails', async ({ route, item, row }) => {
		let failing = true;
		graphFetch((url) => {
			if (url.searchParams.has('$skiptoken')) {
				if (failing) throw new Error(graphFailure);
				return Response.json({ value: [] });
			}
			url.searchParams.set('$skiptoken', 'fixture-page');
			return Response.json({ value: [item], '@odata.nextLink': url.href });
		});
		mountRoute(route);
		await settleRoute();
		expect(document.body.textContent).toContain(row);

		clickButton(/^Load more /);
		await settleRoute();
		expect(document.body.textContent).toContain(graphFailure);
		expect(document.body.textContent).toContain(row);

		failing = false;
		clickButton(/^Load more /);
		await settleRoute();
		expect(document.body.textContent).not.toContain(graphFailure);
		expect(document.body.textContent).toContain(row);
	});

	it('shows no matches when only the Audit Result filter excludes the loaded event', async () => {
		graphFetch((url) => {
			url.searchParams.set('$skiptoken', 'fixture-page');
			return Response.json({ value: [auditEvent], '@odata.nextLink': url.href });
		});
		mountRoute(Audit);
		await settleRoute();
		expect(document.body.textContent).toContain(auditEvent.activity);

		clickButton('Result');
		await settleRoute();
		const failureOption = [...document.querySelectorAll('label')].find(
			(label) => label.textContent.trim() === 'Failure'
		);
		expect(failureOption).toBeDefined();
		failureOption?.querySelector('input')?.click();
		await settleRoute();
		expect(document.querySelector('h3')?.textContent).toMatch(/No events match/);
		expect(document.body.textContent).not.toContain(auditEvent.activity);
		expect(document.body.textContent).toContain('Load more events');
	});

	it.each([true, false])(
		'reports whether the Apps list is partial (capped: %s)',
		async (capped) => {
			const app = {
				id: 'fixture-app',
				displayName: 'Fixture application',
				'@odata.type': '#microsoft.graph.win32LobApp'
			};
			let page = 0;
			graphFetch((url) => {
				page++;
				url.searchParams.set('$skiptoken', String(page));
				return Response.json({
					value: page === 1 ? [app] : [],
					'@odata.nextLink': capped && page < 500 ? url.href : undefined
				});
			});
			mountRoute(Apps);
			await settleRoute();
			expect(document.body.textContent).toContain(app.displayName);
			expect(/partial/i.test(document.body.textContent)).toBe(capped);
		}
	);

	it('lets the dashboard retry a failed load from its error banner', async () => {
		let failing = true;
		graphFetch(() => {
			if (failing) throw new Error(graphFailure);
			return Response.json({ value: [] });
		});
		mountRoute(Dashboard);
		await settleRoute();
		expect(document.body.textContent).toContain(graphFailure);
		expect(document.body.textContent).not.toContain('No recent activity');

		failing = false;
		clickButton('Try again');
		await settleRoute();
		expect(document.body.textContent).not.toContain(graphFailure);
		expect(document.body.textContent).toContain('No recent activity');
	});
});
