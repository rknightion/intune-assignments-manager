// SPDX-License-Identifier: AGPL-3.0-only

import { z } from 'zod';

// ─── Device Configuration Status Schemas ────────────────────────────

export const deviceConfigurationDeviceStatusSchema = z.looseObject({
	id: z.string(),
	deviceDisplayName: z.string(),
	userName: z.string().nullable().optional(),
	status: z.enum([
		'unknown',
		'notApplicable',
		'compliant',
		'remediated',
		'nonCompliant',
		'error',
		'conflict',
		'notAssigned'
	]),
	lastReportedDateTime: z.string().nullable().optional(),
	userPrincipalName: z.string().nullable().optional()
});

export const deviceConfigurationDeviceOverviewSchema = z.looseObject({
	pendingCount: z.number(),
	notApplicableCount: z.number(),
	successCount: z.number(),
	errorCount: z.number(),
	failedCount: z.number(),
	lastUpdateDateTime: z.string().nullable().optional(),
	configurationVersion: z.number().optional()
});

// ─── Compliance Policy Status Schemas ───────────────────────────────

export const deviceComplianceDeviceStatusSchema = z.looseObject({
	id: z.string(),
	deviceDisplayName: z.string(),
	userName: z.string().nullable().optional(),
	deviceModel: z.string().nullable().optional(),
	platform: z.string().nullable().optional(),
	status: z.string(),
	lastReportedDateTime: z.string().nullable().optional(),
	userPrincipalName: z.string().nullable().optional(),
	complianceGracePeriodExpirationDateTime: z.string().nullable().optional()
});
