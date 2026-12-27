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
	import CsvExportButton from '#lib/components/csv/CsvExportButton.svelte';
	import { Layers, FileCode, Copy, Check } from 'lucide-svelte';
	import { getGraphClient } from '#lib/stores/graph';
	import { createResourceAssignmentsController } from '#lib/stores/resource-assignments.svelte';
	import {
		getScript,
		getScriptAssignments,
		assignScript,
		getScriptDeviceStates,
		getScriptRunSummary
	} from '#lib/graph/scripts';
	import type {
		DeviceManagementScript,
		DeviceManagementScriptAssignment,
		DeviceManagementScriptDeviceState,
		DeviceManagementScriptRunSummary
	} from '#lib/types/scripts';

	const assignmentsController = createResourceAssignmentsController<
		DeviceManagementScript,
		DeviceManagementScriptAssignment
	>({
		fetchResource: getScript,
		fetchAssignments: getScriptAssignments,
		saveAssignments: assignScript,
		getResourceId: (item) => item.id,
		buildAssignment: (existing, target) => ({
			id: existing?.id ?? '',
			target
		}),
		csv: {
			itemType: 'script',
			getItemName: (item) => item.displayName,
			getItemId: (item) => item.id
		}
	});

	// Tab state
	const tabsId = $props.id();
	let activeTab = $state('script');

	// Device status tab state
	let runSummary = $state<DeviceManagementScriptRunSummary | null>(null);
	let deviceStates = $state<DeviceManagementScriptDeviceState[]>([]);
	let statusLoading = $state(false);
	let statusError = $state<string | null>(null);
	let statusSearch = $state('');
	let statusLoaded = $state(false);

	// Copy to clipboard state
	let copied = $state(false);

	const script = $derived(assignmentsController.resource);
	const hasAssignments = $derived(assignmentsController.hasAssignments);

	const decodedScriptContent = $derived.by(() => {
		if (!script?.scriptContent) return null;
		try {
			return atob(script.scriptContent);
		} catch {
			return null;
		}
	});

	$effect(() => {
		const id = page.params.id!;
		untrack(() => {
			void assignmentsController.load(id);
		});
	});

	// ─── Copy to clipboard ────────────────────────────────────────────

	async function copyScript(): Promise<void> {
		if (!decodedScriptContent) return;
		await navigator.clipboard.writeText(decodedScriptContent);
		copied = true;
		setTimeout(() => {
			copied = false;
		}, 2000);
	}

	// ─── Device status tab ────────────────────────────────────────────

	function getRunStateVariant(state: string): 'required' | 'available' | 'uninstall' | 'neutral' {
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

	function getRunStateLabel(state: string): string {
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
			return (
				(s.managedDevice?.deviceName ?? '').toLowerCase().includes(q) ||
				(s.resultMessage ?? '').toLowerCase().includes(q)
			);
		})
	);

	async function fetchStatusData(): Promise<void> {
		const id = page.params.id!;
		statusLoading = true;
		statusError = null;
		try {
			const client = getGraphClient();
			const [summary, states] = await Promise.all([
				getScriptRunSummary(client, id),
				getScriptDeviceStates(client, id)
			]);
			runSummary = summary;
			deviceStates = states;
			statusLoaded = true;
		} catch {
			statusError = 'Device status data is not available for this script.';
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
		featureName="Platform Scripts"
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
								<FileCode size={24} class="text-accent" />
							</div>
							<div>
								<h1 class="text-ink text-2xl font-bold tracking-tight">
									{script.displayName}
								</h1>
								<p class="text-ink-faint text-sm">
									{script.fileName}
								</p>
							</div>
						</div>
						<div class="flex gap-2">
							<CsvExportButton
								getCsvContent={assignmentsController.exportCsv}
								filename="{script?.displayName ?? 'script'}-assignments.csv"
								disabled={!assignmentsController.hasAssignments}
							/>
							<Button variant="primary" icon={Layers} href="/assign?scriptId={script?.id}">
								Edit in Bulk Assign
							</Button>
						</div>
					</div>

					<!-- Metadata pills -->
					<div class="mt-4 flex flex-wrap gap-2">
						<Badge variant={script.runAsAccount === 'system' ? 'info' : 'outline'}>
							Run as: {script.runAsAccount === 'system' ? 'System' : 'User'}
						</Badge>
						{#if script.runAs32Bit}
							<Badge variant="outline">32-bit</Badge>
						{/if}
						{#if script.enforceSignatureCheck}
							<Badge variant="available">Signature Check</Badge>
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
							{ id: 'script', label: 'Script Content' },
							{ id: 'assignments', label: 'Assignments' },
							{ id: 'status', label: 'Device Status' }
						]}
						active={activeTab}
						onchange={(id) => (activeTab = id)}
					/>
				</div>

				<div {...tabPanel(tabsId, activeTab)}>
					{#if activeTab === 'script'}
						<!-- Script metadata -->
						<div class="panel mb-4">
							<div class="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-4">
								<div>
									<p class="text-muted text-xs font-medium uppercase">File Name</p>
									<p class="text-ink mt-1 text-sm font-medium">{script.fileName}</p>
								</div>
								<div>
									<p class="text-muted text-xs font-medium uppercase">Run As Account</p>
									<p class="text-ink mt-1 text-sm font-medium capitalize">
										{script.runAsAccount}
									</p>
								</div>
								<div>
									<p class="text-muted text-xs font-medium uppercase">Signature Check</p>
									<p class="text-ink mt-1 text-sm font-medium">
										{script.enforceSignatureCheck ? 'Enforced' : 'Not enforced'}
									</p>
								</div>
								<div>
									<p class="text-muted text-xs font-medium uppercase">Run as 32-bit</p>
									<p class="text-ink mt-1 text-sm font-medium">
										{script.runAs32Bit ? 'Yes' : 'No'}
									</p>
								</div>
							</div>
						</div>

						<!-- Script content -->
						{#if decodedScriptContent}
							<div class="panel overflow-clip p-0">
								<div class="border-border flex items-center justify-between border-b px-4 py-2.5">
									<p class="text-muted text-xs font-medium tracking-wide uppercase">
										Script Content
									</p>
									<Button
										variant="ghost"
										size="sm"
										icon={copied ? Check : Copy}
										onclick={copyScript}
									>
										{copied ? 'Copied!' : 'Copy'}
									</Button>
								</div>
								<div class="overflow-x-auto p-4">
									<pre class="text-ink text-xs leading-relaxed"><code>{decodedScriptContent}</code
										></pre>
								</div>
							</div>
						{:else}
							<EmptyState
								icon={FileCode}
								title="No script content"
								description="The script content is not available or could not be decoded."
							/>
						{/if}
					{:else if activeTab === 'assignments'}
						<ResourceAssignmentsSection
							controller={assignmentsController}
							itemKind="script"
							emptyIcon={FileCode}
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
							<EmptyState icon={FileCode} title="Status unavailable" description={statusError}>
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
											label: 'Success',
											value: runSummary.successDeviceCount,
											color: 'bg-success'
										},
										{
											label: 'Error',
											value: runSummary.errorDeviceCount,
											color: 'bg-ember'
										}
									]}
								/>
							</div>

							{#if deviceStates.length > 0}
								<div class="mb-3">
									<SearchInput
										label="Filter script status by device name"
										placeholder="Filter by device name..."
										bind:value={statusSearch}
									/>
								</div>
								<div class="panel overflow-clip p-0">
									<div
										class="border-border bg-surface/95 text-muted sticky top-12 z-10 grid grid-cols-12 gap-2 border-b px-4 py-2 text-xs font-medium tracking-wide uppercase backdrop-blur-sm"
									>
										<div class="col-span-4">Device</div>
										<div class="col-span-3">Status</div>
										<div class="col-span-3">Last Updated</div>
										<div class="col-span-2">Error</div>
									</div>
									{#each filteredDeviceStates as state, i (`${state.id}-${i}`)}
										<DeviceStatusRow
											deviceName={state.managedDevice?.deviceName ?? 'Unknown'}
											userName=""
											statusVariant={getRunStateVariant(state.runState)}
											statusLabel={getRunStateLabel(state.runState)}
											lastReported={state.lastStateUpdateDateTime}
											errorDetail={state.resultMessage ||
												(state.errorCode !== 0 ? `Error code: ${state.errorCode}` : null)}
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
									icon={FileCode}
									title="No device run states"
									description="No device run state data is available for this script."
								/>
							{/if}
						{/if}
					{/if}
				</div>
			{/if}
		</div>
	</PermissionGuard>
</AuthGuard>
