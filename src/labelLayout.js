// Diseño de la etiqueta de inventario para cualquier medida (en mm).
// La geometría y el tamaño de cada texto se calculan aquí, sin medir el DOM: así la etiqueta
// se imprime igual aunque no esté visible en pantalla y cabe en la medida que se elija.

export const LABEL_FONT = 'Montserrat, Arial, sans-serif';
export const MIN_LABEL_MM = 15;
export const MAX_LABEL_MM = 250;

export const LABEL_PRESETS = [
  { group: 'Producto', sizes: [
    { width: 32, height: 25, name: 'Compacta' },
    { width: 50, height: 25, name: 'Estándar' },
    { width: 60, height: 30, name: 'Góndola' }
  ] },
  { group: 'Caja / embalaje', sizes: [
    { width: 75, height: 50, name: 'Caja' },
    { width: 100, height: 50, name: 'Logística' },
    { width: 100, height: 100, name: 'Caja grande' },
    { width: 100, height: 150, name: 'Envío' }
  ] }
];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round = value => Math.round(value * 100) / 100;

export function isValidLabelSize(width, height) {
  return [width, height].every(value => Number.isFinite(value) && value >= MIN_LABEL_MM && value <= MAX_LABEL_MM);
}

export function orientationOf(width, height) {
  const ratio = width / height;
  return ratio >= 1.3 ? 'Horizontal' : ratio <= 0.77 ? 'Vertical' : 'Cuadrada';
}

// ---------- Medición de texto ----------
let measureContext;
const widthCache = new Map();

// Ancho del texto en mm para una fuente de `sizeMm` mm.
function textWidth(text, weight, sizeMm) {
  const key = `${weight}|${text}`;
  let width = widthCache.get(key);
  if (width === undefined) {
    measureContext ||= document.createElement('canvas').getContext('2d');
    measureContext.font = `${weight} 100px ${LABEL_FONT}`;
    width = measureContext.measureText(text).width / 100;
    widthCache.set(key, width);
  }
  return width * sizeMm;
}

// Cuando cargan las fuentes cambian las medidas: se descarta lo medido con la fuente de respaldo.
export function resetTextMeasurements() {
  widthCache.clear();
}

function splitLongWord(word, weight, size, maxWidth) {
  const parts = [];
  let current = '';
  for (const char of Array.from(word)) {
    if (current && textWidth(current + char, weight, size) > maxWidth) {
      parts.push(current);
      current = char;
    } else current += char;
  }
  if (current) parts.push(current);
  return parts;
}

// Reparte el texto en líneas. Sin `split`, devuelve null si alguna palabra no entra entera.
function wrapText(text, weight, size, maxWidth, split = false) {
  const lines = [];
  let current = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const tooWide = textWidth(word, weight, size) > maxWidth;
    if (tooWide && !split) return null;
    const pieces = tooWide ? splitLongWord(word, weight, size, maxWidth) : [word];
    for (const piece of pieces) {
      const candidate = current ? `${current} ${piece}` : piece;
      if (!current || textWidth(candidate, weight, size) <= maxWidth) current = candidate;
      else { lines.push(current); current = piece; }
    }
  }
  if (current) lines.push(current);
  return lines;
}

// Texto de varias líneas con la fuente más grande que entra en el recuadro.
function fitBlock(text, { width, height, maxSize, minSize, lineHeight = 1.06, weight = 800 }) {
  const usable = width * 0.97;
  // Las palabras no se parten: se prefiere una fuente algo menor a cortar "INDEPENDIZAC-ION".
  const fits = size => {
    const lines = wrapText(text, weight, size, usable);
    return lines && lines.length * size * lineHeight <= height ? lines : null;
  };
  let low = minSize;
  let high = Math.max(minSize, maxSize);
  let best = fits(low);
  if (!best) {
    // Ni con la fuente mínima entra: se parten las palabras muy largas, se muestran las líneas que caben y se corta la última.
    const lines = wrapText(text, weight, minSize, usable, true);
    const visible = Math.max(1, Math.floor(height / (minSize * lineHeight)));
    const cut = lines.slice(0, visible);
    if (lines.length > visible) cut[visible - 1] = `${cut[visible - 1].replace(/\s*\S{0,3}$/, '')}…`;
    return { size: round(minSize), lines: cut, lineHeight };
  }
  let bestSize = low;
  for (let step = 0; step < 16; step += 1) {
    const middle = (low + high) / 2;
    const lines = fits(middle);
    if (lines) { best = lines; bestSize = middle; low = middle; } else high = middle;
  }
  return { size: round(bestSize), lines: best, lineHeight };
}

