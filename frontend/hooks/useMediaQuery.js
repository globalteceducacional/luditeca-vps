import { useEffect, useState } from 'react';

/** `true` enquanto a media query casa. No servidor (SSR) devolve `false`. */
export default function useMediaQuery(query) {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mql = window.matchMedia(query);
    const update = () => setMatches(mql.matches);
    update();
    mql.addEventListener('change', update);
    return () => mql.removeEventListener('change', update);
  }, [query]);
  return matches;
}

/** Celular (abaixo do breakpoint `md` do Bootstrap). */
export const MOBILE_QUERY = '(max-width: 767.98px)';
