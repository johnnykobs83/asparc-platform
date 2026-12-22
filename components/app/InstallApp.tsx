'use client';

import { useEffect, useState } from 'react';

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** Registers the service worker once per visit. Safe to render on any page. */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  }, []);
  return null;
}

/**
 * "Add ASPARC to your phone" card. Android/Chrome: one-tap install. iPhone: the Share → Add to Home Screen steps.
 * Hidden once the app is installed (opened from the home screen) or dismissed.
 */
export function InstallAppCard() {
  const [prompt, setPrompt] = useState<PromptEvent | null>(null);
  const [mode, setMode] = useState<'hidden' | 'android' | 'ios' | 'other'>('hidden');

  useEffect(() => {
    const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone;
    let dismissed = false;
    try { dismissed = localStorage.getItem('asparc-install-dismissed') === '1'; } catch { /* storage blocked */ }
    if (standalone || dismissed) return;
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
    const mobile = ios || /Android|Mobi/.test(ua);
    if (ios) setMode('ios');
    else if (mobile) setMode('other');
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e as PromptEvent); setMode('android'); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  if (mode === 'hidden') return null;
  const dismiss = () => { try { localStorage.setItem('asparc-install-dismissed', '1'); } catch { /* storage blocked */ } setMode('hidden'); };

  return (
    <div className="card mb-5 flex flex-col gap-3 border-royal/30 p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-4">
        <img src="/brand/app-icon-192.png" alt="" className="h-12 w-12 shrink-0 rounded-xl border border-line" />
        <div>
          <p className="font-display text-lg font-bold uppercase leading-tight">Put ASPARC on your phone</p>
          {mode === 'ios' ? (
            <p className="mt-1 text-sm text-muted">In Safari, tap <strong>Share</strong> <span aria-hidden="true">(the square with the arrow)</span>, then <strong>Add to Home Screen</strong>. Your program, reports and booking open like an app.</p>
          ) : mode === 'android' ? (
            <p className="mt-1 text-sm text-muted">Install the ASPARC app: your program, reports and booking, one tap from your home screen.</p>
          ) : (
            <p className="mt-1 text-sm text-muted">In your browser menu <span aria-hidden="true">(⋮)</span>, tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>
          )}
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
        {mode === 'android' && prompt && (
          <button type="button" className="btn-primary" onClick={async () => { await prompt.prompt(); await prompt.userChoice.catch(() => null); setPrompt(null); setMode('hidden'); }}>Install</button>
        )}
        <button type="button" className="rounded-lg px-3 py-2 text-sm font-semibold text-muted hover:text-charcoal" onClick={dismiss}>Not now</button>
      </div>
    </div>
  );
}
