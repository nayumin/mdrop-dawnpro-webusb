import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { DISCLAIMER_STORAGE_KEY, SOURCE_REPO_URL } from './DisclaimerModal';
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
  const originalClipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  const originalMatchMediaDescriptor = Object.getOwnPropertyDescriptor(window, 'matchMedia');

  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    localStorage.setItem(DISCLAIMER_STORAGE_KEY, '1');
    delete document.documentElement.dataset.motion;
    delete document.documentElement.dataset.pageHidden;
  });

  afterEach(() => {
    cleanup();
    delete document.documentElement.dataset.motion;
    delete document.documentElement.dataset.pageHidden;
    if (originalClipboardDescriptor) {
      Object.defineProperty(navigator, 'clipboard', originalClipboardDescriptor);
    } else {
      delete (navigator as { clipboard?: Clipboard }).clipboard;
    }
    if (originalMatchMediaDescriptor) {
      Object.defineProperty(window, 'matchMedia', originalMatchMediaDescriptor);
    } else {
      delete (window as { matchMedia?: typeof window.matchMedia }).matchMedia;
    }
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
    await waitFor(() => expect(screen.getByText('30', { selector: 'output' })).toBeInTheDocument());

    fireEvent.keyDown(slider, { key: 'Home' });
    await waitFor(() => expect(screen.getByText('0', { selector: 'output' })).toBeInTheDocument());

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

    await waitFor(() =>
      expect(mock.state).toEqual({
        volume: 0,
        gain: 'High',
        led: 'Off',
        filter: 'Non-Oversampling',
      })
    );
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
    await waitFor(() =>
      expect(mock.state).toEqual({
        filter: 'Non-Oversampling',
        gain: 'Low',
        led: 'On',
        volume: 55,
      })
    );

    // Apply Night IEM with "Include volume" unchecked: volume stays 55 while other settings apply
    fireEvent.click(includeVolumeCheckbox);
    expect(includeVolumeCheckbox).not.toBeChecked();
    const nightCard = screen.getByText('Night IEM').closest('article');
    fireEvent.click(within(nightCard!).getByRole('button', { name: /apply/i }));
    await waitFor(() =>
      expect(mock.state).toEqual({
        filter: 'Slow Roll-Off Phase Compensated',
        gain: 'High',
        led: 'Off',
        volume: 55,
      })
    );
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
    expect(within(dialog).getAllByText(/CTUAC2/i).length).toBeGreaterThan(0);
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

  it('commits inline preset rename on Enter and cancels without changes on Escape', async () => {
    const fakeDevice = createFakeDevice();
    const mock = new MockDawnProTransport();
    const fakeUsb = createFakeUsb([fakeDevice]);

    render(<App usbOverride={fakeUsb} createTransport={() => mock} delayMs={0} />);
    await waitFor(() => expect(screen.getByText('Connected')).toBeInTheDocument());

    fireEvent.change(screen.getByPlaceholderText(/preset name/i), { target: { value: 'Travel' } });
    fireEvent.click(screen.getByRole('button', { name: /save preset/i }));
    expect(screen.getByText('Travel')).toBeInTheDocument();

    // Escape cancels rename without modifying preset name
    const card = screen.getByText('Travel').closest('article')!;
    fireEvent.click(within(card).getByRole('button', { name: /rename/i }));
    const renameInputOnEsc = within(card).getByLabelText(/new preset name/i);
    expect(renameInputOnEsc).toHaveFocus();
    fireEvent.change(renameInputOnEsc, { target: { value: 'Should Discard' } });
    fireEvent.keyDown(renameInputOnEsc, { key: 'Escape' });
    expect(screen.getByText('Travel')).toBeInTheDocument();
    expect(screen.queryByLabelText(/new preset name/i)).not.toBeInTheDocument();

    // Enter commits rename
    fireEvent.click(within(card).getByRole('button', { name: /rename/i }));
    const renameInputOnEnter = within(card).getByLabelText(/new preset name/i);
    fireEvent.change(renameInputOnEnter, { target: { value: 'Studio' } });
    fireEvent.keyDown(renameInputOnEnter, { key: 'Enter' });
    expect(screen.getByText('Studio')).toBeInTheDocument();
    expect(screen.queryByLabelText(/new preset name/i)).not.toBeInTheDocument();
  });

  it('shows inline storage error when QuotaExceededError happens on preset save or import', async () => {
    const fakeDevice = createFakeDevice();
    const mock = new MockDawnProTransport();
    const fakeUsb = createFakeUsb([fakeDevice]);

    render(<App usbOverride={fakeUsb} createTransport={() => mock} delayMs={0} />);
    await waitFor(() => expect(screen.getByText('Connected')).toBeInTheDocument());

    fireEvent.change(screen.getByPlaceholderText(/preset name/i), { target: { value: 'Keep Me' } });
    fireEvent.click(screen.getByRole('button', { name: /save preset/i }));
    expect(screen.getByText('Keep Me')).toBeInTheDocument();

    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });

    fireEvent.change(screen.getByPlaceholderText(/preset name/i), { target: { value: 'Overflow' } });
    fireEvent.click(screen.getByRole('button', { name: /save preset/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/storage/i);
    expect(screen.queryByText('Overflow')).not.toBeInTheDocument();
    expect(screen.getByText('Keep Me')).toBeInTheDocument();

    const validFile = new File(
      [
        JSON.stringify({
          version: 1,
          exportedAt: '2026-11-27T00:00:00Z',
          presets: [{ name: 'Desk', filter: 'Non-Oversampling', gain: 'Low', led: 'On', volume: 25 }],
        }),
      ],
      'presets.json',
      { type: 'application/json' }
    );
    const input = screen.getByLabelText(/import json/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [validFile] } });

    await waitFor(() =>
      expect(screen.getByText(/Failed to save imported presets to browser storage/i)).toBeInTheDocument()
    );
    expect(screen.queryByText('Desk')).not.toBeInTheDocument();
    expect(screen.getByText('Keep Me')).toBeInTheDocument();
  });

  it('does not mark Copy button as Copied when navigator.clipboard is unavailable and updates only when writeText resolves', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: undefined,
      configurable: true,
    });

    render(<App usbOverride={createFakeUsb([])} delayMs={0} />);
    fireEvent.click(screen.getByRole('button', { name: /setup help/i }));

    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('tab', { name: /linux/i }));

    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: /copy rule/i }));
    });
    expect(within(dialog).queryByText('Copied')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /copy rule/i })).toBeInTheDocument();

    const writeText = vi
      .fn()
      .mockRejectedValueOnce(new Error('Clipboard denied'))
      .mockResolvedValueOnce(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    // Rejected writeText must not show Copied
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: /copy rule/i }));
    });
    expect(within(dialog).queryByText('Copied')).not.toBeInTheDocument();

    // Resolved writeText shows Copied
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: /copy rule/i }));
    });
    expect(within(dialog).getByText('Copied')).toBeInTheDocument();

    // Closing and reopening resets Copied state
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /setup help/i }));
    const reopenedDialog = screen.getByRole('dialog');
    expect(within(reopenedDialog).queryByText('Copied')).not.toBeInTheDocument();
  });

  it('displays automated prebuilt setup.ps1 command and copyable Windows one-line revert command', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: undefined,
      configurable: true,
    });

    render(<App usbOverride={createFakeUsb([])} delayMs={0} />);
    fireEvent.click(screen.getByRole('button', { name: /setup help/i }));

    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('tab', { name: /windows/i }));

    expect(within(dialog).getByText(/irm https:\/\/mdrop\.nayu\.moe\/setup\.ps1 \| iex/i)).toBeInTheDocument();
    expect(
      within(dialog).getByText('& ([scriptblock]::Create((irm https://mdrop.nayu.moe/setup.ps1))) -Revert')
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/Attempt to remove the driver for this device/i)).toBeInTheDocument();

    // Unavailable clipboard must not show Copied
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: /copy setup command/i }));
      fireEvent.click(within(dialog).getByRole('button', { name: /copy revert command/i }));
    });
    expect(within(dialog).queryByText('Copied')).not.toBeInTheDocument();

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: /copy setup command/i }));
    });
    expect(writeText).toHaveBeenCalledWith('irm https://mdrop.nayu.moe/setup.ps1 | iex');
    expect(within(dialog).getByText('Copied')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: /copy revert command/i }));
    });
    expect(writeText).toHaveBeenCalledWith(
      '& ([scriptblock]::Create((irm https://mdrop.nayu.moe/setup.ps1))) -Revert'
    );
    expect(within(dialog).getAllByText('Copied')).toHaveLength(1);
  });

  it('renders a single main landmark across unsupported, disconnected, and connected views', async () => {
    render(<App usbOverride={undefined} />);
    expect(screen.getAllByRole('main')).toHaveLength(1);
    cleanup();

    render(<App usbOverride={createFakeUsb([])} delayMs={0} />);
    expect(screen.getAllByRole('main')).toHaveLength(1);
    cleanup();

    const fakeDevice = createFakeDevice();
    const mock = new MockDawnProTransport();
    render(
      <App
        usbOverride={createFakeUsb([fakeDevice])}
        createTransport={() => mock}
        delayMs={0}
      />
    );
    await waitFor(() => expect(screen.getByText('Connected')).toBeInTheDocument());
    expect(screen.getAllByRole('main')).toHaveLength(1);
  });

  it('times out when connecting to a hung Windows device and opens setup help dialog', async () => {
    const fakeDevice = createFakeDevice();
    const mock = new MockDawnProTransport();
    vi.spyOn(mock, 'open').mockImplementation(() => new Promise<void>(() => undefined));
    const fakeUsb = createFakeUsb([], async () => fakeDevice);

    render(
      <App
        usbOverride={fakeUsb}
        createTransport={() => mock}
        delayMs={0}
        connectTimeoutMs={40}
        isWindows={true}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /connect dawn pro/i }));

    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
    expect(screen.getByText('Disconnected')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/timed out/i);
    expect(screen.getByRole('button', { name: /open setup guide/i })).toBeInTheDocument();
  });

  it('shows first-visit source review disclaimer, persists acknowledgment, and can be reopened from footer', () => {
    localStorage.removeItem(DISCLAIMER_STORAGE_KEY);

    render(<App usbOverride={createFakeUsb([])} delayMs={0} />);

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/read the source code before using/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/not responsible/i)).toBeInTheDocument();

    const repoLinks = within(dialog).getAllByRole('link');
    expect(repoLinks.some((link) => link.getAttribute('href') === SOURCE_REPO_URL)).toBe(true);
    expect(repoLinks.every((link) => link.getAttribute('target') === '_blank')).toBe(true);

    fireEvent.click(within(dialog).getByRole('button', { name: /i understand, continue/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(localStorage.getItem(DISCLAIMER_STORAGE_KEY)).toBe('1');

    // Reload / re-render stays dismissed
    cleanup();
    render(<App usbOverride={createFakeUsb([])} delayMs={0} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Footer button reopens disclaimer
    fireEvent.click(screen.getByRole('button', { name: /disclaimer/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('still dismisses disclaimer modal when localStorage.setItem throws', () => {
    localStorage.removeItem(DISCLAIMER_STORAGE_KEY);
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });

    render(<App usbOverride={createFakeUsb([])} delayMs={0} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /i understand, continue/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('traps focus inside SetupHelpModal, moves initial focus inside, and restores trigger focus on Escape', () => {
    render(<App usbOverride={createFakeUsb([])} delayMs={0} />);

    const trigger = screen.getByRole('button', { name: /setup help/i });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog');
    expect(dialog.contains(document.activeElement)).toBe(true);

    const firstButton = within(dialog).getByRole('button', { name: /close setup guide/i });
    const lastButton = within(dialog).getByRole('button', { name: /^close$/i });

    lastButton.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(firstButton).toHaveFocus();

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(lastButton).toHaveFocus();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('supports WAI-ARIA tabpanel associations and ArrowLeft/ArrowRight navigation in SetupHelpModal', () => {
    render(<App usbOverride={createFakeUsb([])} delayMs={0} />);
    fireEvent.click(screen.getByRole('button', { name: /setup help/i }));

    const dialog = screen.getByRole('dialog');
    const tablist = within(dialog).getByRole('tablist');
    const windowsTab = within(dialog).getByRole('tab', { name: /windows/i });
    const linuxTab = within(dialog).getByRole('tab', { name: /linux/i });

    expect(windowsTab).toHaveAttribute('aria-controls', 'setup-panel-windows');
    expect(linuxTab).toHaveAttribute('aria-controls', 'setup-panel-linux');

    fireEvent.click(windowsTab);
    expect(within(dialog).getByRole('tabpanel')).toHaveAttribute(
      'aria-labelledby',
      'setup-tab-windows'
    );

    windowsTab.focus();
    fireEvent.keyDown(tablist, { key: 'ArrowRight' });
    expect(linuxTab).toHaveAttribute('aria-selected', 'true');
    expect(linuxTab).toHaveFocus();
    expect(within(dialog).getByRole('tabpanel')).toHaveAttribute(
      'aria-labelledby',
      'setup-tab-linux'
    );

    fireEvent.keyDown(tablist, { key: 'ArrowLeft' });
    expect(windowsTab).toHaveAttribute('aria-selected', 'true');
    expect(windowsTab).toHaveFocus();
  });

  it('toggles page animations via footer control, persists nayumi-motion, and locks to OS reduced motion', () => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: vi.fn(() => ({
        matches: false,
        media: '(prefers-reduced-motion: reduce)',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });

    render(<App usbOverride={createFakeUsb([])} delayMs={0} />);

    const toggleBtn = screen.getByRole('button', { name: /pause animations/i });
    expect(document.documentElement.dataset.motion).toBe('on');

    fireEvent.click(toggleBtn);
    expect(screen.getByRole('button', { name: /resume animations/i })).toBeInTheDocument();
    expect(document.documentElement.dataset.motion).toBe('off');
    expect(localStorage.getItem('nayumi-motion')).toBe('off');

    cleanup();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: vi.fn(() => ({
        matches: true,
        media: '(prefers-reduced-motion: reduce)',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });

    render(<App usbOverride={createFakeUsb([])} delayMs={0} />);
    const lockedBtn = screen.getByRole('button', { name: /motion off \(device\)/i });
    expect(lockedBtn).toBeDisabled();
    expect(document.documentElement.dataset.motion).toBe('off');
  });

  it('renders header and footer navigation links pointing to nayu.moe Works', () => {
    render(<App usbOverride={createFakeUsb([])} delayMs={0} />);

    const worksLinks = screen.getAllByRole('link', { name: /works/i });
    expect(worksLinks).toHaveLength(2);
    for (const link of worksLinks) {
      expect(link).toHaveAttribute('href', 'https://nayu.moe/#works');
      expect(link).toHaveAttribute('target', '_blank');
    }
  });

  it('allocates auto width for Temporarily Off LED control and keeps PresetsPanel header and input shrinkable at lg breakpoint', async () => {
    const fakeDevice = createFakeDevice();
    const mock = new MockDawnProTransport();
    render(
      <App
        usbOverride={createFakeUsb([fakeDevice])}
        createTransport={() => mock}
        delayMs={0}
      />
    );
    await waitFor(() => expect(screen.getByText('Connected')).toBeInTheDocument());

    const ledGroup = screen.getByRole('group', { name: /led mode/i });
    expect(ledGroup.className).not.toContain('sm:grid-cols-3');
    expect(ledGroup.className).toContain('sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]');

    const presetsHeading = screen.getByRole('heading', { name: /sound profiles & presets/i });
    const presetsHeaderRow = presetsHeading.closest('div')?.parentElement;
    expect(presetsHeaderRow?.className).toContain('lg:flex-col');
    expect(presetsHeaderRow?.className).toContain('xl:flex-row');

    const presetInput = screen.getByPlaceholderText(/preset name/i);
    expect(presetInput.className).toContain('min-w-0');
    expect(presetInput.className).toContain('min-h-[44px]');
    expect(presetInput.className).toContain('sm:flex-1');
    expect(presetInput.className.split(/\s+/)).not.toContain('flex-1');
  });

  it('preserves Import JSON focus-within ring, wrapping Gain group, and enabled-only hover styles', async () => {
    const fakeDevice = createFakeDevice();
    const mock = new MockDawnProTransport({ gain: 'Low', led: 'On' });
    render(
      <App
        usbOverride={createFakeUsb([fakeDevice])}
        createTransport={() => mock}
        delayMs={0}
      />
    );
    await waitFor(() => expect(screen.getByText('Connected')).toBeInTheDocument());

    const importLabel = screen.getByLabelText(/import json/i).closest('label');
    expect(importLabel?.className).toContain('focus-within:outline-2');

    const gainGroup = screen.getByRole('group', { name: /gain mode/i });
    expect(gainGroup.className).toContain('flex-wrap');

    const highGainButton = screen.getByRole('button', { name: /high gain/i });
    expect(highGainButton.className).toContain('enabled:hover:border-ink');

    const ledOffButton = screen.getByRole('button', { name: /^Off$/i });
    expect(ledOffButton.className).toContain('enabled:hover:border-ink');

    const nosFilterButton = screen.getByRole('button', { name: /Non-Oversampling/i });
    expect(nosFilterButton.className).toContain('enabled:hover:bg-ground/60');
  });

  it('keeps controls enabled during focus sync and does not discard or flash on the first click', async () => {
    const fakeDevice = createFakeDevice();
    const mock = new MockDawnProTransport({
      gain: 'Low',
      led: 'On',
      filter: 'Fast Roll-Off Low Latency',
      volume: 24,
    });

    render(
      <App
        usbOverride={createFakeUsb([fakeDevice])}
        createTransport={() => mock}
        delayMs={0}
      />
    );
    await waitFor(() => expect(screen.getByText('24')).toBeInTheDocument());

    const origIn = mock.controlTransferIn.bind(mock);
    let releaseFirstFocusIn!: () => void;
    let focusInStarted = false;
    let interceptNextIn = true;
    vi.spyOn(mock, 'controlTransferIn').mockImplementation(async (setup, length) => {
      if (interceptNextIn) {
        interceptNextIn = false;
        focusInStarted = true;
        await new Promise<void>((resolve) => {
          releaseFirstFocusIn = resolve;
        });
      }
      return origIn(setup, length);
    });

    // Simulate clicking after refresh when the window gains focus mid-click
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });

    await waitFor(() => expect(focusInStarted).toBe(true));

    const highGainBtn = screen.getByRole('button', { name: /high gain/i });
    const ledOffBtn = screen.getByRole('button', { name: /^Off$/i });
    const filterBtn = screen.getByRole('button', { name: /Non-Oversampling/i });
    const syncBtn = screen.getByRole('button', { name: /^Sync$/i });

    expect(highGainBtn).not.toBeDisabled();
    expect(ledOffBtn).not.toBeDisabled();
    expect(filterBtn).not.toBeDisabled();
    expect(syncBtn).not.toBeDisabled();

    // First click executes immediately without getting swallowed or disabling the UI
    fireEvent.click(highGainBtn);
    expect(highGainBtn).toHaveAttribute('aria-pressed', 'true');
    expect(highGainBtn).not.toBeDisabled();
    expect(ledOffBtn).not.toBeDisabled();

    await act(async () => {
      releaseFirstFocusIn();
    });

    await waitFor(() => expect(mock.state.gain).toBe('High'));
    expect(highGainBtn).toHaveAttribute('aria-pressed', 'true');
  });
});
