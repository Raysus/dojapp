import { useEffect, useRef, type ReactNode } from 'react';
import '../styles/notice-stack.css';

/** Keep persistent notices above the header without covering navigation or anchors. */
export default function AppNoticeStack({ children }: { children: ReactNode }) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const root = document.documentElement;
    const update = () => {
      const height = element.getBoundingClientRect().height;
      root.style.setProperty('--app-notice-height', `${height}px`);
      if (height > 0) root.dataset.appNotices = 'true';
      else delete root.dataset.appNotices;
    };
    update();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(element);
    window.addEventListener('resize', update);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', update);
      root.style.removeProperty('--app-notice-height');
      delete root.dataset.appNotices;
    };
  }, []);

  return <div ref={container} className="appNoticeStack">{children}</div>;
}
