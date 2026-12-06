// Firebase Console → Project settings → General → Your apps → SDK setup → Config.
// Cấu hình Web App công khai. Quyền đọc/ghi được kiểm soát bằng firestore.rules.
export const firebaseConfig = {
  apiKey: 'AIzaSyB24KnobYP_OEYWUjSQjVQ0txxkD1RGPWQ',
  authDomain: 'khkt-phim-tuong-tac.firebaseapp.com',
  projectId: 'khkt-phim-tuong-tac',
  storageBucket: 'khkt-phim-tuong-tac.firebasestorage.app',
  messagingSenderId: '837914458115',
  appId: '1:837914458115:web:6eda2a5b9e753ef2087636',
};

// Mỗi tập dùng một MP4, cắt theo thứ tự mở đầu → kết cục A → kết cục B.
// Mốc tính bằng giây. pauseTime là lúc hỏi, branchBStartTime là đầu cảnh B.
// Có thể thêm tập mới với id riêng, đường dẫn MP4 và hai mốc tương ứng.
export const episodes = [
  { id: 'tap-1', title: 'Tập 1 · Lên tiếng đúng lúc', src: './videos/tap1.mp4', pauseTime: 15, branchBStartTime: 30 },
  // Phim dọc: 0–15s mở đầu; 15–30s nhánh A và đối chiếu; 30–45s kết cục B.
  { id: 'tap-2', title: 'Tập 2 · Bóng tối sau màn hình', src: './videos/tap2.mp4', pauseTime: 15, branchBStartTime: 30,
    choiceA: 'Im lặng, tự chịu đựng', choiceB: 'Tìm người lớn giúp đỡ',
    finalQuestion: 'Nếu gặp tình huống này, bước tiếp theo bạn sẽ chọn là gì?' },
];

export const reasons = new Map([
  ['retaliation', 'Sợ bị trả thù, cô lập'],
  ['trouble', 'Ngại phiền phức, sợ bị cho là mách lẻo'],
  ['distrust', 'Không tin người lớn sẽ giải quyết'],
  ['other', 'Lý do khác'],
]);

const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const query = new URLSearchParams(location.search);
export const demo = !firebaseConfig?.apiKey || (localHost && !query.has('firebase'));
if (localHost && !demo) {
  for (const link of document.querySelectorAll('.site-header a')) link.search = '?firebase';
}
const localKey = 'khkt-demo-responses-v1';
const sdkBase = 'https://www.gstatic.com/firebasejs/10.14.1/';
const connections = new Map();

async function connect(role) {
  if (!firebaseConfig) throw new Error('Chưa cấu hình Firebase cho trang này.');
  const [appSdk, authSdk, storeSdk] = await Promise.all([
    import(sdkBase + 'firebase-app.js'),
    import(sdkBase + 'firebase-auth.js'),
    import(sdkBase + 'firebase-firestore.js'),
  ]);
  const app = appSdk.initializeApp(firebaseConfig, role);
  const auth = role === 'admin'
    ? authSdk.initializeAuth(app, { persistence: authSdk.inMemoryPersistence })
    : authSdk.getAuth(app);
  const db = storeSdk.getFirestore(app);
  return { auth, db, authSdk, storeSdk };
}

export function firebase(role) {
  if (!connections.has(role)) {
    connections.set(role, connect(role).catch(error => {
      connections.delete(role);
      throw error;
    }));
  }
  return connections.get(role);
}

function readDemo() {
  return Object.values(JSON.parse(localStorage.getItem(localKey) ?? '{}'));
}

export async function saveResponse(response) {
  if (demo) {
    await navigator.locks.request(localKey, () => {
      const items = JSON.parse(localStorage.getItem(localKey) ?? '{}');
      items[response.session_id] ??= { ...response, timestamp: new Date().toISOString() };
      localStorage.setItem(localKey, JSON.stringify(items));
    });
    return;
  }

  const { auth, db, authSdk, storeSdk } = await firebase('viewer');
  await auth.authStateReady();
  const user = auth.currentUser?.isAnonymous
    ? auth.currentUser
    : (await authSdk.signInAnonymously(auth)).user;
  const ref = storeSdk.doc(db, 'responses', user.uid + '_' + response.session_id);
  // Gửi lại cùng mã lượt vẫn giữ nguyên một bản ghi.
  await storeSdk.runTransaction(db, async transaction => {
    if (!(await transaction.get(ref)).exists()) {
      transaction.set(ref, { ...response, timestamp: storeSdk.serverTimestamp() });
    }
  });
}

export async function signInAdmin(email, password) {
  if (demo) {
    if (password !== '2026') throw new Error('Mã PIN bản thử chưa đúng.');
    return;
  }
  const { auth, db, authSdk, storeSdk } = await firebase('admin');
  const { user } = await authSdk.signInWithEmailAndPassword(auth, email, password);
  try {
    const access = await storeSdk.getDocFromServer(storeSdk.doc(db, 'admins', user.uid));
    const grant = access.data();
    if (grant && grant.active !== false && Date.now() < (grant.expiresAtMs ?? Infinity)) return;
    throw new Error('Tài khoản chưa được cấp quyền quản trị.');
  } catch (error) {
    await authSdk.signOut(auth);
    throw error;
  }
}

export async function signOutAdmin() {
  if (demo) return;
  const { auth, authSdk } = await firebase('admin');
  await authSdk.signOut(auth);
}

export async function watchResponses(onData, onError) {
  if (demo) {
    const update = () => {
      try { onData(readDemo()); }
      catch (error) { onError(error); }
    };
    const onStorage = event => {
      if (event.key === localKey || event.key === null) update();
    };
    window.addEventListener('storage', onStorage);
    update();
    return () => window.removeEventListener('storage', onStorage);
  }
  const { db, storeSdk } = await firebase('admin');
  return storeSdk.onSnapshot(storeSdk.collection(db, 'responses'), snapshot => {
    onData(snapshot.docs.map(document => document.data()));
  }, onError);
}
