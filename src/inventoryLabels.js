// El QR lleva solo el SKU: con ~10 caracteres es un QR de 21×21 módulos (el JSON anterior necesitaba 37×37),
// así cada módulo sale 1,8 veces más grande en la misma etiqueta y se lee de lejos, con poca luz o en etiquetas
// chicas. También lo lee cualquier lector de mano como texto. La ubicación ya va impresa en la etiqueta.
// Las etiquetas impresas antes (JSON con `type` y `code`, o código de barras SKU|U.M.|ubicación) se siguen leyendo.
export function getQrPayload(product) {
  return String(product.code ?? '').trim();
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
