import QRCode from 'qrcode';
import {
  ACCENT_SWATCHES,
  DEFAULT_LOGO_URL,
  DetectedEnvironment,
  InstallerConfig,
  isValidHttpUrl,
  PlatformTab,
  ShowcaseDevice,
} from '../config';
import {
  downloadAndroidTWABuilder,
  downloadCloudExeApkWorkflow,
  downloadElectronBuilderScript,
  downloadIconPng,
  downloadIOSMobileConfig,
  downloadMacOSInstaller,
  downloadWindowsBatchInstaller,
  downloadWindowsPowerShellInstaller,
  downloadWindowsUrlShortcut,
  renderAppIconDataUrl,
  triggerDataUrlDownload,
} from '../installers/generators';
import { PWAController, PWAState } from '../pwa/pwaController';

export interface InstallerHubCallbacks {
  onConfigChange: (config: InstallerConfig) => void;
  onConfigReset: () => InstallerConfig;
  onDeviceFocusChange: (device: ShowcaseDevice) => void;
  onViewModeChange: (is3DMode: boolean) => void;
}

export class InstallerHubUI {
  private container: HTMLElement;
  private config: InstallerConfig;
  private env: DetectedEnvironment;
  private pwa: PWAController;
  private pwaState: PWAState;
  private callbacks: InstallerHubCallbacks;

  private activeTab: PlatformTab;
  private is3DMode = false;
  private isInXRSession = false;
  private isDockCollapsed = false;
  private qrMode: 'app' | 'installer' = 'app';
  private showIOSGuideModal = false;
  private toastMessage = '';
  private toastTimer: number | null = null;
  private previewIconUrl = DEFAULT_LOGO_URL;

  constructor(
    container: HTMLElement,
    config: InstallerConfig,
    env: DetectedEnvironment,
    pwa: PWAController,
    callbacks: InstallerHubCallbacks,
  ) {
    this.container = container;
    this.config = config;
    this.env = env;
    this.pwa = pwa;
    this.pwaState = pwa.getState();
    this.callbacks = callbacks;
    this.activeTab = env.recommendedTab;

    this.pwa.subscribe((state) => {
      this.pwaState = state;
      this.render();
    });

    void this.refreshIconPreview();
    this.render();
  }

  public setInXRSession(inXR: boolean): void {
    this.isInXRSession = inXR;
    this.render();
  }

  public setDeviceFromXR(device: ShowcaseDevice): void {
    this.activeTab = device;
    this.render();
  }

  public async triggerPrimaryDownload(device: ShowcaseDevice): Promise<void> {
    if (device === 'desktop') {
      if (this.env.isMac) {
        const file = await downloadMacOSInstaller(this.config);
        this.showToast(`Đã tải bộ cài macOS: ${file}`);
      } else {
        const file = await downloadWindowsBatchInstaller(this.config);
        this.showToast(`Đã tải bộ cài Windows: ${file}`);
      }
    } else if (device === 'android') {
      if (this.pwaState.isInstallable) {
        const accepted = await this.pwa.promptInstall();
        if (accepted) {
          this.showToast('Đã cài đặt ứng dụng lên màn hình chính.');
          return;
        }
      }
      const file = downloadAndroidTWABuilder(this.config);
      this.showToast(`Đã tải bộ đóng gói APK Android: ${file}`);
    } else {
      const file = await downloadIOSMobileConfig(this.config);
      this.showToast(`Đã tải hồ sơ iOS: ${file}`);
    }
  }

  private async refreshIconPreview(): Promise<void> {
    const dataUrl = await renderAppIconDataUrl(this.config, 180, false);
    if (dataUrl) {
      this.previewIconUrl = dataUrl;
      const imgs = this.container.querySelectorAll<HTMLImageElement>('[data-app-icon-preview]');
      imgs.forEach((img) => {
        img.src = dataUrl;
      });
    }
  }

  private showToast(msg: string): void {
    this.toastMessage = msg;
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.render();
    this.toastTimer = window.setTimeout(() => {
      this.toastMessage = '';
      this.toastTimer = null;
      this.render();
    }, 3600);
  }

  private setViewMode(is3D: boolean): void {
    this.is3DMode = is3D;
    document.body.classList.toggle('spatial-mode', is3D);
    this.callbacks.onViewModeChange(is3D);
    this.render();
  }

  private getCurrentShowcaseDevice(): ShowcaseDevice {
    return this.activeTab === 'customize' ? 'desktop' : this.activeTab;
  }

  private getQRTargetUrl(): string {
    if (this.qrMode === 'installer') {
      const url = new URL(window.location.href);
      url.searchParams.set('hub', '1');
      return url.toString();
    }
    return this.config.targetUrl;
  }

