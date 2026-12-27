// SPDX-License-Identifier: AGPL-3.0-only

import { TIER_1_SCOPES, TIER_2_SCOPES, TIER_3_SCOPES, TIER_4_SCOPES } from './config';

// ─── Types ──────────────────────────────────────────────────────────

export interface PermissionTier {
	id: number;
	name: string;
	description: string;
	scopes: readonly string[];
	features: string[];
}

// ─── Permission Tiers ───────────────────────────────────────────────

export const PERMISSION_TIERS: PermissionTier[] = [
	{
		id: 1,
		name: 'Core',
		description: 'Sign in, manage apps and configuration profiles, browse groups',
		scopes: TIER_1_SCOPES,
		features: ['/', '/apps', '/profiles', '/assign', '/audit']
	},
	{
		id: 2,
		name: 'Device Management',
		description: 'View managed device inventory and compliance status',
		scopes: TIER_2_SCOPES,
		features: ['/devices']
	},
	{
		id: 3,
		name: 'Device Actions',
		description: 'Perform device actions such as sync, restart, and retire',
		scopes: TIER_3_SCOPES,
		features: ['/devices/actions']
	},
	{
		id: 4,
		name: 'Autopilot',
		description: 'View Windows Autopilot enrollment data and deployment profiles',
		scopes: TIER_4_SCOPES,
		features: ['/autopilot']
	}
];

// ─── Scope Descriptions ────────────────────────────────────────────

/** Human-readable descriptions for permission scopes */
export const SCOPE_DESCRIPTIONS: Record<string, string> = {
	'User.Read': 'Sign in and read your profile',
	'DeviceManagementApps.ReadWrite.All': 'Read and write Intune app configurations',
	'DeviceManagementConfiguration.ReadWrite.All':
		'Read and write Intune device configuration policies',
	'Group.Read.All': 'Read group memberships for assignment targets',
	'DeviceManagementManagedDevices.Read.All': 'Read managed device information',
	'DeviceManagementManagedDevices.ReadWrite.All': 'Perform device actions (sync, restart, retire)',
	'DeviceManagementServiceConfig.Read.All': 'View Autopilot device and deployment profile data'
};
