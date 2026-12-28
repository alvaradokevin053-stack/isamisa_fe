// El QR de las etiquetas (de stock y de requerimiento) lleva "código - descripción": al escanearlo con cualquier lector
// o celular se ve qué producto es. Un texto más largo da un QR más denso que uno con solo el SKU.
// Las etiquetas impresas antes (solo SKU, JSON con `type` y `code`, o código de barras SKU|U.M.|ubicación) se siguen leyendo.
export function getQrPayload(product) {
  const code = String(product.code ?? '').trim();
  const description = String(product.description ?? '').trim();
  return description ? `${code} - ${description}` : code;
}

// QR de una etiqueta de despacho (una por bulto): "RQ-000123 - ALM02 OBRA LIMA NORTE - BULTO 1/3".
export function getDispatchQrPayload(dispatch, index, total) {
  return `${dispatch.rq} - ${dispatch.destination.code} ${dispatch.destination.name} - BULTO ${index}/${total}`;
}

// Lee una etiqueta de despacho: { rq, bulto, total }, o null si el texto no es una.
const DISPATCH_QR = /^(.+?) - .+ - BULTO (\d+)\/(\d+)$/i;
export function parseDispatchLabel(value) {
  const match = String(value ?? '').trim().match(DISPATCH_QR);
  return match ? { rq: match[1].trim(), bulto: Number(match[2]), total: Number(match[3]) } : null;
}

// Código de una etiqueta "código - descripción". Se prueba cada " - " de izquierda a derecha, por si el propio SKU
// lleva uno, y se usa el primero que `isKnown` reconoce como producto. Sin coincidencia, devuelve null.
export function labelCode(value, isKnown) {
  const text = String(value ?? '').trim();
  for (let index = text.indexOf(' - '); index > 0; index = text.indexOf(' - ', index + 1)) {
    const candidate = text.slice(0, index).trim();
    if (isKnown(candidate)) return candidate;
  }
  return null;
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
  // Etiqueta de despacho (bulto): no es un producto. Si lo que va antes del primer " - " es un SKU de la toma, se lee
  // como etiqueta de producto (una descripción podría terminar en "- BULTO 1/2").
  const dispatch = parseDispatchLabel(value);
  if (dispatch && !lines.some(line => [value, dispatch.rq].some(text => codeKey(line.snapshot_code) === codeKey(text)))) {
    return { error: `Es la etiqueta de despacho del ${dispatch.rq} (bulto ${dispatch.bulto} de ${dispatch.total}), no de un producto. Escanea la etiqueta del producto.` };
  }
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
    const isKnown = candidate => lines.some(line => codeKey(line.snapshot_code) === codeKey(candidate)
      || codeKey(productById.get(line.product_id)?.alternate_code) === codeKey(candidate));
    const scanned = value.includes(' - ') ? labelCode(value, isKnown) : null;
    const parts = value.split('|');
    if (scanned) code = scanned;
    else if (parts.length >= 3) {
      code = parts.slice(0, -2).join('|');
      barcode = true;
    } else if (value.indexOf(' - ') > 0) {
      // Etiqueta "código - descripción" de un producto que no está en la toma: se ofrece agregarlo por su código.
      code = value.slice(0, value.indexOf(' - ')).trim();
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
