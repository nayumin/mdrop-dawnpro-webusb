import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export const MOTION_STORAGE_KEY = 'nayumi-motion';

export interface MotionPreferenceState {
  motionEnabled: boolean;
  reducedByDevice: boolean;
  toggleMotion: () => boolean;
}

function readPausedPreference(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    return window.localStorage.getItem(MOTION_STORAGE_KEY) === 'off';
  } catch {
    return false;
  }
}

function writePausedPreference(paused: boolean): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(MOTION_STORAGE_KEY, paused ? 'off' : 'on');
  } catch {
    // Restricted storage or QuotaExceededError must not block in-memory toggle.
  }
}

function getReducedMotionQuery(): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return null;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)');
}

function syncPageHiddenAttribute(): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.pageHidden = document.hidden ? 'true' : 'false';
  }
}

/**
 * Synchronizes `data-motion` and `data-page-hidden` before the first React paint
 * so paused motion never flashes an animated first frame.
 */
export function applyInitialMotionPreference(): void {
  if (typeof document === 'undefined') {
    return;
  }
  const paused = readPausedPreference();
  const reduced = getReducedMotionQuery()?.matches ?? false;
  document.documentElement.dataset.motion = !paused && !reduced ? 'on' : 'off';
  syncPageHiddenAttribute();
}

/**
 * Mirrors `nayumi-site` motion preferences (`nayumi-motion` in localStorage,
 * `prefers-reduced-motion: reduce`, `html[data-motion="on"|"off"]`, and
 * `html[data-page-hidden="true"|"false"]`).
 */
export function useMotionPreference(): MotionPreferenceState {
  const [paused, setPaused] = useState<boolean>(() => readPausedPreference());
  const [reducedByDevice, setReducedByDevice] = useState<boolean>(
    () => getReducedMotionQuery()?.matches ?? false
  );

  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const motionEnabled = !paused && !reducedByDevice;

  useLayoutEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.motion = motionEnabled ? 'on' : 'off';
    }
  }, [motionEnabled]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const mediaQuery = getReducedMotionQuery();
    const handleMediaChange = (event: MediaQueryListEvent) => {
      setReducedByDevice(event.matches);
    };

    const syncFromStorage = () => {
      const nextPaused = readPausedPreference();
      pausedRef.current = nextPaused;
      setPaused(nextPaused);
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === MOTION_STORAGE_KEY || event.key === null) {
        syncFromStorage();
      }
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        syncFromStorage();
      }
    };

    const handleVisibilityChange = () => {
      syncPageHiddenAttribute();
    };

    if (mediaQuery) {
      setReducedByDevice(mediaQuery.matches);
      if (typeof mediaQuery.addEventListener === 'function') {
        mediaQuery.addEventListener('change', handleMediaChange);
      }
    }

    syncPageHiddenAttribute();
    window.addEventListener('storage', handleStorage);
    window.addEventListener('pageshow', handlePageShow);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (mediaQuery && typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', handleMediaChange);
      }
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('pageshow', handlePageShow);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const toggleMotion = useCallback((): boolean => {
    if (reducedByDevice) {
      return false;
    }
    const nextPaused = !pausedRef.current;
    pausedRef.current = nextPaused;
    writePausedPreference(nextPaused);
    setPaused(nextPaused);
    return true;
  }, [reducedByDevice]);

  return {
    motionEnabled,
    reducedByDevice,
    toggleMotion,
  };
}
