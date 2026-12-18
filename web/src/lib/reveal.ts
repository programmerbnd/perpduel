import { useEffect } from 'react';

/** Everything that fades up when it scrolls into view. Presentation only. */
const SELECTOR = [
  '[data-rv]',
  '.sec-h',
  '.page-head',
  '.mhead',
  '.fighter',
  '.rk',
  '.mrow',
  '.roster > li',
  '.events > li',
  '.ledger > li',
  '.steps > li',
  '.facts > div',
  '.tot-row',
  '.badge',
  '.stats',
  '.season',
  '.feature',
].join(',');

/**
 * Marks elements with data-in once they enter the viewport. The CSS hides un-marked elements only
 * while <html> carries the `rv` class, which is set here and never under prefers-reduced-motion.
 * The attribute is one React does not render, so re-renders leave it alone.
 */
export function useReveal(): void {
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || typeof MutationObserver === 'undefined') return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const root = document.documentElement;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          (e.target as HTMLElement).setAttribute('data-in', '');
          io.unobserve(e.target);
        }
      },
      { rootMargin: '0px 0px -4% 0px' },
    );
    const scan = () => {
      document.querySelectorAll(SELECTOR).forEach((el) => {
        if (el.hasAttribute('data-in') || el.hasAttribute('data-seen')) return;
        el.setAttribute('data-seen', '');
        io.observe(el);
      });
    };
    let queued = false;
    const mo = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      queueMicrotask(() => {
        queued = false;
        scan();
      });
    });
    // Safety net: if the observer is slow or never fires (background tab, embedded webview), show
    // whatever is already on screen rather than leave content invisible.
    const sweep = window.setInterval(() => {
      const h = window.innerHeight;
      document.querySelectorAll('[data-seen]:not([data-in])').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.top < h && r.bottom > 0) {
          el.setAttribute('data-in', '');
          io.unobserve(el);
        }
      });
    }, 1200);
    root.classList.add('rv');
    scan();
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      window.clearInterval(sweep);
      mo.disconnect();
      io.disconnect();
      root.classList.remove('rv');
      document.querySelectorAll('[data-seen]').forEach((el) => el.removeAttribute('data-seen'));
    };
  }, []);
}
