import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as xb from 'xrblocks';
import QRCode from 'qrcode';
import { InstallerConfig, ShowcaseDevice } from '../config';

interface DeviceRig {
  id: ShowcaseDevice;
  root: THREE.Group;
  screenMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  baseX: number;
  baseZ: number;
  baseRotY: number;
}

export interface XRSceneCallbacks {
  onDeviceSelected: (device: ShowcaseDevice) => void;
  onDownloadRequested: (device: ShowcaseDevice) => void;
  onSessionStateChanged: (inXR: boolean) => void;
}

const PLATFORM_META: Record<
  ShowcaseDevice,
  { title: string; summary: string; actionLabel: string }
> = {
  desktop: {
    title: 'Máy tính (Windows & macOS)',
    summary: 'Cửa sổ ứng dụng độc lập, tự tạo lối tắt Desktop & Start Menu.',
    actionLabel: 'Tải bộ cài Windows (.bat)',
  },
  android: {
    title: 'Điện thoại & Máy tính bảng Android',
    summary: 'Cài 1 chạm qua PWA hoặc đóng gói file APK (Bubblewrap TWA).',
    actionLabel: 'Tải bộ tạo APK Android',
  },
  ios: {
    title: 'iPhone & iPad (iOS)',
    summary: 'Hồ sơ Apple (.mobileconfig) cài biểu tượng toàn màn hình.',
    actionLabel: 'Tải hồ sơ iOS (.mobileconfig)',
  },
};

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export class InstallerXRScene extends xb.Script {
  private config: InstallerConfig;
  private callbacks: XRSceneCallbacks;
  private activeDevice: ShowcaseDevice;

  private showcaseGroup = new THREE.Group();
  private devices: Record<ShowcaseDevice, DeviceRig> | null = null;
  private texturesToDispose: THREE.Texture[] = [];
  private pmremTexture: THREE.Texture | null = null;

  private mainCard: xb.UICard | null = null;
  private qrCard: xb.UICard | null = null;
  private cardTitleText: xb.UIText | null = null;
  private cardSummaryText: xb.UIText | null = null;
  private cardDownloadBtn: xb.UIButton | null = null;
  private qrImage: xb.UIImage | null = null;
  private qrCanvas: HTMLCanvasElement | null = null;
  private qrTexture: THREE.CanvasTexture | null = null;

  private clock = new THREE.Clock();
  private pointerDownPos = new THREE.Vector2();
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private interactiveRoots: THREE.Object3D[] = [];
  private canvasBound = false;

  constructor(
    config: InstallerConfig,
    initialDevice: ShowcaseDevice,
    callbacks: XRSceneCallbacks,
  ) {
    super();
    this.config = config;
    this.activeDevice = initialDevice;
    this.callbacks = callbacks;
  }

  public init(): void {
    this.setupEnvironmentAndLighting();
    this.buildStudioPedestal();
    this.buildHardwareDevices();
    this.buildSpatialUI();
    this.bindDesktopPicking();
    this.updateScreenTextures();
    void this.refreshQRTexture();
  }

  private setupEnvironmentAndLighting(): void {
    const renderer = xb.core.renderer;
    const scene = xb.core.scene;

    if (renderer instanceof THREE.WebGLRenderer && scene) {
      try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
        this.pmremTexture = envRT.texture;
        scene.environment = this.pmremTexture;
        pmrem.dispose();
      } catch {
        // Fallback safely if PMREM is unavailable
      }
      scene.background = new THREE.Color('#0f172a');
      scene.fog = new THREE.FogExp2('#0f172a', 0.14);
    }

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.35);
    this.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.85);
    keyLight.position.set(2.4, 3.6, 2.2);
    this.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x5eead4, 0.95);
    rimLight.position.set(-2.5, 2.0, -2.6);
    this.add(rimLight);
  }

  private buildStudioPedestal(): void {
    this.showcaseGroup.position.set(0, 1.02, -1.22);
    this.add(this.showcaseGroup);

    // Pedestal base ring (matte anodized slate)
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.58,
      metalness: 0.35,
    });
    const topMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.24,
      metalness: 0.78,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(this.config.accentColor),
      roughness: 0.3,
      metalness: 0.65,
      emissive: new THREE.Color(this.config.accentColor),
      emissiveIntensity: 0.25,
    });

    const baseCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.74, 0.045, 48), baseMat);
    baseCyl.position.y = -0.045;
    this.showcaseGroup.add(baseCyl);

    const topDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.66, 0.02, 48), topMat);
    topDisc.position.y = -0.01;
    this.showcaseGroup.add(topDisc);

    const trimRing = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.006, 12, 64), trimMat);
    trimRing.rotation.x = Math.PI / 2;
    trimRing.position.y = -0.002;
    this.showcaseGroup.add(trimRing);

    // Soft radial contact shadow plane
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 256;
    shadowCanvas.height = 256;
    const sCtx = shadowCanvas.getContext('2d');
    if (sCtx) {
      const grad = sCtx.createRadialGradient(128, 128, 16, 128, 128, 124);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
      grad.addColorStop(0.65, 'rgba(0, 0, 0, 0.22)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      sCtx.fillStyle = grad;
      sCtx.fillRect(0, 0, 256, 256);
    }
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    this.texturesToDispose.push(shadowTex);
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.55, 1.55),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
      }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.068;
    this.showcaseGroup.add(shadowPlane);
  }

  private buildHardwareDevices(): void {
    const aluminumMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.24,
      metalness: 0.88,
    });
    const darkChassisMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.42,
      metalness: 0.32,
    });
    const mattePolymerMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.72,
      metalness: 0.1,
    });
    const titaniumMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.22,
      metalness: 0.92,
    });

    // 1. Desktop POS Display & Receipt Printer (Center)
    const desktopRoot = new THREE.Group();
    desktopRoot.userData.deviceId = 'desktop';
    const desktopAccent = new THREE.MeshStandardMaterial({
      color: new THREE.Color(this.config.accentColor),
      roughness: 0.35,
      metalness: 0.5,
      emissive: new THREE.Color(this.config.accentColor),
      emissiveIntensity: 0.25,
    });
    const desktopScreenMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.14,
      metalness: 0.05,
    });

    const footPlate = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.012, 0.12), aluminumMat);
    footPlate.position.set(0, 0.006, 0);
    desktopRoot.add(footPlate);

    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.12, 0.022), aluminumMat);
    neck.position.set(0, 0.068, -0.015);
    neck.rotation.x = -0.12;
    desktopRoot.add(neck);

    const monitorBody = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.225, 0.016), darkChassisMat);
    monitorBody.position.set(0, 0.19, 0);
    desktopRoot.add(monitorBody);

    const monitorTrim = new THREE.Mesh(new THREE.BoxGeometry(0.366, 0.231, 0.01), aluminumMat);
    monitorTrim.position.set(0, 0.19, -0.005);
    desktopRoot.add(monitorTrim);

    const monitorScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.336, 0.202), desktopScreenMat);
    monitorScreen.position.set(0, 0.19, 0.009);
    desktopRoot.add(monitorScreen);

    const statusBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.004, 0.004), desktopAccent);
    statusBar.position.set(0, 0.082, 0.009);
    desktopRoot.add(statusBar);

    // Side receipt printer module
    const printerBody = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.075, 0.095), mattePolymerMat);
    printerBody.position.set(0.245, 0.0375, 0.015);
    desktopRoot.add(printerBody);

    const receiptPaper = new THREE.Mesh(
      new THREE.BoxGeometry(0.056, 0.035, 0.003),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85, metalness: 0 }),
    );
    receiptPaper.position.set(0.245, 0.086, 0.012);
    receiptPaper.rotation.x = 0.22;
    desktopRoot.add(receiptPaper);

    // 2. Android Tablet POS (Left)
    const androidRoot = new THREE.Group();
    androidRoot.userData.deviceId = 'android';
    const androidAccent = desktopAccent.clone();
    const androidScreenMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.16,
      metalness: 0.05,
    });

    const tabletStandBase = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.01, 0.095), mattePolymerMat);
    tabletStandBase.position.set(0, 0.005, 0);
    androidRoot.add(tabletStandBase);

    const tabletStandLip = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.018, 0.014), aluminumMat);
    tabletStandLip.position.set(0, 0.014, 0.04);
    androidRoot.add(tabletStandLip);

    const tabletGroup = new THREE.Group();
    tabletGroup.position.set(0, 0.125, 0.004);
    tabletGroup.rotation.x = -0.18;

    const tabletChassis = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.23, 0.011), darkChassisMat);
    tabletGroup.add(tabletChassis);

    const tabletFrame = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.235, 0.007), aluminumMat);
    tabletFrame.position.z = -0.003;
    tabletGroup.add(tabletFrame);

    const tabletScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.164, 0.212), androidScreenMat);
    tabletScreen.position.z = 0.0065;
    tabletGroup.add(tabletScreen);

    const cameraBar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.016, 0.006), androidAccent);
    cameraBar.position.set(0, 0.085, -0.008);
    tabletGroup.add(cameraBar);

    androidRoot.add(tabletGroup);

    // 3. iPhone / iOS Device (Right)
    const iosRoot = new THREE.Group();
    iosRoot.userData.deviceId = 'ios';
    const iosAccent = desktopAccent.clone();
    const iosScreenMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.12,
      metalness: 0.08,
    });

    const dockBase = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.062, 0.012, 32), titaniumMat);
    dockBase.position.set(0, 0.006, 0);
    iosRoot.add(dockBase);

    const dockArm = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.11, 16), titaniumMat);
    dockArm.position.set(0, 0.062, -0.012);
    dockArm.rotation.x = 0.16;
    iosRoot.add(dockArm);

    const phoneGroup = new THREE.Group();
    phoneGroup.position.set(0, 0.145, 0.012);
    phoneGroup.rotation.x = -0.16;

    const phoneChassis = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.204, 0.011), titaniumMat);
    phoneGroup.add(phoneChassis);

    const phoneFront = new THREE.Mesh(new THREE.BoxGeometry(0.093, 0.198, 0.003), darkChassisMat);
    phoneFront.position.z = 0.005;
    phoneGroup.add(phoneFront);

    const phoneScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.088, 0.189), iosScreenMat);
    phoneScreen.position.z = 0.0072;
    phoneGroup.add(phoneScreen);

    const dynamicIsland = new THREE.Mesh(
      new THREE.BoxGeometry(0.024, 0.0065, 0.002),
      new THREE.MeshStandardMaterial({ color: 0x020617, roughness: 0.1, metalness: 0.2 }),
    );
    dynamicIsland.position.set(0, 0.083, 0.0085);
    phoneGroup.add(dynamicIsland);

    const cameraIsland = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.038, 0.005), darkChassisMat);
    cameraIsland.position.set(-0.022, 0.068, -0.007);
    phoneGroup.add(cameraIsland);

    const magRing = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0025, 10, 32), iosAccent);
    magRing.position.set(0, -0.008, -0.0065);
    phoneGroup.add(magRing);

    iosRoot.add(phoneGroup);

    // Position the 3 devices cleanly across the studio turntable
    desktopRoot.position.set(0, 0, -0.06);
    androidRoot.position.set(-0.42, 0, 0.12);
    androidRoot.rotation.y = 0.34;
    iosRoot.position.set(0.42, 0, 0.12);
    iosRoot.rotation.y = -0.34;

    this.showcaseGroup.add(desktopRoot, androidRoot, iosRoot);
    this.interactiveRoots = [desktopRoot, androidRoot, iosRoot];

    this.devices = {
      desktop: {
        id: 'desktop',
        root: desktopRoot,
        screenMat: desktopScreenMat,
        accentMat: desktopAccent,
        baseX: 0,
        baseZ: -0.06,
        baseRotY: 0,
      },
      android: {
        id: 'android',
        root: androidRoot,
        screenMat: androidScreenMat,
        accentMat: androidAccent,
        baseX: -0.42,
        baseZ: 0.12,
        baseRotY: 0.34,
      },
      ios: {
        id: 'ios',
        root: iosRoot,
        screenMat: iosScreenMat,
        accentMat: iosAccent,
        baseX: 0.42,
        baseZ: 0.12,
        baseRotY: -0.34,
      },
    };
  }

  private buildSpatialUI(): void {
    const meta = PLATFORM_META[this.activeDevice];

    this.mainCard = new xb.UICard({
      size: { width: 0.78, height: 'auto' },
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 14,
        padding: 22,
        backgroundColor: '#0f172a',
        borderRadius: 20,
      },
    });
    this.mainCard.position.set(-0.14, 1.56, -1.16);

    const headerPanel = new xb.UIPanel({
      style: { flexDirection: 'column', gap: 6, width: '100%' },
    });

    this.cardTitleText = new xb.UIText({
      text: `${this.config.appName} — ${meta.title}`,
      style: { fontSize: 22, color: '#f8fafc', lineHeight: 1.25 },
    });
    this.cardSummaryText = new xb.UIText({
      text: meta.summary,
      style: { fontSize: 15, color: '#cbd5e1', lineHeight: 1.35 },
    });
    headerPanel.add(this.cardTitleText, this.cardSummaryText);

    const tabRow = new xb.UIPanel({
      style: { flexDirection: 'row', gap: 10, width: '100%' },
    });

    const btnDesktop = new xb.UIButton({
      label: 'May tinh',
      onClick: () => this.selectDevice('desktop', true),
    });
    const btnAndroid = new xb.UIButton({
      label: 'Android',
      onClick: () => this.selectDevice('android', true),
    });
    const btnIOS = new xb.UIButton({
      label: 'iOS',
      onClick: () => this.selectDevice('ios', true),
    });
    tabRow.add(btnDesktop, btnAndroid, btnIOS);

    this.cardDownloadBtn = new xb.UIButton({
      label: meta.actionLabel,
      onClick: () => this.callbacks.onDownloadRequested(this.activeDevice),
    });

    this.mainCard.add(headerPanel, tabRow, this.cardDownloadBtn);
    this.add(this.mainCard);

    // Companion Spatial QR Code Card
    this.qrCanvas = document.createElement('canvas');
    this.qrCanvas.width = 256;
    this.qrCanvas.height = 256;
    this.qrTexture = new THREE.CanvasTexture(this.qrCanvas);
    this.qrTexture.colorSpace = THREE.SRGBColorSpace;
    this.texturesToDispose.push(this.qrTexture);

    this.qrCard = new xb.UICard({
      size: { width: 0.34, height: 'auto' },
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 10,
        padding: 16,
        backgroundColor: '#0f172a',
        borderRadius: 20,
      },
    });
    this.qrCard.position.set(0.56, 1.54, -1.08);
    this.qrCard.rotation.y = -0.22;

    this.qrImage = new xb.UIImage({
      src: this.qrTexture,
      ariaLabel: 'QR code installer',
      style: { width: 200, height: 200, borderRadius: 10 },
    });

    const qrCaption = new xb.UIText({
      text: 'Quet QR de mo tren dien thoai',
      style: { fontSize: 13, color: '#cbd5e1', lineHeight: 1.3 },
    });

    this.qrCard.add(this.qrImage, qrCaption);
    this.add(this.qrCard);
  }

  private bindDesktopPicking(): void {
    const dom = xb.core.renderer?.domElement;
    if (!dom || this.canvasBound) return;
    this.canvasBound = true;

    dom.addEventListener('pointerdown', (ev) => {
      this.pointerDownPos.set(ev.clientX, ev.clientY);
    });

    dom.addEventListener('pointerup', (ev) => {
      const dist = Math.hypot(
        ev.clientX - this.pointerDownPos.x,
        ev.clientY - this.pointerDownPos.y,
      );
      if (dist > 8) return;
      const camera = xb.core.camera;
      if (!camera) return;
      const rect = dom.getBoundingClientRect();
      this.ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      this.ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.ndc, camera);
      const hits = this.raycaster.intersectObjects(this.interactiveRoots, true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj && !obj.userData.deviceId) {
          obj = obj.parent;
        }
        if (obj?.userData.deviceId) {
          this.selectDevice(obj.userData.deviceId as ShowcaseDevice, true);
        }
      }
    });
  }

  public onSelectEnd(event: xb.SelectEvent): void {
    const controller = event.target as THREE.Object3D | undefined;
    if (!controller) return;
    const tempMatrix = new THREE.Matrix4().identity().extractRotation(controller.matrixWorld);
    this.raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
    this.raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tempMatrix);
    const hits = this.raycaster.intersectObjects(this.interactiveRoots, true);
    if (hits.length > 0) {
      let obj: THREE.Object3D | null = hits[0].object;
      while (obj && !obj.userData.deviceId) {
        obj = obj.parent;
      }
      if (obj?.userData.deviceId) {
        this.selectDevice(obj.userData.deviceId as ShowcaseDevice, true);
      }
    }
  }

  public onXRSessionStarted(): void {
    this.callbacks.onSessionStateChanged(true);
  }

  public onXRSessionEnded(): void {
    this.callbacks.onSessionStateChanged(false);
  }

  public onSimulatorStarted(): void {
    this.callbacks.onSessionStateChanged(true);
  }

  public onSimulatorStopped(): void {
    this.callbacks.onSessionStateChanged(false);
  }

  public selectDevice(device: ShowcaseDevice, notify = false): void {
    this.activeDevice = device;
    const meta = PLATFORM_META[device];
    if (this.cardTitleText) {
      this.cardTitleText.text = `${this.config.appName} — ${meta.title}`;
    }
    if (this.cardSummaryText) {
      this.cardSummaryText.text = meta.summary;
    }
    if (this.cardDownloadBtn) {
      this.cardDownloadBtn.label = meta.actionLabel;
    }
    if (notify) {
      this.callbacks.onDeviceSelected(device);
    }
  }

  public updateConfig(config: InstallerConfig): void {
    this.config = config;
    const meta = PLATFORM_META[this.activeDevice];
    if (this.cardTitleText) {
      this.cardTitleText.text = `${this.config.appName} — ${meta.title}`;
    }
    if (this.devices) {
      for (const rig of Object.values(this.devices)) {
        rig.accentMat.color.set(config.accentColor);
        rig.accentMat.emissive.set(config.accentColor);
      }
    }
    this.updateScreenTextures();
    void this.refreshQRTexture();
  }

  private async refreshQRTexture(): Promise<void> {
    if (!this.qrCanvas || !this.qrTexture) return;
    try {
      await QRCode.toCanvas(this.qrCanvas, this.config.targetUrl, {
        width: 256,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' },
      });
      this.qrTexture.needsUpdate = true;
    } catch {
      // Keep previous QR frame on invalid intermediate URL edits
    }
  }

  private updateScreenTextures(): void {
    if (!this.devices) return;
    const renderer = xb.core.renderer;
    const maxAniso =
      renderer instanceof THREE.WebGLRenderer
        ? renderer.capabilities.getMaxAnisotropy()
        : 4;

    const desktopTex = this.createPOSScreenTexture('desktop', 1024, 620);
    desktopTex.anisotropy = maxAniso;
    this.devices.desktop.screenMat.map?.dispose();
    this.devices.desktop.screenMat.map = desktopTex;
    this.devices.desktop.screenMat.needsUpdate = true;

    const androidTex = this.createPOSScreenTexture('android', 560, 720);
    androidTex.anisotropy = maxAniso;
    this.devices.android.screenMat.map?.dispose();
    this.devices.android.screenMat.map = androidTex;
    this.devices.android.screenMat.needsUpdate = true;

    const iosTex = this.createPOSScreenTexture('ios', 420, 880);
    iosTex.anisotropy = maxAniso;
    this.devices.ios.screenMat.map?.dispose();
    this.devices.ios.screenMat.map = iosTex;
    this.devices.ios.screenMat.needsUpdate = true;
  }

  private createPOSScreenTexture(
    device: ShowcaseDevice,
    w: number,
    h: number,
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const accent = this.config.accentColor;

    // Background
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);

    // Top app bar
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, w, device === 'desktop' ? 74 : 96);

    ctx.fillStyle = '#ffffff';
    ctx.font = `600 ${device === 'desktop' ? 28 : 26}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(this.config.shortName, 28, device === 'desktop' ? 46 : 62);

    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.font = `500 ${device === 'desktop' ? 18 : 16}px "Plus Jakarta Sans", sans-serif`;
    const badgeText =
      device === 'desktop' ? 'Windows / macOS' : device === 'android' ? 'Android PWA' : 'iOS WebClip';
    ctx.fillText(badgeText, w - ctx.measureText(badgeText).width - 28, device === 'desktop' ? 46 : 62);

    // Metric blocks
    const pad = 28;
    const topY = device === 'desktop' ? 104 : 126;
    const cols = device === 'ios' ? 2 : 3;
    const gap = 16;
    const cardW = (w - pad * 2 - gap * (cols - 1)) / cols;
    const cardH = device === 'ios' ? 110 : 108;

    const metrics = [
      { label: 'Doanh thu hom nay', val: '18.450.000 d' },
      { label: 'Don hang', val: '64 don' },
      { label: 'Ton kho', val: '1.280 SP' },
    ];

    for (let i = 0; i < cols; i++) {
      const cx = pad + i * (cardW + gap);
      ctx.fillStyle = '#ffffff';
      drawRoundRect(ctx, cx, topY, cardW, cardH, 14);
      ctx.fill();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = '500 15px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(metrics[i].label, cx + 16, topY + 38);

      ctx.fillStyle = '#0f172a';
      ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(metrics[i].val, cx + 16, topY + 78);
    }

    // Chart / Invoice section
    const bodyY = topY + cardH + 24;
    const bodyH = h - bodyY - 28;
    ctx.fillStyle = '#ffffff';
    drawRoundRect(ctx, pad, bodyY, w - pad * 2, bodyH, 16);
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Ban hang & Hoa don truc tuyen', pad + 24, bodyY + 44);

    // Draw clean bar columns
    const barAreaTop = bodyY + 76;
    const barAreaH = Math.min(200, bodyH - 120);
    const bars = [0.46, 0.72, 0.58, 0.88, 0.65, 0.94];
    const barCount = device === 'ios' ? 4 : 6;
    const barGap = 18;
    const barW = (w - pad * 2 - 48 - barGap * (barCount - 1)) / barCount;

    for (let i = 0; i < barCount; i++) {
      const bh = Math.max(24, barAreaH * bars[i]);
      const bx = pad + 24 + i * (barW + barGap);
      const by = barAreaTop + (barAreaH - bh);
      ctx.fillStyle = i === barCount - 1 ? accent : '#cbd5e1';
      drawRoundRect(ctx, bx, by, barW, bh, 8);
      ctx.fill();
    }

    // Bottom launcher tag on iOS
    if (device === 'ios') {
      const pillY = h - 76;
      ctx.fillStyle = '#e2e8f0';
      drawRoundRect(ctx, w * 0.3, pillY + 34, w * 0.4, 10, 5);
      ctx.fill();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    this.texturesToDispose.push(texture);
    return texture;
  }

  public update(): void {
    if (!this.devices) return;
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.getElapsedTime();

    for (const rig of Object.values(this.devices)) {
      const isSelected = rig.id === this.activeDevice;
      const targetScale = isSelected ? 1.1 : 0.92;
      const targetY = isSelected ? 0.03 + Math.sin(t * 1.8) * 0.008 : 0.0;
      const targetZ = isSelected ? rig.baseZ + 0.07 : rig.baseZ;
      const targetRotY = isSelected ? rig.baseRotY + Math.sin(t * 0.8) * 0.06 : rig.baseRotY;

      const s = THREE.MathUtils.damp(rig.root.scale.x, targetScale, 7, dt);
      rig.root.scale.setScalar(s);
      rig.root.position.y = THREE.MathUtils.damp(rig.root.position.y, targetY, 7, dt);
      rig.root.position.z = THREE.MathUtils.damp(rig.root.position.z, targetZ, 7, dt);
      rig.root.rotation.y = THREE.MathUtils.damp(rig.root.rotation.y, targetRotY, 6, dt);
      rig.accentMat.emissiveIntensity = THREE.MathUtils.damp(
        rig.accentMat.emissiveIntensity,
        isSelected ? 0.85 : 0.15,
        7,
        dt,
      );
    }
  }

  public dispose(): void {
    for (const tex of this.texturesToDispose) {
      tex.dispose();
    }
    this.pmremTexture?.dispose();
    super.dispose();
  }
}
