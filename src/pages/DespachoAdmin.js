import { useState, useEffect, useCallback, useMemo } from 'react';
import api from '../api';
import toast from 'react-hot-toast';

export default function DespachoAdmin({ isMobile, onAbrirEditarReserva, onRefresh }) {
  const [entregas, setEntregas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fechaFiltro, setFechaFiltro] = useState(() => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  });
  const [tabEstado, setTabEstado] = useState('todas'); // 'todas' | 'pendientes' | 'cargadas' | 'entregadas' | 'retiradas' | 'con_faltantes'
  const [filtroOperacion, setFiltroOperacion] = useState('todas'); // 'todas' | 'entregas' | 'retiros'

  // Helper para formatear fechas DD/MM/AAAA sin desfase de zona horaria UTC
  const formatFechaDMY = (f) => {
    if (!f) return '';
    const str = typeof f === 'string' ? f.slice(0, 10) : new Date(f).toISOString().slice(0, 10);
    const parts = str.split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return str;
  };

  // Helper para clasificar si la reserva es Entrega o Retiro en la fecha consultada
  const obtenerTipoOperacion = (r, fechaSel) => {
    const fIni = r.fecha_inicio ? (typeof r.fecha_inicio === 'string' ? r.fecha_inicio.slice(0, 10) : new Date(r.fecha_inicio).toISOString().slice(0, 10)) : '';
    const fRet = r.fecha_retiro_programada ? r.fecha_retiro_programada.slice(0, 10) : '';

    const esEntrega = fIni === fechaSel;
    const esRetiro = fRet === fechaSel || (!esEntrega && (r.estado_despacho === 'entregado' || r.estado_despacho === 'retirado' || r.estado_despacho === 'retirado_con_faltantes'));

    if (esEntrega && esRetiro) return 'ambas';
    if (esEntrega) return 'entrega';
    if (esRetiro) return 'retiro';
    return 'entrega'; // Default a entrega si coincide la fecha
  };
  const [repartidores, setRepartidores] = useState([]);
  const [repartidorFiltro, setRepartidorFiltro] = useState('todos');

  // Modales
  const [modalRepartidores, setModalRepartidores] = useState(false);
  const [formRepartidor, setFormRepartidor] = useState({ id: null, nombre: '', usuario: '', password: '', telefono: '', activo: true });
  const [guardandoRepartidor, setGuardandoRepartidor] = useState(false);

  const [modalPerdidas, setModalPerdidas] = useState(false);
  const [listaPerdidas, setListaPerdidas] = useState([]);
  const [cargandoPerdidas, setCargandoPerdidas] = useState(false);

  const [reservaItemsAbierta, setReservaItemsAbierta] = useState({});
  const [guardandoAsignacion, setGuardandoAsignacion] = useState({});

  // Cargar repartidores
  const cargarRepartidores = useCallback(async () => {
    try {
      const res = await api.get('/despacho/repartidores');
      setRepartidores(res.data || []);
    } catch (e) {
      console.error('Error al cargar repartidores:', e);
    }
  }, []);

  // Cargar entregas del día/fecha
  const cargarEntregas = useCallback(async () => {
    try {
      setLoading(true);
      const params = { fecha: fechaFiltro };
      if (repartidorFiltro !== 'todos') {
        params.repartidor_id = repartidorFiltro;
      }
      const res = await api.get('/despacho/entregas', { params });
      setEntregas(res.data || []);
    } catch (e) {
      console.error('Error al cargar entregas:', e);
      toast.error('Error al cargar datos de despacho');
    } finally {
      setLoading(false);
    }
  }, [fechaFiltro, repartidorFiltro]);

  useEffect(() => {
    cargarRepartidores();
  }, [cargarRepartidores]);

  useEffect(() => {
    cargarEntregas();
  }, [cargarEntregas]);

  // Asignar Repartidor o Hora
  const actualizarAsignacion = async (reservaId, campo, valor) => {
    try {
      setGuardandoAsignacion(prev => ({ ...prev, [reservaId]: true }));
      const payload = { [campo]: valor };
      await api.put(`/despacho/reserva/${reservaId}/asignar`, payload);
      
      // Actualizar localmente de inmediato para máxima fluidez (incluyendo el nombre del chofer)
      const repObj = repartidores.find(x => x.id === valor);
      setEntregas(prev => prev.map(r => {
        if (r.id !== reservaId) return r;
        const actualizado = { ...r, [campo]: valor };
        if (campo === 'repartidor_entrega_id') {
          actualizado.repartidor_entrega_nombre = repObj ? (repObj.nombre || repObj.usuario) : null;
        }
        if (campo === 'repartidor_retiro_id') {
          actualizado.repartidor_retiro_nombre = repObj ? (repObj.nombre || repObj.usuario) : null;
        }
        return actualizado;
      }));

      toast.success(
        campo === 'hora_entrega' ? `Hora de entrega actualizada: ${valor || 'Sin hora'}` :
        campo === 'hora_retiro' ? `Hora de retiro actualizada: ${valor || 'Sin hora'}` :
        'Repartidor asignado correctamente'
      );

      // Disparar evento para actualizar punto rojo y badges de forma segura
      window.dispatchEvent(new Event('despacho-alertas-updated'));

      if (typeof onRefresh === 'function') {
        try {
          onRefresh();
        } catch (errRef) {
          console.warn('onRefresh warning:', errRef);
        }
      }
    } catch (e) {
      console.error('Error al actualizar asignación:', e);
      toast.error(e.response?.data?.error || 'Error al guardar asignación');
    } finally {
      setGuardandoAsignacion(prev => ({ ...prev, [reservaId]: false }));
    }
  };

  // Cargar reporte de pérdidas
  const abrirReportePerdidas = async () => {
    try {
      setCargandoPerdidas(true);
      setModalPerdidas(true);
      const res = await api.get('/despacho/reporte-perdidas');
      setListaPerdidas(res.data || []);
    } catch (e) {
      toast.error('Error al cargar reporte de pérdidas');
    } finally {
      setCargandoPerdidas(false);
    }
  };

  // Marcar una alerta de faltante específica como resuelta
  const resolverAlerta = async (historialId, nuevoEstado = true) => {
    try {
      await api.put(`/despacho/historial/${historialId}/resolver`, { resuelto: nuevoEstado });
      toast.success(nuevoEstado ? '✓ Alerta marcada como resuelta' : 'Alerta reabierta');
      window.dispatchEvent(new Event('despacho-alertas-updated'));
      cargarEntregas();
      if (modalPerdidas) {
        const res = await api.get('/despacho/reporte-perdidas');
        setListaPerdidas(res.data || []);
      }
      if (onRefresh) onRefresh();
    } catch (e) {
      toast.error('Error al actualizar alerta');
    }
  };

  // Limpiar / restablecer todas las alertas pendientes
  const limpiarTodasLasAlertas = async () => {
    if (!window.confirm('¿Deseas marcar todas las alertas de faltantes como resueltas? Esto restablecerá el contador y quitará el punto rojo.')) {
      return;
    }
    try {
      const res = await api.post('/despacho/alertas/limpiar-todas');
      toast.success(res.data?.message || 'Todas las alertas fueron resueltas');
      window.dispatchEvent(new Event('despacho-alertas-updated'));
      cargarEntregas();
      if (modalPerdidas) {
        const res = await api.get('/despacho/reporte-perdidas');
        setListaPerdidas(res.data || []);
      }
      if (onRefresh) onRefresh();
    } catch (e) {
      toast.error('Error al limpiar alertas');
    }
  };

  // Guardar Repartidor (Crear o Editar con solo usuario y password)
  const guardarRepartidor = async (e) => {
    e.preventDefault();
    if (!formRepartidor.nombre && !formRepartidor.usuario) {
      toast.error('Ingresa el nombre o usuario del repartidor');
      return;
    }
    if (!formRepartidor.id && !formRepartidor.password) {
      toast.error('La contraseña es obligatoria para nuevos repartidores');
      return;
    }
    try {
      setGuardandoRepartidor(true);
      const payload = {
        nombre: formRepartidor.nombre || formRepartidor.usuario,
        usuario: formRepartidor.usuario || formRepartidor.nombre,
        password: formRepartidor.password,
        telefono: formRepartidor.telefono,
        activo: formRepartidor.activo
      };
      if (formRepartidor.id) {
        await api.put(`/auth/repartidores/${formRepartidor.id}`, payload);
        toast.success('Repartidor actualizado correctamente');
      } else {
        await api.post('/auth/repartidores', payload);
        toast.success('Repartidor creado exitosamente');
      }
      setFormRepartidor({ id: null, nombre: '', usuario: '', password: '', telefono: '', activo: true });
      cargarRepartidores();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Error al guardar repartidor');
    } finally {
      setGuardandoRepartidor(false);
    }
  };

  // Botón Fecha Rápida (Hoy, Mañana)
  const setFechaHoy = () => {
    const d = new Date();
    setFechaFiltro(d.toISOString().slice(0, 10));
  };

  const setFechaManana = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    setFechaFiltro(d.toISOString().slice(0, 10));
  };

  // Cálculos, Métricas y Separación de Entregas y Retiros
  const { filtradas, listaEntregas, listaRetiros, metricas, conteoOperaciones } = useMemo(() => {
    let pendientes = 0;
    let cargadas = 0;
    let entregadas = 0;
    let retiradas = 0;
    let conFaltantes = 0;

    let totalEntregas = 0;
    let totalRetiros = 0;

    entregas.forEach(r => {
      const e = r.estado_despacho || 'pendiente';
      if (e === 'pendiente') pendientes++;
      else if (e === 'cargado') cargadas++;
      else if (e === 'entregado') entregadas++;
      else if (e === 'retirado' || e === 'retirado_con_faltantes') retiradas++;

      // Verificar si tiene faltantes activos (no resueltos)
      const tieneFaltantesActivos = (r.historial_despacho || []).some(h => Array.isArray(h.faltantes) && h.faltantes.length > 0 && !h.resuelto);
      if (tieneFaltantesActivos) conFaltantes++;

      const tipoOp = obtenerTipoOperacion(r, fechaFiltro);
      if (tipoOp === 'entrega' || tipoOp === 'ambas') totalEntregas++;
      if (tipoOp === 'retiro' || tipoOp === 'ambas') totalRetiros++;
    });

    // 1. Filtrar por estado de despacho
    const porEstado = entregas.filter(r => {
      const e = r.estado_despacho || 'pendiente';
      const tieneFaltantesActivos = (r.historial_despacho || []).some(h => Array.isArray(h.faltantes) && h.faltantes.length > 0 && !h.resuelto);

      if (tabEstado === 'pendientes') return e === 'pendiente';
      if (tabEstado === 'cargadas') return e === 'cargado';
      if (tabEstado === 'entregadas') return e === 'entregado';
      if (tabEstado === 'retiradas') return e === 'retirado' || e === 'retirado_con_faltantes';
      if (tabEstado === 'con_faltantes') return tieneFaltantesActivos;
      return true;
    });

    // 2. Separar claramente en Entregas y Retiros
    const lEntregas = porEstado.filter(r => {
      const op = obtenerTipoOperacion(r, fechaFiltro);
      return op === 'entrega' || op === 'ambas';
    });

    const lRetiros = porEstado.filter(r => {
      const op = obtenerTipoOperacion(r, fechaFiltro);
      return op === 'retiro' || (op !== 'entrega' && op !== 'ambas');
    });

    // Ordenar entregas cronológicamente por hora_entrega
    lEntregas.sort((a, b) => {
      if (a.hora_entrega && b.hora_entrega) return a.hora_entrega.localeCompare(b.hora_entrega);
      if (a.hora_entrega) return -1;
      if (b.hora_entrega) return 1;
      return 0;
    });

    // Ordenar retiros cronológicamente por hora_retiro (o hora_entrega)
    lRetiros.sort((a, b) => {
      const hA = a.hora_retiro || a.hora_entrega;
      const hB = b.hora_retiro || b.hora_entrega;
      if (hA && hB) return hA.localeCompare(hB);
      if (hA) return -1;
      if (hB) return 1;
      return 0;
    });

    let res = [];
    if (filtroOperacion === 'entregas') res = lEntregas;
    else if (filtroOperacion === 'retiros') res = lRetiros;
    else res = [...lEntregas, ...lRetiros];

    return {
      filtradas: res,
      listaEntregas: lEntregas,
      listaRetiros: lRetiros,
      metricas: { total: entregas.length, pendientes, cargadas, entregadas, retiradas, conFaltantes },
      conteoOperaciones: { total: entregas.length, entregas: totalEntregas, retiros: totalRetiros }
    };
  }, [entregas, tabEstado, fechaFiltro, filtroOperacion]);

  return (
    <div style={{ paddingBottom: '3rem' }}>
      {/* ── ENCABEZADO Y ACCIONES PRINCIPALES ── */}
      <div style={{
        background: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 100%)',
        borderRadius: 16,
        padding: isMobile ? '1.25rem' : '1.75rem 2rem',
        color: '#ffffff',
        marginBottom: '1.5rem',
        boxShadow: '0 10px 25px -5px rgba(30, 27, 75, 0.25)'
      }}>
        <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', justifyContent: 'space-between', alignItems: isMobile ? 'flex-start' : 'center', gap: 16 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 28 }}>🚚</span>
              <h2 style={{ margin: 0, fontSize: isMobile ? '1.3rem' : '1.6rem', fontWeight: 800 }}>
                Centro de Despacho y Monitoreo
              </h2>
            </div>
            <p style={{ margin: '6px 0 0 0', fontSize: 13, color: '#c7d2fe', maxWidth: 650, lineHeight: 1.4 }}>
              Asigna repartidores y horas de entrega con un solo clic. Monitorea los 3 procesos (Carga, Entrega, Retiro) y visualiza de inmediato los faltantes detectados.
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, width: isMobile ? '100%' : 'auto' }}>
            <button
              onClick={() => setModalRepartidores(true)}
              style={{
                padding: '9px 15px',
                borderRadius: 10,
                border: '1px solid rgba(255,255,255,0.2)',
                background: 'rgba(255,255,255,0.12)',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: 12.5,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6
              }}
            >
              <span>👤</span>
              <span>Gestionar Repartidores ({repartidores.length})</span>
            </button>

            <button
              onClick={abrirReportePerdidas}
              style={{
                padding: '9px 15px',
                borderRadius: 10,
                border: 'none',
                background: metricas.conFaltantes > 0 ? '#ef4444' : 'rgba(255,255,255,0.15)',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: 12.5,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                boxShadow: metricas.conFaltantes > 0 ? '0 4px 12px rgba(239, 68, 68, 0.4)' : 'none'
              }}
            >
              <span>⚠️</span>
              <span>Reporte de Pérdidas {metricas.conFaltantes > 0 ? `(${metricas.conFaltantes})` : ''}</span>
            </button>
          </div>
        </div>

        {/* ── SELECTOR DE FECHAS Y FILTROS ── */}
        <div style={{
          marginTop: '1.25rem',
          paddingTop: '1.25rem',
          borderTop: '1px solid rgba(255,255,255,0.12)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 12
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#c7d2fe' }}>Fecha de Despacho:</span>
            <input
              type="date"
              value={fechaFiltro}
              onChange={e => setFechaFiltro(e.target.value)}
              style={{
                padding: '6px 10px',
                borderRadius: 8,
                border: '1px solid #818cf8',
                background: '#ffffff',
                color: '#1e1b4b',
                fontWeight: 700,
                fontSize: 13
              }}
            />
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <button
              onClick={setFechaHoy}
              style={{
                padding: '6px 12px',
                borderRadius: 8,
                border: 'none',
                background: '#4f46e5',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: 12,
                cursor: 'pointer'
              }}
            >
              Hoy
            </button>
            <button
              onClick={setFechaManana}
              style={{
                padding: '6px 12px',
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.2)',
                background: 'rgba(255,255,255,0.08)',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: 12,
                cursor: 'pointer'
              }}
            >
              Mañana
            </button>
          </div>

          {/* Filtro por Repartidor */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: isMobile ? 0 : 'auto' }}>
            <span style={{ fontSize: 12, color: '#c7d2fe', fontWeight: 600 }}>Filtrar Chofer:</span>
            <select
              value={repartidorFiltro}
              onChange={e => setRepartidorFiltro(e.target.value)}
              style={{
                padding: '6px 10px',
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.3)',
                background: 'rgba(15, 23, 42, 0.6)',
                color: '#ffffff',
                fontSize: 12,
                fontWeight: 600
              }}
            >
              <option value="todos">Todos los repartidores</option>
              {repartidores.map(rep => (
                <option key={rep.id} value={rep.id}>{rep.nombre || rep.usuario}</option>
              ))}
            </select>
            <button
              onClick={cargarEntregas}
              title="Recargar"
              style={{
                padding: '6px 10px',
                borderRadius: 8,
                border: 'none',
                background: '#6366f1',
                color: '#fff',
                cursor: 'pointer',
                fontWeight: 700
              }}
            >
              🔄
            </button>
          </div>
        </div>
      </div>

            {/* ── SELECTOR PRINCIPAL: SEPARACIÓN DE ENTREGAS Y RETIROS ── */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        background: '#ffffff',
        borderRadius: 14,
        padding: '10px 14px',
        border: '1.5px solid #cbd5e1',
        marginBottom: '1.25rem',
        boxShadow: '0 2px 5px rgba(0,0,0,0.03)',
        gap: 10
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 13.5, fontWeight: 800, color: '#1e293b' }}>
            🎯 Vista de Despacho ({formatFechaDMY(fechaFiltro)}):
          </span>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            onClick={() => setFiltroOperacion('todas')}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: 'none',
              background: filtroOperacion === 'todas' ? '#1e1b4b' : '#f1f5f9',
              color: filtroOperacion === 'todas' ? '#ffffff' : '#475569',
              fontWeight: 800,
              fontSize: 12.5,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            📋 Todas las Reservas ({conteoOperaciones.total})
          </button>

          <button
            type="button"
            onClick={() => setFiltroOperacion('entregas')}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: filtroOperacion === 'entregas' ? 'none' : '1px solid #7dd3fc',
              background: filtroOperacion === 'entregas' ? '#0284c7' : '#f0f9ff',
              color: filtroOperacion === 'entregas' ? '#ffffff' : '#0369a1',
              fontWeight: 800,
              fontSize: 12.5,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            🚚 Solo Entregas de Hoy ({conteoOperaciones.entregas})
          </button>

          <button
            type="button"
            onClick={() => setFiltroOperacion('retiros')}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: filtroOperacion === 'retiros' ? 'none' : '1px solid #6ee7b7',
              background: filtroOperacion === 'retiros' ? '#059669' : '#f0fdf4',
              color: filtroOperacion === 'retiros' ? '#ffffff' : '#065f46',
              fontWeight: 800,
              fontSize: 12.5,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            🔄 Solo Retiros de Hoy ({conteoOperaciones.retiros})
          </button>
        </div>
      </div>

      {/* ── BARRA DE MÉTRICAS RÁPIDAS (TABS DE ESTADO) ── */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : 'repeat(6, 1fr)',
        gap: 10,
        marginBottom: '1.5rem'
      }}>
        {[
          { id: 'todas', label: 'Todas', count: metricas.total, icon: '📋', color: '#4f46e5', bg: '#eef2ff' },
          { id: 'pendientes', label: 'Pendientes', count: metricas.pendientes, icon: '⏳', color: '#64748b', bg: '#f1f5f9' },
          { id: 'cargadas', label: 'Cargadas', count: metricas.cargadas, icon: '📦', color: '#d97706', bg: '#fef3c7' },
          { id: 'entregadas', label: 'Entregadas', count: metricas.entregadas, icon: '🚚', color: '#0284c7', bg: '#e0f2fe' },
          { id: 'retiradas', label: 'Retiradas', count: metricas.retiradas, icon: '🔄', color: '#059669', bg: '#d1fae5' },
          { id: 'con_faltantes', label: 'Con Faltantes', count: metricas.conFaltantes, icon: '⚠️', color: '#dc2626', bg: '#fee2e2' },
        ].map(card => {
          const active = tabEstado === card.id;
          return (
            <div
              key={card.id}
              onClick={() => setTabEstado(card.id)}
              style={{
                background: active ? card.color : '#ffffff',
                color: active ? '#ffffff' : '#1e293b',
                padding: '12px 14px',
                borderRadius: 12,
                border: active ? `2px solid ${card.color}` : '1px solid #e2e8f0',
                boxShadow: active ? '0 4px 12px rgba(0,0,0,0.1)' : '0 1px 3px rgba(0,0,0,0.04)',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', opacity: active ? 0.9 : 0.7 }}>
                  {card.label}
                </span>
                <span style={{ fontSize: 16 }}>{card.icon}</span>
              </div>
              <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>
                {card.count}
              </div>
            </div>
          );
        })}
      </div>

      {/* Función de renderizado individual de tarjeta de despacho */}
      {(() => {
        const renderTarjeta = (r, index) => {
            const tipoOp = obtenerTipoOperacion(r, fechaFiltro);
            const esEntrega = tipoOp === 'entrega' || tipoOp === 'ambas';
            const esRetiro = tipoOp === 'retiro' || (!esEntrega);

            const estado = r.estado_despacho || 'pendiente';
            const historial = r.historial_despacho || [];
            
            // Buscar pasos en el historial
            const pasoCarga = historial.find(h => h.tipo_proceso === 'carga');
            const pasoEntrega = historial.find(h => h.tipo_proceso === 'entrega');
            const pasoRetiro = historial.find(h => h.tipo_proceso === 'retiro');

            // Recopilar todos los faltantes detectados en cualquiera de las 3 etapas
            const todosFaltantes = historial.filter(h => Array.isArray(h.faltantes) && h.faltantes.length > 0);
            const tieneAlerta = todosFaltantes.some(h => !h.resuelto);

            const itemsVisibles = reservaItemsAbierta[r.id];
            const cargandoEst = guardandoAsignacion[r.id];

            return (
              <div
                key={r.id}
                style={{
                  background: '#ffffff',
                  borderRadius: 14,
                  border: tieneAlerta ? '1.5px solid #f87171' : '1px solid #e2e8f0',
                  boxShadow: tieneAlerta ? '0 4px 15px rgba(239, 68, 68, 0.08)' : '0 2px 5px rgba(0,0,0,0.03)',
                  overflow: 'hidden',
                  transition: 'border-color 0.2s ease'
                }}
              >
                {/* ── FILA SUPERIOR: CLIENTE, TELÉFONO, DIRECCIÓN Y ESTADO ── */}
                <div style={{
                  padding: '14px 18px',
                  background: tieneAlerta ? '#fff5f5' : '#f8fafc',
                  borderBottom: '1px solid #edf2f7',
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{
                      background: '#1e1b4b',
                      color: '#ffffff',
                      borderRadius: 8,
                      padding: '4px 8px',
                      fontSize: 11,
                      fontWeight: 800
                    }}>
                      #{index + 1}
                    </span>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 15, fontWeight: 800, color: '#0f172a' }}>
                          {r.nombre_cliente}
                        </span>
                        {r.alias_cliente && (
                          <span style={{ fontSize: 12, color: '#4338ca', fontWeight: 600 }}>
                            ({r.alias_cliente})
                          </span>
                        )}
                        <span style={{ fontSize: 11, color: '#64748b', background: '#e2e8f0', padding: '2px 6px', borderRadius: 4, fontWeight: 700 }}>
                          #{r.id.slice(0, 8).toUpperCase()}
                        </span>
                        {esEntrega ? (
                          <span style={{
                            background: '#0284c7',
                            color: '#ffffff',
                            borderRadius: 6,
                            padding: '3px 8px',
                            fontSize: 11,
                            fontWeight: 800,
                            letterSpacing: '0.03em',
                            textTransform: 'uppercase'
                          }}>
                            🚚 Tarea: Entrega de Hoy
                          </span>
                        ) : (
                          <span style={{
                            background: '#059669',
                            color: '#ffffff',
                            borderRadius: 6,
                            padding: '3px 8px',
                            fontSize: 11,
                            fontWeight: 800,
                            letterSpacing: '0.03em',
                            textTransform: 'uppercase'
                          }}>
                            🔄 Tarea: Retiro de Hoy
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: '#64748b', marginTop: 3, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span>📍 {r.direccion_entrega || 'Sin dirección especificada'}</span>
                        <span>•</span>
                        <span style={{ fontWeight: 600, color: '#475569' }}>{r.provincia || 'Panamá'}</span>
                      </div>
                    </div>
                  </div>

                  {/* Contacto rápido y Botón Editar Reserva */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {r.telefono_cliente && (
                      <>
                        <a
                          href={`tel:${r.telefono_cliente}`}
                          title="Llamar al cliente"
                          style={{
                            padding: '6px 10px',
                            borderRadius: 8,
                            background: '#e0f2fe',
                            color: '#0369a1',
                            textDecoration: 'none',
                            fontWeight: 700,
                            fontSize: 12,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4
                          }}
                        >
                          📞 <span>{r.telefono_cliente}</span>
                        </a>
                        <a
                          href={`https://wa.me/${r.telefono_cliente.replace(/\D/g, '')}`}
                          target="_blank"
                          rel="noreferrer"
                          title="Abrir WhatsApp"
                          style={{
                            padding: '6px 10px',
                            borderRadius: 8,
                            background: '#dcfce7',
                            color: '#15803d',
                            textDecoration: 'none',
                            fontWeight: 700,
                            fontSize: 12
                          }}
                        >
                          💬 WhatsApp
                        </a>
                      </>
                    )}
                    {onAbrirEditarReserva && (
                      <button
                        onClick={() => onAbrirEditarReserva(r)}
                        style={{
                          padding: '6px 10px',
                          borderRadius: 8,
                          border: '1px solid #cbd5e1',
                          background: '#fff',
                          color: '#475569',
                          fontWeight: 700,
                          fontSize: 11.5,
                          cursor: 'pointer'
                        }}
                      >
                        ✏️ Editar
                      </button>
                    )}
                  </div>
                </div>

                {/* ── RECUADRO INFORMATIVO DE FECHAS (EVENTO Y RETIRO) ── */}
                <div style={{
                  padding: '8px 18px',
                  background: esRetiro ? '#f0fdf4' : '#f0f9ff',
                  borderBottom: `1px solid ${esRetiro ? '#bbf7d0' : '#e0f2fe'}`,
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10
                }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16 }}>
                    <div style={{ fontSize: 12.5 }}>
                      📅 <strong>Fecha del Evento:</strong>{' '}
                      <span style={{
                        fontWeight: 800,
                        color: esEntrega ? '#0284c7' : '#1e293b',
                        background: esEntrega ? '#e0f2fe' : '#ffffff',
                        border: `1px solid ${esEntrega ? '#7dd3fc' : '#e2e8f0'}`,
                        padding: '2px 8px',
                        borderRadius: 6
                      }}>
                        {formatFechaDMY(r.fecha_inicio)}
                        {r.fecha_fin && r.fecha_fin !== r.fecha_inicio ? ` al ${formatFechaDMY(r.fecha_fin)}` : ''}
                      </span>
                    </div>

                    <div style={{ fontSize: 12.5 }}>
                      🔄 <strong>Fecha Programada de Retiro:</strong>{' '}
                      <span style={{
                        fontWeight: 800,
                        color: esRetiro ? '#065f46' : '#475569',
                        background: esRetiro ? '#d1fae5' : '#ffffff',
                        border: `1px solid ${esRetiro ? '#6ee7b7' : '#e2e8f0'}`,
                        padding: '2px 8px',
                        borderRadius: 6
                      }}>
                        {formatFechaDMY(r.fecha_retiro_programada)}
                      </span>
                    </div>
                  </div>

                  <div style={{
                    fontSize: 11.5,
                    fontWeight: 800,
                    color: esRetiro ? '#065f46' : '#0369a1',
                    textTransform: 'uppercase'
                  }}>
                    {esRetiro ? '⚡ Evento fue el día anterior • Toca Retirar hoy' : '⚡ Evento inicia hoy • Toca Entregar hoy'}
                  </div>
                </div>

                {/* ── CUERPO DE LA TARJETA: ASIGNACIÓN Y ESTADOS ── */}
                <div style={{ padding: '16px 18px' }}>
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: isMobile ? '1fr' : '2.2fr 2.8fr',
                    gap: 16,
                    alignItems: 'start'
                  }}>
                    {/* COLUMNA 1: ASIGNACIÓN DIRECTA DE CHOFERES Y HORA */}
                    <div style={{
                      background: '#f8fafc',
                      borderRadius: 12,
                      padding: '12px 14px',
                      border: '1px solid #e2e8f0'
                    }}>
                      <div style={{ fontSize: 11.5, fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 10 }}>
                        🎯 Asignación de Despacho
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {/* Repartidor Entrega + Hora Entrega */}
                        <div style={{
                          background: esEntrega ? '#f0f9ff' : '#ffffff',
                          border: esEntrega ? '1.5px solid #0284c7' : '1px solid #e2e8f0',
                          borderRadius: 10,
                          padding: '8px 10px',
                          boxShadow: esEntrega ? '0 2px 6px rgba(2, 132, 199, 0.1)' : 'none'
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <label style={{ fontSize: 11.5, fontWeight: 800, color: '#0369a1' }}>
                                🚚 Repartidor de Entrega:
                              </label>
                              {esEntrega && (
                                <span style={{ fontSize: 9.5, background: '#0284c7', color: '#fff', padding: '1px 6px', borderRadius: 4, fontWeight: 800 }}>
                                  🎯 ASIGNAR HOY
                                </span>
                              )}
                            </div>
                            <label style={{ fontSize: 11.5, fontWeight: 800, color: '#0369a1' }}>
                              ⏰ Hora Entrega:
                            </label>
                          </div>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <select
                              value={r.repartidor_entrega_id || ''}
                              onChange={(e) => actualizarAsignacion(r.id, 'repartidor_entrega_id', e.target.value)}
                              disabled={cargandoEst}
                              style={{
                                flex: 1.6,
                                padding: '7px 8px',
                                borderRadius: 8,
                                border: '1px solid #cbd5e1',
                                background: '#ffffff',
                                fontSize: 12.5,
                                fontWeight: 600,
                                color: '#1e293b'
                              }}
                            >
                              <option value="">-- Sin asignar --</option>
                              {repartidores.map(rep => (
                                <option key={rep.id} value={rep.id}>
                                  {rep.nombre || rep.usuario}
                                </option>
                              ))}
                            </select>

                            <input
                              type="time"
                              value={r.hora_entrega || ''}
                              onChange={(e) => actualizarAsignacion(r.id, 'hora_entrega', e.target.value)}
                              disabled={cargandoEst}
                              title="Hora de entrega programada"
                              style={{
                                flex: 1,
                                padding: '6px 8px',
                                borderRadius: 8,
                                border: r.hora_entrega ? '1.5px solid #0284c7' : '1px solid #cbd5e1',
                                background: r.hora_entrega ? '#f0f9ff' : '#ffffff',
                                fontSize: 12.5,
                                fontWeight: 700,
                                color: '#0369a1'
                              }}
                            />
                          </div>
                        </div>

                        {/* Repartidor Retiro + Hora Retiro */}
                        <div style={{
                          background: esRetiro ? '#f0fdf4' : '#ffffff',
                          border: esRetiro ? '1.5px solid #10b981' : '1px solid #e2e8f0',
                          borderRadius: 10,
                          padding: '8px 10px',
                          boxShadow: esRetiro ? '0 2px 6px rgba(16, 185, 129, 0.1)' : 'none'
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <label style={{ fontSize: 11.5, fontWeight: 800, color: '#059669' }}>
                                🔄 Repartidor de Retiro:
                              </label>
                              {esRetiro && (
                                <span style={{ fontSize: 9.5, background: '#10b981', color: '#fff', padding: '1px 6px', borderRadius: 4, fontWeight: 800 }}>
                                  🎯 ASIGNAR HOY
                                </span>
                              )}
                            </div>
                            <label style={{ fontSize: 11.5, fontWeight: 800, color: '#059669' }}>
                              ⏰ Hora Retiro:
                            </label>
                          </div>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <select
                              value={r.repartidor_retiro_id || ''}
                              onChange={(e) => actualizarAsignacion(r.id, 'repartidor_retiro_id', e.target.value)}
                              disabled={cargandoEst}
                              style={{
                                flex: 1.6,
                                padding: '7px 8px',
                                borderRadius: 8,
                                border: '1px solid #cbd5e1',
                                background: '#ffffff',
                                fontSize: 12.5,
                                fontWeight: 600,
                                color: '#1e293b'
                              }}
                            >
                              <option value="">-- Sin asignar --</option>
                              {repartidores.map(rep => (
                                <option key={rep.id} value={rep.id}>
                                  {rep.nombre || rep.usuario}
                                </option>
                              ))}
                            </select>

                            <input
                              type="time"
                              value={r.hora_retiro || ''}
                              onChange={(e) => actualizarAsignacion(r.id, 'hora_retiro', e.target.value)}
                              disabled={cargandoEst}
                              title="Hora de retiro programada"
                              style={{
                                flex: 1,
                                padding: '6px 8px',
                                borderRadius: 8,
                                border: r.hora_retiro ? '1.5px solid #059669' : '1px solid #cbd5e1',
                                background: r.hora_retiro ? '#f0fdf4' : '#ffffff',
                                fontSize: 12.5,
                                fontWeight: 700,
                                color: '#059669'
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* COLUMNA 2: SEMÁFORO DE LOS 3 PROCESOS EN TIEMPO REAL */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ fontSize: 11.5, fontWeight: 800, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        📊 Estado de los 3 Procesos
                      </div>

                      <div style={{
                        display: 'grid',
                        gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, 1fr)',
                        gap: 8
                      }}>
                        {/* 1. CARGA */}
                        <div style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          background: pasoCarga ? '#fef3c7' : '#f8fafc',
                          border: pasoCarga ? '1.5px solid #f59e0b' : '1px solid #e2e8f0'
                        }}>
                          <div style={{ fontSize: 11, fontWeight: 800, color: pasoCarga ? '#b45309' : '#64748b' }}>
                            📦 1. CARGA BODEGA
                          </div>
                          <div style={{ fontSize: 12, fontWeight: 700, color: pasoCarga ? '#92400e' : '#94a3b8', marginTop: 3 }}>
                            {pasoCarga ? '✓ Cargado' : '⏳ Pendiente'}
                          </div>
                          {pasoCarga && (
                            <div style={{ fontSize: 10.5, color: '#78350f', marginTop: 3 }}>
                              Por: <strong>{pasoCarga.usuario_nombre}</strong>
                              <br />
                              {new Date(pasoCarga.fecha_hora).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              {pasoCarga.observaciones && (
                                <div style={{ marginTop: 4, background: '#fff', padding: '3px 6px', borderRadius: 5, border: '1px solid #fde68a', fontStyle: 'italic', color: '#92400e' }}>
                                  💬 "{pasoCarga.observaciones}"
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* 2. ENTREGA */}
                        <div style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          background: pasoEntrega ? '#e0f2fe' : '#f8fafc',
                          border: pasoEntrega ? '1.5px solid #0284c7' : '1px solid #e2e8f0'
                        }}>
                          <div style={{ fontSize: 11, fontWeight: 800, color: pasoEntrega ? '#0369a1' : '#64748b' }}>
                            🚚 2. ENTREGA CLIENTE
                          </div>
                          <div style={{ fontSize: 12, fontWeight: 700, color: pasoEntrega ? '#075985' : '#94a3b8', marginTop: 3 }}>
                            {pasoEntrega ? '✓ Entregado' : '⏳ Pendiente'}
                          </div>
                          {pasoEntrega && (
                            <div style={{ fontSize: 10.5, color: '#0c4a6e', marginTop: 3 }}>
                              Por: <strong>{pasoEntrega.usuario_nombre}</strong>
                              <br />
                              {new Date(pasoEntrega.fecha_hora).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              {pasoEntrega.observaciones && (
                                <div style={{ marginTop: 4, background: '#fff', padding: '3px 6px', borderRadius: 5, border: '1.5px solid #7dd3fc', fontStyle: 'italic', fontWeight: 700, color: '#0369a1' }}>
                                  💬 "{pasoEntrega.observaciones}"
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* 3. RETIRO */}
                        <div style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          background: pasoRetiro ? '#d1fae5' : '#f8fafc',
                          border: pasoRetiro ? '1.5px solid #10b981' : '1px solid #e2e8f0'
                        }}>
                          <div style={{ fontSize: 11, fontWeight: 800, color: pasoRetiro ? '#065f46' : '#64748b' }}>
                            🔄 3. RETIRO RECOGIDA
                          </div>
                          <div style={{ fontSize: 12, fontWeight: 700, color: pasoRetiro ? '#064e3b' : '#94a3b8', marginTop: 3 }}>
                            {pasoRetiro ? '✓ Retirado' : '⏳ Pendiente'}
                          </div>
                          {pasoRetiro && (
                            <div style={{ fontSize: 10.5, color: '#064e3b', marginTop: 3 }}>
                              Por: <strong>{pasoRetiro.usuario_nombre}</strong>
                              <br />
                              {new Date(pasoRetiro.fecha_hora).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              {pasoRetiro.observaciones && (
                                <div style={{ marginTop: 4, background: '#fff', padding: '3px 6px', borderRadius: 5, border: '1px solid #a7f3d0', fontStyle: 'italic', color: '#065f46' }}>
                                  💬 "{pasoRetiro.observaciones}"
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Botón para desplegar lista rápida de artículos de la reserva */}
                      <div style={{ marginTop: 4 }}>
                        <button
                          type="button"
                          onClick={() => setReservaItemsAbierta(p => ({ ...p, [r.id]: !p[r.id] }))}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: '#4f46e5',
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: 'pointer',
                            padding: '4px 0',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4
                          }}
                        >
                          <span>{itemsVisibles ? '▲ Ocultar' : '▼ Ver'} Mobiliario ({r.items?.length || 0} ítems)</span>
                        </button>

                        {itemsVisibles && (
                          <div style={{
                            background: '#f8fafc',
                            borderRadius: 8,
                            padding: '8px 12px',
                            marginTop: 6,
                            border: '1px solid #e2e8f0',
                            fontSize: 12,
                            maxHeight: 180,
                            overflowY: 'auto'
                          }}>
                            {(r.items || []).map((it, iIdx) => (
                              <div key={iIdx} style={{ padding: '3px 0', borderBottom: '1px solid #f1f5f9' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                  <span style={{ fontWeight: 600, color: '#334155' }}>• {it.nombre}</span>
                                  <span style={{ fontWeight: 800, color: '#4f46e5' }}>x{it.cantidad}</span>
                                </div>
                                {it.componentes && it.componentes.length > 0 && (
                                  <div style={{ paddingLeft: 14, fontSize: 11, color: '#64748b' }}>
                                    {[...it.componentes]
                                      .sort((a, b) => (a.nombre || a.mueble_nombre || '').localeCompare(b.nombre || b.mueble_nombre || '', 'es', { sensitivity: 'base' }))
                                      .map((cp, cpIdx) => (
                                        <div key={cpIdx}>└─ {cp.cantidad * it.cantidad}x {cp.nombre || cp.mueble_nombre}</div>
                                      ))}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* ── DESPLIEGUE DIRECTO DE FALTANTES EN LA MISMA FILA (SIN TENER QUE IR UNO POR UNO) ── */}
                  {todosFaltantes.length > 0 && (
                    <div style={{
                      marginTop: 14,
                      background: todosFaltantes.some(h => !h.resuelto) ? '#fef2f2' : '#f0fdf4',
                      border: todosFaltantes.some(h => !h.resuelto) ? '1.5px solid #fca5a5' : '1.5px solid #bbf7d0',
                      borderRadius: 10,
                      padding: '12px 16px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10
                    }}>
                      {todosFaltantes.map((h, fIdx) => {
                        const estaResuelto = !!h.resuelto;
                        return (
                          <div key={fIdx} style={{
                            padding: '10px 12px',
                            borderRadius: 8,
                            background: estaResuelto ? '#ffffff' : '#fff5f5',
                            border: estaResuelto ? '1px solid #86efac' : '1px solid #fecaca'
                          }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 4 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ fontSize: 16 }}>{estaResuelto ? '✅' : '🚨'}</span>
                                <span style={{
                                  fontWeight: 800,
                                  fontSize: 12.5,
                                  color: estaResuelto ? '#15803d' : '#991b1b',
                                  textTransform: 'uppercase',
                                  letterSpacing: '0.03em'
                                }}>
                                  {estaResuelto ? `Faltante resuelto (${h.tipo_proceso}):` : `Faltante detectado en ${h.tipo_proceso}:`}
                                </span>
                                {estaResuelto && (
                                  <span style={{ fontSize: 11, background: '#dcfce7', color: '#166534', padding: '2px 8px', borderRadius: 999, fontWeight: 700 }}>
                                    ✓ Resuelto {h.resuelto_por ? `por ${h.resuelto_por}` : ''}
                                  </span>
                                )}
                              </div>

                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <span style={{ fontSize: 11, fontWeight: 700, color: estaResuelto ? '#166534' : '#b91c1c' }}>
                                  {h.usuario_nombre || 'Usuario'} • {new Date(h.fecha_hora).toLocaleDateString()} {new Date(h.fecha_hora).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </span>
                                {!estaResuelto ? (
                                  <button
                                    onClick={() => resolverAlerta(h.id, true)}
                                    style={{
                                      background: '#15803d',
                                      color: '#fff',
                                      border: 'none',
                                      padding: '4px 10px',
                                      borderRadius: 6,
                                      fontSize: 11,
                                      fontWeight: 800,
                                      cursor: 'pointer',
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 4
                                    }}
                                    title="Marcar como resuelto para quitar la alerta y el punto rojo"
                                  >
                                    ✓ Marcar como Resuelto
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => resolverAlerta(h.id, false)}
                                    style={{
                                      background: '#f1f5f9',
                                      color: '#475569',
                                      border: '1px solid #cbd5e1',
                                      padding: '3px 8px',
                                      borderRadius: 6,
                                      fontSize: 10.5,
                                      fontWeight: 700,
                                      cursor: 'pointer'
                                    }}
                                    title="Volver a abrir esta alerta"
                                  >
                                    Reabrir
                                  </button>
                                )}
                              </div>
                            </div>

                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                              {(h.faltantes || []).map((itemF, idxF) => (
                                <div
                                  key={idxF}
                                  style={{
                                    background: estaResuelto ? '#f0fdf4' : '#fee2e2',
                                    border: estaResuelto ? '1px solid #bbf7d0' : '1px solid #f87171',
                                    borderRadius: 6,
                                    padding: '4px 10px',
                                    fontSize: 12,
                                    fontWeight: 800,
                                    color: estaResuelto ? '#166534' : '#7f1d1d'
                                  }}
                                >
                                  {estaResuelto ? '✓' : '⚠️'} {itemF.nombre}: faltaron {itemF.faltante || itemF.cantidad_esperada} unidades
                                </div>
                              ))}
                            </div>

                            {h.observaciones && (
                              <div style={{ fontSize: 11.5, color: estaResuelto ? '#166534' : '#991b1b', marginTop: 4, fontStyle: 'italic' }}>
                                Nota: "{h.observaciones}"
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                  )}
                </div>
              </div>
            );
          };

          return (
            <div>
              {loading ? (
                <div style={{ textAlign: 'center', padding: '3rem', background: '#fff', borderRadius: 16, color: '#64748b' }}>
                  <div style={{ fontSize: 32, marginBottom: 8 }}>🚚⏳</div>
                  <p style={{ margin: 0, fontWeight: 600 }}>Cargando reservas y estados de despacho...</p>
                </div>
              ) : filtradas.length === 0 ? (
                <div style={{
                  textAlign: 'center',
                  padding: '3.5rem 1.5rem',
                  background: '#ffffff',
                  borderRadius: 16,
                  border: '1px dashed #cbd5e1'
                }}>
                  <div style={{ fontSize: 36, marginBottom: 8 }}>📭</div>
                  <h3 style={{ margin: '0 0 4px 0', color: '#1e293b', fontSize: 16 }}>
                    No se encontraron reservas para esta fecha
                  </h3>
                  <p style={{ margin: 0, color: '#64748b', fontSize: 13 }}>
                    Cambia la fecha o el filtro de estado arriba para ver otros días.
                  </p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                  {/* ── SECCIÓN 1: ENTREGAS DEL DÍA ── */}
                  {(filtroOperacion === 'todas' || filtroOperacion === 'entregas') && (
                    <div>
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '12px 16px',
                        background: '#e0f2fe',
                        border: '1.5px solid #7dd3fc',
                        borderRadius: 12,
                        marginBottom: 12
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span style={{ fontSize: 24 }}>🚚</span>
                          <div>
                            <div style={{ fontWeight: 800, fontSize: 14, color: '#0369a1', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                              Entregas Programadas para el {formatFechaDMY(fechaFiltro)} ({listaEntregas.length})
                            </div>
                            <div style={{ fontSize: 11.5, color: '#0c4a6e' }}>
                              Reservas cuyo evento inicia hoy: Mobiliario que debe cargarse y entregarse al cliente.
                            </div>
                          </div>
                        </div>
                        <span style={{
                          background: '#0284c7',
                          color: '#ffffff',
                          fontWeight: 800,
                          fontSize: 12,
                          padding: '4px 10px',
                          borderRadius: 999
                        }}>
                          {listaEntregas.length} {listaEntregas.length === 1 ? 'entrega' : 'entregas'}
                        </span>
                      </div>

                      {listaEntregas.length === 0 ? (
                        <div style={{
                          padding: '1.5rem',
                          background: '#ffffff',
                          borderRadius: 12,
                          border: '1px dashed #cbd5e1',
                          textAlign: 'center',
                          color: '#64748b',
                          fontSize: 13
                        }}>
                          No hay entregas programadas para esta fecha.
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                          {listaEntregas.map((r, idx) => renderTarjeta(r, idx))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* ── SECCIÓN 2: RETIROS DEL DÍA ── */}
                  {(filtroOperacion === 'todas' || filtroOperacion === 'retiros') && (
                    <div style={{ marginTop: filtroOperacion === 'todas' ? 10 : 0 }}>
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '12px 16px',
                        background: '#d1fae5',
                        border: '1.5px solid #6ee7b7',
                        borderRadius: 12,
                        marginBottom: 12
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span style={{ fontSize: 24 }}>🔄</span>
                          <div>
                            <div style={{ fontWeight: 800, fontSize: 14, color: '#065f46', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                              Retiros Programados para el {formatFechaDMY(fechaFiltro)} ({listaRetiros.length})
                            </div>
                            <div style={{ fontSize: 11.5, color: '#064e3b' }}>
                              Reservas del día anterior o eventos concluidos: Mobiliario que debe recogerse y regresar a bodega.
                            </div>
                          </div>
                        </div>
                        <span style={{
                          background: '#059669',
                          color: '#ffffff',
                          fontWeight: 800,
                          fontSize: 12,
                          padding: '4px 10px',
                          borderRadius: 999
                        }}>
                          {listaRetiros.length} {listaRetiros.length === 1 ? 'retiro' : 'retiros'}
                        </span>
                      </div>

                      {listaRetiros.length === 0 ? (
                        <div style={{
                          padding: '1.5rem',
                          background: '#ffffff',
                          borderRadius: 12,
                          border: '1px dashed #cbd5e1',
                          textAlign: 'center',
                          color: '#64748b',
                          fontSize: 13
                        }}>
                          No hay retiros programados para esta fecha.
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                          {listaRetiros.map((r, idx) => renderTarjeta(r, idx))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}

      {/* ── MODAL 1: GESTIONAR REPARTIDORES (CREAR Y EDITAR CON USUARIO Y CONTRASEÑA) ── */}
      {modalRepartidores && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.75)',
          backdropFilter: 'blur(3px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '1rem'
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: 16,
            width: '100%',
            maxWidth: 580,
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)',
            overflow: 'hidden'
          }}>
            <div style={{ padding: '1.25rem 1.5rem', background: '#1e1b4b', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>👤 Gestión de Repartidores / Despachadores</h3>
                <p style={{ margin: '2px 0 0 0', fontSize: 12, color: '#c7d2fe' }}>
                  Crea despachadores solo con usuario y contraseña (sin requerir correo electrónico).
                </p>
              </div>
              <button
                onClick={() => setModalRepartidores(false)}
                style={{ background: 'transparent', border: 'none', color: '#ffffff', fontSize: 18, cursor: 'pointer', fontWeight: 800 }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: '1.25rem 1.5rem', overflowY: 'auto', flex: 1 }}>
              {/* Formulario */}
              <form onSubmit={guardarRepartidor} style={{ background: '#f8fafc', padding: '1rem', borderRadius: 12, border: '1px solid #e2e8f0', marginBottom: '1.25rem' }}>
                <h4 style={{ margin: '0 0 10px 0', fontSize: 13, fontWeight: 800, color: '#1e1b4b' }}>
                  {formRepartidor.id ? '✏️ Editar Repartidor' : '➕ Crear Nuevo Repartidor'}
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                      Nombre de Usuario (Login):
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. juan, carlos2"
                      value={formRepartidor.usuario || formRepartidor.nombre}
                      onChange={e => setFormRepartidor({ ...formRepartidor, usuario: e.target.value, nombre: e.target.value })}
                      required
                      style={{ width: '100%', padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 12.5, boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                      {formRepartidor.id ? 'Nueva Contraseña (opcional):' : 'Contraseña de Acceso:'}
                    </label>
                    <input
                      type="password"
                      placeholder="Mínimo 6 caracteres"
                      value={formRepartidor.password}
                      onChange={e => setFormRepartidor({ ...formRepartidor, password: e.target.value })}
                      required={!formRepartidor.id}
                      style={{ width: '100%', padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 12.5, boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                      Teléfono Móvil (WhatsApp):
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. 6123-4567"
                      value={formRepartidor.telefono}
                      onChange={e => setFormRepartidor({ ...formRepartidor, telefono: e.target.value })}
                      style={{ width: '100%', padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 12.5, boxSizing: 'border-box' }}
                    />
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: isMobile ? 0 : 20 }}>
                    <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={formRepartidor.activo}
                        onChange={e => setFormRepartidor({ ...formRepartidor, activo: e.target.checked })}
                      />
                      Usuario Activo (Puede iniciar sesión)
                    </label>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
                  {formRepartidor.id && (
                    <button
                      type="button"
                      onClick={() => setFormRepartidor({ id: null, nombre: '', usuario: '', password: '', telefono: '', activo: true })}
                      style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                    >
                      Cancelar Edición
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={guardandoRepartidor}
                    style={{ padding: '7px 16px', borderRadius: 8, border: 'none', background: '#4f46e5', color: '#fff', fontSize: 12, fontWeight: 800, cursor: 'pointer' }}
                  >
                    {guardandoRepartidor ? 'Guardando...' : formRepartidor.id ? 'Guardar Cambios' : 'Crear Repartidor'}
                  </button>
                </div>
              </form>

              {/* Lista de repartidores existentes */}
              <div style={{ fontSize: 12, fontWeight: 800, color: '#475569', marginBottom: 8 }}>
                Repartidores Registrados ({repartidores.length}):
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {repartidores.map(rep => (
                  <div
                    key={rep.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: '#fff',
                      border: '1px solid #e2e8f0'
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 13, color: '#0f172a' }}>
                        {rep.nombre} {rep.usuario ? `(@${rep.usuario})` : ''}
                      </div>
                      <div style={{ fontSize: 11, color: '#64748b' }}>
                        {rep.telefono ? `📞 ${rep.telefono}` : 'Sin teléfono'} • Rol: <strong>{rep.rol}</strong> • {rep.activo ? '🟢 Activo' : '🔴 Inactivo'}
                      </div>
                    </div>
                    <button
                      onClick={() => setFormRepartidor({
                        id: rep.id,
                        nombre: rep.nombre || '',
                        usuario: rep.usuario || rep.nombre || '',
                        password: '',
                        telefono: rep.telefono || '',
                        activo: rep.activo !== false
                      })}
                      style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#f8fafc', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}
                    >
                      ✏️ Modificar
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ padding: '10px 1.5rem', background: '#f8fafc', borderTop: '1px solid #e2e8f0', textAlign: 'right' }}>
              <button
                type="button"
                onClick={() => setModalRepartidores(false)}
                style={{ padding: '7px 16px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL 2: REPORTE DETALLADO DE PÉRDIDAS Y FALTANTES ── */}
      {modalPerdidas && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.75)',
          backdropFilter: 'blur(3px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '1rem'
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: 16,
            width: '100%',
            maxWidth: 640,
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)',
            overflow: 'hidden'
          }}>
            <div style={{ padding: '1.25rem 1.5rem', background: '#991b1b', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>⚠️ Reporte de Pérdidas y Mobiliario Faltante</h3>
                <p style={{ margin: '2px 0 0 0', fontSize: 12, color: '#fecaca' }}>
                  Registro de artículos que no fueron devueltos o detectados en Carga, Entrega o Retiro.
                </p>
              </div>
              <button
                onClick={() => setModalPerdidas(false)}
                style={{ background: 'transparent', border: 'none', color: '#ffffff', fontSize: 18, cursor: 'pointer', fontWeight: 800 }}
              >
                ✕
              </button>
            </div>

            {/* Barra superior de acciones dentro del modal */}
            <div style={{
              padding: '12px 1.5rem',
              background: '#f8fafc',
              borderBottom: '1px solid #e2e8f0',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10
            }}>
              <div style={{ fontSize: 12, color: '#475569' }}>
                <span style={{ fontWeight: 800, color: listaPerdidas.filter(p => !p.resuelto).length > 0 ? '#dc2626' : '#166534' }}>
                  {listaPerdidas.filter(p => !p.resuelto).length}
                </span> alertas pendientes de resolución ({listaPerdidas.filter(p => p.resuelto).length} resueltas)
              </div>
              {listaPerdidas.some(p => !p.resuelto) && (
                <button
                  type="button"
                  onClick={limpiarTodasLasAlertas}
                  style={{
                    background: '#dc2626',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: 8,
                    padding: '7px 14px',
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    boxShadow: '0 2px 5px rgba(220, 38, 38, 0.25)'
                  }}
                  title="Marcar todas las alertas pendientes como resueltas y limpiar el punto rojo"
                >
                  🧹 Restablecer / Limpiar Todas las Alertas
                </button>
              )}
            </div>

            <div style={{ padding: '1.25rem 1.5rem', overflowY: 'auto', flex: 1 }}>
              {cargandoPerdidas ? (
                <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>Cargando reporte de pérdidas...</div>
              ) : listaPerdidas.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '3rem 1rem', background: '#f0fdf4', borderRadius: 12, border: '1px solid #bbf7d0' }}>
                  <div style={{ fontSize: 32, marginBottom: 8 }}>🎉✅</div>
                  <h4 style={{ margin: '0 0 4px 0', color: '#166534', fontSize: 15 }}>No hay pérdidas de mobiliario registradas</h4>
                  <p style={{ margin: 0, color: '#15803d', fontSize: 12 }}>
                    Todos los procesos confirmados se han devuelto al 100% completos.
                  </p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {listaPerdidas.map((item, idx) => {
                    const estaResuelto = !!item.resuelto;
                    return (
                      <div
                        key={item.historial_id || idx}
                        style={{
                          background: estaResuelto ? '#f0fdf4' : '#fff',
                          border: estaResuelto ? '1.5px solid #86efac' : '1.5px solid #fca5a5',
                          borderRadius: 12,
                          padding: '12px 14px',
                          boxShadow: estaResuelto ? 'none' : '0 2px 5px rgba(185, 28, 28, 0.05)'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span style={{ fontWeight: 800, fontSize: 14, color: '#0f172a' }}>
                                {item.nombre_cliente} {item.alias_cliente ? `(${item.alias_cliente})` : ''}
                              </span>
                              {estaResuelto ? (
                                <span style={{ fontSize: 11, color: '#166534', fontWeight: 800, background: '#dcfce7', padding: '2px 8px', borderRadius: 999 }}>
                                  ✓ Resuelto {item.resuelto_por ? `por ${item.resuelto_por}` : ''}
                                </span>
                              ) : (
                                <span style={{ fontSize: 11, color: '#b91c1c', fontWeight: 800, background: '#fee2e2', padding: '2px 8px', borderRadius: 999 }}>
                                  🚨 Alerta Activa
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                              Reserva #{item.reserva_id?.slice(0, 8).toUpperCase()} • 📍 {item.provincia || 'Panamá'}
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{
                              fontSize: 11,
                              color: estaResuelto ? '#15803d' : '#b91c1c',
                              fontWeight: 800,
                              background: estaResuelto ? '#dcfce7' : '#fee2e2',
                              padding: '3px 8px',
                              borderRadius: 6,
                              textTransform: 'uppercase'
                            }}>
                              Etapa: {item.tipo_proceso || 'Retiro'}
                            </span>

                            {!estaResuelto ? (
                              <button
                                type="button"
                                onClick={() => resolverAlerta(item.historial_id, true)}
                                style={{
                                  background: '#15803d',
                                  color: '#fff',
                                  border: 'none',
                                  padding: '5px 12px',
                                  borderRadius: 7,
                                  fontSize: 11,
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                  boxShadow: '0 1px 3px rgba(21, 128, 61, 0.2)'
                                }}
                              >
                                ✓ Marcar Resuelto
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => resolverAlerta(item.historial_id, false)}
                                style={{
                                  background: '#ffffff',
                                  color: '#64748b',
                                  border: '1px solid #cbd5e1',
                                  padding: '4px 10px',
                                  borderRadius: 7,
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  cursor: 'pointer'
                                }}
                              >
                                Reabrir
                              </button>
                            )}
                          </div>
                        </div>

                        <div style={{
                          background: estaResuelto ? '#ffffff' : '#fef2f2',
                          padding: '8px 10px',
                          borderRadius: 8,
                          marginBottom: 6,
                          border: estaResuelto ? '1px solid #bbf7d0' : 'none'
                        }}>
                          <div style={{ fontSize: 11, fontWeight: 800, color: estaResuelto ? '#166534' : '#b91c1c', marginBottom: 3 }}>
                            Artículos Faltantes:
                          </div>
                          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: estaResuelto ? '#166534' : '#991b1b' }}>
                            {(item.faltantes || []).map((f, fIdx) => (
                              <li key={fIdx}>
                                <strong>{f.nombre}</strong>: faltaron <strong>{f.faltante || f.cantidad_esperada}</strong> unidades
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#475569', background: estaResuelto ? '#e2e8f0' : '#f8fafc', padding: '6px 10px', borderRadius: 6 }}>
                          <div>👤 <strong>Registrado por:</strong> {item.usuario_nombre || item.retirado_por || 'Usuario'}</div>
                          <div>📅 {new Date(item.fecha_hora).toLocaleString('es-PA')}</div>
                        </div>

                        {item.observaciones && (
                          <div style={{ fontSize: 11.5, color: '#475569', marginTop: 4, fontStyle: 'italic' }}>
                            Nota: "{item.observaciones}"
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div style={{ padding: '10px 1.5rem', background: '#f8fafc', borderTop: '1px solid #e2e8f0', textAlign: 'right' }}>
              <button
                type="button"
                onClick={() => setModalPerdidas(false)}
                style={{ padding: '7px 16px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
