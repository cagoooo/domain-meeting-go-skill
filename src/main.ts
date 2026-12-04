import './style.css';
import skillText from '../skill/SKILL.md?raw';
import refTypes from '../skill/references/meeting-types.md?raw';
import refPhoto from '../skill/references/photo-description.md?raw';
import refFormat from '../skill/references/report-format.md?raw';
import {initUpdateNotify} from './update-notify';
import {MEETING_TYPES, buildDocx, normalizeDate, parsePack, pdfTitle, printableHtml, type ReportData, type ReportPhoto} from './report';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const packInput = $<HTMLTextAreaElement>('packInput');
const packStatus = $<HTMLParagraphElement>('packStatus');
const fArea = $<HTMLInputElement>('fArea');
const fType = $<HTMLSelectElement>('fType');
const fTopic = $<HTMLInputElement>('fTopic');
const fDate = $<HTMLInputElement>('fDate');
const fMembers = $<HTMLInputElement>('fMembers');
const fSummary = $<HTMLTextAreaElement>('fSummary');
const photoInput = $<HTMLInputElement>('photoInput');
const drop = $<HTMLLabelElement>('drop');
const photoList = $<HTMLOListElement>('photoList');
const paper = $<HTMLDivElement>('paper');
const exportStatus = $<HTMLParagraphElement>('exportStatus');
const printable = $<HTMLDivElement>('printable-report');

const MAX_PHOTOS = 4;
const STORE_KEY = 'dmg-skill-composer-v1';

for (const t of MEETING_TYPES) {
  const o = document.createElement('option');
  o.value = o.textContent = t;
  fType.appendChild(o);
}
fType.value = '社群會議紀錄';

interface Slot {
  photo: Omit<ReportPhoto, 'description'> | null;
  description: string;
}
let slots: Slot[] = [];

/* ───────── 狀態保存（文字欄位存在本機，照片不存） ───────── */
function save() {
  try {
    localStorage.setItem(
      STORE_KEY,
      JSON.stringify({
        area: fArea.value, type: fType.value, topic: fTopic.value, date: fDate.value, members: fMembers.value,
        summary: fSummary.value, descriptions: slots.map(s => s.description),
      }),
    );
  } catch { /* 無痕模式等情況忽略 */ }
}
function restore() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (!s) return;
    fArea.value = s.area || '';
    if (MEETING_TYPES.includes(s.type)) fType.value = s.type;
    fTopic.value = s.topic || '';
    fDate.value = s.date || '';
    fMembers.value = s.members || '';
    fSummary.value = s.summary || '';
    slots = (s.descriptions || []).slice(0, MAX_PHOTOS).map((d: string) => ({photo: null, description: d || ''}));
  } catch { /* 忽略壞掉的暫存 */ }
}

/* ───────── 照片 ───────── */
function readPhoto(file: File): Promise<Omit<ReportPhoto, 'description'>> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const max = 1600;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve({dataUrl: c.toDataURL('image/jpeg', 0.88), width: c.width, height: c.height});
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`「${file.name}」無法讀取，請換成 JPG 或 PNG`));
    };
    img.src = url;
  });
}

async function addFiles(files: FileList | File[]) {
  const list = Array.from(files).filter(f => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(f.name));
  let added = 0;
  for (const f of list) {
    // 先填進「只有描述、還沒有照片」的格子，再新增
    let idx = slots.findIndex(s => !s.photo);
    if (idx < 0) {
      if (slots.length >= MAX_PHOTOS) break;
      slots.push({photo: null, description: ''});
      idx = slots.length - 1;
    }
    try {
      slots[idx].photo = await readPhoto(f);
      added++;
    } catch (err) {
      setExport((err as Error).message);
    }
  }
  if (list.length > added && slots.length >= MAX_PHOTOS) setExport(`最多 ${MAX_PHOTOS} 張照片，多的沒有放進來。`);
  renderSlots();
}

