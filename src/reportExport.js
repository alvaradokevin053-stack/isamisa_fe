// Reportes listos para enviar por correo: PDF con resumen ejecutivo (tarjetas de indicadores, lectura y alertas),
// gráficos y tablas; imagen del resumen para pegar en el cuerpo del correo; y envío (compartir o correo nuevo).
//
// Un reporte es: { title, filename, subtitle, issued, cards, reading, alerts, charts, tables }
//   cards:  [{ label, value, foot, tone, meter: { value, target, min } }]
//   alerts: [{ tone, level, title, detail }]
//   charts: [{ title, subtitle, image, half }]  (imagen PNG en data URL; half: va de a dos, lado a lado)
//   tables: [{ title, head, body }]
// tone: good | warning | serious | critical | info | over | brand

const LOGO = '/grupo-isamisa-logo.png';
const TONES = {
  good: { bar: [10, 172, 35], text: [0, 108, 16], soft: [234, 247, 237] },
  warning: { bar: [251, 179, 21], text: [133, 89, 0], soft: [255, 246, 222] },
  serious: { bar: [241, 138, 89], text: [176, 70, 22], soft: [253, 238, 230] },
  critical: { bar: [220, 60, 61], text: [180, 35, 24], soft: [253, 236, 236] },
  info: { bar: [100, 116, 139], text: [61, 75, 92], soft: [241, 244, 248] },
  over: { bar: [79, 156, 240], text: [23, 87, 172], soft: [234, 243, 253] },
  brand: { bar: [31, 78, 140], text: [23, 38, 58], soft: [235, 241, 248] },
};
const NAVY = [11, 46, 77];
const INK = [23, 38, 58];
const MUTED = [84, 100, 120];
const LINE = [227, 233, 240];
const tone = name => TONES[name] || TONES.brand;
const NUMBER_CELL = /^(?:[-−+]?\s*(?:S\/\s*|US\$\s*|(?:PEN|USD|EUR)\s+)?[-−+]?[\d,]+(?:\.\d+)?\s*%?|—|-|)$/;
const css = rgb => `rgb(${rgb.join(',')})`;

const stampFormat = new Intl.DateTimeFormat('es-PE', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Lima' });
export const issuedText = date => stampFormat.format(date);

// Las fuentes estándar del PDF solo cubren WinAnsi: se reemplazan los signos que no incluye.
const pdfText = value => String(value ?? '').replaceAll('\u2212', '-').replaceAll('\u2265', '>=').replaceAll('\u2264', '<=')
  .replaceAll('\u2026', '...').replaceAll('\u2192', '->').replaceAll('\u00a0', ' ').replaceAll('\u202f', ' ');

let logoPromise = null;
function logoDataUrl() {
  logoPromise ||= fetch(LOGO).then(response => {
    if (!response.ok) throw new Error('logo');
    return response.blob();
  }).then(blob => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  })).catch(() => null);
  return logoPromise;
}

const loadImage = src => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = reject;
  image.src = src;
});

export function downloadBlob(blob, name) {
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

// Nombre de archivo sin tildes ni espacios: «ISAMISA_Dashboard_360_2026-12-21.pdf».
export function fileName(base, extension, date = new Date()) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(date);
  const clean = String(base).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '_').replace(/_+/g, '_');
  return `${clean}_${day}.${extension}`;
}

// ---------- PDF ----------

