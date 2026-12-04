'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, KeyRound } from 'lucide-react';
import { apiFetch } from '../lib/api';

type Hoy = { estado: string; ventana_abre: string | null };
type Estado = { horario: { hora_inicio: string }; hoy: Hoy };

// Aviso en "Inicio" cuando el alumno tiene sesión hoy y aún no registra su asistencia.
export default function AsistenciaBanner() {
  const [data, setData] = useState<Estado | null>(null);

  useEffect(() => {
    let activo = true;
    apiFetch('/alumno/asistencia')
      .then(res => (res.ok ? res.json() : null))
      .then(body => { if (activo && body?.hoy) setData(body); })
      .catch(() => {});
    return () => { activo = false; };
  }, []);

  if (!data || !['pronto', 'disponible', 'codigo_activo', 'registrada'].includes(data.hoy.estado)) return null;

  const inicio = data.horario.hora_inicio.slice(0, 5);
  const texto = {
    pronto: { titulo: `Tu sesión de hoy empieza a las ${inicio}`, detalle: `Podrás generar tu código desde las ${data.hoy.ventana_abre}.` },
    disponible: { titulo: 'Ya puedes registrar tu asistencia', detalle: 'Genera tu código y tecléalo en el lector del gimnasio.' },
    codigo_activo: { titulo: 'Tienes un código activo', detalle: 'Tecléalo en el lector antes de que venza.' },
    registrada: { titulo: 'Asistencia de hoy registrada', detalle: 'Puedes revisar tu historial cuando quieras.' },
  }[data.hoy.estado as 'pronto' | 'disponible' | 'codigo_activo' | 'registrada'];
  const enVivo = data.hoy.estado === 'disponible' || data.hoy.estado === 'codigo_activo';

  return (
    <Link href="/asistencia" className="gx-att-banner">
      <span className={`gx-att-banner-icon ${enVivo ? 'is-live' : ''}`}>
        {data.hoy.estado === 'registrada' ? <CheckCircle2 size={22} /> : <KeyRound size={22} />}
      </span>
      <div>
        <strong>{texto.titulo}</strong>
        <span>{texto.detalle}</span>
      </div>
      <ArrowRight size={20} />
    </Link>
  );
}
