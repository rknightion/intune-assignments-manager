// SPDX-License-Identifier: AGPL-3.0-only

import type { AssignmentTarget } from '#lib/types/graph';
import type { CsvParseResult } from './csv';
import type { GraphClient } from '#lib/graph/client';
import { createDefaultWizardState, type AssignableItem, type WizardState } from '#lib/types/wizard';
import { getScript } from '#lib/graph/scripts';
import { getUpdateRing } from '#lib/graph/updates';
import { getRemediationScript } from '#lib/graph/remediations';
import { getCompliancePolicy } from '#lib/graph/compliance';
import { getApp, listApps } from '#lib/graph/apps';
import { getConfigPolicy, listConfigPolicies } from '#lib/graph/configurations';
import { resolveGroupIdByName } from '#lib/graph/groups';
import { isGraphId } from '#lib/graph/query';
import { ensureFiltersLoaded } from '#lib/stores/filter-cache';
import { mapWithConcurrency } from './concurrency';
import { serializeCsv, unguardFormula } from './csv';

// ─── Constants ──────────────────────────────────────────────────────

export const CSV_HEADERS = [
	'ItemType',
	'ItemName',
	'ItemId',
	'TargetType',
	'GroupName',
	'GroupId',
	'Intent',
	'FilterName',
	'FilterId',
	'FilterMode'
] as const;

// ─── Export Types ───────────────────────────────────────────────────

export interface ExportableAssignment {
	itemType: AssignableItem['kind'] | 'featureUpdate' | 'qualityUpdate' | 'driverUpdate';
	itemName: string;
	itemId: string;
	target: AssignmentTarget;
	intent: string | null;
}

// ─── Target Resolution ──────────────────────────────────────────────

export function resolveTargetType(target: AssignmentTarget): string {
	switch (target['@odata.type']) {
		case '#microsoft.graph.groupAssignmentTarget':
			return 'group';
		case '#microsoft.graph.exclusionGroupAssignmentTarget':
			return 'exclusion';
		case '#microsoft.graph.allDevicesAssignmentTarget':
			return 'allDevices';
		case '#microsoft.graph.allLicensedUsersAssignmentTarget':
			return 'allUsers';
		default:
			return 'unknown';
	}
}

export function resolveTargetGroupName(
	target: AssignmentTarget,
	groupNames: Map<string, string>
): string {
	switch (target['@odata.type']) {
		case '#microsoft.graph.allDevicesAssignmentTarget':
			return 'All Devices';
		case '#microsoft.graph.allLicensedUsersAssignmentTarget':
			return 'All Users';
		case '#microsoft.graph.groupAssignmentTarget':
		case '#microsoft.graph.exclusionGroupAssignmentTarget':
			return groupNames.get(target.groupId) ?? `Unknown (${target.groupId})`;
		default:
			return 'Unknown';
	}
}

function resolveTargetGroupId(target: AssignmentTarget): string {
	if ('groupId' in target && target.groupId) {
		return target.groupId;
	}
	return '';
}

function resolveFilterName(target: AssignmentTarget, filterNames: Map<string, string>): string {
	if (
		'deviceAndAppManagementAssignmentFilterId' in target &&
		target.deviceAndAppManagementAssignmentFilterId
	) {
		return (
			filterNames.get(target.deviceAndAppManagementAssignmentFilterId) ??
			target.deviceAndAppManagementAssignmentFilterId
		);
	}
	return '';
}

function resolveFilterId(target: AssignmentTarget): string {
	if (
		'deviceAndAppManagementAssignmentFilterId' in target &&
		target.deviceAndAppManagementAssignmentFilterId
	) {
		return target.deviceAndAppManagementAssignmentFilterId;
	}
	return '';
}

function resolveFilterMode(target: AssignmentTarget): string {
	if (
		'deviceAndAppManagementAssignmentFilterType' in target &&
		target.deviceAndAppManagementAssignmentFilterType &&
		target.deviceAndAppManagementAssignmentFilterType !== 'none'
	) {
		return target.deviceAndAppManagementAssignmentFilterType;
	}
	return '';
}

