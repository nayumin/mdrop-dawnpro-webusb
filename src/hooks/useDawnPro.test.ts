import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDawnPro } from './useDawnPro';
import { MockDawnProTransport, type UsbTransport } from '../protocol/transport';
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

  afterEach(() => {
    vi.restoreAllMocks();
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

  it('awaits previousClient.disconnect() before opening a new device in connectToDevice', async () => {
    const device1 = {
      vendorId: DAWN_PRO_VID,
      productId: DAWN_PRO_PID,
      productName: 'Dawn Pro #1',
    } as USBDevice;
    const device2 = {
      vendorId: DAWN_PRO_VID,
      productId: DAWN_PRO_PID,
      productName: 'Dawn Pro #2',
    } as USBDevice;

    let resolveClose!: () => void;
    const closePromise = new Promise<void>((resolve) => {
      resolveClose = resolve;
    });

    const mock1 = new MockDawnProTransport({ volume: 15 });
    const closeSpy1 = vi.spyOn(mock1, 'close').mockImplementation(async () => {
      await closePromise;
    });
    const mock2 = new MockDawnProTransport({ volume: 35 });
    const openSpy2 = vi.spyOn(mock2, 'open');

    const createTransport = vi.fn((device: USBDevice): UsbTransport =>
      device === device1 ? mock1 : mock2
    );

    const usb = createFakeUsb([device1]);
    usb.requestDevice.mockResolvedValue(device2);

    const { result } = renderHook(() =>
      useDawnPro({ usb: usb as unknown as USB, createTransport, delayMs: 0 })
    );
    await waitFor(() => expect(result.current.status).toBe('connected'));

    let reconnectPromise!: Promise<void>;
    await act(async () => {
      reconnectPromise = result.current.connect();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(closeSpy1).toHaveBeenCalledTimes(1);
    expect(openSpy2).not.toHaveBeenCalled();

    await act(async () => {
      resolveClose();
      await reconnectPromise;
    });

    expect(openSpy2).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('connected');
    expect(result.current.deviceName).toBe('Dawn Pro #2');
    expect(result.current.state?.volume).toBe(35);
  });

  it('does not open resolved device when unmounted while requestDevice() is pending', async () => {
    const fakeDevice = {
      vendorId: DAWN_PRO_VID,
      productId: DAWN_PRO_PID,
      productName: 'MOONDROP Dawn Pro',
    } as USBDevice;
    let resolveRequest!: (device: USBDevice) => void;
    const usb = createFakeUsb([]);
    usb.requestDevice.mockImplementation(
      () =>
        new Promise<USBDevice>((resolve) => {
          resolveRequest = resolve;
        })
    );
    const mock = new MockDawnProTransport();
    const createTransport = vi.fn(() => mock);
    const openSpy = vi.spyOn(mock, 'open');

    const { result, unmount } = renderHook(() =>
      useDawnPro({ usb: usb as unknown as USB, createTransport, delayMs: 0 })
    );

    let connectPromise!: Promise<void>;
    act(() => {
      connectPromise = result.current.connect();
    });
    await waitFor(() => expect(usb.requestDevice).toHaveBeenCalledTimes(1));

    unmount();

    await act(async () => {
      resolveRequest(fakeDevice);
      await connectPromise;
    });

    expect(createTransport).not.toHaveBeenCalled();
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('preserves in-memory presets when QuotaExceededError occurs during save, rename, delete, or import', async () => {
    const fakeDevice = {
      vendorId: DAWN_PRO_VID,
      productId: DAWN_PRO_PID,
      productName: 'MOONDROP Dawn Pro',
    } as USBDevice;
    const usb = createFakeUsb([fakeDevice]);
    const mock = new MockDawnProTransport({ volume: 24 });

    const { result } = renderHook(() =>
      useDawnPro({ usb: usb as unknown as USB, createTransport: () => mock, delayMs: 0 })
    );
    await waitFor(() => expect(result.current.status).toBe('connected'));

    let savedOk = false;
    act(() => {
      savedOk = result.current.saveCurrentAsPreset('Initial') as unknown as boolean;
    });
    expect(savedOk).toBe(true);
    expect(result.current.presets).toHaveLength(1);
    const initialId = result.current.presets[0].id;

    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });

    let saveBlocked = true;
    act(() => {
      saveBlocked = result.current.saveCurrentAsPreset('Overflow') as unknown as boolean;
    });
    expect(saveBlocked).toBe(false);
    expect(result.current.presets.map((p) => p.name)).toEqual(['Initial']);

    let renameBlocked = true;
    act(() => {
      renameBlocked = result.current.renamePresetById(initialId, 'Renamed') as unknown as boolean;
    });
    expect(renameBlocked).toBe(false);
    expect(result.current.presets.map((p) => p.name)).toEqual(['Initial']);

    let deleteBlocked = true;
    act(() => {
      deleteBlocked = result.current.deletePresetById(initialId) as unknown as boolean;
    });
    expect(deleteBlocked).toBe(false);
    expect(result.current.presets).toHaveLength(1);

    let importResult!: ReturnType<typeof result.current.importPresets>;
    act(() => {
      importResult = result.current.importPresets(
        JSON.stringify({
          version: 1,
          exportedAt: '2026-11-27T00:00:00Z',
          presets: [
            {
              name: 'Imported',
              filter: 'Non-Oversampling',
              gain: 'High',
              led: 'Off',
              volume: 40,
            },
          ],
        })
      );
    });
    expect(importResult).toEqual({
      ok: false,
      error: 'Failed to save imported presets to browser storage.',
    });
    expect(result.current.presets.map((p) => p.name)).toEqual(['Initial']);
  });

  it('times out on Windows when transport.open() hangs, resets to disconnected, opens setup help, and allows retry', async () => {
    const fakeDevice = {
      vendorId: DAWN_PRO_VID,
      productId: DAWN_PRO_PID,
      productName: 'MOONDROP Dawn Pro',
    } as USBDevice;
    const usb = createFakeUsb([]);
    usb.requestDevice.mockResolvedValue(fakeDevice);
    const mock = new MockDawnProTransport({ volume: 24 });
    let hangOpen = true;
    const origOpen = mock.open.bind(mock);
    vi.spyOn(mock, 'open').mockImplementation(() => {
      if (hangOpen) {
        return new Promise<void>(() => undefined);
      }
      return origOpen();
    });
    const closeSpy = vi.spyOn(mock, 'close');

    const { result } = renderHook(() =>
      useDawnPro({
        usb: usb as unknown as USB,
        createTransport: () => mock,
        delayMs: 0,
        connectTimeoutMs: 40,
        isWindows: true,
      })
    );

    await act(async () => {
      await result.current.connect();
    });

    expect(result.current.status).toBe('disconnected');
    expect(result.current.isBusy).toBe(false);
    expect(result.current.error?.code).toBe('windows_driver_required');
    expect(result.current.error?.message).toMatch(/timed out/i);
    expect(result.current.showSetupHelp).toBe(true);
    expect(closeSpy).toHaveBeenCalledTimes(1);

    hangOpen = false;
    await act(async () => {
      await result.current.connect();
    });
    expect(result.current.status).toBe('connected');
    expect(result.current.error).toBeNull();
    expect(result.current.showSetupHelp).toBe(false);
  });

  it('times out with connect_timeout on non-Windows when controlTransferOut hangs during handshake', async () => {
    const fakeDevice = {
      vendorId: DAWN_PRO_VID,
      productId: DAWN_PRO_PID,
      productName: 'MOONDROP Dawn Pro',
    } as USBDevice;
    const usb = createFakeUsb([]);
    usb.requestDevice.mockResolvedValue(fakeDevice);
    const mock = new MockDawnProTransport();
    vi.spyOn(mock, 'controlTransferOut').mockImplementation(() => new Promise<void>(() => undefined));
    const closeSpy = vi.spyOn(mock, 'close');

    const { result } = renderHook(() =>
      useDawnPro({
        usb: usb as unknown as USB,
        createTransport: () => mock,
        delayMs: 0,
        connectTimeoutMs: 40,
        isWindows: false,
      })
    );

    await act(async () => {
      await result.current.connect();
    });

    expect(result.current.status).toBe('disconnected');
    expect(result.current.isBusy).toBe(false);
    expect(result.current.error?.code).toBe('connect_timeout');
    expect(result.current.showSetupHelp).toBe(false);
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });
});
