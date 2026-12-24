import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';

interface ShellChrome {
  title: string;
  setTitle: (title: string) => void;
  /** True once the large title has scrolled out of view. */
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  scrollRef: RefObject<HTMLDivElement | null>;
}

const ChromeContext = createContext<ShellChrome | null>(null);

export function ShellChromeProvider({ children, scrollRef }: { children: ReactNode; scrollRef: RefObject<HTMLDivElement | null> }) {
  const [title, setTitleState] = useState('');
  const [collapsed, setCollapsedState] = useState(false);
  const setTitle = useCallback((t: string) => setTitleState(t), []);
  const setCollapsed = useCallback((c: boolean) => setCollapsedState(c), []);
  const value = useMemo(() => ({ title, setTitle, collapsed, setCollapsed, scrollRef }), [title, setTitle, collapsed, setCollapsed, scrollRef]);
  return <ChromeContext.Provider value={value}>{children}</ChromeContext.Provider>;
}

export function useShellChrome(): ShellChrome {
  const ctx = useContext(ChromeContext);
  if (!ctx) throw new Error('useShellChrome must be used inside a shell');
  return ctx;
}

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}

/**
 * Large title. When it scrolls out of view the shell toolbar shows the small title
 * (one IntersectionObserver, no scroll listener).
 */
export function PageHeader({ title, subtitle, actions }: PageHeaderProps) {
  const { setTitle, setCollapsed, scrollRef } = useShellChrome();
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    setTitle(title);
  }, [title, setTitle]);

  useEffect(() => {
    const el = headingRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setCollapsed(!(entry?.isIntersecting ?? true)), {
      root: scrollRef.current,
      rootMargin: '-8px 0px 0px 0px',
    });
    io.observe(el);
    return () => {
      io.disconnect();
      setCollapsed(false);
    };
  }, [scrollRef, setCollapsed]);

  return (
    <header className="mb-4 flex flex-wrap items-end justify-between gap-4 pt-1">
      <div className="min-w-0">
        <h1 ref={headingRef} className="text-large max-[560px]:text-[30px] max-[560px]:leading-9">
          {title}
        </h1>
        {subtitle && <p className="mt-0.5 text-body text-label-2">{subtitle}</p>}
      </div>
      {actions}
    </header>
  );
}
