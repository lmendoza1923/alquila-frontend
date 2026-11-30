import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { useConfig } from '../context/ConfigContext';
import api from '../api';
import toast from 'react-hot-toast';

// Helper para formatear fechas YYYY-MM-DD
const formatYYYYMMDD = (d) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export default function DespachoApp() {
  const { user, logout } = useAuth();
  const { config } = useConfig();

  // Estados de datos
  const [entregas, setEntregas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fechaFiltro, setFechaFiltro] = useState(formatYYYYMMDD(new Date()));
  const [tabFiltro, setTabFiltro] = useState('todas'); // 'todas' | 'pendientes' | 'cargadas' | 'entregadas' | 'retiradas'
  const [repartidoresList, setRepartidoresList] = useState([]);
  const [repartidorSeleccionado, setRepartidorSeleccionado] = useState('todos');

  // Estados de Modal / Checklist
  const [modalChecklist, setModalChecklist] = useState(null); // { reserva, tipo_proceso }
  const [itemsChecklist, setItemsChecklist] = useState([]);
  const [observaciones, setObservaciones] = useState('');
  const [enviandoPaso, setEnviandoPaso] = useState(false);
  const [intentosConfirmarRetiro, setIntentosConfirmarRetiro] = useState(0);

  // Modal de Historial
  const [modalHistorial, setModalHistorial] = useState(null);

  const esAdmin = user?.rol === 'admin';

  // Cargar lista de repartidores si es admin
  useEffect(() => {
    if (esAdmin) {
      api.get('/despacho/repartidores')
        .then(res => setRepartidoresList(res.data || []))
        .catch(err => console.error('Error al cargar repartidores:', err));
    }
  }, [esAdmin]);

  // Cargar entregas según fecha y filtros
  const cargarEntregas = useCallback(async () => {
    try {
      setLoading(true);
      const params = { fecha: fechaFiltro };
      if (esAdmin && repartidorSeleccionado !== 'todos') {
        params.repartidor_id = repartidorSeleccionado;
      }
      const res = await api.get('/despacho/entregas', { params });
      setEntregas(res.data || []);
    } catch (err) {
      console.error('Error al cargar entregas:', err);
      toast.error('Error al cargar la lista de entregas');
    } finally {
      setLoading(false);
    }
  }, [fechaFiltro, esAdmin, repartidorSeleccionado]);

  useEffect(() => {
    cargarEntregas();
  }, [cargarEntregas]);

  // Detectar si un ítem es servicio adicional
  const esServicio = (nombre) => {
    const keywords = [
      'servicio', 'transporte', 'flete', 'montaje', 'armado', 'instalacio', 
      'envio', 'envío', 'cargo', 'adicional', 'limpieza', 'deposito', 
      'depósito', 'garantia', 'garantía', 'decorac', 'viatico', 'viático'
    ];
    const n = (nombre || '').toLowerCase();
    return keywords.some(k => n.includes(k));
  };

  // Desglosar los items de una reserva para armar el checklist:
  // 1. Mobiliario ordenado alfabéticamente
  // 2. Servicios adicionales colocados al final
  const prepararChecklistReserva = (reserva, tipoProceso) => {
    const rawItems = reserva.items || [];
    const rawList = [];

    rawItems.forEach((it, index) => {
      // Si tiene componentes de combo desglosados
      if (it.componentes && it.componentes.length > 0) {
        // Ordenar componentes del combo alfabéticamente
        const sortedComps = [...it.componentes].sort((a, b) =>
          (a.nombre || a.mueble_nombre || '').localeCompare(b.nombre || b.mueble_nombre || '', 'es', { sensitivity: 'base' })
        );

        sortedComps.forEach((comp, cIdx) => {
          const nombreComp = comp.nombre || comp.mueble_nombre || 'Artículo de combo';
          rawList.push({
            id: `comp-${it.combo_id}-${comp.mueble_id}-${cIdx}`,
            mueble_id: comp.mueble_id,
            combo_id: it.combo_id,
            combo_nombre: it.nombre || it.mueble,
            nombre: nombreComp,
            cantidad: (parseInt(comp.cantidad, 10) || 1) * (parseInt(it.cantidad, 10) || 1),
            verificado: false,
            es_servicio: esServicio(nombreComp)
          });
        });
      } else {
        const nombreItem = it.nombre || it.mueble || 'Artículo';
        rawList.push({
          id: `item-${it.mueble_id || index}-${index}`,
          mueble_id: it.mueble_id,
          combo_id: it.combo_id,
          combo_nombre: null,
          nombre: nombreItem,
          cantidad: parseInt(it.cantidad, 10) || 1,
          verificado: false,
          es_servicio: esServicio(nombreItem)
        });
      }
    });

    // Separar mobiliario y servicios
    const mobiliario = rawList.filter(item => !item.es_servicio);
    const servicios = rawList.filter(item => item.es_servicio);

    // Ordenar mobiliario alfabéticamente
    mobiliario.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }));

    // Ordenar servicios alfabéticamente
    servicios.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }));

    // Mobiliario primero en orden alfabético, servicios al final
    return [...mobiliario, ...servicios];
  };

  // Abrir modal de checklist
  const abrirPasoChecklist = async (reserva, tipoProceso) => {
    const list = prepararChecklistReserva(reserva, tipoProceso);
    setItemsChecklist(list);
    setObservaciones('');
    setIntentosConfirmarRetiro(0);
    setModalChecklist({ reserva, tipo_proceso: tipoProceso });

    // Refrescar historial en segundo plano para asegurar que se vean observaciones recientes
    try {
      const res = await api.get(`/despacho/reserva/${reserva.id}`);
      if (res.data) {
        setModalChecklist(prev => prev && prev.reserva?.id === reserva.id ? { ...prev, reserva: res.data } : prev);
      }
    } catch (e) {
      // Ignorar si falla la sincronización en segundo plano
    }
  };

  // Alternar un ítem del checklist
  const toggleCheckItem = (id) => {
    setItemsChecklist(prev => prev.map(it => 
      it.id === id ? { ...it, verificado: !it.verificado } : it
    ));
  };

  // Marcar todos o desmarcar todos
  const marcarTodos = (val) => {
    setItemsChecklist(prev => prev.map(it => ({ ...it, verificado: val })));
  };

  // Confirmar el paso con validación estricta
  const confirmarPaso = async () => {
    if (!modalChecklist) return;
    const { reserva, tipo_proceso } = modalChecklist;

    // Validación estricta para CARGA y ENTREGA
    const sinGancho = itemsChecklist.filter(it => !it.verificado);

    if (tipo_proceso === 'carga' || tipo_proceso === 'entrega') {
      if (sinGancho.length > 0) {
        const nombresFaltantes = sinGancho.map(it => `• ${it.nombre} (${it.cantidad})`).join('\n');
        alert(`⚠️ ATENCIÓN: No puedes confirmar la ${tipo_proceso.toUpperCase()}.\n\nFalta ponerle gancho a los siguientes artículos:\n\n${nombresFaltantes}\n\nPor favor verifica cada artículo antes de confirmar.`);
        toast.error(`Faltan ${sinGancho.length} artículos por verificar con gancho`);
        return;
      }
    }

    // Para RETIRO: Si faltan piezas por devolver, llevar conteo de advertencias
    let faltantesList = [];
    if (tipo_proceso === 'retiro' && sinGancho.length > 0) {
      if (intentosConfirmarRetiro === 0) {
        // PRIMER INTENTO: Solo advertir y volver al checklist sin terminar la confirmación
        const nombresFaltantes = sinGancho.map(it => `• ${it.nombre} (${it.cantidad})`).join('\n');
        alert(
          `⚠️ ADVERTENCIA DE RETIRO:\n\nSe detectaron ${sinGancho.length} artículos sin gancho:\n\n${nombresFaltantes}\n\n` +
          `Por favor verifica si el mobiliario realmente falta o si olvidaste marcarlo en el checklist.\n\n` +
          `Al presionar Aceptar volverás a la pantalla del checklist para revisar.\n\n` +
          `Si después de verificar confirmas que el mobiliario en efecto NO está, presiona nuevamente el botón de 'Confirmar Retiro' para registrarlo.`
        );
        setIntentosConfirmarRetiro(1);
        toast('⚠️ Revisa el checklist. Si el mobiliario realmente no está, vuelve a presionar Confirmar.', {
          icon: '⚠️',
          duration: 6000
        });
        return; // Volver a la pantalla del checklist y NO terminar la confirmación
      }

      // SEGUNDO INTENTO: Ya se le dio la advertencia previa. Si vuelve a presionar, es porque revisó y en efecto no está
      faltantesList = sinGancho.map(it => ({
        id: it.id,
        nombre: it.nombre,
        cantidad_esperada: it.cantidad,
        cantidad_recibida: 0,
        faltante: it.cantidad
      }));
    }

    try {
      setEnviandoPaso(true);
      await api.post(`/despacho/reserva/${reserva.id}/paso`, {
        tipo_proceso,
        checklist: itemsChecklist,
        observaciones,
        faltantes: faltantesList
      });

      toast.success(`✅ Paso de ${tipo_proceso.toUpperCase()} registrado exitosamente`);
      setModalChecklist(null);
      setIntentosConfirmarRetiro(0);
      cargarEntregas();
    } catch (err) {
      console.error('Error al guardar paso:', err);
      toast.error(err.response?.data?.error || 'Error al registrar el proceso');
    } finally {
      setEnviandoPaso(false);
    }
  };

  // Prioridad numérica de etapa para el ciclo dinámico del repartidor:
  // 1. Carga (pendiente) -> 2. Entrega (cargado) -> 3. Retiro (entregado) -> 4. Finalizado (retirado)
  const getPrioridadEtapa = (estado) => {
    switch (estado) {
      case 'pendiente': return 1;
      case 'cargado': return 2;
      case 'entregado': return 3;
      case 'retirado':
      case 'retirado_con_faltantes':
      default:
        return 4;
    }
  };

  // Estilo visual sincronizado con el botón de la etapa activa
  const getEstiloEtapa = (estado) => {
    switch (estado) {
      case 'cargado':
        return {
          etapaNumero: 2,
          etapaNombre: 'Entrega',
          colorPrimario: '#0284c7',
          borderColor: '#0284c7',
          borderWidth: '2.5px',
          boxShadow: '0 4px 14px rgba(2, 132, 199, 0.16)',
          badgeLabel: '🚚 Por Entregar',
          badgeBg: '#e0f2fe',
          badgeColor: '#0369a1',
          badgeBorder: '#bae6fd'
        };
      case 'entregado':
        return {
          etapaNumero: 3,
          etapaNombre: 'Retiro',
          colorPrimario: '#10b981',
          borderColor: '#10b981',
          borderWidth: '2.5px',
          boxShadow: '0 4px 14px rgba(16, 185, 129, 0.16)',
          badgeLabel: '🔄 Por Retirar',
          badgeBg: '#dcfce7',
          badgeColor: '#15803d',
          badgeBorder: '#bbf7d0'
        };
      case 'retirado':
        return {
          etapaNumero: 4,
          etapaNombre: 'Finalizado',
          colorPrimario: '#64748b',
          borderColor: '#cbd5e1',
          borderWidth: '1.5px',
          boxShadow: '0 2px 6px rgba(0,0,0,0.03)',
          badgeLabel: '✅ Retirado Completo',
          badgeBg: '#f1f5f9',
          badgeColor: '#334155',
          badgeBorder: '#cbd5e1'
        };
      case 'retirado_con_faltantes':
        return {
          etapaNumero: 4,
          etapaNombre: 'Faltantes',
          colorPrimario: '#ef4444',
          borderColor: '#fca5a5',
          borderWidth: '2px',
          boxShadow: '0 2px 6px rgba(239, 68, 68, 0.08)',
          badgeLabel: '⚠️ Con Faltantes',
          badgeBg: '#fee2e2',
          badgeColor: '#b91c1c',
          badgeBorder: '#fecaca'
        };
      case 'pendiente':
      default:
        return {
          etapaNumero: 1,
          etapaNombre: 'Carga',
          colorPrimario: '#f59e0b',
          borderColor: '#f59e0b',
          borderWidth: '2.5px',
          boxShadow: '0 4px 14px rgba(245, 158, 11, 0.16)',
          badgeLabel: '📦 Por Cargar',
          badgeBg: '#fef3c7',
          badgeColor: '#b45309',
          badgeBorder: '#fde68a'
        };
    }
  };

  // Filtrado de reservas según pestaña y ordenamiento dinámico por ciclo de etapa y hora
  const reservasFiltradas = useMemo(() => {
    const list = entregas.filter(r => {
      const estado = r.estado_despacho || 'pendiente';
      if (tabFiltro === 'todas') return true;
      if (tabFiltro === 'pendientes') return estado === 'pendiente';
      if (tabFiltro === 'cargadas') return estado === 'cargado';
      if (tabFiltro === 'entregadas') return estado === 'entregado';
      if (tabFiltro === 'retiradas') return estado === 'retirado' || estado === 'retirado_con_faltantes';
      return true;
    });

    list.sort((a, b) => {
      const prioA = getPrioridadEtapa(a.estado_despacho || 'pendiente');
      const prioB = getPrioridadEtapa(b.estado_despacho || 'pendiente');
      if (prioA !== prioB) {
        return prioA - prioB;
      }
      // Dentro de la misma etapa, ordenar por hora programada
      const horaA = prioA === 3 ? (a.hora_retiro || a.hora_entrega || '') : (a.hora_entrega || '');
      const horaB = prioB === 3 ? (b.hora_retiro || b.hora_entrega || '') : (b.hora_entrega || '');
      if (horaA && horaB) {
        return horaA.localeCompare(horaB);
      }
      if (horaA) return -1;
      if (horaB) return 1;
      return 0;
    });

    return list;
  }, [entregas, tabFiltro]);

  // Contadores por estado
  const contadores = useMemo(() => {
    const c = { todas: entregas.length, pendientes: 0, cargadas: 0, entregadas: 0, retiradas: 0 };
    entregas.forEach(r => {
      const e = r.estado_despacho || 'pendiente';
      if (e === 'pendiente') c.pendientes++;
      else if (e === 'cargado') c.cargadas++;
      else if (e === 'entregado') c.entregadas++;
      else if (e === 'retirado' || e === 'retirado_con_faltantes') c.retiradas++;
    });
    return c;
  }, [entregas]);

  // Colores e insignias de estado
  const getBadgeEstado = (estado) => {
    switch (estado) {
      case 'cargado':
        return { label: '📦 Cargado en Bodega', bg: '#fef3c7', color: '#b45309', border: '#fde68a' };
      case 'entregado':
        return { label: '🚚 Entregado al Cliente', bg: '#e0f2fe', color: '#0369a1', border: '#bae6fd' };
      case 'retirado':
        return { label: '✅ Retirado Completo', bg: '#dcfce7', color: '#15803d', border: '#bbf7d0' };
      case 'retirado_con_faltantes':
        return { label: '⚠️ Retirado con Faltantes', bg: '#fee2e2', color: '#b91c1c', border: '#fecaca' };
      case 'pendiente':
      default:
        return { label: '⏳ Pendiente de Carga', bg: '#f1f5f9', color: '#475569', border: '#cbd5e1' };
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      background: '#f8fafc',
      paddingBottom: '3rem',
      fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    }}>
      {/* Contenedor central responsivo (tipo móvil en pantallas grandes) */}
      <div style={{
        maxWidth: 600,
        margin: '0 auto',
        background: '#ffffff',
        minHeight: '100vh',
        boxShadow: '0 0 20px rgba(0,0,0,0.06)',
        display: 'flex',
        flexDirection: 'column'
      }}>
        
        {/* Header Superior App */}
        <header style={{
          background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
          color: '#ffffff',
          padding: '1.25rem 1rem 1rem 1rem',
          position: 'sticky',
          top: 0,
          zIndex: 30,
          boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <div>
              <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#94a3b8', fontWeight: 700 }}>
                {config?.nombre_empresa || 'Alquila tu Party'} • App Despachos
              </div>
              <h1 style={{ margin: '2px 0 0 0', fontSize: '1.35rem', fontWeight: 800, letterSpacing: '-0.02em', color: '#f8fafc' }}>
                🚚 Entregas & Retiros
              </h1>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {esAdmin && (
                <a
                  href="/admin?tab=entregas"
                  style={{
                    background: 'rgba(255,255,255,0.15)',
                    color: '#ffffff',
                    padding: '6px 10px',
                    borderRadius: 8,
                    fontSize: 11,
                    textDecoration: 'none',
                    fontWeight: 600
                  }}
                >
                  ⚙️ Admin
                </a>
              )}
              <button
                onClick={logout}
                style={{
                  background: 'rgba(239, 68, 68, 0.2)',
                  color: '#fca5a5',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  padding: '6px 10px',
                  borderRadius: 8,
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Salir
              </button>
            </div>
          </div>

          {/* Badge Usuario Conectado */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(255,255,255,0.08)', padding: '6px 12px', borderRadius: 8, fontSize: 12 }}>
            <span style={{ color: '#cbd5e1' }}>
              👤 <strong>{user?.nombre}</strong> ({user?.rol === 'admin' ? 'Administrador' : 'Repartidor'})
            </span>
            <span style={{ color: '#38bdf8', fontWeight: 700 }}>
              {reservasFiltradas.length} {reservasFiltradas.length === 1 ? 'reserva' : 'reservas'}
            </span>
          </div>

          {/* Selector de Fecha (solo para Admin; para Repartidor se fija exclusivamente en HOY) */}
          {!esAdmin ? (
            <div style={{
              marginTop: 10,
              background: 'rgba(255,255,255,0.12)',
              borderRadius: 8,
              padding: '8px 12px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 12.5,
              fontWeight: 700,
              color: '#ffffff',
              border: '1px solid rgba(255,255,255,0.18)'
            }}>
              <span>📅 Despachos de Hoy:</span>
              <span style={{ color: '#38bdf8' }}>
                {new Date().toLocaleDateString('es-PA', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
              </span>
            </div>
          ) : (
            <div style={{ marginTop: 10, display: 'flex', gap: 6, alignItems: 'center' }}>
              <button
                onClick={() => {
                  const hoy = formatYYYYMMDD(new Date());
                  setFechaFiltro(hoy);
                }}
                style={{
                  padding: '6px 10px',
                  borderRadius: 6,
                  border: 'none',
                  background: fechaFiltro === formatYYYYMMDD(new Date()) ? '#0284c7' : 'rgba(255,255,255,0.12)',
                  color: '#fff',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                📅 Hoy
              </button>
              <button
                onClick={() => {
                  const manana = new Date();
                  manana.setDate(manana.getDate() + 1);
                  setFechaFiltro(formatYYYYMMDD(manana));
                }}
                style={{
                  padding: '6px 10px',
                  borderRadius: 6,
                  border: 'none',
                  background: (() => {
                    const m = new Date();
                    m.setDate(m.getDate() + 1);
                    return fechaFiltro === formatYYYYMMDD(m) ? '#0284c7' : 'rgba(255,255,255,0.12)';
                  })(),
                  color: '#fff',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                Mañana
              </button>
              <input
                type="date"
                value={fechaFiltro}
                onChange={(e) => setFechaFiltro(e.target.value)}
                style={{
                  flex: 1,
                  padding: '5px 8px',
                  borderRadius: 6,
                  border: '1px solid rgba(255,255,255,0.2)',
                  background: 'rgba(255,255,255,0.1)',
                  color: '#ffffff',
                  fontSize: 12,
                  fontWeight: 600
                }}
              />
            </div>
          )}

          {/* Filtro por Repartidor (solo visible para admin) */}
          {esAdmin && (
            <div style={{ marginTop: 8 }}>
              <select
                value={repartidorSeleccionado}
                onChange={e => setRepartidorSeleccionado(e.target.value)}
                style={{
                  width: '100%',
                  padding: '6px 10px',
                  borderRadius: 6,
                  border: '1px solid rgba(255,255,255,0.2)',
                  background: '#0f172a',
                  color: '#ffffff',
                  fontSize: 12,
                  fontWeight: 600
                }}
              >
                <option value="todos">👥 Ver entregas de todos los repartidores</option>
                {repartidoresList.map(rep => (
                  <option key={rep.id} value={rep.id}>
                    Repartidor: {rep.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}
        </header>

        {/* Pestañas de Filtro Rápido */}
        <div style={{
          display: 'flex',
          overflowX: 'auto',
          background: '#f1f5f9',
          borderBottom: '1px solid #e2e8f0',
          padding: '6px 8px',
          gap: 6
        }}>
          {[
            { id: 'todas', label: `Todas (${contadores.todas})` },
            { id: 'pendientes', label: `Pendientes (${contadores.pendientes})` },
            { id: 'cargadas', label: `Cargadas (${contadores.cargadas})` },
            { id: 'entregadas', label: `Entregadas (${contadores.entregadas})` },
            { id: 'retiradas', label: `Retiradas (${contadores.retiradas})` },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setTabFiltro(tab.id)}
              style={{
                padding: '6px 12px',
                borderRadius: 20,
                border: 'none',
                background: tabFiltro === tab.id ? '#0284c7' : '#ffffff',
                color: tabFiltro === tab.id ? '#ffffff' : '#475569',
                fontSize: 12,
                fontWeight: 700,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
                boxShadow: tabFiltro === tab.id ? '0 2px 4px rgba(2,132,199,0.3)' : '0 1px 2px rgba(0,0,0,0.05)'
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Barra de Progreso del Turno del Chofer */}
        <div style={{
          margin: '10px 14px 4px 14px',
          padding: '10px 12px',
          background: '#ffffff',
          borderRadius: 14,
          border: '1.5px solid #e2e8f0',
          boxShadow: '0 2px 5px rgba(0,0,0,0.03)',
          display: 'flex',
          justifyContent: 'space-around',
          alignItems: 'center',
          fontSize: 12
        }}>
          <div style={{ textAlign: 'center', color: contadores.pendientes > 0 ? '#d97706' : '#64748b', fontWeight: contadores.pendientes > 0 ? 800 : 600 }}>
            <div style={{ fontSize: 16 }}>📦 {contadores.pendientes}</div>
            <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.03em' }}>Por Cargar</div>
          </div>
          <div style={{ width: 1, height: 26, background: '#e2e8f0' }} />
          <div style={{ textAlign: 'center', color: contadores.cargadas > 0 ? '#0284c7' : '#64748b', fontWeight: contadores.cargadas > 0 ? 800 : 600 }}>
            <div style={{ fontSize: 16 }}>🚚 {contadores.cargadas}</div>
            <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.03em' }}>Por Entregar</div>
          </div>
          <div style={{ width: 1, height: 26, background: '#e2e8f0' }} />
          <div style={{ textAlign: 'center', color: contadores.entregadas > 0 ? '#10b981' : '#64748b', fontWeight: contadores.entregadas > 0 ? 800 : 600 }}>
            <div style={{ fontSize: 16 }}>🔄 {contadores.entregadas}</div>
            <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.03em' }}>Por Retirar</div>
          </div>
          <div style={{ width: 1, height: 26, background: '#e2e8f0' }} />
          <div style={{ textAlign: 'center', color: contadores.retiradas > 0 ? '#166534' : '#64748b', fontWeight: contadores.retiradas > 0 ? 800 : 600 }}>
            <div style={{ fontSize: 16 }}>✅ {contadores.retiradas}</div>
            <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.03em' }}>Finalizadas</div>
          </div>
        </div>

        {/* Lista de Reservas para Despacho */}
        <main style={{ padding: '10px 14px', flex: 1 }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '3rem 1rem', color: '#64748b' }}>
              <div style={{ fontSize: 24, marginBottom: 8 }}>🔄</div>
              <p style={{ margin: 0, fontWeight: 600 }}>Cargando reservas asignadas...</p>
            </div>
          ) : reservasFiltradas.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '3rem 1.5rem', background: '#f8fafc', borderRadius: 16, border: '1px dashed #cbd5e1', marginTop: '1rem' }}>
              <div style={{ fontSize: 36, marginBottom: 10 }}>🚚✨</div>
              <h3 style={{ margin: '0 0 6px 0', fontSize: '1.1rem', color: '#334155' }}>
                No hay entregas para esta selección
              </h3>
              <p style={{ margin: 0, color: '#64748b', fontSize: 13 }}>
                {fechaFiltro ? `No se encontraron despachos asignados para el ${fechaFiltro}.` : 'No hay reservas activas en este estado.'}
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {reservasFiltradas.map((r, idx) => {
                const estado = r.estado_despacho || 'pendiente';
                const estilo = getEstiloEtapa(estado);
                const itemsCount = (r.items || []).reduce((acc, it) => acc + (parseInt(it.cantidad, 10) || 1), 0);
                const telLimpio = (r.telefono_cliente || '').replace(/\D/g, '');

                return (
                  <div
                    key={r.id}
                    style={{
                      background: '#ffffff',
                      border: `${estilo.borderWidth} solid ${estilo.borderColor}`,
                      borderRadius: 16,
                      boxShadow: estilo.boxShadow,
                      padding: '14px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                      position: 'relative',
                      transition: 'border-color 0.25s ease, box-shadow 0.25s ease'
                    }}
                  >
                    {/* Encabezado de la Tarjeta */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span style={{
                            fontSize: 11,
                            fontWeight: 800,
                            background: estilo.colorPrimario,
                            color: '#ffffff',
                            padding: '2px 8px',
                            borderRadius: 6
                          }}>
                            #{idx + 1}
                          </span>
                          <span style={{ fontSize: 11, fontWeight: 700, color: '#64748b' }}>
                            {r.id.slice(0, 8).toUpperCase()}
                          </span>
                          <span style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: 10,
                            background: (r.provincia || '').toLowerCase().includes('oeste') ? '#fef3c7' : '#e0e7ff',
                            color: (r.provincia || '').toLowerCase().includes('oeste') ? '#b45309' : '#3730a3'
                          }}>
                            📍 {r.provincia || 'Panamá'}
                          </span>
                        </div>
                        <h2 style={{ margin: '3px 0 0 0', fontSize: '1.05rem', fontWeight: 800, color: '#1e293b' }}>
                          {r.nombre_cliente} {r.alias_cliente ? `(${r.alias_cliente})` : ''}
                        </h2>
                        {r.hora_entrega && (
                          <div style={{
                            marginTop: 4,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            background: '#eff6ff',
                            color: '#1d4ed8',
                            border: '1px solid #bfdbfe',
                            borderRadius: 6,
                            padding: '2px 7px',
                            fontSize: 11.5,
                            fontWeight: 800
                          }}>
                            <span>⏰ Entrega:</span>
                            <span>{r.hora_entrega}</span>
                          </div>
                        )}
                      </div>

                      {/* Badge de Estado del Despacho con color de etapa */}
                      <span style={{
                        padding: '4px 10px',
                        borderRadius: 8,
                        fontSize: 11,
                        fontWeight: 800,
                        background: estilo.badgeBg,
                        color: estilo.badgeColor,
                        border: `1px solid ${estilo.badgeBorder}`,
                        whiteSpace: 'nowrap',
                        boxShadow: '0 2px 4px rgba(0,0,0,0.06)'
                      }}>
                        {estilo.badgeLabel}
                      </span>
                    </div>

                    {/* Dirección y Ubicación */}
                    <div style={{ background: '#f8fafc', padding: '8px 10px', borderRadius: 10, border: '1px solid #edf2f7' }}>
                      <div style={{ fontSize: 12, color: '#334155', fontWeight: 600, display: 'flex', alignItems: 'flex-start', gap: 6 }}>
                        <span>🏠</span>
                        <span style={{ flex: 1, wordBreak: 'break-word' }}>
                          {r.direccion_entrega || 'Sin dirección registrada'}
                        </span>
                      </div>
                      {r.notas && (
                        <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 4, fontStyle: 'italic', paddingLeft: 20 }}>
                          📝 Nota: {r.notas}
                        </div>
                      )}
                    </div>

                    {/* Recuadro de Fechas del Evento y Retiro para el Chofer */}
                    {(() => {
                      const fIni = r.fecha_inicio ? (typeof r.fecha_inicio === 'string' ? r.fecha_inicio.slice(0, 10) : new Date(r.fecha_inicio).toISOString().slice(0, 10)) : '';
                      const fRet = r.fecha_retiro_programada ? r.fecha_retiro_programada.slice(0, 10) : '';
                      const esRetiro = r.tarea_del_dia === 'retiro' || (r.estado_despacho === 'entregado' && fIni !== fechaFiltro) || fRet === fechaFiltro;

                      const fmtDate = (d) => {
                        if (!d) return '';
                        const p = (typeof d === 'string' ? d.slice(0, 10) : new Date(d).toISOString().slice(0, 10)).split('-');
                        return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : d;
                      };

                      return (
                        <div style={{
                          background: esRetiro ? '#f0fdf4' : '#f0f9ff',
                          border: `1px solid ${esRetiro ? '#86efac' : '#bae6fd'}`,
                          borderRadius: 8,
                          padding: '6px 10px',
                          fontSize: 11.5,
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 6
                        }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                            <span>📅 <strong>Evento:</strong> {fmtDate(r.fecha_inicio)}</span>
                            <span>🔄 <strong>Retiro:</strong> {fmtDate(r.fecha_retiro_programada)}</span>
                          </div>
                          <span style={{
                            fontWeight: 800,
                            fontSize: 10.5,
                            color: esRetiro ? '#065f46' : '#0369a1',
                            textTransform: 'uppercase'
                          }}>
                            {esRetiro ? '⚡ Retiro de Hoy' : '⚡ Entrega de Hoy'}
                          </span>
                        </div>
                      );
                    })()}

                    {/* Fechas de Entrega y Retiro (Siempre al día siguiente) */}
                    <div style={{
                      background: '#f1f5f9',
                      padding: '6px 10px',
                      borderRadius: 8,
                      fontSize: 11.5,
                      color: '#334155',
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: 6
                    }}>
                      <span>🚚 Entrega: <strong>{r.fecha_inicio ? String(r.fecha_inicio).substring(0, 10) : ''}</strong></span>
                      <span>•</span>
                      <span>🔄 Retiro: <strong style={{ color: '#0369a1' }}>{r.fecha_retiro_programada || (() => {
                        const f = r.fecha_fin || r.fecha_inicio;
                        if (!f) return '';
                        const d = new Date(typeof f === 'string' && f.length === 10 ? `${f}T12:00:00` : f);
                        d.setDate(d.getDate() + 1);
                        return formatYYYYMMDD(d);
                      })()}</strong> <span style={{ fontSize: 10, color: '#64748b' }}>(al día siguiente)</span></span>
                      {r.tarea_del_dia === 'retiro' && (
                        <span style={{ marginLeft: 'auto', background: '#dcfce7', color: '#166534', padding: '2px 7px', borderRadius: 4, fontWeight: 700, fontSize: 10.5 }}>
                          🎯 Retiro Hoy
                        </span>
                      )}
                      {r.tarea_del_dia === 'entrega' && (
                        <span style={{ marginLeft: 'auto', background: '#e0f2fe', color: '#0369a1', padding: '2px 7px', borderRadius: 4, fontWeight: 700, fontSize: 10.5 }}>
                          🎯 Entrega Hoy
                        </span>
                      )}
                    </div>

                    {/* Botones de Acción Inmediata (Controlados por Configuración del Administrador) */}
                    {(() => {
                      const permiteLlamar = esAdmin || (config?.repartidor_permite_llamar !== false && config?.repartidor_permite_llamar !== 'false');
                      const permiteWhatsApp = esAdmin || (config?.repartidor_permite_whatsapp !== false && config?.repartidor_permite_whatsapp !== 'false');
                      const permiteMaps = esAdmin || (config?.repartidor_permite_maps !== false && config?.repartidor_permite_maps !== 'false');

                      const botones = [];
                      if (permiteLlamar && telLimpio) {
                        botones.push(
                          <a
                            key="tel"
                            href={`tel:${telLimpio}`}
                            style={{
                              padding: '8px 4px',
                              background: '#f1f5f9',
                              border: '1px solid #cbd5e1',
                              borderRadius: 8,
                              color: '#0f172a',
                              textDecoration: 'none',
                              fontSize: 12,
                              fontWeight: 700,
                              textAlign: 'center',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 4
                            }}
                          >
                            📞 Llamar
                          </a>
                        );
                      }

                      if (permiteWhatsApp && telLimpio) {
                        botones.push(
                          <a
                            key="wa"
                            href={`https://wa.me/${telLimpio}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              padding: '8px 4px',
                              background: '#22c55e',
                              border: 'none',
                              borderRadius: 8,
                              color: '#ffffff',
                              textDecoration: 'none',
                              fontSize: 12,
                              fontWeight: 700,
                              textAlign: 'center',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 4
                            }}
                          >
                            💬 WhatsApp
                          </a>
                        );
                      }

                      if (permiteMaps) {
                        botones.push(
                          <a
                            key="maps"
                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.direccion_entrega || ''} ${r.provincia || ''} Panama`)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              padding: '8px 4px',
                              background: '#0284c7',
                              border: 'none',
                              borderRadius: 8,
                              color: '#ffffff',
                              textDecoration: 'none',
                              fontSize: 12,
                              fontWeight: 700,
                              textAlign: 'center',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 4
                            }}
                          >
                            📍 Maps
                          </a>
                        );
                      }

                      if (botones.length === 0) return null;

                      return (
                        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${botones.length}, 1fr)`, gap: 6 }}>
                          {botones}
                        </div>
                      );
                    })()}

                    {/* Resumen de Artículos y Responsables Asignados */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5, color: '#475569', borderTop: '1px solid #f1f5f9', paddingTop: 8 }}>
                      <div>
                        📦 <strong>{itemsCount}</strong> artículos totales
                      </div>
                      <button
                        type="button"
                        onClick={() => setModalHistorial(r)}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: '#0284c7',
                          fontWeight: 700,
                          fontSize: 11.5,
                          cursor: 'pointer',
                          textDecoration: 'underline'
                        }}
                      >
                        📜 Ver Historial ({r.historial_despacho?.length || 0})
                      </button>
                    </div>

                    {/* BOTONES GRANDES TÁCTILES PARA LOS 3 PROCESOS */}
                    <div style={{ marginTop: 2 }}>
                      {estado === 'pendiente' && (
                        <button
                          onClick={() => abrirPasoChecklist(r, 'carga')}
                          style={{
                            width: '100%',
                            padding: '12px',
                            background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: 10,
                            fontWeight: 800,
                            fontSize: 13.5,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 8,
                            boxShadow: '0 4px 10px rgba(217, 119, 6, 0.25)'
                          }}
                        >
                          📦 1. CARGA EN BODEGA (Abrir Checklist)
                        </button>
                      )}

                      {estado === 'cargado' && (
                        <button
                          onClick={() => abrirPasoChecklist(r, 'entrega')}
                          style={{
                            width: '100%',
                            padding: '12px',
                            background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: 10,
                            fontWeight: 800,
                            fontSize: 13.5,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 8,
                            boxShadow: '0 4px 10px rgba(3, 105, 161, 0.25)'
                          }}
                        >
                          🚚 2. CONFIRMAR ENTREGA AL CLIENTE
                        </button>
                      )}

                      {estado === 'entregado' && (() => {
                        const obsEntrega = (r.historial_despacho || []).slice().reverse().find(h => h.tipo_proceso === 'entrega' && h.observaciones?.trim());
                        if (obsEntrega) {
                          return (
                            <div style={{
                              background: '#fffbeb',
                              border: '1.5px solid #f59e0b',
                              borderRadius: 10,
                              padding: '9px 12px',
                              marginBottom: 8,
                              fontSize: 12
                            }}>
                              <div style={{ fontWeight: 800, color: '#b45309', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                                <span style={{ fontSize: 15 }}>⚠️</span>
                                <span>Observación en la Entrega ({obsEntrega.usuario_nombre || 'Repartidor'}):</span>
                              </div>
                              <div style={{ color: '#78350f', fontStyle: 'italic', fontWeight: 600, lineHeight: 1.35 }}>
                                "{obsEntrega.observaciones}"
                              </div>
                            </div>
                          );
                        }
                        return null;
                      })()}

                      {estado === 'entregado' && (
                        <button
                          onClick={() => abrirPasoChecklist(r, 'retiro')}
                          style={{
                            width: '100%',
                            padding: '12px',
                            background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: 10,
                            fontWeight: 800,
                            fontSize: 13.5,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 8,
                            boxShadow: '0 4px 10px rgba(5, 150, 105, 0.25)'
                          }}
                        >
                          🔄 3. REALIZAR RETIRO / RECOGIDA
                        </button>
                      )}

                      {(estado === 'retirado' || estado === 'retirado_con_faltantes') && (
                        <div style={{
                          padding: '10px',
                          borderRadius: 10,
                          background: estado === 'retirado' ? '#f0fdf4' : '#fef2f2',
                          border: `1px solid ${estado === 'retirado' ? '#bbf7d0' : '#fecaca'}`,
                          textAlign: 'center',
                          fontSize: 12.5,
                          fontWeight: 700,
                          color: estado === 'retirado' ? '#166534' : '#991b1b'
                        }}>
                          {estado === 'retirado' ? '✅ Proceso de Retiro Completado al 100%' : '⚠️ Retiro registrado con reporte de piezas faltantes'}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </main>
      </div>

      {/* MODAL CHECKLIST TÁCTIL (Paso 1: Carga, Paso 2: Entrega, Paso 3: Retiro) */}
      {modalChecklist && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.75)',
          backdropFilter: 'blur(3px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 100,
          padding: '1rem'
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: 20,
            width: '100%',
            maxWidth: 520,
            maxHeight: '92vh',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)',
            overflow: 'hidden'
          }}>
            {/* Header Modal */}
            <div style={{
              padding: '1.25rem 1rem',
              background: modalChecklist.tipo_proceso === 'carga'
                ? '#f59e0b'
                : modalChecklist.tipo_proceso === 'entrega'
                  ? '#0284c7'
                  : '#10b981',
              color: '#ffffff'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  {modalChecklist.tipo_proceso === 'carga' && '📦 Paso 1 de 3: Salida de Bodega'}
                  {modalChecklist.tipo_proceso === 'entrega' && '🚚 Paso 2 de 3: Entrega en Destino'}
                  {modalChecklist.tipo_proceso === 'retiro' && '🔄 Paso 3 de 3: Retiro y Devolución'}
                </span>
                <button
                  onClick={() => { setModalChecklist(null); setIntentosConfirmarRetiro(0); }}
                  style={{ background: 'transparent', border: 'none', color: '#ffffff', fontSize: 18, cursor: 'pointer', fontWeight: 800 }}
                >
                  ✕
                </button>
              </div>

              <h2 style={{ margin: '4px 0 0 0', fontSize: '1.25rem', fontWeight: 800 }}>
                {modalChecklist.reserva.nombre_cliente}
              </h2>
              <div style={{ fontSize: 12, opacity: 0.9 }}>
                Reserva #{modalChecklist.reserva.id.slice(0, 8).toUpperCase()} • {modalChecklist.reserva.provincia || 'Panamá'}
              </div>
            </div>

            {/* Aviso informativo de Validación */}
            <div style={{ background: '#f8fafc', padding: '10px 14px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: 12, color: '#334155', fontWeight: 600 }}>
                {itemsChecklist.filter(it => it.verificado).length} de {itemsChecklist.length} artículos con gancho
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => marcarTodos(true)}
                  style={{
                    padding: '4px 8px',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    background: '#fff',
                    fontSize: 11,
                    fontWeight: 700,
                    color: '#0284c7',
                    cursor: 'pointer'
                  }}
                >
                  ✓ Marcar Todos
                </button>
                <button
                  type="button"
                  onClick={() => marcarTodos(false)}
                  style={{
                    padding: '4px 8px',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    background: '#fff',
                    fontSize: 11,
                    fontWeight: 700,
                    color: '#64748b',
                    cursor: 'pointer'
                  }}
                >
                  Desmarcar
                </button>
              </div>
            </div>

            {/* Banner de Advertencia cuando se intentó confirmar con faltantes (Intento 1 registrado) */}
            {modalChecklist.tipo_proceso === 'retiro' && intentosConfirmarRetiro > 0 && itemsChecklist.some(it => !it.verificado) && (
              <div style={{
                background: '#fffbeb',
                borderBottom: '2px solid #f59e0b',
                padding: '10px 14px',
                fontSize: 12.5,
                color: '#92400e',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: 10
              }}>
                <span style={{ fontSize: 20 }}>⚠️</span>
                <div style={{ flex: 1, lineHeight: 1.4 }}>
                  <strong>Advertencia registrada (Intento 1):</strong> Quedan artículos sin gancho. Si ya verificaste y confirmas que el mobiliario <u>en efecto NO está</u>, presiona nuevamente el botón de abajo para confirmar definitivamente con reporte de faltantes.
                </div>
              </div>
            )}

            {/* Lista con scroll de artículos */}
            <div style={{ padding: '1rem', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {/* ── ALERTA DESTACADA DE OBSERVACIONES DE ENTREGA O CARGA (ANTES DE INICIAR CHECKLIST) ── */}
              {(() => {
                const historial = modalChecklist.reserva.historial_despacho || [];
                const obsEntrega = historial.slice().reverse().find(h => h.tipo_proceso === 'entrega');
                const obsCarga = historial.slice().reverse().find(h => h.tipo_proceso === 'carga');
                const esRetiro = modalChecklist.tipo_proceso === 'retiro';
                const esEntrega = modalChecklist.tipo_proceso === 'entrega';

                const tieneObsEntrega = obsEntrega?.observaciones && obsEntrega.observaciones.trim() !== '';
                const tieneFaltantesEntrega = obsEntrega && Array.isArray(obsEntrega.faltantes) && obsEntrega.faltantes.length > 0;
                const tieneObsCarga = obsCarga?.observaciones && obsCarga.observaciones.trim() !== '';

                if (esRetiro && (tieneObsEntrega || tieneFaltantesEntrega || tieneObsCarga)) {
                  return (
                    <div style={{
                      background: '#fffbeb',
                      border: '2px solid #f59e0b',
                      borderRadius: 12,
                      padding: '12px 14px',
                      marginBottom: 6,
                      boxShadow: '0 2px 6px rgba(245, 158, 11, 0.15)'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                        <span style={{ fontSize: 24 }}>⚠️</span>
                        <div>
                          <div style={{
                            fontWeight: 900,
                            fontSize: 13,
                            color: '#b45309',
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em'
                          }}>
                            Observaciones de la Entrega (Leer antes del retiro)
                          </div>
                          <div style={{ fontSize: 11, color: '#92400e', fontWeight: 600 }}>
                            Revisa estas anomalías o notas reportadas al momento de entregar:
                          </div>
                        </div>
                      </div>

                      {tieneObsEntrega && (
                        <div style={{
                          background: '#ffffff',
                          border: '1.5px solid #fde68a',
                          borderRadius: 8,
                          padding: '10px 12px',
                          marginBottom: (tieneFaltantesEntrega || tieneObsCarga) ? 6 : 0
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, fontWeight: 700, color: '#92400e', marginBottom: 3 }}>
                            <span>🚚 Anotado en la Entrega por {obsEntrega.usuario_nombre || 'Repartidor'}:</span>
                            <span>{new Date(obsEntrega.fecha_hora).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          </div>
                          <div style={{ fontSize: 13, color: '#78350f', fontWeight: 700, fontStyle: 'italic', lineHeight: 1.4 }}>
                            "{obsEntrega.observaciones}"
                          </div>
                        </div>
                      )}

                      {tieneFaltantesEntrega && (
                        <div style={{
                          background: '#fef2f2',
                          border: '1.5px solid #fca5a5',
                          borderRadius: 8,
                          padding: '8px 10px',
                          marginBottom: tieneObsCarga ? 6 : 0
                        }}>
                          <div style={{ fontSize: 11, fontWeight: 800, color: '#991b1b', marginBottom: 2 }}>
                            🚨 Faltantes reportados durante la Entrega:
                          </div>
                          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: '#7f1d1d', fontWeight: 600 }}>
                            {obsEntrega.faltantes.map((f, fIdx) => (
                              <li key={fIdx}>{f.nombre}: faltaron {f.faltante || f.cantidad_esperada} unidades</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {tieneObsCarga && (
                        <div style={{
                          background: '#ffffff',
                          border: '1px solid #e2e8f0',
                          borderRadius: 8,
                          padding: '6px 10px',
                          fontSize: 11.5,
                          color: '#475569'
                        }}>
                          <strong>📦 Nota de Carga en Bodega ({obsCarga.usuario_nombre}):</strong> "{obsCarga.observaciones}"
                        </div>
                      )}
                    </div>
                  );
                }

                if (esEntrega && tieneObsCarga) {
                  return (
                    <div style={{
                      background: '#eff6ff',
                      border: '2px solid #60a5fa',
                      borderRadius: 12,
                      padding: '12px 14px',
                      marginBottom: 6,
                      boxShadow: '0 2px 6px rgba(96, 165, 250, 0.15)'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                        <span style={{ fontSize: 22 }}>📦</span>
                        <div>
                          <div style={{ fontWeight: 900, fontSize: 12.5, color: '#1e40af', textTransform: 'uppercase' }}>
                            Nota de Carga en Bodega
                          </div>
                          <div style={{ fontSize: 11, color: '#1d4ed8' }}>
                            Registrada por {obsCarga.usuario_nombre || 'Bodega'} • {new Date(obsCarga.fecha_hora).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </div>
                      </div>
                      <div style={{ background: '#ffffff', padding: '8px 10px', borderRadius: 8, fontSize: 12.5, fontStyle: 'italic', fontWeight: 600, color: '#1e3a8a', border: '1px solid #bfdbfe' }}>
                        "{obsCarga.observaciones}"
                      </div>
                    </div>
                  );
                }

                return null;
              })()}

              {itemsChecklist.map((it) => (
                <div
                  key={it.id}
                  onClick={() => toggleCheckItem(it.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '12px 14px',
                    borderRadius: 12,
                    border: `2px solid ${it.verificado ? '#22c55e' : '#e2e8f0'}`,
                    background: it.verificado ? '#f0fdf4' : '#ffffff',
                    cursor: 'pointer',
                    userSelect: 'none',
                    transition: 'all 0.15s ease'
                  }}
                >
                  {/* Gancho / Checkbox Táctil Grande */}
                  <div style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    border: `2px solid ${it.verificado ? '#22c55e' : '#cbd5e1'}`,
                    background: it.verificado ? '#22c55e' : '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#ffffff',
                    fontSize: 18,
                    fontWeight: 800,
                    flexShrink: 0
                  }}>
                    {it.verificado ? '✓' : ''}
                  </div>

                  {/* Nombre y Cantidad */}
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: it.verificado ? '#166534' : '#1e293b' }}>
                      {it.nombre}
                    </div>
                    {it.es_servicio && (
                      <div style={{ fontSize: 11, color: '#0284c7', fontWeight: 600 }}>
                        🛠️ Servicio adicional
                      </div>
                    )}
                    {it.combo_nombre && (
                      <div style={{ fontSize: 11, color: '#64748b' }}>
                        Incluido en: {it.combo_nombre}
                      </div>
                    )}
                  </div>

                  {/* Badge Cantidad Grande */}
                  <div style={{
                    background: it.verificado ? '#dcfce7' : '#f1f5f9',
                    color: it.verificado ? '#15803d' : '#334155',
                    padding: '6px 12px',
                    borderRadius: 8,
                    fontSize: 14,
                    fontWeight: 800
                  }}>
                    x{it.cantidad}
                  </div>
                </div>
              ))}

              {/* Campo de Observaciones */}
              <div style={{ marginTop: 8 }}>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                  Observaciones o novedades del proceso (opcional):
                </label>
                <textarea
                  rows={2}
                  value={observaciones}
                  onChange={e => setObservaciones(e.target.value)}
                  placeholder="Ej. Todo el mobiliario verificado sin daños..."
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    fontSize: 12.5,
                    boxSizing: 'border-box'
                  }}
                />
              </div>
            </div>

            {/* Footer con Botón de Confirmación Estricta */}
            <div style={{ padding: '12px 16px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', gap: 10 }}>
              <button
                type="button"
                onClick={() => { setModalChecklist(null); setIntentosConfirmarRetiro(0); }}
                style={{
                  flex: 1,
                  padding: '12px',
                  borderRadius: 10,
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#475569',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer'
                }}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmarPaso}
                disabled={enviandoPaso}
                style={{
                  flex: 2,
                  padding: '12px',
                  borderRadius: 10,
                  border: 'none',
                  background: modalChecklist.tipo_proceso === 'carga'
                    ? '#d97706'
                    : modalChecklist.tipo_proceso === 'entrega'
                      ? '#0284c7'
                      : (modalChecklist.tipo_proceso === 'retiro' && intentosConfirmarRetiro > 0 && itemsChecklist.some(it => !it.verificado))
                        ? '#dc2626'
                        : '#059669',
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: 13,
                  cursor: enviandoPaso ? 'not-allowed' : 'pointer',
                  boxShadow: '0 4px 10px rgba(0,0,0,0.15)'
                }}
              >
                {enviandoPaso 
                  ? 'Guardando...' 
                  : (modalChecklist.tipo_proceso === 'retiro' && intentosConfirmarRetiro > 0 && itemsChecklist.some(it => !it.verificado))
                    ? '⚠️ Confirmar con Faltantes (2do intento)'
                    : `Confirmar ${modalChecklist.tipo_proceso.toUpperCase()}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL HISTORIAL DE PROCESOS (Carga, Entrega, Retiro) */}
      {modalHistorial && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.75)',
          backdropFilter: 'blur(3px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 100,
          padding: '1rem'
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: 20,
            width: '100%',
            maxWidth: 520,
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)',
            overflow: 'hidden'
          }}>
            <div style={{ padding: '1.25rem 1rem', background: '#0f172a', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>
                  📜 Historial de Procesos
                </h3>
                <div style={{ fontSize: 12, color: '#94a3b8' }}>
                  {modalHistorial.nombre_cliente} (#{modalHistorial.id.slice(0, 8).toUpperCase()})
                </div>
              </div>
              <button
                onClick={() => setModalHistorial(null)}
                style={{ background: 'transparent', border: 'none', color: '#ffffff', fontSize: 18, cursor: 'pointer', fontWeight: 800 }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: '1rem', overflowY: 'auto', flex: 1 }}>
              {(!modalHistorial.historial_despacho || modalHistorial.historial_despacho.length === 0) ? (
                <div style={{ textAlign: 'center', padding: '2rem 1rem', color: '#64748b' }}>
                  <div style={{ fontSize: 28, marginBottom: 6 }}>⏳</div>
                  <p style={{ margin: 0, fontWeight: 600 }}>Aún no se han registrado procesos para esta reserva.</p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {modalHistorial.historial_despacho.map((h, i) => {
                    const esCarga = h.tipo_proceso === 'carga';
                    const esEntrega = h.tipo_proceso === 'entrega';
                    const esRetiro = h.tipo_proceso === 'retiro';
                    const fechaStr = new Date(h.fecha_hora).toLocaleString('es-PA');

                    return (
                      <div
                        key={h.id || i}
                        style={{
                          background: '#f8fafc',
                          border: '1px solid #e2e8f0',
                          borderRadius: 12,
                          padding: '12px'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                          <span style={{
                            padding: '3px 8px',
                            borderRadius: 6,
                            fontSize: 11,
                            fontWeight: 800,
                            textTransform: 'uppercase',
                            background: esCarga ? '#fef3c7' : esEntrega ? '#e0f2fe' : '#dcfce7',
                            color: esCarga ? '#b45309' : esEntrega ? '#0369a1' : '#15803d'
                          }}>
                            {esCarga ? '📦 1. CARGA' : esEntrega ? '🚚 2. ENTREGA' : '🔄 3. RETIRO'}
                          </span>
                          <span style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>
                            {fechaStr}
                          </span>
                        </div>

                        <div style={{ fontSize: 12.5, fontWeight: 700, color: '#1e293b', marginTop: 4 }}>
                          Responsable: {h.usuario_nombre || 'Usuario'}
                        </div>

                        {h.observaciones && (
                          <div style={{ fontSize: 12, color: '#475569', marginTop: 4, background: '#fff', padding: '6px 8px', borderRadius: 6, border: '1px solid #edf2f7' }}>
                            Nota: {h.observaciones}
                          </div>
                        )}

                        {h.faltantes && Array.isArray(h.faltantes) && h.faltantes.length > 0 && (
                          <div style={{ marginTop: 6, padding: '8px', background: '#fee2e2', border: '1px solid #fecaca', borderRadius: 6 }}>
                            <div style={{ fontSize: 11.5, fontWeight: 800, color: '#b91c1c' }}>
                              ⚠️ REPORTE DE FALTANTES / PÉRDIDAS:
                            </div>
                            <ul style={{ margin: '4px 0 0 16px', padding: 0, fontSize: 11.5, color: '#991b1b' }}>
                              {h.faltantes.map((f, fIdx) => (
                                <li key={fIdx}>
                                  {f.nombre}: faltaron {f.faltante || f.cantidad_esperada} unidades
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div style={{ padding: '10px 16px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', textAlign: 'right' }}>
              <button
                type="button"
                onClick={() => setModalHistorial(null)}
                style={{
                  padding: '8px 16px',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#475569',
                  fontWeight: 700,
                  fontSize: 12.5,
                  cursor: 'pointer'
                }}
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
