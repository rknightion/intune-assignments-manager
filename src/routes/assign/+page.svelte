<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<script lang="ts">
	import { fly } from 'svelte/transition';
	import { Upload, ArrowRight } from 'lucide-svelte';
	import { page } from '$app/state';
	import AuthGuard from '#lib/components/ui/AuthGuard.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Stepper from '#lib/components/ui/Stepper.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import StepSelectItems from '#lib/components/assignments/StepSelectItems.svelte';
	import StepSelectGroups from '#lib/components/assignments/StepSelectGroups.svelte';
	import StepConfigure from '#lib/components/assignments/StepConfigure.svelte';
	import StepReview from '#lib/components/assignments/StepReview.svelte';
	import StepResults from '#lib/components/assignments/StepResults.svelte';
	import CsvImportDialog from '#lib/components/csv/CsvImportDialog.svelte';
	import { getGraphClient } from '#lib/stores/graph';
	import { toFriendlyMessage } from '#lib/graph/errors';
	import { graphIdParam } from '#lib/graph/query';

	import { notifySuccess, notifyWarning, notifyError } from '#lib/stores/notifications.svelte';
	import { executeBulkAssignment } from '#lib/graph/execute';
	import { loadImportWizard, type ValidatedImportRow } from '#lib/utils/csv-assignments';
	import {
		WIZARD_STEPS,
		createDefaultWizardState,
		type WizardState,
		type GroupTarget,
		type FilterConfig,
		type ReplaceConfig,
		type AssignmentConflict,
		type AssignmentResult,
		type BulkProgress,
		type ConflictChoice
	} from '#lib/types/wizard';
	import type { MobileApp, ConfigurationPolicy, AssignmentIntent } from '#lib/types/graph';
	import type { DeviceCompliancePolicy } from '#lib/types/compliance';
	import type { WindowsUpdateForBusinessConfiguration } from '#lib/types/updates';
	import type { DeviceHealthScript } from '#lib/types/remediation';
	import type { DeviceManagementScript } from '#lib/types/scripts';

	// ─── CSV Import ───────────────────────────────────────────────
	let importDialogOpen = $state(false);

	// ─── Confirmation Dialog ──────────────────────────────────────
	let confirmDialogOpen = $state(false);

	// ─── Wizard State ──────────────────────────────────────────────
	let wizard: WizardState = $state(createDefaultWizardState());
	let currentStepIndex = $state(0);
	let conflicts: AssignmentConflict[] = $state([]);
	let executionProgress: BulkProgress | null = $state(null);
	let executionResults: AssignmentResult[] = $state([]);
	let executing = $state(false);
	let executionError: string | null = $state(null);
	let removalCount = $state(0);
	let reviewedItems = $state.raw<typeof items | null>(null);

	// Lifted data caches (survive back-navigation; null means not yet loaded in this session)
	let cachedApps: MobileApp[] | null = $state(null);
	let cachedProfiles: ConfigurationPolicy[] | null = $state(null);
	let cachedCompliancePolicies: DeviceCompliancePolicy[] | null = $state(null);
	let cachedSecurityPolicies: ConfigurationPolicy[] | null = $state(null);
	let cachedUpdateRings: WindowsUpdateForBusinessConfiguration[] | null = $state(null);
	let cachedRemediations: DeviceHealthScript[] | null = $state(null);
	let cachedScripts: DeviceManagementScript[] | null = $state(null);

	// ─── URL Param Pre-selection ───────────────────────────────────
	const preselectedScriptId = graphIdParam(page.url.searchParams, 'scriptId');
	const preselectedRemediationId = graphIdParam(page.url.searchParams, 'remediationId');
	const preselectedAppId = graphIdParam(page.url.searchParams, 'appId');
	const preselectedProfileId = graphIdParam(page.url.searchParams, 'profileId');
	const preselectedCompliancePolicyId = graphIdParam(page.url.searchParams, 'compliancePolicyId');
	const preselectedSecurityPolicyId = graphIdParam(page.url.searchParams, 'securityPolicyId');

	let activeCategoryTab = $state(
		preselectedScriptId
			? 'scripts'
			: preselectedRemediationId
				? 'remediations'
				: preselectedAppId
					? 'apps'
					: preselectedProfileId
						? 'profiles'
						: preselectedCompliancePolicyId
							? 'compliance'
							: preselectedSecurityPolicyId
								? 'security'
								: 'apps'
	);

	// ─── Step Validation ───────────────────────────────────────────
	const canProceed = $derived.by(() => {
		switch (currentStepIndex) {
			case 0:
				return items.length > 0;
			case 1:
				return wizard.selectedGroups.length > 0;
			case 2:
				return true;
			case 3:
				return reviewReady;
			default:
				return false;
		}
	});

	const nextLabel = $derived.by(() => {
		switch (currentStepIndex) {
			case 2:
				return 'Review Changes';
			case 3:
				return 'Apply Assignments';
			default:
				return 'Next';
		}
	});

	const confirmMessage = $derived.by(() => {
		if (!wizard.replaceMode) {
			return 'This will apply the configured assignments to all selected items and groups. This action cannot be easily undone.';
		}
		if (removalCount > 0) {
			return `This will apply the configured assignments and remove ${removalCount} existing assignment${removalCount !== 1 ? 's' : ''} in the replaced categories. This action cannot be easily undone.`;
		}
		return 'This will apply the configured assignments and remove existing assignments in the replaced categories. This action cannot be easily undone.';
	});

	// Step transition direction
	let direction = $state<'forward' | 'back'>('forward');

	// ─── Navigation ────────────────────────────────────────────────
	function goNext(): void {
		if (!canProceed || currentStepIndex >= WIZARD_STEPS.length - 1) return;

		if (currentStepIndex === 3) {
			// Show confirmation dialog before applying
			confirmDialogOpen = true;
			return;
		}

		direction = 'forward';
		currentStepIndex++;
	}

	function goBack(): void {
		if (currentStepIndex > 0) {
			reviewedItems = null;
			direction = 'back';
			currentStepIndex--;
		}
	}

	function handleConfirmApply() {
		confirmDialogOpen = false;
		if (currentStepIndex === 3 && reviewReady && !executing) {
			executionResults = [];
			executeAssignments();
		}
	}

	function resetWizard(): void {
		wizard = createDefaultWizardState();
		currentStepIndex = 0;
		activeCategoryTab = 'apps';
		conflicts = [];
		executionProgress = null;
		executionResults = [];
		executing = false;
		executionError = null;
		removalCount = 0;
	}

	// ─── State Update Callbacks ────────────────────────────────────
	function updateApps(apps: MobileApp[]): void {
		wizard.selectedApps = apps;
	}

	function updateProfiles(profiles: ConfigurationPolicy[]): void {
		wizard.selectedProfiles = profiles;
	}

	function updateCompliancePolicies(policies: DeviceCompliancePolicy[]): void {
		wizard.selectedCompliancePolicies = policies;
	}

	function updateSecurityPolicies(policies: ConfigurationPolicy[]): void {
		wizard.selectedSecurityPolicies = policies;
	}

	function updateUpdateRings(rings: WindowsUpdateForBusinessConfiguration[]): void {
		wizard.selectedUpdateRings = rings;
	}

	function updateRemediations(scripts: DeviceHealthScript[]): void {
		wizard.selectedRemediations = scripts;
	}

	function updateScripts(scripts: DeviceManagementScript[]): void {
		wizard.selectedScripts = scripts;
	}

	function updateGroups(groups: GroupTarget[]): void {
		wizard.selectedGroups = groups;
	}

	function updateExclusionGroups(groups: GroupTarget[]): void {
		wizard.exclusionGroups = groups;
	}

	function updateIntent(intent: AssignmentIntent): void {
		wizard.intent = intent;
	}

	function updateFilter(config: FilterConfig | null): void {
		wizard.filterConfig = config;
	}

	function updateReplaceMode(enabled: boolean): void {
		wizard.replaceMode = enabled;
	}

	function updateReplaceConfig(config: ReplaceConfig): void {
		wizard.replaceConfig = config;
	}

	function updateConflicts(c: AssignmentConflict[]): void {
		conflicts = c;
	}

	// ─── Execution ─────────────────────────────────────────────────
	const items = $derived([
		...wizard.selectedApps.map((a) => ({
			kind: 'app' as const,
			id: a.id,
			displayName: a.displayName
		})),
		...wizard.selectedProfiles.map((p) => ({
			kind: 'profile' as const,
			id: p.id,
			displayName: p.name
		})),
		...wizard.selectedCompliancePolicies.map((p) => ({
			kind: 'compliance' as const,
			id: p.id,
			displayName: p.displayName
		})),
		...wizard.selectedSecurityPolicies.map((p) => ({
			kind: 'security' as const,
			id: p.id,
			displayName: p.name
		})),
		...wizard.selectedUpdateRings.map((r) => ({
			kind: 'updateRing' as const,
			id: r.id,
			displayName: r.displayName
		})),
		...wizard.selectedRemediations.map((r) => ({
			kind: 'remediation' as const,
			id: r.id,
			displayName: r.displayName
		})),
		...wizard.selectedScripts.map((s) => ({
			kind: 'script' as const,
			id: s.id,
			displayName: s.displayName
		}))
	]);

	const reviewReady = $derived(reviewedItems === items);

	async function executeAssignments(selection = items): Promise<void> {
		if (executing || !selection.length) return;
		reviewedItems = null;
		currentStepIndex = 4;
		executing = true;
		executionError = null;
		executionProgress = null;

		const conflictChoices: ConflictChoice[] = conflicts.map((c) => ({
			itemId: c.itemId,
			targetKey: c.targetKey,
			resolution: c.resolution
		}));

		try {
			const result = await executeBulkAssignment({
				client: getGraphClient(),
				items: selection,
				groups: wizard.selectedGroups,
				exclusionGroups: wizard.exclusionGroups,
				intent: wizard.intent,
				filter: wizard.filterConfig,
				conflicts: conflictChoices,
				replaceMode: wizard.replaceMode,
				replaceConfig: wizard.replaceConfig,
				onProgress: (p) => {
					executionProgress = p;
				}
			});
			executionResults = [
				...executionResults.filter((r) => r.status === 'success' || r.unconfirmed),
				...result.results
			];
			const successCount = executionResults.filter((r) => r.status === 'success').length;
			const errorCount = executionResults.filter(
				(r) => r.status === 'error' && !r.unconfirmed
			).length;
			const unknownCount = executionResults.length - successCount - errorCount;
			if (unknownCount) {
				notifyWarning(
					'Check assignment results',
					`${successCount} succeeded, ${errorCount} failed, ${unknownCount} unconfirmed`
				);
				return;
			}

			if (errorCount === 0) {
				notifySuccess(
					'Assignments applied',
					`${successCount} item${successCount !== 1 ? 's' : ''} assigned successfully`
				);
			} else if (successCount > 0) {
				notifyWarning('Partial success', `${successCount} succeeded, ${errorCount} failed`);
			} else {
				notifyError('Assignment failed', 'All assignments failed. Check the results for details.');
			}
		} catch (err) {
			executionError = toFriendlyMessage(err);
			notifyError('Assignment failed', executionError);
		} finally {
			executing = false;
		}
	}

	function retryFailed(): void {
		const failed = executionResults.filter((r) => r.status === 'error' && !r.unconfirmed);
		executeAssignments(
			executionResults.length
				? items.filter((item) =>
						failed.some((r) => r.itemId === item.id && r.itemKind === item.kind)
					)
				: items
		);
	}

	// ─── CSV Import Handler ───────────────────────────────────────
	async function handleImport(rows: ValidatedImportRow[]): Promise<void> {
		importDialogOpen = false;
		const client = getGraphClient();

		try {
			const imported = await loadImportWizard(client, rows);
			if (executing) return;
			wizard = imported;
			reviewedItems = null;

			currentStepIndex = 3;
			notifySuccess(
				'CSV imported',
				`Loaded ${rows.length} assignment${rows.length !== 1 ? 's' : ''} — review before applying.`
			);
		} catch (err) {
			notifyError('Import failed', toFriendlyMessage(err));
		}
	}
