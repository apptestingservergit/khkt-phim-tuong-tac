import { demo, episodes, reasons, signInAdmin, signOutAdmin, watchResponses } from './firebase-config.js';
import { MAX_VIDEO_BYTES, publishEpisode, videoSource, watchCatalog } from './catalog.js';

const byId = id => document.getElementById(id);
const login = byId('login');
const dashboard = byId('dashboard');
const status = byId('admin-status');
const credential = byId('credential');
const loginButton = byId('login-button');
const filter = byId('filter');
const csvButton = byId('csv');
const publishForm = byId('publish-form');
const publishButton = byId('publish-button');
const publishStatus = byId('publish-status');
const publishList = byId('published-videos');
const sourceType = byId('video-source');
const titles = new Map(episodes.map(({ id, title }) => [id, title]));
const choices = { A: 'A · Im lặng', B: 'B · Tìm người giúp đỡ' };
const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'medium' });
const percentFormat = new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 1 });
const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const reasonColors = ['#155955', '#428186', '#9a6033', '#687997'];
let allResponses = [];
let unsubscribe;
let stopCatalog;
let choiceChart;
let reasonChart;
let pendingEpisodeId;

for (const [id, title] of titles) filter.add(new Option(title, id));
byId('email-field').hidden = demo;
byId('email').required = !demo;
byId('credential-label').textContent = demo ? 'Mã PIN bản thử' : 'Mật khẩu quản trị';
if (demo) credential.inputMode = 'numeric';
login.hidden = false;
status.textContent = demo ? 'Bản thử · Dữ liệu lưu trong trình duyệt này.' : '';

const percent = (count, total) => total ? percentFormat.format(count / total) : '—';
const timestamp = value => value?.toDate?.() ?? (value ? new Date(value) : null);
const titleFor = videoId => titles.get(videoId) ?? videoId;
const rateText = (a, b) => 'A ' + percent(a, a + b) + ' / B ' + percent(b, a + b);

function summarize(list) {
  const mid = { A: 0, B: 0 };
  const final = { A: 0, B: 0 };
  const reasonCounts = new Map([...reasons.keys()].map(key => [key, 0]));
  let switched = 0;
  for (const item of list) {
    mid[item.mid_choice]++;
    final[item.final_choice]++;
    if (item.mid_choice === 'A' && item.final_choice === 'B') switched++;
    if (item.final_choice === 'A' && reasonCounts.has(item.silent_reason)) {
      reasonCounts.set(item.silent_reason, reasonCounts.get(item.silent_reason) + 1);
    }
  }
  return { mid, final, switched, reasonCounts };
}

function renderCharts({ mid, final, reasonCounts }) {
  const reasonData = [...reasonCounts.values()];
  const reasonTotal = reasonData.reduce((sum, count) => sum + count, 0);
  byId('reason-summary').textContent = reasonTotal
    ? [...reasons].map(([key, label]) => label + ' · ' + percent(reasonCounts.get(key), reasonTotal)).join(' | ')
    : 'Chưa có lý do được ghi nhận.';
  byId('reason-chart').parentElement.hidden = !reasonTotal;
  if (!window.Chart) return;

  if (!choiceChart) {
    choiceChart = new window.Chart(byId('choice-chart'), {
      type: 'bar',
      data: {
        labels: ['Giữa phim', 'Cuối phim'],
        datasets: [
          { label: 'A · Im lặng', data: [], backgroundColor: '#9a6033' },
          { label: 'B · Tìm người giúp đỡ', data: [], backgroundColor: '#155955' },
        ],
      },
      options: {
        maintainAspectRatio: false,
        scales: { y: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: 'Số lượt' } } },
        plugins: { tooltip: { callbacks: {
          label(context) {
            const count = context.parsed.y;
            const total = context.chart.data.datasets.reduce((sum, set) => sum + set.data[context.dataIndex], 0);
            return context.dataset.label + ' · ' + count + ' lượt (' + percent(count, total) + ')';
          },
        } } },
      },
    });
  }
  choiceChart.data.datasets[0].data = [mid.A, final.A];
  choiceChart.data.datasets[1].data = [mid.B, final.B];
  choiceChart.update();

  if (!reasonTotal) return;
  if (!reasonChart) {
    reasonChart = new window.Chart(byId('reason-chart'), {
      type: 'doughnut',
      data: { labels: [...reasons.values()], datasets: [{ data: [], backgroundColor: reasonColors }] },
      options: {
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: {
            label(context) {
              const count = context.parsed;
              const total = context.dataset.data.reduce((sum, value) => sum + value, 0);
              return context.label + ' · ' + count + ' lượt (' + percent(count, total) + ')';
            },
          } },
        },
      },
    });
  }
  reasonChart.data.datasets[0].data = reasonData;
  reasonChart.update();
}

