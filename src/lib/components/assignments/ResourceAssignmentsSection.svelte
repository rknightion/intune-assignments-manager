<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<script lang="ts" generics="A extends { id: string; target: AssignmentTarget }">
	import Button from '#lib/components/ui/Button.svelte';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import AssignmentEditor from '#lib/components/assignments/AssignmentEditor.svelte';
	import AssignmentRow from '#lib/components/assignments/AssignmentRow.svelte';
	import type { ResourceAssignmentsView } from '#lib/stores/resource-assignments.svelte';
	import type { AssignmentTarget } from '#lib/types/graph';
	import type { IconComponent } from '#lib/types/ui';
	import { resolveFilterName } from '#lib/utils/assignments';
	import { Layers, Plus } from 'lucide-svelte';

	interface Props {
		controller: ResourceAssignmentsView<A>;
		itemKind: 'app' | 'profile' | 'compliance' | 'security' | 'script';
		emptyIcon?: IconComponent;
		emptyDescription?: string;
	}

	const {
		controller,
		itemKind,
		emptyIcon = Layers,
		emptyDescription = 'Add an assignment or use Bulk Assign to get started.'
	}: Props = $props();
</script>

<div class="mb-3 flex items-center justify-between">
	<h2 class="text-ink text-lg font-semibold">Assignments</h2>
	<Button
		variant="secondary"
		size="sm"
		icon={Plus}
		onclick={controller.openAddEditor}
		loading={controller.saving}
	>
		Add Assignment
	</Button>
</div>

{#if controller.assignments.length === 0}
	<EmptyState icon={emptyIcon} title="No assignments yet" description={emptyDescription}>
		{#snippet action()}
			<Button variant="primary" size="sm" icon={Plus} onclick={controller.openAddEditor}>
				Add Assignment
			</Button>
		{/snippet}
	</EmptyState>
{:else}
	<div class="panel overflow-clip p-0">
		<div
			class="border-border bg-surface/95 text-muted sticky top-12 z-10 grid grid-cols-12 gap-2 border-b px-4 py-2 text-xs font-medium tracking-wide uppercase backdrop-blur-sm"
		>
			<div class="col-span-5">Target</div>
			<div class="col-span-3">Intent</div>
			<div class="col-span-4">Filter</div>
		</div>
		{#each controller.assignments as assignment, i (`${assignment.id}-${i}`)}
			<AssignmentRow
				targetName={controller.resolveTargetName(assignment.target)}
				targetType={assignment.target['@odata.type']}
				intent={controller.getIntent(assignment)}
				filterName={resolveFilterName(assignment.target)}
				filterType={assignment.target.deviceAndAppManagementAssignmentFilterType}
				isExclusion={assignment.target['@odata.type'] ===
					'#microsoft.graph.exclusionGroupAssignmentTarget'}
				onEdit={() => controller.openEditEditor(assignment)}
				onDelete={() => controller.openDeleteDialog(assignment)}
			/>
		{/each}
	</div>
{/if}

<!-- Assignment editor dialog -->
<AssignmentEditor
	open={controller.editorOpen}
	mode={controller.editorMode}
	{itemKind}
	existingTarget={controller.editingAssignment?.target}
	existingIntent={controller.editingIntent}
	existingTargetName={controller.editingTargetName}
	onSave={controller.handleEditorSave}
	onCancel={controller.closeEditor}
/>

<!-- Delete confirmation dialog -->
<ConfirmDialog
	open={controller.deleteDialogOpen}
	title="Delete Assignment"
	message="Are you sure you want to remove this assignment? This will take effect immediately."
	confirmLabel="Delete"
	onConfirm={controller.handleDelete}
	onCancel={controller.closeDeleteDialog}
/>
