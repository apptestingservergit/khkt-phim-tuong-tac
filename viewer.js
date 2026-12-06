import { demo, episodes, reasons, saveResponse } from './firebase-config.js';
import { openEpisode, watchCatalog } from './catalog.js';

const byId = id => document.getElementById(id);
const video = byId('film');
const finalForm = byId('final-form');
const reasonField = byId('reasons');
const status = byId('status');
const mid = byId('mid');
const toggle = byId('toggle');
const submit = byId('submit');
const episodeSelect = byId('episode');
const start = byId('start');
const demoMessage = demo ? 'Bản thử · Câu trả lời lưu trên trình duyệt này.' : '';
let catalog = episodes;
let episode;
let response;
let stage = 'setup';
let allowedTime = 0;
let decisionAt;
let timer;
let objectUrl;

function renderCatalog(entries) {
  const selected = episodeSelect.value;
  catalog = [...episodes, ...entries];
  episodeSelect.replaceChildren(...catalog.map(({ id, title }) => new Option(title, id)));
  if (catalog.some(item => item.id === selected)) episodeSelect.value = selected;
  byId('catalog-status').textContent = '';
}

function onCatalogError(error) {
  console.warn('Danh sách video:', error.code ?? error.message);
  byId('catalog-status').textContent = 'Chưa tải được tập đăng từ trang quản lý. Bạn vẫn có thể chọn tập có sẵn.';
}

renderCatalog([]);
void watchCatalog(renderCatalog, onCatalogError).catch(onCatalogError);
for (const [value, text] of reasons) {
  const label = document.createElement('label');
  const input = document.createElement('input');
  label.className = 'option';
  Object.assign(input, { type: 'radio', name: 'reason', value, required: true });
  label.append(input, text);
  reasonField.append(label);
}
status.textContent = demoMessage;

async function play() {
  try {
    await video.play();
    status.textContent = demoMessage;
  } catch (error) {
    if (error.name !== 'AbortError') status.textContent = 'Chưa phát được video. Hãy bấm Phát để thử lại.';
  }
}

function reset() {
  stage = 'setup';
  clearInterval(timer);
  video.pause();
  video.removeAttribute('src');
  video.load();
  if (objectUrl) {
    URL.revokeObjectURL(objectUrl);
    objectUrl = undefined;
  }
  finalForm.reset();
  reasonField.hidden = reasonField.disabled = true;
  mid.hidden = finalForm.hidden = byId('player').hidden = byId('done').hidden = true;
  byId('setup').hidden = false;
  status.textContent = demoMessage;
  byId('episode').focus();
}

byId('start-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (start.disabled) return;
  episode = catalog.find(item => item.id === episodeSelect.value);
  if (!episode) return;
  response = {
    session_id: 'HS_' + crypto.randomUUID(),
    video_id: episode.id,
    grade: Number(byId('grade').value),
  };
  start.disabled = true;
  let source;
  try {
    if (episode.src) {
      source = episode.src;
    } else {
      status.textContent = 'Đang tải video…';
      source = await openEpisode(episode);
      objectUrl = source;
    }
  } catch (error) {
    console.warn('Tải video:', error.code ?? error.message);
    status.textContent = 'Chưa tải được video. Hãy kiểm tra kết nối và thử lại.';
    return;
  } finally {
    start.disabled = false;
  }
  stage = 'intro';
  allowedTime = 0;
  byId('clock').textContent = '0:00';
  toggle.disabled = false;
  byId('controls').hidden = false;
  byId('setup').hidden = true;
  byId('player').hidden = false;
  byId('episode-title').textContent = episode.title;
  document.querySelector('[data-mid="A"]').textContent = 'A · ' + (episode.choiceA || 'Im lặng cho qua');
  document.querySelector('[data-mid="B"]').textContent = 'B · ' + (episode.choiceB || 'Báo giáo viên / tìm người giúp đỡ');
  finalForm.querySelector('legend').textContent = episode.finalQuestion || 'Sau khi xem, bạn sẽ làm gì?';
  finalForm.querySelector('input[value="B"]').parentElement.lastChild.textContent = ' B · ' + (episode.choiceB || 'Báo giáo viên / tìm người giúp đỡ');
  video.src = source;
  toggle.focus();
  void play();
});

