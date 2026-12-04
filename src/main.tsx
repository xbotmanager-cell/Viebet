import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {initPWAListeners, markServiceWorkerReady} from './hooks/usePWAInstall';
import './index.css';

initPWAListeners();
registerSW({
  immediate: true,
  onRegisteredSW() {
    markServiceWorkerReady();
  },
});

createRoot(document.getElementById('root')!).render(<App />);
