import { registerSW } from 'virtual:pwa-register';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface PWAState {
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isOnline: boolean;
}

type StateListener = (state: PWAState) => void;

export class PWAController {
  private deferredPrompt: BeforeInstallPromptEvent | null = null;
  private listeners = new Set<StateListener>();
  private state: PWAState;

  constructor() {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    const ua = window.navigator.userAgent.toLowerCase();
    const isIOS =
      /iphone|ipad|ipod/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

    this.state = {
      isInstallable: false,
      isInstalled: isStandalone,
      isIOS,
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    };

    this.initServiceWorker();
    this.bindEvents();
  }

  private initServiceWorker(): void {
    try {
      registerSW({
        immediate: true,
        onRegisteredSW() {
          // Service worker active for offline shell & installability
        },
      });
    } catch {
      // Fallback safely if SW registration is unavailable in embedded preview
    }
  }

  private bindEvents(): void {
    window.addEventListener('beforeinstallprompt', (event: Event) => {
      event.preventDefault();
      this.deferredPrompt = event as BeforeInstallPromptEvent;
      this.updateState({ isInstallable: true });
    });

    window.addEventListener('appinstalled', () => {
      this.deferredPrompt = null;
      this.updateState({ isInstalled: true, isInstallable: false });
    });

    window.addEventListener('online', () => this.updateState({ isOnline: true }));
    window.addEventListener('offline', () => this.updateState({ isOnline: false }));
  }

  private updateState(patch: Partial<PWAState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  public getState(): PWAState {
    return this.state;
  }

  public subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  public async promptInstall(): Promise<boolean> {
    if (!this.deferredPrompt) return false;
    await this.deferredPrompt.prompt();
    const { outcome } = await this.deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      this.deferredPrompt = null;
      this.updateState({ isInstalled: true, isInstallable: false });
      return true;
    }
    return false;
  }
}
