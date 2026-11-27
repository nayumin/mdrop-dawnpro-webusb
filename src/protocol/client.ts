import {
  CMD_READ_SETTINGS,
  CMD_READ_VOLUME,
  CMD_SET_FILTER,
  CMD_SET_GAIN,
  CMD_SET_LED,
  CMD_SET_VOLUME,
  DEFAULT_TRANSFER_DELAY_MS,
  DawnProState,
  FilterMode,
  GainMode,
  LedMode,
  USB_DATA_LENGTH,
  USB_REQUEST_IN,
  USB_REQUEST_OUT,
  USB_W_INDEX,
  USB_W_VALUE,
  VOLUME_MAX,
  VOLUME_MIN,
  decodeSettingsResponse,
  decodeVolumeResponse,
  filterToByte,
  gainToByte,
  ledToByte,
  volumeToByte,
} from './constants';
import { DawnProError } from './errors';
import { UsbTransport } from './transport';

export interface DawnProClientOptions {
  delayMs?: number;
}

interface PendingVolumeBatch {
  level: number;
  waiters: Array<{
    resolve: () => void;
    reject: (error: unknown) => void;
  }>;
}

const OUT_SETUP: USBControlTransferParameters = {
  requestType: 'vendor',
  recipient: 'other',
  request: USB_REQUEST_OUT,
  value: USB_W_VALUE,
  index: USB_W_INDEX,
};

const IN_SETUP: USBControlTransferParameters = {
  requestType: 'vendor',
  recipient: 'other',
  request: USB_REQUEST_IN,
  value: USB_W_VALUE,
  index: USB_W_INDEX,
};

