'use client';

import { useEffect, useRef } from 'react';

interface Props {
  abierto: boolean;
  onCerrar: () => void;
  titulo?: string;
  mensaje?: string;
}

// Animación que aparece cuando la ESP32 registra la asistencia del alumno.
export default function AsistenciaExito({
  abierto, onCerrar,
  titulo = '¡Asistencia registrada!',
  mensaje = 'Ya quedó guardada tu asistencia de hoy. ¡A entrenar!',
}: Readonly<Props>) {
  // Se guarda en un ref para que el temporizador no se reinicie cada vez que
  // la página se vuelve a pintar (la cuenta regresiva re-renderiza cada segundo).
  const cerrar = useRef(onCerrar);
  useEffect(() => { cerrar.current = onCerrar; }, [onCerrar]);

  useEffect(() => {
    if (!abierto) return;
    const id = window.setTimeout(() => cerrar.current(), 4200);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar.current(); };
    window.addEventListener('keydown', onKey);
    if (navigator.vibrate) navigator.vibrate([60, 40, 90]);
    return () => { window.clearTimeout(id); window.removeEventListener('keydown', onKey); };
  }, [abierto]);

  if (!abierto) return null;

  return (
    <div className="gx-att-success" role="status" aria-live="assertive" onClick={onCerrar}>
      <div className="gx-att-success-card">
        <div className="gx-att-success-burst" aria-hidden="true">
          {Array.from({ length: 14 }, (_, i) => (
            <span key={i} style={{ '--i': i } as React.CSSProperties} />
          ))}
        </div>
        <svg className="gx-att-success-check" viewBox="0 0 96 96" aria-hidden="true">
          <circle className="gx-att-success-ring" cx="48" cy="48" r="42" />
          <path className="gx-att-success-tick" d="M29 49.5 L42.5 63 L68 35" />
        </svg>
        <h2>{titulo}</h2>
        <p>{mensaje}</p>
      </div>
    </div>
  );
}
