/* Audit OCR text in small contextual batches, preserving coverage and source occurrences. */
(function (root) {
  'use strict';
  const compact = value => String(value || '').normalize('NFC').replace(/ำ/g, 'ํา').replace(/\s/g, '');
  const spellingText = value => compact(value).replace(/[ๆ\p{P}]/gu, '');
  // Correct form labels must not become model-generated spelling edits.
  const protectedSpelling = value => ['นามสกุล','ทะเบียน'].includes(spellingText(value));
  const validBox = b => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite) &&
    b[0] >= 0 && b[1] >= 0 && b[2] <= 1000 && b[3] <= 1000 && b[2] > b[0] && b[3] > b[1];

  // Spelling review must preserve valid variants, names, and currency units.
  function reviewCorrection(wrong, correct, context='') {
    const a=spellingText(wrong),b=spellingText(correct);
    if(a===b || protectedSpelling(wrong))return null;
    if(a.includes('สิทธิ') && a.replace(/สิทธิ์/g,'สิทธิ')===b.replace(/สิทธิ์/g,'สิทธิ'))return null;
    if(/(?:^|\s)บริษัท|จำกัด|มหาชน|Public Company|Company Limited|\bCo\.?[ ,]+Ltd\b/i.test(context))return null;
    if(/^baht$/i.test(a))return null;
    if(/^bath$/i.test(b) && /บาท|มูลค่า|จำนวนเงิน|Total Amount|Currency|Baht/i.test(context)){
      correct='Baht';if(a.toLowerCase()==='baht')return null;
    }
    return {wrong,correct};
  }

  function plan(payload, {batchSize=3,maxChars=450} = {}) {
    const rows = payload.regions.map((region, index) => ({...region, index}));
    const eligible = rows.filter(row => compact(row.text) && validBox(row.bbox));
    const batches = [];
    let batch = [], chars = 0;
    for (const row of eligible) {
      if (batch.length && (batch.length >= batchSize || chars + row.text.length > maxChars)) {
        batches.push(batch); batch = []; chars = 0;
      }
      batch.push(row); chars += row.text.length;
    }
    if (batch.length) batches.push(batch);
    return {rows, batches};
  }

  function parse(result, rows) {
    if (Array.isArray(result)) result = result[0];
    if (result && Array.isArray(result.lines)) {
      const corrections = [], checked = [];
      const counts = new Map();
      for (const row of result.lines) counts.set(row?.id, (counts.get(row?.id) || 0) + 1);
      for (const line of result.lines) {
        const row = rows.find(row => row.index === line?.id);
        if (!row || counts.get(line.id) !== 1 || !Array.isArray(line.corrections)) continue;
        let valid = true;
        const accepted = [];
        for (const correction of line.corrections) {
          const {wrong, correct} = correction || {};
          if (typeof wrong !== 'string' || typeof correct !== 'string' || !wrong || !correct ||
              !row.text.includes(wrong) || wrong.length > 100 || correct.length > 100) { valid = false; continue; }
          const starts = [...row.text.matchAll(new RegExp(wrong.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gu'))].map(match => match.index);
          if (!starts.some(start => !/^[\p{M}]/u.test(row.text.slice(start + wrong.length)))) continue;
          const reviewed=reviewCorrection(wrong,correct,row.text);
          if(reviewed)accepted.push({...reviewed,indices:[row.index]});
        }
        if (valid) { checked.push(row.index); corrections.push(...accepted); }
      }
      return {corrections, checked};
    }
    if (!result || typeof result.html !== 'string') throw Error('บริการไม่ส่งผลตรวจกลับมา');
    const doc = new DOMParser().parseFromString(result.html, 'text/html');
    const corrections = [];
    for (const li of doc.querySelectorAll('.correction-panel li')) {
      const wrong = li.querySelector('mark')?.textContent.trim();
      const correct = li.querySelector('b')?.textContent.trim();
      if (!wrong || !correct || protectedSpelling(wrong) || spellingText(wrong) === spellingText(correct)) continue;
      // A model cannot invent a source word or place a crop's correction elsewhere.
      const indices = rows.filter(row => compact(row.text).includes(compact(wrong))).map(row => row.index);
      const reviewed=reviewCorrection(wrong,correct,rows.filter(row=>indices.includes(row.index)).map(row=>row.text).join(' '));
      if(indices.length && reviewed)corrections.push({...reviewed,indices});
    }
    const coverage = result.lineCoverage;
    const unchecked = coverage?.unchecked;
    const trusted = coverage?.total === rows.length && Array.isArray(unchecked) &&
      unchecked.every(i => Number.isInteger(i) && i >= 0 && i < rows.length) &&
      new Set(unchecked).size === unchecked.length &&
      coverage.checked === rows.length - unchecked.length;
    // A successful HTTP request is not evidence that every line was checked.
    const checked = trusted ? rows.filter((row, i) => !unchecked.includes(i)).map(row => row.index) : [];
    return {corrections, checked};
  }

  async function audit(payload, request, {signal, onProgress = () => {}, batchSize=3, maxChars=450} = {}) {
    const {rows, batches} = plan(payload, {batchSize,maxChars});
    const checked = new Set(), corrections = new Map();
    const failures = [];
    let completed = 0;
    async function submit(batch) {
      signal?.throwIfAborted();
      try {
        const result = parse(await request(batch), batch);
        for (const index of result.checked) checked.add(index);
        for (const correction of result.corrections) {
          const key = JSON.stringify([correction.wrong, correction.correct, correction.indices]);
          corrections.set(key, correction);
        }
      } catch (error) {
        signal?.throwIfAborted();
        failures.push(String(error.message || error));
      }
      onProgress({checked: checked.size, total: rows.length, completed: ++completed});
    }
    async function pool(queue) {
      let cursor = 0;
      await Promise.all(Array.from({length: Math.min(1, queue.length)}, async () => {
        while (cursor < queue.length) await submit(queue[cursor++]);
      }));
    }
    await pool(batches);
    // Retry missing coverage once in smaller groups; never silently mark it complete.
    const pending = rows.filter(row => !checked.has(row.index) && validBox(row.bbox) && compact(row.text));
    const retries = [];
    for (let i = 0; i < pending.length; i += 3) retries.push(pending.slice(i, i + 3));
    await pool(retries);
    return {corrections: [...corrections.values()], total: rows.length,
      checked: checked.size, unchecked: rows.filter(row => !checked.has(row.index)).map(row => row.index), failures};
  }

  function render(report, imageUrl) {
    const doc = new DOMParser().parseFromString('<!doctype html><html><head></head><body></body></html>', 'text/html');
    const style = doc.createElement('style');
    style.textContent = 'body{font:16px Arial,Tahoma,sans-serif;margin:0;padding:12px;color:#172033}.wrapper{position:relative;container-type:inline-size;line-height:0}.wrapper img{display:block;width:100%;height:auto}.correction-panel{margin-top:16px}';
    doc.head.append(style);
    const coverage = doc.createElement('p');
    coverage.textContent = 'AI ตรวจได้ชัด ' + report.checked + ' จาก ' + report.total + ' บรรทัด';
    const wrapper = doc.createElement('div'); wrapper.className = 'wrapper';
    const image = doc.createElement('img'); image.src = imageUrl; wrapper.append(image);
    const panel = doc.createElement('section'); panel.className = 'correction-panel';
    const heading = doc.createElement('h3'); heading.textContent = 'คำแนะนำที่ต้องตรวจทาน';
    const list = doc.createElement('ul');
    for (const correction of report.corrections) {
      const li = doc.createElement('li'), mark = doc.createElement('mark'), bold = doc.createElement('b');
      li.dataset.ocrRegionIndices = JSON.stringify(correction.indices);
      mark.textContent = correction.wrong; bold.textContent = correction.correct;
      li.append(mark, doc.createTextNode(' → '), bold); list.append(li);
    }
    if (report.checked !== report.total && report.failures?.length) {
      const failure = doc.createElement('p'); failure.className = 'context-audit-service-error';
      failure.textContent = 'บริการตรวจคำผิดยังตรวจไม่ครบ กรุณาลองส่งตรวจอีกครั้ง';
      panel.append(failure);
    }
    panel.append(heading, list); doc.body.append(coverage, wrapper, panel);
    return {html: '<!doctype html>' + doc.documentElement.outerHTML,
      correctionCount: report.corrections.length,
      incomplete: report.checked !== report.total,
      lineCoverage: {total: report.total, checked: report.checked, unchecked: report.unchecked}};
  }

  function localRequest(signal, endpoint = '/proofread', documentContext = '') {
    return async rows => {
      signal?.throwIfAborted();
      for (let attempt = 0; attempt < 4; attempt++) {
        signal?.throwIfAborted();
        const response = await fetch(endpoint, {
          method: 'POST', headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({lines: rows.map(row => ({id: row.index, text: row.text})),...(documentContext?{document_context:documentContext}:{})}),
          signal: AbortSignal.any([signal, AbortSignal.timeout(150_000)].filter(Boolean)),
        });
        if (response.status === 429 && attempt < 3) {
          await new Promise((resolve, reject) => {
            const abort = () => { clearTimeout(timer); reject(signal.reason); };
            const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve(); }, Math.max(5000 * 2 ** attempt, Math.min(60, Number(response.headers?.get?.('Retry-After')) || 0) * 1000));
            signal?.addEventListener('abort', abort, {once:true});
          });
          continue;
        }
        if (!response.ok) throw Error('บริการตรวจคำผิด HTTP ' + response.status);
        return response.json();
      }
    };
  }

  async function run(file, payload, {signal, onProgress} = {}) {
    const request = localRequest(signal);
    const report = await audit(payload, request, {signal, onProgress});
    signal?.throwIfAborted();
    const imageUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader(); reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error); reader.readAsDataURL(file);
    });
    return render(report, imageUrl);
  }
  function markDocumentText(doc, payload, report) {
    const original = doc.createElement('pre');
    original.className = 'document-original-text';
    original.style.cssText = 'white-space:pre-wrap;line-height:1.8;font:inherit';
    const rows = payload.regions || [];
    rows.forEach((row, index) => {
      if (index) original.append(doc.createTextNode('\n'));
      const matches = [];
      for (const correction of report.corrections) {
        if (Array.isArray(correction.indices) && !correction.indices.includes(index)) continue;
        const {wrong, correct} = correction;
        const start = row.text.indexOf(wrong);
        if (start < 0 || row.text.indexOf(wrong, start + wrong.length) >= 0 || spellingText(wrong) === spellingText(correct)) continue;
        matches.push({start, end:start + wrong.length, correct});
      }
      matches.sort((a,b) => a.start - b.start || b.end - a.end);
      let cursor = 0;
      for (const match of matches) {
        if (match.start < cursor) continue;
        original.append(doc.createTextNode(row.text.slice(cursor, match.start)));
        const mark = doc.createElement('span'); mark.className = 'document-word';
        mark.textContent = row.text.slice(match.start, match.end);
        mark.title = match.correct; mark.dataset.correction = match.correct;
        mark.tabIndex = 0; mark.setAttribute('aria-label', mark.textContent + ' → ' + match.correct);
        original.append(mark); cursor = match.end;
      }
      original.append(doc.createTextNode(row.text.slice(cursor)));
    });
    if (!rows.length) original.textContent = payload.text;
    return original;
  }

  // Some embedded Thai fonts encode the upper component of sara am as a semicolon.
  // Legacy Thai font positional glyphs represent the same letters/marks, not spelling edits.
  const thaiPdfPua=[0x0e10,0x0e34,0x0e35,0x0e36,0x0e37,0x0e48,0x0e49,0x0e4a,0x0e4b,0x0e4c,0x0e48,0x0e49,0x0e4a,0x0e4b,0x0e4c,0x0e0d,0x0e31,0x0e4d,0x0e47,0x0e48,0x0e49,0x0e4a,0x0e4b,0x0e4c,0x0e38,0x0e39,0x0e3a];
  const pdfLiteral = text => String(text||'').replace(/[\uf700-\uf71a]/gu,ch=>String.fromCodePoint(thaiPdfPua[ch.codePointAt(0)-0xf700])).replace(/;า/g,'ำ').replace(/;/g,'').normalize('NFC');
  function documentAuditPayload(payload){
    if(typeof payload.source_text!=='string'||!/[\uf700-\uf71a]/u.test(payload.source_text))return payload;
    const text=pdfLiteral(payload.source_text);
    const lines=text.split(/\r?\n/u).map(t=>t.trim()).filter(Boolean);
    return {...payload,text,regions:lines.map(text=>({text,bbox:[0,0,1000,1000]}))};
  }
  function verifyPdfReport(report, payload) {
    if (typeof payload.source_text !== 'string' || !payload.source_text.trim()) return report;
    const source=compact(pdfLiteral(payload.source_text));
    const candidates=[...report.corrections];
    // Recover high-confidence missing letters/tones from literal PDF text that OCR may repair.
    for(const [wrong,correct,pattern] of [
      ['กำนด','กำหนด',/กำนด(?=ชำระ|การ|ส่ง|ไว้|วัน|เวลา|\s|$)/u],
      ['ทัง','ทั้ง',/ทัง(?=หมด|สิ้น|สอง|สาม|หลาย|นี้|นั้น)/u],
      ['ล่ะเอียด','ละเอียด',/(?:ราย|รำย)ล่ะเอียด/u],
    ]){
      if(pattern.test(pdfLiteral(payload.source_text).replace(/\s/g,''))&&!candidates.some(c=>c.wrong===wrong&&c.correct===correct)){
        candidates.push({wrong,correct,indices:[]});
      }
    }
    const corrections=candidates.filter(c=>{
      const word=compact(c.wrong);
      if(/^[\x00-\x7f]+$/.test(word)){
        const literal=word.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
        return new RegExp('(^|[^a-z0-9])'+literal+'(?![a-z0-9])','i').test(payload.source_text);
      }
      let start=source.indexOf(word);
      while(start>=0){
        if(!/^[\p{M}]/u.test(source.slice(start+word.length)))return true;
        start=source.indexOf(word,start+Math.max(1,word.length));
      }
      return false;
    });
    return {...report,corrections,sourceVerified:true,
      unverifiedCount:candidates.length-corrections.length};
  }

  async function runDocument(file, {signal, onProgress} = {}) {
    const form = new FormData(); form.append('fileA', file);
    const response = await fetch('/document/text', {method:'POST', body:form,
      signal:AbortSignal.any([signal, AbortSignal.timeout(180_000)].filter(Boolean))});
    const payload = await response.json();
    if (!response.ok) throw Error(payload.error || 'อ่านเอกสารไม่สำเร็จ');
    const auditPayload=documentAuditPayload(payload);
    const textContext=String(auditPayload.text||'');
    const documentContext=textContext.length<=6000?textContext:textContext.slice(0,2990)+'\n…\n'+textContext.slice(-2990);
    const report = verifyPdfReport(await audit(auditPayload, localRequest(signal, '/document/proofread',documentContext), {signal,onProgress,batchSize:6,maxChars:1800}),payload);
    const result = render(report, '');
    const doc = new DOMParser().parseFromString(result.html, 'text/html');
    doc.querySelector('.wrapper').remove();
    doc.body.classList.add('document-hover-view');
    if(report.sourceVerified){
      doc.body.dataset.sourceTextVerified='true';
      const note=doc.createElement('p');
      note.textContent='คำแนะนำ '+report.corrections.length+' รายการที่พบคำเดิมในชั้นข้อความ PDF ต้นฉบับ · ไม่นับอีก '+report.unverifiedCount+' รายการที่ยังยืนยันกับต้นฉบับไม่ได้';
      doc.querySelector('.correction-panel').before(note);
    }
    const style = doc.createElement('style');
    style.textContent = '.document-word{position:relative;background:rgba(239,68,68,.28);text-decoration:none;border-radius:2px;cursor:help}.document-word:hover::after,.document-word:focus::after{content:attr(data-correction);position:absolute;bottom:100%;left:0;z-index:10;background:#fff;color:#172033;border:1px solid #dc2626;border-radius:4px;padding:3px 7px;white-space:nowrap;text-decoration:none;font:16px/1.5 Arial,Tahoma,sans-serif}';
    doc.head.append(style);
    if (/\.pdf$/i.test(file.name) || /pdf/i.test(file.type)) {
      const preview = doc.createElement('div'); preview.className='pdf-overlay-viewer';
      const bytes = new Uint8Array(await file.arrayBuffer()); let binary = '';
      for (let at=0;at<bytes.length;at+=8192) binary += String.fromCharCode(...bytes.subarray(at,at+8192));
      const original = doc.createElement('object');
      original.type = 'application/pdf'; original.data = 'data:application/pdf;base64,' + btoa(binary);
      original.setAttribute('aria-label', 'เอกสาร PDF ต้นฉบับ');
      original.style.cssText = 'display:block;width:100%;height:85vh;min-height:650px';
      preview.append(original); doc.body.append(preview);
    } else doc.body.append(markDocumentText(doc, payload, report));
    doc.querySelectorAll('.correction-panel mark').forEach(n=>n.className='correction-wrong');
    doc.querySelectorAll('.correction-panel b').forEach(n=>n.className='correction-correct');
    return {...result, sourcePages:payload.source_pages, html:'<!doctype html>'+doc.documentElement.outerHTML};
  }
  const api = {reviewCorrection, plan, parse, audit, render, run, runDocument, markDocumentText, verifyPdfReport, pdfLiteral, documentAuditPayload};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HooHooImageAudit = api;
})(typeof window === 'undefined' ? globalThis : window);
