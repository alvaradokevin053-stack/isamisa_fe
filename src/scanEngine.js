// Motor de lectura de códigos (QR y de barras) para la cámara y las fotos.
// 1. Usa el lector nativo del teléfono (BarcodeDetector, en Chrome de Android) cuando existe: es el más rápido
//    y lee códigos pequeños o con poca luz.
// 2. Si no, ZXing con «try harder» y solo los formatos que usamos, leyendo por turnos el centro de la imagen
//    ampliado (donde el usuario apunta, así un QR pequeño ocupa más píxeles) y la imagen completa.

const NATIVE_FORMATS = ['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'data_matrix'];
const MIN_CROP_SIDE = 900;
const MAX_UPSCALE = 2.5;
const MAX_FULL_SIDE = 1600;

let decoderPromise = null;

async function nativeDecoder() {
  if (typeof window === 'undefined' || !('BarcodeDetector' in window)) return null;
  try {
    const supported = await window.BarcodeDetector.getSupportedFormats();
    if (!supported.includes('qr_code')) return null;
    const detector = new window.BarcodeDetector({ formats: NATIVE_FORMATS.filter(format => supported.includes(format)) });
    return {
      kind: 'native',
      async decode(source) {
        const codes = await detector.detect(source);
        return codes.find(code => code.rawValue)?.rawValue || null;
      }
    };
  } catch {
    return null;
  }
}

async function zxingDecoder() {
  const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import('@zxing/browser'), import('@zxing/library')]);
  const hints = new Map([
    [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.QR_CODE, BarcodeFormat.CODE_128, BarcodeFormat.CODE_39, BarcodeFormat.EAN_13,
      BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.DATA_MATRIX]],
    [DecodeHintType.TRY_HARDER, true]
  ]);
  const reader = new BrowserMultiFormatReader(hints);
  return {
    kind: 'zxing',
    decode(canvas) {
      try { return reader.decodeFromCanvas(canvas).getText() || null; } catch { return null; }
    }
  };
}

export function getDecoder() {
  decoderPromise ||= nativeDecoder().then(native => native || zxingDecoder());
  return decoderPromise;
}

function sourceSize(source) {
  return {
    width: source.videoWidth || source.naturalWidth || source.width,
    height: source.videoHeight || source.naturalHeight || source.height
  };
}

// Dibuja una región de la imagen en el lienzo. `portion` es la fracción del lado corto que se toma del centro.
function drawRegion(canvas, source, portion) {
  const { width, height } = sourceSize(source);
  if (!width || !height) return false;
  let sx = 0, sy = 0, sw = width, sh = height, scale;
  if (portion < 1) {
    const side = Math.round(Math.min(width, height) * portion);
    sx = Math.round((width - side) / 2);
    sy = Math.round((height - side) / 2);
    sw = side;
    sh = side;
    scale = Math.min(MAX_UPSCALE, Math.max(1, MIN_CROP_SIDE / side));
  } else {
    scale = Math.min(1, MAX_FULL_SIDE / Math.max(width, height));
  }
  canvas.width = Math.round(sw * scale);
  canvas.height = Math.round(sh * scale);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return true;
}

// Regiones que se prueban por turnos en la cámara: centro ampliado, centro cercano y cuadro completo.
const LIVE_REGIONS = [0.6, 0.35, 1];

export function createFrameReader() {
  const canvas = document.createElement('canvas');
  let turn = 0;
  return async function readFrame(video) {
    const decoder = await getDecoder();
    if (decoder.kind === 'native') return decoder.decode(video);
    const portion = LIVE_REGIONS[turn++ % LIVE_REGIONS.length];
    return drawRegion(canvas, video, portion) ? decoder.decode(canvas) : null;
  };
}

// Foto de la etiqueta: la imagen completa y luego recortes del centro cada vez más cercanos.
export async function readImageFile(file) {
  const decoder = await getDecoder();
  const bitmap = await createImageBitmap(file);
  try {
    if (decoder.kind === 'native') {
      const found = await decoder.decode(bitmap);
      if (found) return found;
    }
    const zxing = decoder.kind === 'zxing' ? decoder : await zxingDecoder();
    const canvas = document.createElement('canvas');
    for (const portion of [1, 0.7, 0.45, 0.25]) {
      if (drawRegion(canvas, bitmap, portion)) {
        const found = zxing.decode(canvas);
        if (found) return found;
      }
    }
    return null;
  } finally {
    bitmap.close?.();
  }
}
