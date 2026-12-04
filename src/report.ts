// 報告資料：解析 Gemini 的「報告資料包」、產生 Word、產生列印（PDF）版面
// 版面與「領域共備GO」網站（cagoooo/domain-meeting-go）的匯出一致
import {
  AlignmentType,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';

export const MEETING_TYPES = ['備課會議', '觀課紀錄', '議課總整理', '講座研討報告', '社群會議紀錄', '其他'] as const;

export interface ReportPhoto {
  dataUrl: string; // JPEG data URL
  width: number;
  height: number;
  description: string;
}

export interface ReportData {
  teachingArea: string;
  meetingType: string;
  meetingTopic: string;
  meetingDate: string; // YYYY-MM-DD
  communityMembers: string;
  photos: ReportPhoto[];
  summary: string;
}

export interface ParsedPack {
  teachingArea?: string;
  meetingType?: string;
  meetingTopic?: string;
  meetingDate?: string;
  communityMembers?: string;
  descriptions: string[];
  summary?: string;
}

const FIELD_LABELS: Record<string, keyof ParsedPack> = {
  教學領域: 'teachingArea',
  會議類別: 'meetingType',
  會議主題: 'meetingTopic',
  會議日期: 'meetingDate',
  社群成員: 'communityMembers',
};

/** 解析報告資料包；容許前後多了說明文字或 ``` 圍欄 */
export function parsePack(raw: string): ParsedPack {
  const text = raw.replace(/\r\n?/g, '\n').replace(/^\s*```[^\n]*$/gm, '');
  const out: ParsedPack = {descriptions: []};
  const start = text.indexOf('【領域共備GO報告資料】');
  const body = start >= 0 ? text.slice(start + '【領域共備GO報告資料】'.length) : text;
  // 以【標籤】切段
  const parts = body.split(/【([^】\n]+)】/);
  // parts[0] = 基本資訊區；之後為 [標籤, 內容, 標籤, 內容 ...]
  for (const line of parts[0].split('\n')) {
    const m = line.match(/^\s*([^：:]+)[：:]\s*(.*)$/);
    if (!m) continue;
    const key = FIELD_LABELS[m[1].trim()];
    if (key && key !== 'descriptions') (out as unknown as Record<string, string>)[key] = m[2].trim();
  }
  for (let i = 1; i < parts.length; i += 2) {
    const label = parts[i].trim().replace(/\s+/g, '');
    const content = (parts[i + 1] ?? '').trim();
    const pm = label.match(/^照片(\d+)$/);
    if (pm) out.descriptions[Number(pm[1]) - 1] = content.replace(/\s*\n\s*/g, '');
    else if (label === '會議總結') out.summary = content;
  }
  out.descriptions = Array.from(out.descriptions, d => d ?? '');
  if (out.meetingDate) out.meetingDate = normalizeDate(out.meetingDate);
  return out;
}

export function normalizeDate(s: string): string {
  const m = s.match(/(\d{4})\D{1,3}(\d{1,2})\D{1,3}(\d{1,2})/);
  if (!m) return s.trim();
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}

function dateParts(iso: string) {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? {y: m[1], m: m[2], d: m[3]} : null;
}

export const reportTitle = (type: string) => (type === '其他' ? '教師會議研究報告' : `${type}成果報告`);
export const displayTopic = (d: ReportData) => (d.meetingType === '其他' ? d.meetingTopic : `${d.meetingType} - ${d.meetingTopic}`);
export const memberList = (s: string) => s.split(/[，,、\s]+/).filter(m => m.trim() !== '');

const safeName = (s: string) => s.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '＿').trim().replace(/[. ]+$/g, '');

function todayStamp() {
  const t = new Date();
  return `${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, '0')}${String(t.getDate()).padStart(2, '0')}`;
}

export function pdfTitle(d: ReportData) {
  return [d.meetingDate || '未填日期', d.teachingArea || '未填領域', d.meetingTopic || '會議紀錄'].map(safeName).join('_');
}

/* ───────────────────────── Word ───────────────────────── */

function dataUrlToBytes(dataUrl: string) {
  const bin = atob(dataUrl.split(',')[1]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function inlineRuns(text: string, base: {bold?: boolean} = {}) {
  return text
    .split(/(\*\*.*?\*\*)/)
    .filter(p => p !== '')
    .map(p => (p.startsWith('**') && p.endsWith('**') && p.length > 4 ? new TextRun({text: p.slice(2, -2), bold: true}) : new TextRun({text: p, ...base})));
}

function markdownToDocx(text: string) {
  const els: Paragraph[] = [];
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (!t) {
      els.push(new Paragraph({children: [new TextRun('')]}));
      continue;
    }
    if (t.startsWith('### ')) {
      els.push(new Paragraph({children: [new TextRun({text: t.slice(4).replace(/\*\*/g, ''), bold: true, size: 28, color: '2c3e50'})], heading: HeadingLevel.HEADING_3, spacing: {before: 300, after: 150}}));
      continue;
    }
    if (t.startsWith('## ')) {
      els.push(new Paragraph({children: [new TextRun({text: t.slice(3).replace(/\*\*/g, ''), bold: true, size: 32, color: '1a252f'})], heading: HeadingLevel.HEADING_2, spacing: {before: 400, after: 200}}));
      continue;
    }
    const ordered = /^\d+\.\s/.test(t);
    const unordered = /^[*+-]\s/.test(t);
    if (ordered || unordered) {
      const content = t.replace(/^(\d+\.|[*+-])\s/, '');
      // 編號條列保留原本的數字（網站原版會把數字吃掉，這裡補回來比較好讀）
      const prefix = ordered ? t.match(/^\d+\./)![0] + ' ' : '';
      els.push(new Paragraph({children: [...(prefix ? [new TextRun(prefix)] : []), ...inlineRuns(content)], bullet: unordered ? {level: 0} : undefined, indent: {left: 720}, spacing: {before: 80, after: 80}}));
      continue;
    }
    els.push(new Paragraph({children: inlineRuns(t), spacing: {before: 120, after: 120}}));
  }
  return els;
}

function fitBox(w: number, h: number, maxW = 280, maxH = 180) {
  const s = Math.min(maxW / w, maxH / h);
  return {width: Math.round(w * s), height: Math.round(h * s)};
}

export async function buildDocx(d: ReportData): Promise<{blob: Blob; filename: string}> {
  const photoCell = (p?: ReportPhoto) =>
    p
      ? new TableCell({
          width: {size: 50, type: WidthType.PERCENTAGE},
          verticalAlign: VerticalAlign.CENTER,
          margins: {top: 100, bottom: 100, left: 100, right: 100},
          children: [new Paragraph({alignment: AlignmentType.CENTER, children: [new ImageRun({type: 'jpg', data: dataUrlToBytes(p.dataUrl), transformation: fitBox(p.width, p.height)})]})],
        })
      : new TableCell({width: {size: 50, type: WidthType.PERCENTAGE}, children: [new Paragraph({children: [new TextRun('')]})]});
  const descCell = (p?: ReportPhoto) =>
    new TableCell({
      width: {size: 50, type: WidthType.PERCENTAGE},
      shading: {fill: 'f8f9fa'},
      margins: {top: 120, bottom: 120, left: 140, right: 140},
      children: [new Paragraph({spacing: {before: 60, after: 60}, children: p ? [new TextRun({text: '說明：', bold: true, color: '495057'}), new TextRun({text: p.description || ''})] : [new TextRun('')]})],
    });

  const photoRows: TableRow[] = [];
  for (let i = 0; i < d.photos.length; i += 2) {
    const a = d.photos[i];
    const b = d.photos[i + 1];
    photoRows.push(new TableRow({children: [photoCell(a), photoCell(b)]}));
    photoRows.push(new TableRow({children: [descCell(a), descCell(b)]}));
  }

  const dp = dateParts(d.meetingDate);
  const infoRow = (label: string, value: string, first = false) =>
    new TableRow({
      children: [
        new TableCell({...(first ? {width: {size: 25, type: WidthType.PERCENTAGE}} : {}), shading: {fill: 'f8f9fa'}, children: [new Paragraph({alignment: AlignmentType.CENTER, children: [new TextRun({text: label, bold: true, color: '495057'})]})]}),
        new TableCell({...(first ? {width: {size: 75, type: WidthType.PERCENTAGE}} : {}), children: [new Paragraph({text: value, alignment: AlignmentType.LEFT})]}),
      ],
    });

  const doc = new Document({
    sections: [
      {
        properties: {page: {margin: {top: 1440, bottom: 1440, left: 1440, right: 1440}}},
        children: [
          new Paragraph({text: `領域共備GO - ${reportTitle(d.meetingType)}`, heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER, spacing: {after: 500}}),
          new Table({
            width: {size: 100, type: WidthType.PERCENTAGE},
            margins: {top: 100, bottom: 100, left: 100, right: 100},
            rows: [
              infoRow('教學領域', d.teachingArea, true),
              infoRow('會議主題', displayTopic(d)),
              infoRow('會議日期', dp ? `${dp.y}年${dp.m}月${dp.d}日` : d.meetingDate),
              infoRow('社群成員', d.communityMembers),
            ],
          }),
          new Paragraph({text: '與會人員簽到表', heading: HeadingLevel.HEADING_2, spacing: {before: 600, after: 300}}),
          new Table({
            width: {size: 100, type: WidthType.PERCENTAGE},
            rows: [
              new TableRow({
                children: [
                  new TableCell({width: {size: 30, type: WidthType.PERCENTAGE}, shading: {fill: 'e9ecef'}, children: [new Paragraph({alignment: AlignmentType.CENTER, children: [new TextRun({text: '姓名', bold: true, size: 28})]})]}),
                  new TableCell({width: {size: 35, type: WidthType.PERCENTAGE}, shading: {fill: 'e9ecef'}, children: [new Paragraph({alignment: AlignmentType.CENTER, children: [new TextRun({text: '簽到', bold: true, size: 28})]})]}),
                  new TableCell({width: {size: 35, type: WidthType.PERCENTAGE}, shading: {fill: 'e9ecef'}, children: [new Paragraph({alignment: AlignmentType.CENTER, children: [new TextRun({text: '簽退', bold: true, size: 28})]})]}),
                ],
              }),
              ...memberList(d.communityMembers).map(
                m =>
                  new TableRow({
                    children: [
                      new TableCell({verticalAlign: VerticalAlign.CENTER, children: [new Paragraph({alignment: AlignmentType.CENTER, spacing: {before: 200, after: 200}, children: [new TextRun({text: m, size: 32, bold: true})]})]}),
                      new TableCell({children: [new Paragraph({spacing: {before: 600, after: 600}})]}),
                      new TableCell({children: [new Paragraph({spacing: {before: 600, after: 600}})]}),
                    ],
                  }),
              ),
            ],
          }),
          new Paragraph({text: '照片紀錄', heading: HeadingLevel.HEADING_2, spacing: {before: 400, after: 200}}),
          ...(photoRows.length ? [new Table({width: {size: 100, type: WidthType.PERCENTAGE}, rows: photoRows})] : []),
          new Paragraph({text: '會議總結', heading: HeadingLevel.HEADING_2, spacing: {before: 400, after: 200}}),
          ...markdownToDocx(d.summary),
        ],
      },
    ],
  });
  const blob = await Packer.toBlob(doc);
  return {blob, filename: `會議報告_${safeName(displayTopic(d))}_${todayStamp()}.docx`};
}

/* ───────────────────────── 列印（PDF） ───────────────────────── */

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]!);
const inlineHtml = (t: string) =>
  t
    .split(/(\*\*[^*]+\*\*)/g)
    .map(p => (p.startsWith('**') && p.endsWith('**') && p.length > 4 ? `<strong>${esc(p.slice(2, -2))}</strong>` : esc(p)))
    .join('');

export function summaryToJournalHtml(md: string) {
  const out: string[] = [];
  let buf: string[] = [];
  const flush = () => {
    if (buf.length) out.push(`<p class="j-p">${inlineHtml(buf.join(' '))}</p>`);
    buf = [];
  };
  for (const raw of md.split('\n')) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    if (line.startsWith('## ')) { flush(); out.push(`<h2 class="j-h2">${inlineHtml(line.slice(3))}</h2>`); }
    else if (line.startsWith('### ')) { flush(); out.push(`<h3 class="j-h3">${inlineHtml(line.slice(4))}</h3>`); }
    else if (/^\d+\.\s/.test(line)) { flush(); out.push(`<li class="j-li j-li--num">${inlineHtml(line.replace(/^\d+\.\s/, ''))}</li>`); }
    else if (/^[*+-]\s/.test(line)) { flush(); out.push(`<li class="j-li">${inlineHtml(line.replace(/^[*+-]\s/, ''))}</li>`); }
    else buf.push(line);
  }
  flush();
  return out.join('');
}

export function journalHtml(d: ReportData) {
  const area = d.teachingArea || '本領域';
  const topic = d.meetingTopic || '本次會議主題';
  return `<article class="journal">
  <div class="j-masthead">
    <div class="j-row"><div>${esc(d.meetingDate)}</div><div class="j-brand">領域共備 GO · 期刊版</div><div>AI Synopsis</div></div>
    <h1 class="j-h1">${esc(topic)}</h1>
    <div class="j-byline"><span>領域 / <strong>${esc(area)}</strong></span><span>類別 / <strong>${esc(d.meetingType || '—')}</strong></span><span>協作 / <strong>${esc(d.communityMembers || '—')}</strong></span></div>
  </div>
  <div class="j-lede"><span class="j-dropcap">本</span>次社群會議以「${esc(topic)}」為核心主題，由 ${esc(area)} 領域教師共同備課，討論面向涵蓋課程設計、教學策略與後續評量規劃；以下為由 AI 整理之專業會議紀錄。</div>
  <div class="j-cols">${summaryToJournalHtml(d.summary)}</div>
  <div class="j-foot"><span>— END —</span><span>由 Gemini 整理 · 教師複校</span></div>
</article>`;
}

export function printableHtml(d: ReportData) {
  const dp = dateParts(d.meetingDate);
  const info = [
    ['教學領域', d.teachingArea],
    ['會議主題', d.meetingTopic],
    ['會議日期', dp ? `${dp.y} 年 ${dp.m} 月 ${dp.d} 日` : d.meetingDate],
    ['社群成員', d.communityMembers],
  ]
    .map(([k, v]) => `<tr><td class="pr-k">${k}：</td><td class="pr-v">${esc(v)}</td></tr>`)
    .join('');
  const members = memberList(d.communityMembers)
    .map(m => `<tr><td class="pr-name">${esc(m)}</td><td class="pr-sign"></td><td class="pr-sign"></td></tr>`)
    .join('');
  let photoRows = '';
  for (let i = 0; i < d.photos.length; i += 2) {
    const a = d.photos[i];
    const b = d.photos[i + 1];
    const img = (p?: ReportPhoto) => `<td class="pr-photo">${p ? `<img src="${p.dataUrl}" alt="" />` : ''}</td>`;
    const desc = (p?: ReportPhoto) => `<td class="pr-desc">${p ? `<strong>說明：</strong>${esc(p.description || '')}` : ''}</td>`;
    photoRows += `<tr class="photo-row">${img(a)}${img(b)}</tr><tr class="desc-row">${desc(a)}${desc(b)}</tr>`;
  }
  return `
  <div class="pr-head"><h1>領 域 共 備 G O</h1><div>教師專業社群協力發展成果報告</div></div>
  <div class="pr-title"><h2>${esc(reportTitle(d.meetingType))}</h2><div class="pr-bar"></div></div>
  <div class="pdf-section pr-box pr-box--info"><h3 class="pr-h3 pr-h3--blue">基本資訊 Basic Information</h3><table class="pr-info"><tbody>${info}</tbody></table></div>
  <div class="pdf-section pr-box"><h3 class="pr-h3 pr-h3--green">與會人員簽到表 Attendance</h3>
    <table class="pr-att"><thead><tr><th style="width:30%">姓名</th><th style="width:35%">簽到 Sign In</th><th style="width:35%">簽退 Sign Out</th></tr></thead><tbody>${members}</tbody></table></div>
  ${d.photos.length ? `<div class="pr-gallery"><h3 class="pr-h3 pr-h3--amber">活動照片記錄 Field Gallery</h3><table class="photo-grid-table"><tbody>${photoRows}</tbody></table></div>` : ''}
  ${d.summary ? `<section class="pdf-summary-wrapper">${journalHtml(d)}</section>` : ''}
  <div class="pr-credit">
    <div class="pr-credit__main">Made with <span class="pr-heart">♥</span> by <a href="https://cagoooo.github.io/Akai/">阿凱老師</a></div>
    <div class="pr-credit__sub">CAGOOOO.GITHUB.IO / DOMAIN-MEETING-GO</div>
    <div class="pr-credit__sub">本報告由「領域共備GO」Gemini 技能協助產生 · 僅供教育研究與內部紀錄使用</div>
  </div>`;
}
