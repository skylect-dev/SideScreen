import { SideScreenRenderer } from './shared/renderer.js';

window.addEventListener('error', (e) => {
  window.chrome?.webview?.postMessage({
    type: 'jsError',
    message: e.message,
    source: e.filename,
    line: e.lineno
  });
});

window.addEventListener('unhandledrejection', (e) => {
  window.chrome?.webview?.postMessage({
    type: 'jsError',
    message: String(e.reason)
  });
});

const root = document.getElementById('display-root');
const renderer = new SideScreenRenderer(root, {
  interactive: false,
  onStepPage: (delta) => window.chrome?.webview?.postMessage({ type: 'stepPage', delta }),
  onSelectPage: (profileId) => window.chrome?.webview?.postMessage({ type: 'selectPage', profileId }),
  onMediaControl: (action) => window.chrome?.webview?.postMessage({ type: 'mediaControl', action })
});

if (window.chrome?.webview) {
  window.chrome.webview.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg || !msg.type) return;

    if (msg.type === 'state') {
      renderer.setState({
        config: msg.config,
        profile: msg.profile,
        snapshot: msg.snapshot
      });
    } else if (msg.type === 'telemetry') {
      renderer.updateTelemetry(msg.snapshot);
    } else if (msg.type === 'audio') {
      renderer.updateAudio(msg.audio);
    } else if (msg.type === 'notificationPopup') {
      renderer.showNotificationPopup(msg.item, msg.config);
    } else if (msg.type === 'resetPeaks') {
      renderer.resetPeaks();
    }
  });
  window.chrome.webview.postMessage({ type: 'ready' });
}
