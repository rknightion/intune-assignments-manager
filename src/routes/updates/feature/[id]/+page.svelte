<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<script lang="ts">
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import AuthGuard from '#lib/components/ui/AuthGuard.svelte';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import ErrorState from '#lib/components/ui/ErrorState.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Tabs, { tabPanel } from '#lib/components/ui/Tabs.svelte';
	import ResourceAssignmentsSection from '#lib/components/assignments/ResourceAssignmentsSection.svelte';
	import CsvExportButton from '#lib/components/csv/CsvExportButton.svelte';
	import { Layers, Star } from 'lucide-svelte';
	import { createResourceAssignmentsController } from '#lib/stores/resource-assignments.svelte';
	import {
		getFeatureUpdateProfile,
		getFeatureUpdateAssignments,
		assignFeatureUpdate
	} from '#lib/graph/updates';
	import type { WindowsFeatureUpdateProfile, UpdateAssignment } from '#lib/types/updates';

	const assignmentsController = createResourceAssignmentsController<
		WindowsFeatureUpdateProfile,
		UpdateAssignment
	>({
		fetchResource: getFeatureUpdateProfile,
		fetchAssignments: getFeatureUpdateAssignments,
		saveAssignments: assignFeatureUpdate,
		getResourceId: (item) => item.id,
		buildAssignment: (existing, target) => ({
			id: existing?.id ?? '',
			target
		}),
		csv: {
			itemType: 'featureUpdate',
			getItemName: (item) => item.displayName,
			getItemId: (item) => item.id
		}
	});

	// Tab state
	const tabsId = $props.id();
	let activeTab = $state('assignments');

	const profile = $derived(assignmentsController.resource);
	const hasAssignments = $derived(assignmentsController.hasAssignments);

	function formatDate(dateStr: string | null | undefined): string {
		if (!dateStr) return 'Not set';
		try {
			return new Date(dateStr).toLocaleDateString();
		} catch {
			return dateStr;
		}
	}

	$effect(() => {
		const id = page.params.id!;
		untrack(() => {
			void assignmentsController.load(id);
		});
	});
</script>

<AuthGuard>
	<div class="animate-fade-in-up">
		{#if assignmentsController.error}
			<div class="mb-4">
				<ErrorState message={assignmentsController.error} onretry={assignmentsController.reload} />
			</div>
		{/if}

		{#if assignmentsController.saveError}
			<div class="mb-4">
				<ErrorState
					message={assignmentsController.saveError}
					onretry={assignmentsController.clearSaveError}
				/>
			</div>
		{/if}

		{#if assignmentsController.loading}
			<div class="space-y-4">
				<div class="flex items-center gap-4">
					<Skeleton width="3rem" height="3rem" rounded="lg" />
					<div class="flex-1 space-y-2">
						<Skeleton width="40%" height="1.5rem" />
						<Skeleton width="20%" height="0.875rem" />
					</div>
				</div>
				<div class="panel">
					<div class="grid gap-4 sm:grid-cols-3">
						{#each Array(3) as _, i (i)}
							<div class="space-y-1">
								<Skeleton width="5rem" height="0.75rem" />
								<Skeleton width="10rem" height="1rem" />
							</div>
						{/each}
					</div>
				</div>
				{#each Array(4) as _, i (i)}
					<Skeleton height="3rem" rounded="lg" />
				{/each}
			</div>
		{:else if profile}
			<!-- Info panel -->
			<div class="panel-raised mb-6">
				<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
					<div class="flex items-center gap-4">
						<div
							class="bg-accent-light flex h-12 w-12 shrink-0 items-center justify-center rounded-xl"
						>
							<Star size={24} class="text-accent" />
						</div>
						<div>
							<h1 class="text-ink text-2xl font-bold tracking-tight">
								{profile.displayName}
							</h1>
							<p class="text-ink-faint text-sm">Feature Update Profile</p>
						</div>
					</div>
					<div class="flex gap-2">
						<CsvExportButton
							getCsvContent={assignmentsController.exportCsv}
							filename="{profile?.displayName ?? 'feature-update'}-assignments.csv"
							disabled={!assignmentsController.hasAssignments}
						/>
						<Button variant="primary" icon={Layers} href="/assign">Edit in Bulk Assign</Button>
					</div>
				</div>

				<!-- Metadata pills -->
				<div class="mt-4 flex flex-wrap gap-2">
					<Badge variant="info">Feature Update</Badge>
					{#if profile.featureUpdateVersion}
						<Badge variant="outline">{profile.featureUpdateVersion}</Badge>
					{/if}
					<Badge variant={hasAssignments ? 'required' : 'neutral'} dot>
						{hasAssignments ? 'Assigned' : 'Unassigned'}
					</Badge>
				</div>

				{#if profile.description}
					<p class="text-ink-faint mt-3 text-sm">{profile.description}</p>
				{/if}

				<!-- Settings summary -->
				<div class="mt-4 grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4">
					<div>
						<p class="text-muted text-xs font-medium uppercase">Target Version</p>
						<p class="text-ink text-sm">
							{profile.featureUpdateVersion || 'Not configured'}
						</p>
					</div>
					<div>
						<p class="text-muted text-xs font-medium uppercase">Rollout Start</p>
						<p class="text-ink text-sm">
							{formatDate(profile.rolloutSettings?.offerStartDateTimeInUTC)}
						</p>
					</div>
					<div>
						<p class="text-muted text-xs font-medium uppercase">Rollout End</p>
						<p class="text-ink text-sm">
							{formatDate(profile.rolloutSettings?.offerEndDateTimeInUTC)}
						</p>
					</div>
					{#if profile.rolloutSettings?.offerIntervalInDays}
						<div>
							<p class="text-muted text-xs font-medium uppercase">Offer Interval</p>
							<p class="text-ink text-sm">
								{profile.rolloutSettings.offerIntervalInDays} days
							</p>
						</div>
					{/if}
					<div>
						<p class="text-muted text-xs font-medium uppercase">End of Support</p>
						<p class="text-ink text-sm">
							{formatDate(profile.endOfSupportDate)}
						</p>
					</div>
				</div>
			</div>

			<div class="mb-4">
				<Tabs
					id={tabsId}
					tabs={[{ id: 'assignments', label: 'Assignments' }]}
					active={activeTab}
					onchange={(id) => (activeTab = id)}
				/>
			</div>

			<div {...tabPanel(tabsId, activeTab)}>
				{#if activeTab === 'assignments'}
					<ResourceAssignmentsSection
						controller={assignmentsController}
						itemKind="profile"
						emptyIcon={Star}
					/>
				{/if}
			</div>
		{/if}
	</div>
</AuthGuard>
