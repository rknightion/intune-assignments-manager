// SPDX-License-Identifier: AGPL-3.0-only

import type { Handle } from '@sveltejs/kit/hooks';
import { responseHeaders } from '../response-headers';

// `_headers` does not apply to responses the function renders, so set them here too.
export const handle: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);
	for (const [name, value] of Object.entries(responseHeaders)) {
		response.headers.set(name, value);
	}
	return response;
};