// ─── Export Functions ────────────────────────────────────────────────

function buildExportRow(
	assignment: ExportableAssignment,
	groupNames: Map<string, string>,
	filterNames: Map<string, string>
): string[] {
	return [
		assignment.itemType,
		assignment.itemName,
		assignment.itemId,
		resolveTargetType(assignment.target),
		resolveTargetGroupName(assignment.target, groupNames),
		resolveTargetGroupId(assignment.target),
		assignment.intent ?? 'applicable',
		resolveFilterName(assignment.target, filterNames),
		resolveFilterId(assignment.target),
		resolveFilterMode(assignment.target)
	];
}

export function exportAssignmentsCsv(
	assignments: ExportableAssignment[],
	groupNames: Map<string, string>,
	filterNames: Map<string, string>
): string {
	const rows = assignments.map((a) => buildExportRow(a, groupNames, filterNames));
	return serializeCsv([...CSV_HEADERS], rows);
}

// ─── Import Types ───────────────────────────────────────────────────

export interface CsvAssignmentRow {
	itemType: AssignableItem['kind'];
	itemName: string;
	itemId: string;
	targetType: 'group' | 'exclusion' | 'allDevices' | 'allUsers';
	groupName: string;
	groupId: string;
	intent: string;
	filterName: string;
	filterId: string;
	filterMode: string;
}

export interface ImportRowError {
	rowIndex: number;
	field: string;
	value: string;
	message: string;
}

export interface ValidatedImportRow extends CsvAssignmentRow {
	resolvedItemId: string;
	resolvedGroupId: string;
	resolvedFilterId: string | null;
}

export interface ImportValidationResult {
	valid: ValidatedImportRow[];
	errors: ImportRowError[];
}

// ─── Import Parsing ─────────────────────────────────────────────────

const VALID_ITEM_TYPES: AssignableItem['kind'][] = [
	'app',
	'profile',
	'compliance',
	'security',
	'script',
	'updateRing',
	'remediation'
];
const VALID_TARGET_TYPES = ['group', 'exclusion', 'allDevices', 'allUsers'] as const;

export function parseAssignmentRows(parsed: CsvParseResult): {
	rows: CsvAssignmentRow[];
	errors: ImportRowError[];
} {
	const rows: CsvAssignmentRow[] = [];
	const errors: ImportRowError[] = [];

	const requiredHeaders = ['ItemType', 'ItemName', 'TargetType'];
	for (const header of requiredHeaders) {
		if (!parsed.headers.includes(header)) {
			errors.push({
				rowIndex: 0,
				field: header,
				value: '',
				message: `Missing required header: ${header}`
			});
		}
	}
	if (errors.length > 0) return { rows, errors };

	for (let i = 0; i < parsed.rows.length; i++) {
		const raw = parsed.rows[i];
		const rowIndex = i + 2; // 1-based + header row

		const itemType = VALID_ITEM_TYPES.find(
			(type) => type.toLowerCase() === raw['ItemType']?.toLowerCase()
		);
		if (!itemType) {
			errors.push({
				rowIndex,
				field: 'ItemType',
				value: raw['ItemType'] ?? '',
				message: `Bulk Assign cannot import "${raw['ItemType']}". Choose one of: ${VALID_ITEM_TYPES.join(', ')}`
			});
			continue;
		}

		const targetType = VALID_TARGET_TYPES.find(
			(type) => type.toLowerCase() === raw['TargetType']?.toLowerCase()
		);
		if (!targetType) {
			errors.push({
				rowIndex,
				field: 'TargetType',
				value: raw['TargetType'] ?? '',
				message: `TargetType must be one of: group, exclusion, allDevices, allUsers`
			});
			continue;
		}

		if (
			(targetType === 'group' || targetType === 'exclusion') &&
			!raw['GroupId'] &&
			!raw['GroupName']
		) {
			errors.push({
				rowIndex,
				field: 'GroupId',
				value: '',
				message: `Group or exclusion targets require GroupId or GroupName`
			});
			continue;
		}

		rows.push({
			itemType,
			itemName: raw['ItemName'] ?? '',
			itemId: raw['ItemId'] ?? '',
			targetType,
			groupName: raw['GroupName'] ?? '',
			groupId: raw['GroupId'] ?? '',
			intent: raw['Intent'] || 'required',
			filterName: raw['FilterName'] ?? '',
			filterId: raw['FilterId'] ?? '',
			filterMode: raw['FilterMode'] ?? ''
		});
	}

	return { rows, errors };
}

