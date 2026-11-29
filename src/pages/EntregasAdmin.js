import React, { useState, useMemo, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import api from '../api';

// Nombres en español
const dayNamesSpanish = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const monthNamesSpanish = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

const formatYYYYMMDD = (d) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const isReservaActiveOnDate = (reserva, dateStr) => {
  if (!reserva.fecha_inicio) return false;
  const startStr = reserva.fecha_inicio.substring(0, 10);
  const endStr = reserva.fecha_fin ? reserva.fecha_fin.substring(0, 10) : startStr;
  return dateStr >= startStr && dateStr <= endStr;
};

// Clasificador de servicios o transporte
const esServicio = (nombre) => {
  const keywords = ['servicio', 'transporte', 'flete', 'montaje', 'armado', 'instalacio', 'envio', 'cargo', 'adicional', 'limpieza', 'deposito', 'garantia'];
  const n = (nombre || '').toLowerCase();
  return keywords.some(k => n.includes(k));
};

export default function EntregasAdmin({
  reservas = [],
  muebles = [],
  combos = [],
  config = {},
  terminos = '',
  onAbrirEditarReserva,
  onAbrirPagos,
  generarHojaEntregaPDF,
  onRefresh
}) {
  const [fechaRef, setFechaRef] = useState(new Date());
  const [tipoFiltroFecha, setTipoFiltroFecha] = useState('inicios'); // 'inicios' | 'activas'
  const [vista, setVista] = useState('consolidado'); // 'consolidado' | 'por_reserva'
  const [filtroProvincia, setFiltroProvincia] = useState('todas'); // 'todas' | 'Panamá' | 'Panamá Oeste'
  const [busqueda, setBusqueda] = useState('');
  const [checklist, setChecklist] = useState({}); // { [itemKey]: boolean }
  const [filtroTipoItem, setFiltroTipoItem] = useState('todos'); // 'todos' | 'mobiliario' | 'servicios'

  // Estados de Despacho y Repartidores
  const [repartidores, setRepartidores] = useState([]);
  const [modalRepartidores, setModalRepartidores] = useState(false);
  const [modalPerdidas, setModalPerdidas] = useState(false);
  const [listaPerdidas, setListaPerdidas] = useState([]);
  const [cargandoPerdidas, setCargandoPerdidas] = useState(false);
  const [modalHistorialReserva, setModalHistorialReserva] = useState(null);
  const [formRepartidor, setFormRepartidor] = useState({ id: null, nombre: '', email: '', password: '', telefono: '', activo: true });
  const [guardandoRepartidor, setGuardandoRepartidor] = useState(false);
  const [asignandoId, setAsignandoId] = useState(null);

  const cargarRepartidores = useCallback(async () => {
    try {
      const res = await api.get('/despacho/repartidores');
      setRepartidores(res.data || []);
    } catch (e) {
      console.error('Error cargando repartidores:', e);
    }
  }, []);

  useEffect(() => {
    cargarRepartidores();
  }, [cargarRepartidores]);

  const cargarReportePerdidas = async () => {
    try {
      setCargandoPerdidas(true);
      const res = await api.get('/despacho/reporte-perdidas');
      setListaPerdidas(res.data || []);
      setModalPerdidas(true);
    } catch (e) {
      toast.error('Error al cargar reporte de pérdidas');
    } finally {
      setCargandoPerdidas(false);
    }
  };

  const asignarRepartidores = async (reservaId, repartidorEntregaId, repartidorRetiroId) => {
    try {
      setAsignandoId(reservaId);
      await api.put(`/despacho/reserva/${reservaId}/asignar`, {
        repartidor_entrega_id: repartidorEntregaId || null,
        repartidor_retiro_id: repartidorRetiroId || null
      });
      toast.success('Repartidor asignado correctamente');
      if (onRefresh) onRefresh();
    } catch (e) {
      toast.error(e.response?.data?.error || 'Error al asignar repartidor');
    } finally {
      setAsignandoId(null);
    }
  };

  const guardarRepartidor = async (e) => {
    e.preventDefault();
    if (!formRepartidor.nombre) {
      toast.error('El usuario / nombre es obligatorio');
      return;
    }
    if (!formRepartidor.id && !formRepartidor.password) {
      toast.error('La contraseña es obligatoria para nuevos repartidores');
      return;
    }
    try {
      setGuardandoRepartidor(true);
      if (formRepartidor.id) {
        await api.put(`/auth/repartidores/${formRepartidor.id}`, {
          nombre: formRepartidor.nombre,
          usuario: formRepartidor.usuario || formRepartidor.nombre,
          password: formRepartidor.password,
          telefono: formRepartidor.telefono,
          activo: formRepartidor.activo
        });
        toast.success('Repartidor actualizado correctamente');
      } else {
        await api.post('/auth/repartidores', {
          nombre: formRepartidor.nombre,
          usuario: formRepartidor.usuario || formRepartidor.nombre,
          password: formRepartidor.password,
          telefono: formRepartidor.telefono
        });
        toast.success('Repartidor creado correctamente');
      }
      setFormRepartidor({ id: null, nombre: '', usuario: '', password: '', telefono: '', activo: true });
      cargarRepartidores();
    } catch (e) {
      toast.error(e.response?.data?.error || 'Error al guardar repartidor');
    } finally {
      setGuardandoRepartidor(false);
    }
  };

  const desactivarRepartidor = async (id) => {
    if (!window.confirm('¿Deseas desactivar este repartidor?')) return;
    try {
      await api.delete(`/auth/repartidores/${id}`);
      toast.success('Repartidor desactivado');
      cargarRepartidores();
    } catch (e) {
      toast.error('Error al desactivar repartidor');
    }
  };

  const diaStr = formatYYYYMMDD(fechaRef);
  const todayStr = formatYYYYMMDD(new Date());
  const esHoy = diaStr === todayStr;

  // Navegar día
  const navegarDia = (delta) => {
    setFechaRef(prev => {
      const n = new Date(prev);
      n.setDate(n.getDate() + delta);
      return n;
    });
  };

  // 1. Filtrar reservas según la fecha, provincia y criterio
  const reservasDelDia = useMemo(() => {
    return reservas.filter(r => {
      if (r.estado === 'cancelada') return false;

      let coincideFecha = false;
      if (tipoFiltroFecha === 'inicios') {
        const startStr = (r.fecha_inicio || '').substring(0, 10);
        coincideFecha = (startStr === diaStr);
      } else {
        coincideFecha = isReservaActiveOnDate(r, diaStr);
      }

      if (!coincideFecha) return false;

      if (filtroProvincia !== 'todas') {
        const provReserva = (r.provincia || 'Panamá').trim().toLowerCase();
        const provFiltro = filtroProvincia.trim().toLowerCase();
        if (provReserva !== provFiltro) return false;
      }

      if (busqueda.trim()) {
        const q = busqueda.toLowerCase().trim();
        const cliente = (r.nombre_cliente || '').toLowerCase();
        const alias = (r.alias_cliente || '').toLowerCase();
        const dir = (r.direccion_entrega || '').toLowerCase();
        const prov = (r.provincia || '').toLowerCase();
        const tel = (r.telefono_cliente || '').toLowerCase();
        const id = (r.id || '').toLowerCase();
        const tieneItem = (r.items || []).some(it => (it.nombre || it.mueble || '').toLowerCase().includes(q));
        return cliente.includes(q) || alias.includes(q) || dir.includes(q) || prov.includes(q) || tel.includes(q) || id.includes(q) || tieneItem;
      }

      return true;
    });
  }, [reservas, tipoFiltroFecha, diaStr, busqueda, filtroProvincia]);

  // 2. Algoritmo de Consolidación de Mobiliario y Desglose de Combos
  const { itemsConsolidados, resumenKPIs } = useMemo(() => {
    const mapa = {}; // key -> { id, key, nombre, esServicio, cantidadTotal, stockDisponible, reservas: [] }
    let totalPiezasMobiliario = 0;
    let totalCobrarDia = 0;

    reservasDelDia.forEach(r => {
      // Calcular saldo pendiente de la reserva
      const totalReserva = parseFloat(r.total || 0);
      const abonosPagados = parseFloat(r.total_pagado || 0) || (r.pagos || []).reduce((s, p) => s + parseFloat(p.monto || 0), 0);
      const abonoExtra = parseFloat(r.contrato_abono_extra || 0);
      const saldoReserva = Math.max(0, totalReserva - (abonosPagados + abonoExtra));
      totalCobrarDia += saldoReserva;

      const items = r.items || [];
      items.forEach(it => {
        // A) ES UN COMBO -> DESGLOSAR EN SUS COMPONENTES
        if (it.combo_id) {
          const comboQty = parseInt(it.cantidad) || 1;
          let componentes = (it.componentes && it.componentes.length > 0) ? it.componentes : null;

          if (!componentes) {
            const comboObj = combos.find(c => c.id === it.combo_id);
            if (comboObj && comboObj.items && comboObj.items.length > 0) {
              componentes = comboObj.items;
            }
          }

          if (componentes && componentes.length > 0) {
            componentes.forEach(comp => {
              const compUnitQty = parseInt(comp.cantidad) || 1;
              const compTotalQty = comboQty * compUnitQty;
              const muebleObj = muebles.find(m => m.id === comp.mueble_id) || muebles.find(m => m.nombre?.toLowerCase() === comp.nombre?.toLowerCase());
              const nombreFinal = comp.nombre || muebleObj?.nombre || 'Artículo de Combo';
              const itemEsServicio = esServicio(nombreFinal);

              const key = comp.mueble_id ? `m_${comp.mueble_id}` : `n_${nombreFinal.trim().toLowerCase()}`;

              if (!mapa[key]) {
                mapa[key] = {
                  key,
                  mueble_id: comp.mueble_id || muebleObj?.id || null,
                  nombre: nombreFinal,
                  categoria: muebleObj?.categoria || (itemEsServicio ? 'Servicios' : 'Mobiliario'),
                  stockDisponible: muebleObj?.stock !== undefined ? parseInt(muebleObj.stock) : null,
                  esServicio: itemEsServicio,
                  cantidadTotal: 0,
                  reservas: []
                };
              }

              mapa[key].cantidadTotal += compTotalQty;
              if (!itemEsServicio) {
                totalPiezasMobiliario += compTotalQty;
              }

              mapa[key].reservas.push({
                reservaId: r.id,
                alias: r.alias_cliente || r.nombre_cliente || 'Sin nombre',
                cliente: r.nombre_cliente || '',
                direccion: r.direccion_entrega || '',
                telefono: r.telefono_cliente || '',
                cantidad: compTotalQty,
                origen: `Combo: ${it.nombre || 'Combo'} (x${comboQty})`
              });
            });
          } else {
            // Si no se encontraron componentes del combo, registrar el combo completo como bulto
            const key = `combo_${it.combo_id}`;
            if (!mapa[key]) {
              mapa[key] = {
                key,
                mueble_id: null,
                nombre: `[Paquete] ${it.nombre || 'Combo'}`,
                categoria: 'Paquetes / Combos',
                stockDisponible: null,
                esServicio: false,
                cantidadTotal: 0,
                reservas: []
              };
            }
            mapa[key].cantidadTotal += comboQty;
            totalPiezasMobiliario += comboQty;
            mapa[key].reservas.push({
              reservaId: r.id,
              alias: r.alias_cliente || r.nombre_cliente || 'Sin nombre',
              cliente: r.nombre_cliente || '',
              direccion: r.direccion_entrega || '',
              telefono: r.telefono_cliente || '',
              cantidad: comboQty,
              origen: 'Combo Completo'
            });
          }
        } 
        // B) ES MOBILIARIO INDIVIDUAL O SERVICIO
        else {
          const qty = parseInt(it.cantidad) || 1;
          const muebleObj = muebles.find(m => m.id === it.mueble_id) || muebles.find(m => m.nombre?.toLowerCase() === (it.nombre || it.mueble || '').toLowerCase());
          const nombreFinal = it.nombre || it.mueble || muebleObj?.nombre || 'Artículo sin nombre';
          const itemEsServicio = esServicio(nombreFinal);

          const key = it.mueble_id ? `m_${it.mueble_id}` : `n_${nombreFinal.trim().toLowerCase()}`;

          if (!mapa[key]) {
            mapa[key] = {
              key,
              mueble_id: it.mueble_id || muebleObj?.id || null,
              nombre: nombreFinal,
              categoria: muebleObj?.categoria || (itemEsServicio ? 'Servicios' : 'Mobiliario Individual'),
              stockDisponible: muebleObj?.stock !== undefined ? parseInt(muebleObj.stock) : null,
              esServicio: itemEsServicio,
              cantidadTotal: 0,
              reservas: []
            };
          }

          mapa[key].cantidadTotal += qty;
          if (!itemEsServicio) {
            totalPiezasMobiliario += qty;
          }

          mapa[key].reservas.push({
            reservaId: r.id,
            alias: r.alias_cliente || r.nombre_cliente || 'Sin nombre',
            cliente: r.nombre_cliente || '',
            direccion: r.direccion_entrega || '',
            telefono: r.telefono_cliente || '',
            cantidad: qty,
            origen: 'Individual / Adicional'
          });
        }
      });
    });

    // Convertir mapa a lista ordenada
    let lista = Object.values(mapa);

    // Filtrar por tipo si aplica
    if (filtroTipoItem === 'mobiliario') {
      lista = lista.filter(i => !i.esServicio);
    } else if (filtroTipoItem === 'servicios') {
      lista = lista.filter(i => i.esServicio);
    }

    // Ordenar alfabéticamente de forma ascendente
    lista.sort((a, b) => {
      if (a.esServicio !== b.esServicio) return a.esServicio ? 1 : -1;
      return a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' });
    });

    // Contar items verificados en checklist
    const itemsVerificados = lista.filter(it => checklist[it.key]).length;

    return {
      itemsConsolidados: lista,
      resumenKPIs: {
        totalPiezasMobiliario,
        totalReservas: reservasDelDia.length,
        totalCobrarDia,
        itemsVerificados,
        totalArticulosDistintos: lista.length
      }
    };
  }, [reservasDelDia, combos, muebles, filtroTipoItem, checklist]);

  // Manejar toggle en checklist
  const toggleCheck = (key) => {
    setChecklist(prev => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  const marcarTodosChecklist = (valor) => {
    const nuevo = {};
    itemsConsolidados.forEach(it => {
      nuevo[it.key] = valor;
    });
    setChecklist(nuevo);
    toast.success(valor ? 'Todos marcados como cargados' : 'Checklist reiniciado');
  };

  // Función para imprimir Hoja de Carga Consolidada (Picking List)
  const imprimirHojaCargaConsolidada = () => {
    if (!itemsConsolidados.length) {
      toast.error('No hay artículos para imprimir en esta fecha' + (filtroProvincia !== 'todas' ? ` para la provincia ${filtroProvincia}` : ''));
      return;
    }

    const empNombre = config?.nombre_empresa || 'Alquila tu Party';
    const empLogo = config?.logo_url || '🎉';
    const fechaTexto = `${dayNamesSpanish[fechaRef.getDay()]}, ${fechaRef.getDate()} de ${monthNamesSpanish[fechaRef.getMonth()]} de ${fechaRef.getFullYear()}`;
    const provTexto = filtroProvincia === 'todas' ? 'Todas las Provincias' : filtroProvincia;

    const logoHtml = (empLogo.startsWith('http') || empLogo.startsWith('data:'))
      ? `<img src="${empLogo}" alt="Logo" style="max-height:36px;max-width:140px;object-fit:contain;" />`
      : `<span style="font-size:24px;">${empLogo}</span>`;

    // Filas de consolidado
    const filasHtml = itemsConsolidados.map((it, idx) => {
      const desgloses = it.reservas.map(r => `<b>${r.cantidad}</b> (${r.alias})`).join(', ');
      return `
        <tr style="border-bottom:1px solid #e2e8f0; font-size:11px;">
          <td style="padding:6px;text-align:center;font-weight:700;color:#64748b;width:30px;">${idx + 1}</td>
          <td style="padding:6px;text-align:center;width:40px;">
            <div style="width:16px;height:16px;border:1.5px solid #1e293b;border-radius:3px;margin:0 auto;"></div>
          </td>
          <td style="padding:6px;text-align:center;font-size:14px;font-weight:800;color:#1e3a8a;width:55px;background:#f8fafc;">
            ${it.cantidadTotal}
          </td>
          <td style="padding:6px 10px;font-weight:700;color:#0f172a;">
            ${it.nombre} ${it.esServicio ? '<span style="font-size:9px;color:#d97706;border:1px solid #fde68a;padding:1px 4px;border-radius:4px;margin-left:4px;">SERVICIO</span>' : ''}
          </td>
          <td style="padding:6px 10px;font-size:10px;color:#475569;">
            ${desgloses}
          </td>
          <td style="padding:6px;text-align:center;width:40px;">
            <div style="width:16px;height:16px;border:1.5px solid #94a3b8;border-radius:3px;margin:0 auto;"></div>
          </td>
          <td style="padding:6px;border-bottom:1px dashed #cbd5e1;width:120px;">&nbsp;</td>
        </tr>
      `;
    }).join('');

    // Filas de reservas / entregas del día
    const filasReservasHtml = reservasDelDia.map((r, idx) => {
      const cleanPhone = (r.telefono_cliente || '').replace(/^\+?507\s*/, '').trim();
      const totalReserva = parseFloat(r.total || 0);
      const abonosPagados = parseFloat(r.total_pagado || 0) || (r.pagos || []).reduce((s, p) => s + parseFloat(p.monto || 0), 0);
      const abonoExtra = parseFloat(r.contrato_abono_extra || 0);
      const saldo = Math.max(0, totalReserva - (abonosPagados + abonoExtra));

      return `
        <tr style="border-bottom:1px solid #e2e8f0; font-size:10.5px;">
          <td style="padding:6px;text-align:center;font-weight:700;color:#64748b;">${idx + 1}</td>
          <td style="padding:6px;font-weight:700;color:#0f172a;">
            ${r.alias_cliente || r.nombre_cliente}
            <div style="font-size:9.5px;color:#64748b;font-weight:normal;">${r.nombre_cliente} • Tel: ${cleanPhone}</div>
          </td>
          <td style="padding:6px;color:#334155;">
            ${r.provincia ? `<span style="font-size:9px;background:#e0f2fe;color:#0369a1;padding:1px 5px;border-radius:3px;font-weight:700;margin-right:4px;">${r.provincia}</span>` : ''}
            ${r.direccion_entrega || '<i style="color:#94a3b8;">Sin dirección registrada</i>'}
          </td>
          <td style="padding:6px;text-align:right;font-weight:700;color:${saldo > 0 ? '#b91c1c' : '#15803d'};">
            ${saldo > 0 ? `COBRAR $${saldo.toFixed(2)}` : 'PAGADO'}
          </td>
          <td style="padding:6px;font-size:9.5px;color:#475569;">
            ${r.notas || '-'}
          </td>
        </tr>
      `;
    }).join('');

    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Hoja de Carga - ${diaStr} (${provTexto}) - ${empNombre}</title>
        <style>
          @page { size: portrait; margin: 10mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; margin: 0; padding: 12px; color: #1e293b; background: #fff; }
          .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #2563eb; padding-bottom: 8px; margin-bottom: 12px; }
          .title { font-size: 16px; font-weight: 800; color: #1e3a8a; margin: 0; text-transform: uppercase; letter-spacing: 0.05em; }
          .subtitle { font-size: 11px; color: #64748b; margin-top: 2px; }
          .kpi-bar { display: flex; gap: 15px; background: #f1f5f9; border-radius: 6px; padding: 8px 12px; margin-bottom: 14px; font-size: 11px; flex-wrap: wrap; }
          .kpi-item { display: flex; gap: 5px; align-items: center; }
          .kpi-item strong { color: #0f172a; font-size: 12px; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
          th { background: #f8fafc; font-size: 10px; font-weight: 700; text-transform: uppercase; color: #475569; padding: 6px; border-bottom: 2px solid #cbd5e1; text-align: left; }
          .section-title { font-size: 12px; font-weight: 800; color: #1e3a8a; text-transform: uppercase; margin: 14px 0 6px 0; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; }
          .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 25px; padding-top: 15px; }
          .sig-box { border-top: 1px solid #475569; text-align: center; font-size: 10px; color: #475569; padding-top: 4px; }
          @media print {
            body { padding: 0; }
            button { display: none; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div style="display:flex; align-items:center; gap:8px;">
            ${logoHtml}
            <div>
              <div class="title">Hoja de Carga y Despacho General (Picking) ${filtroProvincia !== 'todas' ? `- ${provTexto.toUpperCase()}` : ''}</div>
              <div class="subtitle">${empNombre} • <b>${fechaTexto}</b> • Provincia: <b style="color:#1d4ed8;">${provTexto}</b></div>
            </div>
          </div>
          <div style="text-align:right; font-size:10px; color:#64748b;">
            <div>Generado: ${new Date().toLocaleTimeString()}</div>
            <div>Modo: ${tipoFiltroFecha === 'inicios' ? 'Entregas que inician hoy' : 'Todas las reservas activas'}</div>
          </div>
        </div>

        <div class="kpi-bar">
          <div class="kpi-item"><span>📍 Provincia:</span> <strong style="color:#1d4ed8;">${provTexto}</strong></div>
          <div class="kpi-item"><span>📦 Total Mobiliario a Cargar:</span> <strong>${resumenKPIs.totalPiezasMobiliario} piezas</strong></div>
          <div class="kpi-item"><span>📋 Artículos Diferentes:</span> <strong>${resumenKPIs.totalArticulosDistintos}</strong></div>
          <div class="kpi-item"><span>🚚 Total Reservas:</span> <strong>${resumenKPIs.totalReservas}</strong></div>
          <div class="kpi-item"><span>💰 Total a Cobrar en Ruta:</span> <strong>$${resumenKPIs.totalCobrarDia.toFixed(2)}</strong></div>
        </div>

        <div class="section-title">1. Lista Consolidada de Carga (Bodega / Camión)</div>
        <table>
          <thead>
            <tr>
              <th style="text-align:center;">#</th>
              <th style="text-align:center;">Carga</th>
              <th style="text-align:center;">Cant.</th>
              <th>Artículo / Mobiliario</th>
              <th>Desglose por Reserva</th>
              <th style="text-align:center;">Retorno</th>
              <th>Notas / Estado</th>
            </tr>
          </thead>
          <tbody>
            ${filasHtml}
          </tbody>
        </table>

        <div class="section-title" style="page-break-before: auto;">2. Ruta de Entregas y Destinos del Día</div>
        <table>
          <thead>
            <tr>
              <th style="text-align:center; width:30px;">#</th>
              <th>Cliente / Evento</th>
              <th>Dirección de Entrega</th>
              <th style="text-align:right; width:110px;">Saldo a Cobrar</th>
              <th>Observaciones / Horario</th>
            </tr>
          </thead>
          <tbody>
            ${filasReservasHtml}
          </tbody>
        </table>

        <div class="signatures">
          <div class="sig-box">
            <b>Despachado por (Bodega)</b><br>
            Firma / Nombre: _______________________________
          </div>
          <div class="sig-box">
            <b>Recibido por (Chofer / Conductor)</b><br>
            Firma / Nombre: _______________________________
          </div>
        </div>

        <script>
          window.onload = function() {
            window.print();
          };
        </script>
      </body>
      </html>
    `;

    const printWin = window.open('', '_blank');
    if (printWin) {
      printWin.document.open();
      printWin.document.write(html);
      printWin.document.close();
    } else {
      toast.error('Por favor permite ventanas emergentes para imprimir');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {/* ── BARRA SUPERIOR: NAVEGADOR DE FECHA Y CONTROLES ── */}
      <div style={{
        background: '#fff',
        borderRadius: 12,
        padding: '12px 16px',
        boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '12px'
      }}>
        {/* Navegador de Fecha */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <button
              type="button"
              onClick={() => navegarDia(-1)}
              style={{
                padding: '6px 12px',
                borderRadius: 7,
                border: '1px solid #cbd5e1',
                background: '#fff',
                color: '#334155',
                fontWeight: 600,
                cursor: 'pointer',
                fontSize: 12,
                display: 'flex',
                alignItems: 'center',
                gap: 4
              }}
              title="Día Anterior"
            >
              ◀ Ant
            </button>
            <button
              type="button"
              onClick={() => setFechaRef(new Date())}
              style={{
                padding: '6px 14px',
                borderRadius: 7,
                border: '1px solid #4a6cf7',
                background: esHoy ? '#4a6cf7' : '#eef2ff',
                color: esHoy ? '#fff' : '#4a6cf7',
                fontWeight: 700,
                cursor: 'pointer',
                fontSize: 12
              }}
              title="Ir al día de hoy"
            >
              Hoy
            </button>
            <button
              type="button"
              onClick={() => navegarDia(1)}
              style={{
                padding: '6px 12px',
                borderRadius: 7,
                border: '1px solid #cbd5e1',
                background: '#fff',
                color: '#334155',
                fontWeight: 600,
                cursor: 'pointer',
                fontSize: 12,
                display: 'flex',
                alignItems: 'center',
                gap: 4
              }}
              title="Día Siguiente"
            >
              Sig ▶
            </button>
          </div>

          <input
            type="date"
            value={diaStr}
            onChange={e => {
              if (e.target.value) {
                const [y, m, d] = e.target.value.split('-');
                setFechaRef(new Date(Number(y), Number(m) - 1, Number(d)));
              }
            }}
            style={{
              padding: '5px 10px',
              borderRadius: 7,
              border: '1px solid #cbd5e1',
              fontSize: 12,
              fontWeight: 600,
              color: '#1e293b',
              background: '#f8fafc',
              cursor: 'pointer'
            }}
          />

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginLeft: 4 }}>
            <span style={{ fontWeight: 800, fontSize: '1rem', color: '#0f172a' }}>
              {dayNamesSpanish[fechaRef.getDay()]}, {fechaRef.getDate()} de {monthNamesSpanish[fechaRef.getMonth()]} {fechaRef.getFullYear()}
            </span>
            {esHoy && (
              <span style={{ background: '#2563eb', color: '#fff', fontSize: '10px', fontWeight: 800, padding: '2px 8px', borderRadius: 999 }}>
                HOY
              </span>
            )}
          </div>
        </div>

        {/* Acciones Rápidas de Impresión y Refresco */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={imprimirHojaCargaConsolidada}
            style={{
              padding: '6px 14px',
              borderRadius: 7,
              border: 'none',
              background: '#4f46e5',
              color: '#fff',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              boxShadow: '0 2px 6px rgba(79, 70, 229, 0.3)'
            }}
            title="Imprimir Hoja de Carga (Picking) para bodega y chofer"
          >
            <span>🖨️</span>
            <span>Imprimir Hoja de Carga</span>
          </button>

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              style={{
                padding: '6px 10px',
                borderRadius: 7,
                border: '1px solid #cbd5e1',
                background: '#fff',
                color: '#475569',
                fontSize: 12,
                cursor: 'pointer',
                fontWeight: 600
              }}
              title="Actualizar datos"
            >
              🔄
            </button>
          )}
        </div>
      </div>

      {/* ── BARRA DE FILTROS SECUNDARIA: CRITERIO DE FECHA, VISTAS Y BÚSQUEDA ── */}
      <div style={{
        background: '#fff',
        borderRadius: 12,
        padding: '10px 16px',
        boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '10px'
      }}>
        {/* Selector de Modo de Fecha (Inicios vs Activas) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: '#f1f5f9', padding: 3, borderRadius: 8 }}>
          <button
            type="button"
            onClick={() => setTipoFiltroFecha('inicios')}
            style={{
              padding: '5px 12px',
              borderRadius: 6,
              border: 'none',
              background: tipoFiltroFecha === 'inicios' ? '#fff' : 'transparent',
              color: tipoFiltroFecha === 'inicios' ? '#1e293b' : '#64748b',
              fontWeight: tipoFiltroFecha === 'inicios' ? 700 : 500,
              fontSize: 11,
              cursor: 'pointer',
              boxShadow: tipoFiltroFecha === 'inicios' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none'
            }}
          >
            🚀 Despachos / Inicios de hoy
          </button>
          <button
            type="button"
            onClick={() => setTipoFiltroFecha('activas')}
            style={{
              padding: '5px 12px',
              borderRadius: 6,
              border: 'none',
              background: tipoFiltroFecha === 'activas' ? '#fff' : 'transparent',
              color: tipoFiltroFecha === 'activas' ? '#1e293b' : '#64748b',
              fontWeight: tipoFiltroFecha === 'activas' ? 700 : 500,
              fontSize: 11,
              cursor: 'pointer',
              boxShadow: tipoFiltroFecha === 'activas' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none'
            }}
          >
            📅 Todas las reservas activas
          </button>
        </div>

        {/* Selector de Provincia: Todas vs Panamá vs Panamá Oeste */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: '#f1f5f9', padding: 3, borderRadius: 8 }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#475569', padding: '0 6px', display: 'flex', alignItems: 'center', gap: 4 }}>
            <span>📍</span>
            <span>Provincia:</span>
          </span>
          <button
            type="button"
            onClick={() => setFiltroProvincia('todas')}
            style={{
              padding: '5px 12px',
              borderRadius: 6,
              border: 'none',
              background: filtroProvincia === 'todas' ? '#0f172a' : 'transparent',
              color: filtroProvincia === 'todas' ? '#fff' : '#64748b',
              fontWeight: filtroProvincia === 'todas' ? 700 : 500,
              fontSize: 11,
              cursor: 'pointer',
              boxShadow: filtroProvincia === 'todas' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none'
            }}
          >
            Todas
          </button>
          <button
            type="button"
            onClick={() => setFiltroProvincia('Panamá')}
            style={{
              padding: '5px 12px',
              borderRadius: 6,
              border: 'none',
              background: filtroProvincia === 'Panamá' ? '#2563eb' : 'transparent',
              color: filtroProvincia === 'Panamá' ? '#fff' : '#64748b',
              fontWeight: filtroProvincia === 'Panamá' ? 700 : 500,
              fontSize: 11,
              cursor: 'pointer',
              boxShadow: filtroProvincia === 'Panamá' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none'
            }}
          >
            Panamá
          </button>
          <button
            type="button"
            onClick={() => setFiltroProvincia('Panamá Oeste')}
            style={{
              padding: '5px 12px',
              borderRadius: 6,
              border: 'none',
              background: filtroProvincia === 'Panamá Oeste' ? '#7c3aed' : 'transparent',
              color: filtroProvincia === 'Panamá Oeste' ? '#fff' : '#64748b',
              fontWeight: filtroProvincia === 'Panamá Oeste' ? 700 : 500,
              fontSize: 11,
              cursor: 'pointer',
              boxShadow: filtroProvincia === 'Panamá Oeste' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none'
            }}
          >
            Panamá Oeste
          </button>
        </div>

        {/* Selector de Vista: Consolidado General vs Detalle por Reserva */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: '#f1f5f9', padding: 3, borderRadius: 8 }}>
          <button
            type="button"
            onClick={() => setVista('consolidado')}
            style={{
              padding: '5px 14px',
              borderRadius: 6,
              border: 'none',
              background: vista === 'consolidado' ? '#2563eb' : 'transparent',
              color: vista === 'consolidado' ? '#fff' : '#64748b',
              fontWeight: 700,
              fontSize: 11,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 5
            }}
          >
            <span>📦</span>
            <span>Consolidado General (Bodega)</span>
          </button>
          <button
            type="button"
            onClick={() => setVista('por_reserva')}
            style={{
              padding: '5px 14px',
              borderRadius: 6,
              border: 'none',
              background: vista === 'por_reserva' ? '#2563eb' : 'transparent',
              color: vista === 'por_reserva' ? '#fff' : '#64748b',
              fontWeight: 700,
              fontSize: 11,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 5
            }}
          >
            <span>🚚</span>
            <span>Por Reserva / Dirección ({reservasDelDia.length})</span>
          </button>
        </div>

        {/* Buscador de texto */}
        <div style={{ position: 'relative', minWidth: 200, flex: 1, maxWidth: 300 }}>
          <input
            type="text"
            placeholder="Buscar por cliente, dirección o mueble..."
            value={busqueda}
            onChange={e => setBusqueda(e.target.value)}
            style={{
              width: '100%',
              padding: '5px 10px 5px 28px',
              borderRadius: 7,
              border: '1px solid #cbd5e1',
              fontSize: 11,
              outline: 'none',
              boxSizing: 'border-box'
            }}
          />
          <span style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', fontSize: 12, color: '#94a3b8' }}>
            🔍
          </span>
          {busqueda && (
            <button
              onClick={() => setBusqueda('')}
              style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'transparent', color: '#94a3b8', cursor: 'pointer', fontSize: 11 }}
            >
              ✕
            </button>
          )}
        </div>

        {/* Acciones de Despacho y Repartidores */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <a
            href="/despacho"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              padding: '6px 12px',
              borderRadius: 7,
              background: '#0284c7',
              color: '#ffffff',
              fontSize: 11,
              fontWeight: 700,
              textDecoration: 'none',
              display: 'flex',
              alignItems: 'center',
              gap: 5
            }}
          >
            <span>📱</span>
            <span>App Despacho Móvil</span>
          </a>

          <button
            type="button"
            onClick={() => {
              setFormRepartidor({ id: null, nombre: '', email: '', password: '', telefono: '', activo: true });
              setModalRepartidores(true);
            }}
            style={{
              padding: '6px 12px',
              borderRadius: 7,
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#334155',
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 5
            }}
          >
            <span>👥</span>
            <span>Gestionar Repartidores ({repartidores.length})</span>
          </button>

          <button
            type="button"
            onClick={cargarReportePerdidas}
            style={{
              padding: '6px 12px',
              borderRadius: 7,
              border: '1px solid #fecaca',
              background: '#fef2f2',
              color: '#b91c1c',
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 5
            }}
          >
            <span>⚠️</span>
            <span>Reporte de Pérdidas</span>
          </button>
        </div>
      </div>

      {/* ── TARJETA RESUMEN KPI (MÉTRICAS DEL DÍA) ── */}
      <div style={{
        background: '#fff',
        borderRadius: 12,
        padding: '12px 18px',
        boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
        gap: '12px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ width: 38, height: 38, borderRadius: 8, background: '#eff6ff', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>
            📦
          </div>
          <div>
            <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>Total Piezas a Cargar</div>
            <div style={{ fontSize: 17, fontWeight: 800, color: '#0f172a' }}>{resumenKPIs.totalPiezasMobiliario} <span style={{ fontSize: 11, fontWeight: 500, color: '#64748b' }}>unidades</span></div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ width: 38, height: 38, borderRadius: 8, background: '#f5f3ff', color: '#7c3aed', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>
            🚚
          </div>
          <div>
            <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>Reservas a Entregar</div>
            <div style={{ fontSize: 17, fontWeight: 800, color: '#0f172a' }}>{resumenKPIs.totalReservas} <span style={{ fontSize: 11, fontWeight: 500, color: '#64748b' }}>eventos</span></div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ width: 38, height: 38, borderRadius: 8, background: '#ecfdf5', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>
            ✅
          </div>
          <div>
            <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>Progreso de Carga</div>
            <div style={{ fontSize: 17, fontWeight: 800, color: '#059669' }}>
              {resumenKPIs.itemsVerificados} / {resumenKPIs.totalArticulosDistintos}
              <span style={{ fontSize: 11, fontWeight: 500, color: '#64748b', marginLeft: 4 }}>
                ({resumenKPIs.totalArticulosDistintos > 0 ? Math.round((resumenKPIs.itemsVerificados / resumenKPIs.totalArticulosDistintos) * 100) : 0}%)
              </span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ width: 38, height: 38, borderRadius: 8, background: resumenKPIs.totalCobrarDia > 0 ? '#fff7ed' : '#f0fdf4', color: resumenKPIs.totalCobrarDia > 0 ? '#ea580c' : '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>
            💵
          </div>
          <div>
            <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>Cobros en Entrega</div>
            <div style={{ fontSize: 17, fontWeight: 800, color: resumenKPIs.totalCobrarDia > 0 ? '#ea580c' : '#16a34a' }}>
              ${resumenKPIs.totalCobrarDia.toFixed(2)}
            </div>
          </div>
        </div>
      </div>

      {/* ════════════════════════════════════════════════════════════════════════════════
          VISTA 1: CONSOLIDADO GENERAL (LISTA DE CARGA DE BODEGA / PICKING)
      ════════════════════════════════════════════════════════════════════════════════ */}
      {vista === 'consolidado' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Subcabecera de la lista con filtros rápidos y controles de checklist */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '8px',
            padding: '0 4px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>
                Artículos a Despachar ({itemsConsolidados.length}):
              </span>
              {filtroProvincia !== 'todas' && (
                <span style={{
                  fontSize: 11,
                  fontWeight: 700,
                  background: filtroProvincia === 'Panamá Oeste' ? '#f3e8ff' : '#e0f2fe',
                  color: filtroProvincia === 'Panamá Oeste' ? '#6b21a8' : '#0369a1',
                  padding: '2px 8px',
                  borderRadius: 6,
                  border: `1px solid ${filtroProvincia === 'Panamá Oeste' ? '#d8b4fe' : '#bae6fd'}`
                }}>
                  📍 {filtroProvincia}
                </span>
              )}
              <div style={{ display: 'flex', gap: 4, background: '#e2e8f0', padding: 2, borderRadius: 6 }}>
                <button
                  type="button"
                  onClick={() => setFiltroTipoItem('todos')}
                  style={{
                    padding: '3px 8px',
                    borderRadius: 4,
                    border: 'none',
                    background: filtroTipoItem === 'todos' ? '#fff' : 'transparent',
                    fontSize: 10,
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  Todos
                </button>
                <button
                  type="button"
                  onClick={() => setFiltroTipoItem('mobiliario')}
                  style={{
                    padding: '3px 8px',
                    borderRadius: 4,
                    border: 'none',
                    background: filtroTipoItem === 'mobiliario' ? '#fff' : 'transparent',
                    fontSize: 10,
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  🪑 Solo Mobiliario
                </button>
                <button
                  type="button"
                  onClick={() => setFiltroTipoItem('servicios')}
                  style={{
                    padding: '3px 8px',
                    borderRadius: 4,
                    border: 'none',
                    background: filtroTipoItem === 'servicios' ? '#fff' : 'transparent',
                    fontSize: 10,
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  🚚 Fletes / Servicios
                </button>
              </div>
            </div>

            {/* Acciones de Checklist */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <button
                type="button"
                onClick={() => marcarTodosChecklist(true)}
                style={{
                  padding: '4px 10px',
                  borderRadius: 6,
                  border: '1px solid #bbf7d0',
                  background: '#f0fdf4',
                  color: '#166534',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                ✓ Marcar todos cargados
              </button>
              <button
                type="button"
                onClick={() => marcarTodosChecklist(false)}
                style={{
                  padding: '4px 10px',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  background: '#fff',
                  color: '#64748b',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Reiniciar checklist
              </button>
            </div>
          </div>

          {/* Tabla o Listado de Artículos Consolidados */}
          {itemsConsolidados.length > 0 ? (
            <div style={{
              background: '#fff',
              borderRadius: 12,
              boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
              overflow: 'hidden'
            }}>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', fontSize: 11, color: '#475569', textTransform: 'uppercase' }}>
                      <th style={{ padding: '10px 14px', width: 44, textAlign: 'center' }}>Check</th>
                      <th style={{ padding: '10px 14px', width: 80, textAlign: 'center' }}>Total</th>
                      <th style={{ padding: '10px 14px' }}>Mobiliario / Artículo</th>
                      <th style={{ padding: '10px 14px' }}>Desglose por Reserva (Origen)</th>
                      <th style={{ padding: '10px 14px', width: 140, textAlign: 'right' }}>Stock en Bodega</th>
                    </tr>
                  </thead>
                  <tbody>
                    {itemsConsolidados.map((it, idx) => {
                      const checked = !!checklist[it.key];
                      const stockInsuficiente = (it.stockDisponible !== null && it.stockDisponible < it.cantidadTotal);

                      return (
                        <tr
                          key={it.key || idx}
                          onClick={() => toggleCheck(it.key)}
                          style={{
                            borderBottom: '1px solid #f1f5f9',
                            background: checked ? '#f0fdf4' : (idx % 2 === 0 ? '#fff' : '#fafafa'),
                            cursor: 'pointer',
                            transition: 'background 0.15s ease'
                          }}
                        >
                          {/* Checkbox para Picking / Carga en Camión */}
                          <td style={{ padding: '10px 14px', textAlign: 'center' }} onClick={e => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleCheck(it.key)}
                              style={{ width: 18, height: 18, cursor: 'pointer', accentColor: '#16a34a' }}
                            />
                          </td>

                          {/* Cantidad Total Resumida */}
                          <td style={{ padding: '10px 14px', textAlign: 'center' }}>
                            <span style={{
                              display: 'inline-block',
                              padding: '4px 10px',
                              borderRadius: 8,
                              background: checked ? '#bbf7d0' : '#dbeafe',
                              color: checked ? '#14532d' : '#1e40af',
                              fontSize: 15,
                              fontWeight: 800,
                              minWidth: 28,
                              boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
                            }}>
                              {it.cantidadTotal}
                            </span>
                          </td>

                          {/* Nombre del Mueble y Categoría */}
                          <td style={{ padding: '10px 14px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span style={{
                                fontWeight: 700,
                                fontSize: 13,
                                color: checked ? '#15803d' : '#0f172a',
                                textDecoration: checked ? 'line-through' : 'none'
                              }}>
                                {it.nombre}
                              </span>
                              {it.esServicio && (
                                <span style={{ fontSize: 10, background: '#fef3c7', color: '#92400e', padding: '1px 6px', borderRadius: 4, fontWeight: 700 }}>
                                  Servicio
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                              {it.categoria || 'General'}
                            </div>
                          </td>

                          {/* Desglose por Reserva (Chips) */}
                          <td style={{ padding: '10px 14px' }}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                              {it.reservas.map((rDet, rIdx) => (
                                <span
                                  key={rIdx}
                                  title={`${rDet.cliente} - ${rDet.direccion}`}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    padding: '2px 8px',
                                    borderRadius: 6,
                                    background: '#f1f5f9',
                                    border: '1px solid #e2e8f0',
                                    fontSize: 11,
                                    color: '#334155'
                                  }}
                                >
                                  <strong style={{ color: '#1e40af' }}>x{rDet.cantidad}</strong>
                                  <span>{rDet.alias}</span>
                                  <span style={{ fontSize: 9.5, color: '#64748b' }}>({rDet.origen})</span>
                                </span>
                              ))}
                            </div>
                          </td>

                          {/* Stock en Bodega */}
                          <td style={{ padding: '10px 14px', textAlign: 'right', fontSize: 11 }}>
                            {it.stockDisponible !== null ? (
                              <div>
                                <span style={{
                                  fontWeight: 700,
                                  color: stockInsuficiente ? '#dc2626' : '#16a34a'
                                }}>
                                  {it.stockDisponible} en bodega
                                </span>
                                {stockInsuficiente && (
                                  <div style={{ fontSize: 9.5, color: '#dc2626', fontWeight: 600 }}>
                                    ⚠️ Stock ajustado
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span style={{ color: '#94a3b8' }}>-</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div style={{
              background: '#fff',
              borderRadius: 12,
              padding: '40px 20px',
              textAlign: 'center',
              boxShadow: '0 1px 4px rgba(0,0,0,0.06)'
            }}>
              <div style={{ fontSize: 36, marginBottom: 10 }}>🚚</div>
              <h3 style={{ margin: '0 0 6px 0', fontSize: 16, color: '#1e293b' }}>
                No hay mobiliario para despachar en esta fecha
              </h3>
              <p style={{ margin: '0 0 16px 0', color: '#64748b', fontSize: 12 }}>
                {busqueda ? 'No se encontraron resultados con el filtro actual.' : `El día ${dayNamesSpanish[fechaRef.getDay()]}, ${fechaRef.getDate()} de ${monthNamesSpanish[fechaRef.getMonth()]} no tiene reservas programadas.`}
              </p>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                <button
                  type="button"
                  onClick={() => setFechaRef(new Date())}
                  style={{
                    padding: '6px 14px',
                    borderRadius: 6,
                    border: '1px solid #4a6cf7',
                    background: '#4a6cf7',
                    color: '#fff',
                    fontWeight: 600,
                    fontSize: 12,
                    cursor: 'pointer'
                  }}
                >
                  Ir al día de Hoy
                </button>
                {busqueda && (
                  <button
                    type="button"
                    onClick={() => setBusqueda('')}
                    style={{
                      padding: '6px 14px',
                      borderRadius: 6,
                      border: '1px solid #cbd5e1',
                      background: '#fff',
                      color: '#475569',
                      fontWeight: 600,
                      fontSize: 12,
                      cursor: 'pointer'
                    }}
                  >
                    Limpiar Búsqueda
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════════════════
          VISTA 2: DESGLOSE POR RESERVA / RUTA DE ENTREGA
      ════════════════════════════════════════════════════════════════════════════════ */}
      {vista === 'por_reserva' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {reservasDelDia.length > 0 ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '12px' }}>
              {reservasDelDia.map(r => {
                const totalReserva = parseFloat(r.total || 0);
                const abonosPagados = parseFloat(r.total_pagado || 0) || (r.pagos || []).reduce((s, p) => s + parseFloat(p.monto || 0), 0);
                const abonoExtra = parseFloat(r.contrato_abono_extra || 0);
                const saldo = Math.max(0, totalReserva - (abonosPagados + abonoExtra));
                const cleanPhone = (r.telefono_cliente || '').replace(/^\+?507\s*/, '').trim();

                return (
                  <div
                    key={r.id}
                    style={{
                      background: '#fff',
                      borderRadius: 12,
                      padding: '14px',
                      boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
                      border: '1px solid #e2e8f0',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px'
                    }}
                  >
                    {/* Encabezado Tarjeta */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: 14, color: '#0f172a' }}>
                          {r.alias_cliente || r.nombre_cliente}
                        </div>
                        <div style={{ fontSize: 11, color: '#64748b' }}>
                          Cliente: <b>{r.nombre_cliente}</b>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <span style={{
                          padding: '3px 8px',
                          borderRadius: 6,
                          fontSize: 10,
                          fontWeight: 700,
                          background: (r.provincia === 'Panamá Oeste' ? '#f3e8ff' : '#e0f2fe'),
                          color: (r.provincia === 'Panamá Oeste' ? '#6b21a8' : '#0369a1'),
                          border: `1px solid ${r.provincia === 'Panamá Oeste' ? '#d8b4fe' : '#bae6fd'}`
                        }}>
                          📍 {r.provincia || 'Panamá'}
                        </span>
                        <span style={{
                          padding: '3px 8px',
                          borderRadius: 6,
                          fontSize: 10,
                          fontWeight: 800,
                          textTransform: 'uppercase',
                          background: r.estado === 'activa' ? '#dcfce7' : r.estado === 'confirmada' ? '#dbeafe' : '#fef3c7',
                          color: r.estado === 'activa' ? '#15803d' : r.estado === 'confirmada' ? '#1e40af' : '#b45309'
                        }}>
                          {r.estado}
                        </span>
                      </div>
                    </div>

                    {/* Dirección de Entrega y Enlace de Maps */}
                    <div style={{ background: '#f8fafc', padding: '8px 10px', borderRadius: 8, fontSize: 11, border: '1px solid #f1f5f9' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
                        <span style={{ fontWeight: 700, color: '#334155' }}>📍 Dirección de Entrega:</span>
                        {r.direccion_entrega && (
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.direccion_entrega)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ fontSize: 10, color: '#2563eb', textDecoration: 'none', fontWeight: 600 }}
                          >
                            Abrir Maps ↗
                          </a>
                        )}
                      </div>
                      <div style={{ color: r.direccion_entrega ? '#0f172a' : '#94a3b8' }}>
                        {r.direccion_entrega || 'No especificada'}
                      </div>
                    </div>

                    {/* Contacto y WhatsApp */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span>📞 Tel:</span>
                        <a href={`tel:${cleanPhone}`} style={{ color: '#0f172a', fontWeight: 600, textDecoration: 'none' }}>
                          {cleanPhone || 'Sin teléfono'}
                        </a>
                      </div>
                      {cleanPhone && (
                        <a
                          href={`https://wa.me/507${cleanPhone}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            padding: '3px 8px',
                            borderRadius: 6,
                            background: '#22c55e',
                            color: '#fff',
                            textDecoration: 'none',
                            fontSize: 10,
                            fontWeight: 700,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4
                          }}
                        >
                          <span>💬 WhatsApp</span>
                        </a>
                      )}
                    </div>

                    {/* Fechas de Entrega y Retiro Programado (Siempre al día siguiente) */}
                    <div style={{
                      background: '#f8fafc',
                      padding: '6px 10px',
                      borderRadius: 8,
                      fontSize: 11,
                      color: '#334155',
                      border: '1px solid #edf2f7',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 4
                    }}>
                      <span>🚚 Entrega: <strong>{r.fecha_inicio ? String(r.fecha_inicio).substring(0, 10) : ''}</strong></span>
                      <span>🔄 Retiro Programado: <strong style={{ color: '#0369a1' }}>{(() => {
                        const f = r.fecha_fin || r.fecha_inicio;
                        if (!f) return '';
                        const d = new Date(typeof f === 'string' && f.length === 10 ? `${f}T12:00:00` : f);
                        d.setDate(d.getDate() + 1);
                        return formatYYYYMMDD(d);
                      })()}</strong> <span style={{ fontSize: 9.5, color: '#64748b' }}>(al día siguiente)</span></span>
                    </div>

                    {/* Saldo y Estado de Pago para el Chofer */}
                    <div style={{
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: saldo > 0 ? '#fff7ed' : '#f0fdf4',
                      border: `1px solid ${saldo > 0 ? '#ffedd5' : '#dcfce7'}`,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: 11
                    }}>
                      <span style={{ fontWeight: 600, color: saldo > 0 ? '#9a3412' : '#166534' }}>
                        {saldo > 0 ? '⚠️ Cobrar en Entrega:' : '✅ Estado de Pago:'}
                      </span>
                      <strong style={{ fontSize: 13, color: saldo > 0 ? '#c2410c' : '#15803d' }}>
                        {saldo > 0 ? `$${saldo.toFixed(2)}` : '100% Pagado'}
                      </strong>
                    </div>

                    {/* Lista de Mobiliario y Combos de esta reserva */}
                    <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: '8px' }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: '#475569', marginBottom: 6 }}>
                        Mobiliario a Entregar:
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {(r.items || []).slice().sort((a, b) => {
                          const aEsCombo = !!a.combo_id;
                          const bEsCombo = !!b.combo_id;
                          if (aEsCombo && !bEsCombo) return -1;
                          if (!aEsCombo && bEsCombo) return 1;
                          return (a.nombre || a.mueble || '').localeCompare(b.nombre || b.mueble || '', 'es', { sensitivity: 'base' });
                        }).map((it, itIdx) => {
                          const isCombo = !!it.combo_id;
                          let comps = (it.componentes && it.componentes.length > 0) ? it.componentes : null;
                          if (isCombo && !comps) {
                            const cObj = combos.find(c => c.id === it.combo_id);
                            if (cObj && cObj.items) comps = cObj.items;
                          }

                          return (
                            <div key={itIdx} style={{ fontSize: 11, color: '#1e293b' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ fontWeight: 800, color: '#2563eb' }}>{it.cantidad}x</span>
                                <span style={{ fontWeight: 600 }}>{it.nombre || it.mueble}</span>
                                {isCombo && <span style={{ fontSize: 9.5, background: '#ede9fe', color: '#6d28d9', padding: '1px 5px', borderRadius: 4 }}>Combo</span>}
                              </div>

                              {/* Componentes del combo desglosados */}
                              {isCombo && comps && (
                                <div style={{ paddingLeft: 18, marginTop: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
                                  {[...comps]
                                    .sort((a, b) => (a.nombre || a.mueble_nombre || '').localeCompare(b.nombre || b.mueble_nombre || '', 'es', { sensitivity: 'base' }))
                                    .map((cp, cpIdx) => (
                                      <div key={cpIdx} style={{ fontSize: 10, color: '#64748b' }}>
                                        └─ {cp.cantidad * it.cantidad}x {cp.nombre}
                                      </div>
                                    ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Notas de entrega si existen */}
                    {r.notas && (
                      <div style={{ fontSize: 10.5, color: '#475569', background: '#f8fafc', padding: '6px 8px', borderRadius: 6, fontStyle: 'italic' }}>
                        📝 {r.notas}
                      </div>
                    )}

                    {/* Control de Despacho y Asignación de Repartidores */}
                    <div style={{
                      background: '#f8fafc',
                      borderRadius: 10,
                      border: '1px solid #e2e8f0',
                      padding: '10px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                      marginTop: 4
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: 11, fontWeight: 800, color: '#334155', display: 'flex', alignItems: 'center', gap: 4 }}>
                          <span>🚚</span>
                          <span>Estado Despacho:</span>
                        </span>
                        <span style={{
                          padding: '2px 7px',
                          borderRadius: 6,
                          fontSize: 10.5,
                          fontWeight: 700,
                          background: r.estado_despacho === 'cargado' ? '#fef3c7'
                            : r.estado_despacho === 'entregado' ? '#e0f2fe'
                            : r.estado_despacho === 'retirado' ? '#dcfce7'
                            : r.estado_despacho === 'retirado_con_faltantes' ? '#fee2e2'
                            : '#f1f5f9',
                          color: r.estado_despacho === 'cargado' ? '#b45309'
                            : r.estado_despacho === 'entregado' ? '#0369a1'
                            : r.estado_despacho === 'retirado' ? '#15803d'
                            : r.estado_despacho === 'retirado_con_faltantes' ? '#b91c1c'
                            : '#475569',
                          border: '1px solid rgba(0,0,0,0.06)'
                        }}>
                          {r.estado_despacho === 'cargado' ? '📦 Cargado en Bodega'
                            : r.estado_despacho === 'entregado' ? '🚚 Entregado al Cliente'
                            : r.estado_despacho === 'retirado' ? '✅ Retirado Completo'
                            : r.estado_despacho === 'retirado_con_faltantes' ? '⚠️ Retirado con Faltantes'
                            : '⏳ Pendiente de Carga'}
                        </span>
                      </div>

                      {/* Selectores de Repartidores para Carga/Entrega y Retiro por separado */}
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                        <div>
                          <label style={{ display: 'block', fontSize: 10, fontWeight: 700, color: '#64748b', marginBottom: 2 }}>
                            🚚 Carga y Entrega:
                          </label>
                          <select
                            disabled={asignandoId === r.id}
                            value={r.repartidor_entrega_id || ''}
                            onChange={(e) => asignarRepartidores(r.id, e.target.value, r.repartidor_retiro_id)}
                            style={{
                              width: '100%',
                              padding: '4px 6px',
                              borderRadius: 6,
                              border: '1px solid #cbd5e1',
                              fontSize: 11,
                              background: '#fff',
                              color: '#0f172a'
                            }}
                          >
                            <option value="">-- Sin asignar --</option>
                            {repartidores.map(rep => (
                              <option key={rep.id} value={rep.id}>
                                {rep.nombre}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: 10, fontWeight: 700, color: '#64748b', marginBottom: 2 }}>
                            🔄 Retiro:
                          </label>
                          <select
                            disabled={asignandoId === r.id}
                            value={r.repartidor_retiro_id || ''}
                            onChange={(e) => asignarRepartidores(r.id, r.repartidor_entrega_id, e.target.value)}
                            style={{
                              width: '100%',
                              padding: '4px 6px',
                              borderRadius: 6,
                              border: '1px solid #cbd5e1',
                              fontSize: 11,
                              background: '#fff',
                              color: '#0f172a'
                            }}
                          >
                            <option value="">-- Sin asignar --</option>
                            {repartidores.map(rep => (
                              <option key={rep.id} value={rep.id}>
                                {rep.nombre}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Enlace para ver Historial de los 3 pasos */}
                      <button
                        type="button"
                        onClick={() => setModalHistorialReserva(r)}
                        style={{
                          background: '#fff',
                          border: '1px solid #cbd5e1',
                          borderRadius: 6,
                          padding: '4px 8px',
                          fontSize: 11,
                          fontWeight: 600,
                          color: '#0284c7',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 4
                        }}
                      >
                        📜 Ver Historial de 3 Pasos ({r.despacho_historial?.length || 0})
                      </button>
                    </div>

                    {/* Botones de acción individual */}
                    <div style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 6, borderTop: '1px solid #f1f5f9' }}>
                      {generarHojaEntregaPDF && (
                        <button
                          type="button"
                          onClick={() => generarHojaEntregaPDF(r, r.items || [], combos, config, terminos)}
                          style={{
                            flex: 1,
                            padding: '6px 8px',
                            borderRadius: 6,
                            border: '1px solid #8b5cf6',
                            background: '#f5f3ff',
                            color: '#7c3aed',
                            fontSize: 11,
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 4
                          }}
                          title="Imprimir Hoja de Entrega individual"
                        >
                          <span>🚚</span>
                          <span>Hoja Entrega</span>
                        </button>
                      )}

                      {onAbrirEditarReserva && (
                        <button
                          type="button"
                          onClick={() => onAbrirEditarReserva(r)}
                          style={{
                            padding: '6px 10px',
                            borderRadius: 6,
                            border: '1px solid #cbd5e1',
                            background: '#fff',
                            color: '#334155',
                            fontSize: 11,
                            fontWeight: 600,
                            cursor: 'pointer'
                          }}
                          title="Editar Reserva"
                        >
                          ✏️
                        </button>
                      )}

                      {onAbrirPagos && (
                        <button
                          type="button"
                          onClick={() => onAbrirPagos(r)}
                          style={{
                            padding: '6px 10px',
                            borderRadius: 6,
                            border: '1px solid #bbf7d0',
                            background: '#f0fdf4',
                            color: '#16a34a',
                            fontSize: 11,
                            fontWeight: 600,
                            cursor: 'pointer'
                          }}
                          title="Ver / Registrar Pagos"
                        >
                          💳
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{
              background: '#fff',
              borderRadius: 12,
              padding: '40px 20px',
              textAlign: 'center',
              boxShadow: '0 1px 4px rgba(0,0,0,0.06)'
            }}>
              <div style={{ fontSize: 36, marginBottom: 10 }}>🚚</div>
              <h3 style={{ margin: '0 0 6px 0', fontSize: 16, color: '#1e293b' }}>
                No hay entregas registradas para esta fecha
              </h3>
              <p style={{ margin: '0 0 16px 0', color: '#64748b', fontSize: 12 }}>
                Cambia la fecha o ajusta los filtros para visualizar reservas de otros días.
              </p>
              <button
                type="button"
                onClick={() => setFechaRef(new Date())}
                style={{
                  padding: '6px 14px',
                  borderRadius: 6,
                  border: '1px solid #4a6cf7',
                  background: '#4a6cf7',
                  color: '#fff',
                  fontWeight: 600,
                  fontSize: 12,
                  cursor: 'pointer'
                }}
              >
                Ir al día de Hoy
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── MODAL 1: GESTIÓN DE REPARTIDORES ── */}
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
            maxWidth: 620,
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)',
            overflow: 'hidden'
          }}>
            <div style={{ padding: '1.25rem 1.5rem', background: '#0f172a', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>
                  👥 Gestión de Repartidores & Despachadores
                </h3>
                <p style={{ margin: '2px 0 0 0', fontSize: 12, color: '#94a3b8' }}>
                  Crea y administra el personal para la app de entregas y retiros
                </p>
              </div>
              <button
                onClick={() => setModalRepartidores(false)}
                style={{ background: 'transparent', border: 'none', color: '#ffffff', fontSize: 18, cursor: 'pointer', fontWeight: 800 }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: '1.25rem 1.5rem', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Formulario Crear/Editar Repartidor */}
              <form onSubmit={guardarRepartidor} style={{ background: '#f8fafc', padding: '14px', borderRadius: 12, border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#1e293b', marginBottom: 10 }}>
                  {formRepartidor.id ? '✏️ Editar Repartidor' : '➕ Nuevo Repartidor'}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, marginBottom: 10 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', marginBottom: 3 }}>
                      Usuario / Nombre del Repartidor *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ej. carlos o Juan Pérez"
                      value={formRepartidor.nombre}
                      onChange={e => setFormRepartidor({ ...formRepartidor, nombre: e.target.value })}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12.5, boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', marginBottom: 3 }}>
                      {formRepartidor.id ? 'Nueva Contraseña (opcional)' : 'Contraseña de Acceso *'}
                    </label>
                    <input
                      type="text"
                      required={!formRepartidor.id}
                      placeholder={formRepartidor.id ? 'Dejar en blanco para no cambiar' : 'Ej. 123456'}
                      value={formRepartidor.password}
                      onChange={e => setFormRepartidor({ ...formRepartidor, password: e.target.value })}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12.5, boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', marginBottom: 3 }}>
                      Teléfono de Contacto (opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. 6000-0000"
                      value={formRepartidor.telefono}
                      onChange={e => setFormRepartidor({ ...formRepartidor, telefono: e.target.value })}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12.5, boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  {formRepartidor.id && (
                    <button
                      type="button"
                      onClick={() => setFormRepartidor({ id: null, nombre: '', email: '', password: '', telefono: '', activo: true })}
                      style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}
                    >
                      Cancelar Edición
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={guardandoRepartidor}
                    style={{
                      padding: '7px 16px',
                      borderRadius: 6,
                      border: 'none',
                      background: '#0284c7',
                      color: '#fff',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: guardandoRepartidor ? 'not-allowed' : 'pointer'
                    }}
                  >
                    {guardandoRepartidor ? 'Guardando...' : formRepartidor.id ? 'Actualizar Repartidor' : 'Crear Repartidor'}
                  </button>
                </div>
              </form>

              {/* Control de Permisos para Repartidores en la App Móvil */}
              <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 12, padding: '14px' }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#0369a1', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span>⚙️</span>
                  <span>Control de Botones Visibles para los Repartidores en la App Móvil</span>
                </div>
                <p style={{ margin: '0 0 10px 0', fontSize: 11.5, color: '#0284c7' }}>
                  Elige qué accesos rápidos permites que vean los repartidores en sus teléfonos al entregar o retirar:
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#fff', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={config?.repartidor_permite_llamar !== false && config?.repartidor_permite_llamar !== 'false'}
                      onChange={async (e) => {
                        const val = e.target.checked;
                        try {
                          await api.put('/configuracion', { repartidor_permite_llamar: val });
                          toast.success(val ? 'Botón Llamar activado para repartidores' : 'Botón Llamar ocultado para repartidores');
                          if (onRefresh) onRefresh();
                        } catch { toast.error('Error al guardar configuración'); }
                      }}
                      style={{ width: 16, height: 16, cursor: 'pointer' }}
                    />
                    <span>📞 Botón Llamar</span>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#fff', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={config?.repartidor_permite_whatsapp !== false && config?.repartidor_permite_whatsapp !== 'false'}
                      onChange={async (e) => {
                        const val = e.target.checked;
                        try {
                          await api.put('/configuracion', { repartidor_permite_whatsapp: val });
                          toast.success(val ? 'Botón WhatsApp activado para repartidores' : 'Botón WhatsApp ocultado para repartidores');
                          if (onRefresh) onRefresh();
                        } catch { toast.error('Error al guardar configuración'); }
                      }}
                      style={{ width: 16, height: 16, cursor: 'pointer' }}
                    />
                    <span>💬 Botón WhatsApp</span>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#fff', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={config?.repartidor_permite_maps !== false && config?.repartidor_permite_maps !== 'false'}
                      onChange={async (e) => {
                        const val = e.target.checked;
                        try {
                          await api.put('/configuracion', { repartidor_permite_maps: val });
                          toast.success(val ? 'Botón Maps activado para repartidores' : 'Botón Maps ocultado para repartidores');
                          if (onRefresh) onRefresh();
                        } catch { toast.error('Error al guardar configuración'); }
                      }}
                      style={{ width: 16, height: 16, cursor: 'pointer' }}
                    />
                    <span>📍 Botón Maps / Waze</span>
                  </label>
                </div>
              </div>

              {/* Lista de Repartidores Registrados */}
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: '#1e293b', marginBottom: 8 }}>
                  Repartidores Registrados ({repartidores.length})
                </div>

                {repartidores.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '1.5rem', background: '#f8fafc', borderRadius: 8, color: '#64748b', fontSize: 12 }}>
                    No hay repartidores registrados todavía. Crea uno arriba para empezar a asignarle entregas.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {repartidores.map(rep => (
                      <div
                        key={rep.id}
                        style={{
                          background: '#fff',
                          border: '1px solid #e2e8f0',
                          borderRadius: 8,
                          padding: '10px 12px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center'
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 13, color: '#0f172a' }}>
                            {rep.nombre} {rep.rol === 'admin' && <span style={{ fontSize: 10, background: '#e0e7ff', color: '#4338ca', padding: '1px 5px', borderRadius: 4 }}>Admin</span>}
                          </div>
                          <div style={{ fontSize: 11, color: '#64748b' }}>
                            🔑 Usuario para entrar: <strong style={{ color: '#0369a1' }}>{rep.usuario || rep.nombre}</strong> {rep.telefono ? `• 📞 ${rep.telefono}` : ''}
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => setFormRepartidor({ id: rep.id, nombre: rep.nombre, usuario: rep.usuario || rep.nombre, password: '', telefono: rep.telefono || '', activo: rep.activo })}
                            style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#f8fafc', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                          >
                            ✏️ Editar
                          </button>
                          {rep.rol !== 'admin' && (
                            <button
                              type="button"
                              onClick={() => desactivarRepartidor(rep.id)}
                              style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid #fecaca', background: '#fef2f2', color: '#b91c1c', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                            >
                              Desactivar
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div style={{ padding: '10px 1.5rem', background: '#f8fafc', borderTop: '1px solid #e2e8f0', textAlign: 'right' }}>
              <button
                type="button"
                onClick={() => setModalRepartidores(false)}
                style={{ padding: '7px 16px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL 2: REPORTE DE PÉRDIDAS Y MOBILIARIO FALTANTE ── */}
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
            maxWidth: 750,
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)',
            overflow: 'hidden'
          }}>
            <div style={{ padding: '1.25rem 1.5rem', background: '#991b1b', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
                  ⚠️ Reporte de Pérdidas y Mobiliario Faltante
                </h3>
                <p style={{ margin: '2px 0 0 0', fontSize: 12, color: '#fecaca' }}>
                  Auditoría completa de discrepancias detectadas durante los retiros
                </p>
              </div>
              <button
                onClick={() => setModalPerdidas(false)}
                style={{ background: 'transparent', border: 'none', color: '#ffffff', fontSize: 18, cursor: 'pointer', fontWeight: 800 }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: '1.25rem 1.5rem', overflowY: 'auto', flex: 1 }}>
              {cargandoPerdidas ? (
                <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>Cargando reporte de pérdidas...</div>
              ) : listaPerdidas.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '3rem 1rem', background: '#f0fdf4', borderRadius: 12, border: '1px solid #bbf7d0' }}>
                  <div style={{ fontSize: 32, marginBottom: 8 }}>🎉✅</div>
                  <h4 style={{ margin: '0 0 4px 0', color: '#166534', fontSize: 15 }}>No hay pérdidas de mobiliario registradas</h4>
                  <p style={{ margin: 0, color: '#15803d', fontSize: 12 }}>
                    Todos los retiros confirmados hasta el momento se han devuelto al 100% completos.
                  </p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {listaPerdidas.map((item, idx) => (
                    <div
                      key={item.historial_id || idx}
                      style={{
                        background: '#fff',
                        border: '1px solid #fecaca',
                        borderRadius: 10,
                        padding: '12px 14px',
                        boxShadow: '0 2px 4px rgba(185, 28, 28, 0.05)'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                        <div>
                          <div style={{ fontWeight: 800, fontSize: 13.5, color: '#0f172a' }}>
                            {item.nombre_cliente} {item.alias_cliente ? `(${item.alias_cliente})` : ''}
                          </div>
                          <div style={{ fontSize: 11, color: '#64748b' }}>
                            Reserva #{item.reserva_id.slice(0, 8).toUpperCase()} • 📍 {item.provincia || 'Panamá'}
                          </div>
                        </div>
                        <span style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>
                          {new Date(item.fecha_hora).toLocaleString('es-PA')}
                        </span>
                      </div>

                      <div style={{ background: '#fef2f2', padding: '8px 10px', borderRadius: 8, marginBottom: 6 }}>
                        <div style={{ fontSize: 11, fontWeight: 800, color: '#b91c1c', marginBottom: 3 }}>
                          Artículos Faltantes / Perdidos:
                        </div>
                        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 11.5, color: '#991b1b' }}>
                          {(item.faltantes || []).map((f, fIdx) => (
                            <li key={fIdx}>
                              <strong>{f.nombre}</strong>: faltaron <strong>{f.faltante || f.cantidad_esperada}</strong> unidades
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 11, color: '#475569', background: '#f8fafc', padding: '6px 10px', borderRadius: 6 }}>
                        <div>🚚 <strong>Entregó:</strong> {item.entregado_por || 'No asignado'}</div>
                        <div>🔄 <strong>Retiró:</strong> {item.retirado_por || 'No asignado'}</div>
                      </div>

                      {item.observaciones && (
                        <div style={{ fontSize: 11, color: '#475569', marginTop: 4, fontStyle: 'italic' }}>
                          Nota: {item.observaciones}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div style={{ padding: '10px 1.5rem', background: '#f8fafc', borderTop: '1px solid #e2e8f0', textAlign: 'right' }}>
              <button
                type="button"
                onClick={() => setModalPerdidas(false)}
                style={{ padding: '7px 16px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL 3: HISTORIAL DETALLADO DE 3 PASOS DE LA RESERVA ── */}
      {modalHistorialReserva && (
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
            <div style={{ padding: '1.25rem 1.5rem', background: '#0f172a', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>
                  📜 Registro de Procesos: Carga, Entrega y Retiro
                </h3>
                <p style={{ margin: '2px 0 0 0', fontSize: 12, color: '#94a3b8' }}>
                  {modalHistorialReserva.nombre_cliente} (#{modalHistorialReserva.id.slice(0, 8).toUpperCase()})
                </p>
              </div>
              <button
                onClick={() => setModalHistorialReserva(null)}
                style={{ background: 'transparent', border: 'none', color: '#ffffff', fontSize: 18, cursor: 'pointer', fontWeight: 800 }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: '1.25rem 1.5rem', overflowY: 'auto', flex: 1 }}>
              {(!modalHistorialReserva.despacho_historial || modalHistorialReserva.despacho_historial.length === 0) ? (
                <div style={{ textAlign: 'center', padding: '2.5rem 1rem', background: '#f8fafc', borderRadius: 12, color: '#64748b' }}>
                  <div style={{ fontSize: 28, marginBottom: 6 }}>⏳</div>
                  <h4 style={{ margin: '0 0 4px 0', fontSize: 14, color: '#334155' }}>Sin pasos confirmados aún</h4>
                  <p style={{ margin: 0, fontSize: 12 }}>
                    Los procesos se registrarán automáticamente cuando el repartidor confirme la Carga, la Entrega o el Retiro desde la app.
                  </p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {modalHistorialReserva.despacho_historial.map((h, i) => {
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
                          padding: '12px 14px'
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
                            {esCarga ? '📦 1. CARGA EN BODEGA' : esEntrega ? '🚚 2. ENTREGA EN DESTINO' : '🔄 3. RETIRO / RECOGIDA'}
                          </span>
                          <span style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>
                            {fechaStr}
                          </span>
                        </div>

                        <div style={{ fontSize: 12.5, fontWeight: 700, color: '#1e293b', marginTop: 4 }}>
                          Usuario responsable: {h.usuario_nombre || 'Usuario'}
                        </div>

                        {h.observaciones && (
                          <div style={{ fontSize: 12, color: '#475569', marginTop: 6, background: '#fff', padding: '6px 8px', borderRadius: 6, border: '1px solid #edf2f7' }}>
                            Nota: {h.observaciones}
                          </div>
                        )}

                        {h.faltantes && Array.isArray(h.faltantes) && h.faltantes.length > 0 && (
                          <div style={{ marginTop: 8, padding: '8px 10px', background: '#fee2e2', border: '1px solid #fecaca', borderRadius: 6 }}>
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

            <div style={{ padding: '10px 1.5rem', background: '#f8fafc', borderTop: '1px solid #e2e8f0', textAlign: 'right' }}>
              <button
                type="button"
                onClick={() => setModalHistorialReserva(null)}
                style={{ padding: '7px 16px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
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
