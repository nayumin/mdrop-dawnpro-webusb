import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MOTION_STORAGE_KEY,
  applyInitialMotionPreference,
  useMotionPreference,
} from './useMotionPreference';

type MediaChangeListener = (event: MediaQueryListEvent) => void;

function installMatchMediaMock(initialMatches = false) {
  let matches = initialMatches;
  const listeners = new Set<MediaChangeListener>();

  const mql = {
    get matches() {
      return matches;
    },
    media: '(prefers-reduced-motion: reduce)',
    onchange: null,
    addEventListener: vi.fn((type: string, cb: MediaChangeListener) => {
      if (type === 'change') {
        listeners.add(cb);
      }
    }),
    removeEventListener: vi.fn((type: string, cb: MediaChangeListener) => {
      if (type === 'change') {
        listeners.delete(cb);
      }
    }),
    dispatchEvent: vi.fn(),
  } as unknown as MediaQueryList;

  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn(() => mql),
  });

  return {
    setMatches(next: boolean) {
      matches = next;
      const evt = { matches: next, media: '(prefers-reduced-motion: reduce)' } as MediaQueryListEvent;
      for (const cb of listeners) {
        cb(evt);
      }
    },
  };
}

describe('useMotionPreference', () => {
  const originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
  const originalHidden = Object.getOwnPropertyDescriptor(document, 'hidden');

  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    delete document.documentElement.dataset.motion;
    delete document.documentElement.dataset.pageHidden;
  });

  afterEach(() => {
    cleanup();
    delete document.documentElement.dataset.motion;
    delete document.documentElement.dataset.pageHidden;
    if (originalMatchMedia) {
      Object.defineProperty(window, 'matchMedia', originalMatchMedia);
    } else {
      delete (window as { matchMedia?: typeof window.matchMedia }).matchMedia;
    }
    if (originalHidden) {
      Object.defineProperty(document, 'hidden', originalHidden);
    } else {
      delete (document as { hidden?: boolean }).hidden;
    }
  });

  it('enables motion by default and sets document.documentElement.dataset.motion to on', () => {
    installMatchMediaMock(false);

    const { result } = renderHook(() => useMotionPreference());

    expect(result.current.motionEnabled).toBe(true);
    expect(result.current.reducedByDevice).toBe(false);
    expect(document.documentElement.dataset.motion).toBe('on');
  });

  it('restores paused state when nayumi-motion is set to off in localStorage', () => {
    installMatchMediaMock(false);
    localStorage.setItem(MOTION_STORAGE_KEY, 'off');

    const { result } = renderHook(() => useMotionPreference());

    expect(result.current.motionEnabled).toBe(false);
    expect(result.current.reducedByDevice).toBe(false);
    expect(document.documentElement.dataset.motion).toBe('off');
  });

  it('toggles motion preference, updates dataset.motion, and persists to localStorage', () => {
    installMatchMediaMock(false);

    const { result } = renderHook(() => useMotionPreference());

    let toggled = false;
    act(() => {
      toggled = result.current.toggleMotion();
    });

    expect(toggled).toBe(true);
    expect(result.current.motionEnabled).toBe(false);
    expect(document.documentElement.dataset.motion).toBe('off');
    expect(localStorage.getItem(MOTION_STORAGE_KEY)).toBe('off');

    act(() => {
      toggled = result.current.toggleMotion();
    });

    expect(toggled).toBe(true);
    expect(result.current.motionEnabled).toBe(true);
    expect(document.documentElement.dataset.motion).toBe('on');
    expect(localStorage.getItem(MOTION_STORAGE_KEY)).toBe('on');
  });

  it('enforces device prefers-reduced-motion: reduce and returns false from toggleMotion', () => {
    const media = installMatchMediaMock(true);

    const { result } = renderHook(() => useMotionPreference());

    expect(result.current.motionEnabled).toBe(false);
    expect(result.current.reducedByDevice).toBe(true);
    expect(document.documentElement.dataset.motion).toBe('off');

    let toggled = true;
    act(() => {
      toggled = result.current.toggleMotion();
    });

    expect(toggled).toBe(false);
    expect(result.current.motionEnabled).toBe(false);

    act(() => {
      media.setMatches(false);
    });

    expect(result.current.reducedByDevice).toBe(false);
    expect(result.current.motionEnabled).toBe(true);
    expect(document.documentElement.dataset.motion).toBe('on');
  });

  it('survives throwing localStorage on initial read and on toggle', () => {
    installMatchMediaMock(false);
    vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });

    const { result } = renderHook(() => useMotionPreference());

    expect(result.current.motionEnabled).toBe(true);
    expect(document.documentElement.dataset.motion).toBe('on');

    let toggled = false;
    act(() => {
      toggled = result.current.toggleMotion();
    });

    expect(toggled).toBe(true);
    expect(result.current.motionEnabled).toBe(false);
    expect(document.documentElement.dataset.motion).toBe('off');
  });

  it('syncs motion state when storage event updates nayumi-motion across tabs', () => {
    installMatchMediaMock(false);

    const { result } = renderHook(() => useMotionPreference());
    expect(result.current.motionEnabled).toBe(true);

    act(() => {
      localStorage.setItem(MOTION_STORAGE_KEY, 'off');
      window.dispatchEvent(
        new StorageEvent('storage', { key: MOTION_STORAGE_KEY, newValue: 'off' })
      );
    });

    expect(result.current.motionEnabled).toBe(false);
    expect(document.documentElement.dataset.motion).toBe('off');

    act(() => {
      localStorage.setItem(MOTION_STORAGE_KEY, 'on');
      window.dispatchEvent(
        new StorageEvent('storage', { key: MOTION_STORAGE_KEY, newValue: 'on' })
      );
    });

    expect(result.current.motionEnabled).toBe(true);
    expect(document.documentElement.dataset.motion).toBe('on');
  });

  it('applies initial motion and hidden attributes synchronously before first render', () => {
    installMatchMediaMock(false);
    localStorage.setItem(MOTION_STORAGE_KEY, 'off');
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });

    applyInitialMotionPreference();

    expect(document.documentElement.dataset.motion).toBe('off');
    expect(document.documentElement.dataset.pageHidden).toBe('true');
  });

  it('tracks document visibilitychange via data-page-hidden and removes listener on unmount', () => {
    installMatchMediaMock(false);
    let hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });

    const { unmount } = renderHook(() => useMotionPreference());
    expect(document.documentElement.dataset.pageHidden).toBe('false');

    act(() => {
      hidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(document.documentElement.dataset.pageHidden).toBe('true');

    act(() => {
      hidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(document.documentElement.dataset.pageHidden).toBe('false');

    unmount();
    act(() => {
      hidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(document.documentElement.dataset.pageHidden).toBe('false');
  });
});
