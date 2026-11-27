export type DawnProErrorCode =
  | 'unsupported_browser'
  | 'no_device_selected'
  | 'windows_driver_required'
  | 'transfer_failed'
  | 'disconnected'
  | 'invalid_response';

/**
 * Typed error for WebUSB lifecycle, transport, and protocol decoding failures.
 */
export class DawnProError extends Error {
  readonly code: DawnProErrorCode;
  readonly cause?: unknown;

  constructor(code: DawnProErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = 'DawnProError';
    this.code = code;
    this.cause = cause;
    Object.setPrototypeOf(this, DawnProError.prototype);
  }
}

function detectWindowsPlatform(): boolean {
  if (typeof navigator === 'undefined') {
    return false;
  }
  return /windows|win32|win64/i.test(navigator.userAgent ?? '');
}

function extractErrorDetails(error: unknown): { name: string; message: string } {
  if (error instanceof Error) {
    return { name: error.name, message: error.message };
  }
  if (typeof error === 'object' && error !== null) {
    const maybeName = 'name' in error ? String(error.name) : '';
    const maybeMessage = 'message' in error ? String(error.message) : '';
    return { name: maybeName, message: maybeMessage };
  }
  return { name: '', message: String(error ?? 'Unknown WebUSB error') };
}

/**
 * Maps raw WebUSB DOMExceptions and transport failures into actionable DawnProError codes.
 */
export function classifyWebUsbError(
  error: unknown,
  context: 'request' | 'open' | 'transfer',
  isWindows = detectWindowsPlatform()
): DawnProError {
  if (error instanceof DawnProError) {
    return error;
  }

  const { name, message } = extractErrorDetails(error);
  const lower = message.toLowerCase();

  if (context === 'request' && name === 'NotFoundError') {
    return new DawnProError('no_device_selected', 'No Dawn Pro device was selected.', error);
  }

  if (
    lower.includes('disconnected') ||
    lower.includes('device was lost') ||
    ((context === 'open' || context === 'transfer') &&
      (name === 'NotFoundError' || lower.includes('not found')))
  ) {
    return new DawnProError('disconnected', 'The Dawn Pro was disconnected.', error);
  }

  if (
    isWindows &&
    (context === 'open' || context === 'transfer') &&
    (name === 'NetworkError' || name === 'SecurityError')
  ) {
    return new DawnProError(
      'windows_driver_required',
      'Windows could not access Dawn Pro interface MI_02. Replace only Interface 2 (MI_02) with WinUSB in Zadig.',
      error
    );
  }

  return new DawnProError(
    'transfer_failed',
    message || 'WebUSB operation failed.',
    error
  );
}