// Una línea: la fuente más grande que entra a lo ancho, sin pasar de `maxSize`.
function fitLine(text, { width, maxSize, minSize, weight = 800 }) {
  const natural = textWidth(text || ' ', weight, 1);
  return round(clamp((width * 0.97) / natural, minSize, maxSize));
}

// ---------- Geometría ----------
function boxText(box, pad) {
  return { x: box.x + pad, y: box.y + pad, width: Math.max(0.5, box.width - pad * 2), height: Math.max(0.5, box.height - pad * 2) };
}

// Espacio entre el ícono y el texto del recuadro de ubicación: 7 % de su ancho interior (`gap: 7%` en labels.css).
const LOCATION_GAP = 0.07;
const innerPad = (box, stroke) => Math.max(stroke * 2, box.height * 0.12);

// `locationKind` 'rq': el recuadro lleva el N° de RQ y se ensancha lo que necesite (hasta donde lo permite U.M.).
// `unitLabel`: título del recuadro de U.M. (en despachos, ORIGEN). `heading`: título sobre la descripción (en despachos,
// DESTINO); se le reserva una línea arriba del texto. `qrNote`: deja una línea de texto debajo del QR (en despachos,
// la fecha de emisión). `locationLabel`: el recuadro de ubicación lleva un título chico y el valor debajo, sin ícono,
// como U.M. (en despachos, «N° RQ»); `locationScale` achica ese valor (1 = mismo tamaño que el de U.M.).
// Con `heading`, la descripción puede crecer hasta llenar su espacio (el destino es lo principal del bulto).
export function computeLabelLayout({ width, height, code, description, unit, location, locationKind, unitLabel = 'U.M.', heading = '',
  qrNote = false, locationLabel = '', locationScale = 1, frame = true }) {
  const short = Math.min(width, height);
  const inset = frame ? clamp(short * 0.02, 0.4, 1.4) : 0;
  const stroke = clamp(short * 0.009, 0.22, 0.6);
  const pad = clamp(short * 0.05, 1, 4.5) + inset;
  const gap = clamp(short * 0.04, 0.7, 3.2);
  const radius = clamp(short * 0.045, 0.6, 3.5);
  const x0 = pad;
  const y0 = pad;
  const W = width - pad * 2;
  const H = height - pad * 2;
  const ratio = width / height;
  const orientation = ratio >= 1.3 ? 'landscape' : ratio <= 0.77 ? 'portrait' : 'square';

  const headerHeight = H * (orientation === 'landscape' ? 0.27 : orientation === 'square' ? 0.2 : 0.13);
  const skuWidth = W * (orientation === 'landscape' ? 0.27 : orientation === 'square' ? 0.4 : 0.46);
  const sku = { x: x0 + W - skuWidth, y: y0, width: skuWidth, height: headerHeight };
  const logo = { x: x0, y: y0, width: W - skuWidth - gap, height: headerHeight };
  const ruleY = y0 + headerHeight + gap * 0.75;
  const rule = { x: x0, y: ruleY, width: W, height: stroke * 1.4 };
  const bodyY = ruleY + rule.height + gap * 0.75;
  const bodyHeight = y0 + H - bodyY;

  let qr, text, unitBox, locationBox;
  if (orientation === 'landscape') {
    const size = Math.min(bodyHeight, W * 0.32);
    qr = { x: x0 + W - size, y: bodyY + (bodyHeight - size) / 2, width: size, height: size };
    const leftWidth = W - size - gap * 1.4;
    const metaHeight = bodyHeight * 0.38;
    text = { x: x0, y: bodyY, width: leftWidth, height: bodyHeight - metaHeight - gap };
    const unitWidth = leftWidth * 0.36;
    unitBox = { x: x0, y: bodyY + bodyHeight - metaHeight, width: unitWidth, height: metaHeight };
    locationBox = { x: x0 + unitWidth + gap, y: unitBox.y, width: leftWidth - unitWidth - gap, height: metaHeight };
  } else if (orientation === 'square') {
    const textHeight = bodyHeight * 0.34;
    text = { x: x0, y: bodyY, width: W, height: textHeight };
    const lowerY = bodyY + textHeight + gap;
    const lowerHeight = y0 + H - lowerY;
    const size = Math.min(lowerHeight, W * 0.52);
    qr = { x: x0 + W - size, y: lowerY + (lowerHeight - size) / 2, width: size, height: size };
    const leftWidth = W - size - gap;
    const metaHeight = (lowerHeight - gap) / 2;
    unitBox = { x: x0, y: lowerY, width: leftWidth, height: metaHeight };
    locationBox = { x: x0, y: lowerY + metaHeight + gap, width: leftWidth, height: metaHeight };
  } else {
    const textHeight = bodyHeight * 0.27;
    const metaHeight = bodyHeight * 0.17;
    text = { x: x0, y: bodyY, width: W, height: textHeight };
    const metaY = y0 + H - metaHeight;
    const unitWidth = W * 0.38;
    unitBox = { x: x0, y: metaY, width: unitWidth, height: metaHeight };
    locationBox = { x: x0 + unitWidth + gap, y: metaY, width: W - unitWidth - gap, height: metaHeight };
    const qrTop = bodyY + textHeight + gap;
    const available = metaY - gap - qrTop;
    const size = Math.min(W * 0.85, available);
    qr = { x: x0 + (W - size) / 2, y: qrTop + (available - size) / 2, width: size, height: size };
  }

  // Línea debajo del QR: el QR se achica lo justo para dejarle espacio, centrado en su lugar.
  let qrNoteBox = null;
  if (qrNote) {
    const size = round(clamp(qr.height * 0.1, 0.8, 4));
    const shrink = size * 1.45;
    const side = qr.height - shrink;
    qrNoteBox = { x: qr.x, y: qr.y + side + size * 0.35, width: qr.width, size };
    qr = { x: qr.x + shrink / 2, y: qr.y, width: side, height: side };
  }
  // Tamaño máximo del valor del recuadro de ubicación (fracción de su alto interior) y del ícono.
  const locationMax = locationLabel ? 0.6 * locationScale : 0.62;
  const pinFactor = locationLabel ? 0 : 0.72;

  // N° de RQ: si no entra con su fuente más grande, el recuadro toma el ancho que U.M. no usa. Solo cuando ambos
  // recuadros van lado a lado (horizontal y vertical); en la cuadrada cada uno ya ocupa todo el ancho.
  if (locationKind === 'rq' && unitBox.y === locationBox.y) {
    const space = locationBox.x - (unitBox.x + unitBox.width);
    const total = locationBox.x + locationBox.width - unitBox.x;
    const unitPad = innerPad(unitBox, stroke);
    const unitInnerHeight = unitBox.height - unitPad * 2;
    const unitSize = fitLine(unit || '—', { width: unitBox.width - unitPad * 2, maxSize: unitInnerHeight * 0.6, minSize: 0.8 });
    const unitCaptionSize = clamp(unitInnerHeight * 0.26, 0.8, 5);
    const unitNeed = Math.max(unitBox.height,
      Math.max(textWidth(unit || '—', 800, unitSize), textWidth(unitLabel, 800, unitCaptionSize) * 1.02) / 0.97 + unitPad * 2 + stroke);
    const locationPad = innerPad(locationBox, stroke);
    const locationInnerHeight = locationBox.height - locationPad * 2;
    const locationNeed = locationLabel
      ? Math.max(textWidth(location || '—', 800, locationInnerHeight * locationMax),
        textWidth(locationLabel, 800, clamp(locationInnerHeight * 0.26, 0.8, 5)) * 1.02) / 0.97 + locationPad * 2 + stroke
      : (textWidth(location || '—', 800, locationInnerHeight * locationMax) / 0.97 + locationInnerHeight * pinFactor) / (1 - LOCATION_GAP)
        + locationPad * 2;
    const widened = Math.min(locationNeed, total - space - unitNeed);
    if (widened > locationBox.width) {
      unitBox = { ...unitBox, width: total - space - widened };
      locationBox = { ...locationBox, x: unitBox.x + unitBox.width + space, width: widened };
    }
  }

  // SKU: título pequeño y código centrado.
  const skuInner = boxText(sku, Math.max(stroke * 2, sku.height * 0.1));
  const skuCaption = round(clamp(skuInner.height * 0.3, 0.9, 6));
  const skuValue = fitLine(code, { width: skuInner.width, maxSize: skuInner.height * 0.6, minSize: 0.8 });

  // Título sobre la descripción (DESTINO en despachos): una línea reservada arriba del texto.
  let headingBox = null;
  if (heading) {
    const size = round(clamp(text.height * 0.17, 0.8, 4.5));
    headingBox = { x: text.x, y: text.y, width: text.width, size };
    text = { ...text, y: text.y + size * 1.35, height: Math.max(0.5, text.height - size * 1.35) };
  }

  // Descripción: barra a la izquierda y texto ajustado al espacio disponible.
  const accentWidth = clamp(short * 0.022, 0.5, 2);
  const textX = text.x + accentWidth + gap * 0.8;
  const block = fitBlock(String(description || 'PRODUCTO SIN DESCRIPCIÓN').toLocaleUpperCase('es-PE'), {
    width: text.x + text.width - textX,
    height: text.height,
    maxSize: heading ? text.height / 1.06 : text.height / 2 / 1.06,
    minSize: clamp(short * 0.035, 0.9, 2.2)
  });
  const blockHeight = block.lines.length * block.size * block.lineHeight;

  // U.M.: título y valor alineados a la izquierda.
  const unitInner = boxText(unitBox, innerPad(unitBox, stroke));
  const unitCaption = round(clamp(unitInner.height * 0.26, 0.8, 5));
  const unitValue = fitLine(unit || '—', { width: unitInner.width, maxSize: unitInner.height * 0.6, minSize: 0.8 });

  // Ubicación (o N° de RQ): ícono y código. El texto usa el ancho que dejan el ícono y su separación, así nunca se corta.
  const locationInner = boxText(locationBox, innerPad(locationBox, stroke));
  const pinSize = round(Math.min(locationInner.height * pinFactor, locationInner.width * 0.3));
  const locationCaption = locationLabel ? round(clamp(locationInner.height * 0.26, 0.8, 5)) : 0;
  const locationValue = fitLine(location || '—', {
    width: locationLabel ? locationInner.width : locationInner.width * (1 - LOCATION_GAP) - pinSize,
    maxSize: locationInner.height * locationMax, minSize: 0.8
  });

  return {
    width, height, orientation, stroke: round(stroke), radius: round(radius),
    frame: frame ? { x: inset, y: inset, width: width - inset * 2, height: height - inset * 2, radius: round(radius * 1.6) } : null,
    logo, rule, qr, heading: headingBox, qrNote: qrNoteBox,
    sku: { box: sku, caption: skuCaption, value: skuValue },
    description: {
      x: textX, y: text.y, size: block.size, lines: block.lines, lineHeight: block.lineHeight,
      accent: { x: text.x, y: text.y + block.size * 0.08, width: accentWidth, height: Math.max(0.5, blockHeight - block.size * 0.16) }
    },
    unit: { box: unitBox, caption: unitCaption, value: unitValue, padding: round(unitInner.x - unitBox.x) },
    location: { box: locationBox, pin: pinSize, caption: locationCaption, value: locationValue, padding: round(locationInner.x - locationBox.x) }
  };
}

