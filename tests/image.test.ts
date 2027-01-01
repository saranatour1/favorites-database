import { expect, test } from "vitest";
import { stripMetadata } from "../convex/image";
import { APP0, APP1, APP14, bytes, chunk, COM, DHT, DQT, EOI, jpeg, PNG_START, SCAN, segment, SOI, textBytes } from "./helpers";

const text = (b: Uint8Array) => String.fromCharCode(...b);

test("JPEG: drops Exif, other app blocks, comments and anything after the end", () => {
  const maker = segment(0xed, textBytes("maker note"));
  const thumbnail = segment(0xe0, textBytes("JFXX\0maker thumbnail"));
  const trailing = [...jpeg(), ...textBytes("second picture GPS")];
  const out = stripMetadata(bytes(SOI, APP0, thumbnail, APP1, maker, COM, APP14, DQT, SCAN, EOI, trailing));
  expect(out).toEqual({ type: "image/jpeg", bytes: bytes(SOI, APP14, DQT, SCAN, EOI) });
  expect(text(out!.bytes)).not.toMatch(/GPS|home|maker/);
});

test("JPEG: keeps every scan of a progressive picture, and cleans between them", () => {
  const out = stripMetadata(bytes(SOI, DQT, DHT, SCAN, DHT, SCAN, COM, APP1, SCAN, EOI));
  expect(out?.bytes).toEqual(bytes(SOI, DQT, DHT, SCAN, DHT, SCAN, SCAN, EOI));
});

test("JPEG: accepts padding before a marker", () => {
  expect(stripMetadata(bytes(SOI, [0xff], APP1, DQT, SCAN, EOI))?.bytes).toEqual(bytes(SOI, DQT, SCAN, EOI));
});

test("PNG: keeps only the chunks that draw the picture", () => {
  const ihdr = chunk("IHDR", [1, 2, 3]);
  const idat = chunk("IDAT", [4, 5, 6]);
  const out = stripMetadata(
    bytes(
      PNG_START, ihdr,
      chunk("tEXt", textBytes("Author\0somebody")), chunk("eXIf", textBytes("GPS")),
      chunk("iTXt", textBytes("xmp")), chunk("zTXt", [1]), chunk("tIME", [7]),
      idat, idat, chunk("IEND"), textBytes("trailing"),
    ),
  );
  expect(out).toEqual({ type: "image/png", bytes: bytes(PNG_START, ihdr, idat, idat, chunk("IEND")) });
});

test("every truncated JPEG and PNG is refused", () => {
  const png = bytes(PNG_START, chunk("IHDR", [1]), chunk("tEXt", [2]), chunk("IDAT", [3]), chunk("IEND"));
  for (const whole of [jpeg(), png]) {
    expect(stripMetadata(whole)).not.toBeNull();
    for (let n = 0; n < whole.length; n++) expect(stripMetadata(whole.subarray(0, n)), `${n} bytes`).toBeNull();
  }
});

test("other files and broken structure are refused", () => {
  expect(stripMetadata(new Uint8Array())).toBeNull();
  expect(stripMetadata(bytes(textBytes("GIF89a......")))).toBeNull();
  expect(stripMetadata(bytes(SOI, [0x12, 0x34, 0x56, 0x78], EOI))).toBeNull();
});
