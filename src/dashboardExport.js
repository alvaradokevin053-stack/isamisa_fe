const logoPath = '/grupo-isamisa-logo.png';

async function loadLogo() {
  const response = await fetch(logoPath);
  if (!response.ok) throw new Error('No se pudo cargar el logo del reporte.');
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function downloadBlob(blob, name) {
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

// Las fuentes estándar de jsPDF solo cubren WinAnsi: se reemplazan los signos que no incluye.
const pdfText = value => typeof value === 'string' ? value.replaceAll('\u2212', '-').replaceAll('\u2265', '>=').replaceAll('\u2264', '<=').replaceAll('\u2026', '...') : value;
const pdfRows = rows => rows.map(row => row.map(pdfText));
const numericHeader = /\([A-Z]{3,10}\)$|ERI|Variación|%|Faltante|Excedente|Desviación|Neto|Stock/;

// Libro de Excel: hoja de información con el alcance y una hoja por sección.
export async function exportWorkbook(name, metadata, sections) {
  const [{ default: ExcelJS }, logo] = await Promise.all([import('exceljs'), loadLogo()]);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Grupo ISAMISA';
  workbook.created = new Date();
  const cover = workbook.addWorksheet('Información');
  cover.columns = [{ width: 36 }, { width: 86 }];
  cover.addImage(workbook.addImage({ base64: logo, extension: 'png' }), { tl: { col: 0, row: 0 }, br: { col: .66, row: 3 }, editAs: 'twoCell' });
  cover.getRow(5).values = [name.replaceAll('_', ' ')];
  cover.getRow(5).font = { bold: true, color: { argb: 'FF0B2E4D' }, size: 16 };
  metadata.forEach((row, index) => {
    cover.getRow(index + 7).values = row;
    cover.getRow(index + 7).alignment = { vertical: 'top', wrapText: true };
    cover.getRow(index + 7).height = Math.max(20, Math.ceil(String(row[1] ?? '').length / 85) * 17);
  });
  for (const [title, rows] of sections) {
    if (!rows?.length) continue;
    const sheet = workbook.addWorksheet(title.slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] });
    sheet.addRows(rows);
    const headers = rows[0];
    sheet.columns = headers.map((label, index) => ({
      width: Math.min(54, Math.max(12, String(label).length + 3, ...rows.slice(1, 101).map(row => String(row[index] ?? '').length + 1))),
      style: { alignment: { vertical: 'top', wrapText: true } },
    }));
    sheet.getRow(1).height = 30;
    sheet.getRow(1).eachCell(cell => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B2E4D' } };
      cell.font = { color: { argb: 'FFFFFFFF' }, bold: true };
    });
    if (rows.length > 1) sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: rows.length, column: headers.length } };
    headers.forEach((header, index) => {
      const numbers = rows.slice(1).some(row => typeof row[index] === 'number');
      if (numbers && numericHeader.test(String(header))) sheet.getColumn(index + 1).numFmt = '#,##0.00';
    });
  }
  const buffer = await workbook.xlsx.writeBuffer();
  downloadBlob(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${name}.xlsx`);
}

// Reporte PDF horizontal: alcance, lectura, indicadores, alertas, gráficos (dos por página) y tablas.
export async function exportDashboardPdf({ title, metadata, reading, indicators, alerts, charts, tables }) {
  const [{ jsPDF }, { autoTable }, logo] = await Promise.all([import('jspdf'), import('jspdf-autotable'), loadLogo()]);
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  const margin = 13;
  const contentWidth = width - 2 * margin;
  const styles = { fontSize: 8, cellPadding: 2.4, overflow: 'linebreak' };
  const headStyles = { fillColor: [11, 46, 77], fontStyle: 'bold' };
  const drawTable = (head, body, extra = {}) => autoTable(pdf, { head: [head.map(pdfText)], body: pdfRows(body), styles, headStyles,
    margin: { top: 30, left: margin, right: margin, bottom: 15 }, ...extra });
  const heading = (text, y, size = 14) => {
    pdf.setTextColor(11, 46, 77);
    pdf.setFontSize(size);
    pdf.setFont('helvetica', 'bold');
    pdf.text(pdfText(text), margin, y);
  };
  const nextStart = (gap, needed) => {
    let start = pdf.lastAutoTable.finalY + gap;
    if (start > height - needed) { pdf.addPage(); start = 42; }
    return start;
  };

  heading(title, 35, 16);
  drawTable(['Alcance del reporte', 'Selección'], metadata, { startY: 40 });
  let y = nextStart(12, 40);
  if (reading) {
    heading('Lectura del periodo', y - 4);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.setTextColor(23, 38, 58);
    const lines = pdf.splitTextToSize(pdfText(reading), contentWidth);
    pdf.text(lines, margin, y + 3);
    y += 3 + lines.length * 5 + 12;
    if (y > height - 40) { pdf.addPage(); y = 42; }
  }
  heading('Indicadores', y - 4);
  drawTable(indicators[0], indicators.slice(1), { startY: y });
  if (alerts.length) {
    const start = nextStart(12, 38);
    heading('Alertas', start - 4);
    drawTable(['Severidad', 'Alerta', 'Detalle'], alerts, { startY: start, columnStyles: { 0: { cellWidth: 26 }, 1: { cellWidth: 90 } } });
  }
  for (let index = 0; index < charts.length; index += 2) {
    pdf.addPage();
    charts.slice(index, index + 2).forEach(({ title: chartTitle, image }, offset) => {
      const top = 35 + offset * 82;
      heading(chartTitle, top, 12);
      if (!image) {
        pdf.setFontSize(10);
        pdf.setFont('helvetica', 'normal');
        pdf.text('Sin datos para esta selección.', margin, top + 12);
        return;
      }
      const properties = pdf.getImageProperties(image);
      const scale = Math.min(contentWidth / properties.width, 71 / properties.height);
      const imageWidth = properties.width * scale;
      pdf.addImage(image, 'PNG', (width - imageWidth) / 2, top + 4, imageWidth, properties.height * scale, undefined, 'FAST');
    });
  }
  for (const table of tables) {
    if (!table.body?.length) continue;
    pdf.addPage();
    heading(table.title, 35);
    drawTable(table.head, table.body, { startY: 40, horizontalPageBreak: true, horizontalPageBreakRepeat: [0, 1] });
  }
  const pages = pdf.getNumberOfPages();
  const logoInfo = pdf.getImageProperties(logo);
  for (let index = 1; index <= pages; index++) {
    pdf.setPage(index);
    pdf.addImage(logo, 'PNG', margin, 7, 32, 32 * logoInfo.height / logoInfo.width);
    pdf.setTextColor(11, 46, 77);
    pdf.setFontSize(9);
    pdf.setFont('helvetica', 'normal');
    pdf.text('GRUPO ISAMISA  /  REPORTE DE INVENTARIOS', width - margin, 14, { align: 'right' });
    pdf.setDrawColor(214, 224, 235);
    pdf.line(margin, 25, width - margin, 25);
    pdf.text(pdfText(`${title}  ·  ${index} / ${pages}`), width - margin, height - 7, { align: 'right' });
  }
  pdf.save('ISAMISA_Dashboard_360.pdf');
}
