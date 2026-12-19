// Contenido corto: menos m\u00f3dulos en el QR, que se lee m\u00e1s r\u00e1pido incluso en etiquetas peque\u00f1as.
// El esc\u00e1ner solo necesita `type` y `code`; las etiquetas anteriores (con descripci\u00f3n) se siguen leyendo.
export function getQrPayload(product, location) {
  return JSON.stringify({ type: 'inventory-product', code: product.code, location: location.code });
}

// Lee el c\u00f3digo de producto de una etiqueta QR de inventario; si el texto no es una etiqueta, lo devuelve tal cual.
export function codeFromLabelText(value) {
  const text = String(value ?? '').trim();
  if (!text.startsWith('{')) return text;
  try {
    const payload = JSON.parse(text);
    return payload?.type === 'inventory-product' && typeof payload.code === 'string' ? payload.code.trim() : text;
  } catch {
    return text;
  }
}

// Las etiquetas impresas antes llevaban un c\u00f3digo de barras CODE 128 "SKU|U.M.|ubicaci\u00f3n".
function barcodeText(value) {
  return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '');
}

function codeKey(value) {
  return String(value ?? '').trim().toLocaleLowerCase('es-PE');
}

export function matchInventoryLabel(rawValue, lines, productById) {
  const value = String(rawValue ?? '').trim();
  if (!value) return { error: 'Escanea una etiqueta o escribe el código de producto.' };
  let code = value;
  let barcode = false;
  if (value.startsWith('{')) {
    let payload;
    try { payload = JSON.parse(value); } catch { return { error: 'El código QR está incompleto o dañado.' }; }
    if (payload?.type !== 'inventory-product' || typeof payload.code !== 'string' || !payload.code.trim()) {
      return { error: 'El código QR debe corresponder a una etiqueta de inventario.' };
    }
    code = payload.code;
  } else if (!lines.some(line => codeKey(line.snapshot_code) === codeKey(value))) {
    const parts = value.split('|');
    if (parts.length >= 3) {
      code = parts.slice(0, -2).join('|');
      barcode = true;
    }
  }

  const sku = codeKey(code);
  const equals = candidate => Boolean(candidate) && codeKey(barcode ? barcodeText(candidate) : candidate) === sku;
  let matches = lines.filter(line => equals(line.snapshot_code));
  if (!matches.length) matches = lines.filter(line => equals(productById.get(line.product_id)?.alternate_code));
  if (matches.length === 1) return { line: matches[0] };
  if (matches.length) return { error: `El código ${code} coincide con varios productos de esta toma. Usa el SKU de la etiqueta QR.` };
  return { error: `El producto ${code} no pertenece a esta toma de inventario.`, missingCode: code.trim() };
}
