<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<script lang="ts">
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import AuthGuard from '#lib/components/ui/AuthGuard.svelte';
	import PermissionGuard from '#lib/components/ui/PermissionGuard.svelte';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import ErrorState from '#lib/components/ui/ErrorState.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Tabs, { tabPanel } from '#lib/components/ui/Tabs.svelte';
	import ResourceAssignmentsSection from '#lib/components/assignments/ResourceAssignmentsSection.svelte';
	import { FileStack, ArrowLeft, Check, X as XIcon } from 'lucide-svelte';
	import { TIER_4_SCOPES } from '#lib/auth/config';
	import { createResourceAssignmentsController } from '#lib/stores/resource-assignments.svelte';
	import {
		getDeploymentProfile,
		getDeploymentProfileAssignments,
		assignDeploymentProfile
	} from '#lib/graph/autopilot';
	import type {
		AutopilotDeploymentProfile,
		AutopilotDeploymentProfileAssignment
	} from '#lib/types/autopilot';

	const assignmentsController = createResourceAssignmentsController<
		AutopilotDeploymentProfile,
		AutopilotDeploymentProfileAssignment
	>({
		fetchResource: getDeploymentProfile,
		fetchAssignments: getDeploymentProfileAssignments,
		saveAssignments: assignDeploymentProfile,
		getResourceId: (item) => item.id,
		buildAssignment: (existing, target) => ({
			id: existing?.id ?? '',
			target
		})
	});

	// Tab state
	const tabsId = $props.id();
	let activeTab = $state('settings');

	const profile = $derived(assignmentsController.resource);
	const hasAssignments = $derived(assignmentsController.hasAssignments);

	function formatDateTime(dateStr: string | null | undefined): string {
		if (!dateStr) return '-';
		try {
			return new Date(dateStr).toLocaleString(undefined, {
				year: 'numeric',
				month: 'short',
				day: 'numeric',
				hour: '2-digit',
				minute: '2-digit'
			});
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
	<PermissionGuard requiredScopes={[...TIER_4_SCOPES]} featureName="Windows Autopilot">
		<div class="animate-fade-in-up">
			{#if assignmentsController.error}
				<div class="mb-4">
					<ErrorState
						message={assignmentsController.error}
						onretry={assignmentsController.reload}
					/>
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
				<!-- Back link -->
				<div class="mb-4">
					<a
						href="/autopilot"
						class="text-accent hover:text-accent/80 inline-flex items-center gap-1 text-sm font-medium transition-colors"
					>
						<ArrowLeft size={16} />
						Back to Autopilot
					</a>
				</div>

				<!-- Profile info panel -->
				<div class="panel-raised mb-6">
					<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
						<div class="flex items-center gap-4">
							<div
								class="bg-accent-light flex h-12 w-12 shrink-0 items-center justify-center rounded-xl"
							>
								<FileStack size={24} class="text-accent" />
							</div>
							<div>
								<h1 class="text-ink text-2xl font-bold tracking-tight">
									{profile.displayName}
								</h1>
								<p class="text-ink-faint text-sm">Deployment Profile</p>
							</div>
						</div>
					</div>

					<!-- Metadata pills -->
					<div class="mt-4 flex flex-wrap gap-2">
						<Badge variant={profile.preprovisioningAllowed ? 'info' : 'neutral'}>
							{#if profile.preprovisioningAllowed}
								<Check size={12} class="mr-0.5 inline" />
							{:else}
								<XIcon size={12} class="mr-0.5 inline" />
							{/if}
							Pre-provisioning
						</Badge>
						<Badge variant={hasAssignments ? 'required' : 'neutral'} dot>
							{hasAssignments ? 'Assigned' : 'Unassigned'}
						</Badge>
						{#if profile.language}
							<Badge variant="outline">{profile.language}</Badge>
						{/if}
					</div>

					{#if profile.description}
						<p class="text-ink-faint mt-3 text-sm">{profile.description}</p>
					{/if}
				</div>

				<div class="mb-4">
					<Tabs
						id={tabsId}
						tabs={[
							{ id: 'settings', label: 'Settings' },
							{ id: 'assignments', label: 'Assignments' }
						]}
						active={activeTab}
						onchange={(id) => (activeTab = id)}
					/>
				</div>

				<div {...tabPanel(tabsId, activeTab)}>
					{#if activeTab === 'settings'}
						<!-- Profile settings -->
						<div class="panel">
							<h2 class="text-ink mb-4 text-lg font-semibold">Profile Configuration</h2>
							<div class="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4">
								<div>
									<p class="text-muted text-xs font-medium uppercase">Device Name Template</p>
									<p class="text-ink text-sm">
										{profile.deviceNameTemplate ?? 'Not configured'}
									</p>
								</div>
								<div>
									<p class="text-muted text-xs font-medium uppercase">Language</p>
									<p class="text-ink text-sm">{profile.language ?? 'OS default'}</p>
								</div>
								<div>
									<p class="text-muted text-xs font-medium uppercase">Pre-provisioning</p>
									<div class="mt-0.5">
										<Badge variant={profile.preprovisioningAllowed ? 'required' : 'neutral'} dot>
											{profile.preprovisioningAllowed ? 'Allowed' : 'Not Allowed'}
										</Badge>
									</div>
								</div>
								<div>
									<p class="text-muted text-xs font-medium uppercase">Created</p>
									<p class="text-ink text-sm">
										{formatDateTime(profile.createdDateTime)}
									</p>
								</div>
								<div>
									<p class="text-muted text-xs font-medium uppercase">Last Modified</p>
									<p class="text-ink text-sm">
										{formatDateTime(profile.lastModifiedDateTime)}
									</p>
								</div>
							</div>
						</div>

						{#if profile.outOfBoxExperienceSettings}
							<div class="panel mt-4">
								<h2 class="text-ink mb-4 text-lg font-semibold">Out-of-Box Experience (OOBE)</h2>
								<div class="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4">
									<div>
										<p class="text-muted text-xs font-medium uppercase">User Type</p>
										<p class="text-ink text-sm capitalize">
											{profile.outOfBoxExperienceSettings.userType || 'Not set'}
										</p>
									</div>
									<div>
										<p class="text-muted text-xs font-medium uppercase">Device Usage Type</p>
										<p class="text-ink text-sm capitalize">
											{profile.outOfBoxExperienceSettings.deviceUsageType || 'Not set'}
										</p>
									</div>
									<div>
										<p class="text-muted text-xs font-medium uppercase">Hide Privacy Settings</p>
										<div class="mt-0.5">
											<Badge
												variant={profile.outOfBoxExperienceSettings.hidePrivacySettings
													? 'available'
													: 'neutral'}
												dot
											>
												{profile.outOfBoxExperienceSettings.hidePrivacySettings
													? 'Hidden'
													: 'Shown'}
											</Badge>
										</div>
									</div>
									<div>
										<p class="text-muted text-xs font-medium uppercase">Hide EULA</p>
										<div class="mt-0.5">
											<Badge
												variant={profile.outOfBoxExperienceSettings.hideEULA
													? 'available'
													: 'neutral'}
												dot
											>
												{profile.outOfBoxExperienceSettings.hideEULA ? 'Hidden' : 'Shown'}
											</Badge>
										</div>
									</div>
									<div>
										<p class="text-muted text-xs font-medium uppercase">Hide Escape Link</p>
										<div class="mt-0.5">
											<Badge
												variant={profile.outOfBoxExperienceSettings.hideEscapeLink
													? 'available'
													: 'neutral'}
												dot
											>
												{profile.outOfBoxExperienceSettings.hideEscapeLink ? 'Hidden' : 'Shown'}
											</Badge>
										</div>
									</div>
									<div>
										<p class="text-muted text-xs font-medium uppercase">Skip Keyboard Selection</p>
										<div class="mt-0.5">
											<Badge
												variant={profile.outOfBoxExperienceSettings.skipKeyboardSelectionPage
													? 'available'
													: 'neutral'}
												dot
											>
												{profile.outOfBoxExperienceSettings.skipKeyboardSelectionPage
													? 'Skipped'
													: 'Shown'}
											</Badge>
										</div>
									</div>
									<div>
										<p class="text-muted text-xs font-medium uppercase">Hide Change Account</p>
										<div class="mt-0.5">
											<Badge
												variant={profile.outOfBoxExperienceSettings.hideChangeAccountOption
													? 'available'
													: 'neutral'}
												dot
											>
												{profile.outOfBoxExperienceSettings.hideChangeAccountOption
													? 'Hidden'
													: 'Shown'}
											</Badge>
										</div>
									</div>
								</div>
							</div>
						{/if}
					{:else if activeTab === 'assignments'}
						<ResourceAssignmentsSection
							controller={assignmentsController}
							itemKind="profile"
							emptyIcon={FileStack}
							emptyDescription="Add an assignment to target this deployment profile to device groups."
						/>
					{/if}
				</div>
			{/if}
		</div>
	</PermissionGuard>
</AuthGuard>
