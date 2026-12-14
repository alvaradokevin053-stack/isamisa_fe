import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import wasmModuleUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';

const size = 320;
const outputSize = 900;
const means = [0.485, 0.456, 0.406];
const deviations = [0.229, 0.224, 0.225];
let model;

function loadModel() {
  if (!model) {
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = { wasm: wasmUrl, mjs: wasmModuleUrl };
    model = ort.InferenceSession.create(`${import.meta.env.BASE_URL}catalog-model/u2netp.onnx`, {
      executionProviders: ['wasm']
    }).catch(error => { model = null; throw error; });
  }
  return model;
}

function canvas(width, height) {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  return element;
}

function largestSubject(mask) {
  const labels = new Uint16Array(mask.length);
  const queue = new Int32Array(mask.length);
  let label = 0;
  let largest = { size: 0 };
  for (let index = 0; index < mask.length; index += 1) {
    if (mask[index] < 0.53 || labels[index]) continue;
    label += 1;
    let head = 0;
    let tail = 1;
    let left = size, right = 0, top = size, bottom = 0;
    queue[0] = index;
    labels[index] = label;
    while (head < tail) {
      const current = queue[head++];
      const x = current % size;
      const y = Math.floor(current / size);
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
      const neighbors = [x > 0 ? current - 1 : -1, x + 1 < size ? current + 1 : -1,
        y > 0 ? current - size : -1, y + 1 < size ? current + size : -1];
      for (const next of neighbors) {
        if (next >= 0 && !labels[next] && mask[next] >= 0.53) {
          labels[next] = label;
          queue[tail++] = next;
        }
      }
    }
    if (tail > largest.size) largest = { label, size: tail, left, right, top, bottom };
  }
  if (largest.size < 80 || largest.size > mask.length * 0.96) {
    throw new Error('No se pudo separar el producto. Ajusta el encuadre o toma otra foto.');
  }
  return { ...largest, labels };
}

export async function prepareCatalogPhoto(source, { zoom = 1, horizontal = 50, vertical = 50 } = {}) {
  const url = URL.createObjectURL(source);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const cropWidth = image.naturalWidth / zoom;
    const cropHeight = image.naturalHeight / zoom;
    const sourceX = (image.naturalWidth - cropWidth) * horizontal / 100;
    const sourceY = (image.naturalHeight - cropHeight) * vertical / 100;
    const sample = canvas(size, size);
    const sampleContext = sample.getContext('2d');
    sampleContext.drawImage(image, sourceX, sourceY, cropWidth, cropHeight, 0, 0, size, size);
    const pixels = sampleContext.getImageData(0, 0, size, size).data;
    const plane = size * size;
    const tensor = new Float32Array(plane * 3);
    for (let i = 0; i < plane; i += 1) {
      for (let channel = 0; channel < 3; channel += 1) {
        tensor[channel * plane + i] = (pixels[i * 4 + channel] / 255 - means[channel]) / deviations[channel];
      }
    }
    const session = await loadModel();
    const result = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', tensor, [1, 3, size, size]) });
    const mask = result[session.outputNames[0]].data;
    const { label, labels, left, top, right, bottom } = largestSubject(mask);
    const matte = canvas(size, size);
    const matteContext = matte.getContext('2d');
    const alpha = matteContext.createImageData(size, size);
    for (let i = 0; i < plane; i += 1) {
      if (labels[i] === label) alpha.data[i * 4 + 3] = Math.round(255 * Math.min(1, (mask[i] - 0.5) / 0.28));
    }
    matteContext.putImageData(alpha, 0, 0);

    const scale = Math.min(1, 1600 / Math.max(cropWidth, cropHeight));
    const foreground = canvas(Math.max(1, Math.round(cropWidth * scale)), Math.max(1, Math.round(cropHeight * scale)));
    const foregroundContext = foreground.getContext('2d');
    foregroundContext.drawImage(image, sourceX, sourceY, cropWidth, cropHeight, 0, 0, foreground.width, foreground.height);
    foregroundContext.globalCompositeOperation = 'destination-in';
    foregroundContext.drawImage(matte, 0, 0, foreground.width, foreground.height);

    const output = canvas(outputSize, outputSize);
    const context = output.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, outputSize, outputSize);
    const productWidth = (right - left + 1) * foreground.width / size;
    const productHeight = (bottom - top + 1) * foreground.height / size;
    const fit = outputSize * 0.9 / Math.max(productWidth, productHeight);
    context.drawImage(foreground, left * foreground.width / size, top * foreground.height / size,
      productWidth, productHeight, (outputSize - productWidth * fit) / 2,
      (outputSize - productHeight * fit) / 2, productWidth * fit, productHeight * fit);
    const blob = await new Promise(resolve => output.toBlob(resolve, 'image/jpeg', 0.9));
    if (!blob) throw new Error('No se pudo preparar la foto de catálogo.');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}
