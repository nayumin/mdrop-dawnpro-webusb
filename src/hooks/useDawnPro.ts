import { useCallback, useEffect, useRef, useState } from 'react';
import { DawnProClient } from '../protocol/client';
import {
  DAWN_PRO_PID,
  DAWN_PRO_VID,
  VOLUME_MAX,
  VOLUME_MIN,
  type DawnProState,
  type FilterMode,
  type GainMode,
  type LedMode,
} from '../protocol/constants';
import { DawnProError, classifyWebUsbError, createConnectTimeoutError } from '../protocol/errors';
import { WebUsbTransport, type UsbTransport } from '../protocol/transport';
import {
  createPreset,
  deletePreset,
  exportPresetsJson,
  importPresetsJson,
  loadPresets,
  renamePreset,
  savePresets,
  type ImportResult,
  type Preset,
} from '../storage/presets';

export type ConnectionStatus = 'unsupported' | 'disconnected' | 'connecting' | 'connected';

export interface UseDawnProOptions {
  usb?: USB;
  createTransport?: (device: USBDevice) => UsbTransport;
  delayMs?: number;
  connectTimeoutMs?: number;
  isWindows?: boolean;
}

export interface UseDawnProReturn {
  status: ConnectionStatus;
  deviceName: string;
  isBusy: boolean;
  state: DawnProState | null;
  error: DawnProError | null;
  showSetupHelp: boolean;
  setShowSetupHelp: (open: boolean) => void;
  clearError: () => void;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  sync: () => Promise<void>;
  setVolume: (level: number) => void;
  setGain: (gain: GainMode) => Promise<void>;
  setFilter: (filter: FilterMode) => Promise<void>;
  setLed: (led: LedMode) => Promise<void>;
  presets: Preset[];
  saveCurrentAsPreset: (name: string) => boolean;
  applyPreset: (preset: Preset, includeVolume: boolean) => Promise<void>;
  renamePresetById: (id: string, name: string) => boolean;
  deletePresetById: (id: string) => boolean;
  exportPresets: () => string;
  importPresets: (rawJson: string) => ImportResult;
}

const DEFAULT_DEVICE_NAME = 'MOONDROP Dawn Pro';
export const DEFAULT_CONNECT_TIMEOUT_MS = 5000;

function isDawnProDevice(device: USBDevice | null | undefined): device is USBDevice {
  return Boolean(
    device && device.vendorId === DAWN_PRO_VID && device.productId === DAWN_PRO_PID
  );
}

function clampVolume(level: number): number {
  if (!Number.isFinite(level)) {
    return VOLUME_MIN;
  }
  return Math.min(VOLUME_MAX, Math.max(VOLUME_MIN, Math.round(level)));
}

/**
 * React lifecycle hook managing WebUSB connection, hardware state sync, and local presets for Moondrop Dawn Pro.
 */