export async function buildReportPdf(report) {
  const [{ jsPDF }, { autoTable }, logo] = await Promise.all([import('jspdf'), import('jspdf-autotable'), logoDataUrl()]);
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  const W = pdf.internal.pageSize.getWidth();
  const H = pdf.internal.pageSize.getHeight();
  const M = 13;
  const CW = W - 2 * M;
  const TOP = 29;
  const BOTTOM = H - 16;
  let y = TOP;

  const font = (size, bold = false, color = INK) => {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal');
    pdf.setFontSize(size);
    pdf.setTextColor(...color);
  };
  const write = (value, x, top, options) => pdf.text(pdfText(value), x, top, options);
  const fitSize = (value, width, size, min) => {
    let current = size;
    pdf.setFontSize(current);
    while (current > min && pdf.getTextWidth(pdfText(value)) > width) { current -= 0.5; pdf.setFontSize(current); }
    return current;
  };
  const clip = (value, width) => {
    let text = pdfText(value);
    if (pdf.getTextWidth(text) <= width) return text;
    while (text.length > 1 && pdf.getTextWidth(`${text}...`) > width) text = text.slice(0, -1);
    return `${text.trimEnd()}...`;
  };
  const newPage = () => { pdf.addPage(); y = TOP; };
  const ensure = height => { if (y + height > BOTTOM) newPage(); };
  const section = title => {
    ensure(14);
    font(11.5, true, NAVY);
    write(title, M, y + 4);
    y += 8;
  };

  // Portada: título y alcance.
  font(17, true, NAVY);
  write(report.title, M, y + 4);
  font(9.5, false, MUTED);
  const subtitle = pdf.splitTextToSize(pdfText(report.subtitle || ''), CW);
  pdf.text(subtitle, M, y + 10.5);
  y += 10.5 + subtitle.length * 4.2 + 3;

  // Tarjetas de indicadores: 4 por fila.
  const cards = report.cards || [];
  if (cards.length) {
    const columns = 4;
    const gap = 4.5;
    const cardWidth = (CW - gap * (columns - 1)) / columns;
    const cardHeight = 27;
    cards.forEach((card, index) => {
      const x = M + (index % columns) * (cardWidth + gap);
      const top = y + Math.floor(index / columns) * (cardHeight + gap);
      const colors = tone(card.tone);
      pdf.setDrawColor(...LINE);
      pdf.setLineWidth(0.3);
      pdf.setFillColor(255, 255, 255);
      pdf.roundedRect(x, top, cardWidth, cardHeight, 2.2, 2.2, 'FD');
      pdf.setFillColor(...colors.bar);
      pdf.rect(x + 0.15, top + 2.2, 1.5, cardHeight - 4.4, 'F');
      const inner = cardWidth - 9;
      font(6.8, true, MUTED);
      write(clip(String(card.label).toLocaleUpperCase('es-PE'), inner), x + 5, top + 6.3);
      font(16, true, card.tone && card.tone !== 'brand' ? colors.text : INK);
      fitSize(card.value, inner, 16, 8.5);
      write(card.value, x + 5, top + 14.2);
      if (card.meter && Number.isFinite(Number(card.meter.value))) {
        const min = Number(card.meter.min ?? 0);
        const span = Math.max(1, 100 - min);
        const at = value => x + 5 + Math.max(0, Math.min(1, (Number(value) - min) / span)) * inner;
        pdf.setFillColor(231, 237, 243);
        pdf.roundedRect(x + 5, top + 17.2, inner, 1.7, 0.85, 0.85, 'F');
        pdf.setFillColor(...colors.bar);
        const fill = at(card.meter.value) - (x + 5);
        if (fill > 0.4) pdf.roundedRect(x + 5, top + 17.2, fill, 1.7, 0.85, 0.85, 'F');
        if (card.meter.target != null) {
          pdf.setDrawColor(95, 107, 122);
          pdf.setLineWidth(0.45);
          pdf.line(at(card.meter.target), top + 16.2, at(card.meter.target), top + 19.9);
        }
      }
      if (card.foot) {
        font(7, false, MUTED);
        write(clip(card.foot, inner), x + 5, top + 23.6);
      }
    });
    y += Math.ceil(cards.length / columns) * (cardHeight + gap) + 2;
  }

  // Lectura del periodo.
  if (report.reading) {
    font(9.2);
    const lines = pdf.splitTextToSize(pdfText(report.reading), CW - 14);
    const height = 11 + lines.length * 4.3;
    ensure(height + 4);
    const colors = tone('brand');
    pdf.setFillColor(...colors.soft);
    pdf.roundedRect(M, y, CW, height, 2.2, 2.2, 'F');
    pdf.setFillColor(...colors.bar);
    pdf.rect(M, y + 2.2, 1.5, height - 4.4, 'F');
    font(9.5, true, NAVY);
    write('Lectura del periodo', M + 6, y + 6.5);
    font(9.2, false, INK);
    pdf.text(lines, M + 6, y + 11.8);
    y += height + 6;
  }

  // Alertas: etiqueta de severidad, título y detalle.
  const alerts = report.alerts || [];
  if (alerts.length) {
    section('Alertas principales');
    for (const alert of alerts) {
      const colors = tone(alert.tone);
      font(6.8, true, colors.text);
      const label = pdfText(String(alert.level || '').toLocaleUpperCase('es-PE'));
      const pill = pdf.getTextWidth(label) + 5;
      font(8, false, MUTED);
      const detail = alert.detail ? pdf.splitTextToSize(pdfText(alert.detail), CW - pill - 6) : [];
      const height = 6.5 + detail.length * 3.6;
      ensure(height + 2);
      pdf.setFillColor(...colors.soft);
      pdf.roundedRect(M, y, pill, 4.8, 2.4, 2.4, 'F');
      font(6.8, true, colors.text);
      write(label, M + 2.5, y + 3.35);
      font(8.8, true, INK);
      write(clip(alert.title, CW - pill - 6), M + pill + 3, y + 3.6);
      if (detail.length) { font(8, false, MUTED); pdf.text(detail, M + pill + 3, y + 7.6); }
      y += height + 1.2;
      pdf.setDrawColor(...LINE);
      pdf.setLineWidth(0.2);
      pdf.line(M, y - 0.6, M + CW, y - 0.6);
    }
    y += 3;
  }

  // Gráficos: cada uno en su tarjeta, a todo el ancho; los marcados «half» van de a dos, lado a lado.
  // Un gráfico que casi cabe en lo que queda de la hoja se reduce un poco en vez de dejar media hoja en blanco.
  const charts = (report.charts || []).filter(chart => chart.image);
  const rows = [];
  for (let index = 0; index < charts.length; index += 1) {
    const pair = charts[index].half && charts[index + 1]?.half;
    rows.push(pair ? [charts[index], charts[index + 1]] : [charts[index]]);
    if (pair) index += 1;
  }
  const subtitleLines = (chart, width) => {
    if (!chart.subtitle) return [];
    pdf.setFontSize(8);
    return pdf.splitTextToSize(pdfText(chart.subtitle), width).slice(0, 2);
  };
  if (rows.length) {
    newPage();
    section('Análisis gráfico');
    for (const row of rows) {
      const gap = 5;
      const cardWidth = (CW - gap * (row.length - 1)) / row.length;
      const items = row.map(chart => {
        const properties = pdf.getImageProperties(chart.image);
        const lines = subtitleLines(chart, cardWidth - 8);
        return { chart, properties, lines, head: 9.5 + lines.length * 3.6 };
      });
      const head = Math.max(...items.map(item => item.head));
      const natural = Math.min(...items.map(item => Math.min((cardWidth - 8) / item.properties.width, (BOTTOM - TOP - 30) / item.properties.height)));
      const tallest = Math.max(...items.map(item => item.properties.height));
      let scale = natural;
      const room = (BOTTOM - y - head - 5) / tallest;
      if (tallest * scale + head + 5 > BOTTOM - y && room >= scale * 0.7) scale = room;
      const height = tallest * scale;
      ensure(head + height + 5);
      items.forEach((item, index) => {
        const x = M + index * (cardWidth + gap);
        pdf.setDrawColor(...LINE);
        pdf.setLineWidth(0.3);
        pdf.roundedRect(x, y, cardWidth, head + height + 4, 2.2, 2.2, 'S');
        font(10.5, true, INK);
        write(clip(item.chart.title, cardWidth - 8), x + 4, y + 6.2);
        font(8, false, MUTED);
        item.lines.forEach((line, at) => pdf.text(line, x + 4, y + 10.6 + at * 3.6));
        const width = item.properties.width * scale;
        pdf.addImage(item.chart.image, 'PNG', x + (cardWidth - width) / 2, y + head, width, item.properties.height * scale, undefined, 'FAST');
      });
      y += head + height + 4 + 5;
    }
  }

  // Tablas de detalle.
  for (const table of report.tables || []) {
    if (!table.body?.length) continue;
    // Las tablas van seguidas; una nueva hoja solo si no entran el título, la cabecera y unas filas.
    if (y > TOP) y += 6;
    ensure(40);
    section(table.title);
    // Columnas de cifras (montos, cantidades, porcentajes) alineadas a la derecha, también en la cabecera.
    const numeric = table.head.map((_, column) => column > 0 && table.body.every(row => NUMBER_CELL.test(String(row[column] ?? '').trim())));
    const columnStyles = Object.fromEntries(numeric.flatMap((on, column) => (on ? [[column, { halign: 'right' }]] : [])));
    autoTable(pdf, {
      head: [table.head.map(pdfText)], body: table.body.map(row => row.map(pdfText)), startY: y, columnStyles,
      didParseCell: cell => { if (cell.section === 'head' && numeric[cell.column.index]) cell.cell.styles.halign = 'right'; },
      styles: { fontSize: 7.8, cellPadding: 2.2, overflow: 'linebreak', textColor: INK, lineColor: LINE, lineWidth: 0.15 },
      headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [246, 248, 251] },
      margin: { top: TOP, left: M, right: M, bottom: 18 },
      horizontalPageBreak: true, horizontalPageBreakRepeat: [0, 1]
    });
    y = (pdf.lastAutoTable?.finalY ?? y) + 2;
  }

  // Cabecera y pie en todas las páginas.
  const pages = pdf.getNumberOfPages();
  const logoInfo = logo ? pdf.getImageProperties(logo) : null;
  const issued = issuedText(report.issued || new Date());
  for (let page = 1; page <= pages; page += 1) {
    pdf.setPage(page);
    if (logo) pdf.addImage(logo, 'PNG', M, 6.5, 28, 28 * logoInfo.height / logoInfo.width);
    font(7.8, true, NAVY);
    write('GRUPO ISAMISA', W - M, 11, { align: 'right' });
    font(7.2, false, MUTED);
    write('Sistema Integral de Gestión de Inventarios', W - M, 15, { align: 'right' });
    pdf.setDrawColor(...LINE);
    pdf.setLineWidth(0.3);
    pdf.line(M, 20, W - M, 20);
    pdf.line(M, H - 11.5, W - M, H - 11.5);
    font(7.2, false, MUTED);
    write(`${report.title}  ·  Emitido ${issued}  ·  Uso interno`, M, H - 7);
    write(`Página ${page} de ${pages}`, W - M, H - 7, { align: 'right' });
  }
  return pdf.output('blob');
}