  private async renderQRCanvases(): Promise<void> {
    const canvases = this.container.querySelectorAll<HTMLCanvasElement>('[data-qr-canvas]');
    if (canvases.length === 0) return;
    const qrUrl = this.getQRTargetUrl();
    for (const canvas of canvases) {
      try {
        await QRCode.toCanvas(canvas, qrUrl, {
          width: 224,
          margin: 2,
          color: { dark: '#0f172a', light: '#ffffff' },
        });
      } catch {
        // Ignore transient invalid URL while typing
      }
    }
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  public render(): void {
    document.documentElement.style.setProperty('--accent', this.config.accentColor);
    document.body.classList.toggle('spatial-mode', this.is3DMode);

    if (this.is3DMode) {
      this.renderSpatialDock();
      return;
    }

    const activeDevice = this.getCurrentShowcaseDevice();
    const isStandalone = this.pwaState.isInstalled;

    this.container.innerHTML = `
      <div class="hub-root">
        <header class="top-bar">
          <div class="top-bar-inner">
            <a href="#top" class="brand-wordmark" data-action="go-home">${this.escapeHtml(this.config.shortName)}</a>

            <nav class="top-nav" aria-label="Nền tảng cài đặt">
              <button type="button" class="nav-link ${this.activeTab === 'desktop' ? 'is-active' : ''}" data-tab="desktop">Máy tính</button>
              <button type="button" class="nav-link ${this.activeTab === 'android' ? 'is-active' : ''}" data-tab="android">Android</button>
              <button type="button" class="nav-link ${this.activeTab === 'ios' ? 'is-active' : ''}" data-tab="ios">iOS</button>
              <button type="button" class="nav-link ${this.activeTab === 'customize' ? 'is-active' : ''}" data-tab="customize">Tùy biến</button>
            </nav>

            <div class="top-action">
              <button type="button" class="btn-outline" data-action="enter-3d">Không gian 3D / XR</button>
            </div>
          </div>
        </header>

        <main class="hub-main" id="top">
          <section class="hero-block">
            <div class="hero-copy">
              <p class="meta-line">
                <span>Thiết bị hiện tại: ${this.escapeHtml(this.env.osLabel)}</span>
                <span aria-hidden="true">·</span>
                <span>Hỗ trợ Windows, macOS, Android, iOS</span>
                <span aria-hidden="true">·</span>
                <span>Cài đặt trực tiếp không cần máy chủ</span>
              </p>
              <h1 class="hero-title">Bộ cài đặt ${this.escapeHtml(this.config.appName)}</h1>
              <p class="hero-desc">
                Tải trực tiếp bộ cài đặt cửa sổ độc lập cho máy tính, cài 1 chạm trên Android hoặc cài hồ sơ toàn màn hình trên iPhone và iPad cho hệ thống quản lý bán hàng của bạn.
              </p>

              <div class="url-strip">
                <div class="url-box" title="${this.escapeHtml(this.config.targetUrl)}">
                  <span class="url-label">Liên kết đích</span>
                  <code class="url-code">${this.escapeHtml(this.config.targetUrl)}</code>
                </div>
                <div class="url-actions">
                  <button type="button" class="btn-secondary" data-action="copy-url">Sao chép link</button>
                  <a class="btn-primary" href="${this.escapeHtml(this.config.targetUrl)}" target="_blank" rel="noopener noreferrer">Mở Phần mềm ngay</a>
                </div>
              </div>
            </div>

            <div class="hero-install-card">
              <div class="install-card-head">
                <img
                  src="${this.escapeHtml(this.previewIconUrl)}"
                  alt="Biểu tượng ${this.escapeHtml(this.config.appName)}"
                  class="app-icon-img"
                  data-app-icon-preview
                />
                <div class="install-card-titles">
                  <h2 class="card-heading">${this.escapeHtml(this.config.appName)}</h2>
                  <p class="meta-line">
                    <span>Cài nhanh trên thiết bị này</span>
                    <span aria-hidden="true">·</span>
                    <span>${isStandalone ? 'Đang chạy ở chế độ Ứng dụng' : 'Sẵn sàng cài đặt'}</span>
                  </p>
                </div>
              </div>

              <div class="install-card-actions">
                ${this.renderQuickInstallControl()}
                <button type="button" class="btn-secondary full-width" data-action="quick-download" data-device="${activeDevice}">
                  ${this.getRecommendedButtonLabel()}
                </button>
              </div>
            </div>
          </section>

          <section class="platform-tabs-mobile" aria-label="Chọn nền tảng">
            <button type="button" class="seg-btn ${this.activeTab === 'desktop' ? 'is-active' : ''}" data-tab="desktop">Máy tính</button>
            <button type="button" class="seg-btn ${this.activeTab === 'android' ? 'is-active' : ''}" data-tab="android">Android</button>
            <button type="button" class="seg-btn ${this.activeTab === 'ios' ? 'is-active' : ''}" data-tab="ios">iOS</button>
            <button type="button" class="seg-btn ${this.activeTab === 'customize' ? 'is-active' : ''}" data-tab="customize">Tùy biến</button>
          </section>

          <section class="workspace-section">
            ${this.renderActiveTabContent()}
          </section>
        </main>

        <footer class="hub-footer">
          <div class="hub-footer-inner">
            <span>${this.escapeHtml(this.config.appName)}</span>
            <span aria-hidden="true">·</span>
            <span>Bộ công cụ cài đặt đa nền tảng (Desktop, Android, iOS &amp; WebXR)</span>
          </div>
        </footer>

        ${!this.pwaState.isOnline ? `<div class="offline-banner" role="status">Đang ở chế độ ngoại tuyến — Bộ tạo file cài đặt vẫn hoạt động bình thường.</div>` : ''}
        ${this.toastMessage ? `<div class="toast-banner" role="status">${this.escapeHtml(this.toastMessage)}</div>` : ''}
        ${this.showIOSGuideModal ? this.renderIOSGuideModal() : ''}
      </div>
    `;

    this.bindHubEvents();
    void this.renderQRCanvases();
  }

  private renderQuickInstallControl(): string {
    if (this.pwaState.isInstalled) {
      return `
        <a class="btn-primary full-width" href="${this.escapeHtml(this.config.targetUrl)}" target="_blank" rel="noopener noreferrer">
          Khởi chạy Phần mềm Bán hàng
        </a>
      `;
    }
    if (this.pwaState.isInstallable) {
      return `
        <button type="button" class="btn-primary full-width" data-action="pwa-install">
          Cài đặt Ứng dụng ngay (1 chạm)
        </button>
      `;
    }
    if (this.pwaState.isIOS) {
      return `
        <button type="button" class="btn-primary full-width" data-action="open-ios-modal">
          Hướng dẫn cài đặt trên iPhone / iPad
        </button>
      `;
    }
    return `
      <button type="button" class="btn-primary full-width" data-action="quick-download" data-device="${this.env.recommendedTab}">
        Tải bộ cài đề xuất cho ${this.escapeHtml(this.env.osLabel)}
      </button>
    `;
  }

  private getRecommendedButtonLabel(): string {
    if (this.env.isIOS) return 'Tải hồ sơ cấu hình iOS (.mobileconfig)';
    if (this.env.isMac) return 'Tải bộ cài 1-Click macOS (.command)';
    if (this.env.isAndroid) return 'Tải bộ đóng gói APK Android (.bat)';
    return 'Tải bộ cài 1-Click Windows (.bat)';
  }

  private renderActiveTabContent(): string {
    switch (this.activeTab) {
      case 'desktop':
        return this.renderDesktopTab();
      case 'android':
        return this.renderAndroidTab();
      case 'ios':
        return this.renderIOSTab();
      case 'customize':
        return this.renderCustomizeTab();
    }
  }

  private renderDesktopTab(): string {
    return `
      <div class="two-col-grid">
        <article class="surface-card">
          <div class="surface-head">
            <h2 class="section-heading">Bộ cài đặt Windows 10 / 11</h2>
            <p class="meta-line">
              <span>Tự động nhận diện Chrome / Edge</span>
              <span aria-hidden="true">·</span>
              <span>Cửa sổ ứng dụng không thanh địa chỉ</span>
            </p>
          </div>
          <p class="body-text">
            Khi chạy file cài đặt 1-Click, hệ thống sẽ tự tạo biểu tượng riêng (file .ico), ghim lối tắt lên màn hình Desktop và Start Menu, sau đó mở thẳng phần mềm Quản lý Bán hàng ở chế độ cửa sổ độc lập.
          </p>

          <div class="download-list">
            <div class="download-row">
              <div class="download-info">
                <h3 class="row-title">Bộ cài đặt nhanh 1-Click (.bat)</h3>
                <p class="row-desc">Khuyên dùng cho nhân viên bán hàng. Nháy đúp là cài xong trong 3 giây.</p>
              </div>
              <button type="button" class="btn-primary" data-action="dl-win-bat">Tải file .bat</button>
            </div>

            <div class="download-row">
              <div class="download-info">
                <h3 class="row-title">Kịch bản cài đặt PowerShell (.ps1)</h3>
                <p class="row-desc">Dành cho kỹ thuật viên CNTT triển khai hàng loạt trên nhiều máy tính quầy thu ngân.</p>
              </div>
              <button type="button" class="btn-secondary" data-action="dl-win-ps1">Tải file .ps1</button>
            </div>

            <div class="download-row">
              <div class="download-info">
                <h3 class="row-title">Lối tắt mở nhanh (.url)</h3>
                <p class="row-desc">File phím tắt gọn nhẹ, lưu trên Desktop hoặc gửi qua Zalo để mở ngay.</p>
              </div>
              <button type="button" class="btn-secondary" data-action="dl-win-url">Tải file .url</button>
            </div>

            <div class="download-row">
              <div class="download-info">
                <h3 class="row-title">Đóng gói file cài đặt .EXE độc lập (Electron)</h3>
                <p class="row-desc">Tự tạo dự án Electron kèm logo Chè Núi Kia Tăng và biên dịch ra file Setup .exe (cần Node.js trên Windows).</p>
              </div>
              <button type="button" class="btn-secondary" data-action="dl-win-exe">Tải bộ tạo .exe</button>
            </div>

            <div class="download-row">
              <div class="download-info">
                <h3 class="row-title">Xuất tự động cả .EXE &amp; .APK trên Cloud (GitHub Actions)</h3>
                <p class="row-desc">Không cần cài phần mềm trên máy: tải file .yml lên GitHub Actions để tự biên dịch ra file .exe và .apk thật.</p>
              </div>
              <button type="button" class="btn-secondary" data-action="dl-cloud-yml">Tải file .yml</button>
            </div>
          </div>

          <div class="steps-block">
            <h3 class="steps-heading">Cách cài đặt trên Windows</h3>
            <ol class="steps-list">
              <li><strong>01. Tải file .bat:</strong> Nhấn nút "Tải file .bat" ở trên và lưu về máy.</li>
              <li><strong>02. Chạy cài đặt:</strong> Nháy đúp file vừa tải. Nếu Windows SmartScreen hỏi, chọn <em>More info</em> rồi nhấn <em>Run anyway</em>.</li>
              <li><strong>03. Sử dụng ngay:</strong> Biểu tượng "${this.escapeHtml(this.config.appName)}" sẽ xuất hiện trên Desktop và tự mở cửa sổ làm việc.</li>
            </ol>
          </div>
        </article>

        <article class="surface-card">
          <div class="surface-head">
            <h2 class="section-heading">Bộ cài đặt macOS (MacBook / iMac)</h2>
            <p class="meta-line">
              <span>Hỗ trợ Apple Silicon &amp; Intel</span>
              <span aria-hidden="true">·</span>
              <span>Tạo gói ứng dụng .app chuẩn macOS</span>
            </p>
          </div>
          <p class="body-text">
            Tạo trực tiếp gói ứng dụng <code class="inline-code">${this.escapeHtml(this.config.appName)}.app</code> trong thư mục Ứng dụng (Applications) kèm biểu tượng .icns và lối tắt ngoài màn hình Desktop.
          </p>

          <div class="download-list">
            <div class="download-row">
              <div class="download-info">
                <h3 class="row-title">Trình cài đặt ứng dụng macOS (.command)</h3>
                <p class="row-desc">Tự động đóng gói file .app, gắn icon chuẩn macOS và hỗ trợ kéo thả vào thanh Dock.</p>
              </div>
              <button type="button" class="btn-primary" data-action="dl-mac-cmd">Tải file .command</button>
            </div>
          </div>

          <div class="steps-block">
            <h3 class="steps-heading">Cách cài đặt trên macOS</h3>
            <ol class="steps-list">
              <li><strong>01. Mở Terminal:</strong> Tải file .command về thư mục Downloads.</li>
              <li><strong>02. Cấp quyền chạy:</strong> Chuột phải vào file chọn <em>Mở bằng Terminal</em> (hoặc chạy lệnh <code class="inline-code">chmod +x ~/Downloads/CaiDat-*.command</code>).</li>
              <li><strong>03. Ghim lên Dock:</strong> Kéo biểu tượng ứng dụng từ Desktop hoặc thư mục Applications xuống thanh Dock để dùng hằng ngày.</li>
            </ol>
          </div>
        </article>
      </div>
    `;
  }

  private renderAndroidTab(): string {
    return `
      <div class="two-col-grid">
        <article class="surface-card">
          <div class="surface-head">
            <h2 class="section-heading">Cài đặt trên điện thoại &amp; máy tính bảng Android</h2>
            <p class="meta-line">
              <span>Android 8.0 trở lên</span>
              <span aria-hidden="true">·</span>
              <span>Hỗ trợ Chrome, Samsung Internet, Edge</span>
            </p>
          </div>
          <p class="body-text">
            Cài đặt trực tiếp thành ứng dụng toàn màn hình trên điện thoại Android không cần qua Google Play, hoặc tải bộ kịch bản đóng gói file .APK để gửi nội bộ cho nhân viên.
          </p>

          <div class="download-list">
            <div class="download-row">
              <div class="download-info">
                <h3 class="row-title">Cài đặt trực tiếp 1 chạm (PWA)</h3>
                <p class="row-desc">
                  ${
                    this.pwaState.isInstallable
                      ? 'Trình duyệt đã sẵn sàng cài đặt ngay lên màn hình chính.'
                      : 'Mở trang này bằng Google Chrome trên điện thoại Android để cài 1 chạm.'
                  }
                </p>
              </div>
              ${
                this.pwaState.isInstallable
                  ? `<button type="button" class="btn-primary" data-action="pwa-install">Cài đặt ngay</button>`
                  : `<a class="btn-primary" href="${this.escapeHtml(this.config.targetUrl)}" target="_blank" rel="noopener noreferrer">Mở bằng Chrome</a>`
              }
            </div>

            <div class="download-row">
              <div class="download-info">
                <h3 class="row-title">Bộ tạo file cài đặt Android (.APK - Bubblewrap TWA)</h3>
                <p class="row-desc">Tạo tệp app-release-signed.apk chuẩn Android để cài đặt ngoại tuyến qua Zalo hoặc USB.</p>
              </div>
              <button type="button" class="btn-secondary" data-action="dl-android-apk">Tải bộ tạo APK</button>
            </div>

            <div class="download-row">
              <div class="download-info">
                <h3 class="row-title">Biên dịch file .APK &amp; .EXE trên Cloud (GitHub Actions)</h3>
                <p class="row-desc">Tự đóng gói Android Capacitor .APK (nhúng logo Kia Tăng) và Windows .EXE miễn phí trên máy chủ GitHub.</p>
              </div>
              <button type="button" class="btn-secondary" data-action="dl-cloud-yml">Tải file .yml</button>
            </div>
          </div>

          <div class="steps-block">
            <h3 class="steps-heading">Hướng dẫn cài trên điện thoại Android</h3>
            <ol class="steps-list">
              <li><strong>01. Quét mã QR bên cạnh:</strong> Dùng camera hoặc Zalo trên điện thoại Android quét mã QR để mở link trên Chrome.</li>
              <li><strong>02. Mở menu trình duyệt:</strong> Nhấn vào biểu tượng dấu 3 chấm dọc (⋮) ở góc trên bên phải Chrome.</li>
              <li><strong>03. Thêm vào màn hình chính:</strong> Chọn <em>Cài đặt ứng dụng</em> hoặc <em>Thêm vào màn hình chính</em>, sau đó xác nhận <em>Cài đặt</em>.</li>
            </ol>
          </div>
        </article>

        ${this.renderQRCard('Quét mã QR bằng điện thoại Android')}
      </div>
    `;
  }

  private renderIOSTab(): string {
    return `
      <div class="two-col-grid">
        <article class="surface-card">
          <div class="surface-head">
            <h2 class="section-heading">Bộ cài đặt cho iPhone &amp; iPad (iOS)</h2>
            <p class="meta-line">
              <span>iOS 14 trở lên</span>
              <span aria-hidden="true">·</span>
              <span>Hồ sơ Apple WebClip toàn màn hình</span>
            </p>
          </div>
          <p class="body-text">
            Tệp hồ sơ cấu hình <code class="inline-code">.mobileconfig</code> là định dạng cài đặt chuẩn của Apple, giúp tạo biểu tượng phần mềm kèm logo sắc nét ngoài màn hình chính iPhone/iPad và chạy toàn màn hình không vướng thanh địa chỉ Safari.
          </p>

          <div class="ios-profile-preview">
            <img
              src="${this.escapeHtml(this.previewIconUrl)}"
              alt="Biểu tượng iOS"
              class="ios-preview-icon"
              data-app-icon-preview
            />
            <div class="ios-preview-meta">
              <div class="row-title">${this.escapeHtml(this.config.shortName)}</div>
              <div class="meta-line">
                <span>FullScreen: Bật</span>
                <span aria-hidden="true">·</span>
                <span>Icon 180×180 PNG nhúng sẵn</span>
              </div>
            </div>
            <button type="button" class="btn-primary" data-action="dl-ios-profile">Tải .mobileconfig</button>
          </div>

          <div class="steps-block">
            <h3 class="steps-heading">Cách 1: Cài bằng Hồ sơ cấu hình (Khuyên dùng)</h3>
            <ol class="steps-list">
              <li><strong>01. Tải hồ sơ bằng Safari:</strong> Mở trang này trên Safari (hoặc quét mã QR bên cạnh) và nhấn <em>Tải .mobileconfig</em>, chọn <em>Cho phép</em>.</li>
              <li><strong>02. Mở Cài đặt iPhone:</strong> Vào ứng dụng <em>Cài đặt (Settings)</em> → chọn mục <em>Đã tải về hồ sơ</em> ngay đầu màn hình.</li>
              <li><strong>03. Xác nhận cài đặt:</strong> Nhấn <em>Cài đặt</em> ở góc trên phải, nhập mật mã máy (nếu có) → Biểu tượng app sẽ xuất hiện ngay trên màn hình chính.</li>
            </ol>
          </div>

          <div class="steps-block">
            <h3 class="steps-heading">Cách 2: Thêm thủ công từ Safari</h3>
            <ol class="steps-list">
              <li><strong>01. Mở link trong Safari:</strong> Nhấn nút <em>Mở Phần mềm ngay</em> bằng trình duyệt Safari.</li>
              <li><strong>02. Nhấn nút Chia sẻ:</strong> Chọn biểu tượng hình vuông có mũi tên hướng lên ở thanh dưới cùng.</li>
              <li><strong>03. Thêm vào MH chính:</strong> Cuộn xuống chọn <em>Thêm vào MH chính (Add to Home Screen)</em> rồi nhấn <em>Thêm</em>.</li>
            </ol>
          </div>
        </article>

        ${this.renderQRCard('Quét mã QR bằng Camera iPhone / iPad')}
      </div>
    `;
  }

  private renderQRCard(heading: string): string {
    return `
      <article class="surface-card qr-card">
        <div class="surface-head">
          <h2 class="section-heading">${this.escapeHtml(heading)}</h2>
          <p class="meta-line">
            <span>Quét trực tiếp từ màn hình máy tính</span>
            <span aria-hidden="true">·</span>
            <span>Không cần nhập tay đường dẫn</span>
          </p>
        </div>

        <div class="segmented-control" role="tablist" aria-label="Chọn đích mã QR">
          <button
            type="button"
            class="seg-btn ${this.qrMode === 'app' ? 'is-active' : ''}"
            data-qr-mode="app"
          >
            Mở thẳng Phần mềm
          </button>
          <button
            type="button"
            class="seg-btn ${this.qrMode === 'installer' ? 'is-active' : ''}"
            data-qr-mode="installer"
          >
            Mở Trang cài đặt này
          </button>
        </div>

        <div class="qr-stage">
          <canvas data-qr-canvas width="224" height="224" aria-label="Mã QR cài đặt"></canvas>
        </div>

        <p class="qr-caption">
          ${
            this.qrMode === 'app'
              ? `Quét để mở thẳng phần mềm (${this.escapeHtml(this.config.targetUrl)}).`
              : 'Quét để mở Trang cài đặt này trên điện thoại và tải file .mobileconfig hoặc cài PWA.'
          }
        </p>

        <div class="qr-actions">
          <button type="button" class="btn-secondary" data-action="dl-qr-png">Tải ảnh QR (.png)</button>
          <button type="button" class="btn-secondary" data-action="copy-qr-url">Sao chép link QR</button>
        </div>
      </article>
    `;
  }

  private renderCustomizeTab(): string {
    return `
      <div class="two-col-grid">
        <article class="surface-card">
          <div class="surface-head">
            <h2 class="section-heading">Tùy biến thông tin bộ cài đặt</h2>
            <p class="meta-line">
              <span>Tự động lưu trên trình duyệt</span>
              <span aria-hidden="true">·</span>
              <span>Áp dụng ngay cho mọi file cài đặt</span>
            </p>
          </div>

          <form class="config-form" id="installer-config-form">
            <div class="form-field">
              <label for="cfg-app-name">Tên đầy đủ phần mềm</label>
              <input id="cfg-app-name" name="appName" type="text" value="${this.escapeHtml(this.config.appName)}" required />
            </div>

            <div class="form-field">
              <label for="cfg-short-name">Tên hiển thị dưới biểu tượng (tối đa 12 ký tự)</label>
              <input id="cfg-short-name" name="shortName" type="text" maxlength="12" value="${this.escapeHtml(this.config.shortName)}" required />
            </div>

            <div class="form-field">
              <label for="cfg-target-url">Đường link phần mềm (Google Apps Script / Web App)</label>
              <input id="cfg-target-url" name="targetUrl" type="url" value="${this.escapeHtml(this.config.targetUrl)}" required />
            </div>

            <div class="form-field">
              <label>Màu chủ đạo thương hiệu</label>
              <div class="swatch-row">
                ${ACCENT_SWATCHES.map(
                  (sw) => `
                  <button
                    type="button"
                    class="swatch-btn ${this.config.accentColor.toLowerCase() === sw.hex ? 'is-selected' : ''}"
                    data-accent="${sw.hex}"
                  >
                    <span class="swatch-color" style="background:${sw.hex}"></span>
                    <span>${sw.label}</span>
                  </button>
                `,
                ).join('')}
              </div>
            </div>

            <div class="form-field">
              <label class="checkbox-row">
                <input
                  type="checkbox"
                  id="cfg-auto-launch"
                  ${this.config.autoLaunchStandalone ? 'checked' : ''}
                />
                <span>Tự động chuyển thẳng vào Phần mềm Bán hàng khi mở từ biểu tượng PWA đã cài (thêm <code class="inline-code">?hub=1</code> để quay lại trang cài đặt)</span>
              </label>
            </div>

            <div class="form-actions">
              <button type="submit" class="btn-primary">Lưu thay đổi</button>
              <button type="button" class="btn-secondary" data-action="reset-config">Khôi phục mặc định</button>
            </div>
          </form>
        </article>

        <article class="surface-card">
          <div class="surface-head">
            <h2 class="section-heading">Logo ứng dụng &amp; Bộ biểu tượng PNG</h2>
            <p class="meta-line">
              <span>Nhúng tự động vào Windows .ico, macOS .icns và iOS .mobileconfig</span>
            </p>
          </div>

          <div class="logo-preview-row">
            <img
              src="${this.escapeHtml(this.previewIconUrl)}"
              alt="Xem trước biểu tượng"
              class="logo-large-preview"
              data-app-icon-preview
            />
            <div class="logo-upload-controls">
              <p class="body-text">
                Bạn có thể dùng biểu tượng mặc định hoặc tải lên ảnh logo cửa hàng (PNG, JPG, SVG) để gắn vào mọi bộ cài đặt.
              </p>
              <div class="logo-btn-group">
                <label class="btn-secondary file-label">
                  Chọn ảnh logo
                  <input type="file" id="cfg-logo-upload" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden />
                </label>
                ${
                  this.config.customIconDataUrl
                    ? `<button type="button" class="btn-secondary" data-action="clear-logo">Dùng icon mặc định</button>`
                    : ''
                }
              </div>
            </div>
          </div>

          <div class="download-list">
            <div class="download-row">
              <div class="download-info">
                <h3 class="row-title">Icon chuẩn iOS Apple Touch (180×180 PNG)</h3>
                <p class="row-desc">Dùng cho màn hình chính iPhone và iPad.</p>
              </div>
              <button type="button" class="btn-secondary" data-action="dl-icon" data-size="180" data-label="ios">Tải 180px</button>
            </div>

            <div class="download-row">
              <div class="download-info">
                <h3 class="row-title">Icon chuẩn Android PWA (192×192 PNG)</h3>
                <p class="row-desc">Biểu tượng màn hình chính Android &amp; Chrome.</p>
              </div>
              <button type="button" class="btn-secondary" data-action="dl-icon" data-size="192" data-label="android">Tải 192px</button>
            </div>

            <div class="download-row">
              <div class="download-info">
                <h3 class="row-title">Icon độ phân giải cao (512×512 PNG)</h3>
                <p class="row-desc">Dùng đóng gói Electron .exe, Google Play hoặc màn hình chờ.</p>
              </div>
              <button type="button" class="btn-secondary" data-action="dl-icon" data-size="512" data-label="hd">Tải 512px</button>
            </div>
          </div>
        </article>
      </div>
    `;
  }

  private renderIOSGuideModal(): string {
    return `
      <div class="modal-backdrop" data-action="close-ios-modal">
        <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="ios-modal-title">
          <h3 id="ios-modal-title" class="section-heading">Cài đặt trên iPhone / iPad</h3>
          <p class="body-text">
            Bạn có thể cài nhanh bằng Hồ sơ cấu hình chuẩn Apple (.mobileconfig) hoặc thêm trực tiếp từ Safari:
          </p>
          <ol class="steps-list">
            <li><strong>Cách 1 (Khuyên dùng):</strong> Nhấn nút <em>Tải .mobileconfig</em> bên dưới → mở <em>Cài đặt</em> → chọn <em>Đã tải về hồ sơ</em> → nhấn <em>Cài đặt</em>.</li>
            <li><strong>Cách 2 (Safari):</strong> Nhấn nút <em>Chia sẻ</em> ở thanh dưới Safari → chọn <em>Thêm vào MH chính</em>.</li>
          </ol>
          <div class="modal-actions">
            <button type="button" class="btn-primary" data-action="dl-ios-profile">Tải .mobileconfig</button>
            <button type="button" class="btn-secondary" data-action="close-ios-modal">Đóng</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderSpatialDock(): void {
    const activeDevice = this.getCurrentShowcaseDevice();
    this.container.innerHTML = `
      <div class="spatial-hud-top">
        <span class="spatial-title">${this.escapeHtml(this.config.appName)} · Không gian 3D / XR</span>
        <button type="button" class="btn-spatial-exit" data-action="exit-3d">Quay lại Bộ Cài Đặt</button>
      </div>

      <div class="spatial-dock-wrap ${this.isDockCollapsed ? 'is-collapsed' : ''}">
        <button type="button" class="dock-toggle" data-action="toggle-dock">
          ${this.isDockCollapsed ? '▴ Hiện điều khiển' : '▾ Ẩn điều khiển'}
        </button>
        <div class="spatial-dock">
          <div class="dock-group">
            <button type="button" class="dock-btn ${activeDevice === 'desktop' ? 'is-active' : ''}" data-spatial-device="desktop">Máy tính</button>
            <button type="button" class="dock-btn ${activeDevice === 'android' ? 'is-active' : ''}" data-spatial-device="android">Android</button>
            <button type="button" class="dock-btn ${activeDevice === 'ios' ? 'is-active' : ''}" data-spatial-device="ios">iOS</button>
          </div>
          <div class="dock-divider"></div>
          <div class="dock-group">
            <button type="button" class="dock-btn dock-primary" data-action="quick-download" data-device="${activeDevice}">
              Tải bộ cài đang chọn
            </button>
          </div>
        </div>
      </div>

      ${this.toastMessage ? `<div class="toast-banner" role="status">${this.escapeHtml(this.toastMessage)}</div>` : ''}
    `;

    this.bindSpatialDockEvents();
  }

  private bindSpatialDockEvents(): void {
    this.container
      .querySelector('[data-action="exit-3d"]')
      ?.addEventListener('click', () => this.setViewMode(false));

    this.container
      .querySelector('[data-action="toggle-dock"]')
      ?.addEventListener('click', () => {
        this.isDockCollapsed = !this.isDockCollapsed;
        this.render();
      });

    this.container
      .querySelectorAll<HTMLButtonElement>('[data-spatial-device]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const device = btn.dataset.spatialDevice as ShowcaseDevice;
          this.activeTab = device;
          this.callbacks.onDeviceFocusChange(device);
          this.render();
        });
      });

    this.container
      .querySelector<HTMLButtonElement>('[data-action="quick-download"]')
      ?.addEventListener('click', (ev) => {
        const device = (ev.currentTarget as HTMLButtonElement).dataset.device as ShowcaseDevice;
        void this.triggerPrimaryDownload(device);
      });
  }

  private bindHubEvents(): void {
    this.container.querySelectorAll<HTMLElement>('[data-tab]').forEach((el) => {
      el.addEventListener('click', () => {
        const tab = el.dataset.tab as PlatformTab;
        this.activeTab = tab;
        if (tab !== 'customize') {
          this.callbacks.onDeviceFocusChange(tab);
        }
        this.render();
      });
    });

    this.container.querySelector('[data-action="go-home"]')?.addEventListener('click', (e) => {
      e.preventDefault();
      this.activeTab = this.env.recommendedTab;
      this.render();
    });

    this.container
      .querySelector('[data-action="enter-3d"]')
      ?.addEventListener('click', () => this.setViewMode(true));

    this.container
      .querySelector('[data-action="copy-url"]')
      ?.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(this.config.targetUrl);
          this.showToast('Đã sao chép đường link phần mềm vào bộ nhớ tạm.');
        } catch {
          this.showToast('Không thể tự sao chép — vui lòng chọn và sao chép trực tiếp.');
        }
      });

    this.container
      .querySelectorAll<HTMLButtonElement>('[data-action="pwa-install"]')
      .forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await this.pwa.promptInstall();
          if (ok) {
            this.showToast('Đã cài đặt ứng dụng thành công.');
          }
        });
      });

    this.container
      .querySelector('[data-action="open-ios-modal"]')
      ?.addEventListener('click', () => {
        this.showIOSGuideModal = true;
        this.render();
      });

    this.container
      .querySelectorAll('[data-action="close-ios-modal"]')
      .forEach((el) => {
        el.addEventListener('click', (ev) => {
          if (ev.target === el) {
            this.showIOSGuideModal = false;
            this.render();
          }
        });
      });

    this.container
      .querySelectorAll<HTMLButtonElement>('[data-action="quick-download"]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const device = (btn.dataset.device as ShowcaseDevice) || 'desktop';
          void this.triggerPrimaryDownload(device);
        });
      });

    this.container.querySelector('[data-action="dl-win-bat"]')?.addEventListener('click', async () => {
      const f = await downloadWindowsBatchInstaller(this.config);
      this.showToast(`Đã tải bộ cài Windows: ${f}`);
    });

    this.container.querySelector('[data-action="dl-win-ps1"]')?.addEventListener('click', async () => {
      const f = await downloadWindowsPowerShellInstaller(this.config);
      this.showToast(`Đã tải kịch bản PowerShell: ${f}`);
    });

    this.container.querySelector('[data-action="dl-win-url"]')?.addEventListener('click', () => {
      const f = downloadWindowsUrlShortcut(this.config);
      this.showToast(`Đã tải lối tắt Windows: ${f}`);
    });

    this.container.querySelector('[data-action="dl-win-exe"]')?.addEventListener('click', async () => {
      const f = await downloadElectronBuilderScript(this.config);
      this.showToast(`Đã tải bộ tạo file .EXE Electron (kèm logo): ${f}`);
    });

    this.container
      .querySelectorAll('[data-action="dl-cloud-yml"]')
      .forEach((el) => {
        el.addEventListener('click', async () => {
          const f = await downloadCloudExeApkWorkflow(this.config);
          this.showToast(`Đã tải cấu hình biên dịch Cloud .EXE & .APK: ${f}`);
        });
      });

    this.container.querySelector('[data-action="dl-mac-cmd"]')?.addEventListener('click', async () => {
      const f = await downloadMacOSInstaller(this.config);
      this.showToast(`Đã tải bộ cài macOS: ${f}`);
    });

    this.container.querySelector('[data-action="dl-android-apk"]')?.addEventListener('click', () => {
      const f = downloadAndroidTWABuilder(this.config);
      this.showToast(`Đã tải bộ tạo APK Android: ${f}`);
    });

    this.container
      .querySelectorAll('[data-action="dl-ios-profile"]')
      .forEach((el) => {
        el.addEventListener('click', async () => {
          const f = await downloadIOSMobileConfig(this.config);
          this.showIOSGuideModal = false;
          this.showToast(`Đã tải hồ sơ iOS: ${f}`);
        });
      });

    this.container.querySelectorAll<HTMLButtonElement>('[data-qr-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.qrMode = btn.dataset.qrMode === 'installer' ? 'installer' : 'app';
        this.render();
      });
    });

    this.container.querySelector('[data-action="dl-qr-png"]')?.addEventListener('click', () => {
      const canvas = this.container.querySelector<HTMLCanvasElement>('[data-qr-canvas]');
      if (!canvas) return;
      const dataUrl = canvas.toDataURL('image/png');
      triggerDataUrlDownload(
        dataUrl,
        this.qrMode === 'app' ? 'QR-PhanMem-QuanLyBanHang.png' : 'QR-TrangCaiDat.png',
      );
      this.showToast('Đã tải ảnh mã QR (.png).');
    });

    this.container.querySelector('[data-action="copy-qr-url"]')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(this.getQRTargetUrl());
        this.showToast('Đã sao chép đường link của mã QR.');
      } catch {
        this.showToast('Không thể tự sao chép đường link.');
      }
    });

    // Customize form handlers
    const form = this.container.querySelector<HTMLFormElement>('#installer-config-form');
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const nameInput = this.container.querySelector<HTMLInputElement>('#cfg-app-name');
      const shortInput = this.container.querySelector<HTMLInputElement>('#cfg-short-name');
      const urlInput = this.container.querySelector<HTMLInputElement>('#cfg-target-url');
      const autoInput = this.container.querySelector<HTMLInputElement>('#cfg-auto-launch');

      const nextUrl = urlInput?.value.trim() || '';
      if (!isValidHttpUrl(nextUrl)) {
        this.showToast('Đường link không hợp lệ — cần bắt đầu bằng https:// hoặc http://.');
        return;
      }

      this.config = {
        ...this.config,
        appName: nameInput?.value.trim() || this.config.appName,
        shortName: (shortInput?.value.trim() || this.config.shortName).slice(0, 12),
        targetUrl: nextUrl,
        autoLaunchStandalone: Boolean(autoInput?.checked),
      };
      this.callbacks.onConfigChange(this.config);
      void this.refreshIconPreview();
      this.showToast('Đã lưu cấu hình bộ cài đặt.');
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-accent]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hex = btn.dataset.accent;
        if (!hex) return;
        this.config = { ...this.config, accentColor: hex };
        this.callbacks.onConfigChange(this.config);
        void this.refreshIconPreview();
        this.render();
      });
    });

    this.container.querySelector('[data-action="reset-config"]')?.addEventListener('click', () => {
      this.config = this.callbacks.onConfigReset();
      void this.refreshIconPreview();
      this.showToast('Đã khôi phục cấu hình mặc định.');
    });

    const logoInput = this.container.querySelector<HTMLInputElement>('#cfg-logo-upload');
    logoInput?.addEventListener('change', () => {
      const file = logoInput.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          this.config = { ...this.config, customIconDataUrl: reader.result };
          this.callbacks.onConfigChange(this.config);
          void this.refreshIconPreview();
          this.showToast('Đã cập nhật logo ứng dụng.');
        }
      };
      reader.readAsDataURL(file);
    });

    this.container.querySelector('[data-action="clear-logo"]')?.addEventListener('click', () => {
      this.config = { ...this.config, customIconDataUrl: null };
      this.callbacks.onConfigChange(this.config);
      void this.refreshIconPreview();
      this.showToast('Đã quay lại biểu tượng mặc định.');
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-action="dl-icon"]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const size = Number(btn.dataset.size) || 192;
        const label = btn.dataset.label || 'icon';
        const f = await downloadIconPng(this.config, size, label, false);
        this.showToast(`Đã tải biểu tượng: ${f}`);
      });
    });
  }
}
