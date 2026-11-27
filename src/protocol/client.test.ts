import { afterEach, describe, expect, it, vi } from 'vitest';
import { DawnProClient } from './client';
import { MockDawnProTransport, WebUsbTransport } from './transport';
import { DawnProError, classifyWebUsbError } from './errors';

afterEach(() => {
  vi.useRealTimers();
});

describe('WebUsbTransport', () => {
  it('opens without claiming any interface and only calls selectConfiguration when null', async () => {
    let isOpened = false;
    const fakeDevice = {
      productName: 'MOONDROP Dawn Pro',
      get opened() {
        return isOpened;
      },
      configuration: { configurationValue: 1 },
      open: vi.fn(async () => {
        isOpened = true;
      }),
      close: vi.fn(async () => {
        isOpened = false;
      }),
      selectConfiguration: vi.fn(async () => {}),
      claimInterface: vi.fn(async () => {}),
      controlTransferOut: vi.fn(async () => ({ status: 'ok', bytesWritten: 3 })),
      controlTransferIn: vi.fn(async () => ({
        status: 'ok',
        data: new DataView(new Uint8Array(7).buffer),
      })),
    } as unknown as USBDevice;

    const transport = new WebUsbTransport(fakeDevice, true);
    await transport.open();
    expect(fakeDevice.selectConfiguration).not.toHaveBeenCalled();
    expect(fakeDevice.claimInterface).not.toHaveBeenCalled();
  });

  it('calls selectConfiguration(1) when device.configuration is null without claiming interfaces', async () => {
    let isOpened = false;
    const fakeDevice = {
      productName: 'MOONDROP Dawn Pro',
      get opened() {
        return isOpened;
      },
      configuration: null,
      open: vi.fn(async () => {
        isOpened = true;
      }),
      close: vi.fn(async () => {
        isOpened = false;
      }),
      selectConfiguration: vi.fn(async () => {}),
      claimInterface: vi.fn(async () => {}),
      controlTransferOut: vi.fn(async () => ({ status: 'ok', bytesWritten: 3 })),
      controlTransferIn: vi.fn(async () => ({
        status: 'ok',
        data: new DataView(new Uint8Array(7).buffer),
      })),
    } as unknown as USBDevice;

    const transport = new WebUsbTransport(fakeDevice, true);
    await transport.open();
    expect(fakeDevice.open).toHaveBeenCalledTimes(1);
    expect(fakeDevice.selectConfiguration).toHaveBeenCalledWith(1);
    expect(fakeDevice.claimInterface).not.toHaveBeenCalled();
  });

  it('classifies Windows transfer NetworkError as windows_driver_required', async () => {
    const fakeDevice = {
      productName: 'MOONDROP Dawn Pro',
      opened: true,
      configuration: { configurationValue: 1 },
      open: vi.fn(async () => {}),
      close: vi.fn(async () => {}),
      controlTransferOut: vi.fn(async () => {
        throw new DOMException('A transfer error has occurred.', 'NetworkError');
      }),
    } as unknown as USBDevice;

    const transport = new WebUsbTransport(fakeDevice, true);
    await expect(
      transport.controlTransferOut(
        { requestType: 'vendor', recipient: 'other', request: 0xa0, value: 0, index: 0x09a0 },
        new Uint8Array([0xc0, 0xa5, 0xa3])
      )
    ).rejects.toMatchObject({ code: 'windows_driver_required' });
  });

  it('returns sliced Uint8Array bytes from controlTransferIn', async () => {
    const backing = new Uint8Array([0x99, 0xa0, 0xa5, 0xa2, 0x00, 0x48, 0x00, 0x00, 0x88]);
    const fakeDevice = {
      productName: 'MOONDROP Dawn Pro',
      opened: true,
      configuration: { configurationValue: 1 },
      open: vi.fn(async () => {}),
      close: vi.fn(async () => {}),
      controlTransferIn: vi.fn(async () => ({
        status: 'ok',
        data: new DataView(backing.buffer, 1, 7),
      })),
    } as unknown as USBDevice;

    const transport = new WebUsbTransport(fakeDevice, false);
    const data = await transport.controlTransferIn(
      { requestType: 'vendor', recipient: 'other', request: 0xa1, value: 0, index: 0x09a0 },
      7
    );
    expect(Array.from(data)).toEqual([0xa0, 0xa5, 0xa2, 0x00, 0x48, 0x00, 0x00]);
  });
});

