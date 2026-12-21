// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
import { graphIdParam } from '#lib/graph/query';
import { load } from '../../src/routes/+layout';

const run = (id?: string) => load({ params: { id } } as unknown as Parameters<typeof load>[0]);

describe('identifiers from the address bar', () => {
	it('accepts object IDs and routes without one', () => {
		expect(() => run('00000000-0000-4000-8000-000000000001')).not.toThrow();
		expect(() => run(undefined)).not.toThrow();
	});

	it('shows not found for an id that is not a single path segment', () => {
		for (const id of ['..', 'a/b', 'a?$expand=x', "a'b"]) {
			expect(() => run(id)).toThrow(expect.objectContaining({ status: 404 }));
		}
	});

	it('ignores a malformed preselection parameter', () => {
		const params = new URLSearchParams('appId=abc-1&profileId=../x');
		expect(graphIdParam(params, 'appId')).toBe('abc-1');
		expect(graphIdParam(params, 'profileId')).toBeNull();
		expect(graphIdParam(params, 'other')).toBeNull();
	});
});
