<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<script lang="ts">
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import AuthGuard from '#lib/components/ui/AuthGuard.svelte';
	import PermissionGuard from '#lib/components/ui/PermissionGuard.svelte';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import ErrorState from '#lib/components/ui/ErrorState.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Tabs, { tabPanel } from '#lib/components/ui/Tabs.svelte';
	import SearchInput from '#lib/components/ui/SearchInput.svelte';
	import StatusSummaryCard from '#lib/components/status/StatusSummaryCard.svelte';
	import DeviceStatusRow from '#lib/components/status/DeviceStatusRow.svelte';
	import ResourceAssignmentsSection from '#lib/components/assignments/ResourceAssignmentsSection.svelte';
	import { Stethoscope, Layers } from 'lucide-svelte';
	import { getGraphClient } from '#lib/stores/graph';
	import { createResourceAssignmentsController } from '#lib/stores/resource-assignments.svelte';
	import {
		getRemediationScript,
		getRemediationAssignments,
		assignRemediation,
		getRemediationDeviceStates,
		getRemediationRunSummary
	} from '#lib/graph/remediations';
	import type {
		DeviceHealthScript,
		DeviceHealthScriptAssignment,
		DeviceHealthScriptDeviceState,
		DeviceHealthScriptRunSummary,
		DeviceHealthScriptDetectionState
	} from '#lib/types/remediation';

	const assignmentsController = createResourceAssignmentsController<
		DeviceHealthScript,
		DeviceHealthScriptAssignment
	>({
		fetchResource: getRemediationScript,
		fetchAssignments: getRemediationAssignments,
		saveAssignments: assignRemediation,
		getResourceId: (item) => item.id,
		buildAssignment: (existing, target) => ({
			id: existing?.id ?? '',
			target,
			runRemediationScript: existing ? existing.runRemediationScript : true,
			runSchedule: existing ? existing.runSchedule : null
		})
	});

	// Tab state
	const tabsId = $props.id();
	let activeTab = $state('scripts');

	// Status tab state
	let runSummary = $state<DeviceHealthScriptRunSummary | null>(null);
	let deviceStates = $state<DeviceHealthScriptDeviceState[]>([]);
	let statusLoading = $state(false);
	let statusError = $state<string | null>(null);
	let statusSearch = $state('');
	let statusLoaded = $state(false);

	const script = $derived(assignmentsController.resource);
	const hasAssignments = $derived(assignmentsController.hasAssignments);

	function decodeBase64(content: string | null): string {
		if (!content) return '';
		try {
			return atob(content);
		} catch {
			return '(Unable to decode script content)';
		}
	}

	$effect(() => {
		const id = page.params.id!;
		untrack(() => {
			void assignmentsController.load(id);
		});
	});

	// ─── Status tab ───────────────────────────────────────────────────

	function getStateVariant(
		state: DeviceHealthScriptDetectionState | undefined
	): 'required' | 'available' | 'uninstall' | 'neutral' {
		switch (state) {
			case 'success':
				return 'required';
			case 'fail':
			case 'scriptError':
				return 'uninstall';
			case 'pending':
				return 'available';
			default:
				return 'neutral';
		}
	}

	function getStateLabel(state: DeviceHealthScriptDetectionState | undefined): string {
		switch (state) {
			case 'success':
				return 'Success';
			case 'fail':
				return 'Failed';
			case 'scriptError':
				return 'Script Error';
			case 'pending':
				return 'Pending';
			case 'notApplicable':
				return 'Not Applicable';
			default:
				return 'Unknown';
		}
	}

	const filteredDeviceStates = $derived(
		deviceStates.filter((s) => {
			if (!statusSearch) return true;
			const q = statusSearch.toLowerCase();
			const deviceName = s.managedDevice?.deviceName ?? '';
			return deviceName.toLowerCase().includes(q);
		})
	);

	async function fetchStatusData(): Promise<void> {
		const id = page.params.id!;
		statusLoading = true;
		statusError = null;
		try {
			const client = getGraphClient();
			const [summary, states] = await Promise.all([
				getRemediationRunSummary(client, id),
				getRemediationDeviceStates(client, id)
			]);
			runSummary = summary;
			deviceStates = states;
			statusLoaded = true;
		} catch {
			statusError = 'Device status data is not available for this remediation script.';
		} finally {
			statusLoading = false;
		}
	}

	$effect(() => {
		if (activeTab === 'status' && !statusLoaded && !statusLoading && !statusError) {
			untrack(fetchStatusData);
		}
	});