</script>

<AuthGuard>
	<div class="animate-fade-in-up">
		<div class="mb-6 flex items-start justify-between">
			<PageHeader
				title="Bulk Assign"
				description="Assign multiple apps and profiles to groups simultaneously."
			/>
			<Button
				variant="secondary"
				disabled={executing}
				icon={Upload}
				onclick={() => (importDialogOpen = true)}
			>
				Import CSV
			</Button>
		</div>

		<CsvImportDialog
			open={importDialogOpen}
			onClose={() => (importDialogOpen = false)}
			onImport={handleImport}
		/>

		<ConfirmDialog
			open={confirmDialogOpen}
			title="Apply Assignments"
			message={confirmMessage}
			confirmLabel="Apply Assignments"
			onConfirm={handleConfirmApply}
			onCancel={() => (confirmDialogOpen = false)}
		/>

		{#if currentStepIndex < 4}
			<div class="mb-6">
				<Stepper steps={WIZARD_STEPS} {currentStepIndex} />
			</div>
		{/if}

		<!-- Step content with direction-aware transition -->
		{#key currentStepIndex}
			<div class="panel mb-6" in:fly={{ x: direction === 'forward' ? 30 : -30, duration: 200 }}>
				{#if currentStepIndex === 0}
					<StepSelectItems
						activeTab={activeCategoryTab}
						onTabChange={(tab) => (activeCategoryTab = tab)}
						selectedApps={wizard.selectedApps}
						selectedProfiles={wizard.selectedProfiles}
						selectedCompliancePolicies={wizard.selectedCompliancePolicies}
						selectedSecurityPolicies={wizard.selectedSecurityPolicies}
						selectedUpdateRings={wizard.selectedUpdateRings}
						selectedRemediations={wizard.selectedRemediations}
						selectedScripts={wizard.selectedScripts}
						{preselectedRemediationId}
						{preselectedScriptId}
						{preselectedAppId}
						{preselectedProfileId}
						{preselectedCompliancePolicyId}
						{preselectedSecurityPolicyId}
						apps={cachedApps}
						profiles={cachedProfiles}
						compliancePolicies={cachedCompliancePolicies}
						securityPolicies={cachedSecurityPolicies}
						updateRings={cachedUpdateRings}
						remediations={cachedRemediations}
						scripts={cachedScripts}
						onUpdateApps={updateApps}
						onUpdateProfiles={updateProfiles}
						onUpdateCompliancePolicies={updateCompliancePolicies}
						onUpdateSecurityPolicies={updateSecurityPolicies}
						onUpdateUpdateRings={updateUpdateRings}
						onUpdateRemediations={updateRemediations}
						onUpdateScripts={updateScripts}
						onAppsLoaded={(apps) => (cachedApps = apps)}
						onProfilesLoaded={(profiles) => (cachedProfiles = profiles)}
						onCompliancePoliciesLoaded={(policies) => (cachedCompliancePolicies = policies)}
						onSecurityPoliciesLoaded={(policies) => (cachedSecurityPolicies = policies)}
						onUpdateRingsLoaded={(rings) => (cachedUpdateRings = rings)}
						onRemediationsLoaded={(scripts) => (cachedRemediations = scripts)}
						onScriptsLoaded={(scripts) => (cachedScripts = scripts)}
					/>
				{:else if currentStepIndex === 1}
					<StepSelectGroups
						selectedGroups={wizard.selectedGroups}
						exclusionGroups={wizard.exclusionGroups}
						onUpdateGroups={updateGroups}
						onUpdateExclusionGroups={updateExclusionGroups}
					/>
				{:else if currentStepIndex === 2}
					<StepConfigure
						{items}
						intent={wizard.intent}
						filterConfig={wizard.filterConfig}
						selectedGroups={wizard.selectedGroups}
						onUpdateIntent={updateIntent}
						onUpdateFilter={updateFilter}
						replaceMode={wizard.replaceMode}
						replaceConfig={wizard.replaceConfig}
						onUpdateReplaceMode={updateReplaceMode}
						onUpdateReplaceConfig={updateReplaceConfig}
					/>
				{:else if currentStepIndex === 3}
					{#key items}
						<StepReview
							{items}
							onReady={() => (reviewedItems = items)}
							{wizard}
							{conflicts}
							onUpdateConflicts={updateConflicts}
							onRemovalCount={(count) => (removalCount = count)}
						/>
					{/key}
				{:else if currentStepIndex === 4}
					<StepResults
						progress={executionProgress}
						results={executionResults}
						{executing}
						{executionError}
						onRetry={retryFailed}
						onReset={resetWizard}
					/>
				{/if}
			</div>
		{/key}

		{#if currentStepIndex < 4}
			<div class="border-border mt-6 flex items-center justify-between border-t pt-4">
				<Button variant="ghost" onclick={goBack} disabled={currentStepIndex === 0}>Back</Button>

				<div class="flex items-center gap-3">
					{#if items.length > 0 && currentStepIndex === 0}
						<span class="text-muted text-xs">
							{items.length} item{items.length !== 1 ? 's' : ''} selected
						</span>
					{/if}
					<Button
						variant="primary"
						onclick={goNext}
						disabled={!canProceed}
						iconRight={currentStepIndex === 3 ? undefined : ArrowRight}
					>
						{nextLabel}
					</Button>
				</div>
			</div>
		{/if}
	</div>
</AuthGuard>
