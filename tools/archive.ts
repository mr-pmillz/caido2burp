import { createWriteStream } from "node:fs";
import { statfs } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { crc32, createZstdDecompress } from "node:zlib";
import { openPromise } from "yauzl";

export async function extractDatabases(input: string, directory: string) {
  const required = new Set(["database.caido", "database_raw.caido"]);
  const found = new Set<string>();
  const archive = await openPromise(input, {
    lazyEntries: true,
    autoClose: false,
    strictFileNames: true,
  });
  try {
    for await (const entry of archive.eachEntry()) {
      const name = entry.fileName;
      if (!required.has(name)) continue;
      if (found.has(name) || entry.isEncrypted())
        throw new Error(`Duplicate or encrypted ${name}`);
      const disk = await statfs(directory);
      if (
        !Number.isSafeInteger(entry.uncompressedSize) ||
        entry.uncompressedSize > disk.bavail * disk.bsize
      ) {
        throw new Error(`Insufficient space to extract ${name}`);
      }
      const zstd = entry.compressionMethod === 93;
      const source = await archive.openReadStreamPromise(
        entry,
        zstd ? { decodeFileData: false } : undefined,
      );
      let size = 0;
      let checksum = 0;
      async function* verify(chunks: AsyncIterable<Buffer>) {
        for await (const bytes of chunks) {
          size += bytes.length;
          if (size > entry.uncompressedSize)
            throw new Error(`Invalid ZIP length for ${name}`);
          checksum = crc32(bytes, checksum);
          yield bytes;
        }
        if (size !== entry.uncompressedSize || checksum !== entry.crc32)
          throw new Error(`ZIP integrity check failed for ${name}`);
      }
      const file = createWriteStream(join(directory, name), {
        flags: "wx",
        mode: 0o600,
      });
      if (zstd) await pipeline(source, createZstdDecompress(), verify, file);
      else await pipeline(source, verify, file);
      found.add(name);
    }
    for (const name of required) {
      if (!found.has(name)) throw new Error(`Missing ${name} in Caido backup`);
    }
  } finally {
    archive.close();
  }
}
