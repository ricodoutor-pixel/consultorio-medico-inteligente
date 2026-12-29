import type { Part, PictureSize } from "@/lib/mirror-control";

/** Quanto a imagem muda, em média, de 0 a 255, para se dizer que a tela ainda mexe. */
const MOVING = 1.5;
const LOOK_EVERY_MS = 250;
const LONG_SIDE = 1_600;
/** O que o servidor aceita por imagem, em letras de base64. */
const MAX_IMAGE = 900_000;
/** Folga em volta do que se cobre, em parte da imagem. */
const MARGIN = 0.004;

/** Um instante do vídeo, ainda sem sair desta página. */
export interface Frame { canvas: HTMLCanvasElement; size: PictureSize }

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function paint(video: HTMLVideoElement, width: number, height: number, often = false) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: often })!;
  context.drawImage(video, 0, 0, width, height);
  return { canvas, context };
}

const SKETCH = { width: 36, height: 80 };
export type Sketch = Uint8ClampedArray;
/** A imagem em miniatura: basta para saber se a tela mudou. */
export const sketch = (video: HTMLVideoElement): Sketch => paint(video, SKETCH.width, SKETCH.height, true).context.getImageData(0, 0, SKETCH.width, SKETCH.height).data;

/** Linhas da miniatura que se comparam juntas: uma conversa nova muda bem uma faixa, e pouco a tela inteira. */
const BAND = 5;
/** Quanto uma faixa muda, em média, de 0 a 255, para se dizer que chegou algo. */
const NEWS = 6;

/** Mudou alguma faixa abaixo da barra do alto, onde ficam o relógio e a bateria? */
export function changedBelowTop(before: Sketch, now: Sketch): boolean {
  const size = BAND * SKETCH.width * 4;
  for (let start = size; start < now.length; start += size) {
    let sum = 0;
    for (let i = start; i < start + size; i++) sum += Math.abs(now[i] - before[i]);
    if (sum / size > NEWS) return true;
  }
  return false;
}

/**
 * Fotografa a tela do celular quando ela para de mexer. `least` cobre o atraso da transmissão: antes disso, a imagem ainda
 * é a de antes do toque. Vídeo e animação não param nunca: depois de `most`, vai como estiver.
 */
export async function stillFrame(video: () => HTMLVideoElement | null, least: number, most: number): Promise<Frame | null> {
  const started = Date.now();
  await pause(Math.max(0, least - LOOK_EVERY_MS));
  let before: Sketch | null = null;
  for (;;) {
    const element = video();
    if (!element?.videoWidth) return null;
    const now = sketch(element);
    const change = before ? now.reduce((sum, value, i) => sum + Math.abs(value - before![i]), 0) / now.length : Infinity;
    if (change < MOVING || Date.now() - started >= most) return capture(element);
    before = now;
    await pause(LOOK_EVERY_MS);
  }
}

function capture(video: HTMLVideoElement): Frame {
  const size = { width: video.videoWidth, height: video.videoHeight };
  const scale = Math.min(1, LONG_SIDE / Math.max(size.width, size.height));
  return { canvas: paint(video, Math.round(size.width * scale), Math.round(size.height * scale)).canvas, size };
}

/** Pinta de preto o que não pode sair daqui e devolve o JPEG, em base64. */
export function jpegOf({ canvas }: Frame, cover: Part[]): string {
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#000";
  for (const [x, y, width, height] of cover) {
    context.fillRect((x - MARGIN) * canvas.width, (y - MARGIN) * canvas.height, (width + 2 * MARGIN) * canvas.width, (height + 2 * MARGIN) * canvas.height);
  }
  const encode = (quality: number) => canvas.toDataURL("image/jpeg", quality).split(",")[1];
  const image = encode(0.8);
  return image.length <= MAX_IMAGE ? image : encode(0.4);
}
