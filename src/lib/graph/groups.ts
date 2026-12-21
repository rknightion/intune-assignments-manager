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
