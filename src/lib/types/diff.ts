// SPDX-License-Identifier: AGPL-3.0-only

import type { AssignableItem } from './wizard';

/** Resource names shown throughout the assignment wizard. */
export const itemLabels: Record<AssignableItem['kind'], string> = {
	app: 'App',
	profile: 'Profile',
	compliance: 'Compliance policy',
	security: 'Security policy',
	updateRing: 'Update ring',
	remediation: 'Remediation',
	script: 'Script'
};

export type DiffStatus = 'added' | 'removed' | 'changed' | 'unchanged';

export interface DiffEntry {
	status: DiffStatus;
	targetKey: string;
	targetDisplayName: string;
	isExclusion: boolean;
	currentIntent: string | null;
	currentFilterName: string | null;
	currentFilterMode: string | null;
	newIntent: string | null;
	newFilterName: string | null;
	newFilterMode: string | null;
}

export interface ItemDiff {
	itemId: string;
	itemName: string;
	itemType: AssignableItem['kind'];
	entries: DiffEntry[];
}

export interface AssignmentDiffResult {
	items: ItemDiff[];
	summary: {
		added: number;
		removed: number;
		changed: number;
		unchanged: number;
	};
}
