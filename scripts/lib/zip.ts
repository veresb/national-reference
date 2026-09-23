import { crc32, inflateRawSync } from "node:zlib";

export interface ZipEntry {
  name: string;
  /** Entry modification date as stored in the archive (YYYY-MM-DD). */
  modified: string;
  data: Buffer;
}

const EOCD_SIG = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
const CENTRAL_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;

/**
 * Minimal reader for a single entry of a non-zip64 archive (stored or deflated),
 * via the central directory. Enough for the AMECO bulk files; avoids a dependency.
 */
export function readZipEntry(zip: Buffer, name: string): ZipEntry {
  const eocd = zip.lastIndexOf(EOCD_SIG);
  if (eocd < 0) throw new Error("Not a zip archive: end of central directory not found");
  const count = zip.readUInt16LE(eocd + 10);
  let p = zip.readUInt32LE(eocd + 16);

  for (let i = 0; i < count; i++) {
    if (zip.readUInt32LE(p) !== CENTRAL_SIG) throw new Error(`Bad central directory entry at ${p}`);
    const method = zip.readUInt16LE(p + 10);
    const dosDate = zip.readUInt16LE(p + 14);
    const crc = zip.readUInt32LE(p + 16);
    const compressedSize = zip.readUInt32LE(p + 20);
    const size = zip.readUInt32LE(p + 24);
    const nameLen = zip.readUInt16LE(p + 28);
    const extraLen = zip.readUInt16LE(p + 30);
    const commentLen = zip.readUInt16LE(p + 32);
    const localOffset = zip.readUInt32LE(p + 42);
    const entryName = zip.toString("latin1", p + 46, p + 46 + nameLen);

    if (entryName === name) {
      if (zip.readUInt32LE(localOffset) !== LOCAL_SIG) throw new Error(`Bad local header for ${name}`);
      const start = localOffset + 30 + zip.readUInt16LE(localOffset + 26) + zip.readUInt16LE(localOffset + 28);
      const raw = zip.subarray(start, start + compressedSize);
      let data: Buffer;
      if (method === 0) data = Buffer.from(raw);
      else if (method === 8) data = inflateRawSync(raw);
      else throw new Error(`Unsupported compression method ${method} for ${name}`);
      if (data.length !== size || crc32(data) !== crc) throw new Error(`Size/CRC mismatch for ${name}`);

      const pad = (n: number) => String(n).padStart(2, "0");
      const modified = `${1980 + (dosDate >> 9)}-${pad((dosDate >> 5) & 0xf)}-${pad(dosDate & 0x1f)}`;
      return { name, modified, data };
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error(`Entry ${name} not found in archive`);
}
