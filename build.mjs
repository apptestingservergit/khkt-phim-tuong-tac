// Chỉ sao chép những tệp cần phát công khai vào thư mục xuất bản Render.
import { copyFile, mkdir, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));
const output = path.join(root, 'dist');
const files = [
  'index.html', 'admin.html', 'style.css',
  'firebase-config.js', 'viewer.js', 'admin.js', 'catalog.js',
  'videos/tap1.mp4', 'videos/tap2.mp4',
];

await mkdir(path.join(output, 'videos'), { recursive: true });
for (const file of files) {
  const source = path.join(root, file);
  if (!(await stat(source)).isFile()) throw new Error('Thiếu tệp: ' + file);
  await copyFile(source, path.join(output, file));
}
console.log(`Đã xuất ${files.length} tệp web/video vào dist.`);
