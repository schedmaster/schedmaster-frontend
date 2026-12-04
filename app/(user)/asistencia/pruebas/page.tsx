'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, FlaskConical, Hourglass, KeyRound, RefreshCw, XCircle, Clock } from 'lucide-react';
import StudentShell from '../../../components/StudentShell';
import AsistenciaExito from '../../../components/AsistenciaExito';
import { apiFetch } from '../../../lib/api';
import { gxFontClass } from '../../../styles/fonts';

type Codigo = { id_codigo: number; codigo: string; expira_en: string; guardar_historial: boolean };
type Reciente = { id_codigo: number; codigo: string; creado_en: string; usado_en: string | null; guardar_historial: boolean; estado: 'pendiente' | 'usado' | 'expirado' };
type Data = {
  ahora: string;
  habilitado: boolean;
  tolerancia_min: number;
  inscripcion_vigente: boolean;
  codigo: Codigo | null;
  recientes: Reciente[];
};

const mmss = (segundos: number) => {
  const s = Math.max(0, Math.floor(segundos));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const horaCorta = (iso: string) => new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(iso));
const ESTADO: Record<Reciente['estado'], string> = { pendiente: 'Esperando', usado: 'Recibido por la ESP32', expirado: 'Expirado' };

// Pestaña "Pruebas": genera códigos a cualquier hora para probar la ESP32
// sin depender del horario del alumno. No afecta la sección "Mi asistencia".
export default function PruebasAsistenciaPage() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [generando, setGenerando] = useState(false);
  const [guardar, setGuardar] = useState(false);
  const [exito, setExito] = useState<null | boolean>(null); // null = cerrado; true/false = se guardó en historial
  const [, setTick] = useState(0);
  const offset = useRef(0);

  const cargar = useCallback(async () => {
    try {
      const res = await apiFetch('/alumno/asistencia/prueba');
      if (!res.ok) { setError('No se pudieron cargar las pruebas.'); return; }
      const body: Data = await res.json();
      offset.current = new Date(body.ahora).getTime() - Date.now();
      setError(''); setData(body);
    } catch {
      setError('No hay conexión con el servidor.');
    }
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);
  useEffect(() => {
    const id = window.setInterval(() => setTick(t => t + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const codigo = data?.codigo ?? null;
  const restante = codigo ? (new Date(codigo.expira_en).getTime() - (Date.now() + offset.current)) / 1000 : 0;
  const vencido = Boolean(codigo) && restante <= 0;
  useEffect(() => { if (vencido) void cargar(); }, [vencido, cargar]);

  // Mientras hay un código activo se pregunta cada 2 s si la ESP32 ya lo recibió.
  const idCodigo = codigo?.id_codigo;
  const guardaHistorial = Boolean(codigo?.guardar_historial);
  useEffect(() => {
    if (!idCodigo) return;
    let activo = true;
    const id = window.setInterval(async () => {
      try {
        const res = await apiFetch(`/alumno/asistencia/codigo/${idCodigo}`);
        if (!res.ok || !activo) return;
        const body = await res.json();
        if (body.estado === 'usado') { setExito(guardaHistorial); void cargar(); }
        else if (body.estado === 'expirado') void cargar();
      } catch { /* se reintenta */ }
    }, 2000);
    return () => { activo = false; window.clearInterval(id); };
  }, [idCodigo, guardaHistorial, cargar]);

  const generar = async () => {
    setGenerando(true); setAviso('');
    try {
      const res = await apiFetch('/alumno/asistencia/prueba/codigo', {
        method: 'POST', body: JSON.stringify({ guardar_historial: guardar }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) setAviso(body.message || 'No se pudo generar el código de prueba.');
      await cargar();
    } catch {
      setAviso('No hay conexión con el servidor.');
    } finally {
      setGenerando(false);
    }
  };

  const cerrarExito = useCallback(() => setExito(null), []);
  const tolerancia = data?.tolerancia_min ?? 10;

  return (
    <div className={`gx-scope gx-app ${gxFontClass}`}>
      <StudentShell />
      <main className="gx-app-section gx-conv-page gx-att">
        <div className="gx-conv-heading">
          <span className="gx-eyebrow"><FlaskConical size={14} /> Pruebas</span>
          <h1>Probar el lector de asistencia</h1>
          <p>Genera un código a cualquier hora para comprobar que la ESP32 lo recibe. Esto no depende de tu horario.</p>
        </div>

        {error && !data ? (
          <div className="gx-conv-alert" role="alert">{error} <button className="gx-att-link" onClick={() => void cargar()}>Reintentar</button></div>
        ) : !data ? (
          <p className="gx-conv-muted">Cargando…</p>
        ) : !data.habilitado ? (
          <section className="gx-card gx-conv-empty">
            <FlaskConical size={28} />
            <h2>Pruebas desactivadas</h2>
            <p>El administrador desactivó el modo de pruebas del lector.</p>
          </section>
        ) : (
          <>
            <section className="gx-att-today gx-att-today--prueba" aria-live="polite">
              <span className="gx-att-test-badge"><FlaskConical size={13} /> Modo pruebas</span>
              {codigo && restante > 0 ? (
                <div className="gx-att-code-wrap">
                  <span className="gx-att-today-label"><KeyRound size={15} /> Código de prueba</span>
                  <div className="gx-att-code" aria-label={`Código ${codigo.codigo.split('').join(' ')}`}>
                    {codigo.codigo.split('').map((digito, i) => <span key={`${codigo.id_codigo}-${i}`} style={{ animationDelay: `${i * 60}ms` }}>{digito}</span>)}
                  </div>
                  <div className="gx-att-timer">
                    <div className="gx-att-timer-bar"><span style={{ width: `${Math.max(0, Math.min(100, (restante / (tolerancia * 60)) * 100))}%` }} /></div>
                    <span><Hourglass size={14} /> Vence en <strong>{mmss(restante)}</strong> · {codigo.guardar_historial ? 'se guardará en tu historial' : 'no se guarda en tu historial'}</span>
                  </div>
                  <ol className="gx-att-steps">
                    <li>Teclea los 6 dígitos en la ESP32 y presiona <kbd>#</kbd>.</li>
                    <li>La pantallita debe mostrar <em>“Prueba exitosa”</em> y aquí saldrá la animación.</li>
                  </ol>
                  <button className="gx-btn gx-btn--outline gx-att-test-again" onClick={generar} disabled={generando}>
                    <RefreshCw size={16} className={generando ? 'gx-att-spin' : ''} /> Generar otro código
                  </button>
                </div>
              ) : (
                <div className="gx-att-state gx-att-state--cta">
                  <span className="gx-att-state-icon"><FlaskConical size={30} /></span>
                  <div>
                    <h2>Genera un código de prueba</h2>
                    <p>Funciona a cualquier hora y dura {tolerancia} minutos, igual que el código real.</p>
                    <label className={`gx-att-check ${!data.inscripcion_vigente ? 'is-disabled' : ''}`}>
                      <input
                        type="checkbox"
                        checked={guardar && data.inscripcion_vigente}
                        disabled={!data.inscripcion_vigente}
                        onChange={e => setGuardar(e.target.checked)}
                      />
                      <span>
                        Guardar también en mi historial de asistencia
                        {!data.inscripcion_vigente && <small> (necesitas una inscripción vigente al gym)</small>}
                      </span>
                    </label>
                  </div>
                  <button className="gx-btn gx-btn--primary gx-att-generate" onClick={generar} disabled={generando}>
                    {generando ? <RefreshCw size={17} className="gx-att-spin" /> : <KeyRound size={17} />}
                    {generando ? 'Generando…' : 'Generar código de prueba'}
                  </button>
                </div>
              )}
              {aviso && <p className="gx-att-aviso" role="alert">{aviso}</p>}
            </section>

            <section className="gx-attendance-list">
              <h2>Últimas pruebas</h2>
              {data.recientes.length ? data.recientes.map(item => (
                <div className="gx-card gx-attendance-row" key={item.id_codigo}>
                  <span className="gx-att-test-row">
                    <strong>{item.codigo}</strong>
                    <small>{horaCorta(item.creado_en)}{item.guardar_historial ? ' · guarda historial' : ''}</small>
                  </span>
                  <span className={`gx-attendance-state gx-att-badge--${item.estado === 'usado' ? 'presente' : item.estado === 'expirado' ? 'falta' : 'hoy'}`}>
                    {item.estado === 'usado' ? <CheckCircle2 size={13} /> : item.estado === 'expirado' ? <XCircle size={13} /> : <Clock size={13} />}
                    {ESTADO[item.estado]}
                  </span>
                </div>
              )) : <p className="gx-conv-muted">Aún no has hecho pruebas.</p>}
            </section>
          </>
        )}
      </main>
      <AsistenciaExito
        abierto={exito !== null}
        onCerrar={cerrarExito}
        titulo="¡Prueba exitosa!"
        mensaje={exito ? 'La ESP32 recibió tu código y se guardó en tu historial.' : 'La ESP32 recibió tu código correctamente.'}
      />
    </div>
  );
}
