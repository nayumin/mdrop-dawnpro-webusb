import { describe, expect, it } from 'vitest';
import {
  DAWN_PRO_PID,
  DAWN_PRO_VID,
  VOLUME_TABLE,
  byteToFilter,
  byteToGain,
  byteToLed,
  byteToVolume,
  decodeSettingsResponse,
  decodeVolumeResponse,
  filterToByte,
  gainToByte,
  ledToByte,
  volumeToByte,
} from './constants';
import { DawnProError, classifyWebUsbError } from './errors';

describe('protocol constants and codecs', () => {
  it('defines exact Dawn Pro VID/PID and 61-entry volume table', () => {
    expect(DAWN_PRO_VID).toBe(0x2fc6);
    expect(DAWN_PRO_PID).toBe(0xf06a);
    expect(VOLUME_TABLE).toHaveLength(61);
    expect(VOLUME_TABLE[0]).toBe(0xff);
    expect(VOLUME_TABLE[24]).toBe(0x48);
    expect(VOLUME_TABLE[60]).toBe(0x00);
  });

  it('round-trips all 61 volume steps and clamps out-of-range inputs', () => {
    for (let level = 0; level <= 60; level++) {
      expect(byteToVolume(volumeToByte(level))).toBe(level);
    }
    expect(volumeToByte(-5)).toBe(0xff);
    expect(volumeToByte(99)).toBe(0x00);
    expect(byteToVolume(0x99)).toBe(0);
  });

  it('decodes live spike responses verbatim', () => {
    const settings = decodeSettingsResponse(
      new Uint8Array([0xa0, 0xa5, 0xa3, 0x03, 0x01, 0x02, 0x00])
    );
    expect(settings).toEqual({
      filter: 'Slow Roll-Off Phase Compensated',
      gain: 'High',
      led: 'Off',
    });
    expect(
      decodeVolumeResponse(
        new Uint8Array([0xa0, 0xa5, 0xa2, 0x00, 0x48, 0x00, 0x00])
      )
    ).toBe(24);
  });

  it('throws invalid_response for truncated responses or unknown enum bytes', () => {
    expect(() => decodeSettingsResponse(new Uint8Array([0xa0, 0xa5]))).toThrow(DawnProError);
    expect(() => byteToFilter(9)).toThrow(DawnProError);
    expect(() => byteToGain(2)).toThrow(DawnProError);
    expect(() => byteToLed(5)).toThrow(DawnProError);
  });

  it('encodes filter, gain, and LED modes accurately', () => {
    expect(filterToByte('Fast Roll-Off Low Latency')).toBe(0);
    expect(filterToByte('Non-Oversampling')).toBe(4);
    expect(gainToByte('Low')).toBe(0);
    expect(gainToByte('High')).toBe(1);
    expect(ledToByte('On')).toBe(0);
    expect(ledToByte('Temporarily Off')).toBe(1);
    expect(ledToByte('Off')).toBe(2);
  });
});

describe('classifyWebUsbError', () => {
  it('classifies picker cancel as no_device_selected', () => {
    const err = new DOMException('No device selected.', 'NotFoundError');
    expect(classifyWebUsbError(err, 'request', true).code).toBe('no_device_selected');
  });

  it('classifies Windows transfer NetworkError as windows_driver_required', () => {
    const err = new DOMException('A transfer error has occurred.', 'NetworkError');
    expect(classifyWebUsbError(err, 'transfer', true).code).toBe('windows_driver_required');
  });

  it('classifies non-Windows transfer NetworkError as transfer_failed', () => {
    const err = new DOMException('A transfer error has occurred.', 'NetworkError');
    expect(classifyWebUsbError(err, 'transfer', false).code).toBe('transfer_failed');
  });

  it('classifies disconnected device errors as disconnected', () => {
    const err = new DOMException('The device was disconnected.', 'NetworkError');
    expect(classifyWebUsbError(err, 'transfer', true).code).toBe('disconnected');
  });
});
