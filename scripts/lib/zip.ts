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

export interface RemoteZipEntry extends ZipEntry {
  /** CRC-32 of the uncompressed entry, as stored in the archive. */
  crc32: number;
  /** Size and headers of the whole archive at retrieval time. */
  archive: { size: number; lastModified: string | null; etag: string | null };
}

async function fetchRange(url: string, start: number, end: number): Promise<Buffer> {
  const res = await fetch(url, { headers: { Range: `bytes=${start}-${end}` } });
  if (res.status !== 206) throw new Error(`Range request ${start}-${end} on ${url}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length !== end - start + 1) throw new Error(`Range request ${start}-${end}: got ${buf.length} bytes`);
  return buf;
}

/**
 * Reads one entry of a remote (non-zip64) archive with HTTP range requests: the
 * tail for the central directory, then only that entry's bytes. Avoids downloading
 * the whole archive when a single member is needed.
 */
export async function readRemoteZipEntry(url: string, name: string): Promise<RemoteZipEntry> {
  const head = await fetch(url, { method: "HEAD" });
  if (!head.ok) throw new Error(`HEAD ${url}: HTTP ${head.status}`);
  const size = Number(head.headers.get("content-length"));
  if (!Number.isFinite(size) || size <= 0) throw new Error(`HEAD ${url}: no content-length`);
  const archive = { size, lastModified: head.headers.get("last-modified"), etag: head.headers.get("etag") };

  const tailStart = Math.max(0, size - 65_536);
  const tail = await fetchRange(url, tailStart, size - 1);
  const eocd = tail.lastIndexOf(EOCD_SIG);
  if (eocd < 0) throw new Error("Not a zip archive: end of central directory not found");
  const count = tail.readUInt16LE(eocd + 10);
  const cdSize = tail.readUInt32LE(eocd + 12);
  const cdOffset = tail.readUInt32LE(eocd + 16);
  if (cdOffset === 0xffffffff) throw new Error("zip64 archives are not supported");
  const cd = await fetchRange(url, cdOffset, cdOffset + cdSize - 1);

  let p = 0;
  for (let i = 0; i < count; i++) {
    if (cd.readUInt32LE(p) !== CENTRAL_SIG) throw new Error(`Bad central directory entry at ${p}`);
    const method = cd.readUInt16LE(p + 10);
    const dosDate = cd.readUInt16LE(p + 14);
    const crc = cd.readUInt32LE(p + 16);
    const compressedSize = cd.readUInt32LE(p + 20);
    const uncompressedSize = cd.readUInt32LE(p + 24);
    const nameLen = cd.readUInt16LE(p + 28);
    const extraLen = cd.readUInt16LE(p + 30);
    const commentLen = cd.readUInt16LE(p + 32);
    const localOffset = cd.readUInt32LE(p + 42);
    const entryName = cd.toString("latin1", p + 46, p + 46 + nameLen);

    if (entryName === name) {
      const local = await fetchRange(url, localOffset, localOffset + 29);
      if (local.readUInt32LE(0) !== LOCAL_SIG) throw new Error(`Bad local header for ${name}`);
      const start = localOffset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
      const raw = await fetchRange(url, start, start + compressedSize - 1);
      let data: Buffer;
      if (method === 0) data = raw;
      else if (method === 8) data = inflateRawSync(raw);
      else throw new Error(`Unsupported compression method ${method} for ${name}`);
      if (data.length !== uncompressedSize || crc32(data) !== crc) throw new Error(`Size/CRC mismatch for ${name}`);

      const pad = (n: number) => String(n).padStart(2, "0");
      const modified = `${1980 + (dosDate >> 9)}-${pad((dosDate >> 5) & 0xf)}-${pad(dosDate & 0x1f)}`;
      return { name, modified, data, crc32: crc, archive };
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error(`Entry ${name} not found in ${url}`);
}
