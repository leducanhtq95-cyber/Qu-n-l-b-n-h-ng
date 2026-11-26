import { DEFAULT_LOGO_URL, InstallerConfig } from '../config';

function slugifyFileName(name: string): string {
  const normalized = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || 'QuanLyBanHang';
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapePowerShellSingle(text: string): string {
  return text.replace(/'/g, "''");
}

function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().toUpperCase();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'
    .replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    })
    .toUpperCase();
}

function shadeHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  const r = Math.max(0, Math.min(255, Math.round(((num >> 16) & 0xff) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((num >> 8) & 0xff) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((num & 0xff) * factor)));
  return `rgb(${r}, ${g}, ${b})`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export async function renderAppIconDataUrl(
  config: InstallerConfig,
  size: number,
  maskable = false,
): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const iconSrc = config.customIconDataUrl || DEFAULT_LOGO_URL;
  const pad = maskable ? size * 0.15 : size * 0.06;

  try {
    const img = await loadImage(iconSrc);
    // Crisp white square background so the oval emblem stays clean & undistorted
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);

    const availW = size - pad * 2;
    const availH = size - pad * 2;
    const scale = Math.min(availW / img.width, availH / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const dx = (size - drawW) / 2;
    const dy = (size - drawH) / 2;
    ctx.drawImage(img, dx, dy, drawW, drawH);

    if (!maskable) {
      ctx.strokeStyle = 'rgba(21, 128, 61, 0.18)';
      ctx.lineWidth = Math.max(2, size * 0.014);
      ctx.strokeRect(
        ctx.lineWidth / 2,
        ctx.lineWidth / 2,
        size - ctx.lineWidth,
        size - ctx.lineWidth,
      );
    }
    return canvas.toDataURL('image/png');
  } catch {
    // Fallback to procedural brand icon only if image fails to load
  }

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, config.accentColor);
  grad.addColorStop(1, shadeHex(config.accentColor, 0.72));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const inner = size - pad * 2;

  ctx.save();
  ctx.translate(pad, pad);

  // Outer POS card
  ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineWidth = Math.max(2, inner * 0.018);
  drawRoundedRect(ctx, inner * 0.18, inner * 0.24, inner * 0.64, inner * 0.52, inner * 0.06);
  ctx.fill();
  ctx.stroke();

  // Top header bar inside card
  ctx.fillStyle = '#ffffff';
  drawRoundedRect(ctx, inner * 0.26, inner * 0.3, inner * 0.19, inner * 0.05, inner * 0.025);
  ctx.fill();

  ctx.fillStyle = '#5eead4';
  ctx.beginPath();
  ctx.arc(inner * 0.69, inner * 0.325, inner * 0.026, 0, Math.PI * 2);
  ctx.fill();

  // Divider
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
  ctx.lineWidth = Math.max(1.5, inner * 0.014);
  ctx.beginPath();
  ctx.moveTo(inner * 0.26, inner * 0.405);
  ctx.lineTo(inner * 0.74, inner * 0.405);
  ctx.stroke();

  // Revenue bars
  ctx.fillStyle = '#99f6e4';
  drawRoundedRect(ctx, inner * 0.26, inner * 0.49, inner * 0.12, inner * 0.19, inner * 0.024);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  drawRoundedRect(ctx, inner * 0.44, inner * 0.55, inner * 0.12, inner * 0.13, inner * 0.024);
  ctx.fill();

  ctx.fillStyle = '#5eead4';
  drawRoundedRect(ctx, inner * 0.62, inner * 0.45, inner * 0.12, inner * 0.23, inner * 0.024);
  ctx.fill();

  ctx.restore();
  return canvas.toDataURL('image/png');
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = src;
  });
}

