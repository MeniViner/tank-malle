type Gray = { width: number; height: number; data: Uint8Array };

export function jpeg(image: Gray, quality: number): string | null {
  try {
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext('2d'); if (!context) return null;
    const pixels = context.createImageData(image.width, image.height);
    for (let i = 0; i < image.data.length; i++) { const v = image.data[i]; pixels.data[i * 4] = pixels.data[i * 4 + 1] = pixels.data[i * 4 + 2] = v; pixels.data[i * 4 + 3] = 255; }
    context.putImageData(pixels, 0, 0);
    const url = canvas.toDataURL('image/jpeg', quality), prefix = 'data:image/jpeg;base64,';
    canvas.width = canvas.height = 0;
    return url.startsWith(prefix) && url.length - prefix.length <= 60_000 ? url.slice(prefix.length) : null;
  } catch { return null; }
}
