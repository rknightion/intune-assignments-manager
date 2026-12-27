// SPDX-License-Identifier: AGPL-3.0-only

import { getTargetKey } from '#lib/graph/merge';
import { getFilterById } from '#lib/stores/filter-cache';
import type { AssignmentTarget } from '#lib/types/graph';

export interface ResolveTargetNameOptions {
	unknownGroupLabel?: (groupId: string) => string;
	unknownTargetLabel?: string;
}

/**
 * Resolve a human-readable display name for an Intune assignment target.
 * Callers can customize unknown-group and unknown-target fallbacks while
 * sharing the built-in target type classification.
 */
export function resolveTargetName(
	target: AssignmentTarget,
	groupNames: ReadonlyMap<string, string>,
	options?: ResolveTargetNameOptions
): string {
	switch (target['@odata.type']) {
		case '#microsoft.graph.allDevicesAssignmentTarget':
			return 'All Devices';
		case '#microsoft.graph.allLicensedUsersAssignmentTarget':
			return 'All Users';
		case '#microsoft.graph.groupAssignmentTarget':
		case '#microsoft.graph.exclusionGroupAssignmentTarget':
			return (
				groupNames.get(target.groupId) ??
				(options?.unknownGroupLabel ? options.unknownGroupLabel(target.groupId) : target.groupId)
			);
		default:
			return options?.unknownTargetLabel ?? 'Unknown target';
	}
}

/**
 * Resolve the display name for a target's assignment filter, or null when un-filtered.
 */
export function resolveFilterName(target: AssignmentTarget): string | null {
	const filterId = target.deviceAndAppManagementAssignmentFilterId;
	if (!filterId) return null;
	const filter = getFilterById(filterId);
	return filter?.displayName ?? filterId;
}

/**
 * Build a filter-ID-to-display-name map for CSV export from the cached filter store.
 */
export function buildFilterNames(
	assignments: readonly { target: AssignmentTarget }[]
): Map<string, string> {
	const map = new Map<string, string>();
	for (const assignment of assignments) {
		const filterId = assignment.target.deviceAndAppManagementAssignmentFilterId;
		if (filterId && !map.has(filterId)) {
			const filter = getFilterById(filterId);
			if (filter) map.set(filterId, filter.displayName);
		}
	}
	return map;
}

/**
 * Extract deduplicated group IDs referenced by group and exclusion-group targets.
 */
export function extractUniqueGroupIds(
	assignments: readonly { target: AssignmentTarget }[]
): string[] {
	const ids = new Set<string>();
	for (const assignment of assignments) {
		if ('groupId' in assignment.target && assignment.target.groupId) {
			ids.add(assignment.target.groupId);
		}
	}
	return [...ids];
}

/**
 * Return a new assignment array with the matching target updated or appended.
 */
export function upsertAssignment<T extends { id: string; target: AssignmentTarget }>(
	assignments: readonly T[],
	target: AssignmentTarget,
	buildAssignment: (existing: T | undefined, target: AssignmentTarget) => T
): T[] {
	const key = getTargetKey(target);
	const updated = [...assignments];
	const existingIdx = updated.findIndex((assignment) => getTargetKey(assignment.target) === key);

	if (existingIdx >= 0) {
		updated[existingIdx] = buildAssignment(updated[existingIdx], target);
	} else {
		updated.push(buildAssignment(undefined, target));
	}

	return updated;
}

/**
 * Return a new assignment array excluding the assignment matching `target`.
 */
export function removeAssignmentByTarget<T extends { target: AssignmentTarget }>(
	assignments: readonly T[],
	target: AssignmentTarget
): T[] {
	const key = getTargetKey(target);
	return assignments.filter((assignment) => getTargetKey(assignment.target) !== key);
}
