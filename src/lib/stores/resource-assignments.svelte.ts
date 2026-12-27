// SPDX-License-Identifier: AGPL-3.0-only

import { SvelteMap } from 'svelte/reactivity';
import type { GraphClient } from '#lib/graph/client';
import { toFriendlyMessage } from '#lib/graph/errors';
import { ensureFiltersLoaded } from '#lib/stores/filter-cache';
import { getGraphClient } from '#lib/stores/graph';
import { resolveGroupNames } from '#lib/stores/group-cache';
import {
	buildFilterNames,
	extractUniqueGroupIds,
	removeAssignmentByTarget,
	resolveTargetName,
	upsertAssignment
} from '#lib/utils/assignments';
import { exportAssignmentsCsv, type ExportableAssignment } from '#lib/utils/csv-assignments';
import type { AssignmentIntent, AssignmentTarget } from '#lib/types/graph';

export interface ResourceAssignmentsCsvOptions<
	R,
	A extends { id: string; target: AssignmentTarget }
> {
	itemType: ExportableAssignment['itemType'];
	getItemName: (resource: R) => string;
	getItemId: (resource: R) => string;
	getIntent?: (assignment: A) => string | null;
}

export interface ResourceAssignmentsOptions<R, A extends { id: string; target: AssignmentTarget }> {
	fetchResource: (client: GraphClient, id: string) => Promise<R>;
	fetchAssignments: (client: GraphClient, id: string) => Promise<A[]>;
	saveAssignments: (client: GraphClient, id: string, assignments: A[]) => Promise<void>;
	buildAssignment: (
		existing: A | undefined,
		target: AssignmentTarget,
		intent: AssignmentIntent | null
	) => A;
	getResourceId: (resource: R) => string;
	getIntent?: (assignment: A) => AssignmentIntent | null;
	csv?: ResourceAssignmentsCsvOptions<R, A>;
}

export interface ResourceAssignmentsView<A extends { id: string; target: AssignmentTarget }> {
	readonly assignments: readonly A[];
	readonly saving: boolean;
	readonly editorOpen: boolean;
	readonly editorMode: 'add' | 'edit';
	readonly editingAssignment: A | null;
	readonly editingIntent: AssignmentIntent | null;
	readonly editingTargetName: string | undefined;
	readonly deleteDialogOpen: boolean;
	openAddEditor: () => void;
	openEditEditor: (assignment: A) => void;
	openDeleteDialog: (assignment: A) => void;
	handleEditorSave: (target: AssignmentTarget, intent: AssignmentIntent | null) => Promise<void>;
	closeEditor: () => void;
	handleDelete: () => Promise<void>;
	closeDeleteDialog: () => void;
	resolveTargetName: (target: AssignmentTarget) => string;
	getIntent: (assignment: A) => AssignmentIntent | null;
}

/**
 * Create a reactive Svelte 5 controller for a resource detail route's
 * assignment list, group name resolution, editor/delete dialogs, and CSV export.
 */
export function createResourceAssignmentsController<
	R,
	A extends { id: string; target: AssignmentTarget }
