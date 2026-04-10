import { Component, ErrorInfo, ReactNode } from 'react';

interface Props { children: ReactNode }
interface State { hasError: boolean; isChunkError: boolean }

const RELOAD_KEY = 'eb_reload_count';

function isChunkLoadError(error: Error): boolean {
  return (
    error.name === 'ChunkLoadError' ||
    /loading chunk \d+ failed/i.test(error.message) ||
    /failed to fetch dynamically imported module/i.test(error.message) ||
    /dynamically imported module/i.test(error.message) ||
    /cannot find module/i.test(error.message)
  );
}

/* ─── Shared layout shell ─────────────────────────────────────────────────── */
function Shell({ children }: { children: ReactNode }) {
  return (
    <div
      dir="ltr"
      style={{
        minHeight: '100svh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem 1rem',
        background: 'linear-gradient(160deg,#f0f4ff 0%,#fafbff 60%,#f5f0ff 100%)',
        fontFamily: "'Segoe UI', system-ui, sans-serif",
      }}
    >
      {/* Brand mark */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '2.5rem' }}>
        <div
          style={{
            width: 42, height: 42, borderRadius: 12,
            background: 'linear-gradient(135deg,#2563eb,#7c3aed)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 4px 14px rgba(37,99,235,0.35)',
          }}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3L4 7v5c0 5.25 3.5 10.15 8 11.35C16.5 22.15 20 17.25 20 12V7L12 3z"/>
            <path d="m9 12 2 2 4-4"/>
          </svg>
        </div>
        <span style={{ fontWeight: 700, fontSize: '1.1rem', color: '#1e293b', letterSpacing: '-0.02em' }}>
          Avocats Intelligents
        </span>
      </div>

      {/* Card */}
      <div
        style={{
          background: 'white',
          borderRadius: 24,
          padding: '2.5rem 2rem',
          maxWidth: 420,
          width: '100%',
          boxShadow: '0 8px 40px rgba(0,0,0,0.08)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '1.25rem',
          textAlign: 'center',
        }}
      >
        {children}
      </div>
    </div>
  );
}

/* ─── Reload button ────────────────────────────────────────────────────────── */
function ReloadButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      onClick={onClick}
      style={{
        marginTop: '0.5rem',
        padding: '0.7rem 2rem',
        borderRadius: 12,
        border: 'none',
        background: 'linear-gradient(135deg,#2563eb,#7c3aed)',
        color: 'white',
        fontWeight: 600,
        fontSize: '0.92rem',
        cursor: 'pointer',
        boxShadow: '0 4px 14px rgba(37,99,235,0.35)',
        transition: 'opacity 0.2s',
        letterSpacing: '0.01em',
        width: '100%',
      }}
      onMouseEnter={e => (e.currentTarget.style.opacity = '0.88')}
      onMouseLeave={e => (e.currentTarget.style.opacity = '1')}
    >
      {label}
    </button>
  );
}

