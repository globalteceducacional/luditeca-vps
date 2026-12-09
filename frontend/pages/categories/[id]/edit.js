import { useEffect } from 'react';
import { useRouter } from 'next/router';

/** Editar agora é um modal na lista; mantém links antigos funcionando. */
export default function Redirect() {
  const router = useRouter();
  useEffect(() => {
    if (router.isReady) router.replace(`/categories?edit=${encodeURIComponent(String(router.query.id))}`);
  }, [router]);
  return null;
}
