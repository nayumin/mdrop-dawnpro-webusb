import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useDawnPro } from './useDawnPro';
import { MockDawnProTransport } from '../protocol/transport';
import { DawnProError } from '../protocol/errors';
import { DAWN_PRO_PID, DAWN_PRO_VID } from '../protocol/constants';

function createFakeUsb(initialDevices: USBDevice[] = []) {
  const listeners = new Map<string, Set<(e: USBConnectionEvent) => void>>();
  return {
    getDevices: vi.fn(async () => initialDevices),
    requestDevice: vi.fn(async () => initialDevices[0]),
    addEventListener: vi.fn((type: string, cb: (e: USBConnectionEvent) => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(cb);
    }),
    removeEventListener: vi.fn((type: string, cb: (e: USBConnectionEvent) => void) => {
      listeners.get(type)?.delete(cb);
    }),
    emit(type: string, device: USBDevice) {
      listeners.get(type)?.forEach((cb) => cb({ device } as USBConnectionEvent));
    },
  };
}

describe('useDawnPro', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('reports unsupported status when WebUSB is unavailable', () => {
    const { result } = renderHook(() => useDawnPro({ usb: undefined }));
    expect(result.current.status).toBe('unsupported');
  });

  it('auto-reconnects previously paired Dawn Pro and reacts to physical unplug', async () => {
    const fakeDevice = {
      vendorId: DAWN_PRO_VID,
      productId: DAWN_PRO_PID,
      productName: 'MOONDROP Dawn Pro',
    } as USBDevice;
    const usb = createFakeUsb([fakeDevice]);
    const mock = new MockDawnProTransport({
      volume: 24,
      gain: 'High',
      led: 'Off',
      filter: 'Slow Roll-Off Phase Compensated',
    });

    const { result } = renderHook(() =>
      useDawnPro({ usb: usb as unknown as USB, createTransport: () => mock, delayMs: 0 })
    );

    await waitFor(() => expect(result.current.status).toBe('connected'));
    expect(result.current.state?.volume).toBe(24);
    expect(result.current.deviceName).toBe('MOONDROP Dawn Pro');

    act(() => usb.emit('disconnect', fakeDevice));
    expect(result.current.status).toBe('disconnected');
    expect(result.current.isBusy).toBe(false);
    expect(result.current.state).toBeNull();
  });

  it('silently stays disconnected when user cancels requestDevice picker', async () => {
    const usb = createFakeUsb([]);
    usb.requestDevice.mockRejectedValueOnce(new DOMException('No device selected.', 'NotFoundError'));

    const { result } = renderHook(() => useDawnPro({ usb: usb as unknown as USB, delayMs: 0 }));
    await act(async () => {
      await result.current.connect();
    });
    expect(usb.requestDevice).toHaveBeenCalledWith({
      filters: [{ vendorId: DAWN_PRO_VID, productId: DAWN_PRO_PID }],
    });
    expect(result.current.status).toBe('disconnected');
    expect(result.current.error).toBeNull();
    expect(result.current.showSetupHelp).toBe(false);
  });

  it('auto-opens setup help when windows_driver_required occurs and allows clean retry', async () => {
    const fakeDevice = {
      vendorId: DAWN_PRO_VID,
      productId: DAWN_PRO_PID,
      productName: 'MOONDROP Dawn Pro',
    } as USBDevice;
    const usb = createFakeUsb([]);
    usb.requestDevice.mockResolvedValue(fakeDevice);
    const mock = new MockDawnProTransport();
    mock.injectError(new DawnProError('windows_driver_required', 'WinUSB required on MI_02'));

    const { result } = renderHook(() =>
      useDawnPro({ usb: usb as unknown as USB, createTransport: () => mock, delayMs: 0 })
    );
    await act(async () => {
      await result.current.connect();
    });
    expect(result.current.status).toBe('disconnected');
    expect(result.current.error?.code).toBe('windows_driver_required');
    expect(result.current.showSetupHelp).toBe(true);

    // Clear injected error (user replaced MI_02 driver with WinUSB) and retry
    mock.injectError(null);
    await act(async () => {
      await result.current.connect();
    });
    expect(result.current.status).toBe('connected');
    expect(result.current.error).toBeNull();
    expect(result.current.showSetupHelp).toBe(false);
  });

  it('updates displayed volume when switching gain changes hardware volume', async () => {
    const fakeDevice = {
      vendorId: DAWN_PRO_VID,
      productId: DAWN_PRO_PID,
      productName: 'MOONDROP Dawn Pro',
    } as USBDevice;
    const usb = createFakeUsb([fakeDevice]);
    const mock = new MockDawnProTransport({ gain: 'Low', volume: 30, volumeOnGainChange: 18 });

    const { result } = renderHook(() =>
      useDawnPro({ usb: usb as unknown as USB, createTransport: () => mock, delayMs: 0 })
    );
    await waitFor(() => expect(result.current.status).toBe('connected'));

    await act(async () => {
      await result.current.setGain('High');
    });
    expect(result.current.state?.gain).toBe('High');
    expect(result.current.state?.volume).toBe(18);
  });

  it('handles physical unplug mid-transfer and allows reconnecting on replug', async () => {
    const fakeDevice = {
      vendorId: DAWN_PRO_VID,
      productId: DAWN_PRO_PID,
      productName: 'MOONDROP Dawn Pro',
    } as USBDevice;
    const usb = createFakeUsb([fakeDevice]);
    const mock = new MockDawnProTransport({ volume: 22 });

    const { result } = renderHook(() =>
      useDawnPro({ usb: usb as unknown as USB, createTransport: () => mock, delayMs: 0 })
    );
    await waitFor(() => expect(result.current.status).toBe('connected'));

    mock.injectError(new DawnProError('disconnected', 'The Dawn Pro was disconnected.'));
    await act(async () => {
      await result.current.setFilter('Non-Oversampling');
    });

    expect(result.current.status).toBe('disconnected');
    expect(result.current.isBusy).toBe(false);
    expect(result.current.state).toBeNull();

    // Replug device after error clears
    mock.injectError(null);
    act(() => usb.emit('connect', fakeDevice));
    await waitFor(() => expect(result.current.status).toBe('connected'));
    expect(result.current.state?.volume).toBe(22);
  });

  it('supports volume, filter, LED updates, sync, and presets persistence', async () => {
    const fakeDevice = {
      vendorId: DAWN_PRO_VID,
      productId: DAWN_PRO_PID,
      productName: 'MOONDROP Dawn Pro',
    } as USBDevice;
    const usb = createFakeUsb([fakeDevice]);
    const mock = new MockDawnProTransport({
      volume: 15,
      gain: 'Low',
      filter: 'Fast Roll-Off Low Latency',
      led: 'On',
    });

    const { result } = renderHook(() =>
      useDawnPro({ usb: usb as unknown as USB, createTransport: () => mock, delayMs: 0 })
    );
    await waitFor(() => expect(result.current.status).toBe('connected'));

    act(() => {
      result.current.setVolume(42);
    });
    expect(result.current.state?.volume).toBe(42);
    await waitFor(() => expect(mock.state.volume).toBe(42));

    await act(async () => {
      await result.current.setFilter('Slow Roll-Off Low Latency');
      await result.current.setLed('Temporarily Off');
    });
    expect(result.current.state?.filter).toBe('Slow Roll-Off Low Latency');
    expect(result.current.state?.led).toBe('Temporarily Off');

    act(() => {
      result.current.saveCurrentAsPreset('Evening IEM');
    });
    expect(result.current.presets).toHaveLength(1);
    const savedId = result.current.presets[0].id;

    act(() => {
      result.current.renamePresetById(savedId, 'Night IEM');
    });
    expect(result.current.presets[0].name).toBe('Night IEM');

    const exported = result.current.exportPresets();
    expect(exported).toContain('Night IEM');

    // Change device state and apply preset without overwriting volume
    await act(async () => {
      await result.current.setFilter('Non-Oversampling');
      result.current.setVolume(10);
    });
    await waitFor(() => expect(mock.state.volume).toBe(10));

    await act(async () => {
      await result.current.applyPreset(result.current.presets[0], false);
    });
    expect(result.current.state?.filter).toBe('Slow Roll-Off Low Latency');
    expect(result.current.state?.volume).toBe(10);

    act(() => {
      result.current.deletePresetById(savedId);
    });
    expect(result.current.presets).toHaveLength(0);

    let importResult!: ReturnType<typeof result.current.importPresets>;
    act(() => {
      importResult = result.current.importPresets(exported);
    });
    expect(importResult.ok).toBe(true);
    expect(result.current.presets).toHaveLength(1);

    await act(async () => {
      await result.current.disconnect();
    });
    expect(result.current.status).toBe('disconnected');
    expect(result.current.state).toBeNull();
  });

  it('refreshes device state on window focus when connected and idle', async () => {
    const fakeDevice = {
      vendorId: DAWN_PRO_VID,
      productId: DAWN_PRO_PID,
      productName: 'MOONDROP Dawn Pro',
    } as USBDevice;
    const usb = createFakeUsb([fakeDevice]);
    const mock = new MockDawnProTransport({ volume: 20, gain: 'Low' });

    const { result } = renderHook(() =>
      useDawnPro({ usb: usb as unknown as USB, createTransport: () => mock, delayMs: 0 })
    );
    await waitFor(() => expect(result.current.status).toBe('connected'));

    // Simulate external change on hardware (e.g. physical volume button on Dawn Pro)
    await mock.controlTransferOut(
      { requestType: 'vendor', recipient: 'other', request: 0xa0, value: 0, index: 0x09a0 },
      Uint8Array.from([0xc0, 0xa5, 0x04, 0x20]) // volume byte 0x20 -> step 44
    );

    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => expect(result.current.state?.volume).toBe(44));
  });
});