photoInput.addEventListener('change', () => {
  if (photoInput.files) addFiles(photoInput.files);
  photoInput.value = '';
});
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('is-over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('is-over'); }));
drop.addEventListener('drop', e => {
  const files = (e as DragEvent).dataTransfer?.files;
  if (files?.length) addFiles(files);
});

function renderSlots() {
  photoList.innerHTML = '';
  slots.forEach((s, i) => {
    const li = document.createElement('li');
    li.className = 'photo-item';
    const thumb = s.photo
      ? `<img src="${s.photo.dataUrl}" alt="照片 ${i + 1}" />`
      : `<label class="thumb-empty">📷<br />放照片 ${i + 1}<input type="file" accept="image/*" data-slot="${i}" /></label>`;
    li.innerHTML = `
      <div class="thumb">${thumb}</div>
      <div class="photo-body">
        <div class="photo-head"><strong>照片 ${i + 1}</strong>
          <span class="photo-tools">
            <button type="button" data-act="up" data-i="${i}" aria-label="往前移" ${i === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" data-act="down" data-i="${i}" aria-label="往後移" ${i === slots.length - 1 ? 'disabled' : ''}>↓</button>
            <button type="button" data-act="del" data-i="${i}" aria-label="移除">✕</button>
          </span>
        </div>
        <textarea rows="3" data-desc="${i}" placeholder="照片描述（貼上資料包會自動填入）"></textarea>
      </div>`;
    (li.querySelector('textarea') as HTMLTextAreaElement).value = s.description;
    photoList.appendChild(li);
  });
  drop.hidden = slots.length >= MAX_PHOTOS && slots.every(s => s.photo);
  update();
}

photoList.addEventListener('input', e => {
  const t = e.target as HTMLTextAreaElement;
  if (t.dataset.desc !== undefined) {
    slots[Number(t.dataset.desc)].description = t.value;
    scheduleUpdate();
  }
});
photoList.addEventListener('change', async e => {
  const t = e.target as HTMLInputElement;
  if (t.dataset.slot !== undefined && t.files?.[0]) {
    try {
      slots[Number(t.dataset.slot)].photo = await readPhoto(t.files[0]);
    } catch (err) {
      setExport((err as Error).message);
    }
    renderSlots();
  }
});
photoList.addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]');
  if (!b) return;
  const i = Number(b.dataset.i);
  if (b.dataset.act === 'del') slots.splice(i, 1);
  if (b.dataset.act === 'up' && i > 0) [slots[i - 1], slots[i]] = [slots[i], slots[i - 1]];
  if (b.dataset.act === 'down' && i < slots.length - 1) [slots[i + 1], slots[i]] = [slots[i], slots[i + 1]];
  renderSlots();
});

/* ───────── 資料包 ───────── */
function applyPack(raw: string) {
  const p = parsePack(raw);
  const got: string[] = [];
  if (p.teachingArea) { fArea.value = p.teachingArea; got.push('領域'); }
  if (p.meetingType) {
    const t = MEETING_TYPES.find(x => p.meetingType!.includes(x)) ?? '其他';
    fType.value = t;
    got.push('類別');
  }
  if (p.meetingTopic) { fTopic.value = p.meetingTopic; got.push('主題'); }
  if (p.meetingDate && /^\d{4}-\d{2}-\d{2}$/.test(p.meetingDate)) { fDate.value = p.meetingDate; got.push('日期'); }
  if (p.communityMembers) { fMembers.value = p.communityMembers; got.push('成員'); }
  if (p.summary) { fSummary.value = p.summary; got.push('總結'); }
  const n = Math.min(p.descriptions.length, MAX_PHOTOS);
  for (let i = 0; i < n; i++) {
    if (!slots[i]) slots[i] = {photo: null, description: ''};
    slots[i].description = p.descriptions[i];
  }
  if (n) got.push(`${n} 段照片描述`);
  renderSlots();
  if (!got.length) {
    packStatus.textContent = '⚠️ 看不懂這段內容。請確認有「【領域共備GO報告資料】」開頭，或請 Gemini「給我完整的報告資料包」。';
    return;
  }
  const missing = slots.filter(s => !s.photo).length;
  packStatus.textContent = `✅ 已填入：${got.join('、')}。` + (missing ? `接著在 ③ 放入 ${missing} 張照片（順序和 Gemini 一樣）。` : '');
}

$<HTMLButtonElement>('parseBtn').addEventListener('click', () => applyPack(packInput.value));
$<HTMLButtonElement>('pasteBtn').addEventListener('click', async () => {
  try {
    const text = await navigator.clipboard.readText();
    if (!text.trim()) { packStatus.textContent = '剪貼簿是空的，請先在 Gemini 按資料包的「複製」。'; return; }
    packInput.value = text;
    applyPack(text);
  } catch {
    packStatus.textContent = '瀏覽器不允許讀取剪貼簿，請在上面的框框按右鍵「貼上」（或 Ctrl+V），再按「套用資料包」。';
    packInput.focus();
  }
});
packInput.addEventListener('paste', () => setTimeout(() => applyPack(packInput.value), 0));

