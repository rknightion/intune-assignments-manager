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
	import ResourceAssignmentsSection from '#lib/components/assignments/ResourceAssignmentsSection.svelte';
	import CsvExportButton from '#lib/components/csv/CsvExportButton.svelte';
	import { Layers, Swords, Monitor } from 'lucide-svelte';
	import { getGraphClient } from '#lib/stores/graph';
	import { createResourceAssignmentsController } from '#lib/stores/resource-assignments.svelte';
	import {
		getConfigPolicy,
		getConfigAssignments,
		assignConfigPolicy,
		getSecurityPolicySettings
	} from '#lib/graph/security';
	import { toFriendlyMessage } from '#lib/graph/errors';
	import { getSecurityCategoryInfo } from '#lib/utils/security-types';
	import { getPlatformLabel } from '#lib/utils/profile-types';
	import type { ConfigurationPolicy, ConfigurationPolicyAssignment } from '#lib/types/graph';
	import type { PolicySettingInstance } from '#lib/types/security';

	const assignmentsController = createResourceAssignmentsController<
		ConfigurationPolicy,
		ConfigurationPolicyAssignment
	>({
		fetchResource: getConfigPolicy,
		fetchAssignments: getConfigAssignments,
		saveAssignments: assignConfigPolicy,
		getResourceId: (item) => item.id,
		buildAssignment: (existing, target) => ({
			id: existing?.id ?? '',
			intent: null,
			target
		}),
		csv: {
			itemType: 'security',
			getItemName: (item) => item.name,
			getItemId: (item) => item.id
		}
	});

	// Tab state
	const tabsId = $props.id();
	let activeTab = $state('assignments');

	// Settings tab state
	let settings = $state<PolicySettingInstance[]>([]);
	let settingsLoading = $state(false);
	let settingsError = $state<string | null>(null);
	let settingsLoaded = $state(false);

	const policy = $derived(assignmentsController.resource);
	const categoryInfo = $derived(
		policy ? getSecurityCategoryInfo(policy.templateReference?.templateFamily ?? '') : undefined
	);
	const hasAssignments = $derived(assignmentsController.hasAssignments);

	$effect(() => {
		const id = page.params.id!;
		untrack(() => {
			void assignmentsController.load(id);
		});
	});

	// ─── Settings tab ─────────────────────────────────────────────────

	function formatSettingName(definitionId: string): string {
		// Extract the last segment after the last underscore or dot
		const lastPart = definitionId.split('_').pop() ?? definitionId;
		// Convert camelCase to spaces and capitalize
		return lastPart
			.replace(/([a-z])([A-Z])/g, '$1 $2')
			.replace(/[._]/g, ' ')
			.replace(/^\w/, (c) => c.toUpperCase());
	}

	function extractSettingValue(instance: PolicySettingInstance['settingInstance']): string {
		const type = instance['@odata.type'];

		if (type.includes('choiceSettingInstance')) {
			const choice = instance['choiceSettingValue'] as
				{ value?: string; children?: unknown[] } | undefined;
			if (choice?.value) {
				const lastPart = choice.value.split('_').pop() ?? choice.value;
				return lastPart.replace(/([a-z])([A-Z])/g, '$1 $2');
			}
		}

		if (type.includes('simpleSettingInstance')) {
			const simple = instance['simpleSettingValue'] as
				{ value?: string | number | boolean } | undefined;
			if (simple?.value !== undefined) {
				return String(simple.value);
			}
		}

		if (type.includes('groupSettingCollectionInstance')) {
			const collection = instance['groupSettingCollectionValue'] as unknown[] | undefined;
			if (collection) {
				return `${collection.length} setting group(s)`;
			}
		}

		if (type.includes('simpleSettingCollectionInstance')) {
			const collection = instance['simpleSettingCollectionValue'] as unknown[] | undefined;
			if (collection) {
				return `${collection.length} value(s)`;
			}
		}

		return 'Configured';
	}

	async function fetchSettings(): Promise<void> {
		const id = page.params.id!;
		settingsLoading = true;
		settingsError = null;
		try {
			const client = getGraphClient();
			settings = await getSecurityPolicySettings(client, id);
			settingsLoaded = true;
		} catch (err) {
			settingsError = toFriendlyMessage(err);
		} finally {
			settingsLoading = false;
		}
	}

	$effect(() => {
		if (activeTab === 'settings' && !settingsLoaded && !settingsLoading && !settingsError) {
			untrack(fetchSettings);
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
			{const CatIcon = $derived(categoryInfo?.icon ?? Swords)}

			<!-- Info panel -->
			<div class="panel-raised mb-6">
				<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
					<div class="flex items-center gap-4">
						<div
							class="bg-accent-light flex h-12 w-12 shrink-0 items-center justify-center rounded-xl"
						>
							<CatIcon size={24} class="text-accent" />
						</div>
						<div>
							<h1 class="text-ink text-2xl font-bold tracking-tight">
								{policy.name}
							</h1>
							<p class="text-ink-faint text-sm">
								{categoryInfo?.label ?? 'Endpoint Security'}
							</p>
						</div>
					</div>
					<div class="flex gap-2">
						<CsvExportButton
							getCsvContent={assignmentsController.exportCsv}
							filename="{policy?.name ?? 'security-policy'}-assignments.csv"
							disabled={!assignmentsController.hasAssignments}
						/>
						<Button variant="primary" icon={Layers} href="/assign?securityPolicyId={policy?.id}">
							Edit in Bulk Assign
						</Button>
					</div>
				</div>

				<!-- Metadata pills -->
				<div class="mt-4 flex flex-wrap gap-2">
					{#if categoryInfo}
						<Badge variant="info">{categoryInfo.label}</Badge>
					{/if}
					<Badge variant="outline">{getPlatformLabel(policy.platforms)}</Badge>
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
						{ id: 'settings', label: 'Settings' },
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
						itemKind="profile"
						emptyIcon={Swords}
					/>
				{:else if activeTab === 'settings'}
					{#if settingsLoading}
						<div class="space-y-4">
							{#each Array(6) as _, i (i)}
								<Skeleton height="3rem" rounded="lg" />
							{/each}
						</div>
					{:else if settingsError}
						<ErrorState message={settingsError} onretry={fetchSettings} />
					{:else if settings.length === 0}
						<EmptyState
							icon={Swords}
							title="No settings"
							description="This policy has no configured settings."
						/>
					{:else}
						<div class="panel overflow-clip p-0">
							<div
								class="border-border bg-surface/95 text-muted sticky top-12 z-10 grid grid-cols-12 gap-2 border-b px-4 py-2 text-xs font-medium tracking-wide uppercase backdrop-blur-sm"
							>
								<div class="col-span-7">Setting</div>
								<div class="col-span-5">Value</div>
							</div>
							{#each settings as setting, i (`${setting.id}-${i}`)}
								<div
									class="border-border grid grid-cols-12 gap-2 border-b px-4 py-3 last:border-b-0"
								>
									<div class="col-span-7">
										<p class="text-ink text-sm font-medium">
											{formatSettingName(setting.settingInstance.settingDefinitionId)}
										</p>
										<p class="text-muted truncate text-xs">
											{setting.settingInstance.settingDefinitionId}
										</p>
									</div>
									<div class="col-span-5">
										<p class="text-ink text-sm">
											{extractSettingValue(setting.settingInstance)}
										</p>
									</div>
								</div>
							{/each}
						</div>
					{/if}
				{:else if activeTab === 'status'}
					<EmptyState
						icon={Monitor}
						title="Status unavailable"
						description="Device status reporting is not available for endpoint security policies managed through the Settings Catalog."
					/>
				{/if}
			</div>
		{/if}
	</div>
</AuthGuard>