/* ─── Chunk / update screen ───────────────────────────────────────────────── */
function ChunkScreen({ onReload }: { onReload: () => void }) {
  return (
    <Shell>
      {/* Animated ring */}
      <div style={{ position: 'relative', width: 80, height: 80 }}>
        <div
          style={{
            position: 'absolute', inset: 0,
            borderRadius: '50%',
            border: '3px solid #e0e7ff',
            borderTopColor: '#2563eb',
            animation: 'spin 0.9s linear infinite',
          }}
        />
        <div
          style={{
            position: 'absolute', inset: 10,
            borderRadius: '50%',
            border: '3px solid #ede9fe',
            borderTopColor: '#7c3aed',
            animation: 'spin 1.3s linear infinite reverse',
          }}
        />
        <div
          style={{
            position: 'absolute', inset: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="23 4 23 10 17 10"/>
            <polyline points="1 20 1 14 7 14"/>
            <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/>
          </svg>
        </div>
      </div>

      <div>
        <p style={{ margin: 0, fontWeight: 700, fontSize: '1.15rem', color: '#1e293b' }}>
          Mise à jour de l'application
        </p>
        <p style={{ margin: '0.5rem 0 0', fontSize: '0.88rem', color: '#64748b', lineHeight: 1.7 }}>
          Une nouvelle version a été détectée.<br />
          Le rechargement se fera automatiquement dans quelques instants…
        </p>
      </div>

      {/* Progress bar */}
      <div style={{ width: '100%', height: 4, background: '#e2e8f0', borderRadius: 99, overflow: 'hidden' }}>
        <div
          style={{
            height: '100%',
            background: 'linear-gradient(90deg,#2563eb,#7c3aed)',
            borderRadius: 99,
            animation: 'progress 0.8s ease-out forwards',
          }}
        />
      </div>

      <ReloadButton onClick={onReload} label="Mise à jour immédiate" />

      <style>{`
        @keyframes spin { to { transform: rotate(360deg) } }
        @keyframes progress { from { width: 0% } to { width: 100% } }
      `}</style>
    </Shell>
  );
}

/* ─── General error screen ────────────────────────────────────────────────── */
function ErrorScreen({ onReload }: { onReload: () => void }) {
  return (
    <Shell>
      {/* Icon */}
      <div
        style={{
          width: 80, height: 80, borderRadius: '50%',
          background: 'linear-gradient(135deg,#fff1f2,#fce7f3)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 0 0 8px #fff1f208',
        }}
      >
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#e11d48" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10"/>
          <line x1="12" y1="8" x2="12" y2="12"/>
          <line x1="12" y1="16" x2="12.01" y2="16"/>
        </svg>
      </div>

      <div>
        <p style={{ margin: 0, fontWeight: 700, fontSize: '1.2rem', color: '#1e293b' }}>
          Une erreur inattendue est survenue
        </p>
        <p style={{ margin: '0.6rem 0 0', fontSize: '0.88rem', color: '#64748b', lineHeight: 1.75 }}>
          Nous nous excusons pour ce dysfonctionnement temporaire.<br />
          Veuillez recharger la page. Si le problème persiste,<br />
          contactez l'équipe de support technique.
        </p>
      </div>

      {/* Divider */}
      <div style={{ width: '100%', height: 1, background: '#f1f5f9' }} />

      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
        <ReloadButton onClick={onReload} label="Recharger la page" />
        <a
          href="/"
          style={{
            display: 'block',
            padding: '0.65rem',
            borderRadius: 12,
            border: '1.5px solid #e2e8f0',
            background: 'white',
            color: '#475569',
            fontWeight: 500,
            fontSize: '0.88rem',
            textDecoration: 'none',
            textAlign: 'center',
            transition: 'background 0.2s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#f8fafc')}
          onMouseLeave={e => (e.currentTarget.style.background = 'white')}
        >
          Retour à la page d'accueil
        </a>
      </div>
    </Shell>
  );
}

/* ─── Class component ─────────────────────────────────────────────────────── */
export class ErrorBoundary extends Component<Props, State> {
  private reloadTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, isChunkError: false };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, isChunkError: isChunkLoadError(error) };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);

    if (isChunkLoadError(error)) {
      const count = parseInt(sessionStorage.getItem(RELOAD_KEY) ?? '0', 10);
      if (count < 3) {
        sessionStorage.setItem(RELOAD_KEY, String(count + 1));
        this.reloadTimer = setTimeout(() => window.location.reload(), 900);
      }
    }
  }

  componentWillUnmount() {
    if (this.reloadTimer) clearTimeout(this.reloadTimer);
  }

  handleManualReload = () => {
    sessionStorage.setItem(RELOAD_KEY, '0');
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return this.state.isChunkError
      ? <ChunkScreen onReload={this.handleManualReload} />
      : <ErrorScreen onReload={this.handleManualReload} />;
  }
}