>(options: ResourceAssignmentsOptions<R, A>) {
	let resource = $state<R | null>(null);
	let assignments = $state<A[]>([]);
	const groupNames = new SvelteMap<string, string>();
	let loading = $state(false);
	let error = $state<string | null>(null);
	let saving = $state(false);
	let saveError = $state<string | null>(null);

	let editorOpen = $state(false);
	let editorMode = $state<'add' | 'edit'>('add');
	let editingAssignment = $state<A | null>(null);

	let deleteDialogOpen = $state(false);
	let deletingAssignment = $state<A | null>(null);

	let currentId: string | null = null;
	let loadGeneration = 0;

	const hasAssignments = $derived(assignments.length > 0);
	const editingIntent = $derived(
		editingAssignment && options.getIntent ? options.getIntent(editingAssignment) : null
	);
	const editingTargetName = $derived(
		editingAssignment ? resolveTargetName(editingAssignment.target, groupNames) : undefined
	);

	async function syncGroupNames(client: GraphClient, items: readonly A[]): Promise<void> {
		const uniqueGroupIds = extractUniqueGroupIds(items);
		if (uniqueGroupIds.length === 0) {
			groupNames.clear();
			return;
		}
		const resolved = await resolveGroupNames(client, uniqueGroupIds);
		groupNames.clear();
		for (const [groupId, name] of resolved) {
			groupNames.set(groupId, name);
		}
	}

	async function load(id: string): Promise<void> {
		currentId = id;
		const generation = ++loadGeneration;
		loading = true;
		error = null;
		try {
			const client = getGraphClient();
			const [resourceData, assignmentData] = await Promise.all([
				options.fetchResource(client, id),
				options.fetchAssignments(client, id),
				ensureFiltersLoaded(client)
			]);
			if (generation !== loadGeneration) return;

			resource = resourceData;
			assignments = assignmentData;
			await syncGroupNames(client, assignmentData);
		} catch (err) {
			if (generation === loadGeneration) {
				error = toFriendlyMessage(err);
			}
		} finally {
			if (generation === loadGeneration) {
				loading = false;
			}
		}
	}

	function reload(): void {
		if (currentId) {
			void load(currentId);
		}
	}

	async function refreshAssignments(id: string): Promise<void> {
		const client = getGraphClient();
		const assignmentData = await options.fetchAssignments(client, id);
		assignments = assignmentData;
		await syncGroupNames(client, assignmentData);
	}

	function clearSaveError(): void {
		saveError = null;
	}

	function openAddEditor(): void {
		editorMode = 'add';
		editingAssignment = null;
		editorOpen = true;
	}

	function openEditEditor(assignment: A): void {
		editorMode = 'edit';
		editingAssignment = assignment;
		editorOpen = true;
	}

	function closeEditor(): void {
		editorOpen = false;
	}

	function openDeleteDialog(assignment: A): void {
		deletingAssignment = assignment;
		deleteDialogOpen = true;
	}

	function closeDeleteDialog(): void {
		deleteDialogOpen = false;
		deletingAssignment = null;
	}

	async function handleEditorSave(
		target: AssignmentTarget,
		intent: AssignmentIntent | null
	): Promise<void> {
		if (!resource) return;
		const resourceId = options.getResourceId(resource);
		editorOpen = false;
		saving = true;
		saveError = null;

		try {
			const updated = upsertAssignment(assignments, target, (existing, nextTarget) =>
				options.buildAssignment(existing, nextTarget, intent)
			);
			await options.saveAssignments(getGraphClient(), resourceId, updated);
			await refreshAssignments(resourceId);
		} catch (err) {
			saveError = toFriendlyMessage(err);
		} finally {
			saving = false;
		}
	}

	async function handleDelete(): Promise<void> {
		if (!resource || !deletingAssignment) return;
		const resourceId = options.getResourceId(resource);
		deleteDialogOpen = false;
		saving = true;
		saveError = null;

		try {
			const updated = removeAssignmentByTarget(assignments, deletingAssignment.target);
			await options.saveAssignments(getGraphClient(), resourceId, updated);
			await refreshAssignments(resourceId);
		} catch (err) {
			saveError = toFriendlyMessage(err);
		} finally {
			saving = false;
			deletingAssignment = null;
		}
	}

	function exportCsv(): string {
		if (!resource || !options.csv) return '';
		const csvOptions = options.csv;
		const exportable: ExportableAssignment[] = assignments.map((assignment) => ({
			itemType: csvOptions.itemType,
			itemName: csvOptions.getItemName(resource!),
			itemId: csvOptions.getItemId(resource!),
			target: assignment.target,
			intent: csvOptions.getIntent ? csvOptions.getIntent(assignment) : null
		}));
		return exportAssignmentsCsv(exportable, groupNames, buildFilterNames(assignments));
	}

	return {
		get resource() {
			return resource;
		},
		get assignments() {
			return assignments;
		},
		get groupNames(): ReadonlyMap<string, string> {
			return groupNames;
		},
		get hasAssignments() {
			return hasAssignments;
		},
		get loading() {
			return loading;
		},
		get error() {
			return error;
		},
		get saving() {
			return saving;
		},
		get saveError() {
			return saveError;
		},
		get editorOpen() {
			return editorOpen;
		},
		get editorMode() {
			return editorMode;
		},
		get editingAssignment() {
			return editingAssignment;
		},
		get editingIntent() {
			return editingIntent;
		},
		get editingTargetName() {
			return editingTargetName;
		},
		get deleteDialogOpen() {
			return deleteDialogOpen;
		},
		load,
		reload,
		clearSaveError,
		openAddEditor,
		openEditEditor,
		closeEditor,
		openDeleteDialog,
		closeDeleteDialog,
		handleEditorSave,
		handleDelete,
		resolveTargetName: (target: AssignmentTarget) => resolveTargetName(target, groupNames),
		getIntent: (assignment: A) => (options.getIntent ? options.getIntent(assignment) : null),
		exportCsv
	};
}
