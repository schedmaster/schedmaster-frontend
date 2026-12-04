'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  CalendarCheck2, CheckCircle2, Clock, Hourglass, KeyRound, LockKeyhole,
  MoonStar, RefreshCw, TrendingUp, XCircle
} from 'lucide-react';
import StudentShell from '../../components/StudentShell';
import AsistenciaExito from '../../components/AsistenciaExito';
import { apiFetch } from '../../lib/api';
import { gxFontClass } from '../../styles/fonts';

type EstadoHoy = 'sin_sesion' | 'pronto' | 'disponible' | 'codigo_activo' | 'registrada' | 'cerrada';
type Codigo = { id_codigo: number; codigo: string; expira_en: string };
type Sesion = { fecha: string; estado: 'presente' | 'falta' | 'hoy' | 'proxima' };
type Data = {
  ahora: string;
  reglas: { anticipacion_min: number; tolerancia_min: number };
  periodo: { nombre_periodo: string; fecha_fin_periodo: string };
  horario: { hora_inicio: string; hora_fin: string; tipo_actividad?: string | null };
  dias: { id_dia: number; nombre: string }[];
  hoy: {
    fecha: string; estado: EstadoHoy; ventana_abre: string | null; ventana_cierra: string | null;
    segundos_para_abrir: number | null; codigo: Codigo | null;
  };
  sesiones: Sesion[];
  resumen: { presentes: number; total: number; porcentaje: number | null; prioridad: 'alta' | 'media' | 'baja' | 'sin_historial' };
};

const SEMANA = [
  { corto: 'L', nombre: 'lunes' }, { corto: 'M', nombre: 'martes' }, { corto: 'M', nombre: 'miercoles' },
  { corto: 'J', nombre: 'jueves' }, { corto: 'V', nombre: 'viernes' }, { corto: 'S', nombre: 'sabado' },
  { corto: 'D', nombre: 'domingo' },
];
const normalizar = (texto: string) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const hora = (valor?: string | null) => (valor || '').slice(0, 5);
const fechaLarga = (fecha: string) => new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
  .format(new Date(`${fecha}T12:00:00Z`));
const mmss = (segundos: number) => {
  const s = Math.max(0, Math.floor(segundos));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
};
const ETIQUETA: Record<Sesion['estado'], string> = { presente: 'Presente', falta: 'Falta', hoy: 'Hoy', proxima: 'Próxima' };
const PRIORIDAD: Record<Data['resumen']['prioridad'], string> = {
  alta: 'Prioridad alta', media: 'Prioridad media', baja: 'Prioridad baja', sin_historial: 'Sin historial',
};