/* ───────── 預覽與匯出 ───────── */
[fArea, fTopic, fMembers, fSummary].forEach(el => el.addEventListener('input', () => scheduleUpdate()));
[fType, fDate].forEach(el => el.addEventListener('change', () => update()));

function collect(): ReportData {
  return {
    teachingArea: fArea.value.trim(),
    meetingType: fType.value,
    meetingTopic: fTopic.value.trim(),
    meetingDate: normalizeDate(fDate.value),
    communityMembers: fMembers.value.trim(),
    photos: slots.filter(s => s.photo).map(s => ({...s.photo!, description: s.description.trim()})),
    summary: fSummary.value.trim(),
  };
}

let timer: number | undefined;
function scheduleUpdate() {
  window.clearTimeout(timer);
  timer = window.setTimeout(update, 300);
}
function update() {
  paper.innerHTML = printableHtml(collect());
  save();
}

function setExport(msg: string) {
  exportStatus.textContent = msg;
}

function check(d: ReportData): string | null {
  const miss: string[] = [];
  if (!d.teachingArea) miss.push('教學領域');
  if (!d.meetingTopic) miss.push('會議主題');
  if (!d.meetingDate) miss.push('會議日期');
  if (!d.communityMembers) miss.push('社群成員');
  if (!d.summary) miss.push('會議總結');
  if (miss.length) return `還缺：${miss.join('、')}。`;
  if (slots.some(s => !s.photo)) return `有 ${slots.filter(s => !s.photo).length} 段描述還沒放照片，請在 ③ 補上或移除。`;
  return null;
}

$<HTMLButtonElement>('wordBtn').addEventListener('click', async () => {
  const d = collect();
  const err = check(d);
  if (err) return setExport('⚠️ ' + err);
  setExport('產生 Word 中…');
  try {
    const {blob, filename} = await buildDocx(d);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    setExport(`✅ 已下載 ${filename}`);
  } catch (e) {
    setExport('Word 產生失敗：' + (e as Error).message);
  }
});

$<HTMLButtonElement>('pdfBtn').addEventListener('click', async () => {
  const d = collect();
  const err = check(d);
  if (err) return setExport('⚠️ ' + err);
  printable.innerHTML = printableHtml(d);
  setExport('🖨️ 列印視窗開啟後，「目的地」選「另存為 PDF」再按儲存。');
  // 等照片解碼與字型載入，避免列印出空白圖
  await Promise.all([
    document.fonts.ready,
    ...Array.from(printable.querySelectorAll('img')).map(img => img.decode().catch(() => {})),
  ]);
  const original = document.title;
  document.title = pdfTitle(d); // 另存 PDF 的預設檔名
  window.addEventListener('afterprint', () => { document.title = original; }, {once: true});
  setTimeout(() => window.print(), 100);
});

$<HTMLButtonElement>('clearBtn').addEventListener('click', () => {
  if (!confirm('確定要清除所有欄位與照片嗎？')) return;
  slots = [];
  [fArea, fTopic, fDate, fMembers, fSummary, packInput].forEach(el => (el.value = ''));
  fType.value = '社群會議紀錄';
  packStatus.textContent = '已清除。';
  renderSlots();
});

restore();
renderSlots();

/* ───────── 複製技能說明（給沒有技能功能的帳號） ───────── */
const copyStatus = $<HTMLParagraphElement>('copyStatus');
$<HTMLButtonElement>('copySkillBtn').addEventListener('click', async () => {
  const body = skillText.replace(/^---[\s\S]*?---\s*/, '');
  const text =
    '請在這次對話中扮演下面這個技能，照它的步驟幫我。看完後只回覆「準備好了，請上傳會議照片並告訴我會議資訊」。\n\n' +
    body +
    '\n\n---\n# 參考檔 references/meeting-types.md\n' + refTypes +
    '\n\n---\n# 參考檔 references/photo-description.md\n' + refPhoto +
    '\n\n---\n# 參考檔 references/report-format.md\n' + refFormat;
  try {
    await navigator.clipboard.writeText(text);
    copyStatus.textContent = '✅ 已複製！到 Gemini 貼上送出，再上傳會議照片。';
  } catch {
    copyStatus.textContent = '瀏覽器不允許自動複製，請按「看 SKILL.md 原文」手動全選複製。';
  }
});


initUpdateNotify();
