// SPDX-License-Identifier: AGPL-3.0-only

// Helpers for the values and links that go into Microsoft Graph requests.

import { GraphApiError } from './errors';

const GRAPH_ORIGIN = 'https://graph.microsoft.com';

/** Escape a value for use inside a single-quoted OData string literal. */
export function odataString(value: string): string {
	return value.replace(/'/g, "''");
}

/** Escape a value for use inside a double-quoted `$search` clause. */
export function searchTerm(value: string): string {
	return value.replace(/["\\]/g, '\\$&');
}

export function isoDate(value: string): string {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
		throw new Error(`Invalid date "${value}": expected YYYY-MM-DD`);
	}
	return value;
}

/** Whether a value can stand as one path segment naming a Graph object. */
export function isGraphId(value: string): boolean {
	return /^[A-Za-z0-9_-]+$/.test(value);
}

/** A query parameter that names a Graph object, or null when it is absent or malformed. */
export function graphIdParam(params: Pick<URLSearchParams, 'get'>, name: string): string | null {
	const value = params.get(name);
	return value && isGraphId(value) ? value : null;
}

/** Access tokens are only sent to Microsoft Graph, so reject any other link. */
export function assertGraphUrl(link: string): void {
	if (new URL(link).origin !== GRAPH_ORIGIN) {
		throw new GraphApiError({
			message: 'Refusing a page link that does not point to Microsoft Graph',
			status: 0,
			code: 'InvalidPageLink'
		});
	}
}
