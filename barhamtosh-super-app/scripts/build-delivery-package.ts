import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const ROOT_DIR = process.cwd();
const OUTPUT_DIR = path.join(ROOT_DIR, 'delivery');
const OUTPUT_ZIP = path.join(OUTPUT_DIR, 'barhamtosh-super-app-complete.zip');
const OUTPUT_META = path.join(OUTPUT_DIR, 'package-manifest.json');
const ARCHIVE_ROOT_PREFIX = 'barhamtosh-super-app/';

const EXCLUDED_DIRS = new Set(['node_modules', 'dist', 'data', 'delivery', '.git', 'build', 'coverage']);

function shouldExcludeEntry(relPath: string, name: string, isDir: boolean): boolean {
  if (isDir) {
    return EXCLUDED_DIRS.has(name);
  }
  if (name === '.DS_Store' || name.endsWith('.log')) return true;
  if (name.startsWith('.env') && name !== '.env.example') return true;
  if (relPath.startsWith('data/') || relPath.endsWith('.db') || relPath.endsWith('.db-wal') || relPath.endsWith('.db-shm')) {
    return true;
  }
  return false;
}

function collectFiles(dir: string, baseRel = ''): Array<{ fullPath: string; archivePath: string; mtime: Date }> {
  const results: Array<{ fullPath: string; archivePath: string; mtime: Date }> = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = baseRel ? `${baseRel}/${entry.name}` : entry.name;
    if (shouldExcludeEntry(relPath, entry.name, entry.isDirectory())) {
      continue;
    }
    if (entry.isDirectory()) {
      results.push(...collectFiles(fullPath, relPath));
    } else if (entry.isFile()) {
      const stat = fs.statSync(fullPath);
      results.push({
        fullPath,
        archivePath: `${ARCHIVE_ROOT_PREFIX}${relPath}`,
        mtime: stat.mtime,
      });
    }
  }
  return results;
}

// Standard IEEE 802.3 CRC-32 table
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const dosTime = ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | ((date.getSeconds() >> 1) & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | (((date.getMonth() + 1) & 0x0f) << 5) | (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

export function buildZipArchive() {
  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const files = collectFiles(ROOT_DIR);
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const raw = fs.readFileSync(file.fullPath);
    const compressed = zlib.deflateRawSync(raw, { level: 6 });
    const checksum = crc32(raw);
    const nameBuf = Buffer.from(file.archivePath, 'utf8');
    const { dosTime, dosDate } = toDosTimeDate(file.mtime);

    // Local file header (30 bytes + name)
    const localHeader = Buffer.alloc(30 + nameBuf.length);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    nameBuf.copy(localHeader, 30);

    // Central directory header (46 bytes + name)
    const centralHeader = Buffer.alloc(46 + nameBuf.length);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8
    centralHeader.writeUInt16LE(8, 10); // deflate
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    nameBuf.copy(centralHeader, 46);

    localChunks.push(localHeader, compressed);
    centralChunks.push(centralHeader);
    offset += localHeader.length + compressed.length;
  }

  const centralDirBuffer = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDirBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  const finalZip = Buffer.concat([...localChunks, centralDirBuffer, eocd]);
  fs.writeFileSync(OUTPUT_ZIP, finalZip);

  const sha256 = crypto.createHash('sha256').update(finalZip).digest('hex');
  const manifest = {
    filename: 'barhamtosh-super-app-complete.zip',
    sizeBytes: finalZip.length,
    fileCount: files.length,
    sha256,
    builtAt: new Date().toISOString(),
    nodeVersion: process.version,
    includesBackupArchive: files.some((f) => f.archivePath.endsWith('backups/barhamtosh_original_backup.tar.gz')),
    includesSchemaSql: files.some((f) => f.archivePath.endsWith('docs/database_schema.sql')),
    excludesSecretsAndRuntimeDb: true,
  };
  fs.writeFileSync(OUTPUT_META, JSON.stringify(manifest, null, 2), 'utf8');
  return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve('scripts/build-delivery-package.ts')) {
  const result = buildZipArchive();
  console.log('BARHAMTOSH Delivery ZIP built:', result);
}
