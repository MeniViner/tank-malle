import { describe, expect, it } from "vitest";
import { deflateRawSync } from "node:zlib";
import { openZip, readZipText, UnsupportedArchiveError, MAX_ENTRY_BYTES } from "./zip";

function zipWith(name: string, data: Buffer): ArrayBuffer {
  const nameBytes = Buffer.from(name);
  const compressed = deflateRawSync(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(compressed.length, 18); local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBytes.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10);
  central.writeUInt32LE(compressed.length, 20); central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(nameBytes.length, 28);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length + nameBytes.length, 12);
  eocd.writeUInt32LE(local.length + nameBytes.length + compressed.length, 16);
  const buf = Buffer.concat([local, nameBytes, compressed, central, nameBytes, eocd]);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length) as ArrayBuffer;
}

describe("zip-bomb guard", () => {
  it("rejects an entry inflating beyond the cap", async () => {
    const buffer = zipWith("xl/worksheets/sheet1.xml", Buffer.alloc(MAX_ENTRY_BYTES + 1, 97));
    await expect(readZipText(buffer, openZip(buffer), "xl/worksheets/sheet1.xml"))
      .rejects.toBeInstanceOf(UnsupportedArchiveError);
  });
  it("still reads a normal entry", async () => {
    const buffer = zipWith("xl/workbook.xml", Buffer.from("<workbook/>"));
    await expect(readZipText(buffer, openZip(buffer), "xl/workbook.xml")).resolves.toBe("<workbook/>");
  });
});