// ---------- Imagen del resumen (para pegar en el cuerpo del correo) ----------

const CANVAS_FONT = 'Montserrat, "Segoe UI", Arial, sans-serif';
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function wrap(ctx, text, width) {
  const lines = [];
  let line = '';
  for (const word of String(text || '').split(/\s+/)) {
    if (line && ctx.measureText(`${line} ${word}`).width > width) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}
function clipCanvas(ctx, text, width) {
  let value = String(text ?? '');
  if (ctx.measureText(value).width <= width) return value;
  while (value.length > 1 && ctx.measureText(`${value}…`).width > width) value = value.slice(0, -1);
  return `${value.trimEnd()}…`;
}

// Resumen en una imagen de 1000 px de ancho (nítida al doble): título, indicadores, lectura y los gráficos principales.
export async function buildSummaryImage(report, { charts = 2 } = {}) {
  await document.fonts?.load?.(`700 16px ${CANVAS_FONT}`).catch(() => {});
  const scale = 2;
  const width = 1000;
  const pad = 32;
  const inner = width - pad * 2;
  const [logo, ...plots] = await Promise.all([loadImage(LOGO).catch(() => null),
    ...(report.charts || []).filter(chart => chart.image).slice(0, charts).map(chart => loadImage(chart.image).then(image => ({ chart, image })))]);
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = `15px ${CANVAS_FONT}`;
  const reading = report.reading ? wrap(measure, report.reading, inner - 36) : [];
  const cards = report.cards || [];
  const columns = 4;
  const cardHeight = 96;
  const gap = 14;
  const cardRows = Math.ceil(cards.length / columns);
  // Los gráficos angostos (los que en el PDF van de a dos) no se estiran de más: se centran.
  const plotWidths = plots.map(({ image }) => Math.min(inner - 24, image.width / 2 * 1.2));
  const plotHeights = plots.map(({ image }, index) => image.height * plotWidths[index] / image.width);
  const height = 150 + cardRows * (cardHeight + gap) + (reading.length ? reading.length * 22 + 60 : 0)
    + plotHeights.reduce((sum, value) => sum + value + 66, 0) + 50;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.textBaseline = 'alphabetic';

  if (logo) ctx.drawImage(logo, pad, 22, 120, 120 * logo.height / logo.width);
  ctx.fillStyle = css(MUTED);
  ctx.font = `600 12px ${CANVAS_FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(`Emitido ${issuedText(report.issued || new Date())}`, width - pad, 40);
  ctx.textAlign = 'left';
  ctx.fillStyle = css(NAVY);
  ctx.font = `700 26px ${CANVAS_FONT}`;
  ctx.fillText(report.title, pad, 100);
  ctx.fillStyle = css(MUTED);
  ctx.font = `14px ${CANVAS_FONT}`;
  ctx.fillText(clipCanvas(ctx, report.subtitle || '', inner), pad, 124);
  let y = 146;

  const cardWidth = (inner - gap * (columns - 1)) / columns;
  cards.forEach((card, index) => {
    const x = pad + (index % columns) * (cardWidth + gap);
    const top = y + Math.floor(index / columns) * (cardHeight + gap);
    const colors = tone(card.tone);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = css(LINE);
    ctx.lineWidth = 1;
    roundRect(ctx, x + 0.5, top + 0.5, cardWidth - 1, cardHeight - 1, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = css(colors.bar);
    ctx.fillRect(x + 1, top + 10, 4, cardHeight - 20);
    ctx.fillStyle = css(MUTED);
    ctx.font = `700 11px ${CANVAS_FONT}`;
    ctx.fillText(clipCanvas(ctx, String(card.label).toLocaleUpperCase('es-PE'), cardWidth - 30), x + 18, top + 24);
    ctx.fillStyle = css(card.tone && card.tone !== 'brand' ? colors.text : INK);
    let size = 26;
    ctx.font = `700 ${size}px ${CANVAS_FONT}`;
    while (size > 14 && ctx.measureText(String(card.value)).width > cardWidth - 30) { size -= 1; ctx.font = `700 ${size}px ${CANVAS_FONT}`; }
    ctx.fillText(String(card.value), x + 18, top + 56);
    if (card.meter && Number.isFinite(Number(card.meter.value))) {
      const min = Number(card.meter.min ?? 0);
      const span = Math.max(1, 100 - min);
      const barWidth = cardWidth - 36;
      const at = value => Math.max(0, Math.min(1, (Number(value) - min) / span)) * barWidth;
      ctx.fillStyle = '#e7edf3';
      roundRect(ctx, x + 18, top + 66, barWidth, 5, 2.5);
      ctx.fill();
      ctx.fillStyle = css(colors.bar);
      roundRect(ctx, x + 18, top + 66, Math.max(5, at(card.meter.value)), 5, 2.5);
      ctx.fill();
      if (card.meter.target != null) {
        ctx.fillStyle = '#5f6b7a';
        ctx.fillRect(x + 18 + at(card.meter.target) - 1, top + 62, 2, 13);
      }
    }
    if (card.foot) {
      ctx.fillStyle = css(MUTED);
      ctx.font = `12px ${CANVAS_FONT}`;
      ctx.fillText(clipCanvas(ctx, card.foot, cardWidth - 30), x + 18, top + 88);
    }
  });
  y += cardRows * (cardHeight + gap) + 6;

  if (reading.length) {
    const box = reading.length * 22 + 44;
    ctx.fillStyle = css(TONES.brand.soft);
    roundRect(ctx, pad, y, inner, box, 10);
    ctx.fill();
    ctx.fillStyle = css(TONES.brand.bar);
    ctx.fillRect(pad, y + 10, 4, box - 20);
    ctx.fillStyle = css(NAVY);
    ctx.font = `700 14px ${CANVAS_FONT}`;
    ctx.fillText('Lectura del periodo', pad + 18, y + 26);
    ctx.fillStyle = css(INK);
    ctx.font = `15px ${CANVAS_FONT}`;
    reading.forEach((line, index) => ctx.fillText(line, pad + 18, y + 50 + index * 22));
    y += box + 16;
  }

  plots.forEach(({ chart, image }, index) => {
    const plotHeight = plotHeights[index];
    ctx.strokeStyle = css(LINE);
    roundRect(ctx, pad + 0.5, y + 0.5, inner - 1, plotHeight + 50 - 1, 10);
    ctx.stroke();
    ctx.fillStyle = css(INK);
    ctx.font = `700 15px ${CANVAS_FONT}`;
    ctx.fillText(chart.title, pad + 14, y + 28);
    ctx.drawImage(image, pad + (inner - plotWidths[index]) / 2, y + 40, plotWidths[index], plotHeight);
    y += plotHeight + 66;
  });

  ctx.fillStyle = css(MUTED);
  ctx.font = `12px ${CANVAS_FONT}`;
  ctx.fillText('GRUPO ISAMISA · Sistema Integral de Gestión de Inventarios · Uso interno', pad, height - 22);
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('No se pudo crear la imagen.')), 'image/png'));
}

// ---------- Entrega ----------

// Texto del correo: asunto y cuerpo con la lectura y los indicadores principales.
export function emailText(report) {
  const subject = `${report.title} · ${report.period || issuedText(report.issued || new Date())}`;
  const figures = (report.cards || []).slice(0, 6).map(card => `• ${card.label}: ${card.value}`).join('\n');
  const body = ['Hola,', '', `Comparto el ${report.title.toLocaleLowerCase('es-PE')}${report.subtitle ? ` (${report.subtitle})` : ''}.`, '',
    report.reading ? `${report.reading}\n` : '', figures, '', 'Adjunto el reporte en PDF con los gráficos y el detalle.', '', 'Saludos.']
    .filter((line, index, all) => line !== '' || all[index - 1] !== '').join('\n');
  return { subject, body };
}

// Descarga el PDF.
export async function downloadReportPdf(report) {
  const name = fileName(report.filename, 'pdf', report.issued);
  downloadBlob(await buildReportPdf(report), name);
  return { name };
}

// Enviar por correo: con «compartir» del sistema (Outlook, Gmail, Teams…) el PDF va adjunto; si el navegador no
// lo permite, se descarga y se abre un correo nuevo con el asunto y el resumen escritos, para adjuntarlo.
export async function shareReport(report) {
  const name = fileName(report.filename, 'pdf', report.issued);
  const blob = await buildReportPdf(report);
  const { subject, body } = emailText(report);
  const file = new File([blob], name, { type: 'application/pdf' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: subject, text: body });
      return { mode: 'shared', name };
    } catch (error) {
      if (error?.name === 'AbortError') return { mode: 'cancelled', name };
    }
  }
  downloadBlob(blob, name);
  window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`${body}\n\n(Adjunta el archivo ${name} de tu carpeta de Descargas.)`)}`;
  return { mode: 'mail', name };
}

// Copia la imagen del resumen para pegarla en el correo. Se pide el portapapeles en el mismo clic (con la imagen
// en preparación), porque el navegador solo lo permite durante la acción del usuario. Sin portapapeles, se descarga.
export async function copySummaryImage(reportPromise) {
  const imagePromise = Promise.resolve(reportPromise).then(report => buildSummaryImage(report));
  if (window.isSecureContext && navigator.clipboard?.write && window.ClipboardItem) {
    try {
      await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': imagePromise })]);
      return { mode: 'copied' };
    } catch { /* se descarga abajo */ }
  }
  const [report, image] = await Promise.all([reportPromise, imagePromise]);
  const name = fileName(`${report.filename}_resumen`, 'png', report.issued);
  downloadBlob(image, name);
  return { mode: 'downloaded', name };
}
