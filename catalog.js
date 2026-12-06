import { demo, firebase } from './firebase-config.js';

export const MAX_VIDEO_BYTES = 6 * 1024 * 1024;
const chunkSize = 512 * 1024;
const channelName = 'khkt-catalog-v1';
const storeName = 'episodes';
let localConnection;

function localDatabase() {
  localConnection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(channelName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(error => {
    localConnection = undefined;
    throw error;
  });
  return localConnection;
}

async function localOperation(mode, operation) {
  const db = await localDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const request = operation(transaction.objectStore(storeName));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error ?? request.error);
  });
}

export function videoSource(value) {
  const src = value.trim();
  if (src.length > 2048) throw new Error('Đường dẫn MP4 quá dài.');
  if (/^\.\/videos\/[a-z0-9_-]+\.mp4$/i.test(src)) return src;
  try {
    const url = new URL(src);
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  } catch {
    // Thông báo chung cho cả URL lỗi và giao thức không được hỗ trợ.
  }
  throw new Error('Hãy nhập link HTTPS đến MP4 hoặc đường dẫn ./videos/ten-video.mp4.');
}

export async function watchCatalog(onData, onError, role = 'viewer') {
  if (demo) {
    const channel = new BroadcastChannel(channelName);
    let revision = 0;
    const refresh = async () => {
      const current = ++revision;
      try {
        const entries = await localOperation('readonly', store => store.getAll());
        if (current === revision) onData(entries.map(({ file, ...item }) => item));
      } catch (error) {
        if (current === revision) onError(error);
      }
    };
    channel.onmessage = refresh;
    void refresh();
    return () => { revision++; channel.close(); };
  }
  const { db, storeSdk } = await firebase(role);
  return storeSdk.onSnapshot(storeSdk.collection(db, 'episodes'), snapshot => {
    onData(snapshot.docs.map(entry => ({ ...entry.data(), id: entry.id })));
  }, onError);
}

export async function publishEpisode(id, fields, file) {
  if (file && (file.size < 1 || file.size > MAX_VIDEO_BYTES)) {
    throw new Error('MP4 tải trực tiếp phải có dung lượng từ 1 byte đến 6 MiB. Tệp lớn hơn dùng link MP4.');
  }
  const entry = {
    title: fields.title,
    pauseTime: fields.pauseTime,
    branchBStartTime: fields.branchBStartTime,
    duration: fields.duration,
    src: file ? '' : videoSource(fields.src),
    size: file?.size ?? 0,
    partCount: file ? Math.ceil(file.size / chunkSize) : 0,
  };
  if (demo) {
    await localOperation('readwrite', store => store.put({ ...entry, id, file }));
    const channel = new BroadcastChannel(channelName);
    channel.postMessage('published');
    channel.close();
    return;
  }

  // Cloud Firestore Spark: chia tệp thành các phần 512 KiB, công bố cùng metadata
  // trong một batch. Tệp lớn hơn dùng URL đến máy chủ phát video.
  const { db, storeSdk } = await firebase('admin');
  const ref = storeSdk.doc(db, 'episodes', id);
  const batch = storeSdk.writeBatch(db);
  for (let offset = 0, index = 0; offset < entry.size; offset += chunkSize, index++) {
    const bytes = new Uint8Array(await file.slice(offset, offset + chunkSize).arrayBuffer());
    batch.set(storeSdk.doc(ref, 'parts', String(index).padStart(2, '0')), {
      data: storeSdk.Bytes.fromUint8Array(bytes),
    });
  }
  batch.set(ref, entry);
  await batch.commit();
}

export async function openEpisode(episode) {
  if (episode.src) return videoSource(episode.src);
  if (demo) {
    const entry = await localOperation('readonly', store => store.get(episode.id));
    if (!entry?.file) throw new Error('Không tìm thấy video đã tải lên.');
    return URL.createObjectURL(entry.file);
  }
  const { db, storeSdk } = await firebase('viewer');
  const parts = await storeSdk.getDocs(storeSdk.query(
    storeSdk.collection(db, 'episodes', episode.id, 'parts'),
    storeSdk.orderBy(storeSdk.documentId()),
  ));
  const chunks = parts.docs.map(part => part.get('data').toUint8Array());
  if (chunks.length !== episode.partCount || chunks.reduce((total, bytes) => total + bytes.length, 0) !== episode.size) {
    throw new Error('Video chưa tải đủ. Vui lòng thử lại.');
  }
  return URL.createObjectURL(new Blob(chunks, { type: 'video/mp4' }));
}
