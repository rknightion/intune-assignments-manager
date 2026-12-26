// @vitest-environment happy-dom
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
// Register the session mock before importing routes that use it.
import { clickButton, graphFetch, mountRoute, settleRoute } from './mount-route';
import Autopilot from '../../src/routes/autopilot/+page.svelte';
import Compliance from '../../src/routes/compliance/[id]/+page.svelte';
import Profiles from '../../src/routes/profiles/[id]/+page.svelte';
import Remediations from '../../src/routes/remediations/[id]/+page.svelte';
import Scripts from '../../src/routes/scripts/[id]/+page.svelte';
import Security from '../../src/routes/security/[id]/+page.svelte';
import UpdateRing from '../../src/routes/updates/rings/[id]/+page.svelte';

const graphFailure = 'Synthetic tab read failure';
// If a broken effect starts another request before retry is clicked, record it
// without completing it and allowing the effect to starve the test runner.
const parkedRequest = new Promise<Response>(() => {});

const devices = ['Fixture status A', 'Fixture status B'];
const statuses = devices.map((name) => ({
	id: 'fixture-duplicate',
	deviceDisplayName: name,
	status: 'compliant',
	managedDevice: { id: 'fixture-device', deviceName: name },
	runState: 'success',
	errorCode: 0
}));

function detailResponse(endpoint: string | undefined): Response {
	if (endpoint === 'fixture-item') {
		return Response.json({
			id: 'fixture-item',
			name: 'Fixture item',
			displayName: 'Fixture item',
			'@odata.type': '#microsoft.graph.windows10CompliancePolicy'
		});
	}
	if (endpoint === 'deviceStatusOverview') {
		return Response.json({
			pendingCount: 0,
			notApplicableCount: 0,
			successCount: 2,
			errorCount: 0,
			failedCount: 0
		});
	}
	if (endpoint === 'runSummary') return Response.json({});
	if (endpoint === 'assignments' || endpoint === 'assignmentFilters') {
		return Response.json({ value: [] });
	}
	throw new Error(`Unexpected Graph path: ${endpoint}`);
}

describe('tab loader errors', () => {
	it.each([
		{
			name: 'Profiles',
			route: Profiles,
			endpoint: 'deviceStatuses',
			message: 'Device status is not available for Settings Catalog profiles.'
		},
		{
			name: 'Compliance',
			route: Compliance,
			endpoint: 'deviceStatuses',
			message: 'Device status data is not available for this compliance policy.'
		},
		{
			name: 'Remediations',
			route: Remediations,
			endpoint: 'deviceRunStates',
			message: 'Device status data is not available for this remediation script.'
		},
		{
			name: 'Scripts',
			route: Scripts,
			endpoint: 'deviceRunStates',
			message: 'Device status data is not available for this script.'
		},
		{ name: 'Security', route: Security, endpoint: 'settings', message: graphFailure },
		{
			name: 'Update Rings',
			route: UpdateRing,
			endpoint: 'deviceStatuses',
			message: 'Device status data is not available for this update ring.'
		}
	])('$name stops after the first failure until Retry is clicked', async (scenario) => {
		const { route, endpoint, message } = scenario;
		let calls = 0;
		let failing = true;
		graphFetch((url) => {
			const collection = url.pathname.split('/').at(-1);
			if (collection !== endpoint) return detailResponse(collection);
			calls += 1;
			if (!failing) return Response.json({ value: endpoint === 'settings' ? [] : statuses });
			if (calls === 1) throw new Error(graphFailure);
			return parkedRequest;
		});
		mountRoute(route);
		await settleRoute();
		expect(calls, 'Inactive tab fetched before activation').toBe(0);

		clickButton(endpoint === 'settings' ? 'Settings' : 'Device Status');
		await settleRoute();
		expect(calls, 'Tab fetched again without a Retry click').toBe(1);
		expect(document.body.textContent).toContain(message);

		failing = false;
		clickButton('Try again');
		await settleRoute();
		expect(calls).toBe(2);
		expect(document.body.textContent).not.toContain(message);
		if (endpoint !== 'settings') {
			// Both records have the same Graph ID, but both must be displayed.
			for (const name of devices) expect(document.body.textContent).toContain(name);
		}
	});

	it.each([
		{ tab: 'Devices', endpoint: 'windowsAutopilotDeviceIdentities', select: false },
		{ tab: 'Deployment Profiles', endpoint: 'windowsAutopilotDeploymentProfiles', select: true }
	])(
		'Autopilot $tab loads once and a failed read has an explicit retry',
		async ({ tab, endpoint, select }) => {
			let calls = 0;
			let failing = true;
			graphFetch((url) => {
				if (!url.pathname.endsWith(`/${endpoint}`)) return Response.json({ value: [] });
				calls += 1;
				if (!failing) return Response.json({ value: [] });
				if (calls === 1) throw new Error(graphFailure);
				return parkedRequest;
			});
			mountRoute(Autopilot);
			await settleRoute();
			if (select) {
				expect(calls, 'Inactive tab fetched before activation').toBe(0);
				clickButton(tab);
				await settleRoute();
			}
			expect(calls, 'Tab fetched again without a Retry click').toBe(1);
			expect(document.body.textContent).toContain(graphFailure);
			expect(document.querySelector('h3'), 'Empty list shown after a failed read').toBeNull();

			failing = false;
			clickButton('Try again');
			await settleRoute();
			expect(calls).toBe(2);
			expect(document.body.textContent).not.toContain(graphFailure);
			expect(document.querySelector('h3')?.textContent).toMatch(/^No /);
		}
	);
});
