import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { DawnProError } from '../protocol/errors';
import { MockDawnProTransport } from '../protocol/transport';
import { STORAGE_KEY } from '../storage/presets';

function createFakeDevice(productName = 'MOONDROP Dawn Pro'): USBDevice {
  return {
    vendorId: 0x2fc6,
    productId: 0xf06a,
    productName,
  } as USBDevice;
}

function createFakeUsb(devices: USBDevice[] = [], requestDeviceImpl?: () => Promise<USBDevice>): USB {
  return {
    getDevices: vi.fn(async () => devices),
    requestDevice: vi.fn(requestDeviceImpl ?? (async () => devices[0] ?? createFakeDevice())),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  } as unknown as USB;
}

describe('App integration', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('shows Chromium compatibility notice when WebUSB is missing', () => {
    render(<App usbOverride={undefined} />);
    expect(screen.getByText(/WebUSB/i)).toBeInTheDocument();
    expect(screen.getByText(/Chrome|Edge/i)).toBeInTheDocument();
  });

  it('stays quietly disconnected with no error banner or modal when WebUSB picker is cancelled', async () => {
    const cancelledError = Object.assign(new Error('No device selected.'), { name: 'NotFoundError' });
    const fakeUsb = createFakeUsb([], async () => {
      throw cancelledError;
    });

    render(<App usbOverride={fakeUsb} delayMs={0} />);
    fireEvent.click(screen.getByRole('button', { name: /connect dawn pro/i }));

    await waitFor(() => expect(fakeUsb.requestDevice).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Disconnected')).toBeInTheDocument();
  });

  it('renders live DAC state, updates volume, gain, LED, and filter interactively', async () => {
    const fakeDevice = createFakeDevice();
    const mock = new MockDawnProTransport({
      filter: 'Slow Roll-Off Phase Compensated',
      gain: 'Low',
      led: 'On',
      volume: 24,
    });
    const fakeUsb = createFakeUsb([fakeDevice]);

    render(<App usbOverride={fakeUsb} createTransport={() => mock} delayMs={0} />);

    await waitFor(() => expect(screen.getByText('24')).toBeInTheDocument());

    // VolumeControl: + button, slider, and keyboard Home
    mock.clearLog();
    fireEvent.click(screen.getByRole('button', { name: /increase volume/i }));
    await waitFor(() => expect(screen.getByText('25')).toBeInTheDocument());

    const slider = screen.getByRole('slider', { name: /hardware volume/i });
    fireEvent.change(slider, { target: { value: '30' } });
    await waitFor(() => expect(screen.getByText('30')).toBeInTheDocument());

    fireEvent.keyDown(slider, { key: 'Home' });
    await waitFor(() => expect(screen.getByText('0')).toBeInTheDocument());

    // ControlPanel: Gain toggle
    fireEvent.click(screen.getByRole('button', { name: /high gain/i }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /high gain/i })).toHaveAttribute('aria-pressed', 'true')
    );

    // ControlPanel: LED toggle
    fireEvent.click(screen.getByRole('button', { name: /^Off$/i }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /^Off$/i })).toHaveAttribute('aria-pressed', 'true')
    );

    // ControlPanel: Filter selection
    fireEvent.click(screen.getByRole('button', { name: /Non-Oversampling/i }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Non-Oversampling/i })).toHaveAttribute(
        'aria-pressed',
        'true'
      )
    );

    expect(mock.state).toEqual({
      volume: 0,
      gain: 'High',
      led: 'Off',
      filter: 'Non-Oversampling',
    });
  });

  it('renders live DAC state, saves and applies a preset, and never writes hardware on JSON import', async () => {
    const fakeDevice = createFakeDevice();
    const mock = new MockDawnProTransport({
      filter: 'Slow Roll-Off Phase Compensated',
      gain: 'High',
      led: 'Off',
      volume: 24,
    });
    const fakeUsb = createFakeUsb([fakeDevice]);

    render(<App usbOverride={fakeUsb} createTransport={() => mock} delayMs={0} />);

    await waitFor(() => expect(screen.getByText('24')).toBeInTheDocument());

    fireEvent.change(screen.getByPlaceholderText(/preset name/i), { target: { value: 'Night IEM' } });
    fireEvent.click(screen.getByRole('button', { name: /save preset/i }));
    expect(screen.getByText('Night IEM')).toBeInTheDocument();

    mock.clearLog();
    const jsonFile = new File(
      [
        JSON.stringify({
          version: 1,
          exportedAt: '2026-11-27T00:00:00Z',
          presets: [{ name: 'Desk', filter: 'Non-Oversampling', gain: 'Low', led: 'On', volume: 55 }],
        }),
      ],
      'presets.json',
      { type: 'application/json' }
    );
    const input = screen.getByLabelText(/import json/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [jsonFile] } });

    await waitFor(() => expect(screen.getByText('Desk')).toBeInTheDocument());
    expect(mock.log).toHaveLength(0); // Import never triggers USB writes

    // Verify Desk card displays volume and gain before applying
    const deskCard = screen.getByText('Desk').closest('article');
    expect(deskCard).not.toBeNull();
    expect(within(deskCard!).getByText(/Vol 55/i)).toBeInTheDocument();
    expect(within(deskCard!).getByText(/Low Gain/i)).toBeInTheDocument();

    // Apply Desk with "Include volume" checked (default)
    const includeVolumeCheckbox = screen.getByRole('checkbox', { name: /include volume/i });
    expect(includeVolumeCheckbox).toBeChecked();
    fireEvent.click(within(deskCard!).getByRole('button', { name: /apply/i }));
    await waitFor(() => expect(screen.getByText('55')).toBeInTheDocument());
    expect(mock.state).toEqual({
      filter: 'Non-Oversampling',
      gain: 'Low',
      led: 'On',
      volume: 55,
    });

    // Apply Night IEM with "Include volume" unchecked: volume stays 55 while other settings apply
    fireEvent.click(includeVolumeCheckbox);
    expect(includeVolumeCheckbox).not.toBeChecked();
    const nightCard = screen.getByText('Night IEM').closest('article');
    fireEvent.click(within(nightCard!).getByRole('button', { name: /apply/i }));
    await waitFor(() => expect(mock.state.gain).toBe('High'));
    expect(mock.state).toEqual({
      filter: 'Slow Roll-Off Phase Compensated',
      gain: 'High',
      led: 'Off',
      volume: 55,
    });
  });

  it('shows inline validation feedback on malformed JSON import without wiping existing presets or touching hardware', async () => {
    const fakeDevice = createFakeDevice();
    const mock = new MockDawnProTransport({
      filter: 'Fast Roll-Off Low Latency',
      gain: 'Low',
      led: 'On',
      volume: 20,
    });
    const fakeUsb = createFakeUsb([fakeDevice]);

    render(<App usbOverride={fakeUsb} createTransport={() => mock} delayMs={0} />);
    await waitFor(() => expect(screen.getByText('20')).toBeInTheDocument());

    fireEvent.change(screen.getByPlaceholderText(/preset name/i), { target: { value: 'Keep Me' } });
    fireEvent.click(screen.getByRole('button', { name: /save preset/i }));
    expect(screen.getByText('Keep Me')).toBeInTheDocument();

    mock.clearLog();
    const badFile = new File(['{not valid json'], 'broken.json', { type: 'application/json' });
    const input = screen.getByLabelText(/import json/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [badFile] } });

    await waitFor(() => expect(screen.getByText(/invalid json file/i)).toBeInTheDocument());
    expect(screen.getByText('Keep Me')).toBeInTheDocument();
    expect(localStorage.getItem(STORAGE_KEY)).toContain('Keep Me');
    expect(mock.log).toHaveLength(0);
  });

  it('supports renaming and deleting presets and exporting JSON', async () => {
    const fakeDevice = createFakeDevice();
    const mock = new MockDawnProTransport();
    const fakeUsb = createFakeUsb([fakeDevice]);

    const createObjectURL = vi.fn(() => 'blob:mock-presets');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    render(<App usbOverride={fakeUsb} createTransport={() => mock} delayMs={0} />);
    await waitFor(() => expect(screen.getByText('Connected')).toBeInTheDocument());

    fireEvent.change(screen.getByPlaceholderText(/preset name/i), { target: { value: 'Travel' } });
    fireEvent.click(screen.getByRole('button', { name: /save preset/i }));
    expect(screen.getByText('Travel')).toBeInTheDocument();

    // Rename
    const card = screen.getByText('Travel').closest('article')!;
    fireEvent.click(within(card).getByRole('button', { name: /rename/i }));
    const renameInput = within(card).getByLabelText(/new preset name/i);
    fireEvent.change(renameInput, { target: { value: 'Commute' } });
    fireEvent.click(within(card).getByRole('button', { name: /^save$/i }));
    expect(screen.getByText('Commute')).toBeInTheDocument();

    // Export JSON
    fireEvent.click(screen.getByRole('button', { name: /export json/i }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-presets');

    // Delete
    const renamedCard = screen.getByText('Commute').closest('article')!;
    fireEvent.click(within(renamedCard).getByRole('button', { name: /delete/i }));
    expect(screen.queryByText('Commute')).not.toBeInTheDocument();
  });

  it('opens Windows Zadig MI_02 help modal automatically on windows_driver_required and supports Linux udev tab + copy + Escape', async () => {
    const fakeDevice = createFakeDevice();
    const mock = new MockDawnProTransport();
    mock.injectError(new DawnProError('windows_driver_required', 'WinUSB needed'));
    const fakeUsb = createFakeUsb([], async () => fakeDevice);

    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    render(<App usbOverride={fakeUsb} createTransport={() => mock} delayMs={0} />);
    fireEvent.click(screen.getByRole('button', { name: /connect dawn pro/i }));

    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getAllByText(/MI_02/i).length).toBeGreaterThan(0);
    expect(within(dialog).getAllByText(/2FC6 F06A 02/i).length).toBeGreaterThan(0);
    expect(within(dialog).getByText(/CTUAC2/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/usbccgp/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/Device Manager/i)).toBeInTheDocument();

    // Switch to Linux tab and copy udev rule
    fireEvent.click(within(dialog).getByRole('tab', { name: /linux/i }));
    expect(within(dialog).getByText(/\/etc\/udev\/rules\.d\/99-dawn-pro\.rules/)).toBeInTheDocument();
    expect(
      within(dialog).getByText(/SUBSYSTEM=="usb", ATTRS\{idVendor\}=="2fc6", MODE="0666"/)
    ).toBeInTheDocument();

    const copyButtons = within(dialog).getAllByRole('button', { name: /copy/i });
    await act(async () => {
      fireEvent.click(copyButtons[0]);
    });
    expect(writeText).toHaveBeenCalledWith(
      'SUBSYSTEM=="usb", ATTRS{idVendor}=="2fc6", MODE="0666"'
    );

    // Escape closes the modal
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
