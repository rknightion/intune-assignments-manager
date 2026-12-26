// SPDX-License-Identifier: AGPL-3.0-only

import type { GraphClient } from '#lib/graph/client';
import type { AssignmentFilter } from '#lib/types/graph';
import { listAssignmentFilters } from '#lib/graph/filters';

let filters: AssignmentFilter[] | null = null;
let filterMap: Map<string, AssignmentFilter> | null = null;
let inFlight: Promise<AssignmentFilter[]> | null = null;
let generation = 0;

export async function ensureFiltersLoaded(client: GraphClient): Promise<AssignmentFilter[]> {
	if (filters !== null) return filters;
	if (inFlight !== null) return inFlight;

	const current = generation;
	const load = listAssignmentFilters(client)
		.then((loaded) => {
			if (generation === current) {
				filters = loaded;
				filterMap = new Map(loaded.map((f) => [f.id, f]));
			}
			return loaded;
		})
		.finally(() => {
			if (generation === current) inFlight = null;
		});

	inFlight = load;
	return load;
}

export function getFilterById(filterId: string): AssignmentFilter | null {
	return filterMap?.get(filterId) ?? null;
}

export function clearFilterCache(): void {
	generation++;
	filters = null;
	filterMap = null;
	inFlight = null;
}