export function triggerFileDownload(content: string | Blob, filename: string, mimeType: string): void {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function triggerDataUrlDownload(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/**
 * 1. Windows 1-Click Batch Installer (.bat)
 * Detects Chrome or Edge, embeds a real PNG -> ICO icon generator via PowerShell,
 * creates Desktop + Start Menu shortcuts in native --app mode, and launches the app.
 */
export async function downloadWindowsBatchInstaller(config: InstallerConfig): Promise<string> {
  const slug = slugifyFileName(config.appName);
  const filename = `CaiDat-${slug}-Windows.bat`;
  const iconDataUrl = await renderAppIconDataUrl(config, 128, false);
  const iconBase64 = iconDataUrl.split(',')[1] || '';
  const psAppName = escapePowerShellSingle(config.appName);
  const psUrl = escapePowerShellSingle(config.targetUrl);
  const psFolder = escapePowerShellSingle(slug);

  const lines = [
    '@echo off',
    'chcp 65001 >nul',
    `title Cai dat ${slug} cho Windows`,
    'echo ========================================================',
    `echo   BO CAI DAT: ${slug}`,
    'echo   Che do ung dung doc lap cho Windows 10 / Windows 11',
    'echo ========================================================',
    'echo.',
    'echo Dang tao bieu tuong va loi tat tren Desktop & Start Menu...',
    'powershell -NoProfile -ExecutionPolicy Bypass -Command ^',
    `"$ErrorActionPreference='Stop'; ` +
      `$appName='${psAppName}'; ` +
      `$url='${psUrl}'; ` +
      `$dir=Join-Path $env:LOCALAPPDATA '${psFolder}'; ` +
      `New-Item -ItemType Directory -Force -Path $dir | Out-Null; ` +
      `$pngBytes=[Convert]::FromBase64String('${iconBase64}'); ` +
      `$icoPath=Join-Path $dir 'app.ico'; ` +
      `$ms=New-Object System.IO.MemoryStream; ` +
      `$bw=New-Object System.IO.BinaryWriter($ms); ` +
      `$bw.Write([UInt16]0); $bw.Write([UInt16]1); $bw.Write([UInt16]1); ` +
      `$bw.Write([Byte]128); $bw.Write([Byte]128); $bw.Write([Byte]0); $bw.Write([Byte]0); ` +
      `$bw.Write([UInt16]1); $bw.Write([UInt16]32); ` +
      `$bw.Write([UInt32]$pngBytes.Length); $bw.Write([UInt32]22); ` +
      `$bw.Write($pngBytes); $bw.Flush(); ` +
      `[System.IO.File]::WriteAllBytes($icoPath, $ms.ToArray()); ` +
      `$candidates=@(` +
      `Join-Path $env:ProgramFiles 'Google\\Chrome\\Application\\chrome.exe',` +
      `Join-Path ${'${env:ProgramFiles(x86)}'} 'Google\\Chrome\\Application\\chrome.exe',` +
      `Join-Path $env:LOCALAPPDATA 'Google\\Chrome\\Application\\chrome.exe',` +
      `Join-Path ${'${env:ProgramFiles(x86)}'} 'Microsoft\\Edge\\Application\\msedge.exe',` +
      `Join-Path $env:ProgramFiles 'Microsoft\\Edge\\Application\\msedge.exe'` +
      `); ` +
      `$browser=$candidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1; ` +
      `$shell=New-Object -ComObject WScript.Shell; ` +
      `$desktop=[Environment]::GetFolderPath('Desktop'); ` +
      `$startMenu=Join-Path $env:APPDATA 'Microsoft\\Windows\\Start Menu\\Programs'; ` +
      `$targets=@((Join-Path $desktop ($appName + '.lnk')), (Join-Path $startMenu ($appName + '.lnk'))); ` +
      `foreach($t in $targets){ ` +
      `$s=$shell.CreateShortcut($t); ` +
      `if($browser){ $s.TargetPath=$browser; $s.Arguments='--app=\"' + $url + '\" --start-maximized'; } ` +
      `else { $s.TargetPath=$url; } ` +
      `$s.IconLocation=$icoPath + ',0'; ` +
      `$s.Description=$appName; ` +
      `$s.Save(); ` +
      `} ` +
      `if($browser){ Start-Process $browser -ArgumentList ('--app=\"' + $url + '\" --start-maximized') } else { Start-Process $url }"`,
    'if %errorlevel% neq 0 (',
    '  echo.',
    '  echo [LOI] Khong the tao loi tat tu dong. Dang mo bang trinh duyet mac dinh...',
    `  start "" "${config.targetUrl}"`,
    '  pause',
    '  exit /b 1',
    ')',
    'echo.',
    'echo [THANH CONG] Da cai dat xong! Bieu tuong da co tren man hinh Desktop.',
    'timeout /t 3 >nul',
    '',
  ].join('\r\n');

  triggerFileDownload(lines, filename, 'application/bat;charset=utf-8');
  return filename;
}

/**
 * 2. Windows PowerShell Script (.ps1)
 */
export async function downloadWindowsPowerShellInstaller(config: InstallerConfig): Promise<string> {
  const slug = slugifyFileName(config.appName);
  const filename = `CaiDat-${slug}-Windows.ps1`;
  const iconDataUrl = await renderAppIconDataUrl(config, 128, false);
  const iconBase64 = iconDataUrl.split(',')[1] || '';

  const ps = [
    '#Requires -Version 5.1',
    `$AppName = '${escapePowerShellSingle(config.appName)}'`,
    `$TargetUrl = '${escapePowerShellSingle(config.targetUrl)}'`,
    `$InstallDir = Join-Path $env:LOCALAPPDATA '${escapePowerShellSingle(slug)}'`,
    'New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null',
    '',
    '# Tao file bieu tuong (.ico) tu anh PNG nhung san',
    `$PngBytes = [Convert]::FromBase64String('${iconBase64}')`,
    "$IcoPath = Join-Path $InstallDir 'app.ico'",
    '$Ms = New-Object System.IO.MemoryStream',
    '$Bw = New-Object System.IO.BinaryWriter($Ms)',
    '$Bw.Write([UInt16]0); $Bw.Write([UInt16]1); $Bw.Write([UInt16]1)',
    '$Bw.Write([Byte]128); $Bw.Write([Byte]128); $Bw.Write([Byte]0); $Bw.Write([Byte]0)',
    '$Bw.Write([UInt16]1); $Bw.Write([UInt16]32)',
    '$Bw.Write([UInt32]$PngBytes.Length); $Bw.Write([UInt32]22)',
    '$Bw.Write($PngBytes); $Bw.Flush()',
    '[System.IO.File]::WriteAllBytes($IcoPath, $Ms.ToArray())',
    '',
    '# Tim Chrome hoac Microsoft Edge de mo o che do ung dung doc lap',
    '$BrowserPaths = @(',
    "  (Join-Path $env:ProgramFiles 'Google\\Chrome\\Application\\chrome.exe'),",
    "  (Join-Path ${env:ProgramFiles(x86)} 'Google\\Chrome\\Application\\chrome.exe'),",
    "  (Join-Path $env:LOCALAPPDATA 'Google\\Chrome\\Application\\chrome.exe'),",
    "  (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\\Edge\\Application\\msedge.exe'),",
    "  (Join-Path $env:ProgramFiles 'Microsoft\\Edge\\Application\\msedge.exe')",
    ')',
    '$Browser = $BrowserPaths | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1',
    '',
    '$WshShell = New-Object -ComObject WScript.Shell',
    "$DesktopPath = Join-Path ([Environment]::GetFolderPath('Desktop')) ($AppName + '.lnk')",
    "$StartMenuPath = Join-Path (Join-Path $env:APPDATA 'Microsoft\\Windows\\Start Menu\\Programs') ($AppName + '.lnk')",
    '',
    'foreach ($ShortcutFile in @($DesktopPath, $StartMenuPath)) {',
    '  $Shortcut = $WshShell.CreateShortcut($ShortcutFile)',
    '  if ($Browser) {',
    '    $Shortcut.TargetPath = $Browser',
    '    $Shortcut.Arguments = "--app=`"$TargetUrl`" --start-maximized"',
    '  } else {',
    '    $Shortcut.TargetPath = $TargetUrl',
    '  }',
    '  $Shortcut.IconLocation = "$IcoPath,0"',
    '  $Shortcut.Description = $AppName',
    '  $Shortcut.Save()',
    '}',
    '',
    'Write-Host "Da cai dat thanh cong: $AppName" -ForegroundColor Green',
    'if ($Browser) {',
    '  Start-Process $Browser -ArgumentList "--app=`"$TargetUrl`" --start-maximized"',
    '} else {',
    '  Start-Process $TargetUrl',
    '}',
    '',
  ].join('\r\n');

  // UTF-8 BOM helps Windows PowerShell 5.1 parse Vietnamese characters cleanly
  triggerFileDownload('\uFEFF' + ps, filename, 'text/plain;charset=utf-8');
  return filename;
}

/**
 * 3. Windows Internet Shortcut (.url)
 */
export function downloadWindowsUrlShortcut(config: InstallerConfig): string {
  const slug = slugifyFileName(config.appName);
  const filename = `${slug}.url`;
  const content = ['[InternetShortcut]', `URL=${config.targetUrl}`, ''].join('\r\n');
  triggerFileDownload(content, filename, 'application/internet-shortcut;charset=utf-8');
  return filename;
}

/**
 * 4. Electron Standalone EXE Builder Script (.bat)
 * Scaffolds a clean Electron project with the real app icon (.ico) and builds a standalone Windows .exe via electron-builder.
 */
export async function downloadElectronBuilderScript(config: InstallerConfig): Promise<string> {
  const slug = slugifyFileName(config.appName);
  const filename = `DongGoi-EXE-${slug}-Electron.bat`;
  const safeName = config.appName.replace(/"/g, '');
  const appId = `vn.qlbh.${slug.toLowerCase().replace(/[^a-z0-9]/g, '') || 'pos'}`;
  const iconDataUrl = await renderAppIconDataUrl(config, 256, false);
  const iconBase64 = iconDataUrl.split(',')[1] || '';

  const bat = [
    '@echo off',
    'chcp 65001 >nul',
    `title Dong goi file EXE doc lap - ${slug}`,
    'where node >nul 2>nul',
    'if %errorlevel% neq 0 (',
    '  echo [THIEU NODE.JS] Vui long cai dat Node.js LTS tai https://nodejs.org roi chay lai file nay.',
    '  pause',
    '  exit /b 1',
    ')',
    `set "DIR=%USERPROFILE%\\Desktop\\${slug}-Electron"`,
    'mkdir "%DIR%" 2>nul',
    'cd /d "%DIR%"',
    'echo Dang tao bieu tuong icon.ico tu logo phan mem...',
    'powershell -NoProfile -ExecutionPolicy Bypass -Command ^',
    `"$png=[Convert]::FromBase64String('${iconBase64}'); ` +
      `$ms=New-Object System.IO.MemoryStream; ` +
      `$bw=New-Object System.IO.BinaryWriter($ms); ` +
      `$bw.Write([UInt16]0); $bw.Write([UInt16]1); $bw.Write([UInt16]1); ` +
      `$bw.Write([Byte]0); $bw.Write([Byte]0); $bw.Write([Byte]0); $bw.Write([Byte]0); ` +
      `$bw.Write([UInt16]1); $bw.Write([UInt16]32); ` +
      `$bw.Write([UInt32]$png.Length); $bw.Write([UInt32]22); ` +
      `$bw.Write($png); $bw.Flush(); ` +
      `[System.IO.File]::WriteAllBytes('icon.ico', $ms.ToArray())"`,
    'echo Dang tao ma nguon ung dung Electron...',
    '(',
    '  echo {',
    `  echo   "name": "${slug.toLowerCase()}",`,
    '  echo   "version": "1.0.0",',
    `  echo   "description": "${safeName}",`,
    '  echo   "main": "main.js",',
    '  echo   "scripts": { "start": "electron .", "build": "electron-builder --win nsis" },',
    '  echo   "build": {',
    `  echo     "appId": "${appId}",`,
    `  echo     "productName": "${safeName}",`,
    '  echo     "win": { "target": "nsis", "icon": "icon.ico" }',
    '  echo   }',
    '  echo }',
    ') > package.json',
    '(',
    "  echo const path = require('path');",
    "  echo const { app, BrowserWindow, shell } = require('electron');",
    '  echo function createWindow() {',
    '  echo   const win = new BrowserWindow({',
    '  echo     width: 1366, height: 840, autoHideMenuBar: true,',
    `  echo     title: "${safeName}",`,
    "  echo     icon: path.join(__dirname, 'icon.ico'),",
    '  echo     webPreferences: { contextIsolation: true, nodeIntegration: false }',
    '  echo   });',
    `  echo   win.loadURL("${config.targetUrl}");`,
    "  echo   win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });",
    '  echo }',
    '  echo app.whenReady().then(createWindow);',
    "  echo app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });",
    ') > main.js',
    'echo Dang cai dat Electron va dong goi file cai dat .EXE...',
    'call npm install --save-dev electron electron-builder',
    'call npm run build',
    'echo.',
    'echo [HOAN TAT] File cai dat .EXE nam trong thu muc: %DIR%\\dist',
    'explorer "%DIR%\\dist"',
    'pause',
    '',
  ].join('\r\n');

  triggerFileDownload(bat, filename, 'application/bat;charset=utf-8');
  return filename;
}

/**
 * 4b. Cloud Builder GitHub Actions Workflow (.yml)
 * Automatically compiles BOTH a real Windows .EXE (Electron NSIS) and a real Android .APK (Capacitor WebView)
 * on GitHub's free cloud runners with the embedded app logo — zero local SDKs required.
 */
export async function downloadCloudExeApkWorkflow(config: InstallerConfig): Promise<string> {
  const slug = slugifyFileName(config.appName);
  const filename = `build-exe-apk-${slug.toLowerCase()}.yml`;
  const safeName = config.appName.replace(/"/g, '');
  const pkgSlug = slug.toLowerCase().replace(/[^a-z0-9]/g, '') || 'pos';
  const appId = `vn.qlbh.${pkgSlug}`;
  const iconDataUrl = await renderAppIconDataUrl(config, 256, false);
  const iconBase64 = iconDataUrl.split(',')[1] || '';

  const yml = `name: Build Windows EXE & Android APK (${safeName})

on:
  workflow_dispatch:

jobs:
  build-windows-exe:
    runs-on: windows-latest
    steps:
      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 20

      - name: Prepare Electron Project & App Icon
        shell: pwsh
        run: |
          New-Item -ItemType Directory -Force -Path app | Out-Null
          Set-Location app
          $png = [Convert]::FromBase64String("${iconBase64}")
          $ms = New-Object System.IO.MemoryStream
          $bw = New-Object System.IO.BinaryWriter($ms)
          $bw.Write([UInt16]0); $bw.Write([UInt16]1); $bw.Write([UInt16]1)
          $bw.Write([Byte]0); $bw.Write([Byte]0); $bw.Write([Byte]0); $bw.Write([Byte]0)
          $bw.Write([UInt16]1); $bw.Write([UInt16]32)
          $bw.Write([UInt32]$png.Length); $bw.Write([UInt32]22)
          $bw.Write($png); $bw.Flush()
          [System.IO.File]::WriteAllBytes("icon.ico", $ms.ToArray())

          @'
          {
            "name": "${pkgSlug}-desktop",
            "version": "1.0.0",
            "description": "${safeName}",
            "main": "main.js",
            "scripts": { "build": "electron-builder --win nsis" },
            "build": {
              "appId": "${appId}",
              "productName": "${safeName}",
              "win": { "target": "nsis", "icon": "icon.ico" }
            }
          }
          '@ | Set-Content -Encoding UTF8 package.json

          @'
          const path = require("path");
          const { app, BrowserWindow, shell } = require("electron");
          function createWindow() {
            const win = new BrowserWindow({
              width: 1366,
              height: 840,
              autoHideMenuBar: true,
              title: "${safeName}",
              icon: path.join(__dirname, "icon.ico"),
              webPreferences: { contextIsolation: true, nodeIntegration: false }
            });
            win.loadURL("${config.targetUrl}");
            win.webContents.setWindowOpenHandler(({ url }) => {
              shell.openExternal(url);
              return { action: "deny" };
            });
          }
          app.whenReady().then(createWindow);
          app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
          '@ | Set-Content -Encoding UTF8 main.js

      - name: Build Windows Installer (.EXE)
        working-directory: app
        run: |
          npm install --save-dev electron electron-builder
          npm run build

      - name: Upload Windows .EXE Artifact
        uses: actions/upload-artifact@v4
        with:
          name: ${slug}-Windows-EXE
          path: app/dist/*.exe

  build-android-apk:
    runs-on: ubuntu-latest
    steps:
      - name: Setup Node.js & Java 21
        uses: actions/setup-node@v4
        with:
          node-version: 20

      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 21

      - name: Prepare Capacitor Android Project & Logo
        run: |
          mkdir -p android-app/www
          cd android-app
          cat > www/index.html << 'HTML'
          <!doctype html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${config.targetUrl}"></head><body>Dang mo ${safeName}...</body></html>
          HTML
          npm init -y
          npm install @capacitor/core @capacitor/cli @capacitor/android
          cat > capacitor.config.json << 'JSON'
          {
            "appId": "${appId}",
            "appName": "${safeName}",
            "webDir": "www",
            "server": {
              "url": "${config.targetUrl}",
              "cleartext": false
            }
          }
          JSON
          npx cap add android
          echo "${iconBase64}" | base64 -d > icon.png
          for d in mipmap-mdpi mipmap-hdpi mipmap-xhdpi mipmap-xxhdpi mipmap-xxxhdpi; do
            mkdir -p "android/app/src/main/res/$d"
            cp icon.png "android/app/src/main/res/$d/ic_launcher.png"
            cp icon.png "android/app/src/main/res/$d/ic_launcher_round.png"
          done

      - name: Compile Android APK
        working-directory: android-app/android
        run: ./gradlew assembleDebug

      - name: Upload Android .APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: ${slug}-Android-APK
          path: android-app/android/app/build/outputs/apk/debug/*.apk
`;

  triggerFileDownload(yml, filename, 'text/yaml;charset=utf-8');
  return filename;
}

/**
 * 5. macOS 1-Click Application Bundle Installer (.command)
 * Creates ~/Applications/<AppName>.app with Info.plist and launcher executable.
 */
export async function downloadMacOSInstaller(config: InstallerConfig): Promise<string> {
  const slug = slugifyFileName(config.appName);
  const filename = `CaiDat-${slug}-macOS.command`;
  const bundleId = `vn.qlbh.${slug.toLowerCase().replace(/[^a-z0-9]/g, '') || 'pos'}`;
  const iconDataUrl = await renderAppIconDataUrl(config, 256, false);
  const iconBase64 = iconDataUrl.split(',')[1] || '';

  const sh = [
    '#!/bin/bash',
    'set -e',
    `APP_NAME="${config.appName.replace(/"/g, '\\"')}"`,
    `TARGET_URL="${config.targetUrl.replace(/"/g, '\\"')}"`,
    'APP_DIR="$HOME/Applications/${APP_NAME}.app"',
    'CONTENTS="$APP_DIR/Contents"',
    'MACOS_DIR="$CONTENTS/MacOS"',
    'RES_DIR="$CONTENTS/Resources"',
    '',
    'echo "Dang cai dat $APP_NAME vao $APP_DIR ..."',
    'mkdir -p "$MACOS_DIR" "$RES_DIR"',
    '',
    'cat > "$CONTENTS/Info.plist" <<EOF',
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    '<dict>',
    '  <key>CFBundleExecutable</key>',
    '  <string>launcher</string>',
    '  <key>CFBundleIdentifier</key>',
    `  <string>${bundleId}</string>`,
    '  <key>CFBundleName</key>',
    `  <string>${escapeXml(config.appName)}</string>`,
    '  <key>CFBundleDisplayName</key>',
    `  <string>${escapeXml(config.appName)}</string>`,
    '  <key>CFBundleVersion</key>',
    '  <string>1.0</string>',
    '  <key>CFBundlePackageType</key>',
    '  <string>APPL</string>',
    '  <key>CFBundleIconFile</key>',
    '  <string>AppIcon</string>',
    '</dict>',
    '</plist>',
    'EOF',
    '',
    '# Tao icon .icns bang cong cu iconutil co san cua macOS',
    'TMP_ICON_DIR=$(mktemp -d)',
    `echo "${iconBase64}" | base64 --decode > "$TMP_ICON_DIR/base.png"`,
    'mkdir -p "$TMP_ICON_DIR/AppIcon.iconset"',
    'sips -z 128 128 "$TMP_ICON_DIR/base.png" --out "$TMP_ICON_DIR/AppIcon.iconset/icon_128x128.png" >/dev/null 2>&1 || true',
    'sips -z 256 256 "$TMP_ICON_DIR/base.png" --out "$TMP_ICON_DIR/AppIcon.iconset/icon_256x256.png" >/dev/null 2>&1 || true',
    'iconutil -c icns "$TMP_ICON_DIR/AppIcon.iconset" -o "$RES_DIR/AppIcon.icns" >/dev/null 2>&1 || true',
    'rm -rf "$TMP_ICON_DIR"',
    '',
    'cat > "$MACOS_DIR/launcher" <<EOF',
    '#!/bin/bash',
    'CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"',
    'EDGE="/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"',
    'if [ -x "$CHROME" ]; then',
    `  "$CHROME" --app="${config.targetUrl}" >/dev/null 2>&1 &`,
    'elif [ -x "$EDGE" ]; then',
    `  "$EDGE" --app="${config.targetUrl}" >/dev/null 2>&1 &`,
    'else',
    `  open "${config.targetUrl}"`,
    'fi',
    'EOF',
    '',
    'chmod +x "$MACOS_DIR/launcher"',
    'ln -sfn "$APP_DIR" "$HOME/Desktop/${APP_NAME}.app" 2>/dev/null || true',
    'echo "Cai dat thanh cong! Dang mo ung dung..."',
    'open "$APP_DIR"',
    '',
  ].join('\n');

  triggerFileDownload(sh, filename, 'application/x-sh;charset=utf-8');
  return filename;
}

/**
 * 6. Real iOS Apple Configuration Profile (.mobileconfig)
 * Installs a fullscreen native-style Home Screen WebClip on iPhone & iPad!
 */
export async function downloadIOSMobileConfig(config: InstallerConfig): Promise<string> {
  const slug = slugifyFileName(config.appName);
  const filename = `${slug}-iOS.mobileconfig`;
  const iconDataUrl = await renderAppIconDataUrl(config, 180, false);
  const rawBase64 = iconDataUrl.split(',')[1] || '';
  const wrappedBase64 = rawBase64.match(/.{1,68}/g)?.join('\n        ') || rawBase64;

  const rootUUID = generateUUID();
  const clipUUID = generateUUID();
  const idSlug = slug.toLowerCase().replace(/[^a-z0-9]/g, '') || 'pos';

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>FullScreen</key>
      <true/>
      <key>Icon</key>
      <data>
        ${wrappedBase64}
      </data>
      <key>IgnoreManifestScope</key>
      <false/>
      <key>IsRemovable</key>
      <true/>
      <key>Label</key>
      <string>${escapeXml(config.shortName || config.appName)}</string>
      <key>PayloadDescription</key>
      <string>Biểu tượng ứng dụng ${escapeXml(config.appName)} trên màn hình chính iPhone / iPad.</string>
      <key>PayloadDisplayName</key>
      <string>${escapeXml(config.appName)}</string>
      <key>PayloadIdentifier</key>
      <string>vn.qlbh.${idSlug}.webclip</string>
      <key>PayloadType</key>
      <string>com.apple.webClip.managed</string>
      <key>PayloadUUID</key>
      <string>${clipUUID}</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
      <key>Precomposed</key>
      <true/>
      <key>URL</key>
      <string>${escapeXml(config.targetUrl)}</string>
    </dict>
  </array>
  <key>PayloadDescription</key>
  <string>Cài đặt ứng dụng ${escapeXml(config.appName)} toàn màn hình cho iPhone và iPad.</string>
  <key>PayloadDisplayName</key>
  <string>${escapeXml(config.appName)}</string>
  <key>PayloadIdentifier</key>
  <string>vn.qlbh.${idSlug}.profile</string>
  <key>PayloadOrganization</key>
  <string>${escapeXml(config.appName)}</string>
  <key>PayloadRemovalDisallowed</key>
  <false/>
  <key>PayloadType</key>
  <string>Configuration</string>
  <key>PayloadUUID</key>
  <string>${rootUUID}</string>
  <key>PayloadVersion</key>
  <integer>1</integer>
</dict>
</plist>
`;

  triggerFileDownload(xml, filename, 'application/x-apple-aspen-config');
  return filename;
}

/**
 * 7. Android APK / TWA Manifest & Build Script (Bubblewrap)
 */
export function downloadAndroidTWABuilder(config: InstallerConfig): string {
  const slug = slugifyFileName(config.appName);
  const filename = `DongGoi-APK-${slug}-Android.bat`;
  const appUrl = window.location.origin;
  const manifestUrl = `${appUrl}/manifest.webmanifest`;
  const host = window.location.host;
  const pkgId = `vn.qlbh.${slug.toLowerCase().replace(/[^a-z0-9]/g, '') || 'pos'}`;

  const twaManifest = JSON.stringify(
    {
      packageId: pkgId,
      host,
      name: config.appName,
      launcherName: config.shortName,
      display: 'standalone',
      themeColor: config.accentColor,
      navigationColor: config.accentColor,
      backgroundColor: '#F8FAFC',
      enableNotifications: false,
      startUrl: '/',
      iconUrl: `${appUrl}/pwa-512x512.png`,
      maskableIconUrl: `${appUrl}/pwa-maskable-512x512.png`,
      webManifestUrl: manifestUrl,
      fallbackType: 'customtabs',
      appVersionName: '1.0.0',
      appVersionCode: 1,
    },
    null,
    2,
  );

  const script = [
    '@echo off',
    'chcp 65001 >nul',
    `title Dong goi file APK Android - ${slug}`,
    'echo ========================================================',
    `echo   TAO FILE CAI DAT ANDROID (.APK) CHO ${slug}`,
    'echo ========================================================',
    'where node >nul 2>nul',
    'if %errorlevel% neq 0 (',
    '  echo [THIEU NODE.JS] Hay cai dat Node.js LTS tai https://nodejs.org',
    '  pause',
    '  exit /b 1',
    ')',
    `set "DIR=%USERPROFILE%\\Desktop\\${slug}-Android-APK"`,
    'mkdir "%DIR%" 2>nul',
    'cd /d "%DIR%"',
    'echo Dang khoi tao du an Android Trusted Web Activity (Bubblewrap)...',
    `echo ${twaManifest.replace(/\r?\n/g, ' ').replace(/"/g, '\\"')} > twa-manifest-reference.json`,
    `call npx @bubblewrap/cli init --manifest="${manifestUrl}"`,
    'call npx @bubblewrap/cli build',
    'echo.',
    'echo [HOAN TAT] File app-release-signed.apk nam trong thu muc: %DIR%',
    'explorer "%DIR%"',
    'pause',
    '',
  ].join('\r\n');

  triggerFileDownload(script, filename, 'application/bat;charset=utf-8');
  return filename;
}

/**
 * 8. Download PNG Icon Pack (180px iOS, 192px Android, 512px Store)
 */
export async function downloadIconPng(
  config: InstallerConfig,
  size: number,
  label: string,
  maskable = false,
): Promise<string> {
  const slug = slugifyFileName(config.appName);
  const filename = `${slug}-${label}-${size}x${size}.png`;
  const dataUrl = await renderAppIconDataUrl(config, size, maskable);
  triggerDataUrlDownload(dataUrl, filename);
  return filename;
}
