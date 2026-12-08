// SPDX-License-Identifier: AGPL-3.0-only

import { DEVICE_ACTIONS } from '#lib/utils/device-types';
import type { DeviceAction, DeviceActionInfo } from '#lib/types/device';

export function getActionInfo(action: DeviceAction): DeviceActionInfo {
	const info = DEVICE_ACTIONS.find((a) => a.action === action);
	if (!info) throw new Error(`Unknown device action: ${action}`);
	return info;
}