function renderRows(list) {
  const rows = document.createDocumentFragment();
  for (const item of list) {
    const row = document.createElement('tr');
    const date = timestamp(item.timestamp);
    const values = [
      item.session_id, titleFor(item.video_id), item.grade, choices[item.mid_choice],
      numberFormat.format(item.hesitation_seconds) + ' s', choices[item.final_choice],
      reasons.get(item.silent_reason) ?? '—', date ? dateFormat.format(date) : '—',
    ];
    for (const value of values) row.insertCell().textContent = value;
    rows.append(row);
  }
  if (!list.length) {
    const row = document.createElement('tr');
    const cell = row.insertCell();
    cell.colSpan = 8;
    cell.textContent = 'Chưa có phản hồi cho bộ lọc này.';
    rows.append(row);
  }
  byId('rows').replaceChildren(rows);
}

function render() {
  const list = filter.value ? allResponses.filter(item => item.video_id === filter.value) : allResponses;
  const counts = summarize(list);
  byId('total').textContent = numberFormat.format(list.length);
  byId('mid-rate').textContent = rateText(counts.mid.A, counts.mid.B);
  byId('final-rate').textContent = rateText(counts.final.A, counts.final.B);
  byId('switch-rate').textContent = percent(counts.switched, counts.mid.A);
  byId('switch-detail').textContent = counts.mid.A ? counts.switched + ' / ' + counts.mid.A + ' lượt chọn A giữa phim' : '';
  csvButton.disabled = allResponses.length === 0;
  renderRows(list);
  renderCharts(counts);
}

function onData(items) {
  for (const item of items) {
    if (titles.has(item.video_id)) continue;
    titles.set(item.video_id, item.video_id);
    filter.add(new Option(item.video_id, item.video_id));
  }
  allResponses = items.sort((a, b) => (timestamp(b.timestamp)?.getTime() ?? 0) - (timestamp(a.timestamp)?.getTime() ?? 0));
  status.textContent = demo ? 'Bản thử · Dữ liệu lưu trong trình duyệt này.' : 'Đang cập nhật theo thời gian thực.';
  render();
}

function onDataError(error) {
  console.error(error);
  allResponses = [];
  render();
  status.textContent = 'Không đọc được phản hồi. Kiểm tra quyền truy cập và kết nối.';
}

function renderCatalog(items) {
  publishList.replaceChildren(...items.map(item => {
    titles.set(item.id, item.title);
    const option = [...filter.options].find(option => option.value === item.id);
    if (option) option.text = item.title;
    else filter.add(new Option(item.title, item.id));
    const entry = document.createElement('li');
    entry.textContent = item.title;
    return entry;
  }));
  publishList.hidden = !items.length;
  render();
}

function onCatalogError(error) {
  console.warn('Danh sách tập đã đăng:', error.code ?? error.message);
  publishStatus.textContent = 'Chưa đọc được danh sách tập đã đăng. Hãy kiểm tra quyền và kết nối.';
}

function updateSourceFields() {
  const fromFile = sourceType.value === 'file';
  byId('file-field').hidden = !fromFile;
  byId('link-field').hidden = fromFile;
  publishForm.elements.video.disabled = !fromFile;
  publishForm.elements.video.required = fromFile;
  publishForm.elements.url.disabled = fromFile;
  publishForm.elements.url.required = !fromFile;
}

function readDuration(src) {
  return new Promise((resolve, reject) => {
    const clip = document.createElement('video');
    clip.preload = 'metadata';
    const timeout = setTimeout(() => finish(new Error('Mất quá nhiều thời gian để đọc thông tin MP4.')), 15000);
    const finish = (error, duration) => {
      clearTimeout(timeout);
      clip.onloadedmetadata = clip.onerror = null;
      clip.removeAttribute('src');
      clip.load();
      if (error) reject(error);
      else resolve(duration);
    };
    clip.onloadedmetadata = () => finish(null, clip.duration);
    clip.onerror = () => finish(new Error('Trình duyệt không đọc được MP4 này.'));
    clip.src = src;
  });
}