// ---------- Logo en blanco y negro ----------
// Las impresoras de etiquetas (térmicas) imprimen solo negro: el logo a color se convierte a
// negro puro con fondo transparente, recortado a su contenido.
let monochromeLogo;
export function loadMonochromeLogo(src = '/grupo-isamisa-logo.png') {
  monochromeLogo ||= (async () => {
    const image = new Image();
    image.src = src;
    await image.decode();
    const scale = 4;
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth * scale;
    canvas.height = image.naturalHeight * scale;
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    const data = pixels.data;
    let left = canvas.width, right = 0, top = canvas.height, bottom = 0;
    for (let index = 0; index < data.length; index += 4) {
      const luminance = (0.2126 * data[index] + 0.7152 * data[index + 1] + 0.0722 * data[index + 2]) / 255;
      const ink = data[index + 3] > 0 && luminance < 0.86;
      data[index] = data[index + 1] = data[index + 2] = 0;
      data[index + 3] = ink ? 255 : 0;
      if (ink) {
        const pixel = index / 4;
        const x = pixel % canvas.width;
        const y = Math.floor(pixel / canvas.width);
        left = Math.min(left, x); right = Math.max(right, x);
        top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
    }
    if (right < left) return src;
    context.putImageData(pixels, 0, 0);
    const cropped = document.createElement('canvas');
    cropped.width = right - left + 1;
    cropped.height = bottom - top + 1;
    cropped.getContext('2d').drawImage(canvas, left, top, cropped.width, cropped.height, 0, 0, cropped.width, cropped.height);
    return cropped.toDataURL('image/png');
  })().catch(() => src);
  return monochromeLogo;
}
