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

export function downloadBlob(blob, name) {
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

const numericHeader = /\([A-Z]{3,10}\)$|ERI|Variación|%|Faltante|Sobrante|Excedente|Desviación|Neto|Stock|Valor|Unidades|Líneas|Registros/;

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