updateSourceFields();
sourceType.addEventListener('change', updateSourceFields);
publishForm.addEventListener('input', () => { pendingEpisodeId = undefined; });
publishForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (publishButton.disabled || dashboard.hidden) return;
  const fields = new FormData(publishForm);
  const title = fields.get('title').trim();
  const file = sourceType.value === 'file' ? publishForm.elements.video.files[0] : undefined;
  const pauseTime = Number(fields.get('pause'));
  const branchBStartTime = Number(fields.get('branch'));
  let objectUrl;
  const controls = [...publishForm.elements];
  for (const control of controls) control.disabled = true;
  byId('logout').disabled = true;
  publishStatus.textContent = 'Đang kiểm tra video…';
  try {
    if (!title) throw new Error('Hãy nhập tên tập phim.');
    if (file && (!/\.mp4$/i.test(file.name) || !file.size || file.size > MAX_VIDEO_BYTES)) {
      throw new Error('Chọn tệp MP4 hợp lệ, dung lượng tối đa 6 MiB.');
    }
    const src = file ? (objectUrl = URL.createObjectURL(file)) : videoSource(fields.get('url') ?? '');
    const duration = await readDuration(src);
    if (!Number.isFinite(duration) || !(0 < pauseTime && pauseTime < branchBStartTime && branchBStartTime < duration)) {
      throw new Error('Mốc dừng hỏi phải nhỏ hơn mốc cảnh B, và cả hai phải nằm trong thời lượng video.');
    }
    pendingEpisodeId ??= 'video-' + crypto.randomUUID();
    publishStatus.textContent = 'Đang đăng video…';
    await publishEpisode(pendingEpisodeId, { title, src, pauseTime, branchBStartTime, duration }, file);
    publishForm.reset();
    pendingEpisodeId = undefined;
    publishStatus.textContent = 'Đã đăng “' + title + '”. Học sinh có thể chọn tập này.';
  } catch (error) {
    const message = error.code ? 'Không đăng được video. Kiểm tra quyền và kết nối rồi thử lại.' : error.message;
    publishStatus.textContent = message;
    if (error.code) console.warn('Đăng video:', error.code);
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    for (const control of controls) control.disabled = false;
    byId('logout').disabled = false;
    updateSourceFields();
  }
});

login.addEventListener('submit', async event => {
  event.preventDefault();
  if (loginButton.disabled) return;
  loginButton.disabled = true;
  try {
    await signInAdmin(byId('email').value, credential.value);
    credential.value = '';
    login.hidden = true;
    dashboard.hidden = false;
    status.textContent = 'Đang tải phản hồi…';
    byId('logout').disabled = true;
    await Promise.all([
      watchResponses(onData, onDataError).then(stop => { unsubscribe = stop; }).catch(onDataError),
      watchCatalog(renderCatalog, onCatalogError, 'admin').then(stop => { stopCatalog = stop; }).catch(onCatalogError),
    ]);
  } catch (error) {
    status.textContent = demo ? error.message : 'Đăng nhập chưa thành công. Kiểm tra tài khoản và quyền quản trị.';
  } finally {
    loginButton.disabled = false;
    byId('logout').disabled = false;
  }
});

byId('logout').addEventListener('click', async () => {
  unsubscribe?.();
  unsubscribe = undefined;
  stopCatalog?.();
  stopCatalog = undefined;
  allResponses = [];
  render();
  dashboard.hidden = true;
  login.hidden = false;
  credential.focus();
  try {
    await signOutAdmin();
    status.textContent = demo ? 'Bản thử · Dữ liệu lưu trong trình duyệt này.' : 'Đã đăng xuất.';
  } catch (error) {
    console.error(error);
    status.textContent = 'Firebase chưa xác nhận đăng xuất. Hãy tải lại trang.';
  }
});
filter.addEventListener('change', render);
window.addEventListener('load', () => {
  if (!dashboard.hidden && !choiceChart) render();
});

function csvCell(value) {
  let text = String(value ?? '');
  if (/^[\s]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

csvButton.addEventListener('click', () => {
  const fields = ['session_id', 'video_id', 'grade', 'mid_choice', 'hesitation_seconds', 'final_choice', 'silent_reason', 'silent_reason_label', 'timestamp'];
  const lines = [fields.join(',')];
  for (const item of allResponses) {
    const values = fields.map(field => {
      if (field === 'timestamp') return timestamp(item[field])?.toISOString();
      if (field === 'silent_reason_label') return reasons.get(item.silent_reason);
      return item[field];
    });
    lines.push(values.map(csvCell).join(','));
  }
  const url = URL.createObjectURL(new Blob(['\uFEFF', lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'phan-hoi-phim-tuong-tac.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
