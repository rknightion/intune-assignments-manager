// SPDX-License-Identifier: AGPL-3.0-only

import { error } from '@sveltejs/kit';
import { isGraphId } from '#lib/graph/query';
import type { LayoutLoad } from './$types';

// Every `[id]` route names a Graph object and builds request paths from it.
export const load: LayoutLoad = ({ params }) => {
	const { id } = params as { id?: string };
	if (id !== undefined && !isGraphId(id)) error(404, 'Not found');
};
