/**
 * Photos carry GPS coordinates, device names and timestamps in metadata
 * blocks. These copy the picture without them, before anything is stored.
 */
export function stripMetadata(bytes: Uint8Array): { type: string; bytes: Uint8Array } | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    const clean = stripJpeg(bytes);
    return clean && { type: "image/jpeg", bytes: clean };
  }
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    const clean = stripPng(bytes);
    return clean && { type: "image/png", bytes: clean };
  }
  return null;
}

function join(chunks: Uint8Array[]) {
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

function stripJpeg(bytes: Uint8Array) {
  const keep = [bytes.subarray(0, 2)];
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    const end = at + 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
    if (end > bytes.length) return null;
    if (marker === 0xda) {
      // Compressed pixels run up to the end-of-image marker. Phones append
      // extra pictures and data after it, so stop there.
      let stop = end;
      while (stop + 1 < bytes.length) {
        const next = bytes[stop + 1];
        if (bytes[stop] === 0xff && next !== 0 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) break;
        stop += 1;
      }
      if (stop + 1 >= bytes.length) return null;
      keep.push(bytes.subarray(at, stop));
      if (bytes[stop + 1] === 0xd9) {
        keep.push(bytes.subarray(stop, stop + 2));
        return join(keep);
      }
      at = stop; // Progressive files have several scans.
      continue;
    }
    // APP0 to APP15 hold Exif, XMP, maker notes and thumbnails. APP14 is the
    // colour transform that decoders need. 0xfe is a comment.
    const isMetadata = (marker >= 0xe0 && marker <= 0xef && marker !== 0xee) || marker === 0xfe;
    if (!isMetadata) keep.push(bytes.subarray(at, end));
    at = end;
  }
  return null;
}

const PNG_KEEP = new Set(["IHDR", "PLTE", "tRNS", "gAMA", "sRGB", "IDAT", "IEND"]);

function stripPng(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const keep = [bytes.subarray(0, 8)];
  let at = 8;
  while (at + 12 <= bytes.length) {
    const end = at + 12 + view.getUint32(at);
    if (end > bytes.length) return null;
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (PNG_KEEP.has(type)) keep.push(bytes.subarray(at, end));
    if (type === "IEND") return join(keep);
    at = end;
  }
  return null;
}
