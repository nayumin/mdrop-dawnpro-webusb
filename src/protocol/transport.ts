import {
  CMD_SET_FILTER,
  CMD_SET_GAIN,
  CMD_SET_LED,
  CMD_SET_VOLUME,
  DawnProState,
  FilterMode,
  GainMode,
  LedMode,
  USB_DATA_LENGTH,
  VOLUME_MAX,
  VOLUME_MIN,
  byteToFilter,
  byteToGain,
  byteToLed,
  byteToVolume,
  filterToByte,
  gainToByte,
  ledToByte,
  volumeToByte,
} from './constants';
import { DawnProError, classifyWebUsbError } from './errors';

export interface UsbTransport {
  readonly productName: string;
  readonly opened: boolean;
  open(): Promise<void>;
  close(): Promise<void>;
  controlTransferOut(setup: USBControlTransferParameters, data: Uint8Array): Promise<void>;
  controlTransferIn(setup: USBControlTransferParameters, length: number): Promise<Uint8Array>;
}

/**
 * WebUSB hardware transport for Moondrop Dawn Pro.
 * Never claims interfaces because all three Dawn Pro interfaces are Chromium-protected classes.
 */
export class WebUsbTransport implements UsbTransport {
  private readonly device: USBDevice;
  private readonly isWindows?: boolean;

  constructor(device: USBDevice, isWindows?: boolean) {
    this.device = device;
    this.isWindows = isWindows;
  }

  get productName(): string {
    return this.device.productName || 'MOONDROP Dawn Pro';
  }

  get opened(): boolean {
    return this.device.opened;
  }

  async open(): Promise<void> {
    try {
      if (!this.device.opened) {
        await this.device.open();
      }
      if (this.device.configuration === null) {
        await this.device.selectConfiguration(1);
      }
    } catch (error) {
      throw classifyWebUsbError(error, 'open', this.isWindows);
    }
  }

  async close(): Promise<void> {
    if (!this.device.opened) {
      return;
    }
    try {
      await this.device.close();
    } catch (error) {
      const classified = classifyWebUsbError(error, 'open', this.isWindows);
      if (classified.code !== 'disconnected') {
        throw classified;
      }
    }
  }

  async controlTransferOut(setup: USBControlTransferParameters, data: Uint8Array): Promise<void> {
    try {
      const payload = new Uint8Array(data);
      const result = await this.device.controlTransferOut(setup, payload);
      if (result.status !== 'ok') {
        throw new DawnProError(
          'transfer_failed',
          `USB controlTransferOut failed with status: ${result.status}`
        );
      }
    } catch (error) {
      throw classifyWebUsbError(error, 'transfer', this.isWindows);
    }
  }

  async controlTransferIn(setup: USBControlTransferParameters, length: number): Promise<Uint8Array> {
    try {
      const result = await this.device.controlTransferIn(setup, length);
      if (result.status !== 'ok') {
        throw new DawnProError(
          'transfer_failed',
          `USB controlTransferIn failed with status: ${result.status}`
        );
      }
      if (!result.data || result.data.byteLength === 0) {
        throw new DawnProError('invalid_response', 'USB controlTransferIn returned empty data.');
      }
      return new Uint8Array(
        result.data.buffer.slice(
          result.data.byteOffset,
          result.data.byteOffset + result.data.byteLength
        )
      );
    } catch (error) {
      throw classifyWebUsbError(error, 'transfer', this.isWindows);
    }
  }
}

export interface MockTransferLogEntry {
  dir: 'out' | 'in';
  request: number;
  setup: USBControlTransferParameters;
  bytes: number[] | number;
}

export interface MockDawnProOptions {
  productName?: string;
  filter?: FilterMode;
  gain?: GainMode;
  led?: LedMode;
  volume?: number;
  gainVolumeDelta?: number;
  volumeOnGainChange?: number;
}

function clampVolume(level: number): number {
  if (!Number.isFinite(level)) {
    return VOLUME_MIN;
  }
  return Math.min(VOLUME_MAX, Math.max(VOLUME_MIN, Math.round(level)));
}

/**
 * Deterministic in-memory Dawn Pro transport for unit and UI tests.
 */
