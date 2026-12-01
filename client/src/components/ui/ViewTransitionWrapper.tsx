import { useLocation, useNavigationType, useRoutes, type RouteObject } from 'react-router-dom';
import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * View Transition Wrapper for smooth page transitions
 * Uses the View Transitions API (available in Chrome 111+, Edge 111+, Safari 18+)
 * Falls back gracefully for unsupported browsers
 */
interface ViewTransitionWrapperProps {
  routes: RouteObject[];
  fallback?: ReactNode;
  className?: string;
}

/**
 * Determines if view transitions are supported
 */
const supportsViewTransitions = () => {
  return typeof document !== 'undefined' && 'startViewTransition' in document;
};

/**
 * Generates a unique view-transition-name for each route
 */
const getTransitionName = (pathname: string) => {
  // Clean up the pathname for use as a transition name
  return `page-${pathname.replace(/[^a-zA-Z0-9]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'root'}`;
};

/**
 * Custom hook to manage view transition state
 */
function useViewTransition() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const [isTransitioning, setIsTransitioning] = useState(false);
  const prevPathnameRef = useRef(location.pathname);
  
  // Track if we're in a transition
  useEffect(() => {
    if (!supportsViewTransitions()) return;
    
    const currentPathname = location.pathname;
    const prevPathname = prevPathnameRef.current;
    
    if (currentPathname !== prevPathname) {
      setIsTransitioning(true);
      // Reset after transition completes
      const timeout = setTimeout(() => {
        setIsTransitioning(false);
      }, 300); // Match the CSS transition duration
      
      return () => clearTimeout(timeout);
    }
  }, [location.pathname]);
  
  prevPathnameRef.current = location.pathname;
  
  return { isTransitioning, navigationType };
}

export function ViewTransitionWrapper({ routes, fallback, className = '' }: ViewTransitionWrapperProps) {
  const { isTransitioning } = useViewTransition();
  const location = useLocation();
  
  if (!supportsViewTransitions()) {
    // Fallback for browsers without View Transitions API
    return <>{useRoutes(routes)}</>;
  }

  return (
    <div 
      className={`view-transition-container ${isTransitioning ? 'view-transition-active' : ''} ${className}`}
      style={{
        // Ensure the container takes full space for transitions
        width: '100%',
        height: '100%',
        position: 'relative',
      }}
    >
      <div
        style={{
          viewTransitionName: getTransitionName(location.pathname),
          width: '100%',
          height: '100%',
        }}
      >
        {useRoutes(routes)}
      </div>
      
      {fallback && (
        <div className="view-transition-fallback" style={{ display: 'none' }}>
          {fallback}
        </div>
      )}
    </div>
  );
}

/**
 * Hook for components that want to opt-in to view transitions
 * Use this for elements that should animate across route changes
 */
export function useViewTransitionName(name: string) {
  const location = useLocation();
  const transitionName = `${name}-${getTransitionName(location.pathname)}`;
  
  return {
    style: {
      viewTransitionName: transitionName,
    } as React.CSSProperties,
  };
}

/**
 * Higher-order component to wrap route components with view transition names
 */
export function withViewTransition<P extends object>(
  Component: React.ComponentType<P>,
  transitionName: string
) {
  return function WithViewTransition(props: P) {
    const { style } = useViewTransitionName(transitionName);
    return <Component {...props} style={{ ...style, ...(props as any).style }} />;
  };
}

export default ViewTransitionWrapper;