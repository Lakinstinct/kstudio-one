import { useCallback, useEffect, useState } from 'react';
import { isRouteId, type RouteId } from '../modules';

/** Hash routing (#/bg): works on any static host and inside Tauri with no server rules. */
const read = (): RouteId => {
  const id = window.location.hash.replace(/^#\/?/, '');
  return isRouteId(id) ? id : 'home';
};

export function useRoute(): [RouteId, (id: string) => void] {
  const [route, setRoute] = useState<RouteId>(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const go = useCallback((id: string) => {
    window.location.hash = isRouteId(id) && id !== 'home' ? `/${id}` : '/';
  }, []);
  return [route, go];
}
