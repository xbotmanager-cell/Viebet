import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt: () => Promise<void>;
}

export type PWADeviceType = 'android' | 'iphone' | 'ipad' | 'desktop';
export type PWAInstallOutcome = 'idle' | 'prompting' | 'accepted' | 'dismissed';

interface StoreState {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  installOutcome: PWAInstallOutcome;
  swReady: boolean;
}

const listeners = new Set<() => void>();
let initialized = false;

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    nav.standalone === true
  );
}

const store: StoreState = {
  deferredPrompt: null,
  isInstalled: detectStandalone(),
  installOutcome: 'idle',
  swReady: false,
};

function notify() {
  listeners.forEach((listener) => listener());
}

export function markServiceWorkerReady() {
  if (!store.swReady) {
    store.swReady = true;
    notify();
  }
}

export function initPWAListeners() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  store.isInstalled = detectStandalone();

  const onBeforeInstallPrompt = (e: Event) => {
    e.preventDefault();
    store.deferredPrompt = e as BeforeInstallPromptEvent;
    store.installOutcome = 'idle';
    notify();
  };

  const onAppInstalled = () => {
    store.isInstalled = true;
    store.deferredPrompt = null;
    store.installOutcome = 'accepted';
    notify();
  };

  const mediaQuery = window.matchMedia('(display-mode: standalone)');
  const onDisplayModeChange = (e: MediaQueryListEvent) => {
    if (e.matches || detectStandalone()) {
      store.isInstalled = true;
      store.deferredPrompt = null;
      notify();
    }
  };

  window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
  window.addEventListener('appinstalled', onAppInstalled);
  if (typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', onDisplayModeChange);
  }

  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker.ready.then(() => {
      markServiceWorkerReady();
    });
  }
}

export function detectDeviceInfo(): {
  deviceType: PWADeviceType;
  isIOS: boolean;
  isIOSSafari: boolean;
  isAndroidChrome: boolean;
  isDesktopChromium: boolean;
  browserName: string;
} {
  if (typeof navigator === 'undefined') {
    return {
      deviceType: 'desktop',
      isIOS: false,
      isIOSSafari: false,
      isAndroidChrome: false,
      isDesktopChromium: false,
      browserName: 'Browser',
    };
  }

  const ua = navigator.userAgent.toLowerCase();
  const maxTouchPoints = navigator.maxTouchPoints ?? 0;

  const isIPhone = /iphone|ipod/.test(ua);
  const isIPad = /ipad/.test(ua) || (/macintosh/.test(ua) && maxTouchPoints > 1);
  const isAndroid = /android/.test(ua);

  let deviceType: PWADeviceType = 'desktop';
  if (isIPhone) {
    deviceType = 'iphone';
  } else if (isIPad) {
    deviceType = 'ipad';
  } else if (isAndroid) {
    deviceType = 'android';
  }

  const isIOS = deviceType === 'iphone' || deviceType === 'ipad';
  const isIOSSafari =
    isIOS &&
    /safari/.test(ua) &&
    !/crios|fxios|edgios|opios|duckduckgo|gsa/.test(ua);

  const isAndroidChrome =
    deviceType === 'android' &&
    (/chrome|chromium|edga|samsungbrowser|opr\//.test(ua) && !/firefox|fxios/.test(ua));

  const isDesktopChromium =
    deviceType === 'desktop' &&
    /chrome|chromium|edg\//.test(ua) &&
    !/opr\/|firefox/.test(ua);

  let browserName = 'your browser';
  if (/edg\//.test(ua) || /edgios|edga/.test(ua)) browserName = 'Microsoft Edge';
  else if (/samsungbrowser/.test(ua)) browserName = 'Samsung Internet';
  else if (/crios|chrome/.test(ua)) browserName = 'Google Chrome';
  else if (/firefox|fxios/.test(ua)) browserName = 'Firefox';
  else if (/safari/.test(ua)) browserName = 'Safari';

  return {
    deviceType,
    isIOS,
    isIOSSafari,
    isAndroidChrome,
    isDesktopChromium,
    browserName,
  };
}

export function usePWAInstall() {
  const [, setTick] = useState(0);

  useEffect(() => {
    initPWAListeners();
    const listener = () => setTick((t) => t + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const device = detectDeviceInfo();

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptEvent = store.deferredPrompt;
    if (!promptEvent) return 'unavailable';

    store.installOutcome = 'prompting';
    notify();

    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === 'accepted') {
        store.isInstalled = true;
        store.deferredPrompt = null;
        store.installOutcome = 'accepted';
        notify();
        return 'accepted';
      }
      store.deferredPrompt = null;
      store.installOutcome = 'dismissed';
      notify();
      return 'dismissed';
    } catch {
      store.installOutcome = 'idle';
      notify();
      return 'unavailable';
    }
  }, []);

  return {
    ...device,
    isInstalled: store.isInstalled,
    canPromptInstall: !!store.deferredPrompt && !store.isInstalled,
    installOutcome: store.installOutcome,
    swReady: store.swReady,
    promptInstall,
  };
}
