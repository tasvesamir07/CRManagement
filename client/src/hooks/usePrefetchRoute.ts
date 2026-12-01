import { useCallback, useRef } from 'react';

/**
 * Hook to prefetch routes on link hover for instant navigation
 * Uses the browser's native prefetch API when available
 */
export const usePrefetchRoute = () => {
  const prefetched = useRef<Set<string>>(new Set());

  const prefetch = useCallback((href: string) => {
    if (prefetched.current.has(href)) return;
    
    // Check if browser supports link prefetch
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(() => {
        const link = document.createElement('link');
        link.rel = 'prefetch';
        link.href = href;
        link.as = 'document';
        document.head.appendChild(link);
        prefetched.current.add(href);
      });
    } else {
      // Fallback for older browsers
      const link = document.createElement('link');
      link.rel = 'prefetch';
      link.href = href;
      link.as = 'document';
      document.head.appendChild(link);
      prefetched.current.add(href);
    }
  }, []);

  const createHoverHandlers = useCallback((href: string) => ({
    onMouseEnter: () => prefetch(href),
    onFocus: () => prefetch(href),
  }), [prefetch]);

  return { prefetch, createHoverHandlers };
};

export default usePrefetchRoute;