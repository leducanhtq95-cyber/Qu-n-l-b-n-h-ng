import * as xb from 'xrblocks';
import {
  detectEnvironment,
  loadConfig,
  resetConfig,
  saveConfig,
} from './config';
import { PWAController } from './pwa/pwaController';
import { InstallerXRScene } from './scene/InstallerXRScene';
import { InstallerHubUI } from './ui/InstallerHubUI';

document.addEventListener('DOMContentLoaded', () => {
  let config = loadConfig();
  const env = detectEnvironment();

  // Optional standalone auto-launch into the sales app unless ?hub=1 is passed
  const params = new URLSearchParams(window.location.search);
  if (env.isStandalone && config.autoLaunchStandalone && params.get('hub') !== '1') {
    window.location.replace(config.targetUrl);
    return;
  }

  const pwa = new PWAController();
  const mount = document.getElementById('app-shell');
  if (!mount) return;

  let xrInitialized = false;
  let xrScene: InstallerXRScene | null = null;
  let hubUI: InstallerHubUI | null = null;

  const ensureXRInitialized = () => {
    if (xrInitialized) return;
    xrInitialized = true;

    xrScene = new InstallerXRScene(config, env.recommendedTab, {
      onDeviceSelected: (device) => {
        hubUI?.setDeviceFromXR(device);
      },
      onDownloadRequested: (device) => {
        void hubUI?.triggerPrimaryDownload(device);
      },
      onSessionStateChanged: (inXR) => {
        hubUI?.setInXRSession(inXR);
      },
    });

    const options = new xb.Options();
    options.xrButton.showEnterSimulatorButton = true;
    xb.add(xrScene);
    void xb.init(options);
  };

  hubUI = new InstallerHubUI(mount, config, env, pwa, {
    onConfigChange: (updated) => {
      config = updated;
      saveConfig(updated);
      xrScene?.updateConfig(updated);
    },
    onConfigReset: () => {
      const defaults = resetConfig();
      config = defaults;
      xrScene?.updateConfig(defaults);
      return defaults;
    },
    onDeviceFocusChange: (device) => {
      xrScene?.selectDevice(device, false);
    },
    onViewModeChange: (is3DMode) => {
      if (is3DMode) {
        ensureXRInitialized();
        window.dispatchEvent(new Event('resize'));
      }
    },
  });
});
