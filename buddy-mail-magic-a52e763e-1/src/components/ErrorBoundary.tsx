import { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  isChunkError: boolean;
  reloadCount: number;
}

const RELOAD_KEY = 'eb_reload_count';
const RELOAD_TIMEOUT = 10_000; // 10s cooldown between auto-reloads

function isChunkLoadError(error: Error): boolean {
  return (
    error.name === 'ChunkLoadError' ||
    /loading chunk \d+ failed/i.test(error.message) ||
    /failed to fetch dynamically imported module/i.test(error.message) ||
    /dynamically imported module/i.test(error.message) ||
    /cannot find module/i.test(error.message)
  );
}

export class ErrorBoundary extends Component<Props, State> {
  private reloadTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(props: Props) {
    super(props);
    const stored = parseInt(sessionStorage.getItem(RELOAD_KEY) ?? '0', 10);
    this.state = { hasError: false, isChunkError: false, reloadCount: stored };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, isChunkError: isChunkLoadError(error) };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);

    if (isChunkLoadError(error)) {
      const count = parseInt(sessionStorage.getItem(RELOAD_KEY) ?? '0', 10);
      // Allow at most 3 auto-reloads per session to prevent infinite loops
      if (count < 3) {
        sessionStorage.setItem(RELOAD_KEY, String(count + 1));
        this.reloadTimer = setTimeout(() => {
          window.location.reload();
        }, 800);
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
    const { hasError, isChunkError } = this.state;

    if (!hasError) return this.props.children;

    if (isChunkError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen flex flex-col items-center justify-center gap-6 bg-background text-foreground px-4"
        >
          <div className="flex flex-col items-center gap-3 text-center max-w-sm">
            <div className="h-10 w-10 rounded-full border-2 border-primary border-t-transparent animate-spin" />
            <p className="text-base font-semibold">جاري تحديث التطبيق...</p>
            <p className="text-sm text-muted-foreground">
              تم اكتشاف تحديث في الوحدات. سيُعاد التحميل تلقائياً خلال ثوانٍ.
            </p>
            <button
              onClick={this.handleManualReload}
              className="mt-2 px-4 py-2 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors"
            >
              إعادة التحميل الآن
            </button>
          </div>
        </div>
      );
    }

    return (
      <div
        dir="rtl"
        className="min-h-screen flex flex-col items-center justify-center gap-6 bg-background text-foreground px-4"
      >
        <div className="flex flex-col items-center gap-4 text-center max-w-sm">
          <div className="text-5xl">⚠️</div>
          <h1 className="text-xl font-bold">حدث خطأ غير متوقع</h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            نأسف على هذا الخلل. يرجى إعادة تحميل الصفحة. إذا استمرت المشكلة،
            تواصل مع الدعم الفني.
          </p>
          <button
            onClick={this.handleManualReload}
            className="px-5 py-2 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors"
          >
            إعادة التحميل
          </button>
        </div>
      </div>
    );
  }
}