// ─── Import Validation ──────────────────────────────────────────────

/**
 * An export puts an apostrophe in front of some names, and a hand-written file can contain the
 * same text on purpose. Look for both the name as written and the name without it.
 */
function nameForms(name: string): string[] {
	return [...new Set([name, unguardFormula(name)])];
}

/** The name and ID that a file's name stands for, or why there is no single answer. */
function matchName(
	name: string,
	ids: Map<string, string>,
	kind: string,
	idColumn: string
): { name: string; id: string } | { problem: string } {
	const matches = nameForms(name).flatMap((form) => {
		const id = ids.get(form.toLowerCase());
		return id ? [{ name: form, id }] : [];
	});
	if (matches.length === 1) return matches[0];
	if (matches.length === 0) return { problem: `Could not resolve ${kind} "${name}" to an ID` };
	const names = matches.map((m) => `"${m.name}"`).join(' and ');
	return { problem: `${names} both exist. Put the intended one's ID in ${idColumn}.` };
}

export async function validateImportRows(
	client: GraphClient,
	rows: CsvAssignmentRow[]
): Promise<ImportValidationResult> {
	const valid: ValidatedImportRow[] = [];
	const errors: ImportRowError[] = [];

	// Gather independent Graph lookups and execute them under one bounded concurrency limit.
	const unresolvedApps = rows.filter((r) => r.itemType === 'app' && !r.itemId);
	const unresolvedProfiles = rows.filter((r) => r.itemType === 'profile' && !r.itemId);
	const hasFilters = rows.some((r) => r.filterName || r.filterId);

	const uniqueGroupNames = new Map<string, string>();
	for (const row of rows) {
		if (
			(row.targetType === 'group' || row.targetType === 'exclusion') &&
			!row.groupId &&
			row.groupName
		) {
			for (const form of nameForms(row.groupName)) {
				const lower = form.toLowerCase();
				if (!uniqueGroupNames.has(lower)) uniqueGroupNames.set(lower, form);
			}
		}
	}

	const appNameMap = new Map<string, string>();
	const profileNameMap = new Map<string, string>();
	const groupNameMap = new Map<string, string>();
	const filterNameMap = new Map<string, string>();
	const filterIdSet = new Set<string>();

	const readTasks: Array<() => Promise<void>> = [];

	if (unresolvedApps.length > 0) {
		readTasks.push(async () => {
			const apps = await listApps(client);
			for (const app of apps) {
				appNameMap.set(app.displayName.toLowerCase(), app.id);
			}
		});
	}

	if (unresolvedProfiles.length > 0) {
		readTasks.push(async () => {
			const profiles = await listConfigPolicies(client);
			for (const profile of profiles) {
				profileNameMap.set(profile.name.toLowerCase(), profile.id);
			}
		});
	}

	if (hasFilters) {
		readTasks.push(async () => {
			const filters = await ensureFiltersLoaded(client);
			for (const f of filters) {
				filterNameMap.set(f.displayName.toLowerCase(), f.id);
				filterIdSet.add(f.id);
			}
		});
	}

	for (const [lower, name] of uniqueGroupNames) {
		readTasks.push(async () => {
			const id = await resolveGroupIdByName(client, name);
			if (id) {
				groupNameMap.set(lower, id);
			}
		});
	}

	await mapWithConcurrency(readTasks, (task) => task());

	// Validate each row
	for (let i = 0; i < rows.length; i++) {
		const row = rows[i];
		const rowIndex = i + 2;

		// With an ID the names are only labels, so show them as they were before export.
		let itemName = unguardFormula(row.itemName);
		let groupName = unguardFormula(row.groupName);
		const filterName = unguardFormula(row.filterName);

		// Resolve item ID
		let resolvedItemId = row.itemId;
		if (!resolvedItemId) {
			if (row.itemType !== 'app' && row.itemType !== 'profile') {
				errors.push({
					rowIndex,
					field: 'ItemId',
					value: '',
					message: `${row.itemType} requires an ItemId`
				});
				continue;
			}
			const match = matchName(
				row.itemName,
				row.itemType === 'app' ? appNameMap : profileNameMap,
				row.itemType,
				'ItemId'
			);
			if ('problem' in match) {
				errors.push({ rowIndex, field: 'ItemName', value: row.itemName, message: match.problem });
				continue;
			}
			itemName = match.name;
			resolvedItemId = match.id;
		}

		if (!isGraphId(resolvedItemId)) {
			errors.push({
				rowIndex,
				field: 'ItemId',
				value: resolvedItemId,
				message: `Item ID "${resolvedItemId}" is not a valid ID`
			});
			continue;
		}

		// Resolve group ID
		let resolvedGroupId = '';
		if (row.targetType === 'group' || row.targetType === 'exclusion') {
			resolvedGroupId = row.groupId;
			if (!resolvedGroupId && row.groupName) {
				const match = matchName(row.groupName, groupNameMap, 'group', 'GroupId');
				if ('problem' in match) {
					errors.push({
						rowIndex,
						field: 'GroupName',
						value: row.groupName,
						message: match.problem
					});
					continue;
				}
				groupName = match.name;
				resolvedGroupId = match.id;
			}
		}

		if (resolvedGroupId && !isGraphId(resolvedGroupId)) {
			errors.push({
				rowIndex,
				field: 'GroupId',
				value: resolvedGroupId,
				message: `Group ID "${resolvedGroupId}" is not a valid ID`
			});
			continue;
		}

		// Resolve filter ID
		let resolvedFilterId: string | null = null;
		if (row.filterId) {
			if (!filterIdSet.has(row.filterId)) {
				errors.push({
					rowIndex,
					field: 'FilterId',
					value: row.filterId,
					message: `Filter ID "${row.filterId}" not found`
				});
				continue;
			}
			resolvedFilterId = row.filterId;
		} else if (row.filterName) {
			const match = matchName(row.filterName, filterNameMap, 'filter', 'FilterId');
			if ('problem' in match) {
				errors.push({
					rowIndex,
					field: 'FilterName',
					value: row.filterName,
					message: match.problem
				});
				continue;
			}
			resolvedFilterId = match.id;
		}

		valid.push({
			...row,
			itemName,
			groupName,
			filterName,
			resolvedItemId,
			resolvedGroupId,
			resolvedFilterId
		});
	}

	// Keep individually valid rows for the preview. Never compare incomplete target sets.
	if (errors.length || !valid.length) return { valid, errors };
	const first = valid[0];
	const targets = new Map<string, Set<string>>();
	for (const row of valid) {
		const key = `${row.itemType}:${row.resolvedItemId}`;
		if (!targets.has(key)) targets.set(key, new Set());
		targets.get(key)!.add(`${row.targetType}:${row.resolvedGroupId}`);
	}
	const [reference, ...others] = targets.values();
	if (
		others.some(
			(set) => set.size !== reference.size || [...set].some((key) => !reference.has(key))
		) ||
		valid.some(
			(row) =>
				row.intent !== first.intent ||
				row.resolvedFilterId !== first.resolvedFilterId ||
				row.filterMode !== first.filterMode
		)
	) {
		errors.push({
			rowIndex: 2,
			field: 'TargetType',
			value: '',
			message:
				'All items must have the same targets and exclusions, with the same intent, filter and filter mode on every row. Split the file into separate imports.'
		});
	}
	if (
		!['required', 'available', 'uninstall', 'availableWithoutEnrollment'].includes(first.intent) &&
		!(first.intent === 'applicable' && valid.every((row) => row.itemType !== 'app'))
	) {
		errors.push({
			rowIndex: 2,
			field: 'Intent',
			value: first.intent,
			message: 'Unsupported assignment intent'
		});
	}
	if (
		first.resolvedFilterId
			? !['include', 'exclude'].includes(first.filterMode)
			: first.filterMode !== ''
	) {
		errors.push({
			rowIndex: 2,
			field: 'FilterMode',
			value: first.filterMode,
			message: 'Provide a filter with include or exclude, or leave both blank.'
		});
	}
	return { valid: errors.length ? [] : valid, errors };
}

