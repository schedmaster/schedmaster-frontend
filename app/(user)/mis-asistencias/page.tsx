'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// "Mis asistencias" ahora vive dentro de la sección "Asistencia".
export default function MisAsistenciasRedirect() {
  const router = useRouter();
  useEffect(() => { router.replace('/asistencia'); }, [router]);
  return <div className="loader">Abriendo tu asistencia…</div>;
}
