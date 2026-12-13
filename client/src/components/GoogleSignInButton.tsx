import { useEffect, useRef, useState } from 'react';
import { Alert } from './Feedback';
import { Spinner } from './Feedback';
import { GOOGLE_CLIENT_ID } from '../utils/constants';

interface GoogleId {
  initialize: (c: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string }) => void;
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
}
declare global { interface Window { google?: { accounts: { id: GoogleId } } } }

let scriptPromise: Promise<void> | null = null;
function loadGoogleScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true; s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => { scriptPromise = null; reject(new Error('Could not load Google Sign-In. Check your connection and reload the page.')); };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

/** Renders Google's official "Continue with Google" button; the returned ID token is verified by the backend. */
export function GoogleSignInButton({ onCredential, disabled }: { onCredential: (credential: string) => void; disabled?: boolean }) {
  const holder = useRef<HTMLDivElement>(null);
  const cb = useRef(onCredential);
  cb.current = onCredential;
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) { setState('error'); setMessage('Google sign-in is not configured. Set VITE_GOOGLE_CLIENT_ID for the frontend.'); return; }
    let cancelled = false;
    // Google draws the button at a fixed pixel width (200-400). A fixed 300 overflowed narrow phone cards and
    // pushed the button off to the right, so fit it to the space actually available.
    const draw = () => {
      if (cancelled || !holder.current || !window.google) return;
      const available = Math.floor(holder.current.getBoundingClientRect().width) || 300;
      const width = Math.max(200, Math.min(320, available));
      holder.current.innerHTML = '';
      window.google.accounts.id.renderButton(holder.current, { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', logo_alignment: 'left', width });
    };
    let resizeTimer = 0;
    const onResize = () => { window.clearTimeout(resizeTimer); resizeTimer = window.setTimeout(draw, 200); };
    loadGoogleScript()
      .then(() => {
        if (cancelled || !holder.current || !window.google) return;
        window.google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: (r) => cb.current(r.credential) });
        draw();
        window.addEventListener('resize', onResize);
        setState('ready');
      })
      .catch((e: Error) => { if (!cancelled) { setState('error'); setMessage(e.message); } });
    return () => { cancelled = true; window.clearTimeout(resizeTimer); window.removeEventListener('resize', onResize); };
  }, []);

  if (state === 'error') return <Alert kind="error" title="Sign-in unavailable">{message}</Alert>;
  return (
    <div className={disabled ? 'pointer-events-none opacity-60' : undefined} aria-busy={state === 'loading'}>
      {state === 'loading' && <Spinner label="Loading Google sign-in…" className="py-3" />}
      <div ref={holder} className="mx-auto flex min-h-[44px] w-full max-w-[320px] justify-center overflow-hidden" />
    </div>
  );
}