video.addEventListener('loadedmetadata', () => {
  video.closest('.screen').classList.toggle('portrait', video.videoHeight > video.videoWidth);
  if (!(0 < episode.pauseTime && episode.pauseTime < episode.branchBStartTime && episode.branchBStartTime < video.duration)) {
    reset();
    status.textContent = 'Hai mốc phải theo thứ tự và nằm trong thời lượng video.';
  }
});
video.addEventListener('error', () => {
  if (stage !== 'setup') {
    reset();
    status.textContent = 'Không tải được video. Hãy kiểm tra đường dẫn MP4 rồi thử lại.';
  }
});
video.addEventListener('play', () => {
  if (stage === 'decision' || stage === 'final') video.pause();
  toggle.textContent = 'Tạm dừng';
});
video.addEventListener('pause', () => { toggle.textContent = 'Phát'; });
toggle.addEventListener('click', () => {
  if (video.paused) void play();
  else video.pause();
});
video.addEventListener('contextmenu', event => event.preventDefault());
video.addEventListener('seeking', () => {
  if (['intro', 'decision', 'branch'].includes(stage) && Math.abs(video.currentTime - allowedTime) > 0.02) {
    video.currentTime = allowedTime;
  }
});

function askMid() {
  stage = 'decision';
  video.pause();
  allowedTime = episode.pauseTime;
  video.currentTime = allowedTime;
  toggle.disabled = true;
  mid.hidden = false;
  decisionAt = performance.now();
  byId('timer').textContent = '0';
  timer = setInterval(() => {
    byId('timer').textContent = Math.floor((performance.now() - decisionAt) / 1000);
  }, 250);
  mid.querySelector('button').focus();
}

video.addEventListener('timeupdate', () => {
  if (!episode || video.seeking) return;
  const seconds = Math.floor(video.currentTime);
  byId('clock').textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  if (stage === 'intro' && video.currentTime >= episode.pauseTime) askMid();
  else if (stage === 'intro' || stage === 'branch') allowedTime = video.currentTime;
});

for (const button of mid.querySelectorAll('button')) {
  button.addEventListener('click', () => {
    if (stage !== 'decision') return;
    response.mid_choice = button.dataset.mid;
    response.hesitation_seconds = Math.round((performance.now() - decisionAt) / 10) / 100;
    clearInterval(timer);
    stage = 'branch';
    mid.hidden = true;
    toggle.disabled = false;
    if (response.mid_choice === 'B') {
      allowedTime = episode.branchBStartTime;
      video.currentTime = allowedTime;
    }
    toggle.focus();
    void play();
  });
}

video.addEventListener('ended', () => {
  if (stage === 'intro') askMid();
  else if (stage === 'branch') {
    stage = 'final';
    byId('controls').hidden = true;
    finalForm.hidden = false;
    finalForm.querySelector('input').focus();
  }
});

finalForm.addEventListener('change', event => {
  if (event.target.name !== 'final') return;
  const silent = event.target.value === 'A';
  reasonField.hidden = reasonField.disabled = !silent;
  if (!silent) {
    for (const input of reasonField.querySelectorAll('input')) input.checked = false;
  }
});

finalForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (stage !== 'final' || submit.disabled) return;
  const data = new FormData(finalForm);
  const finalChoice = data.get('final');
  const payload = { ...response, final_choice: finalChoice };
  if (finalChoice === 'A') payload.silent_reason = data.get('reason');
  submit.disabled = true;
  for (const field of finalForm.querySelectorAll('fieldset')) field.disabled = true;
  status.textContent = 'Đang lưu câu trả lời…';
  try {
    await saveResponse(payload);
    stage = 'done';
    byId('player').hidden = true;
    byId('done').hidden = false;
    status.textContent = demoMessage;
    byId('done').querySelector('h2').focus();
  } catch (error) {
    console.error(error);
    status.textContent = 'Chưa lưu được câu trả lời. Kiểm tra kết nối rồi bấm Gửi kết quả để thử lại.';
  } finally {
    submit.disabled = false;
    finalForm.querySelector('fieldset').disabled = false;
    reasonField.disabled = finalChoice !== 'A';
  }
});

byId('again').addEventListener('click', reset);
