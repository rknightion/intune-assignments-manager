<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<script lang="ts">
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import AuthGuard from '#lib/components/ui/AuthGuard.svelte';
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
	import CsvExportButton from '#lib/components/csv/CsvExportButton.svelte';
	import { Layers, ShieldAlert } from 'lucide-svelte';
	import { getGraphClient } from '#lib/stores/graph';
	import { createResourceAssignmentsController } from '#lib/stores/resource-assignments.svelte';
	import {
		getCompliancePolicy,
		getCompliancePolicyAssignments,
		assignCompliancePolicy
	} from '#lib/graph/compliance';
	import { getComplianceDeviceStatuses, getComplianceStatusOverview } from '#lib/graph/status';
	import { getCompliancePlatformInfo } from '#lib/utils/compliance-types';
	import type {
		DeviceCompliancePolicy,
		DeviceCompliancePolicyAssignment
	} from '#lib/types/compliance';
	import type {
		DeviceConfigurationDeviceOverview,
		DeviceComplianceDeviceStatus
	} from '#lib/types/status';

	const assignmentsController = createResourceAssignmentsController<
		DeviceCompliancePolicy,
		DeviceCompliancePolicyAssignment
	>({
		fetchResource: getCompliancePolicy,
		fetchAssignments: getCompliancePolicyAssignments,
		saveAssignments: assignCompliancePolicy,
		getResourceId: (item) => item.id,
		buildAssignment: (existing, target) => ({
			id: existing?.id ?? '',
			target
		}),
		csv: {
			itemType: 'compliance',
			getItemName: (item) => item.displayName,
			getItemId: (item) => item.id
		}
	});

	// Tab state
	const tabsId = $props.id();
	let activeTab = $state('assignments');

	// Status tab state
	let statusOverview = $state<DeviceConfigurationDeviceOverview | null>(null);
	let deviceStatuses = $state<DeviceComplianceDeviceStatus[]>([]);
	let statusLoading = $state(false);
	let statusError = $state<string | null>(null);
	let statusSearch = $state('');
	let statusLoaded = $state(false);

	const policy = $derived(assignmentsController.resource);
	const platformInfo = $derived(policy ? getCompliancePlatformInfo(policy['@odata.type']) : null);
	const hasAssignments = $derived(assignmentsController.hasAssignments);

	$effect(() => {
		const id = page.params.id!;
		untrack(() => {
			void assignmentsController.load(id);
		});
	});

	// ─── Status tab ───────────────────────────────────────────────────

	function getComplianceStatusVariant(
		status: string
	): 'required' | 'available' | 'uninstall' | 'neutral' {
		switch (status) {
			case 'compliant':
			case 'remediated':
				return 'required';
			case 'error':
			case 'nonCompliant':
				return 'uninstall';
			case 'conflict':
				return 'available';
			default:
				return 'neutral';
		}
	}

	function getComplianceStatusLabel(status: string): string {
		switch (status) {
			case 'compliant':
				return 'Compliant';
			case 'remediated':
				return 'Remediated';
			case 'nonCompliant':
				return 'Non-Compliant';
			case 'error':
				return 'Error';
			case 'conflict':
				return 'Conflict';
			case 'notApplicable':
				return 'Not Applicable';
			case 'notAssigned':
				return 'Not Assigned';
			default:
				return 'Unknown';
		}
	}

	const filteredDeviceStatuses = $derived(
		deviceStatuses.filter((s) => {
			if (!statusSearch) return true;
			const q = statusSearch.toLowerCase();
			return (
				s.deviceDisplayName.toLowerCase().includes(q) ||
				(s.userName ?? '').toLowerCase().includes(q)
			);
		})
	);

	async function fetchStatusData(): Promise<void> {
		const id = page.params.id!;
		statusLoading = true;
		statusError = null;
		try {
			const client = getGraphClient();
			const [overview, statuses] = await Promise.all([
				getComplianceStatusOverview(client, id),
				getComplianceDeviceStatuses(client, id)
			]);
			statusOverview = overview;
			deviceStatuses = statuses;
			statusLoaded = true;
		} catch {
			statusError = 'Device status data is not available for this compliance policy.';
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
		{:else if policy}
			<!-- Redesigned info panel -->
			<div class="panel-raised mb-6">
				<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
					<div class="flex items-center gap-4">
						{#if platformInfo}
							{const TypeIcon = $derived(platformInfo.icon)}
							<div
								class="bg-accent-light flex h-12 w-12 shrink-0 items-center justify-center rounded-xl"
							>
								<TypeIcon size={24} class="text-accent" />
							</div>
						{/if}
						<div>
							<h1 class="text-ink text-2xl font-bold tracking-tight">
								{policy.displayName}
							</h1>
							<p class="text-ink-faint text-sm">
								v{policy.version}
							</p>
						</div>
					</div>
					<div class="flex gap-2">
						<CsvExportButton
							getCsvContent={assignmentsController.exportCsv}
							filename="{policy?.displayName ?? 'compliance-policy'}-assignments.csv"
							disabled={!assignmentsController.hasAssignments}
						/>
						<Button variant="primary" icon={Layers} href="/assign?compliancePolicyId={policy?.id}">
							Edit in Bulk Assign
						</Button>
					</div>
				</div>

				<!-- Metadata pills -->
				<div class="mt-4 flex flex-wrap gap-2">
					{#if platformInfo}
						<Badge variant="info">{platformInfo.label}</Badge>
					{/if}
					<Badge variant={hasAssignments ? 'required' : 'neutral'} dot>
						{hasAssignments ? 'Assigned' : 'Unassigned'}
					</Badge>
				</div>

				{#if policy.description}
					<p class="text-ink-faint mt-3 text-sm">{policy.description}</p>
				{/if}
			</div>

			<div class="mb-4">
				<Tabs
					id={tabsId}
					tabs={[
						{ id: 'assignments', label: 'Assignments' },
						{ id: 'status', label: 'Device Status' }
					]}
					active={activeTab}
					onchange={(id) => (activeTab = id)}
				/>
			</div>

			<div {...tabPanel(tabsId, activeTab)}>
				{#if activeTab === 'assignments'}
					<ResourceAssignmentsSection
						controller={assignmentsController}
						itemKind="compliance"
						emptyIcon={ShieldAlert}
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
						<EmptyState icon={ShieldAlert} title="Status unavailable" description={statusError}>
							{#snippet action()}
								<Button variant="outline" size="sm" onclick={fetchStatusData}>Try again</Button>
							{/snippet}
						</EmptyState>
					{:else if statusOverview}
						<div class="mb-4">
							<StatusSummaryCard
								title="Deployment Overview"
								segments={[
									{
										label: 'Success',
										value: statusOverview.successCount,
										color: 'bg-success'
									},
									{
										label: 'Error',
										value: statusOverview.errorCount,
										color: 'bg-ember'
									},
									{
										label: 'Failed',
										value: statusOverview.failedCount,
										color: 'bg-ember'
									},
									{
										label: 'Pending',
										value: statusOverview.pendingCount,
										color: 'bg-warn'
									},
									{
										label: 'Not Applicable',
										value: statusOverview.notApplicableCount,
										color: 'bg-muted'
									}
								]}
								lastUpdated={statusOverview.lastUpdateDateTime}
							/>
						</div>

						{#if deviceStatuses.length > 0}
							<div class="mb-3">
								<SearchInput
									label="Filter compliance status by device or user"
									placeholder="Filter by device or user..."
									bind:value={statusSearch}
								/>
							</div>
							<div class="panel overflow-clip p-0">
								<div
									class="border-border bg-surface/95 text-muted sticky top-12 z-10 grid grid-cols-12 gap-2 border-b px-4 py-2 text-xs font-medium tracking-wide uppercase backdrop-blur-sm"
								>
									<div class="col-span-4">Device</div>
									<div class="col-span-3">Status</div>
									<div class="col-span-3">Last Reported</div>
									<div class="col-span-2">User</div>
								</div>
								{#each filteredDeviceStatuses as status, i (`${status.id}-${i}`)}
									<DeviceStatusRow
										deviceName={status.deviceDisplayName}
										userName={status.userName ?? ''}
										statusVariant={getComplianceStatusVariant(status.status)}
										statusLabel={getComplianceStatusLabel(status.status)}
										lastReported={status.lastReportedDateTime}
									/>
								{/each}
								{#if filteredDeviceStatuses.length === 0}
									<div class="px-4 py-8 text-center">
										<p class="text-muted text-sm">No devices match your search.</p>
									</div>
								{/if}
							</div>
						{:else}
							<EmptyState
								icon={ShieldAlert}
								title="No device statuses"
								description="No device deployment status data is available for this compliance policy."
							/>
						{/if}
					{/if}
				{/if}
			</div>
		{/if}
	</div>
</AuthGuard>