</script>

<AuthGuard>
	<PermissionGuard
		requiredScopes={['DeviceManagementConfiguration.Read.All']}
		featureName="Remediation Scripts"
	>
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
			{:else if script}
				<!-- Info panel -->
				<div class="panel-raised mb-6">
					<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
						<div class="flex items-center gap-4">
							<div
								class="bg-accent-light flex h-12 w-12 shrink-0 items-center justify-center rounded-xl"
							>
								<Stethoscope size={24} class="text-accent" />
							</div>
							<div>
								<h1 class="text-ink text-2xl font-bold tracking-tight">
									{script.displayName}
								</h1>
								<p class="text-ink-faint text-sm">
									{script.publisher ?? 'No publisher'}
								</p>
							</div>
						</div>
						<div class="flex gap-2">
							<Button variant="primary" icon={Layers} href="/assign?remediationId={script?.id}">
								Edit in Bulk Assign
							</Button>
						</div>
					</div>

					<!-- Metadata pills -->
					<div class="mt-4 flex flex-wrap gap-2">
						<Badge variant="outline">
							Run as {script.runAsAccount}
						</Badge>
						{#if script.isGlobalScript}
							<Badge variant="info">Global Script</Badge>
						{/if}
						{#if script.enforceSignatureCheck}
							<Badge variant="info">Signature Enforced</Badge>
						{/if}
						{#if script.runAs32Bit}
							<Badge variant="outline">32-bit</Badge>
						{/if}
						<Badge variant={hasAssignments ? 'required' : 'neutral'} dot>
							{hasAssignments ? 'Assigned' : 'Unassigned'}
						</Badge>
					</div>

					{#if script.description}
						<p class="text-ink-faint mt-3 text-sm">{script.description}</p>
					{/if}
				</div>

				<div class="mb-4">
					<Tabs
						id={tabsId}
						tabs={[
							{ id: 'scripts', label: 'Scripts' },
							{ id: 'assignments', label: 'Assignments' },
							{ id: 'status', label: 'Device Status' }
						]}
						active={activeTab}
						onchange={(id) => (activeTab = id)}
					/>
				</div>

				<div {...tabPanel(tabsId, activeTab)}>
					{#if activeTab === 'scripts'}
						<div class="space-y-6">
							<!-- Detection Script -->
							<div>
								<h2 class="text-ink mb-2 text-lg font-semibold">Detection Script</h2>
								{#if script.detectionScriptContent}
									<div class="panel overflow-x-auto p-0">
										<pre class="text-ink-light p-4 text-xs leading-relaxed"><code
												>{decodeBase64(script.detectionScriptContent)}</code
											></pre>
									</div>
								{:else}
									<p class="text-ink-faint text-sm">No detection script content available.</p>
								{/if}
							</div>

							<!-- Remediation Script -->
							<div>
								<h2 class="text-ink mb-2 text-lg font-semibold">Remediation Script</h2>
								{#if script.remediationScriptContent}
									<div class="panel overflow-x-auto p-0">
										<pre class="text-ink-light p-4 text-xs leading-relaxed"><code
												>{decodeBase64(script.remediationScriptContent)}</code
											></pre>
									</div>
								{:else}
									<p class="text-ink-faint text-sm">No remediation script content available.</p>
								{/if}
							</div>

							<!-- Script metadata -->
							<div>
								<h2 class="text-ink mb-2 text-lg font-semibold">Script Settings</h2>
								<div class="panel">
									<div class="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4">
										<div>
											<p class="text-muted text-xs font-medium uppercase">Run As Account</p>
											<p class="text-ink mt-1 text-sm capitalize">{script.runAsAccount}</p>
										</div>
										<div>
											<p class="text-muted text-xs font-medium uppercase">
												Enforce Signature Check
											</p>
											<p class="text-ink mt-1 text-sm">
												{script.enforceSignatureCheck ? 'Yes' : 'No'}
											</p>
										</div>
										<div>
											<p class="text-muted text-xs font-medium uppercase">Run as 32-bit</p>
											<p class="text-ink mt-1 text-sm">{script.runAs32Bit ? 'Yes' : 'No'}</p>
										</div>
										<div>
											<p class="text-muted text-xs font-medium uppercase">Created</p>
											<p class="text-ink mt-1 text-sm">
												{new Date(script.createdDateTime).toLocaleDateString()}
											</p>
										</div>
										<div>
											<p class="text-muted text-xs font-medium uppercase">Last Modified</p>
											<p class="text-ink mt-1 text-sm">
												{new Date(script.lastModifiedDateTime).toLocaleDateString()}
											</p>
										</div>
										<div>
											<p class="text-muted text-xs font-medium uppercase">Global Script</p>
											<p class="text-ink mt-1 text-sm">{script.isGlobalScript ? 'Yes' : 'No'}</p>
										</div>
									</div>
								</div>
							</div>
						</div>
					{:else if activeTab === 'assignments'}
						<ResourceAssignmentsSection
							controller={assignmentsController}
							itemKind="compliance"
							emptyIcon={Stethoscope}
						/>
					{:else if activeTab === 'status'}
						{#if statusLoading}
							<div class="space-y-4">
								<Skeleton height="8rem" rounded="lg" />
								{#each Array(4) as _, i (i)}
									<Skeleton height="3rem" rounded="lg" />
								{/each}
							</div>
						{:else if statusError}
							<EmptyState icon={Stethoscope} title="Status unavailable" description={statusError}>
								{#snippet action()}
									<Button variant="outline" size="sm" onclick={fetchStatusData}>Try again</Button>
								{/snippet}
							</EmptyState>
						{:else if runSummary}
							<div class="mb-4">
								<StatusSummaryCard
									title="Run Summary"
									segments={[
										{
											label: 'No Issue',
											value: runSummary.noIssueDetectedDeviceCount,
											color: 'bg-success'
										},
										{
											label: 'Issue Detected',
											value: runSummary.issueDetectedDeviceCount,
											color: 'bg-warn'
										},
										{
											label: 'Remediated',
											value: runSummary.issueRemediatedDeviceCount,
											color: 'bg-accent'
										},
										{
											label: 'Reoccurred',
											value: runSummary.issueReoccurredDeviceCount,
											color: 'bg-ember'
										},
										{
											label: 'Script Error',
											value: runSummary.scriptErrorDeviceCount,
											color: 'bg-ember'
										}
									]}
								/>
							</div>

							{#if deviceStates.length > 0}
								<div class="mb-3">
									<SearchInput
										label="Filter remediation status by device name"
										placeholder="Filter by device name..."
										bind:value={statusSearch}
									/>
								</div>
								<div class="panel overflow-clip p-0">
									<div
										class="border-border bg-surface/95 text-muted sticky top-12 z-10 grid grid-cols-12 gap-2 border-b px-4 py-2 text-xs font-medium tracking-wide uppercase backdrop-blur-sm"
									>
										<div class="col-span-3">Device</div>
										<div class="col-span-2">Detection</div>
										<div class="col-span-2">Remediation</div>
										<div class="col-span-3">Last Updated</div>
										<div class="col-span-2">Details</div>
									</div>
									{#each filteredDeviceStates as state, i (`${state.id}-${i}`)}
										<DeviceStatusRow
											deviceName={state.managedDevice?.deviceName ?? 'Unknown device'}
											userName=""
											statusVariant={getStateVariant(state.detectionState)}
											statusLabel="{getStateLabel(state.detectionState)} / {getStateLabel(
												state.remediationState
											)}"
											lastReported={state.lastStateUpdateDateTime}
											errorDetail={state.remediationScriptError}
										/>
									{/each}
									{#if filteredDeviceStates.length === 0}
										<div class="px-4 py-8 text-center">
											<p class="text-muted text-sm">No devices match your search.</p>
										</div>
									{/if}
								</div>
							{:else}
								<EmptyState
									icon={Stethoscope}
									title="No device states"
									description="No device execution data is available for this remediation script."
								/>
							{/if}
						{/if}
					{/if}
				</div>
			{/if}
		</div>
	</PermissionGuard>
</AuthGuard>
