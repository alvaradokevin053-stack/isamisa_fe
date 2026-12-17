export function getQrPayload(product, location) {
  return JSON.stringify({
    type: 'inventory-product',
    code: product.code,
    description: product.description || '',
    unit: product.unit || '',
    location: { code: location.code, name: location.label }
  });
}

function barcodeText(value) {
  return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '');
}

export function getBarcodePayload(product, location) {
  return [product.code, product.unit || '', location.code || ''].map(barcodeText).join('|');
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
