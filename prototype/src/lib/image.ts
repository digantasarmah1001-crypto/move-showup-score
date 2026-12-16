// Photos are shrunk on the phone before upload: small files, and redrawing the picture drops
// everything the camera stored inside it (GPS location, phone model), so only the pixels leave the phone.
export async function shrinkImage(file: Blob, max = 1080): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("That file isn't a photo.");
  const bitmap = await createImageBitmap(file); // turned the right way up by the browser
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale), h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.82));
  if (!blob) throw new Error("Couldn't read that photo.");
  return blob;
}
