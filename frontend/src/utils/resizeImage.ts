/** Square, centered JPEG small enough for a profile photo (well under the 80 KB API limit). */
export async function resizeToAvatar(file: File, size = 320, quality = 0.82): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Elige una imagen.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('No pudimos leer esa imagen.'));
      image.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - side) / 2;
    const sy = (img.naturalHeight - side) / 2;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Tu navegador no permite recortar la imagen.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (dataUrl.length > 100_000) dataUrl = canvas.toDataURL('image/jpeg', 0.6);
    return dataUrl;
  } finally {
    URL.revokeObjectURL(url);
  }
}