/** Build the selection off-screen so a failed lookup cannot partially replace the wizard. */
export async function loadImportWizard(
	client: GraphClient,
	rows: ValidatedImportRow[]
): Promise<WizardState> {
	const wizard = createDefaultWizardState();
	const first = rows[0];
	if (first.intent !== 'applicable') wizard.intent = first.intent as WizardState['intent'];
	if (first.resolvedFilterId)
		wizard.filterConfig = {
			filterId: first.resolvedFilterId,
			filterName: first.filterName,
			filterType: first.filterMode === 'exclude' ? 'exclude' : 'include'
		};
	const uniqueItems: Array<{ kind: AssignableItem['kind']; id: string }> = [];
	const items = new Set<string>();
	const targets = new Set<string>();
	for (const row of rows) {
		const id = row.resolvedItemId;
		const item = `${row.itemType}:${id}`;
		if (!items.has(item)) {
			items.add(item);
			uniqueItems.push({ kind: row.itemType, id });
		}
		const key = `${row.targetType}:${row.resolvedGroupId}`;
		if (targets.has(key)) continue;
		targets.add(key);
		if (row.targetType === 'allDevices' || row.targetType === 'allUsers')
			wizard.selectedGroups.push({
				type: row.targetType,
				displayName: row.targetType === 'allDevices' ? 'All Devices' : 'All Users'
			});
		else
			(row.targetType === 'exclusion' ? wizard.exclusionGroups : wizard.selectedGroups).push({
				type: 'group',
				groupId: row.resolvedGroupId,
				displayName: row.groupName || row.resolvedGroupId
			});
	}

	const hydrated = await mapWithConcurrency(uniqueItems, async (item) => {
		switch (item.kind) {
			case 'app':
				return { kind: 'app' as const, value: await getApp(client, item.id) };
			case 'profile':
				return { kind: 'profile' as const, value: await getConfigPolicy(client, item.id) };
			case 'security':
				return { kind: 'security' as const, value: await getConfigPolicy(client, item.id) };
			case 'compliance':
				return { kind: 'compliance' as const, value: await getCompliancePolicy(client, item.id) };
			case 'script':
				return { kind: 'script' as const, value: await getScript(client, item.id) };
			case 'remediation':
				return { kind: 'remediation' as const, value: await getRemediationScript(client, item.id) };
			case 'updateRing':
				return { kind: 'updateRing' as const, value: await getUpdateRing(client, item.id) };
		}
	});

	for (const entry of hydrated) {
		switch (entry.kind) {
			case 'app':
				wizard.selectedApps.push(entry.value);
				break;
			case 'profile':
				wizard.selectedProfiles.push(entry.value);
				break;
			case 'security':
				wizard.selectedSecurityPolicies.push(entry.value);
				break;
			case 'compliance':
				wizard.selectedCompliancePolicies.push(entry.value);
				break;
			case 'script':
				wizard.selectedScripts.push(entry.value);
				break;
			case 'remediation':
				wizard.selectedRemediations.push(entry.value);
				break;
			case 'updateRing':
				wizard.selectedUpdateRings.push(entry.value);
				break;
		}
	}
	return wizard;
}