export default function AsistenciaPage() {
  const [data, setData] = useState<Data | null>(null);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [generando, setGenerando] = useState(false);
  const [exito, setExito] = useState(false);
  const [, setTick] = useState(0);
  const offset = useRef(0); // diferencia entre el reloj del servidor y el del navegador

  const cargar = useCallback(async () => {
    try {
      const res = await apiFetch('/alumno/asistencia');
      if (res.status === 403) { setLocked(true); return; }
      if (!res.ok) { setError('No se pudo cargar tu asistencia.'); return; }
      const body: Data = await res.json();
      offset.current = new Date(body.ahora).getTime() - Date.now();
      setLocked(false); setError(''); setData(body);
    } catch {
      setError('No hay conexión con el servidor.');
    }
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);

  // Reloj de la pantalla (cuentas regresivas).
  useEffect(() => {
    const id = window.setInterval(() => setTick(t => t + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Al volver a la pestaña se actualiza el estado.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') void cargar(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [cargar]);

  const ahora = Date.now() + offset.current;
  const estado = data?.hoy.estado;
  const codigo = data?.hoy.codigo ?? null;
  const restante = codigo ? (new Date(codigo.expira_en).getTime() - ahora) / 1000 : 0;
  const paraAbrir = data && data.hoy.segundos_para_abrir !== null
    ? data.hoy.segundos_para_abrir - (ahora - new Date(data.ahora).getTime()) / 1000 : null;

  // Cuando se cumple la hora de abrir, o el código vence, se vuelve a consultar.
  const debeRecargar = (estado === 'pronto' && paraAbrir !== null && paraAbrir <= 0) || (estado === 'codigo_activo' && restante <= 0);
  useEffect(() => { if (debeRecargar) void cargar(); }, [debeRecargar, cargar]);

  // Mientras el código está activo se pregunta cada 3 s si ya se usó en la ESP32.
  const idCodigo = estado === 'codigo_activo' ? codigo?.id_codigo : undefined;
  useEffect(() => {
    if (!idCodigo) return;
    let activo = true;
    const id = window.setInterval(async () => {
      try {
        const res = await apiFetch(`/alumno/asistencia/codigo/${idCodigo}`);
        if (!res.ok || !activo) return;
        const body = await res.json();
        if (body.estado === 'usado') { setExito(true); void cargar(); }
        else if (body.estado === 'expirado') void cargar();
      } catch { /* sin conexión: se reintenta en el siguiente ciclo */ }
    }, 3000);
    return () => { activo = false; window.clearInterval(id); };
  }, [idCodigo, cargar]);

  const cerrarExito = useCallback(() => setExito(false), []);

  const generar = async () => {
    setGenerando(true); setAviso('');
    try {
      const res = await apiFetch('/alumno/asistencia/codigo', { method: 'POST' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) setAviso(body.message || 'No se pudo generar tu código.');
      await cargar();
    } catch {
      setAviso('No hay conexión con el servidor.');
    } finally {
      setGenerando(false);
    }
  };

  const diasHorario = new Set((data?.dias || []).map(d => normalizar(d.nombre)));
  const historial = (data?.sesiones || []).filter(s => s.estado === 'presente' || s.estado === 'falta' || s.estado === 'hoy').reverse();
  const proximas = (data?.sesiones || []).filter(s => s.estado === 'proxima');
  const siguiente = proximas[0];
  const tolerancia = data?.reglas.tolerancia_min ?? 10;

  return (
    <div className={`gx-scope gx-app ${gxFontClass}`}>
      <StudentShell />
      <main className="gx-app-section gx-conv-page gx-att">
        <div className="gx-conv-heading">
          <span className="gx-eyebrow"><CalendarCheck2 size={14} /> Asistencia</span>
          <h1>Registra tu asistencia</h1>
          <p>Genera tu código cuando se acerque tu hora y tecléalo en el lector del gimnasio.</p>
        </div>

        {locked ? (
          <section className="gx-card gx-conv-empty">
            <LockKeyhole size={28} />
            <h2>Sin acceso vigente al gym</h2>
            <p>Esta sección estará disponible cuando se confirme tu horario y comience el periodo de actividades.</p>
            <Link className="gx-btn gx-btn--primary" href="/convocatorias">Ver convocatorias</Link>
          </section>
        ) : error && !data ? (
          <div className="gx-conv-alert" role="alert">{error} <button className="gx-att-link" onClick={() => void cargar()}>Reintentar</button></div>
        ) : !data ? (
          <p className="gx-conv-muted">Cargando tu asistencia…</p>
        ) : (
          <>
            {/* ---------- Tarjeta principal: hoy ---------- */}
            <section className={`gx-att-today gx-att-today--${estado}`} aria-live="polite">
              {estado === 'codigo_activo' && codigo ? (
                <div className="gx-att-code-wrap">
                  <span className="gx-att-today-label"><KeyRound size={15} /> Tu código de hoy</span>
                  <div className="gx-att-code" aria-label={`Código ${codigo.codigo.split('').join(' ')}`}>
                    {codigo.codigo.split('').map((digito, i) => <span key={i} style={{ animationDelay: `${i * 60}ms` }}>{digito}</span>)}
                  </div>
                  <div className="gx-att-timer">
                    <div className="gx-att-timer-bar"><span style={{ width: `${Math.max(0, Math.min(100, (restante / (tolerancia * 60)) * 100))}%` }} /></div>
                    <span><Hourglass size={14} /> Vence en <strong>{mmss(restante)}</strong></span>
                  </div>
                  <ol className="gx-att-steps">
                    <li>Ve al lector de asistencia del gimnasio.</li>
                    <li>Teclea los 6 dígitos y presiona <kbd>#</kbd>.</li>
                    <li>Espera el mensaje <em>“Asistencia exitosa”</em>. Esta pantalla se actualiza sola.</li>
                  </ol>
                </div>
              ) : estado === 'registrada' ? (
                <div className="gx-att-state">
                  <span className="gx-att-state-icon gx-att-state-icon--ok"><CheckCircle2 size={34} /></span>
                  <div>
                    <h2>Asistencia registrada</h2>
                    <p>Tu asistencia de hoy ya quedó guardada. ¡Buen entrenamiento!</p>
                  </div>
                </div>
              ) : estado === 'disponible' ? (
                <div className="gx-att-state gx-att-state--cta">
                  <span className="gx-att-state-icon"><Clock size={30} /></span>
                  <div>
                    <h2>Ya puedes registrar tu asistencia</h2>
                    <p>Tu sesión es de {hora(data.horario.hora_inicio)} a {hora(data.horario.hora_fin)}. Tienes hasta las {data.hoy.ventana_cierra} para pedir tu código; dura {tolerancia} minutos.</p>
                  </div>
                  <button className="gx-btn gx-btn--primary gx-att-generate" onClick={generar} disabled={generando}>
                    {generando ? <RefreshCw size={17} className="gx-att-spin" /> : <KeyRound size={17} />}
                    {generando ? 'Generando…' : 'Generar mi código'}
                  </button>
                </div>
              ) : estado === 'pronto' ? (
                <div className="gx-att-state">
                  <span className="gx-att-state-icon"><Hourglass size={30} /></span>
                  <div>
                    <h2>Tu sesión de hoy empieza a las {hora(data.horario.hora_inicio)}</h2>
                    <p>Podrás generar tu código a partir de las {data.hoy.ventana_abre}{paraAbrir !== null && paraAbrir > 0 ? <> · faltan <strong>{mmss(paraAbrir)}</strong></> : null}.</p>
                  </div>
                </div>
              ) : estado === 'cerrada' ? (
                <div className="gx-att-state">
                  <span className="gx-att-state-icon gx-att-state-icon--bad"><XCircle size={30} /></span>
                  <div>
                    <h2>La tolerancia terminó</h2>
                    <p>El registro de hoy cerró a las {data.hoy.ventana_cierra}. Si llegaste al gym, avisa a tu entrenador para que lo registre.</p>
                  </div>
                </div>
              ) : (
                <div className="gx-att-state">
                  <span className="gx-att-state-icon"><MoonStar size={30} /></span>
                  <div>
                    <h2>Hoy no tienes sesión</h2>
                    <p>{siguiente ? `Tu próxima sesión es el ${fechaLarga(siguiente.fecha)} a las ${hora(data.horario.hora_inicio)}.` : 'No tienes más sesiones programadas en este periodo.'}</p>
                  </div>
                </div>
              )}
              {aviso && <p className="gx-att-aviso" role="alert">{aviso}</p>}
            </section>

            <div className="gx-att-grid">
              {/* ---------- Horario semanal ---------- */}
              <section className="gx-card gx-att-panel">
                <h2><Clock size={18} /> Mi horario</h2>
                <p className="gx-att-sub">{data.periodo.nombre_periodo}</p>
                <div className="gx-att-week">
                  {SEMANA.map(dia => {
                    const activo = diasHorario.has(dia.nombre);
                    return (
                      <div key={dia.nombre} className={`gx-att-day ${activo ? 'is-on' : ''}`} title={dia.nombre}>
                        <span>{dia.corto}</span>
                        {activo && <small>{hora(data.horario.hora_inicio)}</small>}
                      </div>
                    );
                  })}
                </div>
                <p className="gx-att-hours"><strong>{hora(data.horario.hora_inicio)} – {hora(data.horario.hora_fin)}</strong>{data.horario.tipo_actividad ? ` · ${data.horario.tipo_actividad}` : ''}</p>
                <p className="gx-att-rule">Puedes pedir tu código desde {data.reglas.anticipacion_min} min antes de tu hora y hasta {tolerancia} min después. Cada código dura {tolerancia} minutos.</p>
              </section>

              {/* ---------- Resumen / prioridad ---------- */}
              <section className="gx-card gx-att-panel">
                <h2><TrendingUp size={18} /> Mi constancia</h2>
                <div className="gx-att-score">
                  <strong>{data.resumen.porcentaje ?? 0}%</strong>
                  <span>{data.resumen.presentes} de {data.resumen.total} sesiones</span>
                </div>
                <div className="gx-att-meter"><span style={{ width: `${data.resumen.porcentaje ?? 0}%` }} /></div>
                <span className={`gx-att-priority gx-att-priority--${data.resumen.prioridad}`}>{PRIORIDAD[data.resumen.prioridad]}</span>
                <p className="gx-att-rule">Los alumnos que asisten con constancia tienen prioridad en las siguientes convocatorias del gimnasio.</p>
              </section>
            </div>

            {/* ---------- Historial ---------- */}
            <section className="gx-attendance-list">
              <h2>Mis sesiones</h2>
              {proximas.length > 0 && (
                <div className="gx-att-upcoming">
                  {proximas.map(s => <span key={s.fecha} className="gx-att-pill">{fechaLarga(s.fecha)}</span>)}
                </div>
              )}
              {historial.length ? historial.map(s => (
                <div className="gx-card gx-attendance-row" key={s.fecha}>
                  <time dateTime={s.fecha}>{fechaLarga(s.fecha)}</time>
                  <span className={`gx-attendance-state gx-att-badge--${s.estado}`}>
                    {s.estado === 'presente' ? <CheckCircle2 size={13} /> : s.estado === 'falta' ? <XCircle size={13} /> : <Clock size={13} />}
                    {ETIQUETA[s.estado]}
                  </span>
                </div>
              )) : <p className="gx-conv-muted">Tus sesiones comenzarán pronto.</p>}
            </section>
          </>
        )}
      </main>
      <AsistenciaExito abierto={exito} onCerrar={cerrarExito} />
    </div>
  );
}
