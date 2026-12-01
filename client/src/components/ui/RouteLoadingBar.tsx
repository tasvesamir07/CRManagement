import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import NProgress from 'nprogress';
import 'nprogress/nprogress.css';

NProgress.configure({
  showSpinner: false,
  speed: 200,
  trickleSpeed: 100,
  minimum: 0.1,
  parent: '#root', // Attach to app root instead of body
});

export const RouteLoadingBar = () => {
  const location = useLocation();

  useEffect(() => {
    NProgress.start();
    NProgress.done();
  }, [location.pathname]);

  return null;
};

// Custom styled NProgress - add to index.css or global styles
/*
#nprogress {
  pointer-events: none;
}

#nprogress .bar {
  background: linear-gradient(90deg, #3ecf8e, #14b8a6);
  position: fixed;
  z-index: 9999;
  top: 0;
  left: 0;
  width: 100%;
  height: 3px;
  box-shadow: 0 0 10px #3ecf8e, 0 0 5px #3ecf8e;
}

#nprogress .peg {
  display: block;
  position: absolute;
  right: 0;
  width: 100px;
  height: 100%;
  box-shadow: 0 0 10px #3ecf8e, 0 0 5px #3ecf8e;
  opacity: 1;
  transform: rotate(3deg) translate(0px, -4px);
}
*/