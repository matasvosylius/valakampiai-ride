/** Turns drawings into JPEG files beside the page, so that the ride does not wait for it. */
export interface Order { id: number; bitmap: ImageBitmap; width: number; height: number }

const page = self as unknown as { onmessage: (e: MessageEvent<Order>) => void; postMessage(m: { id: number; file: Blob | null }): void };
page.onmessage = async ({ data: { id, bitmap, width, height } }) => {
  let file: Blob | null = null;
  try {
    const sheet = new OffscreenCanvas(width, height), g = sheet.getContext('2d', { alpha: false })!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(bitmap, 0, 0, width, height);
    file = await sheet.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
  } catch { /* the page does it itself */ }
  bitmap.close();
  page.postMessage({ id, file });
};
