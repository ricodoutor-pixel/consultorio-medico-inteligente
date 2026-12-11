/** Reduz a foto no próprio aparelho e devolve versões WebP, da menor para a maior. Nunca amplia. */
export async function toWebpSizes(file: File, widths: number[]): Promise<{ width: number; blob: Blob }[]> {
  const bitmap = await createImageBitmap(file);
  const sizes = [...new Set(widths.map((w) => Math.min(w, bitmap.width)))].sort((a, b) => a - b);
  const out: { width: number; blob: Blob }[] = [];
  for (const width of sizes) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = Math.round((bitmap.height * width) / bitmap.width);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.75));
    // Aparelho sem WebP devolve PNG; nesse caso não publica um arquivo com tipo errado.
    if (!blob || blob.type !== "image/webp") throw new Error("webp");
    out.push({ width, blob });
  }
  bitmap.close();
  return out;
}
