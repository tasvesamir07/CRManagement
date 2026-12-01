import { Link, LinkProps } from 'react-router-dom';
import { usePrefetchRoute } from '../../hooks/usePrefetchRoute';

interface PrefetchLinkProps extends LinkProps {
  /** Disable prefetch for this link */
  disablePrefetch?: boolean;
}

export const PrefetchLink = ({ 
  to, 
  children, 
  disablePrefetch = false,
  ...props 
}: PrefetchLinkProps) => {
  const { createHoverHandlers } = usePrefetchRoute();
  
  const href = typeof to === 'string' ? to : to.pathname;
  const handlers = disablePrefetch ? {} : createHoverHandlers(href);

  return (
    <Link to={to} {...handlers} {...props}>
      {children}
    </Link>
  );
};

export default PrefetchLink;