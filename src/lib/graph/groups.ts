// SPDX-License-Identifier: AGPL-3.0-only

import type { GraphClient } from './client';
import type { Group, GraphPagedResponse } from '#lib/types/graph';
import { groupSchema } from '#lib/types/schemas';
import { searchTerm } from './query';

// ─── API ────────────────────────────────────────────────────────────

export async function searchGroups(client: GraphClient, query: string): Promise<Group[]> {
	const params: Record<string, string> = {
		$search: `"displayName:${searchTerm(query)}"`,
		$top: '25',
		$select: 'id,displayName,description,groupTypes,membershipRule',
		$orderby: 'displayName'
	};

	const response = await client.request<GraphPagedResponse<Group>>('/groups', { params });

	return response.value.map((item) => groupSchema.parse(item) as Group);
}

/** Resolve a group display name to its ID via an exact case-insensitive match. */
export async function resolveGroupIdByName(
	client: GraphClient,
	name: string
): Promise<string | null> {
	const results = await searchGroups(client, name);
	const target = name.toLowerCase();
	const exact = results.find((group) => group.displayName.toLowerCase() === target);
	return exact?.id ?? null;
}
