import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B1F1A] text-emerald-50 flex items-center justify-center p-4 font-sans">
          <div className="max-w-md w-full bg-[#112620] border border-emerald-800/60 rounded-2xl p-6 shadow-2xl text-center space-y-4">
            <h2 className="text-lg font-extrabold text-white">পেজটি লোড করতে সাময়িক সমস্যা হয়েছে</h2>
            <p className="text-xs text-emerald-200/80">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] text-xs font-extrabold rounded-xl cursor-pointer transition-all active:scale-95"
            >
              পেজ রিলোড করুন
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

declare global {
  interface Window {
    purgeAppCacheAndReload?: () => Promise<void>;
  }
}

// Suppress harmless Vite HMR WebSocket errors in dev container/iframe environments
if (typeof window !== 'undefined') {
  window.addEventListener('error', (event) => {
    if (
      event?.message?.includes('WebSocket closed without opened') ||
      event?.message?.includes('WebSocket') ||
      event?.filename?.includes('@vite/client')
    ) {
      event.preventDefault();
    }
  });

  window.addEventListener('unhandledrejection', (event) => {
    if (
      event?.reason?.message?.includes('WebSocket closed without opened') ||
      event?.reason?.message?.includes('WebSocket')
    ) {
      event.preventDefault();
    }
  });

  // Global helper for hard-refreshing app and purging all service worker & browser storage caches
  window.purgeAppCacheAndReload = async () => {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((r) => r.unregister()));
      }
      localStorage.setItem('iqbal_deploy_version', `force_${Date.now()}`);
    } catch (err) {
      console.warn('Cache purge notice:', err);
    }
    window.location.href = window.location.origin + window.location.pathname + '?v=' + Date.now();
  };

  // Auto-reload immediately when a new service worker version is deployed on Cloudflare Pages
  if ('serviceWorker' in navigator) {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!refreshing) {
        refreshing = true;
        window.location.reload();
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        navigator.serviceWorker.getRegistration().then((reg) => {
          reg?.update().catch((err) => console.warn('SW update notice:', err));
        }).catch((err) => console.warn('SW registration notice:', err));
      }
    });
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
