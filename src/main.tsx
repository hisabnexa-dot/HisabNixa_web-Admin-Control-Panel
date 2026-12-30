import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initPWAInstallListener } from './hooks/usePWAInstall';

initPWAInstallListener();

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const registerSW = () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch(() => {
        // Ignore registration errors inside restricted iframe sandboxes
      });
  };
  if (document.readyState === 'complete') {
    registerSW();
  } else {
    window.addEventListener('load', registerSW, { once: true });
  }
}

createRoot(document.getElementById('root')!).render(<App />);