function clampVolume(level: number): number {
  if (!Number.isFinite(level)) {
    return VOLUME_MIN;
  }
  return Math.min(VOLUME_MAX, Math.max(VOLUME_MIN, Math.round(level)));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Serialized, 100ms-paced protocol client for Moondrop Dawn Pro over UsbTransport.
 */
export class DawnProClient {
  private readonly transport: UsbTransport;
  private readonly delayMs: number;
  private queue: Promise<void> = Promise.resolve();
  private lastTransferAt: number | null = null;
  private pendingVolume: PendingVolumeBatch | null = null;
  private readonly unstartedVolumeBatches = new Set<PendingVolumeBatch>();

  constructor(transport: UsbTransport, options: DawnProClientOptions = {}) {
    this.transport = transport;
    this.delayMs = options.delayMs ?? DEFAULT_TRANSFER_DELAY_MS;
  }

  private enqueue<T>(task: () => Promise<T>, sealPendingVolume = true): Promise<T> {
    if (sealPendingVolume) {
      // Prevent subsequent setVolume calls from coalescing backward ahead of this command.
      this.pendingVolume = null;
    }
    const run = this.queue.then(task);
    // Keep the queue healthy even when an individual transfer fails.
    this.queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private async paceBeforeTransfer(): Promise<void> {
    if (this.delayMs <= 0 || this.lastTransferAt === null) {
      return;
    }
    const elapsed = Date.now() - this.lastTransferAt;
    if (elapsed < this.delayMs) {
      await sleep(this.delayMs - elapsed);
    }
  }

  private async sendOut(bytes: readonly number[]): Promise<void> {
    await this.paceBeforeTransfer();
    try {
      await this.transport.controlTransferOut(OUT_SETUP, Uint8Array.from(bytes));
    } finally {
      this.lastTransferAt = Date.now();
    }
  }

  private async sendIn(length = USB_DATA_LENGTH): Promise<Uint8Array> {
    await this.paceBeforeTransfer();
    try {
      return await this.transport.controlTransferIn(IN_SETUP, length);
    } finally {
      this.lastTransferAt = Date.now();
    }
  }

  private async readSettingsRaw(): Promise<{ filter: FilterMode; gain: GainMode; led: LedMode }> {
    await this.sendOut(CMD_READ_SETTINGS);
    const bytes = await this.sendIn(USB_DATA_LENGTH);
    return decodeSettingsResponse(bytes);
  }

  private async readVolumeRaw(): Promise<number> {
    await this.sendOut(CMD_READ_VOLUME);
    const bytes = await this.sendIn(USB_DATA_LENGTH);
    return decodeVolumeResponse(bytes);
  }

  private async writeVolumeRaw(level: number): Promise<void> {
    await this.sendOut([0xc0, 0xa5, CMD_SET_VOLUME, volumeToByte(level)]);
    await this.sendOut(CMD_READ_VOLUME);
  }

  private async flushPendingVolume(batch: PendingVolumeBatch): Promise<void> {
    if (this.pendingVolume === batch) {
      this.pendingVolume = null;
    }
    if (!this.unstartedVolumeBatches.delete(batch)) {
      return;
    }
    try {
      await this.writeVolumeRaw(batch.level);
      for (const waiter of batch.waiters) {
        waiter.resolve();
      }
    } catch (error) {
      for (const waiter of batch.waiters) {
        waiter.reject(error);
      }
    }
  }

  async connect(): Promise<DawnProState> {
    return this.enqueue(async () => {
      await this.transport.open();
      const settings = await this.readSettingsRaw();
      const volume = await this.readVolumeRaw();
      return { ...settings, volume };
    });
  }

  async disconnect(): Promise<void> {
    this.pendingVolume = null;
    if (this.unstartedVolumeBatches.size > 0) {
      const error = new DawnProError('disconnected', 'The Dawn Pro was disconnected.');
      for (const batch of this.unstartedVolumeBatches) {
        for (const waiter of batch.waiters) {
          waiter.reject(error);
        }
      }
      this.unstartedVolumeBatches.clear();
    }
    await this.enqueue(async () => {
      await this.transport.close();
    });
  }

  async readSettings(): Promise<{ filter: FilterMode; gain: GainMode; led: LedMode }> {
    return this.enqueue(() => this.readSettingsRaw());
  }

  async readVolume(): Promise<number> {
    return this.enqueue(() => this.readVolumeRaw());
  }

  async readAll(): Promise<DawnProState> {
    return this.enqueue(async () => {
      const settings = await this.readSettingsRaw();
      const volume = await this.readVolumeRaw();
      return { ...settings, volume };
    });
  }

  async setFilter(filter: FilterMode): Promise<void> {
    const value = filterToByte(filter);
    return this.enqueue(() => this.sendOut([0xc0, 0xa5, CMD_SET_FILTER, value]));
  }

  async setGain(gain: GainMode): Promise<number> {
    const value = gainToByte(gain);
    return this.enqueue(async () => {
      await this.sendOut([0xc0, 0xa5, CMD_SET_GAIN, value]);
      return this.readVolumeRaw();
    });
  }

  setVolume(level: number): Promise<void> {
    const targetLevel = clampVolume(level);
    return new Promise<void>((resolve, reject) => {
      if (this.pendingVolume) {
        this.pendingVolume.level = targetLevel;
        this.pendingVolume.waiters.push({ resolve, reject });
        return;
      }
      const batch: PendingVolumeBatch = {
        level: targetLevel,
        waiters: [{ resolve, reject }],
      };
      this.pendingVolume = batch;
      this.unstartedVolumeBatches.add(batch);
      void this.enqueue(() => this.flushPendingVolume(batch), false);
    });
  }

  async setLed(led: LedMode): Promise<void> {
    const value = ledToByte(led);
    return this.enqueue(() => this.sendOut([0xc0, 0xa5, CMD_SET_LED, value]));
  }

  async applySettings(
    settings: DawnProState,
    options: { includeVolume?: boolean } = {}
  ): Promise<DawnProState> {
    const { includeVolume = true } = options;
    await this.setFilter(settings.filter);
    await this.setLed(settings.led);
    const volumeAfterGain = await this.setGain(settings.gain);
    if (includeVolume) {
      const targetVolume = clampVolume(settings.volume);
      await this.setVolume(targetVolume);
      return {
        filter: settings.filter,
        led: settings.led,
        gain: settings.gain,
        volume: targetVolume,
      };
    }
    return {
      filter: settings.filter,
      led: settings.led,
      gain: settings.gain,
      volume: volumeAfterGain,
    };
  }
}
