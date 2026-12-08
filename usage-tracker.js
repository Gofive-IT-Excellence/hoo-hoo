/* Retry anonymous metrics; private details stay in memory until delivered. */
(() => {
  const key='hoohoo.pending-usage.v1';
  let flushing=false; const privateDetails=new Map();
  const read=()=>{try{return JSON.parse(localStorage.getItem(key)||'[]');}catch{return [];}};
  async function flush(){
    if(flushing)return;flushing=true;
    try{
      for(const record of read()){
        try{
          const response=await fetch('/api/usage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...record,details:privateDetails.get(record.id)}),signal:AbortSignal.timeout(10000)});
          if(!response.ok)break;
          privateDetails.delete(record.id);
          localStorage.setItem(key,JSON.stringify(read().filter(item=>item.id!==record.id)));
        }catch{break;}
      }
    }finally{flushing=false;}
  }
  async function thumbnail(file,slot){
    const label='ไฟล์ '+(slot?'B':'A');let bitmap,pdf;
    try{
      const canvas=document.createElement('canvas');let context;
      if(file.type==='application/pdf'||/\.pdf$/i.test(file.name)){
        const pdfjs=await window.loadPdfJs();pdf=await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
        const page=await pdf.getPage(1),base=page.getViewport({scale:1});
        const view=page.getViewport({scale:Math.min(1,640/Math.max(base.width,base.height))});
        canvas.width=Math.max(1,Math.ceil(view.width));canvas.height=Math.max(1,Math.ceil(view.height));context=canvas.getContext('2d');
        await page.render({canvasContext:context,viewport:view,background:'rgb(255,255,255)'}).promise;
      }else if(/^image\//.test(file.type)){
        bitmap=await createImageBitmap(file);const scale=Math.min(1,640/Math.max(bitmap.width,bitmap.height));
        canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));context=canvas.getContext('2d');
        context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);
      }else return null;
      let data_url=canvas.toDataURL('image/jpeg',.62);
      if(data_url.length>190000)data_url=canvas.toDataURL('image/jpeg',.35);
      if(data_url.length>190000)return null;
      return {label:label+(pdf?' — หน้า 1 จาก '+pdf.numPages:'')+' (ภาพย่อ)',data_url};
    }catch{return null;}finally{try{if(bitmap)bitmap.close();if(pdf)await pdf.destroy();}catch{}}
  }
  window.HooHooUsage={fromHtml(html,fileName=''){
    const doc=new DOMParser().parseFromString(html,'text/html');
    doc.querySelectorAll('script,style,svg,img').forEach(n=>n.remove());
    const corrections=[],seen=new Set();
    const add=(wrong,correct,context='')=>{wrong=(wrong||'').trim();correct=(correct||'').trim();const key=JSON.stringify([wrong,correct]);if(wrong&&correct&&!seen.has(key)){seen.add(key);corrections.push({wrong:wrong.slice(0,300),correct:correct.slice(0,300),context:context.slice(0,500)});}};
    doc.querySelectorAll('.correction-panel li').forEach(li=>add(li.querySelector('.correction-wrong,mark')?.textContent,li.querySelector('.correction-correct,b,strong')?.textContent,li.textContent||''));
    doc.querySelectorAll('[data-correction],mark.wrong-word').forEach(n=>add(n.textContent,n.getAttribute('data-correction')||n.title?.replace(/^(?:แก้เป็น:|เสนอให้ตรวจทาน:)\s*/,''),n.parentElement?.textContent||''));
    return {file_name:fileName.slice(0,500),bot_output:(doc.body.textContent||'').slice(0,20000),corrections:corrections.slice(0,100)};
  },start(mode,files=[]){
    const previews=Promise.all(files.slice(0,2).map((file,slot)=>thumbnail(file,slot))).then(rows=>rows.filter(Boolean)).catch(()=>[]);
    const id=crypto.randomUUID(),started=performance.now();let finished=false;
    return {async finish(status,wrongCount=null,outcome=status==='SUCCESS'?'complete':'failed',details=null){
      if(finished)return;finished=true;
      const images=await previews;
      if(images.length)details={...(details||{}),previews:images};
      if(details)privateDetails.set(id,details);
      const record={id,mode,status,duration_ms:Math.min(86400000,Math.round(performance.now()-started)),wrong_count:wrongCount,outcome};
      try{localStorage.setItem(key,JSON.stringify([...read(),record]));void flush();}catch{console.warn('Usage record could not be queued');}
    }};
  }};
  window.addEventListener('online',flush);setInterval(flush,15000);void flush();
})();
