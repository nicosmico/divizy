import { useEffect } from 'react';
import { useLocation } from 'react-router';

import { titleForPath } from '@/lib/page-meta';

/** Keeps the tab title in step with the route: the HTML only sets the first one. */
export function useDocumentTitle() {
  const { pathname } = useLocation();
  useEffect(() => {
    document.title = titleForPath(pathname);
  }, [pathname]);
}
