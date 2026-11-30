/**
 * Shrinks and flattens a chosen logo in the browser before upload: max 512 px, opaque JPEG.
 * Opaque JPEGs can be embedded in generated PDFs without any server-side image decoding
 * (which would exceed the Cloudflare Workers free-plan CPU budget).
 */
export async function normalizeLogo(file?: File): Promise<File | undefined> {
  if (!file) return undefined;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.9));
    return blob ? new File([blob], "logo.jpg", { type: "image/jpeg" }) : file;
  } catch { return file; }
}