describe('DawnProClient', () => {
  it('reads initial hardware state on connect with exact DawnPro-GUI bytes', async () => {
    const mock = new MockDawnProTransport({
      filter: 'Slow Roll-Off Phase Compensated',
      gain: 'High',
      led: 'Off',
      volume: 24,
    });
    const client = new DawnProClient(mock, { delayMs: 0 });
    const state = await client.connect();

    expect(state).toEqual({
      filter: 'Slow Roll-Off Phase Compensated',
      gain: 'High',
      led: 'Off',
      volume: 24,
    });
    expect(mock.log.map((e) => [e.dir, e.request, e.bytes])).toEqual([
      ['out', 0xa0, [0xc0, 0xa5, 0xa3]],
      ['in', 0xa1, 7],
      ['out', 0xa0, [0xc0, 0xa5, 0xa2]],
      ['in', 0xa1, 7],
    ]);
    expect(mock.log.every((e) => e.setup.requestType === 'vendor' && e.setup.recipient === 'other')).toBe(
      true
    );
    expect(mock.log.every((e) => e.setup.value === 0x0000 && e.setup.index === 0x09a0)).toBe(true);
  });

  it('setVolume sends 0x04 followed by OUT-only 0xA2 refresh (no IN)', async () => {
    const mock = new MockDawnProTransport();
    const client = new DawnProClient(mock, { delayMs: 0 });
    await client.connect();
    mock.clearLog();

    await client.setVolume(24);
    expect(mock.log.map((e) => [e.dir, e.request, e.bytes])).toEqual([
      ['out', 0xa0, [0xc0, 0xa5, 0x04, 0x48]],
      ['out', 0xa0, [0xc0, 0xa5, 0xa2]],
    ]);
  });

  it('setGain sends 0x02 followed by single 0xA2 + IN 7 and returns updated volume', async () => {
    const mock = new MockDawnProTransport({ gain: 'Low', volume: 30, volumeOnGainChange: 22 });
    const client = new DawnProClient(mock, { delayMs: 0 });
    await client.connect();
    mock.clearLog();

    const updatedVolume = await client.setGain('High');
    expect(updatedVolume).toBe(22);
    expect(mock.log.map((e) => [e.dir, e.request, e.bytes])).toEqual([
      ['out', 0xa0, [0xc0, 0xa5, 0x02, 0x01]],
      ['out', 0xa0, [0xc0, 0xa5, 0xa2]],
      ['in', 0xa1, 7],
    ]);
  });

  it('setFilter and setLed send exact single OUT packets', async () => {
    const mock = new MockDawnProTransport();
    const client = new DawnProClient(mock, { delayMs: 0 });
    await client.connect();
    mock.clearLog();

    await client.setFilter('Non-Oversampling');
    await client.setLed('Temporarily Off');

    expect(mock.log.map((e) => [e.dir, e.request, e.bytes])).toEqual([
      ['out', 0xa0, [0xc0, 0xa5, 0x01, 0x04]],
      ['out', 0xa0, [0xc0, 0xa5, 0x06, 0x01]],
    ]);
  });

  it('coalesces rapid volume drags without interleaving other commands', async () => {
    const mock = new MockDawnProTransport({ volume: 10 });
    const client = new DawnProClient(mock, { delayMs: 10 });
    await client.connect();
    mock.clearLog();

    const p1 = client.setVolume(15);
    const p2 = client.setVolume(20);
    const p3 = client.setVolume(25);
    const p4 = client.setVolume(40);
    const pLed = client.setLed('Off');
    await Promise.all([p1, p2, p3, p4, pLed]);

    const volumePayloads = mock.log
      .filter((e) => e.dir === 'out' && Array.isArray(e.bytes) && e.bytes[2] === 0x04)
      .map((e) => (e.bytes as number[])[3]);
    expect(volumePayloads.length).toBeLessThanOrEqual(2);
    expect(volumePayloads[volumePayloads.length - 1]).toBe(0x28); // level 40
    expect(mock.state.led).toBe('Off');

    // Verify every 0x04 write is immediately followed by 0xA2 before any other command
    const outCommands = mock.log.filter((e) => e.dir === 'out').map((e) => (e.bytes as number[])[2]);
    for (let i = 0; i < outCommands.length; i++) {
      if (outCommands[i] === 0x04) {
        expect(outCommands[i + 1]).toBe(0xa2);
      }
    }
  });

  it('coalesces rapid drags while an earlier volume write is already in flight', async () => {
    vi.useFakeTimers();
    const mock = new MockDawnProTransport({ volume: 0 });
    const client = new DawnProClient(mock, { delayMs: 100 });
    const connectPromise = client.connect();
    await vi.runAllTimersAsync();
    await connectPromise;
    mock.clearLog();

    // Advance past pacing window so p1 starts immediately
    await vi.advanceTimersByTimeAsync(150);

    const p1 = client.setVolume(5);
    // Flush microtasks so p1 sends 0x04 and begins waiting 100ms before 0xA2
    await vi.advanceTimersByTimeAsync(0);
    expect(mock.log).toHaveLength(1);

    const p2 = client.setVolume(18);
    const p3 = client.setVolume(32);
    const p4 = client.setVolume(55);
    const pFilter = client.setFilter('Slow Roll-Off Low Latency');

    await vi.runAllTimersAsync();
    await Promise.all([p1, p2, p3, p4, pFilter]);

    const volumePayloads = mock.log
      .filter((e) => e.dir === 'out' && Array.isArray(e.bytes) && e.bytes[2] === 0x04)
      .map((e) => (e.bytes as number[])[3]);
    expect(volumePayloads).toEqual([0x96, 0x0a]); // level 5 then coalesced level 55
    expect(mock.state.volume).toBe(55);
    expect(mock.state.filter).toBe('Slow Roll-Off Low Latency');
  });

  it('does not coalesce setVolume across queued setGain/setFilter/setLed commands', async () => {
    vi.useFakeTimers();
    const mock = new MockDawnProTransport({ gain: 'Low', volume: 5, volumeOnGainChange: 22 });
    const client = new DawnProClient(mock, { delayMs: 100 });
    const connectPromise = client.connect();
    await vi.runAllTimersAsync();
    await connectPromise;
    mock.clearLog();

    // Advance past pacing window so an earlier command starts immediately and stays in flight
    await vi.advanceTimersByTimeAsync(150);
    const inFlightRead = client.readSettings();
    await vi.advanceTimersByTimeAsync(0);

    const order: string[] = [];
    const pVolBefore = client.setVolume(10).then(() => {
      order.push('vol:10');
    });
    const pGain = client.setGain('High').then((v) => {
      order.push(`gain:${v}`);
      return v;
    });
    const pVolAfter = client.setVolume(40).then(() => {
      order.push('vol:40');
    });

    await vi.runAllTimersAsync();
    await Promise.all([inFlightRead, pVolBefore, pGain, pVolAfter]);

    expect(order).toEqual(['vol:10', 'gain:22', 'vol:40']);
    expect(mock.state.gain).toBe('High');
    expect(mock.state.volume).toBe(40);
  });

  it('paces transfers with configured delayMs between every USB transfer', async () => {
    vi.useFakeTimers();
    const mock = new MockDawnProTransport();
    const client = new DawnProClient(mock, { delayMs: 100 });

    const connectPromise = client.connect();
    // Transfer 1 (OUT 0xA3) executes immediately once microtasks flush
    await vi.advanceTimersByTimeAsync(0);
    expect(mock.log).toHaveLength(1);

    // Not yet 100ms -> Transfer 2 (IN 7) has not run
    await vi.advanceTimersByTimeAsync(99);
    expect(mock.log).toHaveLength(1);

    // At 100ms -> Transfer 2 runs
    await vi.advanceTimersByTimeAsync(1);
    expect(mock.log).toHaveLength(2);

    await vi.runAllTimersAsync();
    await connectPromise;
    expect(mock.log).toHaveLength(4);
  });

  it('rejects cleanly when unplugged mid-transfer and recovers after reconnect', async () => {
    const mock = new MockDawnProTransport();
    const client = new DawnProClient(mock, { delayMs: 0 });
    await client.connect();

    mock.injectError(new DawnProError('disconnected', 'Device disconnected'));
    await expect(client.setFilter('Non-Oversampling')).rejects.toMatchObject({ code: 'disconnected' });

    mock.injectError(null);
    const state = await client.readAll();
    expect(state.volume).toBeTypeOf('number');
  });

  it('rejects transfers after mock.disconnect() and recovers on connect()', async () => {
    const mock = new MockDawnProTransport({ volume: 24 });
    const client = new DawnProClient(mock, { delayMs: 0 });
    await client.connect();

    await mock.disconnect();
    await expect(client.setVolume(30)).rejects.toMatchObject({ code: 'disconnected' });

    const reconnected = await client.connect();
    expect(reconnected.volume).toBe(24);
  });

  it('applySettings applies filter, led, gain, and optionally volume in sequence', async () => {
    const mock = new MockDawnProTransport({
      filter: 'Fast Roll-Off Low Latency',
      gain: 'Low',
      led: 'On',
      volume: 20,
      volumeOnGainChange: 12,
    });
    const client = new DawnProClient(mock, { delayMs: 0 });
    await client.connect();
    mock.clearLog();

    const appliedWithVolume = await client.applySettings({
      filter: 'Non-Oversampling',
      led: 'Off',
      gain: 'High',
      volume: 35,
    });
    expect(appliedWithVolume).toEqual({
      filter: 'Non-Oversampling',
      led: 'Off',
      gain: 'High',
      volume: 35,
    });

    const appliedWithoutVolume = await client.applySettings(
      {
        filter: 'Slow Roll-Off Low Latency',
        led: 'Temporarily Off',
        gain: 'Low',
        volume: 50,
      },
      { includeVolume: false }
    );
    expect(appliedWithoutVolume).toEqual({
      filter: 'Slow Roll-Off Low Latency',
      led: 'Temporarily Off',
      gain: 'Low',
      volume: 12,
    });
  });

  it('rejects all coalesced setVolume caller promises cleanly on disconnect() without unhandled rejections', async () => {
    vi.useFakeTimers();
    const mock = new MockDawnProTransport({ volume: 10 });
    const client = new DawnProClient(mock, { delayMs: 100 });
    const connectPromise = client.connect();
    await vi.runAllTimersAsync();
    await connectPromise;
    mock.clearLog();

    await vi.advanceTimersByTimeAsync(150);
    const inFlightRead = client.readSettings();
    await vi.advanceTimersByTimeAsync(0);

    const p1 = client.setVolume(20);
    const p2 = client.setVolume(30);
    const p3 = client.setVolume(40);
    const settled = Promise.allSettled([inFlightRead, p1, p2, p3]);

    const disconnectPromise = client.disconnect();
    await vi.runAllTimersAsync();
    await disconnectPromise;

    const results = await settled;
    expect(results[0].status).toBe('fulfilled');
    for (const volResult of results.slice(1)) {
      expect(volResult.status).toBe('rejected');
      if (volResult.status === 'rejected') {
        expect(volResult.reason).toBeInstanceOf(DawnProError);
        expect((volResult.reason as DawnProError).code).toBe('disconnected');
      }
    }
  });

  it('rejects all coalesced setVolume caller promises cleanly on mid-queue USB transfer errors', async () => {
    vi.useFakeTimers();
    const mock = new MockDawnProTransport({ volume: 10 });
    const client = new DawnProClient(mock, { delayMs: 100 });
    const connectPromise = client.connect();
    await vi.runAllTimersAsync();
    await connectPromise;
    mock.clearLog();

    await vi.advanceTimersByTimeAsync(150);
    const inFlightRead = client.readSettings();
    await vi.advanceTimersByTimeAsync(0);

    const p1 = client.setVolume(22);
    const p2 = client.setVolume(33);
    const p3 = client.setVolume(44);
    const settled = Promise.allSettled([inFlightRead, p1, p2, p3]);

    mock.injectError(new DawnProError('transfer_failed', 'Mid-queue USB error'));
    await vi.runAllTimersAsync();

    const results = await settled;
    expect(results[0].status).toBe('rejected');
    for (const volResult of results.slice(1)) {
      expect(volResult.status).toBe('rejected');
      if (volResult.status === 'rejected') {
        expect(volResult.reason).toBeInstanceOf(DawnProError);
        expect((volResult.reason as DawnProError).code).toBe('transfer_failed');
      }
    }
  });
});

describe('classifyWebUsbError', () => {
  it('does not misclassify Darwin user agents as Windows while matching Windows/Win32/Win64', () => {
    const originalUaDescriptor = Object.getOwnPropertyDescriptor(navigator, 'userAgent');
    try {
      Object.defineProperty(navigator, 'userAgent', {
        value: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0; Darwin) AppleWebKit/537.36',
        configurable: true,
      });
      const macError = classifyWebUsbError(
        new DOMException('Transfer error', 'NetworkError'),
        'open'
      );
      expect(macError.code).toBe('transfer_failed');

      Object.defineProperty(navigator, 'userAgent', {
        value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        configurable: true,
      });
      const winError = classifyWebUsbError(
        new DOMException('Access denied', 'NetworkError'),
        'open'
      );
      expect(winError.code).toBe('windows_driver_required');
    } finally {
      if (originalUaDescriptor) {
        Object.defineProperty(navigator, 'userAgent', originalUaDescriptor);
      } else {
        delete (navigator as { userAgent?: string }).userAgent;
      }
    }
  });
});
