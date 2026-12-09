import { useEffect } from 'react';
import { useRouter } from 'next/router';

/** Criar agora é um modal na lista; mantém links antigos funcionando. */
export default function Redirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/categories?edit=new');
  }, [router]);
  return null;
}
