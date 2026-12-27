// SPDX-License-Identifier: AGPL-3.0-only

import { KeyRound, Lock, Power, RefreshCw, RotateCcw, Trash2, UserMinus } from 'lucide-svelte';
import { DEVICE_ACTIONS } from '#lib/utils/device-types';
import type { DeviceAction, DeviceActionInfo } from '#lib/types/device';
import type { IconComponent } from '#lib/types/ui';

export const DEVICE_ACTION_ICONS: Record<DeviceAction, IconComponent> = {
	syncDevice: RefreshCw,
	rebootNow: RotateCcw,
	remoteLock: Lock,
	shutDown: Power,
	resetPasscode: KeyRound,
	retire: UserMinus,
	wipe: Trash2
};

export function getActionInfo(action: DeviceAction): DeviceActionInfo {
	const info = DEVICE_ACTIONS.find((a) => a.action === action);
	if (!info) throw new Error(`Unknown device action: ${action}`);
	return info;
}
