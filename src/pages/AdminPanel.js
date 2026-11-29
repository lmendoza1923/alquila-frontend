import { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import api from '../api';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { useConfig, DEFAULT_CONFIG, DEFAULT_WHATSAPP_CONTRATO, normalizarMetodosPago, formatearMetodosPagoTexto } from '../context/ConfigContext';
import ClientesAdmin from './ClientesAdmin';
import SucursalesAdmin from './SucursalesAdmin';
import EntregasAdmin from './EntregasAdmin';
import DespachoAdmin from './DespachoAdmin';

const estadoColor = { pendiente: '#f59e0b', confirmada: '#3b82f6', activa: '#22c55e', completada: '#6b7280', cancelada: '#ef4444' };

const formatFecha = (fechaStr, options) => {
  if (!fechaStr) return '';
  const [yyyy, mm, dd] = fechaStr.substring(0, 10).split('-');
  const date = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
  return date.toLocaleDateString('es', options);
};

const getFechaHoy = () => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const normalizarBusqueda = (txt) =>
  (txt || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

// ─── Generador de Contrato PDF ───────────────────────────────────────────────
function generarContratoPDF(reserva, items, pagos, terminos, abono, todosLosCombos, configEmpresa) {
  const totalPagado = pagos.reduce((s, p) => s + parseFloat(p.monto), 0);
  const abonoExtra = parseFloat(abono) || 0;
  const totalAbono = totalPagado + abonoExtra;
  const saldoPendiente = Math.max(0, parseFloat(reserva.total) - totalAbono);

  const empNombre = configEmpresa?.nombre_empresa || 'Alquila Tu Party';
  const empColor = configEmpresa?.color_primario || '#2563eb';
  
  // Limpiar prefijo +507 o 507 del teléfono
  const cleanPhone = (reserva.telefono_cliente || '').replace(/^\+?507\s*/, '').trim();

  // Fecha del contrato y número de contrato
  const formatearFechaDDMMYYYY = (fStr) => {
    if (!fStr) return '';
    try {
      const parts = fStr.substring(0, 10).split('-');
      if (parts.length === 3 && parts[0].length === 4) {
        return `${parts[2]}/${parts[1]}/${parts[0]}`;
      }
      const dObj = new Date(fStr);
      if (!isNaN(dObj.getTime())) {
        return `${String(dObj.getDate()).padStart(2, '0')}/${String(dObj.getMonth() + 1).padStart(2, '0')}/${dObj.getFullYear()}`;
      }
      return fStr;
    } catch {
      return fStr;
    }
  };

  const hoyD = new Date();
  const diaHoy = String(hoyD.getDate()).padStart(2, '0');
  const mesHoy = String(hoyD.getMonth() + 1).padStart(2, '0');
  const anioHoy = hoyD.getFullYear();
  const fechaContratoStr = `${diaHoy}/${mesHoy}/${anioHoy}`;

  // Número de contrato similar al ejemplo (ej: 07072026-0006)
  const numIdRaw = String(reserva.id || '').replace(/\D/g, '');
  const idPart = (numIdRaw.slice(-4) || reserva.id?.slice(0, 4) || '0001').padStart(4, '0').toUpperCase();
  const numeroContrato = `${diaHoy}${mesHoy}${anioHoy}-${idPart}`;

  // Detalles del evento
  const fechaEntregaStr = formatearFechaDDMMYYYY(reserva.fecha_inicio) || '____/____/________';
  const fechaRecoleccionStr = formatearFechaDDMMYYYY(reserva.fecha_fin) || fechaEntregaStr;

  // Datos opcionales de la empresa (debajo del nombre Alquila Tu Party)
  // Solo se plasman las opciones que fueron rellenadas sin dejar espacios vacíos
  const empDireccion = configEmpresa?.direccion_empresa?.trim() || '';
  const empTelefono = configEmpresa?.telefono_contacto?.trim() || '';
  const empEmail = configEmpresa?.email_contacto?.trim() || '';
  const empInstagram = configEmpresa?.instagram_empresa?.trim() || '';
  const metodosPagoTexto = formatearMetodosPagoTexto(configEmpresa?.metodos_pago);
  const empMetodosPago = metodosPagoTexto || (typeof configEmpresa?.metodos_pago === 'string' ? configEmpresa.metodos_pago.trim() : '');
  const empSitioWeb = configEmpresa?.sitio_web?.trim() || '';

  const lineasEmpresa = [];
  if (empDireccion) {
    lineasEmpresa.push(`<div style="line-height:1.2;margin-bottom:1.5px;">${empDireccion}</div>`);
  }
  if (empTelefono) {
    const celText = (empTelefono.toLowerCase().startsWith('cel') || empTelefono.toLowerCase().startsWith('tel')) ? empTelefono : `Cel: ${empTelefono}`;
    lineasEmpresa.push(`<div style="line-height:1.2;margin-bottom:1.5px;">${celText}</div>`);
  }
  if (empEmail) {
    const emailText = (empEmail.toLowerCase().startsWith('email') || empEmail.toLowerCase().startsWith('correo')) ? empEmail : `Email: ${empEmail}`;
    lineasEmpresa.push(`<div style="line-height:1.2;margin-bottom:1.5px;">${emailText}</div>`);
  }
  if (empInstagram) {
    const instaText = (empInstagram.toLowerCase().startsWith('instagram') || empInstagram.toLowerCase().startsWith('ig')) ? empInstagram : `Instagram: ${empInstagram}`;
    lineasEmpresa.push(`<div style="line-height:1.2;margin-bottom:1.5px;">${instaText}</div>`);
  }
  const metodosArr = normalizarMetodosPago(configEmpresa?.metodos_pago);
  if (metodosArr.length > 0) {
    lineasEmpresa.push(`<div style="line-height:1.2;margin-top:2px;margin-bottom:1px;font-weight:700;color:#334155;">Métodos de pago:</div>`);
    metodosArr.forEach(m => {
      let nombreLimpio = (m.nombre || '').trim();
      const detalleLimpio = (m.detalle || '').trim();
      nombreLimpio = nombreLimpio.replace(/^(métodos?\s+de\s+pago\s*[:\-]?\s*)/i, '').trim();
      if (nombreLimpio && detalleLimpio) {
        const label = nombreLimpio.endsWith(':') ? nombreLimpio : `${nombreLimpio}:`;
        lineasEmpresa.push(`<div style="line-height:1.2;margin-bottom:1.5px;padding-left:4px;">• <strong>${label}</strong> ${detalleLimpio}</div>`);
      } else if (nombreLimpio || detalleLimpio) {
        lineasEmpresa.push(`<div style="line-height:1.2;margin-bottom:1.5px;padding-left:4px;">• ${nombreLimpio || detalleLimpio}</div>`);
      }
    });
  } else if (empMetodosPago) {
    const pagoText = (empMetodosPago.toLowerCase().includes('pago') || empMetodosPago.toLowerCase().includes('método') || empMetodosPago.toLowerCase().includes('metodo')) ? empMetodosPago : `Métodos de pago: ${empMetodosPago}`;
    lineasEmpresa.push(`<div style="line-height:1.2;margin-bottom:1.5px;">${pagoText}</div>`);
  }
  if (empSitioWeb) {
    lineasEmpresa.push(`<div style="line-height:1.2;margin-bottom:1.5px;">${empSitioWeb}</div>`);
  }
  const infoEmpresaHtml = lineasEmpresa.join('');

  // Clasificar en mobiliario y servicios
  const esServicio = (nombre) => {
    const keywords = ['servicio', 'transporte', 'flete', 'montaje', 'armado', 'instalacio', 'envio', 'cargo', 'adicional', 'limpieza', 'deposito', 'depósito', 'garantia', 'garantía', 'decorac'];
    const n = (nombre || '').toLowerCase();
    return keywords.some(k => n.includes(k));
  };

  const mobiliarioItems = items.filter(i => !esServicio(i.nombre || i.mueble));
  // Prioridad: COMBOS primero, luego mobiliario individual por debajo
  mobiliarioItems.sort((a, b) => {
    const aEsCombo = !!a.combo_id;
    const bEsCombo = !!b.combo_id;
    if (aEsCombo && !bEsCombo) return -1;
    if (!aEsCombo && bEsCombo) return 1;
    return (a.nombre || a.mueble || '').localeCompare(b.nombre || b.mueble || '', 'es', { sensitivity: 'base' });
  });
  const servicioItems = items.filter(i => esServicio(i.nombre || i.mueble));

  const subtotalMobiliario = mobiliarioItems.reduce((s, i) => s + parseFloat(i.subtotal || 0), 0);
  const subtotalServicios = servicioItems.reduce((s, i) => s + parseFloat(i.subtotal || 0), 0);

  const obtenerCodigo = (nombre, esServ = false) => {
    if (esServ) return 'N/A';
    const limpio = (nombre || '')
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    return limpio.slice(0, 8) || 'ART01';
  };

  // Generar filas para Mobiliario
  const filasMobiliarioArray = [];
  mobiliarioItems.forEach((i, idx) => {
    const unitPrice = i.cantidad > 0 ? (parseFloat(i.subtotal || 0) / i.cantidad) : 0;
    const cod = i.codigo || obtenerCodigo(i.nombre || i.mueble, false);
    const obs = i.observaciones || i.estado_item || '';
    
    filasMobiliarioArray.push(`<tr>
      <td style="padding:2.5px 4px;text-align:center;border:1px solid #000;font-weight:700;">${idx + 1}</td>
      <td style="padding:2.5px 4px;text-align:center;border:1px solid #000;font-weight:600;">${i.cantidad}</td>
      <td style="padding:2.5px 6px;border:1px solid #000;font-weight:700;text-transform:uppercase;">${i.nombre || i.mueble || ''}</td>
      <td style="padding:2.5px 6px;text-align:center;border:1px solid #000;">${obs}</td>
      <td style="padding:2.5px 4px;text-align:center;border:1px solid #000;font-weight:600;">${cod}</td>
      <td style="padding:2.5px 6px;text-align:right;border:1px solid #000;">$${unitPrice.toFixed(2)}</td>
      <td style="padding:2.5px 6px;text-align:right;border:1px solid #000;font-weight:600;">$${parseFloat(i.subtotal || 0).toFixed(2)}</td>
    </tr>`);

    if (i.combo_id && todosLosCombos) {
      const componentesCombo = ((i.componentes && i.componentes.length > 0)
        ? [...i.componentes]
        : (() => {
            const comboObj = todosLosCombos.find(c => c.id === i.combo_id);
            return comboObj ? [...(comboObj.items || [])] : [];
          })()
      ).sort((a, b) => (a.nombre || a.mueble_nombre || '').localeCompare(b.nombre || b.mueble_nombre || '', 'es', { sensitivity: 'base' }));

      componentesCombo.forEach(ci => {
        const compCant = ci.cantidad * i.cantidad;
        const compCod = obtenerCodigo(ci.nombre, false);
        const compObs = ci.observaciones || '';
        filasMobiliarioArray.push(`<tr style="font-size:7.5px;color:#475569;">
          <td style="padding:1.5px 4px;text-align:center;border:1px solid #000;"></td>
          <td style="padding:1.5px 4px;text-align:center;border:1px solid #000;">${compCant}</td>
          <td style="padding:1.5px 6px 1.5px 14px;border:1px solid #000;">└─ ${ci.nombre}</td>
          <td style="padding:1.5px 6px;text-align:center;border:1px solid #000;">${compObs}</td>
          <td style="padding:1.5px 4px;text-align:center;border:1px solid #000;">${compCod}</td>
          <td style="padding:1.5px 6px;text-align:right;border:1px solid #000;color:#888;">—</td>
          <td style="padding:1.5px 6px;text-align:right;border:1px solid #000;color:#888;">—</td>
        </tr>`);
      });
    }
  });

  const filasMuebles = filasMobiliarioArray.length > 0 ? filasMobiliarioArray.join('') : `<tr>
    <td style="padding:2.5px 4px;text-align:center;border:1px solid #000;">-</td>
    <td style="padding:2.5px 4px;text-align:center;border:1px solid #000;">-</td>
    <td style="padding:2.5px 6px;border:1px solid #000;color:#64748b;font-style:italic;">Sin artículos</td>
    <td style="padding:2.5px 6px;text-align:center;border:1px solid #000;"></td>
    <td style="padding:2.5px 4px;text-align:center;border:1px solid #000;">N/A</td>
    <td style="padding:2.5px 6px;text-align:right;border:1px solid #000;">$0.00</td>
    <td style="padding:2.5px 6px;text-align:right;border:1px solid #000;">$0.00</td>
  </tr>`;

  // Generar filas para Servicios Adicionales
  const filasServicios = servicioItems.length > 0 ? servicioItems.map((i, idx) => {
    const unitPrice = i.cantidad > 0 ? (parseFloat(i.subtotal || 0) / i.cantidad) : 0;
    const cod = i.codigo || obtenerCodigo(i.nombre || i.mueble, true);
    const obs = i.observaciones || i.estado_item || '';
    return `<tr>
      <td style="padding:2.5px 4px;text-align:center;border:1px solid #000;font-weight:700;">${idx + 1}</td>
      <td style="padding:2.5px 4px;text-align:center;border:1px solid #000;font-weight:600;">${i.cantidad}</td>
      <td style="padding:2.5px 6px;border:1px solid #000;font-weight:700;text-transform:uppercase;">${i.nombre || i.mueble || ''}</td>
      <td style="padding:2.5px 6px;text-align:center;border:1px solid #000;">${obs}</td>
      <td style="padding:2.5px 4px;text-align:center;border:1px solid #000;font-weight:600;">${cod}</td>
      <td style="padding:2.5px 6px;text-align:right;border:1px solid #000;">$${unitPrice.toFixed(2)}</td>
      <td style="padding:2.5px 6px;text-align:right;border:1px solid #000;font-weight:600;">$${parseFloat(i.subtotal || 0).toFixed(2)}</td>
    </tr>`;
  }).join('') : `<tr>
    <td style="padding:2.5px 4px;text-align:center;border:1px solid #000;color:#64748b;">-</td>
    <td style="padding:2.5px 4px;text-align:center;border:1px solid #000;color:#64748b;">-</td>
    <td style="padding:2.5px 6px;border:1px solid #000;color:#64748b;font-style:italic;">Sin servicios adicionales</td>
    <td style="padding:2.5px 6px;text-align:center;border:1px solid #000;color:#64748b;"></td>
    <td style="padding:2.5px 4px;text-align:center;border:1px solid #000;color:#64748b;">N/A</td>
    <td style="padding:2.5px 6px;text-align:right;border:1px solid #000;color:#64748b;">$0.00</td>
    <td style="padding:2.5px 6px;text-align:right;border:1px solid #000;color:#64748b;">$0.00</td>
  </tr>`;

  // Términos y condiciones numerados como en la imagen
  const terminosPredeterminados = [
    'El equipo se alquila con un horario definido entre el cliente y la empresa.',
    'El equipo rentado debe permanecer en la ubicación especificada en el contrato. Cualquier traslado no autorizado puede resultar en cargos adicionales y el cliente será responsable por cualquier daño durante el traslado.',
    'No se permite realizar modificaciones al equipo rentado. Cualquier decoración debe ser removible y no debe causar daños. No se permite el uso de clavos, grapas, pegamentos o cualquier material que pueda dañar el equipo.',
    'El cliente es responsable por cualquier daño, pérdida o robo del equipo durante el período de renta. Los costos de reparación o reemplazo serán evaluados por la empresa y deberán ser cubiertos por el cliente.',
    'Los anticipos realizados no son reembolsables bajo ninguna circunstancia.'
  ];

  let terminosHtml = '';
  if (terminos && terminos.trim()) {
    const lineasT = terminos.split('\n').filter(l => l.trim().length > 0);
    terminosHtml = lineasT.map((l, idx) => {
      const sinNumero = l.replace(/^\d+[\.\-\)]\s*/, '');
      return `<div style="margin-bottom:2px;"><b>${idx + 1}.</b> ${sinNumero}</div>`;
    }).join('');
  } else {
    terminosHtml = terminosPredeterminados.map((t, idx) => `
      <div style="margin-bottom:2px;"><b>${idx + 1}.</b> ${t}</div>
    `).join('');
  }

  const htmlContrato = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0">
<title>Contrato ${numeroContrato}</title>
<style>
  @page { size: portrait; margin: 8mm 10mm; }
  html, body { width: 100%; margin: 0; padding: 0; background: #fff; -webkit-text-size-adjust: 100%; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #0f172a; line-height: 1.25; font-size: 9px; }
  .page { max-width: 740px; width: 100%; margin: 0 auto; padding: 6px 12px; box-sizing: border-box; }
  .section-bar { background-color: ${empColor}; color: #ffffff; font-weight: 800; font-size: 9.5px; padding: 3px 6px; text-transform: uppercase; letter-spacing: 0.5px; margin-top: 8px; margin-bottom: 0; }
  table { width: 100%; border-collapse: collapse; font-size: 8.5px; margin-bottom: 0; border: 1px solid #000; table-layout: fixed; }
  th { padding: 3px 4px; text-align: center; border-right: 1px solid #000; font-weight: 800; text-transform: uppercase; font-size: 8.5px; background: #fff; word-wrap: break-word; overflow-wrap: break-word; }
  td { padding: 2.5px 5px; word-wrap: break-word; overflow-wrap: break-word; }
  .col-num { width: 28px; }
  .col-cant { width: 42px; }
  .col-desc { width: auto; }
  .col-obs { width: 130px; }
  .col-cod { width: 85px; }
  .col-punit { width: 72px; }
  .col-imp { width: 72px; }
  .no-print { display: flex; }
  @media screen and (max-width: 768px) {
    body { font-size: 11.5px; }
    .page { max-width: 100%; width: 100%; min-height: 100vh; padding: 10px 8px; }
    .no-print { position: sticky; top: 0; z-index: 50; padding: 10px 10px !important; flex-wrap: wrap; gap: 8px; }
    .contrato-header { flex-direction: column-reverse !important; gap: 8px !important; }
    .contrato-header > div { max-width: 100% !important; width: 100% !important; }
    .section-bar { font-size: 11px; padding: 5px 8px; }
    table { font-size: 10px; }
    th { font-size: 9px; padding: 4px 2px !important; }
    td { font-size: 9.5px; padding: 4px 3px !important; }
    .col-num { width: 6% !important; }
    .col-cant { width: 9% !important; }
    .col-desc { width: 27% !important; }
    .col-obs { width: 19% !important; }
    .col-cod { width: 13% !important; }
    .col-punit { width: 13% !important; }
    .col-imp { width: 13% !important; }
  }
  @media print { 
    .no-print { display: none !important; }
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; font-size: 9px; }
    .page { padding: 0; max-width: 100%; }
  }
</style>
</head>
<body>
<div class="no-print" style="background:#f8fafc;border-bottom:1px solid #e2e8f0;padding:8px 16px;display:flex;justify-content:space-between;align-items:center;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <span style="font-size:12px;font-weight:600;color:#475569;">Vista previa: Contrato de Arrendamiento</span>
  <div style="display:flex;gap:8px;">
    <button onclick="window.print()" style="padding:6px 14px;background:${empColor};color:#fff;border:none;border-radius:6px;font-size:12px;font-weight:700;cursor:pointer;">🖨️ Imprimir / Guardar PDF</button>
    <button onclick="window.close()" style="padding:6px 12px;background:#e2e8f0;color:#334155;border:none;border-radius:6px;font-size:12px;font-weight:600;cursor:pointer;">✕ Cerrar</button>
  </div>
</div>

<div class="page">
  <!-- ENCABEZADO -->
  <div class="contrato-header" style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom: 8px;">
    <!-- Izquierda: Nombre de la empresa y datos opcionales -->
    <div style="max-width: 62%;">
      <div style="font-size: 22px; font-weight: 900; color: ${empColor}; letter-spacing: -0.5px; margin-bottom: 4px;">
        ${empNombre}
      </div>
      ${infoEmpresaHtml ? `
        <div style="font-size: 8.5px; color: #475569; font-weight: 500;">
          ${infoEmpresaHtml}
        </div>
      ` : ''}
    </div>

    <!-- Derecha: Recuadro Contrato de Arrendamiento -->
    <div style="border: 2px solid ${empColor}; border-radius: 4px; padding: 6px 14px; text-align: center; min-width: 175px; box-sizing: border-box;">
      <div style="color: ${empColor}; font-weight: 800; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 3px;">
        CONTRATO DE ARRENDAMIENTO
      </div>
      <div style="color: #1e3a8a; font-weight: 900; font-size: 15px; letter-spacing: 0.5px; margin-bottom: 2px;">
        ${numeroContrato}
      </div>
      <div style="color: #334155; font-size: 10px; font-weight: 600;">
        ${fechaContratoStr}
      </div>
    </div>
  </div>

  <!-- INFORMACIÓN DEL CLIENTE -->
  <div class="section-bar">INFORMACIÓN DEL CLIENTE</div>
  <div style="border: 1px solid #cbd5e1; border-top: none; padding: 5px 8px 6px 8px; font-size: 9px; line-height: 1.45;">
    <div style="display: flex; margin-bottom: 2px;">
      <span style="font-weight: 800; min-width: 85px; color: #0f172a;">Nombre:</span>
      <span style="font-weight: 600; color: #1e293b;">${reserva.nombre_cliente || '—'}</span>
    </div>
    <div style="display: flex; margin-bottom: 2px;">
      <span style="font-weight: 800; min-width: 85px; color: #0f172a;">Teléfono:</span>
      <span style="font-weight: 600; color: #1e293b;">${cleanPhone || '—'}</span>
    </div>
    <div style="display: flex; margin-bottom: 2px; border-bottom: 1px solid #e2e8f0; padding-bottom: 2px;">
      <span style="font-weight: 800; min-width: 85px; color: #0f172a;">Dirección:</span>
      <span style="font-weight: 600; color: #1e293b;">${reserva.direccion_entrega || '—'}</span>
    </div>
    <div style="display: flex; align-items: center; padding-top: 2px;">
      <span style="font-weight: 800; min-width: 85px; color: #0f172a;">Identificación:</span>
      <span style="font-weight: 600; flex: 1; border-bottom: 1px solid #94a3b8; min-height: 13px; color: #1e293b;">
        ${reserva.cedula_cliente || ''}
      </span>
    </div>
  </div>

  <!-- DETALLES DEL EVENTO -->
  <div class="section-bar">DETALLES DEL EVENTO</div>
  <div style="border: 1px solid #cbd5e1; border-top: none; padding: 5px 8px; font-size: 9px; line-height: 1.45;">
    <div style="display: flex; margin-bottom: 2px;">
      <span style="font-weight: 800; min-width: 85px; color: #0f172a;">Entrega:</span>
      <span>${fechaEntregaStr} <span style="display:inline-block; border-bottom:1px solid #94a3b8; width: 60px;">&nbsp;</span></span>
    </div>
    <div style="display: flex;">
      <span style="font-weight: 800; min-width: 85px; color: #0f172a;">Recolección:</span>
      <span>${fechaRecoleccionStr} <span style="display:inline-block; border-bottom:1px solid #94a3b8; width: 60px;">&nbsp;</span></span>
    </div>
  </div>

  <!-- BIENES ARRENDADOS -->
  <div class="section-bar">BIENES ARRENDADOS</div>
  <table>
    <thead>
      <tr style="border-bottom: 1px solid #000;">
        <th class="col-num">#</th>
        <th class="col-cant">CANT.</th>
        <th class="col-desc" style="text-align: left; padding-left: 6px;">DESCRIPCIÓN</th>
        <th class="col-obs">OBSERVACIONES/ESTADO</th>
        <th class="col-cod">CÓDIGO</th>
        <th class="col-punit" style="text-align: right; padding-right: 6px;">P. UNIT.</th>
        <th class="col-imp" style="text-align: right; padding-right: 6px; border-right: none;">IMPORTE</th>
      </tr>
    </thead>
    <tbody>
      ${filasMuebles}
      <tr style="border-top: 1px solid #000; background: #fff;">
        <td colspan="6" style="padding: 3px 8px; text-align: right; font-weight: 800; border-right: 1px solid #000; font-size: 8.5px; text-transform: uppercase;">
          SUBTOTAL MERCANCÍA:
        </td>
        <td style="padding: 3px 6px; text-align: right; font-weight: 800; font-size: 8.5px;">
          $${subtotalMobiliario.toFixed(2)}
        </td>
      </tr>
    </tbody>
  </table>

  <!-- SERVICIOS ADICIONALES -->
  <div class="section-bar">SERVICIOS ADICIONALES</div>
  <table>
    <thead>
      <tr style="border-bottom: 1px solid #000;">
        <th class="col-num">#</th>
        <th class="col-cant">CANT.</th>
        <th class="col-desc" style="text-align: left; padding-left: 6px;">DESCRIPCIÓN</th>
        <th class="col-obs">OBSERVACIONES/ESTADO</th>
        <th class="col-cod">CÓDIGO</th>
        <th class="col-punit" style="text-align: right; padding-right: 6px;">P. UNIT.</th>
        <th class="col-imp" style="text-align: right; padding-right: 6px; border-right: none;">IMPORTE</th>
      </tr>
    </thead>
    <tbody>
      ${filasServicios}
      <tr style="border-top: 1px solid #000; background: #fff;">
        <td colspan="6" style="padding: 3px 8px; text-align: right; font-weight: 800; border-right: 1px solid #000; font-size: 8.5px; text-transform: uppercase;">
          SUBTOTAL SERVICIOS:
        </td>
        <td style="padding: 3px 6px; text-align: right; font-weight: 800; font-size: 8.5px;">
          $${subtotalServicios.toFixed(2)}
        </td>
      </tr>
    </tbody>
  </table>

  <!-- TOTALES -->
  <div style="display: flex; justify-content: flex-end; margin-top: 6px; margin-bottom: 4px;">
    <div style="width: 220px; font-size: 9px;">
      <div style="display: flex; justify-content: space-between; padding: 1.5px 0;">
        <span style="font-weight: 600; color: #334155;">Total:</span>
        <span style="font-weight: 700; color: #0f172a;">$${parseFloat(reserva.total).toFixed(2)}</span>
      </div>
      ${totalAbono > 0 ? `
      <div style="display: flex; justify-content: space-between; padding: 1.5px 0; color: #16a34a;">
        <span style="font-weight: 600;">Abono:</span>
        <span style="font-weight: 700;">-$${totalAbono.toFixed(2)}</span>
      </div>` : ''}
      <div style="display: flex; justify-content: space-between; padding: 2px 0; margin-top: 1px; color: ${saldoPendiente > 0 ? '#dc2626' : '#16a34a'};">
        <span style="font-weight: 900; font-size: 13px; text-transform: uppercase;">Saldo pendiente:</span>
        <span style="font-weight: 900; font-size: 13px;">$${saldoPendiente.toFixed(2)}</span>
      </div>
    </div>
  </div>

  <!-- AVISO DE NO DEVOLUCIONES -->
  <div style="border: 1px solid #ef4444; border-radius: 2px; padding: 3px 8px; text-align: center; color: #dc2626; font-weight: 800; font-size: 9.5px; margin: 4px 0 6px 0; letter-spacing: 0.5px;">
    ⚠ NO HAY DEVOLUCIONES EN ANTICIPOS
  </div>

  <!-- TÉRMINOS Y CONDICIONES -->
  <div style="border: 1px solid #475569; border-radius: 2px; padding: 5px 8px; margin-bottom: 6px;">
    <div style="color: ${empColor}; font-weight: 800; font-size: 10px; text-align: center; text-transform: uppercase; margin-bottom: 3px; letter-spacing: 0.5px;">
      TÉRMINOS Y CONDICIONES
    </div>
    <div style="font-size: 7.5px; line-height: 1.35; color: #1e293b; text-align: justify;">
      ${terminosHtml}
    </div>
  </div>

  <!-- SECCIÓN DE FIRMAS -->
  <div style="border: 1px solid #94a3b8; border-radius: 2px;">
    <div style="padding: 8px 16px 6px 16px; text-align: center; border-bottom: 1px solid #cbd5e1;">
      <div style="width: 70%; margin: 0 auto 3px auto; border-bottom: 1px solid #475569;"></div>
      <div style="font-size: 8.5px; font-weight: 700; color: #1e293b;">${reserva.nombre_cliente || ''}</div>
      <div style="font-size: 8px; font-weight: 800; color: #475569; text-transform: uppercase; letter-spacing: 0.5px;">ACEPTO TÉRMINOS Y CONDICIONES</div>
    </div>
    <div style="padding: 8px 16px 6px 16px; text-align: center;">
      <div style="width: 70%; margin: 0 auto 3px auto; border-bottom: 1px solid #475569;"></div>
      <div style="font-size: 8.5px; font-weight: 700; color: #1e293b;">${empNombre}</div>
      <div style="font-size: 8px; font-weight: 800; color: #475569; text-transform: uppercase; letter-spacing: 0.5px;">ENTREGA CONFORME</div>
    </div>
  </div>
</div>
</body>
</html>`;

  const ventana = window.open('', '_blank');
  ventana.document.write(htmlContrato);
  ventana.document.close();
}

// ─── Generador de Hoja de Entrega y Control (Sin Precios + Casillas Check) ────
function generarHojaEntregaPDF(reserva, items, todosLosCombos, configEmpresa, terminos) {
  const empNombre = configEmpresa?.nombre_empresa || 'Alquila tu Party';
  const empLogo = configEmpresa?.logo_url || '🎉';
  const empColor = configEmpresa?.color_primario || '#2563eb';
  
  const logoHtml = (empLogo.startsWith('http') || empLogo.startsWith('data:'))
    ? `<img src="${empLogo}" alt="Logo" style="max-height:28px;max-width:120px;vertical-align:middle;margin-right:6px;object-fit:contain;" />`
    : `<span style="font-size:18px;margin-right:6px;">${empLogo}</span>`;

  // Limpiar prefijo +507 o 507 del teléfono
  const cleanPhone = (reserva.telefono_cliente || '').replace(/^\+?507\s*/, '').trim();

  // Clasificar en mobiliario y servicios
  const esServicio = (nombre) => {
    const keywords = ['servicio', 'transporte', 'flete', 'montaje', 'armado', 'instalacio', 'envio', 'cargo', 'adicional', 'limpieza', 'deposito', 'garantia', 'decorac'];
    const n = (nombre || '').toLowerCase();
    return keywords.some(k => n.includes(k));
  };

  const mobiliarioItems = items.filter(i => !esServicio(i.nombre || i.mueble));
  // Prioridad: COMBOS primero, luego mobiliario individual por debajo
  mobiliarioItems.sort((a, b) => {
    const aEsCombo = !!a.combo_id;
    const bEsCombo = !!b.combo_id;
    if (aEsCombo && !bEsCombo) return -1;
    if (!aEsCombo && bEsCombo) return 1;
    return (a.nombre || a.mueble || '').localeCompare(b.nombre || b.mueble || '', 'es', { sensitivity: 'base' });
  });
  const servicioItems = items.filter(i => esServicio(i.nombre || i.mueble));

  // Generar filas para Mobiliario
  const filasMobiliarioArray = [];
  mobiliarioItems.forEach((i, idx) => {
    // Fila principal del mueble o combo (enumerada)
    filasMobiliarioArray.push(`<tr>
      <td style="padding:2.5px 4px;text-align:center;vertical-align:middle;font-weight:700;color:#334155;">${idx + 1}</td>
      <td style="padding:2.5px 4px;text-align:center;vertical-align:middle;">
        <div class="chk-box"></div>
      </td>
      <td style="padding:2.5px 4px;text-align:center;vertical-align:middle;font-weight:700;font-size:9.5px;">${i.cantidad}</td>
      <td style="padding:2.5px 6px;vertical-align:middle;">
        <span style="font-weight:700;">${i.nombre || i.mueble || ''}</span>
      </td>
      <td style="padding:2.5px 4px;text-align:center;vertical-align:middle;">
        <div class="chk-box"></div>
      </td>
      <td style="padding:2.5px 6px;vertical-align:middle;border-bottom:1px dashed #cbd5e1;color:#64748b;font-size:8.5px;">
        &nbsp;
      </td>
    </tr>`);

    // Si es un combo, agregar los componentes en filas individuales con check (sin enumerar)
    if (i.combo_id && todosLosCombos) {
      const componentesCombo = ((i.componentes && i.componentes.length > 0)
        ? [...i.componentes]
        : (() => {
            const comboObj = todosLosCombos.find(c => c.id === i.combo_id);
            return comboObj ? [...(comboObj.items || [])] : [];
          })()
      ).sort((a, b) => (a.nombre || a.mueble_nombre || '').localeCompare(b.nombre || b.mueble_nombre || '', 'es', { sensitivity: 'base' }));

      componentesCombo.forEach(ci => {
        const compCant = ci.cantidad * i.cantidad;
        filasMobiliarioArray.push(`<tr style="background-color:#fafafa;font-size:8px;color:#475569;">
          <td style="padding:2px 4px;text-align:center;vertical-align:middle;"></td>
          <td style="padding:2px 4px;text-align:center;vertical-align:middle;">
            <div class="chk-box-sm"></div>
          </td>
          <td style="padding:2px 4px;text-align:center;vertical-align:middle;font-weight:600;">${compCant}</td>
          <td style="padding:2px 6px 2px 18px;vertical-align:middle;">└─ ${ci.nombre}</td>
          <td style="padding:2px 4px;text-align:center;vertical-align:middle;">
            <div class="chk-box-sm"></div>
          </td>
          <td style="padding:2px 6px;border-bottom:1px dashed #e2e8f0;">&nbsp;</td>
        </tr>`);
      });
    }
  });
  const filasMuebles = filasMobiliarioArray.join('');

  // Generar filas para Servicios Adicionales
  const filasServicios = servicioItems.map((i, idx) => {
    return `<tr>
      <td style="padding:2.5px 4px;text-align:center;vertical-align:middle;font-weight:700;color:#334155;">${idx + 1}</td>
      <td style="padding:2.5px 4px;text-align:center;vertical-align:middle;"><div class="chk-box"></div></td>
      <td style="padding:2.5px 4px;text-align:center;vertical-align:middle;font-weight:700;">${i.cantidad}</td>
      <td style="padding:2.5px 6px;vertical-align:middle;"><span style="font-weight:600;">${i.nombre || i.mueble || ''}</span></td>
      <td style="padding:2.5px 4px;text-align:center;vertical-align:middle;"><div class="chk-box"></div></td>
      <td style="padding:2.5px 6px;border-bottom:1px dashed #cbd5e1;">&nbsp;</td>
    </tr>`;
  }).join('');

  // Términos y condiciones numerados como en el contrato
  const terminosPredeterminados = [
    'El equipo se alquila con un horario definido entre el cliente y la empresa.',
    'El equipo rentado debe permanecer en la ubicación especificada en el contrato. Cualquier traslado no autorizado puede resultar en cargos adicionales y el cliente será responsable por cualquier daño durante el traslado.',
    'No se permite realizar modificaciones al equipo rentado. Cualquier decoración debe ser removible y no debe causar daños. No se permite el uso de clavos, grapas, pegamentos o cualquier material que pueda dañar el equipo.',
    'El cliente es responsable por cualquier daño, pérdida o robo del equipo durante el período de renta. Los costos de reparación o reemplazo serán evaluados por la empresa y deberán ser cubiertos por el cliente.',
    'Los anticipos realizados no son reembolsables bajo ninguna circunstancia.'
  ];

  const terminosTexto = (terminos && terminos.trim()) ? terminos : (configEmpresa?.terminos || configEmpresa?.terminos_condiciones || '');
  let terminosHtml = '';
  if (terminosTexto && terminosTexto.trim()) {
    const lineasT = terminosTexto.split('\n').filter(l => l.trim().length > 0);
    terminosHtml = lineasT.map((l, idx) => {
      const sinNumero = l.replace(/^\d+[\.\-\)]\s*/, '');
      return `<div style="margin-bottom:2px;"><b>${idx + 1}.</b> ${sinNumero}</div>`;
    }).join('');
  } else {
    terminosHtml = terminosPredeterminados.map((t, idx) => `
      <div style="margin-bottom:2px;"><b>${idx + 1}.</b> ${t}</div>
    `).join('');
  }

  const htmlHojaEntrega = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0">
<title>Hoja de Entrega ${reserva.id ? '#' + reserva.id.slice(0, 8).toUpperCase() : ''}</title>
<style>
  @page { size: auto; margin: 6mm 8mm; }
  html, body { width: 100%; margin: 0; padding: 0; background: #fff; -webkit-text-size-adjust: 100%; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #1e293b; line-height: 1.3; font-size: 9.5px; }
  .page { max-width: 760px; width: 100%; margin: 0 auto; padding: 10px 14px; box-sizing: border-box; }
  .header { border-bottom: 2px solid ${empColor}; padding-bottom: 6px; margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center; }
  .logo { font-size: 18px; font-weight: 800; color: ${empColor}; letter-spacing: -0.5px; display: flex; align-items: center; }
  .section { margin-bottom: 8px; }
  .section-title { font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; color: ${empColor}; margin-bottom: 4px; border-bottom: 1px solid #e2e8f0; padding-bottom: 2px; }
  .field label { font-size: 8px; text-transform: uppercase; letter-spacing: 0.5px; color: #64748b; display: block; margin-bottom: 1px; font-weight: 600; }
  .field span { font-size: 10px; font-weight: 600; color: #0f172a; }
  table { width: 100%; border-collapse: collapse; font-size: 9px; margin-bottom: 6px; table-layout: fixed; }
  table, th, td { border: 1px solid #cbd5e1; word-wrap: break-word; overflow-wrap: break-word; }
  thead { background: #f8fafc; }
  th { padding: 3px 5px; text-align: left; font-size: 8.5px; text-transform: uppercase; letter-spacing: 0.5px; color: #334155; font-weight: 700; }
  td { padding: 2.5px 5px; }
  .col-num { width: 28px; text-align: center; }
  .col-chk { width: 52px; text-align: center; }
  .col-cant { width: 45px; text-align: center; }
  .col-desc { width: auto; }
  .col-obs { width: 135px; }
  .chk-box { width: 12px; height: 12px; border: 1.5px solid ${empColor}; border-radius: 2px; margin: 0 auto; background: #fff; }
  .chk-box-sm { width: 9px; height: 9px; border: 1px solid #64748b; border-radius: 2px; margin: 0 auto; background: #fff; }
  .obs-box { border: 1px solid #cbd5e1; border-radius: 4px; padding: 5px 8px; min-height: 24px; font-size: 8.5px; color: #64748b; background: #f8fafc; }
  .clausula { font-size: 8px; color: #475569; font-style: italic; line-height: 1.25; margin-top: 6px; padding: 4px 8px; background: #f1f5f9; border-radius: 4px; border-left: 2.5px solid ${empColor}; }
  .firmas-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 8px; }
  .firma-card { border: 1px solid #e2e8f0; border-radius: 4px; padding: 6px 8px; background: #fff; }
  .firma-card-title { font-size: 8.5px; font-weight: 700; text-transform: uppercase; color: ${empColor}; border-bottom: 1px solid #f1f5f9; padding-bottom: 2px; margin-bottom: 10px; text-align: center; }
  .firma-linea { border-top: 1px solid #94a3b8; padding-top: 2px; text-align: center; font-size: 8.5px; color: #475569; margin-top: 14px; }
  .no-print { display: flex; }
  @media screen and (max-width: 768px) {
    body { font-size: 11.5px; }
    .page { max-width: 100%; width: 100%; min-height: 100vh; padding: 10px 8px; }
    .no-print { position: sticky; top: 0; z-index: 50; padding: 10px 10px !important; flex-wrap: wrap; gap: 8px; }
    .section-title { font-size: 11px; }
    .field label { font-size: 9.5px; }
    .field span { font-size: 11.5px; }
    table { font-size: 10px; }
    th { font-size: 8.5px; padding: 4px 2px !important; }
    td { font-size: 9.5px; padding: 4px 3px !important; }
    .col-num { width: 7% !important; }
    .col-chk { width: 12% !important; }
    .col-cant { width: 10% !important; }
    .col-desc { width: 37% !important; }
    .col-obs { width: 22% !important; }
    .firmas-grid { grid-template-columns: 1fr; gap: 10px; }
  }
  @media print { 
    .no-print { display: none !important; }
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; font-size: 9.5px; }
    .page { padding: 0; max-width: 100%; }
  }
</style>
</head>
<body>
<div class="no-print" style="background:#f8fafc;border-bottom:1px solid #e2e8f0;padding:8px 16px;display:flex;justify-content:space-between;align-items:center;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <span style="font-size:12px;font-weight:600;color:#475569;">Vista previa: Hoja de Entrega y Control de Mobiliario</span>
  <div style="display:flex;gap:8px;">
    <button onclick="window.print()" style="padding:5px 12px;background:${empColor};color:#fff;border:none;border-radius:6px;font-size:11.5px;font-weight:600;cursor:pointer;">🖨️ Imprimir / Guardar PDF</button>
    <button onclick="window.close()" style="padding:5px 10px;background:#e2e8f0;color:#334155;border:none;border-radius:6px;font-size:11.5px;font-weight:600;cursor:pointer;">✕ Cerrar</button>
  </div>
</div>
<div class="page">
  <div class="header">
    <div class="logo">${logoHtml}<span>${empNombre}</span></div>
  </div>

  <div class="section">
    <div class="section-title">Datos del Cliente</div>
    <div style="display: flex; gap: 14px; flex-wrap: wrap;">
      <div class="field" style="flex: 0.8; min-width: 80px;"><label>Ref / Reserva</label><span>#${reserva.id.slice(0,8).toUpperCase()}</span></div>
      <div class="field" style="flex: 1.5; min-width: 130px;"><label>Nombre completo</label><span>${reserva.nombre_cliente || '—'}</span></div>
      ${reserva.cedula_cliente ? `<div class="field" style="flex: 1; min-width: 90px;"><label>Cédula</label><span>${reserva.cedula_cliente}</span></div>` : ''}
      <div class="field" style="flex: 1; min-width: 85px;"><label>Teléfono</label><span>${cleanPhone || '—'}</span></div>
      <div class="field" style="flex: 2; min-width: 160px;"><label>Dirección de entrega</label><span>${reserva.direccion_entrega || '—'}</span></div>
    </div>
  </div>

  <div class="section">
    <div class="section-title">Programación de Entrega y Retiro</div>
    <div style="display: flex; gap: 14px; flex-wrap: wrap;">
      <div class="field" style="flex: 1.2; min-width: 140px;"><label>Fecha de Entrega</label><span>${formatFecha(reserva.fecha_inicio, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })}</span></div>
      <div class="field" style="flex: 1.2; min-width: 140px;"><label>Fecha de Retiro</label><span>${formatFecha(reserva.fecha_fin, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })}</span></div>
      ${(reserva.alias_cliente) ? `<div class="field" style="flex: 1; min-width: 90px;"><label>Alias / Evento</label><span>${reserva.alias_cliente}</span></div>` : ''}
      ${(reserva.notes || reserva.notas) ? `<div class="field" style="flex: 2; min-width: 160px;"><label>Instrucciones</label><span style="font-weight:400;font-style:italic;">${reserva.notes || reserva.notas}</span></div>` : ''}
    </div>
  </div>

  <div class="section">
    <div class="section-title">Inventario y Artículos a Entregar</div>
    <table>
      <thead>
        <tr>
          <th class="col-num" style="text-align:center;">#</th>
          <th class="col-chk" style="text-align:center;">ENTREGA</th>
          <th class="col-cant" style="text-align:center;">CANT.</th>
          <th class="col-desc">DESCRIPCIÓN DEL MOBILIARIO / EQUIPO</th>
          <th class="col-chk" style="text-align:center;">RETIRO</th>
          <th class="col-obs">OBSERVACIONES / ESTADO</th>
        </tr>
      </thead>
      <tbody>${filasMuebles}</tbody>
    </table>
  </div>

  ${servicioItems.length > 0 ? `
  <div class="section">
    <div class="section-title">Servicios a Ejecutar</div>
    <table>
      <thead>
        <tr>
          <th class="col-num" style="text-align:center;">#</th>
          <th class="col-chk" style="text-align:center;">CHECK</th>
          <th class="col-cant" style="text-align:center;">CANT.</th>
          <th class="col-desc">DESCRIPCIÓN DEL SERVICIO</th>
          <th class="col-chk" style="text-align:center;">CONFORME</th>
          <th class="col-obs">OBSERVACIONES</th>
        </tr>
      </thead>
      <tbody>
        ${filasServicios}
      </tbody>
    </table>
  </div>
  ` : ''}

  <div class="section">
    <div class="section-title">Observaciones / Novedades en Sitio</div>
    <div class="obs-box">
      <em>Espacio para registrar novedades físicas, accesos o cambios en la entrega:</em>
      <div style="height:18px;"></div>
    </div>
  </div>

  <!-- AVISO DE NO DEVOLUCIONES -->
  <div style="border: 1px solid #ef4444; border-radius: 2px; padding: 3px 8px; text-align: center; color: #dc2626; font-weight: 800; font-size: 9px; margin: 4px 0 6px 0; letter-spacing: 0.5px;">
    ⚠ NO HAY DEVOLUCIONES EN ANTICIPOS
  </div>

  <!-- TÉRMINOS Y CONDICIONES -->
  <div style="border: 1px solid #475569; border-radius: 2px; padding: 5px 8px; margin-bottom: 6px;">
    <div style="color: ${empColor}; font-weight: 800; font-size: 9.5px; text-align: center; text-transform: uppercase; margin-bottom: 3px; letter-spacing: 0.5px;">
      TÉRMINOS Y CONDICIONES
    </div>
    <div style="font-size: 7.5px; line-height: 1.35; color: #1e293b; text-align: justify;">
      ${terminosHtml}
    </div>
  </div>

  <div class="clausula">
    <strong>Declaración de Conformidad:</strong> El cliente certifica haber recibido a satisfacción la totalidad del mobiliario y equipo detallado en perfectas condiciones y libre de daños, comprometiéndose a su custodia y devolución en la fecha pactada.
  </div>

  <div class="firmas-grid">
    <div class="firma-card">
      <div class="firma-card-title">1. Entrega del Mobiliario</div>
      <div class="firma-linea">
        Firma Responsable Entrega (${empNombre})
      </div>
      <div class="firma-linea" style="margin-top:14px;">
        Firma Recibido Conforme (Cliente)
      </div>
    </div>

    <div class="firma-card">
      <div class="firma-card-title">2. Devolución / Retiro</div>
      <div class="firma-linea">
        Firma Responsable Retiro (${empNombre})
      </div>
      <div class="firma-linea" style="margin-top:14px;">
        Firma Entrega Conforme (Cliente)
      </div>
    </div>
  </div>
</div>
</body>
</html>`;

  const ventana = window.open('', '_blank');
  ventana.document.write(htmlHojaEntrega);
  ventana.document.close();
}

// Helper dates for reports
const formatYYYYMMDD = (d) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getFirstDayOfCurrentMonth = () => {
  const d = new Date();
  return formatYYYYMMDD(new Date(d.getFullYear(), d.getMonth(), 1));
};

const getToday = () => {
  return formatYYYYMMDD(new Date());
};

const getDatesInRange = (startDateStr, endDateStr) => {
  const start = new Date(startDateStr + 'T00:00:00');
  const end = new Date(endDateStr + 'T00:00:00');
  const dates = [];
  let curr = new Date(start);
  while (curr <= end) {
    dates.push(new Date(curr));
    curr.setDate(curr.getDate() + 1);
  }
  return dates;
};

const formatShortDate = (dateStr) => {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const day = parseInt(parts[2]);
  const monthNames = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const month = monthNames[parseInt(parts[1]) - 1];
  return `${day} ${month}`;
};

const monthNamesSpanish = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const dayNamesSpanish = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const dayNamesShortSpanish = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

const getDaysOfWeek = (refDate) => {
  const d = new Date(refDate);
  const day = d.getDay(); // 0 is Sunday, 1 is Monday ...
  const diff = d.getDate() - day + (day === 0 ? -6 : 1); // Adjust so week begins on Monday
  const monday = new Date(d.setDate(diff));
  monday.setHours(0, 0, 0, 0);

  const days = [];
  for (let i = 0; i < 7; i++) {
    const nextDay = new Date(monday);
    nextDay.setDate(monday.getDate() + i);
    days.push(nextDay);
  }
  return days;
};

const getMonthCalendarMatrix = (year, monthIndex) => {
  const firstDayOfMonth = new Date(year, monthIndex, 1);
  const lastDayOfMonth = new Date(year, monthIndex + 1, 0);

  let startDayOfWeek = firstDayOfMonth.getDay(); // 0 = Sun, 1 = Mon ...
  let startOffset = startDayOfWeek === 0 ? 6 : startDayOfWeek - 1; // Mon = 0, ..., Sun = 6

  const days = [];

  // Previous month padding
  const prevMonthLastDay = new Date(year, monthIndex, 0).getDate();
  for (let i = startOffset - 1; i >= 0; i--) {
    const d = new Date(year, monthIndex - 1, prevMonthLastDay - i);
    days.push({ date: d, dateStr: formatYYYYMMDD(d), isCurrentMonth: false });
  }

  // Current month days
  for (let dayNum = 1; dayNum <= lastDayOfMonth.getDate(); dayNum++) {
    const d = new Date(year, monthIndex, dayNum);
    days.push({ date: d, dateStr: formatYYYYMMDD(d), isCurrentMonth: true });
  }

  // Next month padding to complete grid rows
  const remaining = (7 - (days.length % 7)) % 7;
  for (let i = 1; i <= remaining; i++) {
    const d = new Date(year, monthIndex + 1, i);
    days.push({ date: d, dateStr: formatYYYYMMDD(d), isCurrentMonth: false });
  }

  return days;
};

const isReservaActiveOnDate = (reserva, dateStr) => {
  if (!reserva.fecha_inicio) return false;
  const startStr = reserva.fecha_inicio.substring(0, 10);
  const endStr = reserva.fecha_fin ? reserva.fecha_fin.substring(0, 10) : startStr;
  return dateStr >= startStr && dateStr <= endStr;
};

// ─── Editor de Métodos de Pago Dinámicos ──────────────────────────────────────
function MetodosPagoEditor({ metodos, onChange, colorPrimario }) {
  const lista = normalizarMetodosPago(metodos);

  const presets = [
    { nombre: 'Yappy', detallePlaceholder: 'Ej: +507 6778-7190 (Directorio Comercial)', icon: '📱' },
    { nombre: 'Banco General', detallePlaceholder: 'Ej: Cta. Ahorros #04-72-98-... Titular: Juan Pérez', icon: '🏦' },
    { nombre: 'BAC Credomatic', detallePlaceholder: 'Ej: Cta. Corriente #... Titular: Empresa S.A.', icon: '🏛️' },
    { nombre: 'Efectivo', detallePlaceholder: 'Ej: Contra entrega o en tienda física', icon: '💵' },
    { nombre: 'Tarjeta de Crédito / Clave', detallePlaceholder: 'Ej: Punto de venta / Link de pago', icon: '💳' },
  ];

  const handleAgregar = (nombre = '', detallePlaceholder = '') => {
    const nuevo = {
      id: 'mp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      nombre,
      detalle: ''
    };
    onChange([...lista, nuevo]);
  };

  const handleModificar = (id, campo, valor) => {
    const updated = lista.map(m => m.id === id ? { ...m, [campo]: valor } : m);
    onChange(updated);
  };

  const handleEliminar = (id) => {
    const updated = lista.filter(m => m.id !== id);
    onChange(updated);
  };

  const getIcon = (nombre = '') => {
    const n = nombre.toLowerCase();
    if (n.includes('yappy') || n.includes('nequi')) return '📱';
    if (n.includes('banco') || n.includes('general') || n.includes('bac') || n.includes('banistmo') || n.includes('transferencia') || n.includes('ach')) return '🏦';
    if (n.includes('efectivo')) return '💵';
    if (n.includes('tarjeta') || n.includes('visa') || n.includes('mastercard') || n.includes('clave')) return '💳';
    return '💳';
  };

  return (
    <div style={{
      gridColumn: '1 / -1',
      background: '#f8fafc',
      border: '1px solid #cbd5e1',
      borderRadius: 10,
      padding: '16px',
      marginTop: '4px'
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
        <div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13.5, color: '#1e293b' }}>
            <span>💳</span> Métodos de Pago Aceptados
          </label>
          <span style={{ fontSize: 12, color: '#64748b' }}>
            Agrega una o más opciones de pago. Aparecerán en el contrato y en la lista de abonos.
          </span>
        </div>
        <button
          type="button"
          onClick={() => handleAgregar()}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '7px 14px',
            background: colorPrimario || '#4a6cf7',
            color: '#fff',
            border: 'none',
            borderRadius: 7,
            fontSize: 12.5,
            fontWeight: 700,
            cursor: 'pointer',
            boxShadow: '0 1px 3px rgba(0,0,0,0.1)'
          }}
        >
          <span>➕</span> Agregar método
        </button>
      </div>

      {/* Botones de atajos rápidos */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
        <span style={{ fontSize: 11.5, fontWeight: 600, color: '#64748b' }}>Atajos rápidos:</span>
        {presets.map(p => (
          <button
            key={p.nombre}
            type="button"
            onClick={() => handleAgregar(p.nombre, p.detallePlaceholder)}
            style={{
              padding: '4px 10px',
              fontSize: 11.5,
              fontWeight: 600,
              background: '#fff',
              border: '1px solid #cbd5e1',
              borderRadius: 6,
              color: '#334155',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              transition: 'background 0.15s ease'
            }}
            title={`Agregar método ${p.nombre}`}
          >
            <span>{p.icon}</span>
            <span>+ {p.nombre}</span>
          </button>
        ))}
      </div>

      {/* Lista de métodos */}
      {lista.length === 0 ? (
        <div style={{
          textAlign: 'center',
          padding: '20px 16px',
          background: '#fff',
          border: '1px dashed #cbd5e1',
          borderRadius: 8,
          color: '#64748b',
          fontSize: 12.5
        }}>
          <div>💳 No has agregado métodos de pago aún.</div>
          <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 4 }}>
            Usa los atajos de arriba o haz clic en <strong>➕ Agregar método</strong> para registrar tus cuentas o formas de cobro.
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {lista.map((item, idx) => (
            <div
              key={item.id || idx}
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(140px, 200px) 1fr 36px',
                gap: 8,
                alignItems: 'center',
                background: '#fff',
                padding: '8px 10px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                boxShadow: '0 1px 3px rgba(0,0,0,0.02)'
              }}
            >
              <div style={{ position: 'relative' }}>
                <span style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', fontSize: 14 }}>
                  {getIcon(item.nombre)}
                </span>
                <input
                  type="text"
                  value={item.nombre}
                  onChange={e => handleModificar(item.id, 'nombre', e.target.value)}
                  placeholder="Método (ej: Yappy)"
                  style={{
                    width: '100%',
                    padding: '8px 10px 8px 30px',
                    border: '1px solid #cbd5e1',
                    borderRadius: 6,
                    fontSize: 13,
                    boxSizing: 'border-box',
                    fontWeight: 600,
                    color: '#1e293b'
                  }}
                />
              </div>

              <div>
                <input
                  type="text"
                  value={item.detalle}
                  onChange={e => handleModificar(item.id, 'detalle', e.target.value)}
                  placeholder="Detalles / Número / Cuenta (ej: +507 6778-7190 o No. de cuenta y titular)"
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    border: '1px solid #cbd5e1',
                    borderRadius: 6,
                    fontSize: 13,
                    boxSizing: 'border-box',
                    color: '#334155'
                  }}
                />
              </div>

              <button
                type="button"
                onClick={() => handleEliminar(item.id)}
                title="Eliminar método"
                style={{
                  height: 34,
                  width: 34,
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  borderRadius: 6,
                  color: '#ef4444',
                  fontSize: 14,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 0
                }}
              >
                🗑️
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Componente principal ─────────────────────────────────────────────────────
export default function AdminPanel() {
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const [stats, setStats] = useState(null);
  const [reservas, setReservas] = useState([]);
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') || 'dashboard';
  const [muebles, setMuebles] = useState([]);
  const [combos, setCombos] = useState([]);

  // Estados de vista y filtros de Reservas (Lista, Día, Semana, Mes)
  const [vistaReservas, setVistaReservas] = useState('lista'); // 'lista' | 'dia' | 'semana' | 'mes'
  const [fechaRefDia, setFechaRefDia] = useState(new Date());
  const [fechaRefSemana, setFechaRefSemana] = useState(new Date());
  const [fechaRefMes, setFechaRefMes] = useState(new Date());
  const [diaSeleccionadoMes, setDiaSeleccionadoMes] = useState(formatYYYYMMDD(new Date()));
  const [filtroTextoReservas, setFiltroTextoReservas] = useState('');
  const [filtroEstadoReservas, setFiltroEstadoReservas] = useState('todos');

  // Estados formulario mobiliario
  const [nombre, setNombre] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [precioDia, setPrecioDia] = useState('');
  const [stock, setStock] = useState('1');
  const [imagenes, setImagenes] = useState([]);
  const [nuevaImagenUrl, setNuevaImagenUrl] = useState('');
  const [loadingForm, setLoadingForm] = useState(false);
  const [muebleEditando, setMuebleEditando] = useState(null);
  const [activo, setActivo] = useState(true);
  const [busquedaMuebles, setBusquedaMuebles] = useState('');
  const [filtroEstadoMuebles, setFiltroEstadoMuebles] = useState('todos');

  // Estados formulario combos
  const [comboNombre, setComboNombre] = useState('');
  const [comboDescripcion, setComboDescripcion] = useState('');
  const [comboPrecioDia, setComboPrecioDia] = useState('');
  const [comboItems, setComboItems] = useState([]); // [{ mueble_id, nombre, cantidad }]
  const [muebleParaComboSeleccionado, setMuebleParaComboSeleccionado] = useState('');
  const [cantidadParaComboAgregar, setCantidadParaComboAgregar] = useState(1);
  const [comboEditando, setComboEditando] = useState(null);
  const [comboActivo, setComboActivo] = useState(true);
  const [loadingComboForm, setLoadingComboForm] = useState(false);

  // Estados edición de reservas
  const [reservaEditando, setReservaEditando] = useState(null);
  const [editNombre, setEditNombre] = useState('');
  const [editCedula, setEditCedula] = useState('');
  const [editAlias, setEditAlias] = useState('');
  const [editTelefono, setEditTelefono] = useState('');
  const [editProvincia, setEditProvincia] = useState('Panamá');
  const [editDireccion, setEditDireccion] = useState('');
  const [editNotas, setEditNotas] = useState('');
  const [editFechaInicio, setEditFechaInicio] = useState('');
  const [editFechaFin, setEditFechaFin] = useState('');
  const [editTotal, setEditTotal] = useState('');
  const [editEstado, setEditEstado] = useState('');
  const [loadingEdit, setLoadingEdit] = useState(false);
  const [itemsEditando, setItemsEditando] = useState([]);
  const [muebleSeleccionado, setMuebleSeleccionado] = useState('');
  const [cantidadAgregar, setCantidadAgregar] = useState(1);
  const [tipoArticuloAgregar, setTipoArticuloAgregar] = useState('mueble'); // 'mueble', 'combo', 'transporte', 'decoracion', 'servicio'
  const [editRequiereTransporte, setEditRequiereTransporte] = useState(false);
  const [editCostoTransporte, setEditCostoTransporte] = useState('');
  const [editRequiereDecoracion, setEditRequiereDecoracion] = useState(false);
  const [editCostoDecoracion, setEditCostoDecoracion] = useState('');
  const [costoTransporteAgregar, setCostoTransporteAgregar] = useState('');
  const [costoDecoracionAgregar, setCostoDecoracionAgregar] = useState('');
  const [servicioNombreAgregar, setServicioNombreAgregar] = useState('');
  const [servicioPrecioAgregar, setServicioPrecioAgregar] = useState('');

  // Estados pagos
  const [modalPagos, setModalPagos] = useState(null); // reserva seleccionada
  const [pagosReserva, setPagosReserva] = useState([]);
  const [totalPagado, setTotalPagado] = useState(0);
  const [saldoPendiente, setSaldoPendiente] = useState(0);
  const [nuevoPagoMonto, setNuevoPagoMonto] = useState('');
  const [nuevoPagoMetodo, setNuevoPagoMetodo] = useState('efectivo');
  const [nuevoPagoNotas, setNuevoPagoNotas] = useState('');
  const [nuevoPagoFecha, setNuevoPagoFecha] = useState(getFechaHoy());
  const [loadingPago, setLoadingPago] = useState(false);

  // Estados contrato PDF
  const [modalContrato, setModalContrato] = useState(null);
  const [mensajeWAPersonalizado, setMensajeWAPersonalizado] = useState('');
  const [mostrarEditorWA, setMostrarEditorWA] = useState(false);
  const [contratoAbono, setContratoAbono] = useState('');
  const [pagosParaContrato, setPagosParaContrato] = useState([]);
  const [terminos, setTerminos] = useState('');

  const [terminosEdit, setTerminosEdit] = useState('');
  const [loadingTerminos, setLoadingTerminos] = useState(false);

  // Estados para Configuración de Marca y Estética
  const { config, saveConfig, refreshConfig } = useConfig();
  const [configForm, setConfigForm] = useState(config || DEFAULT_CONFIG);
  const [guardandoConfig, setGuardandoConfig] = useState(false);
  const [logoTipo, setLogoTipo] = useState('emoji'); // 'emoji' | 'url'

  useEffect(() => {
    if (typeof refreshConfig === 'function') {
      refreshConfig();
    }
  }, [tab]);

  useEffect(() => {
    if (config) {
      setConfigForm(config);
      if (config.logo_url && (config.logo_url.startsWith('http') || config.logo_url.startsWith('data:'))) {
        setLogoTipo('url');
      } else {
        setLogoTipo('emoji');
      }
    }
  }, [config]);

  const handleLogoUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error('La imagen no debe exceder 10MB');
      return;
    }

    if (file.type === 'image/svg+xml') {
      const reader = new FileReader();
      reader.onload = (ev) => {
        setConfigForm(prev => ({ ...prev, logo_url: ev.target.result }));
        setLogoTipo('url');
        toast.success('Logo cargado correctamente');
      };
      reader.readAsDataURL(file);
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 600;
        const MAX_HEIGHT = 300;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height = Math.round(height * (MAX_WIDTH / width));
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width = Math.round(width * (MAX_HEIGHT / height));
            height = MAX_HEIGHT;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const isPng = file.type === 'image/png';
        const dataUrl = isPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.85);

        setConfigForm(prev => ({ ...prev, logo_url: dataUrl }));
        setLogoTipo('url');
        toast.success('Logo cargado y optimizado con éxito');
      };
      img.onerror = () => {
        toast.error('No se pudo procesar la imagen seleccionada');
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleGuardarConfiguracion = async (e) => {
    if (e) e.preventDefault();
    setGuardandoConfig(true);
    try {
      await saveConfig(configForm);
      toast.success('¡Configuración de la empresa y diseño guardados con éxito!');
    } catch (err) {
      console.error('Error al guardar configuración:', err);
      const msg = err.response?.data?.error || err.response?.data?.message || err.message || 'Error al guardar la configuración';
      toast.error(`Error al guardar: ${msg}`);
    } finally {
      setGuardandoConfig(false);
    }
  };

  const handleRestaurarConfiguracion = () => {
    if (window.confirm('¿Restablecer la configuración y colores a los valores por defecto?')) {
      setConfigForm(DEFAULT_CONFIG);
      setLogoTipo('emoji');
    }
  };

  // Estados y funciones para Cambio de Contraseña
  const { user } = useAuth();
  const [usuariosLista, setUsuariosLista] = useState([]);
  const [usuarioTargetId, setUsuarioTargetId] = useState('');
  const [passwordForm, setPasswordForm] = useState({
    passwordActual: '',
    nuevaPassword: '',
    confirmarPassword: ''
  });
  const [mostrarPwdActual, setMostrarPwdActual] = useState(false);
  const [mostrarPwdNueva, setMostrarPwdNueva] = useState(false);
  const [mostrarPwdConfirmar, setMostrarPwdConfirmar] = useState(false);
  const [cambiandoPassword, setCambiandoPassword] = useState(false);

  useEffect(() => {
    if (tab === 'configuracion') {
      api.get('/auth/usuarios')
        .then(res => {
          if (Array.isArray(res.data)) {
            setUsuariosLista(res.data);
          }
        })
        .catch(err => console.warn('No se pudo cargar lista de usuarios:', err));
    }
  }, [tab]);

  const handleCambiarPassword = async (e) => {
    e.preventDefault();
    if (!passwordForm.nuevaPassword || passwordForm.nuevaPassword.trim().length < 6) {
      return toast.error('La nueva contraseña debe tener al menos 6 caracteres');
    }
    if (passwordForm.nuevaPassword !== passwordForm.confirmarPassword) {
      return toast.error('Las contraseñas no coinciden');
    }

    const targetId = usuarioTargetId || user?.id;
    const esPropia = !targetId || targetId === user?.id;

    if (esPropia && !passwordForm.passwordActual) {
      return toast.error('Debes ingresar tu contraseña actual');
    }

    setCambiandoPassword(true);
    try {
      await api.put('/auth/change-password', {
        passwordActual: passwordForm.passwordActual,
        nuevaPassword: passwordForm.nuevaPassword,
        usuario_id: targetId
      });
      toast.success('¡Contraseña actualizada con éxito!');
      setPasswordForm({ passwordActual: '', nuevaPassword: '', confirmarPassword: '' });
    } catch (err) {
      const msg = err.response?.data?.error || err.response?.data?.message || err.message || 'Error al cambiar contraseña';
      toast.error(msg);
    } finally {
      setCambiandoPassword(false);
    }
  };

  // Estados para Integración con Google Calendar
  const [googleStatus, setGoogleStatus] = useState({
    configured: false,
    connected: false,
    email: null,
    clientId: '',
    autoSync: true
  });
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [syncingGoogle, setSyncingGoogle] = useState(false);
  const [modalGoogleCreds, setModalGoogleCreds] = useState(false);
  const [googleCredsForm, setGoogleCredsForm] = useState({
    clientId: '',
    clientSecret: '',
    autoSync: true
  });

  const cargarGoogleStatus = async () => {
    try {
      const res = await api.get('/google-calendar/status');
      setGoogleStatus(res.data);
      setGoogleCredsForm(prev => ({
        ...prev,
        autoSync: res.data.autoSync !== false
      }));
    } catch (err) {
      console.error('Error al cargar status de Google Calendar:', err);
    }
  };

  useEffect(() => {
    // Detectar retorno de Google OAuth2 en URL
    const googleAuth = searchParams.get('google_auth');
    if (googleAuth === 'success') {
      const emailConectado = searchParams.get('email');
      toast.success(`¡Google Calendar conectado con éxito${emailConectado ? ` (${emailConectado})` : ''}! Las reservas se agendarán automáticamente.`);
      searchParams.delete('google_auth');
      searchParams.delete('email');
      setSearchParams(searchParams);
      cargarGoogleStatus();
    } else if (googleAuth === 'error') {
      const msg = searchParams.get('msg') || 'No se pudo completar la autorización';
      toast.error(`Error al conectar Google Calendar: ${msg}`);
      searchParams.delete('google_auth');
      searchParams.delete('msg');
      setSearchParams(searchParams);
      cargarGoogleStatus();
    }
  }, [searchParams]);

  useEffect(() => {
    if (tab === 'configuracion') {
      cargarGoogleStatus();
    }
  }, [tab]);

  const handleConectarGoogle = async () => {
    setLoadingGoogle(true);
    try {
      const res = await api.get('/google-calendar/auth-url');
      if (res.data.url) {
        window.location.href = res.data.url;
      }
    } catch (err) {
      const msg = err.response?.data?.error || 'Error al obtener enlace de conexión';
      toast.error(msg);
      setModalGoogleCreds(true);
    } finally {
      setLoadingGoogle(false);
    }
  };

  const handleDesconectarGoogle = async () => {
    if (!window.confirm('¿Desconectar Google Calendar? Las nuevas reservas dejarán de agendarse automáticamente.')) return;
    setLoadingGoogle(true);
    try {
      await api.post('/google-calendar/disconnect');
      toast.success('Google Calendar desconectado');
      await cargarGoogleStatus();
    } catch (err) {
      toast.error('Error al desconectar');
    } finally {
      setLoadingGoogle(false);
    }
  };

  const handleSincronizarTodoGoogle = async () => {
    setSyncingGoogle(true);
    try {
      const res = await api.post('/google-calendar/sync-all');
      toast.success(res.data.mensaje || '¡Reservas sincronizadas con Google Calendar!');
      await cargarGoogleStatus();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Error al sincronizar con Google Calendar');
    } finally {
      setSyncingGoogle(false);
    }
  };

  const handleGuardarCredencialesGoogle = async (e) => {
    e.preventDefault();
    try {
      await api.post('/google-calendar/credentials', googleCredsForm);
      toast.success('Credenciales guardadas con éxito. Ya puedes conectar tu cuenta.');
      setModalGoogleCreds(false);
      await cargarGoogleStatus();
    } catch (err) {
      toast.error('Error al guardar credenciales');
    }
  };

  // Estados para Reportes
  const [reportesData, setReportesData] = useState(null);
  const [tipoReporte, setTipoReporte] = useState('mes'); // 'mes' o 'personalizado'
  const [mesReporte, setMesReporte] = useState(new Date().getMonth() + 1);
  const [anioReporte, setAnioReporte] = useState(new Date().getFullYear());
  const [fechaInicioReporte, setFechaInicioReporte] = useState(getFirstDayOfCurrentMonth());
  const [fechaFinReporte, setFechaFinReporte] = useState(getToday());
  const [loadingReportes, setLoadingReportes] = useState(false);
  const [activeBar, setActiveBar] = useState(null);

  const cargarReporte = async () => {
    if (tipoReporte === 'personalizado' && fechaInicioReporte > fechaFinReporte) {
      toast.error('La fecha de inicio no puede ser posterior a la fecha de fin');
      return;
    }
    setLoadingReportes(true);
    try {
      const params = { tipo: tipoReporte };
      if (tipoReporte === 'mes') {
        params.mes = mesReporte;
        params.anio = anioReporte;
      } else {
        params.fechaInicio = fechaInicioReporte;
        params.fechaFin = fechaFinReporte;
      }
      const res = await api.get('/admin/reportes', { params });
      setReportesData(res.data);
    } catch (err) {
      toast.error('Error al cargar reporte de estadísticas');
    } finally {
      setLoadingReportes(false);
    }
  };

  useEffect(() => {
    if (tab === 'reportes') {
      cargarReporte();
    }
  }, [tab, tipoReporte, mesReporte, anioReporte, fechaInicioReporte, fechaFinReporte]);

  const [nuevosClientesForm, setNuevosClientesForm] = useState(0);
  const [alertasDespachoCount, setAlertasDespachoCount] = useState(0);

  const cargarNuevosClientesCount = () => {
    api.get('/clientes/nuevos-count')
      .then(r => setNuevosClientesForm(r.data?.nuevos_formulario || 0))
      .catch(() => {});
    api.get('/despacho/alertas-count')
      .then(r => setAlertasDespachoCount(r.data?.total_alertas || 0))
      .catch(() => {});
  };

  // Cargar datos iniciales
  useEffect(() => {
    api.get('/admin/stats').then(r => setStats(r.data));
    api.get('/reservas').then(r => setReservas(r.data));
    api.get('/muebles?todos=true').then(r => setMuebles(r.data)).catch(() => {});
    api.get('/combos?todos=true').then(r => setCombos(r.data)).catch(() => {});
    api.get('/pagos/terminos').then(r => setTerminos(r.data.terminos)).catch(() => {});
    cargarNuevosClientesCount();
  }, []);

  useEffect(() => {
    const refrescarEnFoco = () => {
      cargarNuevosClientesCount();
      api.get('/reservas').then(r => {
        setReservas(r.data);
        setModalContrato(prev => {
          if (!prev) return null;
          const actualizada = r.data.find(item => item.id === prev.id);
          return actualizada ? { ...prev, ...actualizada } : prev;
        });
      }).catch(() => {});
    };
    const handleClientesEvent = () => cargarNuevosClientesCount();
    window.addEventListener('focus', refrescarEnFoco);
    window.addEventListener('clientes-nuevos-updated', handleClientesEvent);
    return () => {
      window.removeEventListener('focus', refrescarEnFoco);
      window.removeEventListener('clientes-nuevos-updated', handleClientesEvent);
    };
  }, []);

  useEffect(() => {
    setTerminosEdit(terminos);
  }, [terminos]);

  // ── Editar reserva ──────────────────────────────────────────────────────────
  const cerrarEditarReserva = () => {
    setReservaEditando(null);
    setEditRequiereTransporte(false);
    setEditCostoTransporte('');
    setEditRequiereDecoracion(false);
    setEditCostoDecoracion('');
    setCostoTransporteAgregar('');
    setCostoDecoracionAgregar('');
    setServicioNombreAgregar('');
    setServicioPrecioAgregar('');
    setItemsEditando([]);
  };

  const abrirEditarReserva = (r) => {
    setReservaEditando(r);
    setEditAlias(r.alias_cliente || '');
    setEditNombre(r.nombre_cliente || '');
    setEditCedula(r.cedula_cliente || '');
    setEditTelefono(r.telefono_cliente || '');
    setEditProvincia(r.provincia || 'Panamá');
    setEditDireccion(r.direccion_entrega || '');
    setEditNotas(r.notes || r.notas || '');
    setEditFechaInicio(r.fecha_inicio ? r.fecha_inicio.substring(0, 10) : '');
    setEditFechaFin(r.fecha_fin ? r.fecha_fin.substring(0, 10) : '');
    setEditTotal(r.total || '');
    setEditEstado(r.estado || 'pendiente');

    const esItemTransporte = (item) => {
      if (item.mueble_id || item.combo_id) return false;
      const n = (item.mueble || item.nombre || '').toLowerCase();
      return n.includes('transporte') || n.includes('flete') || n.includes('envio') || n.includes('envío');
    };

    const esItemDecoracion = (item) => {
      if (item.mueble_id || item.combo_id) return false;
      const n = (item.mueble || item.nombre || '').toLowerCase();
      return n.includes('decorac');
    };

    const itemTrans = (r.items || []).find(esItemTransporte);
    if (itemTrans) {
      setEditRequiereTransporte(true);
      const p = itemTrans.precio_unitario !== undefined && itemTrans.precio_unitario !== null ? itemTrans.precio_unitario : (itemTrans.subtotal || '');
      setEditCostoTransporte(String(p));
    } else {
      setEditRequiereTransporte(false);
      setEditCostoTransporte('');
    }

    const itemDeco = (r.items || []).find(esItemDecoracion);
    if (itemDeco) {
      setEditRequiereDecoracion(true);
      const p = itemDeco.precio_unitario !== undefined && itemDeco.precio_unitario !== null ? itemDeco.precio_unitario : (itemDeco.subtotal || '');
      setEditCostoDecoracion(String(p));
    } else {
      setEditRequiereDecoracion(false);
      setEditCostoDecoracion('');
    }

    const items = (r.items || []).filter(i => i && (i.mueble || i.combo_id || i.nombre)).filter(i => !esItemTransporte(i) && !esItemDecoracion(i)).map((i, idx) => {
      let customComps = i.componentes || [];
      if (i.combo_id && (!customComps || customComps.length === 0)) {
        const comboObj = combos.find(c => c.id === i.combo_id);
        if (comboObj && comboObj.items) {
          customComps = comboObj.items.map(ci => ({
            mueble_id: ci.mueble_id,
            nombre: ci.nombre,
            cantidad: ci.cantidad
          }));
        }
      }
      return {
        mueble_id: i.mueble_id || null,
        combo_id: i.combo_id || null,
        nombre: i.mueble || i.nombre,
        cantidad: i.cantidad,
        subtotal: i.subtotal,
        precio_unitario: i.precio_unitario !== undefined && i.precio_unitario !== null ? parseFloat(i.precio_unitario) : null,
        componentes: customComps
      };
    });
    
    items.sort((a, b) => {
      const aEsCombo = !!a.combo_id;
      const bEsCombo = !!b.combo_id;
      if (aEsCombo && !bEsCombo) return -1;
      if (!aEsCombo && bEsCombo) return 1;
      return (a.nombre || '').localeCompare(b.nombre || '', 'es', { sensitivity: 'base' });
    });
    setItemsEditando(items);
    setMuebleSeleccionado('');
    setCantidadAgregar(1);
    setTipoArticuloAgregar('mueble');
    setCostoTransporteAgregar('');
    setCostoDecoracionAgregar('');
    setServicioNombreAgregar('');
    setServicioPrecioAgregar('');

    // Carga diferida de componentes de combos si alguno no los tenía en memoria
    items.forEach(async (it, index) => {
      if (it.combo_id && (!it.componentes || it.componentes.length === 0)) {
        try {
          const res = await api.get(`/combos/${it.combo_id}`);
          if (res.data && res.data.items && res.data.items.length > 0) {
            const fetchedComps = res.data.items.map(ci => ({
              mueble_id: ci.mueble_id,
              nombre: ci.nombre,
              cantidad: parseInt(ci.cantidad) || 1
            }));
            setItemsEditando(prev => prev.map((p, pIdx) => pIdx === index ? { ...p, componentes: fetchedComps } : p));
          }
        } catch (e) {
          console.error('Error al cargar componentes del combo:', e);
        }
      }
    });
  };

  const agregarMuebleAReserva = async () => {
    if (tipoArticuloAgregar === 'transporte') {
      const costo = parseFloat(costoTransporteAgregar) || 0;
      setEditRequiereTransporte(true);
      setEditCostoTransporte(String(costo));
      recalcularTotal(itemsEditando, null, null, true, costo, editRequiereDecoracion, editCostoDecoracion);
      setCostoTransporteAgregar('');
      setTipoArticuloAgregar('mueble');
      toast.success('Transporte agregado a la reserva');
      return;
    }

    if (tipoArticuloAgregar === 'decoracion') {
      const costo = parseFloat(costoDecoracionAgregar) || 0;
      setEditRequiereDecoracion(true);
      setEditCostoDecoracion(String(costo));
      recalcularTotal(itemsEditando, null, null, editRequiereTransporte, editCostoTransporte, true, costo);
      setCostoDecoracionAgregar('');
      setTipoArticuloAgregar('mueble');
      toast.success('Decoración agregada a la reserva');
      return;
    }

    if (tipoArticuloAgregar === 'servicio') {
      if (!servicioNombreAgregar.trim()) return toast.error('Ingresa el nombre del servicio');
      const precioUnit = parseFloat(servicioPrecioAgregar) || 0;
      const cant = parseInt(cantidadAgregar) || 1;
      const nuevoServicio = {
        mueble_id: null,
        combo_id: null,
        nombre: servicioNombreAgregar.trim(),
        cantidad: cant,
        precio_unitario: precioUnit,
        subtotal: precioUnit * cant
      };
      const nuevosItems = [...itemsEditando, nuevoServicio].sort((a, b) => {
        const aEsCombo = !!a.combo_id;
        const bEsCombo = !!b.combo_id;
        if (aEsCombo && !bEsCombo) return -1;
        if (!aEsCombo && bEsCombo) return 1;
        return (a.nombre || '').localeCompare(b.nombre || '', 'es', { sensitivity: 'base' });
      });
      nuevosItems.sort((a, b) => {
        const aEsCombo = !!a.combo_id;
        const bEsCombo = !!b.combo_id;
        if (aEsCombo && !bEsCombo) return -1;
        if (!aEsCombo && bEsCombo) return 1;
        return (a.nombre || '').localeCompare(b.nombre || '', 'es', { sensitivity: 'base' });
      });
      setItemsEditando(nuevosItems);
      recalcularTotal(nuevosItems);
      setServicioNombreAgregar('');
      setServicioPrecioAgregar('');
      setCantidadAgregar(1);
      setTipoArticuloAgregar('mueble');
      toast.success(`Servicio "${nuevoServicio.nombre}" agregado`);
      return;
    }

    if (!muebleSeleccionado) return toast.error('Selecciona un artículo');

    if (tipoArticuloAgregar === 'combo') {
      const combo = combos.find(c => c.id === muebleSeleccionado);
      if (!combo) return;

      // Obtener o derivar componentes del combo automáticamente
      let rawItems = combo.items || [];
      if (!rawItems.length) {
        try {
          const res = await api.get(`/combos/${combo.id}`);
          if (res.data && res.data.items) {
            rawItems = res.data.items;
          }
        } catch (e) {
          console.error('Error cargando componentes del combo:', e);
        }
      }

      const comboComps = rawItems.map(ci => ({
        mueble_id: ci.mueble_id,
        nombre: ci.nombre,
        cantidad: parseInt(ci.cantidad) || 1
      }));

      const yaExiste = itemsEditando.find(i => i.combo_id === muebleSeleccionado);
      let nuevosItems;
      if (yaExiste) {
        nuevosItems = itemsEditando.map(i =>
          i.combo_id === muebleSeleccionado 
            ? { 
                ...i, 
                cantidad: i.cantidad + cantidadAgregar,
                componentes: (i.componentes && i.componentes.length > 0) ? i.componentes : comboComps
              } 
            : i
        );
      } else {
        nuevosItems = [...itemsEditando, {
          mueble_id: null,
          combo_id: combo.id,
          nombre: combo.nombre,
          cantidad: cantidadAgregar,
          precio_unitario: parseFloat(combo.precio_dia || 0),
          subtotal: parseFloat(combo.precio_dia || 0) * cantidadAgregar,
          componentes: comboComps
        }];
      }
      nuevosItems.sort((a, b) => {
        const aEsCombo = !!a.combo_id;
        const bEsCombo = !!b.combo_id;
        if (aEsCombo && !bEsCombo) return -1;
        if (!aEsCombo && bEsCombo) return 1;
        return (a.nombre || '').localeCompare(b.nombre || '', 'es', { sensitivity: 'base' });
      });
      setItemsEditando(nuevosItems);
      recalcularTotal(nuevosItems);
      setMuebleSeleccionado('');
      setCantidadAgregar(1);
      toast.success(`Combo "${combo.nombre}" agregado con todo su mobiliario`);
    } else {
      const mueble = muebles.find(m => m.id === muebleSeleccionado);
      if (!mueble) return;
      const yaExiste = itemsEditando.find(i => i.mueble_id === muebleSeleccionado);
      let nuevosItems;
      if (yaExiste) {
        nuevosItems = itemsEditando.map(i =>
          i.mueble_id === muebleSeleccionado ? { ...i, cantidad: i.cantidad + cantidadAgregar } : i
        );
      } else {
        nuevosItems = [...itemsEditando, {
          mueble_id: mueble.id,
          combo_id: null,
          nombre: mueble.nombre,
          cantidad: cantidadAgregar,
          precio_unitario: parseFloat(mueble.precio_dia || 0),
          subtotal: parseFloat(mueble.precio_dia || 0) * cantidadAgregar
        }];
      }
      nuevosItems.sort((a, b) => {
        const aEsCombo = !!a.combo_id;
        const bEsCombo = !!b.combo_id;
        if (aEsCombo && !bEsCombo) return -1;
        if (!aEsCombo && bEsCombo) return 1;
        return (a.nombre || '').localeCompare(b.nombre || '', 'es', { sensitivity: 'base' });
      });
      setItemsEditando(nuevosItems);
      recalcularTotal(nuevosItems);
      setMuebleSeleccionado('');
      setCantidadAgregar(1);
      toast.success(`${mueble.nombre} agregado`);
    }
  };

  const eliminarMuebleDeReserva = (itemIdx) => {
    setItemsEditando(prev => {
      const nuevos = prev.filter((_, idx) => idx !== itemIdx);
      const recalculados = recalcularTotal(nuevos);
      return recalculados || nuevos;
    });
    toast.success('Artículo eliminado de la reserva');
  };

  const actualizarCantidadItem = (itemIdx, nuevaCantidad) => {
    if (nuevaCantidad <= 0) return eliminarMuebleDeReserva(itemIdx);
    setItemsEditando(prev => {
      const nuevos = prev.map((item, idx) => {
        if (idx !== itemIdx) return item;
        return {
          ...item,
          cantidad: nuevaCantidad,
          subtotal: (item.precio_unitario || 0) * nuevaCantidad
        };
      });
      const recalculados = recalcularTotal(nuevos);
      return recalculados || nuevos;
    });
  };

  const actualizarPrecioItem = (itemIdx, nuevoPrecio) => {
    setItemsEditando(prev => {
      const nuevos = prev.map((item, idx) => {
        if (idx !== itemIdx) return item;
        return {
          ...item,
          precio_unitario: nuevoPrecio,
          subtotal: nuevoPrecio * item.cantidad
        };
      });
      const recalculados = recalcularTotal(nuevos);
      return recalculados || nuevos;
    });
  };

  const editarComponenteCombo = (itemIdx, compIdx, campo, valor) => {
    setItemsEditando(prev => prev.map((item, idx) => {
      if (idx !== itemIdx) return item;
      const nuevosComps = item.componentes.map((c, cIdx) => {
        if (cIdx !== compIdx) return c;
        return { ...c, [campo]: valor };
      });
      return { ...item, componentes: nuevosComps };
    }));
  };

  const eliminarComponenteCombo = (itemIdx, compIdx) => {
    setItemsEditando(prev => prev.map((item, idx) => {
      if (idx !== itemIdx) return item;
      const nuevosComps = item.componentes.filter((_, cIdx) => cIdx !== compIdx);
      return { ...item, componentes: nuevosComps };
    }));
  };

  const agregarComponenteCombo = (itemIdx, mueble) => {
    setItemsEditando(prev => prev.map((item, idx) => {
      if (idx !== itemIdx) return item;
      const yaExiste = (item.componentes || []).find(c => c.mueble_id === mueble.id);
      if (yaExiste) {
        toast.error('El artículo ya forma parte del combo');
        return item;
      }
      const nuevosComps = [...(item.componentes || []), {
        mueble_id: mueble.id,
        nombre: mueble.nombre,
        cantidad: 1
      }];
      return { ...item, componentes: nuevosComps };
    }));
  };

  const recalcularTotal = (
    items, 
    customInicio, 
    customFin, 
    customReqTrans, 
    customCostoTrans, 
    customReqDeco, 
    customCostoDeco
  ) => {
    const inicio = customInicio !== undefined && customInicio !== null ? customInicio : editFechaInicio;
    const fin = customFin !== undefined && customFin !== null ? customFin : editFechaFin;
    if (!inicio || !fin) return items;

    const [y1, m1, d1] = inicio.substring(0, 10).split('-');
    const [y2, m2, d2] = fin.substring(0, 10).split('-');
    const date1 = new Date(Number(y1), Number(m1) - 1, Number(d1));
    const date2 = new Date(Number(y2), Number(m2) - 1, Number(d2));
    const dias = Math.ceil((date2 - date1) / 86400000) + 1;

    if (dias <= 0) return items;

    const updatedItems = items.map(item => {
      if (item.combo_id) {
        let precio = item.precio_unitario;
        if (precio === undefined || precio === null || isNaN(precio)) {
          const combo = combos.find(c => c.id === item.combo_id);
          precio = combo ? parseFloat(combo.precio_dia || 0) : 0;
        }
        const subtotal = parseFloat(precio) * item.cantidad * dias;
        return { ...item, precio_unitario: precio, subtotal };
      } else if (item.mueble_id) {
        let precio = item.precio_unitario;
        if (precio === undefined || precio === null || isNaN(precio)) {
          const mueble = muebles.find(m => m.id === item.mueble_id);
          precio = mueble ? parseFloat(mueble.precio_dia || 0) : 0;
        }
        const subtotal = parseFloat(precio) * item.cantidad * dias;
        return { ...item, precio_unitario: precio, subtotal };
      } else {
        let precio = item.precio_unitario;
        if (precio === undefined || precio === null || isNaN(precio)) {
          precio = item.subtotal / item.cantidad || 0;
        }
        const subtotal = parseFloat(precio) * item.cantidad;
        return { ...item, precio_unitario: precio, subtotal };
      }
    });

    const subtotalArticulos = updatedItems.reduce((sum, item) => sum + parseFloat(item.subtotal || 0), 0);

    const reqTrans = customReqTrans !== undefined && customReqTrans !== null ? customReqTrans : editRequiereTransporte;
    const costoTrans = customCostoTrans !== undefined && customCostoTrans !== null ? customCostoTrans : editCostoTransporte;
    const totalTrans = reqTrans ? (parseFloat(costoTrans) || 0) : 0;

    const reqDeco = customReqDeco !== undefined && customReqDeco !== null ? customReqDeco : editRequiereDecoracion;
    const costoDeco = customCostoDeco !== undefined && customCostoDeco !== null ? customCostoDeco : editCostoDecoracion;
    const totalDeco = reqDeco ? (parseFloat(costoDeco) || 0) : 0;

    const total = subtotalArticulos + totalTrans + totalDeco;
    setEditTotal(total.toFixed(2));
    return updatedItems;
  };

  const guardarEdicionReserva = async (e) => {
    e.preventDefault();
    if (!editFechaInicio || !editFechaFin) return toast.error('Las fechas son obligatorias');
    if (itemsEditando.length === 0) return toast.error('La reserva debe tener al menos un artículo');
    setLoadingEdit(true);
    try {
      const formattedItems = [...itemsEditando].sort((a, b) => {
        const aEsCombo = !!a.combo_id;
        const bEsCombo = !!b.combo_id;
        if (aEsCombo && !bEsCombo) return -1;
        if (!aEsCombo && bEsCombo) return 1;
        return (a.nombre || a.mueble || '').localeCompare(b.nombre || b.mueble || '', 'es', { sensitivity: 'base' });
      }).map(i => ({ 
        mueble_id: i.mueble_id || null, 
        combo_id: i.combo_id || null, 
        cantidad: parseInt(i.cantidad) || 1,
        nombre: i.nombre || i.mueble || null,
        precio_unitario: i.precio_unitario !== undefined && i.precio_unitario !== null ? parseFloat(i.precio_unitario) : null,
        componentes: i.combo_id ? (i.componentes || []) : null
      }));

      if (editRequiereTransporte) {
        formattedItems.push({
          mueble_id: null,
          combo_id: null,
          nombre: 'Transporte',
          cantidad: 1,
          precio_unitario: parseFloat(editCostoTransporte) || 0,
          componentes: null
        });
      }

      if (editRequiereDecoracion) {
        formattedItems.push({
          mueble_id: null,
          combo_id: null,
          nombre: 'Decoración',
          cantidad: 1,
          precio_unitario: parseFloat(editCostoDecoracion) || 0,
          componentes: null
        });
      }

      const payload = {
        alias_cliente: editAlias.trim(),
        nombre_cliente: editNombre.trim(),
        cedula_cliente: editCedula.trim() || null,
        email_cliente: null,
        telefono_cliente: editTelefono.trim(),
        provincia: editProvincia || 'Panamá',
        direccion_entrega: editDireccion.trim(),
        notes: editNotas.trim(),
        notas: editNotas.trim(),
        fecha_inicio: editFechaInicio,
        fecha_fin: editFechaFin,
        total: parseFloat(editTotal) || 0,
        estado: editEstado,
        items: formattedItems
      };
      await api.put(`/reservas/${reservaEditando.id}`, payload);
      toast.success('Reserva actualizada correctamente');
      const resReservas = await api.get('/reservas');
      setReservas(resReservas.data);
      cerrarEditarReserva();
      api.get('/admin/stats').then(r => setStats(r.data));
      api.get('/muebles?todos=true').then(r => setMuebles(r.data));
    } catch (err) {
      toast.error(err.response?.data?.error || 'Error al actualizar la reserva');
    } finally {
      setLoadingEdit(false);
    }
  };

  // ── Eliminar reserva ────────────────────────────────────────────────────────
  const eliminarReserva = async (r) => {
    if (!window.confirm(`¿Eliminar definitivamente la reserva #${r.id.slice(0,8).toUpperCase()} de ${r.nombre_cliente}? Esta acción no se puede deshacer.`)) return;
    try {
      await api.delete(`/reservas/${r.id}`);
      setReservas(prev => prev.filter(x => x.id !== r.id));
      toast.success('Reserva eliminada');
      api.get('/admin/stats').then(res => setStats(res.data));
    } catch (err) {
      toast.error(err.response?.data?.error || 'Error al eliminar');
    }
  };

  // ── Pagos ───────────────────────────────────────────────────────────────────
  const abrirPagos = async (r) => {
    setModalPagos(r);
    setNuevoPagoMonto('');
    setNuevoPagoMetodo('efectivo');
    setNuevoPagoNotas('');
    setNuevoPagoFecha(getFechaHoy());
    try {
      const res = await api.get(`/pagos/reserva/${r.id}`);
      setPagosReserva(res.data.pagos);
      setTotalPagado(res.data.total_pagado);
      setSaldoPendiente(res.data.saldo_pendiente);
    } catch { toast.error('Error al cargar pagos'); }
  };

  const registrarPago = async () => {
    if (!nuevoPagoMonto || parseFloat(nuevoPagoMonto) <= 0) return toast.error('Ingresa un monto válido');
    setLoadingPago(true);
    try {
      const res = await api.post('/pagos', {
        reserva_id: modalPagos.id,
        monto: parseFloat(nuevoPagoMonto),
        metodo: nuevoPagoMetodo,
        notas: nuevoPagoNotas,
        fecha: nuevoPagoFecha || getFechaHoy()
      });
      const nuevosPagos = [...pagosReserva, res.data];
      setPagosReserva(nuevosPagos);
      const nuevoTotal = nuevosPagos.reduce((s, p) => s + parseFloat(p.monto), 0);
      setTotalPagado(nuevoTotal);
      setSaldoPendiente(parseFloat(modalPagos.total) - nuevoTotal);
      setReservas(prev => prev.map(r => r.id === modalPagos.id ? { ...r, pagos: nuevosPagos, total_pagado: nuevoTotal } : r));
      setNuevoPagoMonto('');
      setNuevoPagoNotas('');
      setNuevoPagoFecha(getFechaHoy());
      toast.success('Pago registrado');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Error al registrar pago');
    } finally {
      setLoadingPago(false);
    }
  };

  const pagarSaldoCompleto = async () => {
    if (saldoPendiente <= 0) {
      return toast.info('Esta reserva ya no tiene saldo adeudado');
    }
    const monto = parseFloat(saldoPendiente.toFixed(2));
    setLoadingPago(true);
    try {
      const res = await api.post('/pagos', {
        reserva_id: modalPagos.id,
        monto: monto,
        metodo: nuevoPagoMetodo || 'efectivo',
        notas: nuevoPagoNotas.trim() ? nuevoPagoNotas : 'Saldo cancelado / Pagado en su totalidad',
        fecha: nuevoPagoFecha || getFechaHoy()
      });
      const nuevosPagos = [...pagosReserva, res.data];
      setPagosReserva(nuevosPagos);
      const nuevoTotal = nuevosPagos.reduce((s, p) => s + parseFloat(p.monto), 0);
      setTotalPagado(nuevoTotal);
      setSaldoPendiente(parseFloat(modalPagos.total) - nuevoTotal);
      setReservas(prev => prev.map(r => r.id === modalPagos.id ? { ...r, pagos: nuevosPagos, total_pagado: nuevoTotal } : r));
      setNuevoPagoMonto('');
      setNuevoPagoNotas('');
      setNuevoPagoFecha(getFechaHoy());
      api.get('/admin/stats').then(r => setStats(r.data)).catch(() => {});
      toast.success(`¡Saldo completado! Pago de $${monto.toFixed(2)} registrado.`);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Error al registrar pago');
    } finally {
      setLoadingPago(false);
    }
  };

  const eliminarPago = async (pagoId) => {
    if (!window.confirm('¿Eliminar este pago?')) return;
    try {
      await api.delete(`/pagos/${pagoId}`);
      const nuevosPagos = pagosReserva.filter(p => p.id !== pagoId);
      setPagosReserva(nuevosPagos);
      const nuevoTotal = nuevosPagos.reduce((s, p) => s + parseFloat(p.monto), 0);
      setTotalPagado(nuevoTotal);
      setSaldoPendiente(parseFloat(modalPagos.total) - nuevoTotal);
      setReservas(prev => prev.map(r => r.id === modalPagos.id ? { ...r, pagos: nuevosPagos, total_pagado: nuevoTotal } : r));
      toast.success('Pago eliminado');
    } catch { toast.error('Error al eliminar pago'); }
  };

  // ── Contrato PDF y Enlace de Confirmación ────────────────────────────────────
  const obtenerUrlContratoPublico = (reservaId) => {
    return `${window.location.origin}/contrato/${reservaId}`;
  };

  const construirMensajeWhatsAppContrato = (reserva, plantilla) => {
    if (!reserva) return '';
    const rawTemplate = plantilla !== undefined ? plantilla : (config?.mensaje_whatsapp_contrato || DEFAULT_WHATSAPP_CONTRATO);
    const url = obtenerUrlContratoPublico(reserva.id || 'reserva-id');
    const nombreEmpresa = config?.nombre_empresa || 'Alquila tu Party';
    const nombreCliente = reserva.nombre_cliente || 'Cliente';
    const codigoReserva = (reserva.id || '').replace(/-/g, '').slice(0, 8).toUpperCase() || '0021FA18';

    let msg = rawTemplate || DEFAULT_WHATSAPP_CONTRATO;
    msg = msg.replace(/\{cliente\}/gi, nombreCliente);
    msg = msg.replace(/\{empresa\}/gi, nombreEmpresa);
    msg = msg.replace(/\{reserva\}/gi, codigoReserva);
    msg = msg.replace(/\{enlace\}|\{link\}/gi, url);

    if (!msg.includes(url)) {
      msg += `\n\n👉 Enlace al contrato:\n${url}`;
    }
    return msg;
  };

  const abrirContrato = async (r) => {
    setModalContrato(r);
    setContratoAbono(r.contrato_abono_extra > 0 ? String(r.contrato_abono_extra) : '');
    setMensajeWAPersonalizado(construirMensajeWhatsAppContrato(r));
    setMostrarEditorWA(false);
    try {
      const res = await api.get(`/pagos/reserva/${r.id}`);
      setPagosParaContrato(res.data.pagos);
    } catch { setPagosParaContrato([]); }
  };

  const guardarAbonoExtraContrato = async (reserva) => {
    const abonoNum = parseFloat(contratoAbono) || 0;
    try {
      const res = await api.patch(`/reservas/${reserva.id}/confirmacion-contrato`, {
        contrato_abono_extra: abonoNum
      });
      setReservas(prev => prev.map(r => r.id === reserva.id ? { ...r, ...res.data } : r));
      setModalContrato(prev => prev && prev.id === reserva.id ? { ...prev, ...res.data } : prev);
    } catch {
      // No bloquear envío si falla el guardado opcional
    }
  };

  const copiarEnlaceContrato = async (reserva) => {
    await guardarAbonoExtraContrato(reserva);
    const url = obtenerUrlContratoPublico(reserva.id);
    try {
      await navigator.clipboard.writeText(url);
      toast.success('¡Enlace del contrato copiado al portapapeles!');
    } catch {
      window.prompt('Copia este enlace para enviarlo al cliente:', url);
    }
  };

  const enviarContratoPorWhatsApp = async (reserva, textoPersonalizado = null) => {
    await guardarAbonoExtraContrato(reserva);
    const msg = (typeof textoPersonalizado === 'string' && textoPersonalizado.trim().length > 0)
      ? textoPersonalizado
      : (mensajeWAPersonalizado && mensajeWAPersonalizado.trim().length > 0
          ? mensajeWAPersonalizado
          : construirMensajeWhatsAppContrato(reserva));
    const encoded = encodeURIComponent(msg);
    const cleanPhone = (reserva.telefono_cliente || '').replace(/\D/g, '');
    const waUrl = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encoded}`
      : `https://api.whatsapp.com/send?text=${encoded}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const cambiarConfirmacionContrato = async (reserva, nuevoEstado) => {
    try {
      const res = await api.patch(`/reservas/${reserva.id}/confirmacion-contrato`, {
        contrato_confirmado: nuevoEstado
      });
      setReservas(prev => prev.map(r => r.id === reserva.id ? { ...r, ...res.data } : r));
      setModalContrato(prev => prev && prev.id === reserva.id ? { ...prev, ...res.data } : prev);
      toast.success(nuevoEstado ? 'Contrato marcado como Confirmado (Verde)' : 'Contrato marcado como Pendiente de confirmar (Rojo)');
    } catch {
      toast.error('Error al actualizar el estado de confirmación del contrato');
    }
  };

  const guardarTerminos = async () => {
    setLoadingTerminos(true);
    try {
      await api.put('/pagos/terminos', { terminos: terminosEdit });
      setTerminos(terminosEdit);
      toast.success('Términos guardados');
    } catch { toast.error('Error al guardar términos'); }
    finally { setLoadingTerminos(false); }
  };

  // ── Mobiliario ───────────────────────────────────────────────────────────────
  const cambiarEstado = async (id, estado) => {
    try {
      await api.patch(`/reservas/${id}/estado`, { estado });
      setReservas(prev => prev.map(r => r.id === id ? { ...r, estado } : r));
      toast.success('Estado actualizado');
      api.get('/admin/stats').then(r => setStats(r.data)).catch(() => {});
      api.get('/muebles?todos=true').then(r => setMuebles(r.data)).catch(() => {});
    } catch { toast.error('Error al actualizar'); }
  };

  const agregarImagen = (e) => {
    e.preventDefault();
    if (!nuevaImagenUrl.trim()) return;
    if (!nuevaImagenUrl.startsWith('http://') && !nuevaImagenUrl.startsWith('https://')) {
      return toast.error('La URL debe iniciar con http:// o https://');
    }
    setImagenes(prev => [...prev, nuevaImagenUrl.trim()]);
    setNuevaImagenUrl('');
  };

  const handleImageUpload = (e) => {
    const files = Array.from(e.target.files);
    if (!files || files.length === 0) return;

    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const MAX_WIDTH = 800;
          const MAX_HEIGHT = 800;
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > MAX_WIDTH) {
              height *= MAX_WIDTH / width;
              width = MAX_WIDTH;
            }
          } else {
            if (height > MAX_HEIGHT) {
              width *= MAX_HEIGHT / height;
              height = MAX_HEIGHT;
            }
          }

          canvas.width = width;
          canvas.height = height;

          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);

          // Comprimir al 60% en formato JPEG para optimizar espacio en base de datos
          const dataUrl = canvas.toDataURL('image/jpeg', 0.6);
          setImagenes(prev => [...prev, dataUrl]);
        };
        img.src = event.target.result;
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const eliminarImagen = (index) => setImagenes(prev => prev.filter((_, i) => i !== index));

  const iniciarEditarMueble = (m) => {
    setMuebleEditando(m);
    setNombre(m.nombre);
    setDescripcion(m.descripcion || '');
    setPrecioDia(m.precio_dia || '');
    setStock(m.stock);
    setImagenes(m.imagenes || []);
    setActivo(m.activo);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const eliminarMueble = async (id, nombreMueble) => {
    if (!window.confirm(`¿Eliminar definitivamente el mueble "${nombreMueble}" de la base de datos? Esta acción no se puede deshacer.`)) return;
    try {
      await api.delete(`/muebles/${id}`);
      toast.success(`Mueble "${nombreMueble}" eliminado`);
      api.get('/admin/stats').then(r => setStats(r.data));
      api.get('/muebles?todos=true').then(r => setMuebles(r.data));
    } catch (error) {
      toast.error(error.response?.data?.error || 'Error al eliminar el mueble');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!nombre.trim()) return toast.error('El nombre es obligatorio');
    if (!stock || parseInt(stock) < 0) return toast.error('El stock no puede ser negativo');
    setLoadingForm(true);
    try {
      const payload = {
        nombre: nombre.trim(),
        descripcion: descripcion.trim(),
        categoria_id: null,
        precio_dia: precioDia ? parseFloat(precioDia) : 0.00,
        precio_semana: null,
        precio_mes: null,
        stock: parseInt(stock),
        imagenes,
        activo: muebleEditando ? activo : true
      };

      if (muebleEditando) {
        const res = await api.put(`/muebles/${muebleEditando.id}`, payload);
        toast.success(`Mueble "${res.data.nombre}" actualizado con éxito`);
      } else {
        const res = await api.post('/muebles', payload);
        toast.success(`Mueble "${res.data.nombre}" creado con éxito`);
      }

      setNombre(''); setDescripcion(''); setPrecioDia('');
      setStock('1'); setImagenes([]); setNuevaImagenUrl('');
      setActivo(true);
      setMuebleEditando(null);
      api.get('/admin/stats').then(r => setStats(r.data));
      api.get('/muebles?todos=true').then(r => setMuebles(r.data));
    } catch (error) {
      toast.error(error.response?.data?.error || 'Error al guardar el mueble');
    } finally {
      setLoadingForm(false);
    }
  };

  // ── Combos y Paquetes CRUD ──────────────────────────────────────────────────
  const agregarMuebleAlCombo = () => {
    if (!muebleParaComboSeleccionado) return toast.error('Selecciona un mueble');
    const mueble = muebles.find(m => m.id === muebleParaComboSeleccionado);
    if (!mueble) return;
    const yaExiste = comboItems.find(i => i.mueble_id === muebleParaComboSeleccionado);
    if (yaExiste) {
      setComboItems(prev => prev.map(i => i.mueble_id === muebleParaComboSeleccionado ? { ...i, cantidad: i.cantidad + cantidadParaComboAgregar } : i));
    } else {
      setComboItems(prev => [...prev, { mueble_id: mueble.id, nombre: mueble.nombre, cantidad: cantidadParaComboAgregar }]);
    }
    setMuebleParaComboSeleccionado('');
    setCantidadParaComboAgregar(1);
    toast.success(`${mueble.nombre} añadido al combo`);
  };

  const eliminarMuebleDelCombo = (mueble_id) => {
    setComboItems(prev => prev.filter(i => i.mueble_id !== mueble_id));
    toast.success('Mueble quitado del combo');
  };

  const iniciarEditarCombo = (c) => {
    setComboEditando(c);
    setComboNombre(c.nombre);
    setComboDescripcion(c.descripcion || '');
    setComboPrecioDia(c.precio_dia || '');
    setComboItems(c.items.map(i => ({ mueble_id: i.mueble_id, nombre: i.nombre, cantidad: i.cantidad })));
    setComboActivo(c.activo !== undefined ? c.activo : true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmitCombo = async (e) => {
    e.preventDefault();
    if (!comboNombre.trim()) return toast.error('El nombre es obligatorio');
    if (comboItems.length === 0) return toast.error('El combo debe incluir al menos un mueble');
    setLoadingComboForm(true);
    try {
      const payload = {
        nombre: comboNombre.trim(),
        descripcion: comboDescripcion.trim(),
        precio_dia: comboPrecioDia ? parseFloat(comboPrecioDia) : 0.00,
        precio_semana: null,
        precio_mes: null,
        items: comboItems,
        activo: comboEditando ? comboActivo : true
      };
      
      if (comboEditando) {
        const res = await api.put(`/combos/${comboEditando.id}`, payload);
        toast.success(`Combo "${res.data.nombre}" actualizado con éxito`);
      } else {
        await api.post('/combos', payload);
        toast.success(`Combo creado con éxito`);
      }
      
      setComboNombre('');
      setComboDescripcion('');
      setComboPrecioDia('');
      setComboItems([]);
      setComboActivo(true);
      setComboEditando(null);
      
      api.get('/combos?todos=true').then(r => setCombos(r.data));
    } catch (error) {
      toast.error(error.response?.data?.error || 'Error al guardar el combo');
    } finally {
      setLoadingComboForm(false);
    }
  };

  const eliminarCombo = async (id) => {
    if (!window.confirm('¿Eliminar definitivamente este combo de la base de datos? Esta acción no se puede deshacer.')) return;
    try {
      await api.delete(`/combos/${id}`);
      setCombos(prev => prev.filter(c => c.id !== id));
      toast.success('Combo eliminado');
    } catch {
      toast.error('Error al eliminar combo');
    }
  };



  // ── RENDER ──────────────────────────────────────────────────────────────────
  return (
    <div className="admin-page-container" style={{ maxWidth: (tab === 'clientes' || tab === 'reservas' || tab === 'entregas') ? 1280 : 1100, margin: '0 auto', padding: isMobile ? '1rem 0.75rem' : '2rem', width: '100%', boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '0.75rem' }}>
        <h1 style={{ margin: 0, fontSize: isMobile ? '1.35rem' : '1.8rem', color: '#1e293b' }}>
          {tab === 'dashboard' ? 'Panel de administración' : 
           tab === 'reservas' ? 'Gestión de Reservas' : 
           tab === 'entregas' ? 'Control y Despacho de Entregas' : 
           tab === 'clientes' ? 'Gestión de Clientes' : 
           tab === 'sucursales' ? 'Gestión de Sucursales y Distribución' :
           tab === 'mobiliario' ? 'Inventario de Mobiliario' : 
           tab === 'combos' ? 'Combos y Paquetes' : 
           tab === 'reportes' ? 'Estadísticas e Ingresos' : 
           tab === 'configuracion' ? 'Configuración de la Empresa y Estética' :
           'Términos del Contrato'}
        </h1>
        {tab === 'reservas' && (
          <Link
            to="/catalogo"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              padding: isMobile ? '8px 14px' : '10px 18px',
              background: '#4a6cf7',
              color: '#fff',
              borderRadius: '8px',
              textDecoration: 'none',
              fontWeight: 600,
              fontSize: isMobile ? '13px' : '14px',
              boxShadow: '0 2px 8px rgba(74, 108, 247, 0.25)',
              transition: 'background 0.2s',
              width: isMobile ? '100%' : 'auto'
            }}
            onMouseOver={e => e.currentTarget.style.background = '#3b5bdb'}
            onMouseOut={e => e.currentTarget.style.background = '#4a6cf7'}
          >
            <span>➕</span>
            <span>Nueva Reserva</span>
          </Link>
        )}
      </div>

      {/* ── Barra de Pestañas Superior del Panel de Administración ── */}
      <div style={{
        display: 'flex',
        gap: '8px',
        overflowX: 'auto',
        paddingBottom: '8px',
        marginBottom: '1.5rem',
        borderBottom: '2px solid #e2e8f0',
        WebkitOverflowScrolling: 'touch',
        scrollbarWidth: 'none'
      }}>
        {[
          { id: 'dashboard', label: 'Resumen', icon: '📊' },
          { id: 'reservas', label: 'Reservas', icon: '📋' },
          { id: 'despacho', label: 'Despacho', icon: '🚚', badge: alertasDespachoCount },
          { id: 'entregas', label: 'Bodega', icon: '📦' },
          { id: 'clientes', label: 'Clientes', icon: '👥', badge: nuevosClientesForm },
          { id: 'sucursales', label: 'Sucursales', icon: '🏢' },
          { id: 'mobiliario', label: 'Mobiliario', icon: '🪑' },
          { id: 'combos', label: 'Combos', icon: '🎁' },
          { id: 'reportes', label: 'Reportes', icon: '📈' },
          { id: 'terminos', label: 'Términos', icon: '📄' },
          { id: 'configuracion', label: 'Configuración', icon: '🎨' },
        ].map(t => (
          <button
            key={t.id}
            onClick={() => setSearchParams({ tab: t.id })}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: isMobile ? '8px 14px' : '10px 18px',
              borderRadius: '12px',
              border: tab === t.id ? '1px solid #4f46e5' : (t.badge > 0 ? '1px solid #ef4444' : '1px solid #e2e8f0'),
              background: tab === t.id ? '#4f46e5' : '#ffffff',
              color: tab === t.id ? '#ffffff' : '#475569',
              fontWeight: tab === t.id ? 700 : 600,
              fontSize: isMobile ? '12px' : '13px',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              boxShadow: tab === t.id ? '0 4px 14px rgba(79, 70, 229, 0.28)' : '0 1px 2px rgba(0,0,0,0.03)',
              transition: 'all 0.18s ease'
            }}
          >
            <span style={{ fontSize: 16 }}>{t.icon}</span>
            <span>{t.label}</span>
            {t.badge > 0 && (
              <span style={{
                background: '#ef4444',
                color: '#fff',
                fontSize: '11px',
                fontWeight: 800,
                padding: '2px 8px',
                borderRadius: '999px',
                lineHeight: 1.2,
                boxShadow: '0 2px 6px rgba(239, 68, 68, 0.4)'
              }}>
                {t.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ── Dashboard ── */}
      {tab === 'dashboard' && stats && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', marginBottom: '2rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
            {[
              { label: 'Total reservas', value: stats.total_reservas, icon: '📋', bg: '#e0e7ff', color: '#4338ca' },
              { label: 'Ingresos totales', value: `$${stats.ingresos_total?.toFixed(2)}`, icon: '💰', bg: '#dcfce7', color: '#15803d' },
              { label: 'Muebles activos', value: stats.total_muebles, icon: '🪑', bg: '#fef3c7', color: '#b45309' },
              { label: 'Combos activos', value: stats.total_combos || 0, icon: '🎁', bg: '#f3e8ff', color: '#7e22ce' },
              { label: 'Pendientes', value: stats.reservas_pendientes, icon: '⏳', bg: '#fee2e2', color: '#b91c1c' },
            ].map((s, idx) => (
              <div 
                key={s.label} 
                style={{ 
                  background: '#ffffff', 
                  borderRadius: 16, 
                  padding: isMobile ? '1.25rem 1rem' : '1.5rem', 
                  boxShadow: '0 4px 20px -2px rgba(15, 23, 42, 0.05)', 
                  border: '1px solid #e2e8f0',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gridColumn: isMobile && idx === 4 ? '1 / -1' : 'auto',
                  transition: 'all 0.2s ease'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                  <span style={{ color: '#64748b', fontSize: 13, fontWeight: 600 }}>{s.label}</span>
                  <div style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: s.bg,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 18
                  }}>
                    {s.icon}
                  </div>
                </div>
                <div style={{ fontSize: isMobile ? '1.5rem' : '1.85rem', fontWeight: 800, color: '#0f172a', letterSpacing: '-0.02em' }}>
                  {s.value}
                </div>
              </div>
            ))}
          </div>

          {/* Tarjeta de Datos de la Empresa para Contratos */}
          <div style={{ background: '#ffffff', borderRadius: 16, padding: '1.75rem', boxShadow: '0 4px 20px -2px rgba(15, 23, 42, 0.05)', border: '1px solid #e2e8f0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.2rem', color: '#1e293b', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  🏢 Datos de la Empresa (Membrete de Contratos)
                </h3>
                <p style={{ margin: '4px 0 0 0', color: '#64748b', fontSize: '13px' }}>
                  Estos datos aparecerán debajo de <strong>{configForm.nombre_empresa || 'Alquila Tu Party'}</strong> en la hoja de contrato. Todos son opcionales y solo se plasmarán los que estén rellenados, sin dejar espacios vacíos.
                </p>
              </div>
              <button
                type="button"
                onClick={handleGuardarConfiguracion}
                disabled={guardandoConfig}
                style={{
                  padding: '9px 18px',
                  background: configForm.color_primario || '#2563eb',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 8,
                  fontWeight: 700,
                  fontSize: 13.5,
                  cursor: guardandoConfig ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 2px 6px rgba(37,99,235,0.25)'
                }}
              >
                <span>💾</span>
                <span>{guardandoConfig ? 'Guardando...' : 'Guardar Datos'}</span>
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem' }}>
              <div>
                <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 5 }}>
                  📍 Dirección de la Empresa
                </label>
                <input
                  type="text"
                  value={configForm.direccion_empresa || ''}
                  onChange={e => setConfigForm({ ...configForm, direccion_empresa: e.target.value })}
                  placeholder="Ej: Nuevo Arraiján, Juan Demóstenes Arosemena, Panamá"
                  style={{ width: '100%', padding: '10px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 13.5, boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 5 }}>
                  📱 Teléfono / Celular
                </label>
                <input
                  type="text"
                  value={configForm.telefono_contacto || ''}
                  onChange={e => setConfigForm({ ...configForm, telefono_contacto: e.target.value })}
                  placeholder="Ej: +50767787190"
                  style={{ width: '100%', padding: '10px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 13.5, boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 5 }}>
                  ✉️ Correo Electrónico (Email)
                </label>
                <input
                  type="email"
                  value={configForm.email_contacto || ''}
                  onChange={e => setConfigForm({ ...configForm, email_contacto: e.target.value })}
                  placeholder="Ej: alquilatuparty@gmail.com"
                  style={{ width: '100%', padding: '10px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 13.5, boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 5 }}>
                  📸 Instagram
                </label>
                <input
                  type="text"
                  value={configForm.instagram_empresa || ''}
                  onChange={e => setConfigForm({ ...configForm, instagram_empresa: e.target.value })}
                  placeholder="Ej: @alquilatuparty"
                  style={{ width: '100%', padding: '10px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 13.5, boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 5 }}>
                  🌐 Sitio Web / Enlace (Opcional)
                </label>
                <input
                  type="text"
                  value={configForm.sitio_web || ''}
                  onChange={e => setConfigForm({ ...configForm, sitio_web: e.target.value })}
                  placeholder="Ej: https://alquila-tu-party.alquilame.io"
                  style={{ width: '100%', padding: '10px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 13.5, boxSizing: 'border-box' }}
                />
              </div>

              <MetodosPagoEditor
                metodos={configForm.metodos_pago}
                onChange={(nuevosMetodos) => setConfigForm({ ...configForm, metodos_pago: nuevosMetodos })}
                colorPrimario={configForm.color_primario}
              />
            </div>

            {/* Vista Previa del Membrete */}
            <div style={{ marginTop: '1.25rem', background: '#f8fafc', padding: '1rem', borderRadius: 8, border: '1px dashed #cbd5e1' }}>
              <span style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: 6 }}>
                Vista previa del membrete en el contrato:
              </span>
              <div style={{ fontSize: 16, fontWeight: 800, color: configForm.color_primario || '#2563eb', marginBottom: 2 }}>
                {configForm.nombre_empresa || 'Alquila Tu Party'}
              </div>
              <div style={{ fontSize: 11, color: '#475569', lineHeight: 1.35 }}>
                {configForm.direccion_empresa?.trim() && <div>{configForm.direccion_empresa.trim()}</div>}
                {configForm.telefono_contacto?.trim() && (
                  <div>{configForm.telefono_contacto.toLowerCase().startsWith('cel') ? configForm.telefono_contacto : `Cel: ${configForm.telefono_contacto}`}</div>
                )}
                {configForm.email_contacto?.trim() && (
                  <div>{configForm.email_contacto.toLowerCase().startsWith('email') ? configForm.email_contacto : `Email: ${configForm.email_contacto}`}</div>
                )}
                {configForm.instagram_empresa?.trim() && (
                  <div>{configForm.instagram_empresa.toLowerCase().startsWith('instagram') ? configForm.instagram_empresa : `Instagram: ${configForm.instagram_empresa}`}</div>
                )}
                {normalizarMetodosPago(configForm.metodos_pago).length > 0 ? (
                  <div style={{ marginTop: 2 }}>
                    <div style={{ fontWeight: 700, color: '#334155' }}>Métodos de pago:</div>
                    {normalizarMetodosPago(configForm.metodos_pago).map((m, idx) => {
                      let nombreLimpio = (m.nombre || '').trim();
                      const detalleLimpio = (m.detalle || '').trim();
                      nombreLimpio = nombreLimpio.replace(/^(métodos?\s+de\s+pago\s*[:\-]?\s*)/i, '').trim();
                      const label = nombreLimpio ? (detalleLimpio ? (nombreLimpio.endsWith(':') ? nombreLimpio : `${nombreLimpio}:`) : nombreLimpio) : '';
                      return (
                        <div key={idx} style={{ paddingLeft: 6, marginBottom: 1 }}>
                          • {label ? <strong>{label} </strong> : ''}{detalleLimpio || ''}
                        </div>
                      );
                    })}
                  </div>
                ) : formatearMetodosPagoTexto(configForm.metodos_pago) ? (
                  <div>{formatearMetodosPagoTexto(configForm.metodos_pago).toLowerCase().includes('pago') ? formatearMetodosPagoTexto(configForm.metodos_pago) : `Métodos de pago: ${formatearMetodosPagoTexto(configForm.metodos_pago)}`}</div>
                ) : null}
                {configForm.sitio_web?.trim() && <div>{configForm.sitio_web.trim()}</div>}
                {!configForm.direccion_empresa?.trim() && !configForm.telefono_contacto?.trim() && !configForm.email_contacto?.trim() && !configForm.instagram_empresa?.trim() && !formatearMetodosPagoTexto(configForm.metodos_pago) && !configForm.sitio_web?.trim() && (
                  <div style={{ color: '#94a3b8', fontStyle: 'italic' }}>Sin datos adicionales ingresados (no se mostrarán espacios vacíos)</div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Reservas ── */}
      {tab === 'reservas' && (() => {
        // Filtrar reservas según texto y estado
        const reservasFiltradas = reservas.filter(r => {
          // En la pestaña de lista, no mostrar completadas a menos que se filtre explícitamente por 'completada'
          if (vistaReservas === 'lista' && filtroEstadoReservas === 'todos' && r.estado === 'completada') {
            return false;
          }
          if (filtroEstadoReservas !== 'todos' && r.estado !== filtroEstadoReservas) return false;
          if (!filtroTextoReservas.trim()) return true;
          const query = filtroTextoReservas.toLowerCase().trim();
          const nombre = (r.nombre_cliente || '').toLowerCase();
          const alias = (r.alias_cliente || '').toLowerCase();
          const email = (r.email_cliente || '').toLowerCase();
          const tel = (r.telefono_cliente || '').toLowerCase();
          const id = String(r.id || '');
          return nombre.includes(query) || alias.includes(query) || email.includes(query) || tel.includes(query) || id.includes(query);
        });

        // En la opción de lista: ordenar las reservas más cercanas al inicio y las más lejanas al final
        const reservasLista = [...reservasFiltradas].sort((a, b) => {
          if (filtroEstadoReservas === 'completada') {
            const fA = (a.fecha_inicio || '').substring(0, 10);
            const fB = (b.fecha_inicio || '').substring(0, 10);
            return fB.localeCompare(fA);
          }
          const fA = (a.fecha_inicio || '').substring(0, 10);
          const fB = (b.fecha_inicio || '').substring(0, 10);
          if (fA !== fB) {
            if (!fA) return 1;
            if (!fB) return -1;
            return fA.localeCompare(fB);
          }
          const finA = (a.fecha_fin || '').substring(0, 10);
          const finB = (b.fecha_fin || '').substring(0, 10);
          if (finA !== finB) {
            return finA.localeCompare(finB);
          }
          return (a.nombre_cliente || '').localeCompare(b.nombre_cliente || '');
        });

        // Días de la semana seleccionada
        const diasSemana = getDaysOfWeek(fechaRefSemana);

        // Matriz del mes seleccionado
        const anioMes = fechaRefMes.getFullYear();
        const mesIdx = fechaRefMes.getMonth();
        const diasCalendarioMes = getMonthCalendarMatrix(anioMes, mesIdx);

        // Función de navegación de día
        const navegarDia = (delta) => {
          setFechaRefDia(prev => {
            const n = new Date(prev);
            n.setDate(n.getDate() + delta);
            return n;
          });
        };

        // Funciones de navegación de semana
        const navegarSemana = (delta) => {
          setFechaRefSemana(prev => {
            const n = new Date(prev);
            n.setDate(n.getDate() + delta * 7);
            return n;
          });
        };

        // Funciones de navegación de mes
        const navegarMes = (delta) => {
          setFechaRefMes(prev => {
            const n = new Date(prev);
            n.setMonth(n.getMonth() + delta);
            return n;
          });
        };

        const todayStr = getToday();

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            {/* Barra de Filtro de Vistas y Búsqueda */}
            <div style={{
              background: '#fff',
              borderRadius: 12,
              padding: '14px 20px',
              boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px'
            }}>
              {/* 4 Iconos / Botones de Vista (Lista, Día, Semana, Mes) */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#f1f3f9', padding: '4px', borderRadius: '10px' }}>
                <button
                  type="button"
                  onClick={() => setVistaReservas('lista')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '8px 16px',
                    borderRadius: '8px',
                    border: 'none',
                    background: vistaReservas === 'lista' ? '#4a6cf7' : 'transparent',
                    color: vistaReservas === 'lista' ? '#fff' : '#4b5563',
                    fontWeight: 700,
                    fontSize: '14px',
                    cursor: 'pointer',
                    boxShadow: vistaReservas === 'lista' ? '0 2px 8px rgba(74, 108, 247, 0.35)' : 'none',
                    transition: 'all 0.2s'
                  }}
                  title="Ver en formato Lista"
                >
                  <span style={{ fontSize: '17px' }}>📋</span>
                  <span>Lista</span>
                </button>

                <button
                  type="button"
                  onClick={() => setVistaReservas('dia')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '8px 16px',
                    borderRadius: '8px',
                    border: 'none',
                    background: vistaReservas === 'dia' ? '#4a6cf7' : 'transparent',
                    color: vistaReservas === 'dia' ? '#fff' : '#4b5563',
                    fontWeight: 700,
                    fontSize: '14px',
                    cursor: 'pointer',
                    boxShadow: vistaReservas === 'dia' ? '0 2px 8px rgba(74, 108, 247, 0.35)' : 'none',
                    transition: 'all 0.2s'
                  }}
                  title="Ver reservas por Día específico"
                >
                  <span style={{ fontSize: '17px' }}>📅</span>
                  <span>Día</span>
                </button>

                <button
                  type="button"
                  onClick={() => setVistaReservas('semana')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '8px 16px',
                    borderRadius: '8px',
                    border: 'none',
                    background: vistaReservas === 'semana' ? '#4a6cf7' : 'transparent',
                    color: vistaReservas === 'semana' ? '#fff' : '#4b5563',
                    fontWeight: 700,
                    fontSize: '14px',
                    cursor: 'pointer',
                    boxShadow: vistaReservas === 'semana' ? '0 2px 8px rgba(74, 108, 247, 0.35)' : 'none',
                    transition: 'all 0.2s'
                  }}
                  title="Ver en formato Semana"
                >
                  <span style={{ fontSize: '17px' }}>📆</span>
                  <span>Semana</span>
                </button>

                <button
                  type="button"
                  onClick={() => setVistaReservas('mes')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '8px 16px',
                    borderRadius: '8px',
                    border: 'none',
                    background: vistaReservas === 'mes' ? '#4a6cf7' : 'transparent',
                    color: vistaReservas === 'mes' ? '#fff' : '#4b5563',
                    fontWeight: 700,
                    fontSize: '14px',
                    cursor: 'pointer',
                    boxShadow: vistaReservas === 'mes' ? '0 2px 8px rgba(74, 108, 247, 0.35)' : 'none',
                    transition: 'all 0.2s'
                  }}
                  title="Ver en formato Mes"
                >
                  <span style={{ fontSize: '17px' }}>🗓️</span>
                  <span>Mes</span>
                </button>
              </div>

              {/* Filtros complementarios de búsqueda y estado */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', flex: 1, justifyContent: 'flex-end' }}>
                <div style={{ position: 'relative', minWidth: 200, flex: '1 1 200px', maxWidth: 300 }}>
                  <input
                    type="text"
                    placeholder="🔍 Buscar alias, cliente, tel..."
                    value={filtroTextoReservas}
                    onChange={e => setFiltroTextoReservas(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: 8,
                      border: '1px solid #ddd',
                      fontSize: 13,
                      boxSizing: 'border-box'
                    }}
                  />
                  {filtroTextoReservas && (
                    <button
                      onClick={() => setFiltroTextoReservas('')}
                      style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'transparent', cursor: 'pointer', color: '#999', fontSize: 12 }}
                    >
                      ✕
                    </button>
                  )}
                </div>

                <select
                  value={filtroEstadoReservas}
                  onChange={e => setFiltroEstadoReservas(e.target.value)}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 8,
                    border: '1px solid #ddd',
                    fontSize: 13,
                    background: '#fff',
                    color: '#444',
                    fontWeight: 500
                  }}
                >
                  <option value="todos">{vistaReservas === 'lista' ? 'Todos los estados (sin completadas)' : 'Todos los estados'}</option>
                  <option value="pendiente">Pendiente</option>
                  <option value="confirmada">Confirmada</option>
                  <option value="activa">Activa</option>
                  <option value="completada">Completada (historial)</option>
                  <option value="cancelada">Cancelada</option>
                </select>

                <div style={{ background: '#eef2ff', color: '#4a6cf7', padding: '6px 12px', borderRadius: 20, fontSize: 12, fontWeight: 700 }}>
                  {reservasFiltradas.length} {reservasFiltradas.length === 1 ? 'reserva' : 'reservas'}
                </div>
              </div>
            </div>

            {/* ── 1. VISTA LISTA ── */}
            {vistaReservas === 'lista' && (
              <div style={{ background: '#fff', borderRadius: 12, boxShadow: '0 2px 8px rgba(0,0,0,0.07)', overflow: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                  <thead>
                    <tr style={{ background: '#f8f9ff' }}>
                      {['Alias', 'Cliente', 'Fechas', 'Total', 'Estado', 'Acciones'].map(h => (
                        <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontWeight: 600, color: '#555', borderBottom: '1px solid #f0f0f0' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {reservasLista.map(r => (
                      <tr key={r.id} style={{ borderBottom: '1px solid #f8f8f8' }}>
                        <td style={{ padding: '12px 16px', fontWeight: 600, color: '#333' }}>{r.alias_cliente || '-'}</td>
                        <td style={{ padding: '12px 16px' }}>
                          <div style={{ fontWeight: 600 }}>{r.nombre_cliente || 'Sin nombre'}</div>
                          {r.cedula_cliente && <div style={{ color: '#64748b', fontSize: 11 }}>🆔 {r.cedula_cliente}</div>}
                          {r.email_cliente && <div style={{ color: '#888', fontSize: 12 }}>{r.email_cliente}</div>}
                          {r.telefono_cliente && <div style={{ color: '#666', fontSize: 11 }}>📞 {r.telefono_cliente}</div>}
                        </td>
                        <td style={{ padding: '12px 16px', color: '#666', fontSize: 13 }}>
                          {formatFecha(r.fecha_inicio)} → {formatFecha(r.fecha_fin)}
                        </td>
                        <td style={{ padding: '12px 16px', fontWeight: 700, color: '#4a6cf7' }}>${parseFloat(r.total || 0).toFixed(2)}</td>
                        <td style={{ padding: '12px 16px' }}>
                          <span style={{ background: estadoColor[r.estado] + '22', color: estadoColor[r.estado], padding: '3px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600 }}>{r.estado}</span>
                        </td>
                        <td style={{ padding: '12px 16px' }}>
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                            <button onClick={() => abrirEditarReserva(r)} style={{ padding: '6px 10px', borderRadius: 6, border: 'none', background: '#4a6cf7', color: '#fff', fontSize: 12, cursor: 'pointer', fontWeight: 600 }} title="Editar">✏️</button>
                            <button onClick={() => abrirPagos(r)} style={{ padding: '6px 10px', borderRadius: 6, border: 'none', background: '#22c55e', color: '#fff', fontSize: 12, cursor: 'pointer', fontWeight: 600 }} title="Pagos">💳</button>
                            <button onClick={() => abrirContrato(r)} style={{ padding: '6px 10px', borderRadius: 6, border: 'none', background: '#f59e0b', color: '#fff', fontSize: 12, cursor: 'pointer', fontWeight: 600 }} title="Contrato y Envío al Cliente">📄</button>
                            <button onClick={() => generarHojaEntregaPDF(r, r.items || [], combos, config, terminos)} style={{ padding: '6px 10px', borderRadius: 6, border: 'none', background: '#8b5cf6', color: '#fff', fontSize: 12, cursor: 'pointer', fontWeight: 600 }} title="Hoja de Entrega (Checklist)">🚚</button>
                            <button onClick={() => eliminarReserva(r)} style={{ padding: '6px 10px', borderRadius: 6, border: 'none', background: '#ef4444', color: '#fff', fontSize: 12, cursor: 'pointer', fontWeight: 600 }} title="Eliminar definitivamente">🗑️</button>
                            {r.estado !== 'cancelada' && (
                              <>
                                <button
                                  onClick={() => abrirContrato(r)}
                                  style={{
                                    padding: '6px 12px',
                                    borderRadius: 6,
                                    border: 'none',
                                    background: r.contrato_confirmado ? '#16a34a' : '#ef4444',
                                    color: '#fff',
                                    fontSize: 12,
                                    cursor: 'pointer',
                                    fontWeight: 700,
                                    boxShadow: r.contrato_confirmado ? '0 2px 6px rgba(22, 163, 74, 0.3)' : '0 2px 6px rgba(239, 68, 68, 0.3)',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 5
                                  }}
                                  title={r.contrato_confirmado
                                    ? `Contrato confirmado por el cliente${r.contrato_confirmado_en ? ' el ' + new Date(r.contrato_confirmado_en).toLocaleString('es-ES') : ''} (clic para ver/enviar contrato)`
                                    : 'Pendiente de confirmación en el contrato (clic para enviar contrato al cliente)'}
                                >
                                  {r.contrato_confirmado ? '✓ Confirmado' : '● Confirmado'}
                                </button>
                                <button 
                                  onClick={() => {
                                    if (window.confirm(`¿Estás seguro de que deseas cancelar la reserva de ${r.nombre_cliente}?`)) {
                                      cambiarEstado(r.id, 'cancelada');
                                    }
                                  }}
                                  style={{ padding: '6px 12px', borderRadius: 6, border: 'none', background: '#64748b', color: '#fff', fontSize: 12, cursor: 'pointer', fontWeight: 600 }}
                                  title="Cancelar reserva"
                                >
                                  Cancelar
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {reservasLista.length === 0 && (
                      <tr><td colSpan="6" style={{ padding: '2.5rem', textAlign: 'center', color: '#888' }}>No se encontraron reservas con los filtros seleccionados.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* ── 2. VISTA DÍA (Compacta y Optimizada) ── */}
            {vistaReservas === 'dia' && (() => {
              const diaStr = formatYYYYMMDD(fechaRefDia);
              const esHoy = diaStr === todayStr;
              const reservasDelDia = reservasFiltradas.filter(r => isReservaActiveOnDate(r, diaStr));
              const totalFacturadoDia = reservasDelDia.reduce((sum, r) => sum + parseFloat(r.total || 0), 0);
              const totalAbonadoDia = reservasDelDia.reduce((sum, r) => {
                const abonosPagados = parseFloat(r.total_pagado || 0) || (r.pagos || []).reduce((pSum, p) => pSum + parseFloat(p.monto || 0), 0);
                const abonoExtra = parseFloat(r.contrato_abono_extra || 0);
                return sum + abonosPagados + abonoExtra;
              }, 0);
              const saldoPendienteDia = Math.max(0, totalFacturadoDia - totalAbonadoDia);
              const activasCount = reservasDelDia.filter(r => r.estado === 'activa').length;
              const confirmadasCount = reservasDelDia.filter(r => r.estado === 'confirmada').length;
              const pendientesCount = reservasDelDia.filter(r => r.estado === 'pendiente').length;

              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {/* Navegador de Día Compacto */}
                  <div style={{
                    background: '#fff',
                    borderRadius: 10,
                    padding: '8px 14px',
                    boxShadow: '0 1px 4px rgba(0,0,0,0.05)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '8px'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => navegarDia(-1)}
                        style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontWeight: 600, cursor: 'pointer', fontSize: 12 }}
                      >
                        ◀ Ant
                      </button>
                      <button
                        type="button"
                        onClick={() => setFechaRefDia(new Date())}
                        style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid #4a6cf7', background: esHoy ? '#4a6cf7' : '#eef2ff', color: esHoy ? '#fff' : '#4a6cf7', fontWeight: 700, cursor: 'pointer', fontSize: 12 }}
                      >
                        Hoy
                      </button>
                      <button
                        type="button"
                        onClick={() => navegarDia(1)}
                        style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontWeight: 600, cursor: 'pointer', fontSize: 12 }}
                      >
                        Sig ▶
                      </button>

                      {/* Selector directo de fecha compacto */}
                      <input
                        type="date"
                        value={diaStr}
                        onChange={e => {
                          if (e.target.value) {
                            const [y, m, d] = e.target.value.split('-');
                            setFechaRefDia(new Date(Number(y), Number(m) - 1, Number(d)));
                          }
                        }}
                        style={{
                          padding: '4px 8px',
                          borderRadius: 6,
                          border: '1px solid #cbd5e1',
                          fontSize: 12,
                          fontWeight: 600,
                          color: '#1e293b',
                          background: '#f8fafc',
                          cursor: 'pointer'
                        }}
                        title="Seleccionar fecha específica"
                      />
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#1a1a2e' }}>
                        {dayNamesSpanish[fechaRefDia.getDay()]}, {fechaRefDia.getDate()} de {monthNamesSpanish[fechaRefDia.getMonth()]} {fechaRefDia.getFullYear()}
                      </div>
                      {esHoy && (
                        <span style={{ background: '#4a6cf7', color: '#fff', fontSize: '10px', fontWeight: 800, padding: '2px 6px', borderRadius: 8 }}>
                          HOY
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Resumen KPI del Día en Barra Compacta */}
                  <div style={{
                    background: '#fff',
                    borderRadius: 10,
                    padding: '8px 14px',
                    boxShadow: '0 1px 4px rgba(0,0,0,0.05)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    fontSize: 12
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span>📋 Reservas:</span>
                      <strong style={{ fontSize: 13, color: '#0f172a' }}>{reservasDelDia.length}</strong>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span>💰 Total Facturado:</span>
                      <strong style={{ fontSize: 13, color: '#0f172a' }}>${totalFacturadoDia.toFixed(2)}</strong>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span>💳 Abonos Recibidos:</span>
                      <strong style={{ fontSize: 13, color: '#10b981' }}>${totalAbonadoDia.toFixed(2)}</strong>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span>⏳ Saldo por Cobrar:</span>
                      <strong style={{ fontSize: 13, color: saldoPendienteDia > 0 ? '#ea580c' : '#10b981' }}>
                        ${saldoPendienteDia.toFixed(2)}
                      </strong>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#64748b' }}>
                      <span>🟢 Activas: <strong style={{ color: '#16a34a' }}>{activasCount}</strong></span>
                      <span>🔵 Confirmadas: <strong style={{ color: '#2563eb' }}>{confirmadasCount}</strong></span>
                      <span>🟡 Pendientes: <strong style={{ color: '#d97706' }}>{pendientesCount}</strong></span>
                    </div>
                  </div>

                  {/* Listado / Cuadros de Reservas del Día Compactos */}
                  {reservasDelDia.length > 0 ? (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))', gap: '10px' }}>
                      {reservasDelDia.map(r => {
                        const abonosPagados = parseFloat(r.total_pagado || 0) || (r.pagos || []).reduce((s, p) => s + parseFloat(p.monto || 0), 0);
                        const abonoExtra = parseFloat(r.contrato_abono_extra || 0);
                        const totalAbonado = abonosPagados + abonoExtra;
                        const totalReserva = parseFloat(r.total || 0);
                        const saldo = Math.max(0, totalReserva - totalAbonado);

                        return (
                          <div
                            key={r.id}
                            style={{
                              background: '#fff',
                              borderRadius: 10,
                              padding: '10px 12px',
                              boxShadow: '0 1px 4px rgba(0,0,0,0.05)',
                              borderLeft: `4px solid ${estadoColor[r.estado] || '#4a6cf7'}`,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '6px',
                              boxSizing: 'border-box'
                            }}
                          >
                            {/* Cabecera del cuadro */}
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 }}>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                  <span style={{ fontWeight: 700, fontSize: 13, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {r.alias_cliente ? `🎉 ${r.alias_cliente}` : (r.nombre_cliente || 'Reserva')}
                                  </span>
                                  <span style={{ fontSize: 10, color: '#94a3b8', fontWeight: 600, flexShrink: 0 }}>
                                    #{r.id.slice(0, 6).toUpperCase()}
                                  </span>
                                </div>
                                <div style={{ fontSize: 11, color: '#475569', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  👤 {r.nombre_cliente || 'Sin cliente'}
                                </div>
                              </div>
                              <span style={{
                                background: (estadoColor[r.estado] || '#888') + '22',
                                color: estadoColor[r.estado] || '#888',
                                fontSize: 10,
                                fontWeight: 800,
                                padding: '2px 7px',
                                borderRadius: 10,
                                textTransform: 'capitalize',
                                flexShrink: 0
                              }}>
                                {r.estado}
                              </span>
                            </div>

                            {/* Detalles de contacto y entrega compactos */}
                            <div style={{ background: '#f8fafc', padding: '6px 8px', borderRadius: 6, fontSize: 11, display: 'flex', flexDirection: 'column', gap: 3 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                {r.telefono_cliente ? (
                                  <a
                                    href={`https://wa.me/${r.telefono_cliente.replace(/\D/g, '')}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    style={{ color: '#16a34a', fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 3 }}
                                  >
                                    💬 {r.telefono_cliente}
                                  </a>
                                ) : <span style={{ color: '#94a3b8' }}>Sin tel</span>}
                                <span style={{ color: '#475569', fontWeight: 600 }}>
                                  🗓️ {formatShortDate(r.fecha_inicio)} {r.fecha_fin && r.fecha_fin !== r.fecha_inicio ? `- ${formatShortDate(r.fecha_fin)}` : ''}
                                </span>
                              </div>
                              {(r.direccion_entrega || r.provincia) && (
                                <div style={{ color: '#334155', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={`${r.provincia || 'Panamá'} - ${r.direccion_entrega || ''}`}>
                                  📍 <span style={{ fontSize: 10, background: (r.provincia === 'Panamá Oeste' ? '#f3e8ff' : '#e0f2fe'), color: (r.provincia === 'Panamá Oeste' ? '#6b21a8' : '#0369a1'), padding: '1px 5px', borderRadius: 4, fontWeight: 700, marginRight: 4 }}>{r.provincia || 'Panamá'}</span>{r.direccion_entrega}
                                </div>
                              )}
                              {r.notas && (
                                <div style={{ color: '#64748b', fontStyle: 'italic', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.notas}>
                                  📝 {r.notas}
                                </div>
                              )}
                            </div>

                            {/* Artículos de la reserva compactos */}
                            {((r.items && r.items.length > 0) || (r.combos && r.combos.length > 0)) && (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3, borderTop: '1px dashed #f1f5f9', paddingTop: 4 }}>
                                {(r.combos || []).map((c, cIdx) => (
                                  <span key={`combo-${cIdx}`} style={{ background: '#fdf4ff', color: '#a855f7', padding: '1px 5px', borderRadius: 4, fontSize: 10, fontWeight: 600 }}>
                                    🎁 {c.combo_nombre || c.nombre || 'Combo'} ({c.cantidad || 1})
                                  </span>
                                ))}
                                {(r.items || []).map((it, itIdx) => (
                                  <span key={`item-${itIdx}`} style={{ background: '#f1f5f9', color: '#475569', padding: '1px 5px', borderRadius: 4, fontSize: 10, fontWeight: 500 }}>
                                    🪑 {it.mueble_nombre || it.nombre || 'Art.'} x{it.cantidad}
                                  </span>
                                ))}
                              </div>
                            )}

                            {/* Total, Abonos y Saldo compactos */}
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #f1f5f9', paddingTop: 4, fontSize: 11, flexWrap: 'wrap', gap: 4 }}>
                              <div>
                                <span style={{ color: '#64748b', marginRight: 4 }}>Total:</span>
                                <strong style={{ fontSize: 12, color: '#0f172a' }}>${totalReserva.toFixed(2)}</strong>
                              </div>
                              {totalAbonado > 0 ? (
                                <div style={{ color: '#16a34a' }}>
                                  <span style={{ marginRight: 4 }}>Abono:</span>
                                  <strong style={{ fontSize: 12 }}>-${totalAbonado.toFixed(2)}</strong>
                                </div>
                              ) : (
                                <div>
                                  <span style={{ color: '#94a3b8', marginRight: 4 }}>Abono:</span>
                                  <span style={{ fontSize: 11, color: '#94a3b8' }}>$0.00</span>
                                </div>
                              )}
                              <div>
                                <span style={{ color: '#64748b', marginRight: 4 }}>Saldo:</span>
                                <strong style={{ fontSize: 12, color: saldo > 0 ? '#ea580c' : '#16a34a' }}>
                                  {saldo > 0 ? `$${saldo.toFixed(2)}` : '✓ Pagado'}
                                </strong>
                              </div>
                            </div>

                            {/* Botones de acción compactos en una sola fila */}
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, borderTop: '1px solid #f1f5f9', paddingTop: 6 }}>
                              <button
                                onClick={() => abrirEditarReserva(r)}
                                style={{ padding: '4px 7px', borderRadius: 5, border: '1px solid #cbd5e1', background: '#f8fafc', color: '#1e293b', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                                title="Editar Reserva"
                              >
                                ✏️
                              </button>
                              <button
                                onClick={() => abrirPagos(r)}
                                style={{ padding: '4px 7px', borderRadius: 5, border: 'none', background: '#22c55e', color: '#fff', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                                title="Ver o registrar pagos"
                              >
                                💳 ${totalAbonado.toFixed(2)}
                              </button>
                              <button
                                onClick={() => abrirContrato(r)}
                                style={{ padding: '4px 7px', borderRadius: 5, border: 'none', background: '#f59e0b', color: '#fff', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                                title="Ver Contrato PDF"
                              >
                                📄 Contrato
                              </button>
                              <button
                                onClick={() => generarHojaEntregaPDF(r, r.items || [], combos, config, terminos)}
                                style={{ padding: '4px 7px', borderRadius: 5, border: 'none', background: '#8b5cf6', color: '#fff', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                                title="Hoja de Entrega / Despacho"
                              >
                                🚚
                              </button>
                              {r.telefono_cliente && (
                                <button
                                  onClick={() => enviarContratoPorWhatsApp(r)}
                                  style={{ padding: '4px 7px', borderRadius: 5, border: 'none', background: '#25d366', color: '#fff', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                                  title="Enviar Contrato por WhatsApp"
                                >
                                  💬 WA
                                </button>
                              )}
                              {r.estado !== 'cancelada' && (
                                <button
                                  onClick={() => cambiarConfirmacionContrato(r, !r.contrato_confirmado)}
                                  style={{
                                    padding: '4px 7px',
                                    borderRadius: 5,
                                    border: 'none',
                                    background: r.contrato_confirmado ? '#16a34a' : '#ef4444',
                                    color: '#fff',
                                    fontSize: 10,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    marginLeft: 'auto'
                                  }}
                                  title="Alternar estado de confirmación del cliente"
                                >
                                  {r.contrato_confirmado ? '✓ Conf.' : '● Pend.'}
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
                      borderRadius: 10,
                      padding: '2rem 1.5rem',
                      textAlign: 'center',
                      boxShadow: '0 1px 4px rgba(0,0,0,0.05)'
                    }}>
                      <div style={{ fontSize: 32, marginBottom: 8 }}>🌴</div>
                      <h3 style={{ margin: '0 0 4px 0', fontSize: 15, color: '#1e293b' }}>
                        No hay reservas para este día
                      </h3>
                      <p style={{ margin: '0 0 1rem 0', color: '#64748b', fontSize: 12 }}>
                        El {dayNamesSpanish[fechaRefDia.getDay()]}, {fechaRefDia.getDate()} de {monthNamesSpanish[fechaRefDia.getMonth()]} {fechaRefDia.getFullYear()} está libre.
                      </p>
                      <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() => setFechaRefDia(new Date())}
                          style={{
                            padding: '6px 14px',
                            borderRadius: 6,
                            border: '1px solid #cbd5e1',
                            background: '#fff',
                            color: '#334155',
                            fontWeight: 600,
                            fontSize: 12,
                            cursor: 'pointer'
                          }}
                        >
                          Ir a Hoy
                        </button>
                        <Link
                          to="/catalogo"
                          style={{
                            padding: '6px 14px',
                            borderRadius: 6,
                            border: 'none',
                            background: '#4a6cf7',
                            color: '#fff',
                            fontWeight: 700,
                            fontSize: 12,
                            textDecoration: 'none',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4
                          }}
                        >
                          ➕ Nueva Reserva
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* ── 3. VISTA SEMANA ── */}
            {vistaReservas === 'semana' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                {/* Navegador de Semana */}
                <div style={{
                  background: '#fff',
                  borderRadius: 12,
                  padding: '12px 20px',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '10px'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <button
                      type="button"
                      onClick={() => navegarSemana(-1)}
                      style={{ padding: '7px 14px', borderRadius: 8, border: '1px solid #ddd', background: '#fff', color: '#333', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}
                    >
                      ◀ Anterior
                    </button>
                    <button
                      type="button"
                      onClick={() => setFechaRefSemana(new Date())}
                      style={{ padding: '7px 14px', borderRadius: 8, border: '1px solid #4a6cf7', background: '#eef2ff', color: '#4a6cf7', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}
                    >
                      Hoy / Esta Semana
                    </button>
                    <button
                      type="button"
                      onClick={() => navegarSemana(1)}
                      style={{ padding: '7px 14px', borderRadius: 8, border: '1px solid #ddd', background: '#fff', color: '#333', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}
                    >
                      Siguiente ▶
                    </button>
                  </div>

                  <div style={{ fontWeight: 700, fontSize: '1.1rem', color: '#1a1a2e' }}>
                    Semana del {diasSemana[0].getDate()} de {monthNamesSpanish[diasSemana[0].getMonth()]} al {diasSemana[6].getDate()} de {monthNamesSpanish[diasSemana[6].getMonth()]} {diasSemana[6].getFullYear()}
                  </div>
                </div>

                {/* Columnas de los 7 días */}
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                  gap: '12px'
                }}>
                  {diasSemana.map((diaObj) => {
                    const diaStr = formatYYYYMMDD(diaObj);
                    const esHoy = diaStr === todayStr;
                    const reservasDelDia = reservasFiltradas.filter(r => isReservaActiveOnDate(r, diaStr));

                    return (
                      <div
                        key={diaStr}
                        style={{
                          background: '#fff',
                          borderRadius: 12,
                          padding: '12px 10px',
                          boxShadow: esHoy ? '0 0 0 2px #4a6cf7, 0 4px 12px rgba(74, 108, 247, 0.15)' : '0 2px 8px rgba(0,0,0,0.06)',
                          display: 'flex',
                          flexDirection: 'column',
                          minHeight: '280px'
                        }}
                      >
                        {/* Cabecera del día */}
                        <div style={{
                          paddingBottom: '8px',
                          marginBottom: '10px',
                          borderBottom: '1px solid #f0f0f0',
                          textAlign: 'center'
                        }}>
                          <div style={{ fontSize: '11px', textTransform: 'uppercase', fontWeight: 700, color: esHoy ? '#4a6cf7' : '#888', letterSpacing: '0.5px' }}>
                            {dayNamesSpanish[diaObj.getDay()]}
                          </div>
                          <div style={{
                            fontSize: '1.3rem',
                            fontWeight: 800,
                            color: esHoy ? '#4a6cf7' : '#1a1a2e',
                            marginTop: '2px'
                          }}>
                            {diaObj.getDate()}
                          </div>
                          <div style={{ fontSize: '10px', color: '#aaa' }}>
                            {monthNamesSpanish[diaObj.getMonth()].substring(0, 3)}
                          </div>
                          {esHoy && (
                            <span style={{ display: 'inline-block', background: '#4a6cf7', color: '#fff', fontSize: '9px', fontWeight: 800, padding: '1px 6px', borderRadius: '10px', marginTop: '4px' }}>
                              HOY
                            </span>
                          )}
                          <div style={{ marginTop: '4px' }}>
                            <span style={{ fontSize: '11px', fontWeight: 600, color: reservasDelDia.length > 0 ? '#4a6cf7' : '#bbb' }}>
                              {reservasDelDia.length} {reservasDelDia.length === 1 ? 'reserva' : 'reservas'}
                            </span>
                          </div>
                        </div>

                        {/* Tarjetas de reservas del día */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: 1, overflowY: 'auto' }}>
                          {reservasDelDia.map(r => (
                            <div
                              key={`${diaStr}-${r.id}`}
                              style={{
                                background: '#f8f9ff',
                                borderRadius: 8,
                                padding: '8px',
                                borderLeft: `4px solid ${estadoColor[r.estado] || '#4a6cf7'}`,
                                boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '4px'
                              }}
                            >
                              <div style={{ fontWeight: 700, fontSize: '12px', color: '#1a1a2e', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.alias_cliente || r.nombre_cliente}>
                                {r.alias_cliente ? `🏷️ ${r.alias_cliente}` : (r.nombre_cliente || 'Reserva')}
                              </div>
                              <div style={{ fontSize: '11px', color: '#555', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                👤 {r.nombre_cliente || '-'}
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '2px' }}>
                                <span style={{ fontSize: '11px', fontWeight: 700, color: '#4a6cf7' }}>
                                  ${parseFloat(r.total || 0).toFixed(0)}
                                </span>
                                <span style={{ background: (estadoColor[r.estado] || '#888') + '22', color: estadoColor[r.estado] || '#888', fontSize: '9px', fontWeight: 700, padding: '1px 5px', borderRadius: 4, textTransform: 'capitalize' }}>
                                  {r.estado}
                                </span>
                              </div>
                              {/* Botones de acción compactos */}
                              <div style={{ display: 'flex', gap: '4px', marginTop: '4px', justifyContent: 'flex-end', borderTop: '1px solid #eee', paddingTop: '4px', flexWrap: 'wrap' }}>
                                <button onClick={() => abrirEditarReserva(r)} style={{ padding: '3px 5px', borderRadius: 4, border: 'none', background: '#4a6cf7', color: '#fff', fontSize: '10px', cursor: 'pointer' }} title="Editar">✏️</button>
                                <button onClick={() => abrirPagos(r)} style={{ padding: '3px 5px', borderRadius: 4, border: 'none', background: '#22c55e', color: '#fff', fontSize: '10px', cursor: 'pointer' }} title="Pagos">💳</button>
                                <button onClick={() => abrirContrato(r)} style={{ padding: '3px 5px', borderRadius: 4, border: 'none', background: '#f59e0b', color: '#fff', fontSize: '10px', cursor: 'pointer' }} title="Contrato PDF">📄</button>
                                <button onClick={() => generarHojaEntregaPDF(r, r.items || [], combos, config, terminos)} style={{ padding: '3px 5px', borderRadius: 4, border: 'none', background: '#8b5cf6', color: '#fff', fontSize: '10px', cursor: 'pointer' }} title="Hoja de Entrega">🚚</button>
                                {r.estado !== 'cancelada' && (
                                  <button
                                    onClick={() => abrirContrato(r)}
                                    style={{
                                      padding: '3px 6px',
                                      borderRadius: 4,
                                      border: 'none',
                                      background: r.contrato_confirmado ? '#16a34a' : '#ef4444',
                                      color: '#fff',
                                      fontSize: '10px',
                                      fontWeight: 700,
                                      cursor: 'pointer'
                                    }}
                                    title={r.contrato_confirmado ? 'Contrato confirmado por el cliente' : 'Pendiente de confirmación en el contrato'}
                                  >
                                    {r.contrato_confirmado ? '✓ Confirmado' : '● Confirmado'}
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                          {reservasDelDia.length === 0 && (
                            <div style={{ textAlign: 'center', color: '#ccc', fontSize: '11px', margin: 'auto 0', fontStyle: 'italic' }}>
                              Libre
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ── 3. VISTA MES ── */}
            {vistaReservas === 'mes' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                {/* Navegador de Mes */}
                <div style={{
                  background: '#fff',
                  borderRadius: 12,
                  padding: '12px 20px',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '10px'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <button
                      type="button"
                      onClick={() => navegarMes(-1)}
                      style={{ padding: '7px 14px', borderRadius: 8, border: '1px solid #ddd', background: '#fff', color: '#333', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}
                    >
                      ◀ Anterior
                    </button>
                    <button
                      type="button"
                      onClick={() => setFechaRefMes(new Date())}
                      style={{ padding: '7px 14px', borderRadius: 8, border: '1px solid #4a6cf7', background: '#eef2ff', color: '#4a6cf7', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}
                    >
                      Mes Actual
                    </button>
                    <button
                      type="button"
                      onClick={() => navegarMes(1)}
                      style={{ padding: '7px 14px', borderRadius: 8, border: '1px solid #ddd', background: '#fff', color: '#333', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}
                    >
                      Siguiente ▶
                    </button>
                  </div>

                  <div style={{ fontWeight: 800, fontSize: '1.25rem', color: '#1a1a2e' }}>
                    {monthNamesSpanish[mesIdx]} {anioMes}
                  </div>
                </div>

                {/* Calendario mensual en cuadrícula */}
                <div style={{ background: '#fff', borderRadius: 12, padding: '16px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
                  {/* Encabezados de días de la semana */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '6px', marginBottom: '8px', textAlign: 'center' }}>
                    {dayNamesShortSpanish.map(d => (
                      <div key={d} style={{ fontWeight: 700, fontSize: '12px', color: '#6b7280', textTransform: 'uppercase', padding: '6px 0' }}>
                        {d}
                      </div>
                    ))}
                  </div>

                  {/* Celdas del mes */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '6px' }}>
                    {diasCalendarioMes.map((c, cIdx) => {
                      const esHoy = c.dateStr === todayStr;
                      const esSeleccionado = c.dateStr === diaSeleccionadoMes;
                      const reservasDelDia = reservasFiltradas.filter(r => isReservaActiveOnDate(r, c.dateStr));

                      return (
                        <div
                          key={cIdx}
                          onClick={() => setDiaSeleccionadoMes(c.dateStr)}
                          style={{
                            minHeight: '90px',
                            padding: '6px',
                            borderRadius: 8,
                            border: esSeleccionado ? '2px solid #4a6cf7' : (esHoy ? '2px solid #93c5fd' : '1px solid #f0f0f0'),
                            background: esSeleccionado ? '#f0f4ff' : (c.isCurrentMonth ? '#fff' : '#fafafa'),
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            opacity: c.isCurrentMonth ? 1 : 0.45,
                            transition: 'all 0.15s ease'
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                            <span style={{
                              fontWeight: (esHoy || esSeleccionado) ? 800 : 600,
                              fontSize: '12px',
                              color: esHoy ? '#4a6cf7' : (c.isCurrentMonth ? '#333' : '#999'),
                              background: esHoy ? '#eef2ff' : 'transparent',
                              borderRadius: '50%',
                              width: '20px',
                              height: '20px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center'
                            }}>
                              {c.date.getDate()}
                            </span>
                            {reservasDelDia.length > 0 && (
                              <span style={{ background: '#4a6cf7', color: '#fff', fontSize: '9px', fontWeight: 800, padding: '1px 5px', borderRadius: 10 }}>
                                {reservasDelDia.length}
                              </span>
                            )}
                          </div>

                          {/* Mini lista de reservas en el día */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', overflowY: 'hidden', flex: 1 }}>
                            {reservasDelDia.slice(0, 2).map(r => (
                              <div
                                key={r.id}
                                style={{
                                  background: (estadoColor[r.estado] || '#4a6cf7') + '1a',
                                  color: estadoColor[r.estado] || '#4a6cf7',
                                  borderLeft: `2px solid ${estadoColor[r.estado] || '#4a6cf7'}`,
                                  borderRadius: '3px',
                                  padding: '1px 4px',
                                  fontSize: '9px',
                                  fontWeight: 600,
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis'
                                }}
                                title={`${r.alias_cliente || r.nombre_cliente} ($${r.total}) - ${r.estado}`}
                              >
                                {r.alias_cliente || r.nombre_cliente || 'Reserva'}
                              </div>
                            ))}
                            {reservasDelDia.length > 2 && (
                              <span style={{ fontSize: '9px', color: '#888', fontStyle: 'italic', paddingLeft: '2px' }}>
                                +{reservasDelDia.length - 2} más
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Detalle del Día Seleccionado en el Mes */}
                {diaSeleccionadoMes && (() => {
                  const reservasDelDiaSeleccionado = reservasFiltradas.filter(r => isReservaActiveOnDate(r, diaSeleccionadoMes));
                  const [y, m, d] = diaSeleccionadoMes.split('-');
                  const fechaObj = new Date(Number(y), Number(m) - 1, Number(d));

                  return (
                    <div style={{ background: '#fff', borderRadius: 12, padding: '20px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '8px' }}>
                        <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#1a1a2e' }}>
                          Reservas para el {fechaObj.getDate()} de {monthNamesSpanish[fechaObj.getMonth()]} {fechaObj.getFullYear()} ({reservasDelDiaSeleccionado.length})
                        </h3>
                        <span style={{ fontSize: '12px', color: '#666' }}>
                          Día seleccionado en el calendario
                        </span>
                      </div>

                      {reservasDelDiaSeleccionado.length > 0 ? (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '12px' }}>
                          {reservasDelDiaSeleccionado.map(r => (
                            <div
                              key={r.id}
                              style={{
                                background: '#f8f9ff',
                                borderRadius: 10,
                                padding: '14px',
                                borderLeft: `5px solid ${estadoColor[r.estado] || '#4a6cf7'}`,
                                boxShadow: '0 2px 6px rgba(0,0,0,0.04)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '8px'
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                <div>
                                  <div style={{ fontWeight: 700, fontSize: '14px', color: '#1a1a2e' }}>
                                    {r.alias_cliente ? `🏷️ ${r.alias_cliente}` : (r.nombre_cliente || 'Sin nombre')}
                                  </div>
                                  <div style={{ fontSize: '12px', color: '#666' }}>
                                    Cliente: <strong>{r.nombre_cliente || '-'}</strong> {r.telefono_cliente && `(📞 ${r.telefono_cliente})`}
                                  </div>
                                </div>
                                <span style={{ background: (estadoColor[r.estado] || '#888') + '22', color: estadoColor[r.estado] || '#888', fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: 12, textTransform: 'capitalize' }}>
                                  {r.estado}
                                </span>
                              </div>

                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#555', background: '#fff', padding: '6px 10px', borderRadius: 6 }}>
                                <span>📅 {formatFecha(r.fecha_inicio)} → {formatFecha(r.fecha_fin)}</span>
                                <span style={{ fontWeight: 700, color: '#4a6cf7' }}>Total: ${parseFloat(r.total || 0).toFixed(2)}</span>
                              </div>

                              {(r.direccion_entrega || r.provincia) && (
                                <div style={{ fontSize: '11px', color: '#777', display: 'flex', alignItems: 'center', gap: 4 }}>
                                  <span>📍</span>
                                  <span style={{ fontSize: 10, background: (r.provincia === 'Panamá Oeste' ? '#f3e8ff' : '#e0f2fe'), color: (r.provincia === 'Panamá Oeste' ? '#6b21a8' : '#0369a1'), padding: '1px 5px', borderRadius: 4, fontWeight: 700 }}>{r.provincia || 'Panamá'}</span>
                                  <span>{r.direccion_entrega}</span>
                                </div>
                              )}

                              <div style={{ display: 'flex', gap: '6px', marginTop: '4px', flexWrap: 'wrap' }}>
                                <button onClick={() => abrirEditarReserva(r)} style={{ padding: '6px 10px', borderRadius: 6, border: 'none', background: '#4a6cf7', color: '#fff', fontSize: 12, cursor: 'pointer', fontWeight: 600 }} title="Editar">✏️ Editar</button>
                                <button onClick={() => abrirPagos(r)} style={{ padding: '6px 10px', borderRadius: 6, border: 'none', background: '#22c55e', color: '#fff', fontSize: 12, cursor: 'pointer', fontWeight: 600 }} title="Pagos">💳 Pagos</button>
                                <button onClick={() => abrirContrato(r)} style={{ padding: '6px 10px', borderRadius: 6, border: 'none', background: '#f59e0b', color: '#fff', fontSize: 12, cursor: 'pointer', fontWeight: 600 }} title="Contrato PDF">📄 Contrato</button>
                                <button onClick={() => generarHojaEntregaPDF(r, r.items || [], combos, config, terminos)} style={{ padding: '6px 10px', borderRadius: 6, border: 'none', background: '#8b5cf6', color: '#fff', fontSize: 12, cursor: 'pointer', fontWeight: 600 }} title="Hoja de Entrega (Checklist)">🚚 Entrega</button>
                                {r.estado !== 'cancelada' && (
                                  <button
                                    onClick={() => abrirContrato(r)}
                                    style={{
                                      padding: '6px 10px',
                                      borderRadius: 6,
                                      border: 'none',
                                      background: r.contrato_confirmado ? '#16a34a' : '#ef4444',
                                      color: '#fff',
                                      fontSize: 12,
                                      cursor: 'pointer',
                                      fontWeight: 700
                                    }}
                                    title={r.contrato_confirmado ? 'Contrato confirmado por el cliente' : 'Pendiente de confirmación en el contrato'}
                                  >
                                    {r.contrato_confirmado ? '✓ Confirmado' : '● Confirmado'}
                                  </button>
                                )}
                                <button onClick={() => eliminarReserva(r)} style={{ padding: '6px 10px', borderRadius: 6, border: 'none', background: '#ef4444', color: '#fff', fontSize: 12, cursor: 'pointer', fontWeight: 600 }} title="Eliminar definitivamente">🗑️ Eliminar</button>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div style={{ textAlign: 'center', padding: '2rem', color: '#888', background: '#fafafa', borderRadius: 8 }}>
                          No hay reservas registradas para el {fechaObj.getDate()} de {monthNamesSpanish[fechaObj.getMonth()]}.
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        );
      })()}

      {/* ── Despacho (Monitoreo de Procesos, Asignación de Repartidores y Horas de Entrega) ── */}
      {tab === 'despacho' && (
        <DespachoAdmin
          isMobile={isMobile}
          onAbrirEditarReserva={abrirEditarReserva}
          onRefresh={() => {
            api.get('/reservas').then(r => setReservas(r.data)).catch(() => {});
            window.dispatchEvent(new Event('despacho-alertas-updated'));
          }}
        />
      )}

      {/* ── Entregas (Control de Carga y Despacho) ── */}
      {tab === 'entregas' && (
        <EntregasAdmin
          reservas={reservas}
          muebles={muebles}
          combos={combos}
          config={config}
          terminos={terminos}
          onAbrirEditarReserva={abrirEditarReserva}
          onAbrirPagos={abrirPagos}
          generarHojaEntregaPDF={generarHojaEntregaPDF}
          onRefresh={() => {
            api.get('/reservas').then(r => setReservas(r.data)).catch(() => {});
            api.get('/combos?todos=true').then(r => setCombos(r.data)).catch(() => {});
            api.get('/muebles?todos=true').then(r => setMuebles(r.data)).catch(() => {});
            toast.success('Datos actualizados');
          }}
        />
      )}

      {/* ── Clientes ── */}
      {tab === 'clientes' && (
        <ClientesAdmin isMobile={isMobile} onAbrirEditarReserva={abrirEditarReserva} />
      )}

      {/* ── Sucursales y Distribución ── */}
      {tab === 'sucursales' && (
        <SucursalesAdmin />
      )}

      {/* ── Mobiliario ── */}
      {tab === 'mobiliario' && (() => {
        const mueblesFiltrados = muebles.filter(m => {
          if (filtroEstadoMuebles === 'activos' && !m.activo) return false;
          if (filtroEstadoMuebles === 'inactivos' && m.activo) return false;

          if (!busquedaMuebles.trim()) return true;
          const term = normalizarBusqueda(busquedaMuebles);
          const enNombre = normalizarBusqueda(m.nombre).includes(term);
          const enDesc = normalizarBusqueda(m.descripcion).includes(term);
          const enPrecio = m.precio_dia ? String(m.precio_dia).includes(term) : false;
          const enStock = m.stock ? String(m.stock).includes(term) : false;
          return enNombre || enDesc || enPrecio || enStock;
        });

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '2rem', alignItems: 'start' }}>
              <div style={{ background: '#fff', borderRadius: 12, padding: '2rem', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}>
                <h3 style={{ marginTop: 0, marginBottom: '1.5rem', color: '#1a1a2e', fontSize: '1.25rem', borderBottom: '2px solid #f0f0f0', paddingBottom: '0.5rem' }}>
                  {muebleEditando ? `Editar Mueble: ${muebleEditando.nombre}` : 'Registrar nuevo mueble'}
                </h3>
                <form onSubmit={handleSubmit}>
                  <div style={{ marginBottom: '1.25rem' }}>
                    <label style={{ display: 'block', fontWeight: 600, marginBottom: 6, fontSize: 13, color: '#444' }}>Nombre del Mueble *</label>
                    <input type="text" placeholder="Ej. Silla Tiffany Dorada" value={nombre} onChange={e => setNombre(e.target.value)} style={{ width: '100%', padding: '10px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }} required />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.25rem' }}>
                    <div>
                      <label style={{ display: 'block', fontWeight: 600, marginBottom: 6, fontSize: 13, color: '#444' }}>Stock disponible *</label>
                      <input type="number" min="0" value={stock} onChange={e => setStock(e.target.value)} style={{ width: '100%', padding: '10px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }} required />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontWeight: 600, marginBottom: 6, fontSize: 13, color: '#444' }}>Precio (Opcional)</label>
                      <input type="number" step="0.01" min="0" placeholder="0.00" value={precioDia} onChange={e => setPrecioDia(e.target.value)} style={{ width: '100%', padding: '10px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }} />
                    </div>
                  </div>
                  <div style={{ marginBottom: '1.25rem' }}>
                    <label style={{ display: 'block', fontWeight: 600, marginBottom: 6, fontSize: 13, color: '#444' }}>Descripción</label>
                    <textarea rows="3" placeholder="Detalles sobre el mueble..." value={descripcion} onChange={e => setDescripcion(e.target.value)} style={{ width: '100%', padding: '10px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, fontFamily: 'inherit', resize: 'vertical', boxSizing: 'border-box' }} />
                  </div>
                  {muebleEditando && (
                    <div style={{ marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: 10 }}>
                      <input 
                        type="checkbox" 
                        id="mueble-activo"
                        checked={activo} 
                        onChange={e => setActivo(e.target.checked)} 
                        style={{ width: 18, height: 18, cursor: 'pointer' }}
                      />
                      <label htmlFor="mueble-activo" style={{ fontWeight: 600, fontSize: 13, color: '#444', cursor: 'pointer' }}>Mueble Activo / Disponible para alquilar</label>
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 10 }}>
                    <button type="submit" disabled={loadingForm} style={{ flex: 2, padding: '12px', background: '#4a6cf7', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600, fontSize: 14 }}>
                      {loadingForm ? 'Guardando...' : (muebleEditando ? '✓ Guardar Cambios' : '✓ Registrar Mueble')}
                    </button>
                    {muebleEditando && (
                      <button 
                        type="button" 
                        onClick={() => {
                          setNombre(''); setDescripcion(''); setPrecioDia('');
                          setStock('1'); setImagenes([]); setNuevaImagenUrl('');
                          setActivo(true);
                          setMuebleEditando(null);
                        }} 
                        style={{ flex: 1, padding: '12px', background: '#e2e8f0', color: '#475569', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600, fontSize: 14 }}
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </form>
              </div>
            </div>

            <div style={{ background: '#fff', borderRadius: 12, padding: '2rem', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem', borderBottom: '2px solid #f0f0f0', paddingBottom: '0.85rem' }}>
                <div>
                  <h3 style={{ margin: 0, color: '#1a1a2e', fontSize: '1.25rem' }}>
                    Muebles Registrados ({mueblesFiltrados.length}{busquedaMuebles.trim() || filtroEstadoMuebles !== 'todos' ? ` de ${muebles.length}` : ''})
                  </h3>
                  {(busquedaMuebles.trim() || filtroEstadoMuebles !== 'todos') && (
                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                      {busquedaMuebles.trim() && <span>Filtrado por: "<strong>{busquedaMuebles.trim()}</strong>"</span>}
                      {busquedaMuebles.trim() && filtroEstadoMuebles !== 'todos' && <span> • </span>}
                      {filtroEstadoMuebles !== 'todos' && <span>Estado: <strong>{filtroEstadoMuebles === 'activos' ? 'Solo Activos' : 'Solo Inactivos'}</strong></span>}
                    </div>
                  )}
                </div>

                {/* Recuadro de búsqueda y filtro de estado */}
                <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', flex: '1 1 280px', justifyContent: 'flex-end' }}>
                  <div style={{ position: 'relative', width: 280, maxWidth: '100%' }}>
                    <input
                      type="text"
                      placeholder="🔍 Buscar mueble..."
                      value={busquedaMuebles}
                      onChange={e => setBusquedaMuebles(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '9px 32px 9px 12px',
                        borderRadius: 8,
                        border: '1px solid #ddd',
                        fontSize: 14,
                        boxSizing: 'border-box',
                        outline: 'none',
                        transition: 'border-color 0.2s',
                      }}
                      onFocus={e => e.target.style.borderColor = '#4a6cf7'}
                      onBlur={e => e.target.style.borderColor = '#ddd'}
                    />
                    {busquedaMuebles && (
                      <button
                        type="button"
                        onClick={() => setBusquedaMuebles('')}
                        style={{
                          position: 'absolute',
                          right: 8,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          border: 'none',
                          background: '#e2e8f0',
                          color: '#64748b',
                          borderRadius: '50%',
                          width: 20,
                          height: 20,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          fontSize: 11,
                          padding: 0,
                        }}
                        title="Limpiar búsqueda"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  <select
                    value={filtroEstadoMuebles}
                    onChange={e => setFiltroEstadoMuebles(e.target.value)}
                    style={{
                      padding: '9px 12px',
                      borderRadius: 8,
                      border: '1px solid #ddd',
                      fontSize: 13,
                      background: '#fff',
                      cursor: 'pointer',
                      outline: 'none',
                    }}
                  >
                    <option value="todos">Todos los estados</option>
                    <option value="activos">Solo Activos</option>
                    <option value="inactivos">Solo Inactivos</option>
                  </select>
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                  <thead>
                    <tr style={{ background: '#f8f9ff', borderBottom: '1px solid #f0f0f0' }}>
                      {['Nombre', 'Precio', 'Stock', 'Estado', 'Acciones'].map(h => (
                        <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontWeight: 600, color: '#555' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {mueblesFiltrados.map(m => (
                      <tr key={m.id} style={{ borderBottom: '1px solid #f8f8f8' }}>
                        <td style={{ padding: '12px 16px' }}>
                          <div style={{ fontWeight: 600, color: '#1a1a2e' }}>🪑 {m.nombre}</div>
                          {m.descripcion && <div style={{ color: '#888', fontSize: 12, marginTop: 2 }}>{m.descripcion}</div>}
                        </td>
                        <td style={{ padding: '12px 16px', fontWeight: 700, color: '#4a6cf7' }}>
                          {m.precio_dia ? `$${parseFloat(m.precio_dia).toFixed(2)}` : '—'}
                        </td>
                        <td style={{ padding: '12px 16px', color: '#666' }}>{m.stock} uds</td>
                        <td style={{ padding: '12px 16px' }}>
                          <span style={{ background: m.activo ? '#22c55e22' : '#ef444422', color: m.activo ? '#22c55e' : '#ef4444', padding: '3px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600 }}>
                            {m.activo ? 'Activo' : 'Inactivo'}
                          </span>
                        </td>
                        <td style={{ padding: '12px 16px' }}>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button onClick={() => iniciarEditarMueble(m)} style={{ padding: '4px 8px', borderRadius: 6, border: 'none', background: '#4a6cf7', color: '#fff', fontSize: 12, cursor: 'pointer', fontWeight: 600 }} title="Editar">✏️</button>
                            <button onClick={() => eliminarMueble(m.id, m.nombre)} style={{ padding: '4px 8px', borderRadius: 6, border: 'none', background: '#ef4444', color: '#fff', fontSize: 12, cursor: 'pointer', fontWeight: 600 }} title="Eliminar">🗑️</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {muebles.length === 0 && (
                      <tr><td colSpan="5" style={{ padding: '2rem', textAlign: 'center', color: '#888' }}>No hay muebles registrados aún.</td></tr>
                    )}
                    {muebles.length > 0 && mueblesFiltrados.length === 0 && (
                      <tr>
                        <td colSpan="5" style={{ padding: '2.5rem 1rem', textAlign: 'center', color: '#64748b' }}>
                          <div style={{ fontSize: '1.8rem', marginBottom: '0.5rem' }}>🔍</div>
                          <div style={{ fontWeight: 600, fontSize: 15, color: '#334155' }}>No se encontraron muebles</div>
                          <div style={{ fontSize: 13, color: '#888', marginTop: 4 }}>
                            No hay resultados coincidentes para la búsqueda actual.
                          </div>
                          <button
                            type="button"
                            onClick={() => { setBusquedaMuebles(''); setFiltroEstadoMuebles('todos'); }}
                            style={{
                              marginTop: '1rem',
                              padding: '7px 16px',
                              background: '#4a6cf7',
                              color: '#fff',
                              border: 'none',
                              borderRadius: 8,
                              cursor: 'pointer',
                              fontSize: 13,
                              fontWeight: 600,
                            }}
                          >
                            Limpiar búsqueda y filtros
                          </button>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── Combos y Paquetes ── */}
      {tab === 'combos' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '2rem', alignItems: 'start' }}>
            <div style={{ background: '#fff', borderRadius: 12, padding: '2rem', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}>
              <h3 style={{ marginTop: 0, marginBottom: '1.5rem', color: '#1a1a2e', fontSize: '1.25rem', borderBottom: '2px solid #f0f0f0', paddingBottom: '0.5rem' }}>
                {comboEditando ? `Editar Combo: ${comboEditando.nombre}` : 'Crear nuevo combo / paquete'}
              </h3>
              <form onSubmit={handleSubmitCombo}>
                <div style={{ marginBottom: '1.25rem' }}>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: 6, fontSize: 13, color: '#444' }}>Nombre del Combo *</label>
                  <input type="text" placeholder="Ej. Combo Cumpleaños Básico" value={comboNombre} onChange={e => setComboNombre(e.target.value)} style={{ width: '100%', padding: '10px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }} required />
                </div>
                <div style={{ marginBottom: '1.25rem' }}>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: 6, fontSize: 13, color: '#444' }}>Precio (Opcional)</label>
                  <input type="number" step="0.01" min="0" placeholder="0.00" value={comboPrecioDia} onChange={e => setComboPrecioDia(e.target.value)} style={{ width: '100%', padding: '10px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }} />
                </div>
                <div style={{ marginBottom: '1.25rem' }}>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: 6, fontSize: 13, color: '#444' }}>Descripción</label>
                  <textarea rows="2" placeholder="Qué eventos cubre o detalles..." value={comboDescripcion} onChange={e => setComboDescripcion(e.target.value)} style={{ width: '100%', padding: '10px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, fontFamily: 'inherit', resize: 'vertical', boxSizing: 'border-box' }} />
                </div>
                {comboEditando && (
                  <div style={{ marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input 
                      type="checkbox" 
                      id="combo-activo"
                      checked={comboActivo} 
                      onChange={e => setComboActivo(e.target.checked)} 
                      style={{ width: 18, height: 18, cursor: 'pointer' }}
                    />
                    <label htmlFor="combo-activo" style={{ fontWeight: 600, fontSize: 13, color: '#444', cursor: 'pointer' }}>Combo Activo / Disponible para alquilar</label>
                  </div>
                )}

                {/* Relación con muebles */}
                <div style={{ background: '#f8f9ff', padding: '1.25rem', borderRadius: 10, border: '1px solid #eef2ff', marginBottom: '1.5rem' }}>
                  <h4 style={{ margin: '0 0 1rem 0', color: '#1a1a2e', fontSize: '13px' }}>🧩 Mobiliario Componente del Combo</h4>
                  
                  {comboItems.length > 0 ? (
                    <div style={{ marginBottom: '1rem' }}>
                      {comboItems.map((citem, idx) => (
                        <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #e8eaf6' }}>
                          <span style={{ fontSize: 13, fontWeight: 600, color: '#333' }}>• {citem.nombre}</span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <span style={{ fontSize: 13, color: '#666' }}>Cant: {citem.cantidad}</span>
                            <button type="button" onClick={() => eliminarMuebleDelCombo(citem.mueble_id)} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 14 }}>✕</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : <p style={{ color: '#888', fontSize: 12, margin: '0 0 1rem 0' }}>El combo está vacío. Añade artículos abajo.</p>}

                  <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                    <div style={{ flex: 2 }}>
                      <select value={muebleParaComboSeleccionado} onChange={e => setMuebleParaComboSeleccionado(e.target.value)} style={{ width: '100%', padding: '8px', border: '1px solid #ddd', borderRadius: 8, fontSize: 13, background: '#fff', cursor: 'pointer' }}>
                        <option value="">Elegir mueble...</option>
                        {muebles.filter(m => m.activo).map(m => <option key={m.id} value={m.id}>{m.nombre} (Stock: {m.stock})</option>)}
                      </select>
                    </div>
                    <div style={{ width: 68 }}>
                      <input type="number" min="1" value={cantidadParaComboAgregar} onChange={e => setCantidadParaComboAgregar(parseInt(e.target.value) || 1)} style={{ width: '100%', padding: '8px', border: '1px solid #ddd', borderRadius: 8, fontSize: 13, textAlign: 'center' }} />
                    </div>
                    <button type="button" onClick={agregarMuebleAlCombo} style={{ padding: '8px 12px', background: '#22c55e', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600, fontSize: 13 }}>+</button>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10 }}>
                  {comboEditando && (
                    <button type="button" onClick={() => {
                      setComboEditando(null);
                      setComboNombre('');
                      setComboDescripcion('');
                      setComboPrecioDia('');
                      setComboItems([]);
                      setComboActivo(true);
                    }} style={{ flex: 1, padding: '12px', background: '#e2e8f0', color: '#475569', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600 }}>Cancelar</button>
                  )}
                  <button type="submit" disabled={loadingComboForm} style={{ flex: 2, padding: '12px', background: loadingComboForm ? '#a5b4fc' : '#4a6cf7', color: '#fff', border: 'none', borderRadius: 8, cursor: loadingComboForm ? 'not-allowed' : 'pointer', fontWeight: 600, fontSize: 15 }}>
                    {loadingComboForm ? 'Guardando combo...' : comboEditando ? 'Actualizar Combo' : 'Crear Combo'}
                  </button>
                </div>
              </form>
            </div>

            <div style={{ background: '#fff', borderRadius: 12, padding: '2rem', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}>
              <h3 style={{ marginTop: 0, marginBottom: '1.5rem', color: '#1a1a2e', fontSize: '1.25rem', borderBottom: '2px solid #f0f0f0', paddingBottom: '0.5rem' }}>
                Combos Registrados ({combos.length}) — Activos: {combos.filter(c => c.activo).length}
              </h3>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                  <thead>
                    <tr style={{ background: '#f8f9ff', borderBottom: '1px solid #f0f0f0' }}>
                      {['Nombre', 'Precio', 'Disponibilidad', 'Estado', 'Acciones'].map(h => (
                        <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontWeight: 600, color: '#555' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {combos.map(c => {
                      // Calcular disponibilidad máxima en base al stock de los componentes
                      let minDisp = Infinity;
                      if (c.items && c.items.length > 0) {
                        for (const ci of c.items) {
                          const mb = muebles.find(m => m.id === ci.mueble_id);
                          const cantPorCombo = ci.cantidad || 1;
                          const dispMueble = mb ? Math.floor((mb.stock || 0) / cantPorCombo) : 0;
                          if (dispMueble < minDisp) minDisp = dispMueble;
                        }
                      } else {
                        minDisp = 0;
                      }
                      const disponibilidad = minDisp === Infinity ? 0 : minDisp;

                      return (
                        <tr key={c.id} style={{ borderBottom: '1px solid #f8f8f8' }}>
                          <td style={{ padding: '12px 16px' }}>
                            <div style={{ fontWeight: 600, color: '#1a1a2e' }}>🎁 {c.nombre}</div>
                            {c.descripcion && <div style={{ color: '#888', fontSize: 12, marginTop: 2 }}>{c.descripcion}</div>}
                          </td>
                          <td style={{ padding: '12px 16px', fontWeight: 700, color: '#4a6cf7' }}>
                            {c.precio_dia ? `$${parseFloat(c.precio_dia).toFixed(2)}` : '—'}
                          </td>
                          <td style={{ padding: '12px 16px' }}>
                            <span style={{
                              fontWeight: 700,
                              color: disponibilidad > 0 ? '#16a34a' : '#dc2626',
                              background: disponibilidad > 0 ? '#dcfce7' : '#fee2e2',
                              padding: '3px 10px',
                              borderRadius: 20,
                              fontSize: 12,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4
                            }}>
                              {disponibilidad > 0 ? `📦 ${disponibilidad} ${disponibilidad === 1 ? 'combo' : 'combos'}` : '❌ Agotado'}
                            </span>
                          </td>
                          <td style={{ padding: '12px 16px' }}>
                            <span style={{ background: c.activo ? '#22c55e22' : '#ef444422', color: c.activo ? '#22c55e' : '#ef4444', padding: '3px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600 }}>
                              {c.activo ? 'Activo' : 'Inactivo'}
                            </span>
                          </td>
                          <td style={{ padding: '12px 16px' }}>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button onClick={() => iniciarEditarCombo(c)} style={{ padding: '4px 8px', borderRadius: 6, border: 'none', background: '#4a6cf7', color: '#fff', fontSize: 12, cursor: 'pointer', fontWeight: 600 }} title="Editar">✏️</button>
                              <button onClick={() => eliminarCombo(c.id)} style={{ padding: '4px 8px', borderRadius: 6, border: 'none', background: '#ef4444', color: '#fff', fontSize: 12, cursor: 'pointer', fontWeight: 600 }} title="Eliminar">🗑️</button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {combos.length === 0 && (
                      <tr><td colSpan="5" style={{ padding: '2rem', textAlign: 'center', color: '#888' }}>No hay combos registrados aún.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Reportes y Estadísticas ── */}
      {tab === 'reportes' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          {/* Controles de Filtro */}
          <div style={{ background: '#fff', borderRadius: 12, padding: '1.5rem', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', display: 'flex', gap: '1.5rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <h3 style={{ margin: 0, color: '#1a1a2e' }}>Estadísticas del Negocio</h3>
              <p style={{ margin: '4px 0 0 0', color: '#666', fontSize: 13 }}>Filtra las ganancias e inventario alquilado por mes o rango de fechas</p>
            </div>
            <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              {/* Segmented Control */}
              <div style={{ display: 'flex', gap: '4px', background: '#f1f5f9', padding: '4px', borderRadius: '8px' }}>
                <button
                  onClick={() => setTipoReporte('mes')}
                  style={{
                    padding: '8px 16px',
                    border: 'none',
                    borderRadius: '6px',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: tipoReporte === 'mes' ? '#fff' : 'transparent',
                    color: tipoReporte === 'mes' ? '#1a1a2e' : '#64748b',
                    boxShadow: tipoReporte === 'mes' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                    transition: 'all 0.2s'
                  }}
                >
                  Mes Completo
                </button>
                <button
                  onClick={() => setTipoReporte('personalizado')}
                  style={{
                    padding: '8px 16px',
                    border: 'none',
                    borderRadius: '6px',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: tipoReporte === 'personalizado' ? '#fff' : 'transparent',
                    color: tipoReporte === 'personalizado' ? '#1a1a2e' : '#64748b',
                    boxShadow: tipoReporte === 'personalizado' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                    transition: 'all 0.2s'
                  }}
                >
                  Rango Personalizado
                </button>
              </div>

              {tipoReporte === 'mes' ? (
                <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, color: '#888', marginBottom: 4, fontWeight: 600 }}>Mes</label>
                    <select value={mesReporte} onChange={e => setMesReporte(parseInt(e.target.value))} style={{ padding: '8px 16px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, cursor: 'pointer', background: '#fff' }}>
                      {['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'].map((m, i) => (
                        <option key={i} value={i + 1}>{m}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, color: '#888', marginBottom: 4, fontWeight: 600 }}>Año</label>
                    <select value={anioReporte} onChange={e => setAnioReporte(parseInt(e.target.value))} style={{ padding: '8px 16px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, cursor: 'pointer', background: '#fff' }}>
                      {[2025, 2026, 2027, 2028].map(y => (
                        <option key={y} value={y}>{y}</option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, color: '#888', marginBottom: 4, fontWeight: 600 }}>Fecha Inicio</label>
                    <input
                      type="date"
                      value={fechaInicioReporte}
                      onChange={e => setFechaInicioReporte(e.target.value)}
                      style={{ padding: '8px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, cursor: 'pointer', background: '#fff', outline: 'none' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, color: '#888', marginBottom: 4, fontWeight: 600 }}>Fecha Fin</label>
                    <input
                      type="date"
                      value={fechaFinReporte}
                      onChange={e => setFechaFinReporte(e.target.value)}
                      style={{ padding: '8px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, cursor: 'pointer', background: '#fff', outline: 'none' }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {loadingReportes ? (
            <p style={{ textAlign: 'center', padding: '3rem', color: '#999' }}>Cargando estadísticas de negocio...</p>
          ) : reportesData ? (
            <>
              {/* Tarjetas de Métricas Clave */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.25rem' }}>
                {/* Total Bruto en Reservas */}
                <div style={{ background: '#fff', borderRadius: 12, padding: '1.25rem', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', display: 'flex', alignItems: 'center', gap: '1rem', borderLeft: '4px solid #4a6cf7' }}>
                  <div style={{ fontSize: '2.2rem', background: '#eef2ff', padding: '10px', borderRadius: 12 }}>💼</div>
                  <div>
                    <div style={{ color: '#64748b', fontSize: 12, fontWeight: 600 }}>Total Bruto Reservas</div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#1a1a2e', marginTop: 2 }}>
                      ${(reportesData.total_bruto_reservas ?? reportesData.total_ingresos ?? 0).toFixed(2)}
                    </div>
                    <div style={{ fontSize: 11, color: '#4a6cf7', fontWeight: 500, marginTop: 2 }}>Valor total contratado</div>
                  </div>
                </div>

                {/* Ingresos Recibidos */}
                <div style={{ background: '#fff', borderRadius: 12, padding: '1.25rem', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', display: 'flex', alignItems: 'center', gap: '1rem', borderLeft: '4px solid #10b981' }}>
                  <div style={{ fontSize: '2.2rem', background: '#ecfdf5', padding: '10px', borderRadius: 12 }}>💰</div>
                  <div>
                    <div style={{ color: '#64748b', fontSize: 12, fontWeight: 600 }}>Ingresos Recibidos</div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#10b981', marginTop: 2 }}>
                      ${(reportesData.total_ingresos || 0).toFixed(2)}
                    </div>
                    <div style={{ fontSize: 11, color: '#059669', fontWeight: 500, marginTop: 2 }}>
                      {((reportesData.porcentaje_recaudado ?? (reportesData.total_bruto_reservas > 0 ? (reportesData.total_ingresos / reportesData.total_bruto_reservas) * 100 : 0)) || 0).toFixed(1)}% recaudado
                    </div>
                  </div>
                </div>

                {/* Saldo Pendiente */}
                <div style={{ background: '#fff', borderRadius: 12, padding: '1.25rem', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', display: 'flex', alignItems: 'center', gap: '1rem', borderLeft: '4px solid #f59e0b' }}>
                  <div style={{ fontSize: '2.2rem', background: '#fffbeb', padding: '10px', borderRadius: 12 }}>⏳</div>
                  <div>
                    <div style={{ color: '#64748b', fontSize: 12, fontWeight: 600 }}>Saldo Pendiente</div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#d97706', marginTop: 2 }}>
                      ${(reportesData.saldo_pendiente ?? Math.max(0, (reportesData.total_bruto_reservas || 0) - (reportesData.total_ingresos || 0))).toFixed(2)}
                    </div>
                    <div style={{ fontSize: 11, color: '#b45309', fontWeight: 500, marginTop: 2 }}>Por cobrar en eventos</div>
                  </div>
                </div>

                {/* Reservas del Período */}
                <div style={{ background: '#fff', borderRadius: 12, padding: '1.25rem', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', display: 'flex', alignItems: 'center', gap: '1rem', borderLeft: '4px solid #8b5cf6' }}>
                  <div style={{ fontSize: '2.2rem', background: '#f5f3ff', padding: '10px', borderRadius: 12 }}>📋</div>
                  <div>
                    <div style={{ color: '#64748b', fontSize: 12, fontWeight: 600 }}>Reservas del Período</div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#6d28d9', marginTop: 2 }}>{reportesData.total_reservas}</div>
                    <div style={{ fontSize: 11, color: '#8b5cf6', fontWeight: 500, marginTop: 2 }}>Eventos contratados</div>
                  </div>
                </div>

                {/* Artículos Alquilados */}
                <div style={{ background: '#fff', borderRadius: 12, padding: '1.25rem', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', display: 'flex', alignItems: 'center', gap: '1rem', borderLeft: '4px solid #f97316' }}>
                  <div style={{ fontSize: '2.2rem', background: '#fff7ed', padding: '10px', borderRadius: 12 }}>🪑</div>
                  <div>
                    <div style={{ color: '#64748b', fontSize: 12, fontWeight: 600 }}>Artículos Alquilados</div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#ea580c', marginTop: 2 }}>
                      {reportesData.total_articulos} <span style={{ fontSize: 12, fontWeight: 400, color: '#666' }}>uds</span>
                    </div>
                    <div style={{ fontSize: 11, color: '#f97316', fontWeight: 500, marginTop: 2 }}>Mobiliario solicitado</div>
                  </div>
                </div>
              </div>

              {/* Desglose de Facturación y Comparativa de Reservas */}
              {reportesData.desglose && (
                <div style={{ marginTop: '1.5rem', background: '#fff', borderRadius: 12, padding: '1.5rem', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', marginBottom: '1.5rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
                    <div>
                      <h3 style={{ marginTop: 0, marginBottom: '4px', color: '#1a1a2e', fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        📊 Comparativa: Total Bruto de Reservas vs. Ingresos Recibidos
                      </h3>
                      <p style={{ margin: 0, color: '#64748b', fontSize: 13 }}>
                        Compara el monto total contratado en reservas contra lo cobrado efectivamente y cómo se distribuye entre Mobiliario, Transporte y Decoración.
                      </p>
                    </div>

                    {/* Resumen con barra de progreso */}
                    {(() => {
                      const totalBruto = reportesData.total_bruto_reservas ?? reportesData.total_ingresos ?? 0;
                      const totalRecibido = reportesData.total_ingresos ?? 0;
                      const pct = totalBruto > 0 ? Math.min(100, (totalRecibido / totalBruto) * 100) : 0;
                      return (
                        <div style={{ background: '#f8fafc', padding: '8px 14px', borderRadius: 8, border: '1px solid #e2e8f0', minWidth: 240 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                            <span>Progreso de Recaudación</span>
                            <span style={{ color: '#10b981' }}>{pct.toFixed(1)}%</span>
                          </div>
                          <div style={{ background: '#e2e8f0', borderRadius: 99, height: 8, overflow: 'hidden' }}>
                            <div style={{ background: 'linear-gradient(90deg, #4a6cf7 0%, #10b981 100%)', width: `${pct}%`, height: '100%', borderRadius: 99 }} />
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Tarjetas Comparativas por Categoría */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.25rem', marginBottom: '1.5rem' }}>
                    {/* Total General */}
                    <div style={{ background: '#f8fafc', padding: '1.25rem', borderRadius: 10, border: '1px solid #cbd5e1' }}>
                      <div style={{ color: '#475569', fontSize: 12, fontWeight: 700 }}>💼 Total Reservado (Bruto)</div>
                      <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#1e293b', marginTop: 6 }}>
                        ${(reportesData.total_bruto_reservas ?? reportesData.total_ingresos ?? 0).toFixed(2)}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#64748b', marginTop: 8, paddingTop: 8, borderTop: '1px solid #e2e8f0' }}>
                        <span>Recibido: <strong style={{ color: '#10b981' }}>${(reportesData.total_ingresos || 0).toFixed(2)}</strong></span>
                        <span>Pendiente: <strong style={{ color: '#d97706' }}>${(reportesData.saldo_pendiente ?? Math.max(0, (reportesData.total_bruto_reservas || 0) - (reportesData.total_ingresos || 0))).toFixed(2)}</strong></span>
                      </div>
                    </div>

                    {/* Mobiliario */}
                    <div style={{ background: '#f0fdf4', padding: '1.25rem', borderRadius: 10, border: '1px solid #bbf7d0' }}>
                      <div style={{ color: '#166534', fontSize: 12, fontWeight: 700 }}>🪑 Mobiliario y Combos</div>
                      <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#15803d', marginTop: 6 }}>
                        ${(reportesData.desglose.mobiliario || 0).toFixed(2)}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#166534', marginTop: 8, paddingTop: 8, borderTop: '1px solid #bbf7d0' }}>
                        <span>Cobrado</span>
                        <span>En reservas: <strong>${(reportesData.desglose_bruto?.mobiliario ?? reportesData.desglose.mobiliario).toFixed(2)}</strong></span>
                      </div>
                    </div>

                    {/* Fletes / Transporte */}
                    <div style={{ background: '#fef2f2', padding: '1.25rem', borderRadius: 10, border: '1px solid #fecaca' }}>
                      <div style={{ color: '#991b1b', fontSize: 12, fontWeight: 700 }}>🚚 Fletes / Transporte</div>
                      <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#b91c1c', marginTop: 6 }}>
                        ${(reportesData.desglose.transporte || 0).toFixed(2)}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#991b1b', marginTop: 8, paddingTop: 8, borderTop: '1px solid #fecaca' }}>
                        <span>Cobrado</span>
                        <span>En reservas: <strong>${(reportesData.desglose_bruto?.transporte ?? reportesData.desglose.transporte).toFixed(2)}</strong></span>
                      </div>
                    </div>

                    {/* Decoración */}
                    <div style={{ background: '#fffbeb', padding: '1.25rem', borderRadius: 10, border: '1px solid #fef3c7' }}>
                      <div style={{ color: '#92400e', fontSize: 12, fontWeight: 700 }}>✨ Decoración</div>
                      <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#b45309', marginTop: 6 }}>
                        ${(reportesData.desglose.decoracion || 0).toFixed(2)}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#92400e', marginTop: 8, paddingTop: 8, borderTop: '1px solid #fef3c7' }}>
                        <span>Cobrado</span>
                        <span>En reservas: <strong>${(reportesData.desglose_bruto?.decoracion ?? reportesData.desglose.decoracion).toFixed(2)}</strong></span>
                      </div>
                    </div>

                    {/* Otros (si existen) */}
                    {((reportesData.desglose.otros > 0) || (reportesData.desglose_bruto?.otros > 0)) && (
                      <div style={{ background: '#f8fafc', padding: '1.25rem', borderRadius: 10, border: '1px solid #e2e8f0' }}>
                        <div style={{ color: '#475569', fontSize: 12, fontWeight: 700 }}>📦 Otros Servicios</div>
                        <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#334155', marginTop: 6 }}>
                          ${(reportesData.desglose.otros || 0).toFixed(2)}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#475569', marginTop: 8, paddingTop: 8, borderTop: '1px solid #e2e8f0' }}>
                          <span>Cobrado</span>
                          <span>En reservas: <strong>${(reportesData.desglose_bruto?.otros ?? reportesData.desglose.otros).toFixed(2)}</strong></span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Tabla Comparativa Detallada */}
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, background: '#fff', borderRadius: 8, overflow: 'hidden', border: '1px solid #e2e8f0' }}>
                      <thead>
                        <tr style={{ background: '#f8fafc', color: '#475569', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                          <th style={{ padding: '10px 14px', fontWeight: 600 }}>Categoría / Concepto</th>
                          <th style={{ padding: '10px 14px', fontWeight: 600, textAlign: 'right' }}>Total en Reservas (Bruto)</th>
                          <th style={{ padding: '10px 14px', fontWeight: 600, textAlign: 'right' }}>Ingresos Recibidos (Cobrado)</th>
                          <th style={{ padding: '10px 14px', fontWeight: 600, textAlign: 'right' }}>Saldo Pendiente</th>
                          <th style={{ padding: '10px 14px', fontWeight: 600, textAlign: 'right' }}>% Cobrado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(() => {
                          const desgBruto = reportesData.desglose_bruto || {
                            mobiliario: reportesData.desglose.mobiliario,
                            transporte: reportesData.desglose.transporte,
                            decoracion: reportesData.desglose.decoracion,
                            otros: reportesData.desglose.otros || 0
                          };
                          const rows = [
                            {
                              nombre: '🪑 Mobiliario y Combos',
                              bruto: desgBruto.mobiliario,
                              recibido: reportesData.desglose.mobiliario,
                              color: '#15803d'
                            },
                            {
                              nombre: '🚚 Fletes / Transporte',
                              bruto: desgBruto.transporte,
                              recibido: reportesData.desglose.transporte,
                              color: '#b91c1c'
                            },
                            {
                              nombre: '✨ Servicios de Decoración',
                              bruto: desgBruto.decoracion,
                              recibido: reportesData.desglose.decoracion,
                              color: '#b45309'
                            }
                          ];
                          if (desgBruto.otros > 0 || (reportesData.desglose.otros && reportesData.desglose.otros > 0)) {
                            rows.push({
                              nombre: '📦 Otros Servicios',
                              bruto: desgBruto.otros || 0,
                              recibido: reportesData.desglose.otros || 0,
                              color: '#334155'
                            });
                          }

                          const totalBrutoGen = reportesData.total_bruto_reservas ?? reportesData.total_ingresos ?? 0;
                          const totalRecibidoGen = reportesData.total_ingresos ?? 0;
                          const saldoPendienteGen = reportesData.saldo_pendiente ?? Math.max(0, totalBrutoGen - totalRecibidoGen);
                          const pctGen = totalBrutoGen > 0 ? (totalRecibidoGen / totalBrutoGen) * 100 : 0;

                          return (
                            <>
                              {rows.map((r, i) => {
                                const pendiente = Math.max(0, r.bruto - r.recibido);
                                const pct = r.bruto > 0 ? (r.recibido / r.bruto) * 100 : 0;
                                return (
                                  <tr key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                    <td style={{ padding: '10px 14px', fontWeight: 600, color: '#1e293b' }}>{r.nombre}</td>
                                    <td style={{ padding: '10px 14px', textAlign: 'right', color: '#1e293b' }}>${r.bruto.toFixed(2)}</td>
                                    <td style={{ padding: '10px 14px', textAlign: 'right', fontWeight: 600, color: r.color }}>${r.recibido.toFixed(2)}</td>
                                    <td style={{ padding: '10px 14px', textAlign: 'right', color: pendiente > 0 ? '#d97706' : '#10b981', fontWeight: pendiente > 0 ? 600 : 400 }}>
                                      ${pendiente.toFixed(2)}
                                    </td>
                                    <td style={{ padding: '10px 14px', textAlign: 'right', color: '#64748b' }}>
                                      {pct.toFixed(1)}%
                                    </td>
                                  </tr>
                                );
                              })}
                              <tr style={{ background: '#f8fafc', borderTop: '2px solid #cbd5e1', fontWeight: 700 }}>
                                <td style={{ padding: '12px 14px', color: '#1e293b' }}>Total General</td>
                                <td style={{ padding: '12px 14px', textAlign: 'right', color: '#4a6cf7' }}>${totalBrutoGen.toFixed(2)}</td>
                                <td style={{ padding: '12px 14px', textAlign: 'right', color: '#10b981' }}>${totalRecibidoGen.toFixed(2)}</td>
                                <td style={{ padding: '12px 14px', textAlign: 'right', color: saldoPendienteGen > 0 ? '#d97706' : '#10b981' }}>
                                  ${saldoPendienteGen.toFixed(2)}
                                </td>
                                <td style={{ padding: '12px 14px', textAlign: 'right', color: '#1e293b' }}>
                                  {pctGen.toFixed(1)}%
                                </td>
                              </tr>
                            </>
                          );
                        })()}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Gráficas */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(450px, 1fr))', gap: '2rem' }}>
                {/* Gráfica 1: Ganancias del Período Filtrado */}
                <div style={{ background: '#fff', borderRadius: 12, padding: '1.5rem', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}>
                  <h4 style={{ margin: '0 0 1rem 0', color: '#1a1a2e' }}>
                    {tipoReporte === 'mes'
                      ? `Ganancias Diarias (${['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'][mesReporte - 1]} ${anioReporte})`
                      : `Ganancias Diarias (${formatShortDate(reportesData.fecha_inicio)} - ${formatShortDate(reportesData.fecha_fin)})`
                    }
                  </h4>
                  <div style={{ height: 200, display: 'flex', alignItems: 'flex-end', gap: 2, paddingBottom: '1rem', borderBottom: '1px solid #e2e8f0', position: 'relative' }}>
                    {(() => {
                      const datesArray = getDatesInRange(reportesData.fecha_inicio, reportesData.fecha_fin);
                      const maxDaily = Math.max(...reportesData.ganancias_diarias.map(d => d.total), 1);
                      const bars = [];
                      datesArray.forEach((dateObj, idx) => {
                        const dateStr = formatYYYYMMDD(dateObj);
                        const rec = reportesData.ganancias_diarias.find(x => x.fecha === dateStr);
                        const total = rec ? rec.total : 0;
                        const heightPct = (total / maxDaily) * 100;
                        bars.push(
                          <div
                            key={dateStr}
                            onMouseEnter={() => setActiveBar({ type: 'daily', index: dateStr })}
                            onMouseLeave={() => setActiveBar(null)}
                            title={`${formatShortDate(dateStr)}: $${total.toFixed(2)}`}
                            style={{
                              flex: 1,
                              height: `${Math.max(heightPct, 3)}%`,
                              background: total === 0 ? '#f1f5f9' : (activeBar?.type === 'daily' && activeBar?.index === dateStr ? '#1d4ed8' : 'linear-gradient(180deg, #4a6cf7 0%, #818cf8 100%)'),
                              borderRadius: '3px 3px 0 0',
                              cursor: 'pointer',
                              transition: 'all 0.2s ease',
                              position: 'relative'
                            }}
                          >
                            {activeBar?.type === 'daily' && activeBar?.index === dateStr && total > 0 && (
                              <div style={{ position: 'absolute', bottom: '100%', left: '50%', transform: 'translateX(-50%)', background: '#1a1a2e', color: '#fff', padding: '4px 8px', borderRadius: 4, fontSize: 10, whiteSpace: 'nowrap', zIndex: 10, boxShadow: '0 2px 5px rgba(0,0,0,0.2)' }}>
                                ${total.toFixed(0)}
                              </div>
                            )}
                          </div>
                        );
                      });
                      return bars;
                    })()}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, fontSize: 10, color: '#888', padding: '0 4px' }}>
                    {(() => {
                      const datesArray = getDatesInRange(reportesData.fecha_inicio, reportesData.fecha_fin);
                      return (
                        <>
                          <span>{formatShortDate(reportesData.fecha_inicio)}</span>
                          {datesArray.length > 5 && (
                            <span>{formatShortDate(formatYYYYMMDD(datesArray[Math.floor(datesArray.length / 2)]))}</span>
                          )}
                          <span>{formatShortDate(reportesData.fecha_fin)}</span>
                        </>
                      );
                    })()}
                  </div>
                </div>

                {/* Gráfica 2: Ganancias Generales de Todos los Meses */}
                <div style={{ background: '#fff', borderRadius: 12, padding: '1.5rem', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}>
                  <h4 style={{ margin: '0 0 1rem 0', color: '#1a1a2e' }}>Ingresos Mensuales Históricos</h4>
                  <div style={{ height: 200, display: 'flex', alignItems: 'flex-end', gap: '0.75rem', paddingBottom: '1rem', borderBottom: '1px solid #e2e8f0', position: 'relative' }}>
                    {(() => {
                      const maxMonthly = Math.max(...reportesData.ganancias_mensuales_generales.map(m => m.total), 1);
                      const mesesNombres = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
                      
                      return reportesData.ganancias_mensuales_generales.map((m, idx) => {
                        const heightPct = (m.total / maxMonthly) * 100;
                        const label = `${mesesNombres[m.mes - 1]} ${m.anio.toString().slice(-2)}`;
                        return (
                          <div key={idx} style={{ flex: 1, display: 'flex', flexDirection: 'column', height: '100%', justifyContent: 'flex-end', alignItems: 'center' }}>
                            <div
                              onMouseEnter={() => setActiveBar({ type: 'monthly', index: idx })}
                              onMouseLeave={() => setActiveBar(null)}
                              title={`${label}: $${m.total.toFixed(2)}`}
                              style={{
                                width: '100%',
                                height: `${Math.max(heightPct, 3)}%`,
                                background: m.total === 0 ? '#f1f5f9' : (activeBar?.type === 'monthly' && activeBar?.index === idx ? '#065f46' : 'linear-gradient(180deg, #10b981 0%, #34d399 100%)'),
                                borderRadius: '4px 4px 0 0',
                                cursor: 'pointer',
                                transition: 'all 0.2s ease',
                                position: 'relative'
                              }}
                            >
                              {activeBar?.type === 'monthly' && activeBar?.index === idx && m.total > 0 && (
                                <div style={{ position: 'absolute', bottom: '100%', left: '50%', transform: 'translateX(-50%)', background: '#1a1a2e', color: '#fff', padding: '4px 8px', borderRadius: 4, fontSize: 10, whiteSpace: 'nowrap', zIndex: 10, boxShadow: '0 2px 5px rgba(0,0,0,0.2)' }}>
                                  ${m.total.toFixed(0)}
                                </div>
                              )}
                            </div>
                            <span style={{ fontSize: 9, color: '#888', marginTop: 8, whiteSpace: 'nowrap' }}>{label}</span>
                          </div>
                        );
                      });
                    })()}
                    {reportesData.ganancias_mensuales_generales.length === 0 && (
                      <p style={{ width: '100%', textAlign: 'center', color: '#999', margin: 'auto 0' }}>No hay datos históricos aún.</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Tops de Mobiliario y Combos */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', gap: '2rem' }}>
                {/* Top Artículos */}
                <div style={{ background: '#fff', borderRadius: 12, padding: '1.5rem', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}>
                  <h4 style={{ margin: '0 0 1rem 0', color: '#1a1a2e', display: 'flex', alignItems: 'center', gap: 8 }}>🪑 Mobiliario más Alquilado</h4>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                      <thead>
                        <tr style={{ borderBottom: '2px solid #f0f0f0', textAlign: 'left', color: '#666' }}>
                          <th style={{ padding: '8px 12px', fontWeight: 600 }}>Pos.</th>
                          <th style={{ padding: '8px 12px', fontWeight: 600 }}>Nombre Artículo</th>
                          <th style={{ padding: '8px 12px', fontWeight: 600, textAlign: 'right' }}>Total Alquilado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reportesData.top_muebles.map((item, idx) => (
                          <tr key={idx} style={{ borderBottom: '1px solid #f8f8f8' }}>
                            <td style={{ padding: '12px 8px', fontWeight: 700, color: idx === 0 ? '#eab308' : idx === 1 ? '#94a3b8' : idx === 2 ? '#b45309' : '#888' }}>
                              #{idx + 1}
                            </td>
                            <td style={{ padding: '12px 8px', fontWeight: 600, color: '#1a1a2e' }}>{item.nombre}</td>
                            <td style={{ padding: '12px 8px', fontWeight: 700, color: '#4a6cf7', textAlign: 'right' }}>{item.total} uds</td>
                          </tr>
                        ))}
                        {reportesData.top_muebles.length === 0 && (
                          <tr><td colSpan="3" style={{ padding: '2rem', textAlign: 'center', color: '#888' }}>Sin alquileres en este período.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Top Combos */}
                <div style={{ background: '#fff', borderRadius: 12, padding: '1.5rem', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}>
                  <h4 style={{ margin: '0 0 1rem 0', color: '#1a1a2e', display: 'flex', alignItems: 'center', gap: 8 }}>🎁 Combos más Alquilados</h4>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                      <thead>
                        <tr style={{ borderBottom: '2px solid #f0f0f0', textAlign: 'left', color: '#666' }}>
                          <th style={{ padding: '8px 12px', fontWeight: 600 }}>Pos.</th>
                          <th style={{ padding: '8px 12px', fontWeight: 600 }}>Nombre Combo</th>
                          <th style={{ padding: '8px 12px', fontWeight: 600, textAlign: 'right' }}>Total Alquilado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reportesData.top_combos.map((item, idx) => (
                          <tr key={idx} style={{ borderBottom: '1px solid #f8f8f8' }}>
                            <td style={{ padding: '12px 8px', fontWeight: 700, color: idx === 0 ? '#eab308' : idx === 1 ? '#94a3b8' : idx === 2 ? '#b45309' : '#888' }}>
                              #{idx + 1}
                            </td>
                            <td style={{ padding: '12px 8px', fontWeight: 600, color: '#1a1a2e' }}>{item.nombre}</td>
                            <td style={{ padding: '12px 8px', fontWeight: 700, color: '#10b981', textAlign: 'right' }}>{item.total} uds</td>
                          </tr>
                        ))}
                        {reportesData.top_combos.length === 0 && (
                          <tr><td colSpan="3" style={{ padding: '2rem', textAlign: 'center', color: '#888' }}>Sin combos alquilados en este período.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <p style={{ textAlign: 'center', color: '#888' }}>No hay datos de reportes disponibles.</p>
          )}
        </div>
      )}
      {/* ── Términos de Contrato ── */}
      {tab === 'terminos' && (
        <div style={{ background: '#fff', borderRadius: 12, padding: '2rem', boxShadow: '0 2px 8px rgba(0,0,0,0.07)' }}>
          <p style={{ color: '#888', fontSize: 13, margin: '0 0 1.5rem 0' }}>Este texto aparecerá al final de todos los contratos generados en PDF para sus clientes.</p>
          <textarea
            value={terminosEdit}
            onChange={e => setTerminosEdit(e.target.value)}
            rows={16}
            style={{ width: '100%', padding: '12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 13, fontFamily: 'inherit', resize: 'vertical', boxSizing: 'border-box', lineHeight: 1.6 }}
            placeholder="Escribe aquí los términos y condiciones..."
          />
          <div style={{ display: 'flex', gap: 10, marginTop: '1rem', maxWidth: 400 }}>
            <button onClick={guardarTerminos} disabled={loadingTerminos} style={{ flex: 1, padding: '12px', background: loadingTerminos ? '#a5b4fc' : '#4a6cf7', color: '#fff', border: 'none', borderRadius: 8, cursor: loadingTerminos ? 'not-allowed' : 'pointer', fontWeight: 600, fontSize: 14 }}>
              {loadingTerminos ? 'Guardando...' : '✓ Guardar Términos'}
            </button>
          </div>
        </div>
      )}

      {/* ── Configuración de la Empresa y Estética ── */}
      {tab === 'configuracion' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
          <div style={{ background: '#fff', borderRadius: 12, padding: '1.75rem', boxShadow: '0 2px 8px rgba(0,0,0,0.07)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem', borderBottom: '1px solid #f0f0f0', paddingBottom: '1rem' }}>
              <div>
                <h2 style={{ margin: '0 0 4px 0', fontSize: '1.25rem', color: '#1a1a2e' }}>🎨 Personalización de la Marca y Apariencia</h2>
                <p style={{ margin: 0, color: '#64748b', fontSize: 13 }}>Personaliza el nombre, logo, eslogan, datos de contacto y la paleta de colores de todo el sistema.</p>
              </div>
              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  type="button"
                  onClick={handleRestaurarConfiguracion}
                  style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#f8fafc', color: '#475569', cursor: 'pointer', fontWeight: 600, fontSize: 13 }}
                >
                  🔄 Restablecer
                </button>
                <button
                  type="button"
                  onClick={handleGuardarConfiguracion}
                  disabled={guardandoConfig}
                  style={{
                    padding: '8px 18px',
                    borderRadius: 8,
                    border: 'none',
                    background: configForm.color_primario || '#4a6cf7',
                    color: '#fff',
                    cursor: guardandoConfig ? 'not-allowed' : 'pointer',
                    fontWeight: 700,
                    fontSize: 13,
                    boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  {guardandoConfig ? 'Guardando...' : '💾 Guardar Cambios'}
                </button>
              </div>
            </div>

            <form onSubmit={handleGuardarConfiguracion} style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
              {/* Sección 1: Identidad de Marca */}
              <div>
                <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.05rem', color: '#1a1a2e', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  🏢 Identidad de la Empresa
                </h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem' }}>
                  <div>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 6 }}>
                      Nombre de la Empresa / Marca *
                    </label>
                    <input
                      type="text"
                      value={configForm.nombre_empresa || ''}
                      onChange={e => setConfigForm({ ...configForm, nombre_empresa: e.target.value })}
                      placeholder="Ej: Alquila tu Party"
                      style={{ width: '100%', padding: '10px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }}
                      required
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 6 }}>
                      Eslogan o Subtítulo
                    </label>
                    <input
                      type="text"
                      value={configForm.eslogan || ''}
                      onChange={e => setConfigForm({ ...configForm, eslogan: e.target.value })}
                      placeholder="Ej: Alquiler de Mobiliario y Eventos"
                      style={{ width: '100%', padding: '10px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                {/* Logo Selector */}
                <div style={{ marginTop: '1.25rem', background: '#f8fafc', padding: '1.25rem', borderRadius: 10, border: '1px solid #e2e8f0' }}>
                  <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 8 }}>
                    Logo de la Empresa
                  </label>
                  
                  {/* Selector de modo: Emoji / Icono vs Imagen */}
                  <div style={{ display: 'flex', gap: '10px', marginBottom: '12px' }}>
                    <button
                      type="button"
                      onClick={() => setLogoTipo('emoji')}
                      style={{
                        padding: '6px 14px',
                        borderRadius: 6,
                        border: logoTipo === 'emoji' ? '2px solid #4a6cf7' : '1px solid #cbd5e1',
                        background: logoTipo === 'emoji' ? '#eef2ff' : '#fff',
                        color: logoTipo === 'emoji' ? '#4a6cf7' : '#475569',
                        fontWeight: 600,
                        fontSize: 13,
                        cursor: 'pointer'
                      }}
                    >
                      ✨ Emoji o Ícono
                    </button>
                    <button
                      type="button"
                      onClick={() => setLogoTipo('url')}
                      style={{
                        padding: '6px 14px',
                        borderRadius: 6,
                        border: logoTipo === 'url' ? '2px solid #4a6cf7' : '1px solid #cbd5e1',
                        background: logoTipo === 'url' ? '#eef2ff' : '#fff',
                        color: logoTipo === 'url' ? '#4a6cf7' : '#475569',
                        fontWeight: 600,
                        fontSize: 13,
                        cursor: 'pointer'
                      }}
                    >
                      🖼️ Imagen (URL o Subir Archivo)
                    </button>
                  </div>

                  {logoTipo === 'emoji' ? (
                    <div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
                        {['🎉', '🎈', '🏰', '👑', '✨', '🎪', '🍰', '🥂', '🛋️', '🏢', '⭐', '🌟', '🎊', '🥳', '🎁', '🎩', '💎'].map(emoji => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => setConfigForm({ ...configForm, logo_url: emoji })}
                            style={{
                              width: '42px',
                              height: '42px',
                              borderRadius: 8,
                              fontSize: '22px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              border: configForm.logo_url === emoji ? '2px solid #4a6cf7' : '1px solid #cbd5e1',
                              background: configForm.logo_url === emoji ? '#eef2ff' : '#fff',
                              cursor: 'pointer',
                              transition: 'transform 0.1s'
                            }}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span style={{ fontSize: 12, color: '#64748b' }}>O escribe tu propio icono/emoji:</span>
                        <input
                          type="text"
                          value={configForm.logo_url || ''}
                          onChange={e => setConfigForm({ ...configForm, logo_url: e.target.value })}
                          placeholder="🎉"
                          style={{ width: '80px', padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 16, textAlign: 'center' }}
                          maxLength={5}
                        />
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                        <input
                          type="text"
                          value={configForm.logo_url?.startsWith('data:') ? '(Imagen cargada desde el equipo)' : (configForm.logo_url || '')}
                          onChange={e => setConfigForm({ ...configForm, logo_url: e.target.value })}
                          placeholder="https://ejemplo.com/logo.png o pega URL"
                          style={{ flex: 1, minWidth: '220px', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 13, background: configForm.logo_url?.startsWith('data:') ? '#f1f5f9' : '#fff' }}
                          disabled={configForm.logo_url?.startsWith('data:')}
                        />
                        <label style={{
                          padding: '8px 16px',
                          background: '#4a6cf7',
                          border: '1px solid #4a6cf7',
                          borderRadius: 8,
                          fontSize: 13,
                          fontWeight: 600,
                          cursor: 'pointer',
                          color: '#fff',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px'
                        }}>
                          📁 Subir desde equipo
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleLogoUpload}
                            style={{ display: 'none' }}
                          />
                        </label>
                        {configForm.logo_url && (
                          <button
                            type="button"
                            onClick={() => setConfigForm(prev => ({ ...prev, logo_url: '' }))}
                            style={{
                              padding: '8px 14px',
                              background: '#fee2e2',
                              border: '1px solid #fca5a5',
                              borderRadius: 8,
                              fontSize: 13,
                              fontWeight: 600,
                              cursor: 'pointer',
                              color: '#dc2626'
                            }}
                            title="Quitar logo"
                          >
                            🗑️ Quitar
                          </button>
                        )}
                      </div>
                      <span style={{ fontSize: 11, color: '#94a3b8' }}>Formatos recomendados: PNG (con fondo transparente), JPG o SVG. Se optimiza y adapta automáticamente.</span>
                    </div>
                  )}

                  {/* Previsualización del Logo */}
                  <div style={{ marginTop: '12px', display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Vista previa del Logo:</span>
                    <div style={{
                      padding: '6px 14px',
                      background: configForm.color_sidebar || '#1a1a2e',
                      borderRadius: 8,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      color: '#fff'
                    }}>
                      {configForm.logo_url && (configForm.logo_url.startsWith('http') || configForm.logo_url.startsWith('data:')) ? (
                        <img src={configForm.logo_url} alt="Logo" style={{ maxHeight: 28, maxWidth: 36, objectFit: 'contain' }} />
                      ) : (
                        <span style={{ fontSize: '20px' }}>{configForm.logo_url || '🎉'}</span>
                      )}
                      <span style={{ fontWeight: 700, fontSize: '13px' }}>{configForm.nombre_empresa || 'Alquila tu Party'}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Sección 2: Estética y Colores de la Página */}
              <div>
                <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.05rem', color: '#1a1a2e', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  🎨 Paleta de Colores y Estética
                </h3>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem' }}>
                  {/* Color Primario */}
                  <div style={{ background: '#f8fafc', padding: '1.25rem', borderRadius: 10, border: '1px solid #e2e8f0' }}>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 4 }}>
                      Color Primario (Botones, Acentos y PDF)
                    </label>
                    <span style={{ display: 'block', fontSize: 11, color: '#64748b', marginBottom: 10 }}>
                      Define el color de los botones principales, totales y encabezados de contrato.
                    </span>

                    {/* Presets color primario */}
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
                      {[
                        { color: '#4a6cf7', name: 'Azul Real' },
                        { color: '#8b5cf6', name: 'Púrpura Elegante' },
                        { color: '#10b981', name: 'Verde Esmeralda' },
                        { color: '#d97706', name: 'Dorado / Ámbar' },
                        { color: '#ec4899', name: 'Rosa Fiesta' },
                        { color: '#f97316', name: 'Naranja Sunset' },
                        { color: '#ef4444', name: 'Rojo Pasión' },
                        { color: '#06b6d4', name: 'Cyan Moderno' },
                      ].map(item => (
                        <button
                          key={item.color}
                          type="button"
                          onClick={() => setConfigForm({ ...configForm, color_primario: item.color })}
                          title={item.name}
                          style={{
                            width: '32px',
                            height: '32px',
                            borderRadius: '50%',
                            background: item.color,
                            border: configForm.color_primario === item.color ? '3px solid #0f172a' : '2px solid #fff',
                            boxShadow: '0 2px 4px rgba(0,0,0,0.15)',
                            cursor: 'pointer',
                            transform: configForm.color_primario === item.color ? 'scale(1.15)' : 'scale(1)',
                            transition: 'all 0.15s'
                          }}
                        />
                      ))}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <input
                        type="color"
                        value={configForm.color_primario || '#4a6cf7'}
                        onChange={e => setConfigForm({ ...configForm, color_primario: e.target.value })}
                        style={{ width: '42px', height: '38px', padding: 0, border: 'none', borderRadius: 6, cursor: 'pointer', background: 'transparent' }}
                      />
                      <input
                        type="text"
                        value={configForm.color_primario || '#4a6cf7'}
                        onChange={e => setConfigForm({ ...configForm, color_primario: e.target.value })}
                        style={{ width: '100px', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13, textTransform: 'uppercase', fontFamily: 'monospace' }}
                      />
                    </div>
                  </div>

                  {/* Color Sidebar */}
                  <div style={{ background: '#f8fafc', padding: '1.25rem', borderRadius: 10, border: '1px solid #e2e8f0' }}>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 4 }}>
                      Color de la Barra Lateral (Sidebar)
                    </label>
                    <span style={{ display: 'block', fontSize: 11, color: '#64748b', marginBottom: 10 }}>
                      Define el fondo del menú lateral de navegación.
                    </span>

                    {/* Presets color sidebar */}
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
                      {[
                        { color: '#1a1a2e', name: 'Azul Noche' },
                        { color: '#111827', name: 'Negro Carbón' },
                        { color: '#1e1b4b', name: 'Púrpura Profundo' },
                        { color: '#0f172a', name: 'Azul Marino' },
                        { color: '#1e293b', name: 'Gris Pizarra' },
                        { color: '#064e3b', name: 'Verde Bosque' },
                      ].map(item => (
                        <button
                          key={item.color}
                          type="button"
                          onClick={() => setConfigForm({ ...configForm, color_sidebar: item.color })}
                          title={item.name}
                          style={{
                            width: '32px',
                            height: '32px',
                            borderRadius: '50%',
                            background: item.color,
                            border: configForm.color_sidebar === item.color ? '3px solid #4a6cf7' : '2px solid #fff',
                            boxShadow: '0 2px 4px rgba(0,0,0,0.15)',
                            cursor: 'pointer',
                            transform: configForm.color_sidebar === item.color ? 'scale(1.15)' : 'scale(1)',
                            transition: 'all 0.15s'
                          }}
                        />
                      ))}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <input
                        type="color"
                        value={configForm.color_sidebar || '#1a1a2e'}
                        onChange={e => setConfigForm({ ...configForm, color_sidebar: e.target.value })}
                        style={{ width: '42px', height: '38px', padding: 0, border: 'none', borderRadius: 6, cursor: 'pointer', background: 'transparent' }}
                      />
                      <input
                        type="text"
                        value={configForm.color_sidebar || '#1a1a2e'}
                        onChange={e => setConfigForm({ ...configForm, color_sidebar: e.target.value })}
                        style={{ width: '100px', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13, textTransform: 'uppercase', fontFamily: 'monospace' }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Sección 3: Datos de Contacto y Membrete de Contrato */}
              <div>
                <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.05rem', color: '#1a1a2e', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  📞 Información de Contacto y Datos para el Contrato
                </h3>
                <p style={{ margin: '0 0 1rem 0', fontSize: 12, color: '#64748b' }}>
                  Estos datos se plasman debajo del nombre de la empresa en la hoja de contrato PDF. Solo se acomodarán los datos que rellenes (sin espacios vacíos).
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1.25rem' }}>
                  <div>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 6 }}>
                      Teléfono / WhatsApp Comercial
                    </label>
                    <input
                      type="text"
                      value={configForm.telefono_contacto || ''}
                      onChange={e => setConfigForm({ ...configForm, telefono_contacto: e.target.value })}
                      placeholder="+507 6000-0000"
                      style={{ width: '100%', padding: '10px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 6 }}>
                      Correo Electrónico (Email)
                    </label>
                    <input
                      type="email"
                      value={configForm.email_contacto || ''}
                      onChange={e => setConfigForm({ ...configForm, email_contacto: e.target.value })}
                      placeholder="info@empresa.com"
                      style={{ width: '100%', padding: '10px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 6 }}>
                      Dirección Física / Ciudad
                    </label>
                    <input
                      type="text"
                      value={configForm.direccion_empresa || ''}
                      onChange={e => setConfigForm({ ...configForm, direccion_empresa: e.target.value })}
                      placeholder="Ciudad de Panamá, Panamá"
                      style={{ width: '100%', padding: '10px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 6 }}>
                      Instagram
                    </label>
                    <input
                      type="text"
                      value={configForm.instagram_empresa || ''}
                      onChange={e => setConfigForm({ ...configForm, instagram_empresa: e.target.value })}
                      placeholder="@alquilatuparty"
                      style={{ width: '100%', padding: '10px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 6 }}>
                      Sitio Web / Link (Opcional)
                    </label>
                    <input
                      type="text"
                      value={configForm.sitio_web || ''}
                      onChange={e => setConfigForm({ ...configForm, sitio_web: e.target.value })}
                      placeholder="https://alquila-tu-party.alquilame.io"
                      style={{ width: '100%', padding: '10px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }}
                    />
                  </div>

                  <MetodosPagoEditor
                    metodos={configForm.metodos_pago}
                    onChange={(nuevosMetodos) => setConfigForm({ ...configForm, metodos_pago: nuevosMetodos })}
                    colorPrimario={configForm.color_primario}
                  />
                </div>
              </div>

              {/* Sección 4: Vista Previa en Vivo */}
              <div>
                <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.05rem', color: '#1a1a2e', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  👁️ Previsualización en Vivo de la Apariencia
                </h3>
                <div style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 12,
                  padding: '1.5rem',
                  display: 'flex',
                  gap: '1.5rem',
                  flexWrap: 'wrap',
                  alignItems: 'stretch'
                }}>
                  {/* Mockup Sidebar */}
                  <div style={{
                    width: '200px',
                    background: configForm.color_sidebar || '#1a1a2e',
                    borderRadius: 10,
                    padding: '16px 12px',
                    color: '#fff',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingBottom: '10px', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
                      {configForm.logo_url && (configForm.logo_url.startsWith('http') || configForm.logo_url.startsWith('data:')) ? (
                        <img src={configForm.logo_url} alt="Logo" style={{ maxHeight: 22, maxWidth: 22, objectFit: 'contain' }} />
                      ) : (
                        <span style={{ fontSize: '16px' }}>{configForm.logo_url || '🎉'}</span>
                      )}
                      <span style={{ fontWeight: 700, fontSize: '12px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {configForm.nombre_empresa || 'Alquila tu Party'}
                      </span>
                    </div>
                    <div style={{ background: 'rgba(255,255,255,0.15)', padding: '6px 10px', borderRadius: 6, fontSize: '11px', fontWeight: 600 }}>
                      📊 Resumen
                    </div>
                    <div style={{ padding: '6px 10px', borderRadius: 6, fontSize: '11px', color: '#94a3b8' }}>
                      📋 Reservas
                    </div>
                    <div style={{ padding: '6px 10px', borderRadius: 6, fontSize: '11px', color: '#94a3b8' }}>
                      🪑 Mobiliario
                    </div>
                  </div>

                  {/* Mockup Content Area */}
                  <div style={{ flex: 1, minWidth: '240px', background: '#fff', padding: '16px', borderRadius: 10, border: '1px solid #cbd5e1', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <h4 style={{ margin: 0, color: '#1a1a2e', fontSize: '14px' }}>
                        {configForm.nombre_empresa || 'Alquila tu Party'} · Demo
                      </h4>
                      <span style={{ background: (configForm.color_primario || '#4a6cf7') + '22', color: configForm.color_primario || '#4a6cf7', fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: 6 }}>
                        Vista Previa
                      </span>
                    </div>
                    <p style={{ margin: 0, color: '#64748b', fontSize: '12px' }}>
                      {configForm.eslogan || 'Alquiler de Mobiliario y Eventos'}
                    </p>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        style={{
                          padding: '6px 14px',
                          borderRadius: 6,
                          border: 'none',
                          background: configForm.color_primario || '#4a6cf7',
                          color: '#fff',
                          fontWeight: 700,
                          fontSize: 12
                        }}
                      >
                        Botón Principal
                      </button>
                      <button
                        type="button"
                        style={{
                          padding: '6px 14px',
                          borderRadius: 6,
                          border: `1px solid ${configForm.color_primario || '#4a6cf7'}`,
                          background: 'transparent',
                          color: configForm.color_primario || '#4a6cf7',
                          fontWeight: 600,
                          fontSize: 12
                        }}
                      >
                        Botón Secundario
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Sección: Mensaje de WhatsApp para Envío de Contrato */}
              <div style={{ background: '#fff', padding: '1.5rem', borderRadius: 12, border: '1px solid #e2e8f0', boxShadow: '0 2px 6px rgba(0,0,0,0.03)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#1a1a2e', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      💬 Mensaje de WhatsApp para Envío de Contrato
                    </h3>
                    <p style={{ margin: '4px 0 0 0', color: '#64748b', fontSize: 13 }}>
                      Aquí puedes modificar el texto que se abre automáticamente en WhatsApp al enviar el contrato de alquiler para confirmación.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setConfigForm(prev => ({ ...prev, mensaje_whatsapp_contrato: DEFAULT_WHATSAPP_CONTRATO }));
                      toast.success('Plantilla restaurada al valor predeterminado');
                    }}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 6,
                      border: '1px solid #cbd5e1',
                      background: '#f8fafc',
                      color: '#475569',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    ↺ Restaurar plantilla por defecto
                  </button>
                </div>

                {/* Etiquetas de variables dinámicas */}
                <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 8, padding: '10px 14px', marginBottom: 14 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#0369a1', marginBottom: 6 }}>
                    Variables dinámicas disponibles (haz clic en cualquiera para insertarla en el mensaje):
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {[
                      { tag: '{cliente}', desc: 'Nombre del cliente' },
                      { tag: '{empresa}', desc: 'Nombre de tu negocio' },
                      { tag: '{reserva}', desc: 'Código de reserva (#0021FA18)' },
                      { tag: '{enlace}', desc: 'Link del contrato para confirmar' },
                    ].map(v => (
                      <button
                        key={v.tag}
                        type="button"
                        onClick={() => {
                          const actual = configForm.mensaje_whatsapp_contrato !== undefined ? configForm.mensaje_whatsapp_contrato : DEFAULT_WHATSAPP_CONTRATO;
                          setConfigForm({ ...configForm, mensaje_whatsapp_contrato: `${actual} ${v.tag}` });
                          toast.success(`Variable ${v.tag} añadida al mensaje`);
                        }}
                        style={{
                          background: '#fff',
                          border: '1px solid #7dd3fc',
                          borderRadius: 6,
                          padding: '4px 9px',
                          fontSize: 11.5,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4
                        }}
                      >
                        <code style={{ color: '#0284c7', fontWeight: 800 }}>{v.tag}</code>
                        <span style={{ color: '#64748b', fontSize: 10.5 }}>({v.desc})</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Editor y Vista Previa */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem' }}>
                  <div>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 6 }}>
                      Editar Mensaje Predeterminado:
                    </label>
                    <textarea
                      rows={9}
                      value={configForm.mensaje_whatsapp_contrato !== undefined ? configForm.mensaje_whatsapp_contrato : DEFAULT_WHATSAPP_CONTRATO}
                      onChange={e => setConfigForm({ ...configForm, mensaje_whatsapp_contrato: e.target.value })}
                      placeholder="Escribe el mensaje..."
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        border: '1px solid #cbd5e1',
                        borderRadius: 8,
                        fontSize: 13,
                        lineHeight: 1.5,
                        fontFamily: 'inherit',
                        boxSizing: 'border-box'
                      }}
                    />
                    <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
                      💡 Nota: La variable <code>{'{enlace}'}</code> se convertirá en el enlace único de cada contrato para que el cliente presione "Confirmado".
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 6 }}>
                      Vista previa de cómo se verá en WhatsApp:
                    </label>
                    <div style={{
                      background: '#efeae2',
                      backgroundImage: 'radial-gradient(#d1d7db 1px, transparent 1px)',
                      backgroundSize: '16px 16px',
                      borderRadius: 10,
                      padding: '14px',
                      border: '1px solid #d1d7db',
                      minHeight: 200,
                      boxSizing: 'border-box'
                    }}>
                      <div style={{
                        background: '#ffffff',
                        borderRadius: '8px 8px 8px 2px',
                        padding: '10px 12px',
                        fontSize: 12.5,
                        lineHeight: 1.45,
                        color: '#111b21',
                        boxShadow: '0 1px 2px rgba(0,0,0,0.15)',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word'
                      }}>
                        {construirMensajeWhatsAppContrato(
                          { id: '0021fa18-fe09-4a71-9914-02ec5d66697e', nombre_cliente: 'Astrid Asyn' },
                          configForm.mensaje_whatsapp_contrato !== undefined ? configForm.mensaje_whatsapp_contrato : DEFAULT_WHATSAPP_CONTRATO
                        )}
                        <div style={{ textAlign: 'right', fontSize: 10, color: '#667781', marginTop: 6, display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 3 }}>
                          <span>8:51 p.m.</span>
                          <span style={{ color: '#53bdeb' }}>✓✓</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Sección: Configuración de la App Móvil de Despacho y Repartidores */}
              <div style={{ background: '#fff', padding: '1.5rem', borderRadius: 12, border: '1px solid #e2e8f0', boxShadow: '0 2px 6px rgba(0,0,0,0.03)' }}>
                <h3 style={{ margin: '0 0 6px 0', fontSize: '1.05rem', color: '#1a1a2e', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  📱 Opciones y Botones Rápidos para Repartidores en la App Móvil
                </h3>
                <p style={{ margin: '0 0 14px 0', color: '#64748b', fontSize: 13 }}>
                  Controla qué accesos rápidos tienen permitidos los repartidores al abrir sus reservas asignadas desde el celular o web:
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, background: '#f8fafc', padding: '12px', borderRadius: 10, border: '1px solid #e2e8f0', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={configForm.repartidor_permite_llamar !== false && configForm.repartidor_permite_llamar !== 'false'}
                      onChange={e => setConfigForm({ ...configForm, repartidor_permite_llamar: e.target.checked })}
                      style={{ width: 18, height: 18, marginTop: 2, cursor: 'pointer' }}
                    />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>📞 Botón de Llamar al Cliente</div>
                      <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>Permite al repartidor pulsar el botón de llamada telefónica directa.</div>
                    </div>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, background: '#f8fafc', padding: '12px', borderRadius: 10, border: '1px solid #e2e8f0', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={configForm.repartidor_permite_whatsapp !== false && configForm.repartidor_permite_whatsapp !== 'false'}
                      onChange={e => setConfigForm({ ...configForm, repartidor_permite_whatsapp: e.target.checked })}
                      style={{ width: 18, height: 18, marginTop: 2, cursor: 'pointer' }}
                    />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>💬 Botón de WhatsApp Directo</div>
                      <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>Permite al repartidor abrir el chat de WhatsApp con el cliente.</div>
                    </div>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, background: '#f8fafc', padding: '12px', borderRadius: 10, border: '1px solid #e2e8f0', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={configForm.repartidor_permite_maps !== false && configForm.repartidor_permite_maps !== 'false'}
                      onChange={e => setConfigForm({ ...configForm, repartidor_permite_maps: e.target.checked })}
                      style={{ width: 18, height: 18, marginTop: 2, cursor: 'pointer' }}
                    />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>📍 Botón de Google Maps / Waze</div>
                      <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>Permite al repartidor abrir el mapa con la ubicación del evento.</div>
                    </div>
                  </label>
                </div>
              </div>

              {/* Sección 5: Integración con Google Calendar */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '8px' }}>
                  <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#1a1a2e', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    📅 Integración y Agenda en Google Calendar
                  </h3>
                  <button
                    type="button"
                    onClick={() => setModalGoogleCreds(true)}
                    style={{ background: 'transparent', border: 'none', color: '#4a6cf7', fontSize: 13, cursor: 'pointer', fontWeight: 600, textDecoration: 'underline' }}
                  >
                    ⚙️ Configurar Credenciales de Google (Client ID / Secret)
                  </button>
                </div>

                <div style={{
                  background: googleStatus.connected ? '#f0fdf4' : '#f8fafc',
                  border: `1.5px solid ${googleStatus.connected ? '#86efac' : '#e2e8f0'}`,
                  borderRadius: 12,
                  padding: '1.5rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1.25rem',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.03)'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1.25rem' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px', flex: 1, minWidth: '280px' }}>
                      <div style={{
                        width: '52px',
                        height: '52px',
                        borderRadius: 12,
                        background: '#fff',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '28px',
                        flexShrink: 0
                      }}>
                        📅
                      </div>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 800, fontSize: '16px', color: '#1a1a2e' }}>
                            Google Calendar
                          </span>
                          <span style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '3px 10px',
                            borderRadius: 12,
                            background: googleStatus.connected ? '#dcfce7' : '#f1f5f9',
                            color: googleStatus.connected ? '#15803d' : '#64748b',
                            border: `1px solid ${googleStatus.connected ? '#bbf7d0' : '#cbd5e1'}`
                          }}>
                            {googleStatus.connected ? `🟢 Conectado: ${googleStatus.email || 'Cuenta de Google'}` : '⚪ No conectado'}
                          </span>
                        </div>
                        <p style={{ margin: '6px 0 0 0', fontSize: '13px', color: '#475569', lineHeight: 1.5 }}>
                          {googleStatus.connected
                            ? '¡Agenda sincronizada! Todas las reservas creadas, editadas o canceladas se reflejan directamente en tu Google Calendar con clientes, artículos y notas.'
                            : 'Conecta tu cuenta de Google para agendar automáticamente todas las reservas con sus fechas de inicio/fin, artículos, notas y datos de contacto.'}
                        </p>
                      </div>
                    </div>

                    {/* Botones de Acción */}
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                      {!googleStatus.connected ? (
                        <button
                          type="button"
                          onClick={handleConectarGoogle}
                          disabled={loadingGoogle}
                          style={{
                            padding: '10px 20px',
                            borderRadius: 8,
                            border: '1px solid #cbd5e1',
                            background: '#fff',
                            color: '#1a1a2e',
                            cursor: loadingGoogle ? 'not-allowed' : 'pointer',
                            fontWeight: 700,
                            fontSize: 13,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '10px',
                            boxShadow: '0 2px 8px rgba(0,0,0,0.07)'
                          }}
                        >
                          <svg width="18" height="18" viewBox="0 0 24 24">
                            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                          </svg>
                          {loadingGoogle ? 'Cargando enlace...' : 'Conectar con Google Calendar'}
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={handleSincronizarTodoGoogle}
                            disabled={syncingGoogle}
                            style={{
                              padding: '10px 18px',
                              borderRadius: 8,
                              border: 'none',
                              background: '#10b981',
                              color: '#fff',
                              cursor: syncingGoogle ? 'not-allowed' : 'pointer',
                              fontWeight: 700,
                              fontSize: 13,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              boxShadow: '0 2px 6px rgba(16,185,129,0.25)'
                            }}
                          >
                            {syncingGoogle ? '⏳ Sincronizando reservas...' : '🔄 Sincronizar Todas las Reservas'}
                          </button>
                          <button
                            type="button"
                            onClick={handleDesconectarGoogle}
                            disabled={loadingGoogle}
                            style={{
                              padding: '10px 14px',
                              borderRadius: 8,
                              border: '1px solid #fca5a5',
                              background: '#fef2f2',
                              color: '#b91c1c',
                              cursor: loadingGoogle ? 'not-allowed' : 'pointer',
                              fontWeight: 600,
                              fontSize: 13
                            }}
                          >
                            Desconectar
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Botón de Guardado al final */}
              <div style={{ display: 'flex', gap: '12px', borderTop: '1px solid #f0f0f0', paddingTop: '1.25rem' }}>
                <button
                  type="button"
                  onClick={handleGuardarConfiguracion}
                  disabled={guardandoConfig}
                  style={{
                    padding: '12px 24px',
                    borderRadius: 8,
                    border: 'none',
                    background: configForm.color_primario || '#4a6cf7',
                    color: '#fff',
                    cursor: guardandoConfig ? 'not-allowed' : 'pointer',
                    fontWeight: 700,
                    fontSize: 14,
                    boxShadow: '0 2px 8px rgba(0,0,0,0.15)'
                  }}
                >
                  {guardandoConfig ? 'Guardando...' : '💾 Guardar Toda la Configuración'}
                </button>
                <button
                  type="button"
                  onClick={handleRestaurarConfiguracion}
                  style={{ padding: '12px 18px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#f8fafc', color: '#475569', cursor: 'pointer', fontWeight: 600, fontSize: 14 }}
                >
                  Restablecer
                </button>
              </div>
            </form>
          </div>

          {/* ── Seguridad y Cambio de Contraseña de Usuarios ── */}
          <div style={{ background: '#fff', borderRadius: 12, padding: '1.75rem', boxShadow: '0 2px 8px rgba(0,0,0,0.07)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '1.25rem', borderBottom: '1px solid #f0f0f0', paddingBottom: '1rem' }}>
              <span style={{ fontSize: 24 }}>🔐</span>
              <div>
                <h2 style={{ margin: '0 0 4px 0', fontSize: '1.25rem', color: '#1a1a2e' }}>Seguridad y Cambio de Contraseña</h2>
                <p style={{ margin: 0, color: '#64748b', fontSize: 13 }}>
                  Actualiza tu contraseña de acceso o asigna una nueva contraseña a los usuarios del sistema.
                </p>
              </div>
            </div>

            <form onSubmit={handleCambiarPassword} style={{ maxWidth: 560, display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Selector de Usuario si es Admin */}
              {user?.rol === 'admin' && usuariosLista.length > 0 && (
                <div>
                  <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 6 }}>
                    Usuario a Modificar
                  </label>
                  <select
                    value={usuarioTargetId || user?.id || ''}
                    onChange={e => {
                      setUsuarioTargetId(e.target.value);
                      setPasswordForm({ passwordActual: '', nuevaPassword: '', confirmarPassword: '' });
                    }}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 8,
                      border: '1px solid #cbd5e1',
                      background: '#f8fafc',
                      fontSize: 14,
                      color: '#0f172a'
                    }}
                  >
                    <option value={user?.id}>Mi Cuenta: {user?.nombre} ({user?.email})</option>
                    {usuariosLista.filter(u => u.id !== user?.id).map(u => (
                      <option key={u.id} value={u.id}>
                        {u.nombre} ({u.email}) - Rol: {u.rol}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Contraseña actual (solo para su propia cuenta) */}
              {(!usuarioTargetId || usuarioTargetId === user?.id) && (
                <div>
                  <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 6 }}>
                    Contraseña Actual *
                  </label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={mostrarPwdActual ? 'text' : 'password'}
                      value={passwordForm.passwordActual}
                      onChange={e => setPasswordForm({ ...passwordForm, passwordActual: e.target.value })}
                      placeholder="Ingresa tu contraseña actual"
                      required
                      style={{
                        width: '100%',
                        padding: '10px 42px 10px 12px',
                        borderRadius: 8,
                        border: '1px solid #cbd5e1',
                        fontSize: 14,
                        boxSizing: 'border-box',
                        background: '#f8fafc'
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setMostrarPwdActual(v => !v)}
                      style={{
                        position: 'absolute',
                        right: 8,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        color: '#64748b',
                        cursor: 'pointer',
                        padding: 4
                      }}
                      title={mostrarPwdActual ? 'Ocultar' : 'Mostrar'}
                    >
                      {mostrarPwdActual ? '🙈' : '👁️'}
                    </button>
                  </div>
                </div>
              )}

              {/* Nueva Contraseña */}
              <div>
                <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 6 }}>
                  Nueva Contraseña * (mínimo 6 caracteres)
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={mostrarPwdNueva ? 'text' : 'password'}
                    value={passwordForm.nuevaPassword}
                    onChange={e => setPasswordForm({ ...passwordForm, nuevaPassword: e.target.value })}
                    placeholder="••••••••••••"
                    required
                    style={{
                      width: '100%',
                      padding: '10px 42px 10px 12px',
                      borderRadius: 8,
                      border: '1px solid #cbd5e1',
                      fontSize: 14,
                      boxSizing: 'border-box',
                      background: '#f8fafc'
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarPwdNueva(v => !v)}
                    style={{
                      position: 'absolute',
                      right: 8,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: '#64748b',
                      cursor: 'pointer',
                      padding: 4
                    }}
                    title={mostrarPwdNueva ? 'Ocultar' : 'Mostrar'}
                  >
                    {mostrarPwdNueva ? '🙈' : '👁️'}
                  </button>
                </div>
              </div>

              {/* Confirmar Nueva Contraseña */}
              <div>
                <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 6 }}>
                  Confirmar Nueva Contraseña *
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={mostrarPwdConfirmar ? 'text' : 'password'}
                    value={passwordForm.confirmarPassword}
                    onChange={e => setPasswordForm({ ...passwordForm, confirmarPassword: e.target.value })}
                    placeholder="••••••••••••"
                    required
                    style={{
                      width: '100%',
                      padding: '10px 42px 10px 12px',
                      borderRadius: 8,
                      border: '1px solid #cbd5e1',
                      fontSize: 14,
                      boxSizing: 'border-box',
                      background: '#f8fafc'
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarPwdConfirmar(v => !v)}
                    style={{
                      position: 'absolute',
                      right: 8,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: '#64748b',
                      cursor: 'pointer',
                      padding: 4
                    }}
                    title={mostrarPwdConfirmar ? 'Ocultar' : 'Mostrar'}
                  >
                    {mostrarPwdConfirmar ? '🙈' : '👁️'}
                  </button>
                </div>
              </div>

              <div>
                <button
                  type="submit"
                  disabled={cambiandoPassword}
                  style={{
                    padding: '10px 22px',
                    borderRadius: 8,
                    border: 'none',
                    background: configForm.color_primario || '#4a6cf7',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: 14,
                    cursor: cambiandoPassword ? 'not-allowed' : 'pointer',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8
                  }}
                >
                  {cambiandoPassword ? 'Actualizando...' : '🔑 Actualizar Contraseña'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══════════ MODAL EDITAR RESERVA ══════════ */}
      {reservaEditando && (
        <div style={{ position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh', background: 'rgba(26,26,46,0.7)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{ background: '#fff', borderRadius: 16, width: '90%', maxWidth: 700, maxHeight: '92vh', overflowY: 'auto', padding: isMobile ? '1.25rem 1rem' : '2rem', boxShadow: '0 10px 30px rgba(0,0,0,0.15)', position: 'relative', boxSizing: 'border-box' }}>
            <button type="button" onClick={cerrarEditarReserva} style={{ position: 'absolute', top: 16, right: 16, background: 'none', border: 'none', fontSize: 24, cursor: 'pointer', color: '#888' }}>×</button>
            <h3 style={{ marginTop: 0, marginBottom: '1.5rem', color: '#1a1a2e', fontSize: '1.4rem', borderBottom: '2px solid #f0f0f0', paddingBottom: '0.75rem' }}>
              Editar Reserva #{reservaEditando.id.slice(0, 8).toUpperCase()}
            </h3>
            <form onSubmit={guardarEdicionReserva}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1.25rem', marginBottom: '1.25rem' }}>
                <div><label style={{ display: 'block', fontWeight: 600, marginBottom: 6, fontSize: 13, color: '#444' }}>Motivo del Evento</label>
                  <input type="text" value={editAlias} onChange={e => setEditAlias(e.target.value)} style={{ width: '100%', padding: '10px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }} placeholder="Ej: Boda, 15 años, Baby Shower, Cumpleaños, Revelación" /></div>
                <div><label style={{ display: 'block', fontWeight: 600, marginBottom: 6, fontSize: 13, color: '#444' }}>Nombre del Cliente</label>
                  <input type="text" value={editNombre} onChange={e => setEditNombre(e.target.value)} style={{ width: '100%', padding: '10px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }} /></div>
                <div><label style={{ display: 'block', fontWeight: 600, marginBottom: 6, fontSize: 13, color: '#444' }}>Cédula</label>
                  <input type="text" value={editCedula} onChange={e => setEditCedula(e.target.value)} style={{ width: '100%', padding: '10px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }} placeholder="Ej: 8-888-8888" /></div>
                <div><label style={{ display: 'block', fontWeight: 600, marginBottom: 6, fontSize: 13, color: '#444' }}>Teléfono</label>
                  <input type="text" value={editTelefono} onChange={e => setEditTelefono(e.target.value)} style={{ width: '100%', padding: '10px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }} /></div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '1rem', marginBottom: '1.25rem' }}>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: 6, fontSize: 13, color: '#444' }}>Provincia *</label>
                  <select
                    value={editProvincia}
                    onChange={e => setEditProvincia(e.target.value)}
                    style={{ width: '100%', padding: '10px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, background: '#fff', fontWeight: 600, boxSizing: 'border-box', cursor: 'pointer' }}
                  >
                    <option value="Panamá">Panamá</option>
                    <option value="Panamá Oeste">Panamá Oeste</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: 6, fontSize: 13, color: '#444' }}>Dirección del Evento</label>
                  <input type="text" value={editDireccion} onChange={e => setEditDireccion(e.target.value)} style={{ width: '100%', padding: '10px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem', marginBottom: '1.25rem' }}>
                <div><label style={{ display: 'block', fontWeight: 600, marginBottom: 6, fontSize: 13, color: '#444' }}>Fecha Inicio *</label>
                  <input type="date" value={editFechaInicio} onChange={e => { const val = e.target.value; setEditFechaInicio(val); setItemsEditando(prev => recalcularTotal(prev, val, null)); }} style={{ width: '100%', padding: '10px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }} required /></div>
                <div><label style={{ display: 'block', fontWeight: 600, marginBottom: 6, fontSize: 13, color: '#444' }}>Fecha Fin *</label>
                  <input type="date" value={editFechaFin} onChange={e => { const val = e.target.value; setEditFechaFin(val); setItemsEditando(prev => recalcularTotal(prev, null, val)); }} style={{ width: '100%', padding: '10px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }} required /></div>
                <div><label style={{ display: 'block', fontWeight: 600, marginBottom: 6, fontSize: 13, color: '#444' }}>Estado</label>
                  <select 
                    value={editEstado} 
                    onChange={e => setEditEstado(e.target.value)} 
                    style={{ width: '100%', padding: '10px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, background: '#fff', color: '#333', fontWeight: 600, boxSizing: 'border-box' }}
                  >
                    <option value="pendiente">Pendiente</option>
                    <option value="confirmada">Confirmada</option>
                    <option value="activa">Activa</option>
                    <option value="completada">Completada</option>
                    <option value="cancelada">Cancelada</option>
                  </select>
                </div>
              </div>

              <div style={{ background: '#f8f9ff', borderRadius: 10, padding: '1.25rem', marginBottom: '1.25rem', border: '1px solid #eef2ff' }}>
                <h4 style={{ margin: '0 0 1rem 0', color: '#1a1a2e', fontSize: '1rem' }}>🪑 Artículos de la reserva</h4>
                {itemsEditando.length > 0 ? (
                  <div style={{ marginBottom: '1rem' }}>
                    {itemsEditando.map((item, idx) => {
                      const id = item.combo_id || item.mueble_id;
                      return (
                        <div key={idx} style={{ display: 'flex', flexDirection: 'column', padding: '8px 0', borderBottom: '1px solid #e8eaf6' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span style={{ flex: 1, fontWeight: 600, fontSize: 13, color: '#1a1a2e', minWidth: '150px' }}>
                              {item.combo_id ? `🎁 Combo: ${item.nombre}` : item.nombre}
                            </span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                              <span style={{ fontSize: 11, color: '#666' }}>Cant:</span>
                              <input type="number" min="1" value={item.cantidad} onChange={e => actualizarCantidadItem(idx, parseInt(e.target.value) || 1)} style={{ width: 55, padding: '4px 6px', border: '1px solid #ddd', borderRadius: 6, textAlign: 'center', fontSize: 13 }} />
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                              <span style={{ fontSize: 11, color: '#666' }}>Precio:</span>
                              <input 
                                type="number" 
                                step="0.01" 
                                min="0" 
                                value={item.precio_unitario !== null && item.precio_unitario !== undefined ? item.precio_unitario : ''} 
                                placeholder={item.combo_id ? (combos.find(c => c.id === item.combo_id)?.precio_dia || '0.00') : (muebles.find(m => m.id === item.mueble_id)?.precio_dia || '0.00')}
                                onChange={e => actualizarPrecioItem(idx, parseFloat(e.target.value) || 0)} 
                                style={{ width: 75, padding: '4px 6px', border: '1px solid #ddd', borderRadius: 6, textAlign: 'center', fontSize: 13 }} 
                              />
                              <span style={{ fontSize: 11, color: '#888' }}>
                                {item.combo_id || item.mueble_id ? '/día' : 'fijo'}
                              </span>
                            </div>
                            <span style={{ fontWeight: 600, fontSize: 13, color: '#1a1a2e', minWidth: 65, textAlign: 'right' }}>
                              ${parseFloat(item.subtotal || 0).toFixed(2)}
                            </span>
                            <button type="button" onClick={() => eliminarMuebleDeReserva(idx)} style={{ background: '#ef444422', color: '#ef4444', border: 'none', borderRadius: 6, padding: '4px 8px', cursor: 'pointer', fontSize: 13, fontWeight: 600 }} title="Eliminar artículo">🗑️</button>
                          </div>
                          {item.combo_id && (
                            <div style={{ paddingLeft: '20px', marginTop: '6px', fontSize: '12px', background: '#fafafa', borderRadius: '8px', padding: '10px', width: '90%', marginLeft: '20px', boxSizing: 'border-box' }}>
                              <strong style={{ display: 'block', marginBottom: '6px', color: '#555' }}>Componentes del Combo:</strong>
                              {(item.componentes || []).map((comp, cIdx) => (
                                <div key={cIdx} style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                                  <span style={{ flex: 1, color: '#444' }}>• {comp.nombre}</span>
                                  <label style={{ fontSize: '11px', color: '#666' }}>Cant/unidad:</label>
                                  <input 
                                    type="number" 
                                    min="0" 
                                    value={comp.cantidad} 
                                    onChange={e => editarComponenteCombo(idx, cIdx, 'cantidad', parseInt(e.target.value) || 0)} 
                                    style={{ width: '45px', padding: '2px 4px', border: '1px solid #ccc', borderRadius: '4px', textAlign: 'center', fontSize: '11px' }}
                                  />
                                  <button 
                                    type="button" 
                                    onClick={() => eliminarComponenteCombo(idx, cIdx)} 
                                    style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '0 4px', fontSize: '12px' }}
                                    title="Eliminar del combo"
                                  >
                                    ✕
                                  </button>
                                </div>
                              ))}
                              {/* Agregar componente nuevo al combo */}
                              <div style={{ display: 'flex', gap: '6px', marginTop: '8px', alignItems: 'center' }}>
                                <select 
                                  id={`select-new-comp-${idx}`}
                                  defaultValue=""
                                  style={{ padding: '4px', fontSize: '11px', border: '1px solid #ccc', borderRadius: '4px', flex: 1, height: '24px', background: '#fff' }}
                                >
                                  <option value="">+ Agregar artículo al combo...</option>
                                  {muebles.filter(m => m.activo).map(m => (
                                    <option key={m.id} value={m.id}>{m.nombre}</option>
                                  ))}
                                </select>
                                <button 
                                  type="button" 
                                  onClick={() => {
                                    const selectEl = document.getElementById(`select-new-comp-${idx}`);
                                    const mId = selectEl.value;
                                    if (mId) {
                                      const mueble = muebles.find(m => m.id === mId);
                                      if (mueble) {
                                        agregarComponenteCombo(idx, mueble);
                                        selectEl.value = "";
                                      }
                                    }
                                  }}
                                  style={{ background: '#22c55e', color: '#fff', border: 'none', borderRadius: '4px', padding: '2px 8px', cursor: 'pointer', fontSize: '11px', fontWeight: 600, height: '24px', display: 'flex', alignItems: 'center' }}
                                >
                                  Añadir
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : <p style={{ color: '#888', fontSize: 13, margin: '0 0 1rem 0' }}>No hay artículos en esta reserva.</p>}

                {/* Agregar artículo o servicio */}
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                  <div style={{ minWidth: 120 }}>
                    <label style={{ display: 'block', fontWeight: 600, marginBottom: 4, fontSize: 12, color: '#555' }}>Tipo</label>
                    <select value={tipoArticuloAgregar} onChange={e => { setTipoArticuloAgregar(e.target.value); setMuebleSeleccionado(''); }} style={{ width: '100%', padding: '8px', border: '1px solid #ddd', borderRadius: 8, fontSize: 13, background: '#fff', cursor: 'pointer' }}>
                      <option value="mueble">🪑 Mueble</option>
                      <option value="combo">🎁 Combo</option>
                      <option value="transporte">🚚 Transporte</option>
                      <option value="decoracion">✨ Decoración</option>
                      <option value="servicio">🔧 Otro Servicio</option>
                    </select>
                  </div>

                  {tipoArticuloAgregar === 'transporte' && (
                    <div style={{ flex: 2, minWidth: 160 }}>
                      <label style={{ display: 'block', fontWeight: 600, marginBottom: 4, fontSize: 12, color: '#555' }}>Costo Transporte ($)</label>
                      <input 
                        type="number" 
                        step="0.01" 
                        min="0" 
                        placeholder="0.00" 
                        value={costoTransporteAgregar} 
                        onChange={e => setCostoTransporteAgregar(e.target.value)} 
                        style={{ width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 13, boxSizing: 'border-box' }} 
                      />
                    </div>
                  )}

                  {tipoArticuloAgregar === 'decoracion' && (
                    <div style={{ flex: 2, minWidth: 160 }}>
                      <label style={{ display: 'block', fontWeight: 600, marginBottom: 4, fontSize: 12, color: '#555' }}>Costo Decoración ($)</label>
                      <input 
                        type="number" 
                        step="0.01" 
                        min="0" 
                        placeholder="0.00" 
                        value={costoDecoracionAgregar} 
                        onChange={e => setCostoDecoracionAgregar(e.target.value)} 
                        style={{ width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 13, boxSizing: 'border-box' }} 
                      />
                    </div>
                  )}

                  {tipoArticuloAgregar === 'servicio' && (
                    <>
                      <div style={{ flex: 2, minWidth: 140 }}>
                        <label style={{ display: 'block', fontWeight: 600, marginBottom: 4, fontSize: 12, color: '#555' }}>Nombre del servicio</label>
                        <input 
                          type="text" 
                          placeholder="Ej: Montaje, Limpieza" 
                          value={servicioNombreAgregar} 
                          onChange={e => setServicioNombreAgregar(e.target.value)} 
                          style={{ width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 13, boxSizing: 'border-box' }} 
                        />
                      </div>
                      <div style={{ width: 95 }}>
                        <label style={{ display: 'block', fontWeight: 600, marginBottom: 4, fontSize: 12, color: '#555' }}>Precio ($)</label>
                        <input 
                          type="number" 
                          step="0.01" 
                          min="0" 
                          placeholder="0.00" 
                          value={servicioPrecioAgregar} 
                          onChange={e => setServicioPrecioAgregar(e.target.value)} 
                          style={{ width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 13, boxSizing: 'border-box' }} 
                        />
                      </div>
                      <div style={{ width: 70 }}>
                        <label style={{ display: 'block', fontWeight: 600, marginBottom: 4, fontSize: 12, color: '#555' }}>Cantidad</label>
                        <input type="number" min="1" value={cantidadAgregar} onChange={e => setCantidadAgregar(parseInt(e.target.value) || 1)} style={{ width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 13, boxSizing: 'border-box' }} />
                      </div>
                    </>
                  )}

                  {(tipoArticuloAgregar === 'mueble' || tipoArticuloAgregar === 'combo') && (
                    <>
                      <div style={{ flex: 2, minWidth: 180 }}>
                        <label style={{ display: 'block', fontWeight: 600, marginBottom: 4, fontSize: 12, color: '#555' }}>Seleccionar artículo</label>
                        <select value={muebleSeleccionado} onChange={e => setMuebleSeleccionado(e.target.value)} style={{ width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 13, cursor: 'pointer', background: '#fff' }}>
                          <option value="">Seleccionar...</option>
                          {tipoArticuloAgregar === 'combo' 
                            ? combos.filter(c => c.activo).map(c => <option key={c.id} value={c.id}>🎁 {c.nombre} — ${c.precio_dia}</option>)
                            : muebles.filter(m => m.activo).map(m => <option key={m.id} value={m.id}>🪑 {m.nombre} — ${m.precio_dia}</option>)
                          }
                        </select>
                      </div>
                      <div style={{ width: 80 }}>
                        <label style={{ display: 'block', fontWeight: 600, marginBottom: 4, fontSize: 12, color: '#555' }}>Cantidad</label>
                        <input type="number" min="1" value={cantidadAgregar} onChange={e => setCantidadAgregar(parseInt(e.target.value) || 1)} style={{ width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 13, boxSizing: 'border-box' }} />
                      </div>
                    </>
                  )}

                  <button type="button" onClick={agregarMuebleAReserva} style={{ padding: '8px 16px', background: '#22c55e', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600, fontSize: 13 }}>+ Agregar</button>
                </div>
              </div>

              {/* Servicios Especiales: Transporte & Decoración */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
                {/* Transporte */}
                <div style={{ background: '#f8fafc', border: editRequiereTransporte ? '1.5px solid #3b82f6' : '1px solid #e2e8f0', borderRadius: 10, padding: '1rem', transition: 'all 0.2s' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600, fontSize: 13, color: '#1e293b' }}>
                      <input 
                        type="checkbox" 
                        checked={editRequiereTransporte} 
                        onChange={e => {
                          const checked = e.target.checked;
                          setEditRequiereTransporte(checked);
                          recalcularTotal(itemsEditando, null, null, checked, editCostoTransporte, editRequiereDecoracion, editCostoDecoracion);
                        }}
                        style={{ width: 17, height: 17, cursor: 'pointer', accentColor: '#2563eb' }}
                      />
                      <span>Transporte</span>
                    </label>
                    {editRequiereTransporte && (
                      <span style={{ fontSize: 11, background: '#eff6ff', color: '#1d4ed8', padding: '2px 8px', borderRadius: 12, fontWeight: 600 }}>
                        Activo
                      </span>
                    )}
                  </div>
                  {editRequiereTransporte && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 }}>
                      <label style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Costo ($):</label>
                      <input 
                        type="number" 
                        step="0.01" 
                        min="0" 
                        placeholder="0.00" 
                        value={editCostoTransporte} 
                        onChange={e => {
                          const val = e.target.value;
                          setEditCostoTransporte(val);
                          recalcularTotal(itemsEditando, null, null, editRequiereTransporte, val, editRequiereDecoracion, editCostoDecoracion);
                        }}
                        style={{ flex: 1, padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 13, boxSizing: 'border-box' }}
                      />
                    </div>
                  )}
                </div>

                {/* Decoración */}
                <div style={{ background: '#f8fafc', border: editRequiereDecoracion ? '1.5px solid #8b5cf6' : '1px solid #e2e8f0', borderRadius: 10, padding: '1rem', transition: 'all 0.2s' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600, fontSize: 13, color: '#1e293b' }}>
                      <input 
                        type="checkbox" 
                        checked={editRequiereDecoracion} 
                        onChange={e => {
                          const checked = e.target.checked;
                          setEditRequiereDecoracion(checked);
                          recalcularTotal(itemsEditando, null, null, editRequiereTransporte, editCostoTransporte, checked, editCostoDecoracion);
                        }}
                        style={{ width: 17, height: 17, cursor: 'pointer', accentColor: '#8b5cf6' }}
                      />
                      <span>Decoración</span>
                    </label>
                    {editRequiereDecoracion && (
                      <span style={{ fontSize: 11, background: '#f5f3ff', color: '#6d28d9', padding: '2px 8px', borderRadius: 12, fontWeight: 600 }}>
                        Activo
                      </span>
                    )}
                  </div>
                  {editRequiereDecoracion && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 }}>
                      <label style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Costo ($):</label>
                      <input 
                        type="number" 
                        step="0.01" 
                        min="0" 
                        placeholder="0.00" 
                        value={editCostoDecoracion} 
                        onChange={e => {
                          const val = e.target.value;
                          setEditCostoDecoracion(val);
                          recalcularTotal(itemsEditando, null, null, editRequiereTransporte, editCostoTransporte, editRequiereDecoracion, val);
                        }}
                        style={{ flex: 1, padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 13, boxSizing: 'border-box' }}
                      />
                    </div>
                  )}
                </div>
              </div>

              <div style={{ marginBottom: '1.25rem' }}>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: 6, fontSize: 13, color: '#444' }}>Monto Total ($)</label>
                <input type="number" step="0.01" min="0" value={editTotal} onChange={e => setEditTotal(e.target.value)} style={{ width: '100%', padding: '10px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }} />
              </div>
              <div style={{ marginBottom: '1.5rem' }}>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: 6, fontSize: 13, color: '#444' }}>Notas Adicionales</label>
                <textarea rows="2" value={editNotas} onChange={e => setEditNotas(e.target.value)} style={{ width: '100%', padding: '10px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, fontFamily: 'inherit', resize: 'vertical', boxSizing: 'border-box' }} />
              </div>
              <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end' }}>
                <button type="button" onClick={cerrarEditarReserva} style={{ padding: '10px 20px', background: '#e2e8f0', color: '#475569', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600, fontSize: 14 }}>Cancelar</button>
                <button type="submit" disabled={loadingEdit} style={{ padding: '10px 20px', background: loadingEdit ? '#a5b4fc' : '#4a6cf7', color: '#fff', border: 'none', borderRadius: 8, cursor: loadingEdit ? 'not-allowed' : 'pointer', fontWeight: 600, fontSize: 14 }}>
                  {loadingEdit ? 'Guardando...' : 'Guardar Cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══════════ MODAL PAGOS ══════════ */}
      {modalPagos && (
        <div style={{ position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh', background: 'rgba(26,26,46,0.7)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{ background: '#fff', borderRadius: 16, width: '90%', maxWidth: 560, maxHeight: '90vh', overflowY: 'auto', padding: isMobile ? '1.25rem 1rem' : '2rem', boxShadow: '0 10px 30px rgba(0,0,0,0.15)', position: 'relative', boxSizing: 'border-box' }}>
            <button onClick={() => setModalPagos(null)} style={{ position: 'absolute', top: 16, right: 16, background: 'none', border: 'none', fontSize: 24, cursor: 'pointer', color: '#888' }}>×</button>
            <h3 style={{ marginTop: 0, marginBottom: 4, color: '#1a1a2e' }}>💳 Pagos — #{modalPagos.id.slice(0,8).toUpperCase()}</h3>
            <p style={{ color: '#888', fontSize: 13, margin: '0 0 1.5rem 0' }}>{modalPagos.nombre_cliente}</p>

            {/* Resumen de saldo */}
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr 1fr', gap: 12, marginBottom: '1rem' }}>
              {[
                { label: 'Total reserva', value: `$${parseFloat(modalPagos.total).toFixed(2)}`, color: '#1a1a2e' },
                { label: 'Total pagado', value: `$${totalPagado.toFixed(2)}`, color: '#22c55e' },
                { label: 'Saldo pendiente', value: `$${Math.max(0, saldoPendiente).toFixed(2)}`, color: saldoPendiente > 0 ? '#ef4444' : '#22c55e' },
              ].map(s => (
                <div key={s.label} style={{ background: '#f8f9ff', borderRadius: 10, padding: '12px 16px', textAlign: 'center' }}>
                  <div style={{ fontSize: 18, fontWeight: 700, color: s.color }}>{s.value}</div>
                  <div style={{ fontSize: 11, color: '#888', marginTop: 2 }}>{s.label}</div>
                </div>
              ))}
            </div>

            {/* Botón directo de Liquidación / Pagado si hay saldo pendiente */}
            {saldoPendiente > 0 ? (
              <div style={{ marginBottom: '1.5rem', background: '#ecfdf5', border: '1.5px solid #10b981', borderRadius: 12, padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <div style={{ fontWeight: 700, color: '#065f46', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span>💵 Saldo adeudado:</span>
                    <span style={{ fontSize: 16, color: '#047857' }}>${saldoPendiente.toFixed(2)}</span>
                  </div>
                  <div style={{ fontSize: 11.5, color: '#047857', marginTop: 2 }}>Completa el saldo adeudado con un solo clic</div>
                </div>
                <button
                  type="button"
                  onClick={pagarSaldoCompleto}
                  disabled={loadingPago}
                  style={{
                    background: loadingPago ? '#a7f3d0' : '#10b981',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 8,
                    padding: '9px 16px',
                    fontWeight: 700,
                    fontSize: 13.5,
                    cursor: loadingPago ? 'not-allowed' : 'pointer',
                    boxShadow: '0 3px 8px rgba(16,185,129,0.3)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    whiteSpace: 'nowrap'
                  }}
                  title="Completar todo el saldo adeudado"
                >
                  {loadingPago ? 'Procesando...' : `✓ Pagado ($${saldoPendiente.toFixed(2)})`}
                </button>
              </div>
            ) : (
              <div style={{ marginBottom: '1.5rem', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 8, color: '#16a34a', fontSize: 12.5, fontWeight: 600 }}>
                <span>✓ Reserva completamente pagada (saldo pendiente $0.00).</span>
              </div>
            )}

            {/* Historial de pagos */}
            <h4 style={{ margin: '0 0 10px 0', fontSize: 14, color: '#555' }}>Historial</h4>
            {pagosReserva.length > 0 ? (
              <div style={{ marginBottom: '1.5rem' }}>
                {pagosReserva.map(p => (
                  <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderBottom: '1px solid #f0f0f0' }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 14, color: '#22c55e' }}>+${parseFloat(p.monto).toFixed(2)}</div>
                      <div style={{ fontSize: 12, color: '#888', textTransform: 'capitalize' }}>{p.metodo} · {formatFecha(p.creado_en)}</div>
                      {p.notes && <div style={{ fontSize: 12, color: '#aaa', fontStyle: 'italic' }}>{p.notes}</div>}
                    </div>
                    <button onClick={() => eliminarPago(p.id)} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 16 }} title="Eliminar pago">🗑️</button>
                  </div>
                ))}
              </div>
            ) : <p style={{ color: '#aaa', fontSize: 13, margin: '0 0 1.5rem 0' }}>Sin pagos registrados.</p>}

            {/* Registrar nuevo pago */}
            <div style={{ background: '#f8f9ff', borderRadius: 10, padding: '1rem', border: '1px solid #eef2ff' }}>
              <h4 style={{ margin: '0 0 12px 0', fontSize: 14, color: '#1a1a2e' }}>Registrar pago / abono</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, marginBottom: 10 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: '#555', display: 'block', marginBottom: 4 }}>Fecha de pago *</label>
                  <input
                    type="date"
                    value={nuevoPagoFecha}
                    onChange={e => setNuevoPagoFecha(e.target.value)}
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 13.5, background: '#fff', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <label style={{ fontSize: 12, fontWeight: 600, color: '#555' }}>Monto ($) *</label>
                    {saldoPendiente > 0 && (
                      <button
                        type="button"
                        onClick={() => setNuevoPagoMonto(saldoPendiente.toFixed(2))}
                        style={{ background: 'none', border: 'none', color: '#4a6cf7', fontSize: 11, cursor: 'pointer', textDecoration: 'underline', padding: 0 }}
                        title="Rellenar con saldo adeudado"
                      >
                        Auto-llenar (${saldoPendiente.toFixed(2)})
                      </button>
                    )}
                  </div>
                  <input type="number" step="0.01" min="0.01" value={nuevoPagoMonto} onChange={e => setNuevoPagoMonto(e.target.value)} placeholder="0.00" style={{ width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 13.5, boxSizing: 'border-box' }} />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: '#555', display: 'block', marginBottom: 4 }}>Método</label>
                  <select value={nuevoPagoMetodo} onChange={e => setNuevoPagoMetodo(e.target.value)} style={{ width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 13.5, background: '#fff', cursor: 'pointer' }}>
                    {(() => {
                      const base = ['efectivo', 'transferencia', 'tarjeta', 'yappy', 'otro'];
                      const configMetodos = normalizarMetodosPago(config?.metodos_pago).map(m => m.nombre?.trim()).filter(Boolean);
                      const opciones = Array.from(new Set([...configMetodos, ...base]));
                      return opciones.map(m => <option key={m} value={m}>{m}</option>);
                    })()}
                  </select>
                </div>
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={{ fontSize: 12, fontWeight: 600, color: '#555', display: 'block', marginBottom: 4 }}>Nota (opcional)</label>
                <input type="text" value={nuevoPagoNotas} onChange={e => setNuevoPagoNotas(e.target.value)} placeholder="Ej. Abono inicial, pago final..." style={{ width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }} />
              </div>
              <button onClick={registrarPago} disabled={loadingPago} style={{ width: '100%', padding: '10px', background: loadingPago ? '#a5b4fc' : '#4a6cf7', color: '#fff', border: 'none', borderRadius: 8, cursor: loadingPago ? 'not-allowed' : 'pointer', fontWeight: 600, fontSize: 13.5 }}>
                {loadingPago ? 'Registrando...' : '✓ Registrar abono/pago'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════ MODAL CONTRATO Y CONFIRMACIÓN DEL CLIENTE ══════════ */}
      {modalContrato && (
        <div style={{ position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh', background: 'rgba(26,26,46,0.7)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{ background: '#fff', borderRadius: 16, width: '92%', maxWidth: 520, maxHeight: '92vh', overflowY: 'auto', padding: isMobile ? '1.25rem 1rem' : '1.75rem', boxShadow: '0 10px 30px rgba(0,0,0,0.18)', position: 'relative', boxSizing: 'border-box' }}>
            <button onClick={() => setModalContrato(null)} style={{ position: 'absolute', top: 16, right: 16, background: 'none', border: 'none', fontSize: 24, cursor: 'pointer', color: '#888' }}>×</button>
            <h3 style={{ marginTop: 0, marginBottom: 4, color: '#1a1a2e' }}>📄 Contrato y Confirmación del Cliente</h3>
            <p style={{ color: '#888', fontSize: 13, margin: '0 0 1rem 0' }}>
              Reserva #{modalContrato.id.slice(0, 8).toUpperCase()} · {modalContrato.nombre_cliente}
            </p>

            {/* Banner de Estado de Confirmación en el Contrato (Rojo / Verde) */}
            <div style={{
              background: modalContrato.contrato_confirmado ? '#f0fdf4' : '#fef2f2',
              border: `2px solid ${modalContrato.contrato_confirmado ? '#16a34a' : '#ef4444'}`,
              borderRadius: 12,
              padding: '12px 14px',
              marginBottom: '1.1rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  background: modalContrato.contrato_confirmado ? '#16a34a' : '#ef4444',
                  color: '#fff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 800,
                  fontSize: 16,
                  flexShrink: 0
                }}>
                  {modalContrato.contrato_confirmado ? '✓' : '!'}
                </span>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 13.5, color: modalContrato.contrato_confirmado ? '#15803d' : '#b91c1c' }}>
                    {modalContrato.contrato_confirmado ? 'CONFIRMADO POR EL CLIENTE (VERDE)' : 'PENDIENTE DE CONFIRMAR (ROJO)'}
                  </div>
                  <div style={{ fontSize: 11.5, color: modalContrato.contrato_confirmado ? '#166534' : '#991b1b', marginTop: 2 }}>
                    {modalContrato.contrato_confirmado
                      ? (modalContrato.contrato_confirmado_en
                          ? `Confirmado el ${new Date(modalContrato.contrato_confirmado_en).toLocaleString('es-ES')}`
                          : 'El cliente presionó el botón "Confirmado" en su contrato.')
                      : 'Envía el enlace del contrato al cliente para que lo revise y presione el botón "Confirmado" al final.'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => cambiarConfirmacionContrato(modalContrato, !modalContrato.contrato_confirmado)}
                style={{
                  padding: '6px 10px',
                  borderRadius: 8,
                  border: `1px solid ${modalContrato.contrato_confirmado ? '#fca5a5' : '#86efac'}`,
                  background: '#fff',
                  color: modalContrato.contrato_confirmado ? '#dc2626' : '#16a34a',
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                {modalContrato.contrato_confirmado ? 'Cambiar a Pendiente' : '✓ Marcar Confirmado'}
              </button>
            </div>

            <div style={{ background: '#f8f9ff', borderRadius: 10, padding: '0.85rem 1rem', marginBottom: '1rem', fontSize: 13.5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span style={{ color: '#555' }}>Total reserva:</span>
                <strong>${parseFloat(modalContrato.total).toFixed(2)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#555' }}>Pagos registrados:</span>
                <strong style={{ color: '#22c55e' }}>-${pagosParaContrato.reduce((s, p) => s + parseFloat(p.monto), 0).toFixed(2)}</strong>
              </div>
            </div>

            <div style={{ marginBottom: '1.1rem' }}>
              <label style={{ fontSize: 13, fontWeight: 600, color: '#444', display: 'block', marginBottom: 6 }}>
                Abono adicional en este contrato ($) <span style={{ color: '#888', fontWeight: 400 }}>(opcional)</span>
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={contratoAbono}
                onChange={e => setContratoAbono(e.target.value)}
                placeholder="0.00"
                style={{ width: '100%', padding: '9px 12px', border: '1px solid #ddd', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }}
              />
              <p style={{ fontSize: 11.5, color: '#888', margin: '4px 0 0 0' }}>Si el cliente va a pagar un abono hoy, ingrésalo aquí para que aparezca reflejado en el contrato.</p>
            </div>

            {/* Sección de Envío del Contrato Digital con Botón "Confirmado" */}
            <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 12, padding: '12px', marginBottom: '1.1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: 12.5, fontWeight: 800, color: '#0369a1' }}>
                  📲 Enviar Contrato Digital al Cliente (con botón "Confirmado" al final)
                </span>
                <button
                  type="button"
                  onClick={() => setMostrarEditorWA(!mostrarEditorWA)}
                  style={{
                    border: '1px solid #7dd3fc',
                    background: mostrarEditorWA ? '#0284c7' : '#fff',
                    color: mostrarEditorWA ? '#fff' : '#0369a1',
                    borderRadius: 6,
                    padding: '3px 8px',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  {mostrarEditorWA ? 'Ocultar editor 💬' : '✏️ Personalizar mensaje'}
                </button>
              </div>

              {mostrarEditorWA && (
                <div style={{ marginBottom: 10, background: '#fff', border: '1px solid #cbd5e1', borderRadius: 8, padding: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <label style={{ fontSize: 11, fontWeight: 700, color: '#475569' }}>
                      Mensaje de WhatsApp para esta reserva:
                    </label>
                    <button
                      type="button"
                      onClick={() => setMensajeWAPersonalizado(construirMensajeWhatsAppContrato(modalContrato))}
                      style={{ border: 'none', background: 'transparent', color: '#0284c7', fontSize: 11, cursor: 'pointer', textDecoration: 'underline' }}
                    >
                      Restablecer predeterminado
                    </button>
                  </div>
                  <textarea
                    rows={5}
                    value={mensajeWAPersonalizado}
                    onChange={e => setMensajeWAPersonalizado(e.target.value)}
                    style={{
                      width: '100%',
                      fontFamily: 'inherit',
                      fontSize: 12,
                      padding: 8,
                      borderRadius: 6,
                      border: '1px solid #cbd5e1',
                      boxSizing: 'border-box',
                      resize: 'vertical'
                    }}
                  />
                  <div style={{ fontSize: 10.5, color: '#64748b', marginTop: 3 }}>
                    💡 Puedes editar el texto puntual para este cliente o cambiar la plantilla general en la pestaña <strong>Configuración</strong>.
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                <input
                  type="text"
                  readOnly
                  value={obtenerUrlContratoPublico(modalContrato.id)}
                  onClick={e => e.target.select()}
                  style={{ flex: 1, padding: '7px 10px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', fontSize: 12, color: '#334155' }}
                />
                <button
                  type="button"
                  onClick={() => copiarEnlaceContrato(modalContrato)}
                  style={{ padding: '7px 12px', background: '#0284c7', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 700, fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap' }}
                >
                  📋 Copiar Link
                </button>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => enviarContratoPorWhatsApp(modalContrato, mensajeWAPersonalizado)}
                  style={{ flex: 2, padding: '10px 12px', background: '#16a34a', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 700, fontSize: 13, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                >
                  💬 Enviar Contrato por WhatsApp
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await guardarAbonoExtraContrato(modalContrato);
                    window.open(obtenerUrlContratoPublico(modalContrato.id), '_blank', 'noopener,noreferrer');
                  }}
                  style={{ flex: 1, padding: '10px 12px', background: '#fff', color: '#0369a1', border: '1px solid #7dd3fc', borderRadius: 8, cursor: 'pointer', fontWeight: 700, fontSize: 12.5, whiteSpace: 'nowrap' }}
                >
                  🔗 Ver Contrato
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 10 }}>
                <button onClick={() => setModalContrato(null)} style={{ flex: 1, padding: '10px', background: '#e2e8f0', color: '#475569', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600 }}>Cerrar</button>
                <button
                  onClick={async () => {
                    await guardarAbonoExtraContrato(modalContrato);
                    generarContratoPDF(modalContrato, modalContrato.items || [], pagosParaContrato, terminos, contratoAbono, combos, config);
                    setModalContrato(null);
                  }}
                  style={{ flex: 2, padding: '10px', background: '#f59e0b', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600, fontSize: 14 }}
                >
                  📄 Imprimir Contrato PDF
                </button>
              </div>
              <button
                onClick={() => {
                  generarHojaEntregaPDF(modalContrato, modalContrato.items || [], combos, config, terminos);
                  setModalContrato(null);
                }}
                style={{ width: '100%', padding: '11px', background: '#8b5cf6', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600, fontSize: 14 }}
              >
                🚚 Imprimir Hoja de Entrega (Checklist sin precios)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════ MODAL CREDENCIALES GOOGLE CALENDAR ══════════ */}
      {modalGoogleCreds && (
        <div style={{ position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh', background: 'rgba(26,26,46,0.7)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{ background: '#fff', borderRadius: 16, width: '90%', maxWidth: 580, maxHeight: '90vh', overflowY: 'auto', padding: '2rem', boxShadow: '0 10px 30px rgba(0,0,0,0.15)', position: 'relative', boxSizing: 'border-box' }}>
            <button onClick={() => setModalGoogleCreds(false)} style={{ position: 'absolute', top: 20, right: 20, background: 'none', border: 'none', fontSize: 24, cursor: 'pointer', color: '#888' }}>×</button>
            <h3 style={{ marginTop: 0, marginBottom: '0.75rem', color: '#1a1a2e', fontSize: '1.3rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
              ⚙️ Credenciales de Google Cloud OAuth
            </h3>
            <p style={{ fontSize: 13, color: '#64748b', margin: '0 0 1.25rem 0', lineHeight: 1.5 }}>
              Para conectar tu Google Calendar necesitas las credenciales de un proyecto en <strong>Google Cloud Console</strong> con la API de Google Calendar habilitada.
            </p>

            <form onSubmit={handleGuardarCredencialesGoogle} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div>
                <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 6 }}>
                  Google Client ID *
                </label>
                <input
                  type="text"
                  value={googleCredsForm.clientId}
                  onChange={e => setGoogleCredsForm({ ...googleCredsForm, clientId: e.target.value })}
                  placeholder="Ej: 1234567890-abc123xyz.apps.googleusercontent.com"
                  style={{ width: '100%', padding: '10px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 13, boxSizing: 'border-box' }}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 600, fontSize: 13, color: '#334155', marginBottom: 6 }}>
                  Google Client Secret *
                </label>
                <input
                  type="password"
                  value={googleCredsForm.clientSecret}
                  onChange={e => setGoogleCredsForm({ ...googleCredsForm, clientSecret: e.target.value })}
                  placeholder="GOCSPX-..."
                  style={{ width: '100%', padding: '10px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 13, boxSizing: 'border-box' }}
                  required
                />
              </div>

              <div style={{ background: '#f8fafc', padding: '12px', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12, color: '#475569', lineHeight: 1.5 }}>
                <strong style={{ color: '#1e293b' }}>📌 URI de Redirección Autorizado a registrar en Google Cloud:</strong>
                <div style={{ background: '#e2e8f0', padding: '6px 10px', borderRadius: 6, fontFamily: 'monospace', fontSize: 12, marginTop: 6, color: '#0f172a', wordBreak: 'break-all' }}>
                  {window.location.origin.includes('localhost')
                    ? 'http://localhost:4000/api/google-calendar/callback'
                    : `${window.location.origin}/api/google-calendar/callback`}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 10, marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setModalGoogleCreds(false)}
                  style={{ flex: 1, padding: '11px', background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', borderRadius: 8, cursor: 'pointer', fontWeight: 600 }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  style={{ flex: 2, padding: '11px', background: '#4a6cf7', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 700, fontSize: 14 }}
                >
                  Guardar Credenciales
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