export function useDawnPro(options?: UseDawnProOptions): UseDawnProReturn {
  const usb =
    options && 'usb' in options
      ? options.usb
      : typeof navigator !== 'undefined'
        ? navigator.usb
        : undefined;

  const [status, setStatus] = useState<ConnectionStatus>(() =>
    usb ? 'disconnected' : 'unsupported'
  );
  const [deviceName, setDeviceName] = useState<string>(DEFAULT_DEVICE_NAME);
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [state, setState] = useState<DawnProState | null>(null);
  const [error, setError] = useState<DawnProError | null>(null);
  const [showSetupHelp, setShowSetupHelp] = useState<boolean>(false);
  const [presets, setPresets] = useState<Preset[]>(() => loadPresets());

  const isMountedRef = useRef(true);
  const statusRef = useRef<ConnectionStatus>(status);
  const isBusyRef = useRef<boolean>(isBusy);
  const stateRef = useRef<DawnProState | null>(state);
  const presetsRef = useRef<Preset[]>(presets);
  const clientRef = useRef<DawnProClient | null>(null);
  const activeDeviceRef = useRef<USBDevice | null>(null);
  const connectSessionRef = useRef<number>(0);
  const connectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const createTransportRef = useRef<(device: USBDevice) => UsbTransport>(
    options?.createTransport ?? ((device) => new WebUsbTransport(device))
  );
  createTransportRef.current =
    options?.createTransport ?? ((device) => new WebUsbTransport(device));

  const delayMsRef = useRef<number | undefined>(options?.delayMs);
  delayMsRef.current = options?.delayMs;

  const connectTimeoutMsRef = useRef<number | undefined>(options?.connectTimeoutMs);
  connectTimeoutMsRef.current = options?.connectTimeoutMs;

  const isWindowsRef = useRef<boolean | undefined>(options?.isWindows);
  isWindowsRef.current = options?.isWindows;

  const clearConnectTimer = useCallback(() => {
    if (connectTimerRef.current !== null) {
      clearTimeout(connectTimerRef.current);
      connectTimerRef.current = null;
    }
  }, []);

  const updateStatus = useCallback((next: ConnectionStatus) => {
    statusRef.current = next;
    if (isMountedRef.current) {
      setStatus(next);
    }
  }, []);

  const updateBusy = useCallback((next: boolean) => {
    isBusyRef.current = next;
    if (isMountedRef.current) {
      setIsBusy(next);
    }
  }, []);

  const updateState = useCallback(
    (next: DawnProState | null | ((prev: DawnProState | null) => DawnProState | null)) => {
      const resolved = typeof next === 'function' ? next(stateRef.current) : next;
      stateRef.current = resolved;
      if (isMountedRef.current) {
        setState(resolved);
      }
    },
    []
  );

  const updateError = useCallback((next: DawnProError | null) => {
    if (isMountedRef.current) {
      setError(next);
    }
  }, []);

  const transitionDisconnected = useCallback(
    (nextError: DawnProError | null) => {
      clearConnectTimer();
      connectSessionRef.current += 1;
      const oldClient = clientRef.current;
      clientRef.current = null;
      activeDeviceRef.current = null;
      if (oldClient) {
        void oldClient.disconnect().catch(() => undefined);
      }
      updateStatus(usb ? 'disconnected' : 'unsupported');
      updateState(null);
      updateBusy(false);
      updateError(nextError);
    },
    [clearConnectTimer, usb, updateBusy, updateError, updateState, updateStatus]
  );

  const handleFailure = useCallback(
    (rawError: unknown, context: 'request' | 'open' | 'transfer') => {
      const classified = classifyWebUsbError(rawError, context);
      if (classified.code === 'no_device_selected') {
        updateError(null);
        if (isMountedRef.current) {
          setShowSetupHelp(false);
        }
        updateStatus(usb ? 'disconnected' : 'unsupported');
        updateBusy(false);
        return;
      }

      if (classified.code === 'disconnected') {
        transitionDisconnected(classified);
        return;
      }

      if (classified.code === 'windows_driver_required') {
        if (context === 'open') {
          transitionDisconnected(classified);
        } else {
          updateError(classified);
          updateBusy(false);
        }
        if (isMountedRef.current) {
          setShowSetupHelp(true);
        }
        return;
      }

      if (context === 'open') {
        transitionDisconnected(classified);
      } else {
        updateError(classified);
        updateBusy(false);
      }
    },
    [transitionDisconnected, updateBusy, updateError, updateStatus, usb]
  );

  const connectToDevice = useCallback(
    async (device: USBDevice): Promise<void> => {
      clearConnectTimer();
      const sessionId = ++connectSessionRef.current;
      const previousClient = clientRef.current;
      clientRef.current = null;
      activeDeviceRef.current = null;

      updateStatus('connecting');
      updateBusy(true);
      updateError(null);

      if (previousClient) {
        await previousClient.disconnect().catch(() => undefined);
        if (!isMountedRef.current || sessionId !== connectSessionRef.current) {
          return;
        }
      }

      const transport = createTransportRef.current(device);
      const client = new DawnProClient(transport, { delayMs: delayMsRef.current });
      const connectPromise = client.connect();
      void connectPromise.catch(() => undefined);

      const timeoutMs = connectTimeoutMsRef.current ?? DEFAULT_CONNECT_TIMEOUT_MS;
      let timedOut = false;

      try {
        const initialState =
          timeoutMs > 0
            ? await Promise.race([
                connectPromise,
                new Promise<never>((_, reject) => {
                  connectTimerRef.current = setTimeout(() => {
                    connectTimerRef.current = null;
                    timedOut = true;
                    reject(createConnectTimeoutError(isWindowsRef.current));
                  }, timeoutMs);
                }),
              ])
            : await connectPromise;

        if (!isMountedRef.current || sessionId !== connectSessionRef.current) {
          void client.disconnect().catch(() => undefined);
          return;
        }
        clientRef.current = client;
        activeDeviceRef.current = device;
        if (isMountedRef.current) {
          setDeviceName(device.productName || transport.productName || DEFAULT_DEVICE_NAME);
          setShowSetupHelp(false);
        }
        updateState(initialState);
        updateStatus('connected');
        updateError(null);
        updateBusy(false);
      } catch (err) {
        if (timedOut) {
          void transport.close().catch(() => undefined);
          void connectPromise.then(() => transport.close()).catch(() => undefined);
        } else {
          void client.disconnect().catch(() => undefined);
        }
        if (!isMountedRef.current || sessionId !== connectSessionRef.current) {
          return;
        }
        handleFailure(err, 'open');
      } finally {
        clearConnectTimer();
      }
    },
    [clearConnectTimer, handleFailure, updateBusy, updateError, updateState, updateStatus]
  );

  const sync = useCallback(async (): Promise<void> => {
    const client = clientRef.current;
    if (!client || statusRef.current !== 'connected') {
      return;
    }

    updateBusy(true);
    updateError(null);
    try {
      const freshState = await client.readAll();
      if (!isMountedRef.current || clientRef.current !== client) {
        return;
      }
      updateState(freshState);
      updateBusy(false);
    } catch (err) {
      if (!isMountedRef.current || clientRef.current !== client) {
        return;
      }
      handleFailure(err, 'transfer');
    }
  }, [handleFailure, updateBusy, updateError, updateState]);

  useEffect(() => {
    isMountedRef.current = true;

    if (!usb) {
      updateStatus('unsupported');
      updateState(null);
      updateBusy(false);
      return () => {
        isMountedRef.current = false;
      };
    }

    updateStatus('disconnected');
    let effectCancelled = false;

    const handleUsbConnect = (event: USBConnectionEvent) => {
      if (
        isDawnProDevice(event.device) &&
        statusRef.current === 'disconnected' &&
        !isBusyRef.current
      ) {
        void connectToDevice(event.device);
      }
    };

    const handleUsbDisconnect = (event: USBConnectionEvent) => {
      const matchesActive =
        activeDeviceRef.current === null
          ? isDawnProDevice(event.device)
          : event.device === activeDeviceRef.current;
      if (matchesActive) {
        transitionDisconnected(null);
      }
    };

    const handleWindowFocus = () => {
      if (statusRef.current === 'connected' && !isBusyRef.current && clientRef.current) {
        void sync();
      }
    };

    usb.addEventListener('connect', handleUsbConnect);
    usb.addEventListener('disconnect', handleUsbDisconnect);
    window.addEventListener('focus', handleWindowFocus);

    void (async () => {
      try {
        const devices = await usb.getDevices();
        if (effectCancelled || !isMountedRef.current) {
          return;
        }
        const match = devices.find(isDawnProDevice);
        if (match && !clientRef.current && statusRef.current === 'disconnected') {
          await connectToDevice(match);
        }
      } catch {
        // Passive enumeration failures should not block manual connection.
      }
    })();

    return () => {
      effectCancelled = true;
      isMountedRef.current = false;
      clearConnectTimer();
      connectSessionRef.current += 1;
      usb.removeEventListener('connect', handleUsbConnect);
      usb.removeEventListener('disconnect', handleUsbDisconnect);
      window.removeEventListener('focus', handleWindowFocus);
      const activeClient = clientRef.current;
      clientRef.current = null;
      activeDeviceRef.current = null;
      if (activeClient) {
        void activeClient.disconnect().catch(() => undefined);
      }
    };
  }, [clearConnectTimer, connectToDevice, sync, transitionDisconnected, updateBusy, updateState, updateStatus, usb]);

  const clearError = useCallback(() => {
    updateError(null);
  }, [updateError]);

  const connect = useCallback(async (): Promise<void> => {
    if (!usb) {
      updateError(
        new DawnProError('unsupported_browser', 'WebUSB is not supported in this browser.')
      );
      updateStatus('unsupported');
      return;
    }

    updateBusy(true);
    updateError(null);
    let device: USBDevice;
    try {
      device = await usb.requestDevice({
        filters: [{ vendorId: DAWN_PRO_VID, productId: DAWN_PRO_PID }],
      });
    } catch (err) {
      if (!isMountedRef.current) {
        return;
      }
      handleFailure(err, 'request');
      return;
    }

    if (!isMountedRef.current) {
      return;
    }

    if (!device) {
      updateStatus('disconnected');
      updateBusy(false);
      updateError(null);
      if (isMountedRef.current) {
        setShowSetupHelp(false);
      }
      return;
    }

    await connectToDevice(device);
  }, [connectToDevice, handleFailure, updateBusy, updateError, updateStatus, usb]);

  const disconnect = useCallback(async (): Promise<void> => {
    clearConnectTimer();
    connectSessionRef.current += 1;
    const client = clientRef.current;
    clientRef.current = null;
    activeDeviceRef.current = null;
    if (client) {
      try {
        await client.disconnect();
      } catch {
        // Ignore transport close errors during manual disconnect.
      }
    }
    updateStatus(usb ? 'disconnected' : 'unsupported');
    updateState(null);
    updateBusy(false);
    updateError(null);
  }, [clearConnectTimer, updateBusy, updateError, updateState, updateStatus, usb]);

  const setVolume = useCallback(
    (level: number): void => {
      const client = clientRef.current;
      if (!client || statusRef.current !== 'connected') {
        return;
      }
      const clamped = clampVolume(level);
      updateState((prev) => (prev ? { ...prev, volume: clamped } : prev));
      void client.setVolume(clamped).catch((err) => {
        if (!isMountedRef.current || clientRef.current !== client) {
          return;
        }
        handleFailure(err, 'transfer');
      });
    },
    [handleFailure, updateState]
  );

  const setGain = useCallback(
    async (gain: GainMode): Promise<void> => {
      const client = clientRef.current;
      if (!client || statusRef.current !== 'connected') {
        return;
      }
      updateBusy(true);
      updateError(null);
      try {
        const hardwareVolume = await client.setGain(gain);
        if (!isMountedRef.current || clientRef.current !== client) {
          return;
        }
        updateState((prev) => (prev ? { ...prev, gain, volume: hardwareVolume } : prev));
        updateBusy(false);
      } catch (err) {
        if (!isMountedRef.current || clientRef.current !== client) {
          return;
        }
        handleFailure(err, 'transfer');
      }
    },
    [handleFailure, updateBusy, updateError, updateState]
  );

  const setFilter = useCallback(
    async (filter: FilterMode): Promise<void> => {
      const client = clientRef.current;
      if (!client || statusRef.current !== 'connected') {
        return;
      }
      updateBusy(true);
      updateError(null);
      try {
        await client.setFilter(filter);
        if (!isMountedRef.current || clientRef.current !== client) {
          return;
        }
        updateState((prev) => (prev ? { ...prev, filter } : prev));
        updateBusy(false);
      } catch (err) {
        if (!isMountedRef.current || clientRef.current !== client) {
          return;
        }
        handleFailure(err, 'transfer');
      }
    },
    [handleFailure, updateBusy, updateError, updateState]
  );

  const setLed = useCallback(
    async (led: LedMode): Promise<void> => {
      const client = clientRef.current;
      if (!client || statusRef.current !== 'connected') {
        return;
      }
      updateBusy(true);
      updateError(null);
      try {
        await client.setLed(led);
        if (!isMountedRef.current || clientRef.current !== client) {
          return;
        }
        updateState((prev) => (prev ? { ...prev, led } : prev));
        updateBusy(false);
      } catch (err) {
        if (!isMountedRef.current || clientRef.current !== client) {
          return;
        }
        handleFailure(err, 'transfer');
      }
    },
    [handleFailure, updateBusy, updateError, updateState]
  );

  const saveCurrentAsPreset = useCallback((name: string): boolean => {
    const current = stateRef.current;
    if (!current) {
      return false;
    }
    const created = createPreset(name, current);
    const next = [...presetsRef.current, created];
    if (!savePresets(next)) {
      return false;
    }
    presetsRef.current = next;
    if (isMountedRef.current) {
      setPresets(next);
    }
    return true;
  }, []);

  const applyPreset = useCallback(
    async (preset: Preset, includeVolume: boolean): Promise<void> => {
      const client = clientRef.current;
      if (!client || statusRef.current !== 'connected') {
        return;
      }
      updateBusy(true);
      updateError(null);
      try {
        const applied = await client.applySettings(preset, { includeVolume });
        if (!isMountedRef.current || clientRef.current !== client) {
          return;
        }
        updateState(applied);
        updateBusy(false);
      } catch (err) {
        if (!isMountedRef.current || clientRef.current !== client) {
          return;
        }
        handleFailure(err, 'transfer');
      }
    },
    [handleFailure, updateBusy, updateError, updateState]
  );

  const renamePresetById = useCallback((id: string, name: string): boolean => {
    const next = renamePreset(presetsRef.current, id, name);
    if (next === presetsRef.current) {
      return true;
    }
    if (!savePresets(next)) {
      return false;
    }
    presetsRef.current = next;
    if (isMountedRef.current) {
      setPresets(next);
    }
    return true;
  }, []);

  const deletePresetById = useCallback((id: string): boolean => {
    const next = deletePreset(presetsRef.current, id);
    if (!savePresets(next)) {
      return false;
    }
    presetsRef.current = next;
    if (isMountedRef.current) {
      setPresets(next);
    }
    return true;
  }, []);

  const exportPresets = useCallback((): string => {
    return exportPresetsJson(presetsRef.current);
  }, []);

  const importPresets = useCallback((rawJson: string): ImportResult => {
    const result = importPresetsJson(presetsRef.current, rawJson);
    if (result.ok) {
      if (!savePresets(result.presets)) {
        return {
          ok: false,
          error: 'Failed to save imported presets to browser storage.',
        };
      }
      presetsRef.current = result.presets;
      if (isMountedRef.current) {
        setPresets(result.presets);
      }
    }
    return result;
  }, []);

  return {
    status,
    deviceName,
    isBusy,
    state,
    error,
    showSetupHelp,
    setShowSetupHelp,
    clearError,
    connect,
    disconnect,
    sync,
    setVolume,
    setGain,
    setFilter,
    setLed,
    presets,
    saveCurrentAsPreset,
    applyPreset,
    renamePresetById,
    deletePresetById,
    exportPresets,
    importPresets,
  };
}
