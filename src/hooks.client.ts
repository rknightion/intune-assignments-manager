// SPDX-License-Identifier: AGPL-3.0-only

import { z } from 'zod';

// Zod otherwise probes for `new Function`, which the content security policy blocks and reports.
// This has to run before any schema module is loaded.
z.config({ jitless: true });
