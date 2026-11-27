import { DawnProError } from './errors';

export const DAWN_PRO_VID = 0x2fc6;
export const DAWN_PRO_PID = 0xf06a;

export const USB_REQUEST_OUT = 0xa0;
export const USB_REQUEST_IN = 0xa1;
export const USB_W_VALUE = 0x0000;
export const USB_W_INDEX = 0x09a0;
export const USB_DATA_LENGTH = 7;

export const DEFAULT_TRANSFER_DELAY_MS = 100;

export const VOLUME_MIN = 0;
export const VOLUME_MAX = 60;

export const VOLUME_TABLE: readonly number[] = [
  0xff, 0xc8, 0xb4, 0xaa, 0xa0, 0x96, 0x8c, 0x82, 0x7a, 0x74,
  0x6e, 0x6a, 0x66, 0x62, 0x5e, 0x5a, 0x58, 0x56, 0x54, 0x52,
  0x50, 0x4e, 0x4c, 0x4a, 0x48, 0x46, 0x44, 0x42, 0x40, 0x3e,
  0x3c, 0x3a, 0x38, 0x36, 0x34, 0x32, 0x30, 0x2e, 0x2c, 0x2a,
  0x28, 0x26, 0x24, 0x22, 0x20, 0x1e, 0x1c, 0x1a, 0x18, 0x16,
  0x14, 0x12, 0x10, 0x0e, 0x0c, 0x0a, 0x08, 0x06, 0x04, 0x02,
  0x00,
];

export const CMD_READ_SETTINGS = [0xc0, 0xa5, 0xa3] as const;
export const CMD_READ_VOLUME = [0xc0, 0xa5, 0xa2] as const;
export const CMD_SET_FILTER = 0x01;
export const CMD_SET_GAIN = 0x02;
export const CMD_SET_VOLUME = 0x04;
export const CMD_SET_LED = 0x06;

export const FILTER_OPTIONS = [
  'Fast Roll-Off Low Latency',
  'Fast Roll-Off Phase Compensated',
  'Slow Roll-Off Low Latency',
  'Slow Roll-Off Phase Compensated',
  'Non-Oversampling',
] as const;

export type FilterMode = (typeof FILTER_OPTIONS)[number];

export const GAIN_OPTIONS = ['Low', 'High'] as const;

export type GainMode = (typeof GAIN_OPTIONS)[number];

export const LED_OPTIONS = ['On', 'Temporarily Off', 'Off'] as const;

export type LedMode = (typeof LED_OPTIONS)[number];

export type DawnProState = {
  volume: number;
  gain: GainMode;
  filter: FilterMode;
  led: LedMode;
};

function enumToByte<T extends string>(options: readonly T[], value: T, label: string): number {
  const index = options.indexOf(value);
  if (index === -1) {
    throw new DawnProError('invalid_response', `Unsupported ${label} value: ${value}`);
  }
  return index;
}

function byteToEnum<T extends string>(options: readonly T[], raw: number, label: string): T {
  if (!Number.isInteger(raw) || raw < 0 || raw >= options.length) {
    throw new DawnProError('invalid_response', `Unknown ${label} byte: 0x${raw.toString(16)}`);
  }
  return options[raw];
}

/**
 * Converts a 0..60 user volume step into the corresponding Dawn Pro hardware byte.
 */
export function volumeToByte(level: number): number {
  if (!Number.isFinite(level)) {
    return VOLUME_TABLE[VOLUME_MIN];
  }
  const clamped = Math.min(VOLUME_MAX, Math.max(VOLUME_MIN, Math.round(level)));
  return VOLUME_TABLE[clamped];
}

/**
 * Converts a raw Dawn Pro volume byte back into a 0..60 step (defaults to 0 if unrecognized).
 */
export function byteToVolume(raw: number): number {
  const index = VOLUME_TABLE.indexOf(raw);
  return index >= 0 ? index : VOLUME_MIN;
}

export function filterToByte(filter: FilterMode): number {
  return enumToByte(FILTER_OPTIONS, filter, 'filter');
}

export function byteToFilter(raw: number): FilterMode {
  return byteToEnum(FILTER_OPTIONS, raw, 'filter');
}

export function gainToByte(gain: GainMode): number {
  return enumToByte(GAIN_OPTIONS, gain, 'gain');
}

export function byteToGain(raw: number): GainMode {
  return byteToEnum(GAIN_OPTIONS, raw, 'gain');
}

export function ledToByte(led: LedMode): number {
  return enumToByte(LED_OPTIONS, led, 'LED');
}

export function byteToLed(raw: number): LedMode {
  return byteToEnum(LED_OPTIONS, raw, 'LED');
}

/**
 * Decodes the 7-byte settings response (`0xA3`) into Filter, Gain, and LED modes.
 */
export function decodeSettingsResponse(bytes: Uint8Array): {
  filter: FilterMode;
  gain: GainMode;
  led: LedMode;
} {
  if (bytes.length < USB_DATA_LENGTH) {
    throw new DawnProError(
      'invalid_response',
      `Expected ${USB_DATA_LENGTH}-byte settings response, received ${bytes.length} bytes.`
    );
  }
  return {
    filter: byteToFilter(bytes[3]),
    gain: byteToGain(bytes[4]),
    led: byteToLed(bytes[5]),
  };
}

/**
 * Decodes the 7-byte volume response (`0xA2`) into a 0..60 volume step.
 */
export function decodeVolumeResponse(bytes: Uint8Array): number {
  if (bytes.length < USB_DATA_LENGTH) {
    throw new DawnProError(
      'invalid_response',
      `Expected ${USB_DATA_LENGTH}-byte volume response, received ${bytes.length} bytes.`
    );
  }
  return byteToVolume(bytes[4]);
}