export class MockDawnProTransport implements UsbTransport {
  readonly productName: string;
  private _opened = false;
  private _state: DawnProState;
  private readonly _log: MockTransferLogEntry[] = [];
  private injectedError: Error | null = null;
  private pendingRead: 'settings' | 'volume' | null = null;
  private readonly gainVolumeDelta?: number;
  private readonly volumeOnGainChange?: number;

  constructor(options: MockDawnProOptions = {}) {
    this.productName = options.productName ?? 'MOONDROP Dawn Pro (Mock)';
    this._state = {
      filter: options.filter ?? 'Fast Roll-Off Low Latency',
      gain: options.gain ?? 'Low',
      led: options.led ?? 'On',
      volume: clampVolume(options.volume ?? 20),
    };
    this.gainVolumeDelta = options.gainVolumeDelta;
    this.volumeOnGainChange = options.volumeOnGainChange;
  }

  get opened(): boolean {
    return this._opened;
  }

  get state(): DawnProState {
    return { ...this._state };
  }

  get log(): readonly MockTransferLogEntry[] {
    return this._log;
  }

  clearLog(): void {
    this._log.length = 0;
  }

  injectError(error: Error | null): void {
    this.injectedError = error;
  }

  async open(): Promise<void> {
    if (this.injectedError) {
      throw this.injectedError;
    }
    this._opened = true;
  }

  async close(): Promise<void> {
    this._opened = false;
    this.pendingRead = null;
  }

  async disconnect(): Promise<void> {
    this._opened = false;
    this.pendingRead = null;
  }

  private assertReady(): void {
    if (this.injectedError) {
      throw this.injectedError;
    }
    if (!this._opened) {
      throw new DawnProError('disconnected', 'The Dawn Pro was disconnected.');
    }
  }

  async controlTransferOut(setup: USBControlTransferParameters, data: Uint8Array): Promise<void> {
    this.assertReady();
    const bytes = Array.from(data);
    this._log.push({
      dir: 'out',
      request: setup.request,
      setup: { ...setup },
      bytes,
    });

    if (bytes.length < 3 || bytes[0] !== 0xc0 || bytes[1] !== 0xa5) {
      throw new DawnProError('invalid_response', 'Invalid Dawn Pro command header.');
    }

    const command = bytes[2];
    if (command === 0xa3) {
      this.pendingRead = 'settings';
      return;
    }
    if (command === 0xa2) {
      this.pendingRead = 'volume';
      return;
    }
    if (command === CMD_SET_FILTER && bytes.length >= 4) {
      this._state.filter = byteToFilter(bytes[3]);
      return;
    }
    if (command === CMD_SET_GAIN && bytes.length >= 4) {
      const nextGain = byteToGain(bytes[3]);
      if (nextGain !== this._state.gain) {
        this._state.gain = nextGain;
        if (this.volumeOnGainChange !== undefined) {
          this._state.volume = clampVolume(this.volumeOnGainChange);
        } else if (this.gainVolumeDelta !== undefined) {
          this._state.volume = clampVolume(this._state.volume + this.gainVolumeDelta);
        }
      }
      return;
    }
    if (command === CMD_SET_VOLUME && bytes.length >= 4) {
      this._state.volume = byteToVolume(bytes[3]);
      return;
    }
    if (command === CMD_SET_LED && bytes.length >= 4) {
      this._state.led = byteToLed(bytes[3]);
      return;
    }

    throw new DawnProError('invalid_response', `Unsupported Dawn Pro command: 0x${command.toString(16)}`);
  }

  async controlTransferIn(setup: USBControlTransferParameters, length: number): Promise<Uint8Array> {
    this.assertReady();
    this._log.push({
      dir: 'in',
      request: setup.request,
      setup: { ...setup },
      bytes: length,
    });

    let payload: number[];
    if (this.pendingRead === 'settings') {
      payload = [
        0xa0,
        0xa5,
        0xa3,
        filterToByte(this._state.filter),
        gainToByte(this._state.gain),
        ledToByte(this._state.led),
        0x00,
      ];
    } else if (this.pendingRead === 'volume') {
      payload = [0xa0, 0xa5, 0xa2, 0x00, volumeToByte(this._state.volume), 0x00, 0x00];
    } else {
      throw new DawnProError('invalid_response', 'No pending Dawn Pro read command before IN transfer.');
    }

    this.pendingRead = null;
    const response = new Uint8Array(Math.max(USB_DATA_LENGTH, length));
    response.set(payload);
    return response.slice(0, length);
  }
}
