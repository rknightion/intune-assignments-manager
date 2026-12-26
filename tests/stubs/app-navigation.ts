// SPDX-License-Identifier: AGPL-3.0-only

import { vi } from 'vitest';

export const onNavigate = () => {};

export const goto = vi.fn(async () => {
	throw new Error('Unexpected navigation from a mounted route');
});
