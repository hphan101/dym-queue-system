// Copies every file of the private personnel-documents bucket into a local folder.
// Used by .github/workflows/backup.yml. Prints counts only: file names can contain staff names,
// and the repository's Actions logs are public.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const BUCKET = 'personnel-documents';
const PAGE = 1000;
const [outDir] = process.argv.slice(2);
const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
if (!outDir || !SUPABASE_URL || !SUPABASE_SECRET_KEY) {
  console.error('Usage: SUPABASE_URL=… SUPABASE_SECRET_KEY=… node backup-storage.mjs <output-dir>');
  process.exit(1);
}

const storage = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
}).storage.from(BUCKET);

async function listFiles(prefix) {
  const files = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await storage.list(prefix, { limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error) throw new Error(`List failed: ${error.message}`);
    for (const item of data) {
      const itemPath = prefix ? `${prefix}/${item.name}` : item.name;
      // Folders come back without an id.
      if (item.id === null) files.push(...await listFiles(itemPath));
      else files.push(itemPath);
    }
    if (data.length < PAGE) return files;
  }
}

const root = path.resolve(outDir, BUCKET);
const files = await listFiles('');
let bytes = 0;
for (const file of files) {
  const { data, error } = await storage.download(file);
  if (error) throw new Error(`Download failed: ${error.message}`);
  // Object names come from the bucket; refuse anything that would escape the output folder.
  const target = path.resolve(root, file);
  if (!target.startsWith(root + path.sep)) throw new Error('Unsafe object path');
  await mkdir(path.dirname(target), { recursive: true });
  const content = Buffer.from(await data.arrayBuffer());
  await writeFile(target, content);
  bytes += content.length;
}
console.log(`Storage: ${files.length} files, ${(bytes / 1024 / 1024).toFixed(1)} MB`);
