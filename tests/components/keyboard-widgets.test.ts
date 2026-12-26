// SPDX-License-Identifier: AGPL-3.0-only

import { render } from 'svelte/server';
import { expect, it, vi } from 'vitest';
import StepSelectGroups from '#lib/components/assignments/StepSelectGroups.svelte';
import StepSelectItems from '#lib/components/assignments/StepSelectItems.svelte';
import PolicySelector from '#lib/components/compare/PolicySelector.svelte';
import DropdownMenu from '#lib/components/ui/DropdownMenu.svelte';
import MultiSelectFilter from '#lib/components/ui/MultiSelectFilter.svelte';

vi.mock('#lib/stores/graph', () => ({ getGraphClient: vi.fn() }));

const noop = () => {};

function renderItemPicker() {
	return render(StepSelectItems, {
		props: {
			selectedApps: [],
			selectedProfiles: [],
			selectedCompliancePolicies: [],
			selectedSecurityPolicies: [],
			selectedUpdateRings: [],
			selectedRemediations: [],
			selectedScripts: [],
			preselectedAppId: null,
			preselectedProfileId: null,
			preselectedCompliancePolicyId: null,
			preselectedSecurityPolicyId: null,
			apps: [],
			profiles: [],
			compliancePolicies: [],
			securityPolicies: [],
			updateRings: [],
			remediations: [],
			scripts: [],
			onUpdateApps: noop,
			onUpdateProfiles: noop,
			onUpdateCompliancePolicies: noop,
			onUpdateSecurityPolicies: noop,
			onUpdateUpdateRings: noop,
			onUpdateRemediations: noop,
			onUpdateScripts: noop,
			onAppsLoaded: noop,
			onProfilesLoaded: noop,
			onCompliancePoliciesLoaded: noop,
			onSecurityPoliciesLoaded: noop,
			onUpdateRingsLoaded: noop,
			onRemediationsLoaded: noop,
			onScriptsLoaded: noop
		}
	}).body;
}

it('links wizard item tabs and their panels with one tab stop in the tablist', () => {
	const body = renderItemPicker();
	const tabs = body.match(/<button\b[^>]*role="tab"[^>]*>/g) ?? [];
	const panels = body.match(/<div\b[^>]*role="tabpanel"[^>]*>/g) ?? [];

	expect(tabs.filter((tab) => tab.includes('tabindex="0"'))).toHaveLength(1);
	for (const tab of tabs) {
		const tabId = tab.match(/\bid="([^"]+)"/)?.[1];
		const panelId = tab.match(/\baria-controls="([^"]+)"/)?.[1];
		const panel = panels.find((panel) => panel.includes(`id="${panelId}"`));
		expect(panel).toContain(`aria-labelledby="${tabId}"`);
		expect(panel?.includes(' hidden')).toBe(!tab.includes('aria-selected="true"'));
	}
});

it('renders wizard assignment status as a native radio group', () => {
	const body = renderItemPicker();
	const radios = body.match(/<input\b[^>]*type="radio"[^>]*>/g) ?? [];
	const group = radios.find((radio) => radio.includes('checked'))?.match(/\bname="([^"]+)"/)?.[1];

	expect(group).toBeTruthy();
	expect(radios.length).toBeGreaterThan(1);
	for (const radio of radios) expect(radio).toContain(`name="${group}"`);
	expect(body).not.toContain('role="radio"');
});

it('renders labelled, focusable checkboxes for pinned wizard targets', () => {
	const { body } = render(StepSelectGroups, {
		props: {
			selectedGroups: [{ type: 'allDevices', displayName: 'All Devices' }],
			exclusionGroups: [],
			onUpdateGroups: noop,
			onUpdateExclusionGroups: noop
		}
	});
	const labels = body.match(/<label\b[^>]*>[\s\S]*?<\/label>/g) ?? [];
	const devices = labels.find((label) => label.includes('All Devices'));
	const users = labels.find((label) => label.includes('All Users'));

	expect(devices).toMatch(/<input\b[^>]*type="checkbox"[^>]*checked/);
	expect(users).toContain('type="checkbox"');
	expect(devices).not.toContain('tabindex="-1"');
	expect(users).not.toContain('tabindex="-1"');
});

it('uses native disclosure triggers for sort, multi-select and policy controls', () => {
	const items = [{ id: 'name', label: 'Name' }];
	for (const body of [
		render(DropdownMenu, { props: { items, onselect: noop } }).body,
		render(MultiSelectFilter, { props: { label: 'Fields', options: items } }).body,
		render(PolicySelector, {
			props: { label: 'Policy', policies: [], selected: null, onselect: noop }
		}).body
	]) {
		const trigger = body.match(/<button\b[^>]*>/)?.[0];
		const controls = trigger?.match(/\baria-controls="([^"]+)"/)?.[1];
		expect(trigger).toContain('aria-expanded="false"');
		expect(trigger).not.toContain('aria-haspopup');
		expect(controls).toBeTruthy();
		expect(body).toContain(`id="${controls}"`);
	}
});
