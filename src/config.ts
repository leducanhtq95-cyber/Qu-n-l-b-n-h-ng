export type PlatformTab = 'desktop' | 'android' | 'ios' | 'customize';
export type ShowcaseDevice = 'desktop' | 'android' | 'ios';

export interface InstallerConfig {
  appName: string;
  shortName: string;
  targetUrl: string;
  accentColor: string;
  autoLaunchStandalone: boolean;
  customIconDataUrl: string | null;
}

export const DEFAULT_TARGET_URL = 'https://kiatang.ap.vn';

export const DEFAULT_LOGO_URL =
  '/assets/aistudio/1795682319450_8881160160073474204_8881160160073474204_94fb67a384913d198977f834002147b0_0645b8fc.jpg';

export const DEFAULT_CONFIG: InstallerConfig = {
  appName: 'Quản Lý Bán Hàng Kia Tăng',
  shortName: 'Kia Tăng',
  targetUrl: DEFAULT_TARGET_URL,
  accentColor: '#15803d',
  autoLaunchStandalone: false,
  customIconDataUrl: null,
};

export const ACCENT_SWATCHES = [
  { id: 'tea-green', label: 'Xanh Chè', hex: '#15803d', darkHex: '#166534' },
  { id: 'teal', label: 'Xanh Ngọc', hex: '#0f766e', darkHex: '#0d5c56' },
  { id: 'blue', label: 'Xanh Dương', hex: '#1d4ed8', darkHex: '#1e3a8a' },
  { id: 'slate', label: 'Xám Đậm', hex: '#1e293b', darkHex: '#0f172a' },
] as const;

const STORAGE_KEY = 'qlbh_installer_config_v2';

export function loadConfig(): InstallerConfig {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    const parsed = JSON.parse(raw) as Partial<InstallerConfig>;
    return {
      appName:
        typeof parsed.appName === 'string' && parsed.appName.trim().length > 0
          ? parsed.appName.trim()
          : DEFAULT_CONFIG.appName,
      shortName:
        typeof parsed.shortName === 'string' && parsed.shortName.trim().length > 0
          ? parsed.shortName.trim().slice(0, 12)
          : DEFAULT_CONFIG.shortName,
      targetUrl:
        typeof parsed.targetUrl === 'string' && isValidHttpUrl(parsed.targetUrl.trim())
          ? parsed.targetUrl.trim()
          : DEFAULT_CONFIG.targetUrl,
      accentColor:
        typeof parsed.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.accentColor)
          ? parsed.accentColor
          : DEFAULT_CONFIG.accentColor,
      autoLaunchStandalone: Boolean(parsed.autoLaunchStandalone),
      customIconDataUrl:
        typeof parsed.customIconDataUrl === 'string' && parsed.customIconDataUrl.startsWith('data:image/')
          ? parsed.customIconDataUrl
          : null,
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveConfig(config: InstallerConfig): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function resetConfig(): InstallerConfig {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  return { ...DEFAULT_CONFIG };
}

export function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

export interface DetectedEnvironment {
  osLabel: string;
  recommendedTab: ShowcaseDevice;
  isWindows: boolean;
  isMac: boolean;
  isAndroid: boolean;
  isIOS: boolean;
  isStandalone: boolean;
}

export function detectEnvironment(): DetectedEnvironment {
  const ua = navigator.userAgent || '';
  const lower = ua.toLowerCase();
  const isIOS =
    /iphone|ipad|ipod/.test(lower) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /android/.test(lower);
  const isWindows = /windows|win32|win64/.test(lower);
  const isMac = !isIOS && /macintosh|mac os x/.test(lower);
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;

  let osLabel = 'Máy tính';
  let recommendedTab: ShowcaseDevice = 'desktop';
  if (isIOS) {
    osLabel = 'iOS (iPhone / iPad)';
    recommendedTab = 'ios';
  } else if (isAndroid) {
    osLabel = 'Android';
    recommendedTab = 'android';
  } else if (isWindows) {
    osLabel = 'Windows';
    recommendedTab = 'desktop';
  } else if (isMac) {
    osLabel = 'macOS';
    recommendedTab = 'desktop';
  }

  return {
    osLabel,
    recommendedTab,
    isWindows,
    isMac,
    isAndroid,
    isIOS,
    isStandalone,
  };
}
