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
  window.HooHooUsage={fromHtml(html,fileName=''){
    const doc=new DOMParser().parseFromString(html,'text/html');
    doc.querySelectorAll('script,style,svg,img').forEach(n=>n.remove());
    const corrections=[],seen=new Set();
    const add=(wrong,correct,context='')=>{wrong=(wrong||'').trim();correct=(correct||'').trim();const key=JSON.stringify([wrong,correct]);if(wrong&&correct&&!seen.has(key)){seen.add(key);corrections.push({wrong:wrong.slice(0,300),correct:correct.slice(0,300),context:context.slice(0,500)});}};
    doc.querySelectorAll('.correction-panel li').forEach(li=>add(li.querySelector('.correction-wrong,mark')?.textContent,li.querySelector('.correction-correct,b,strong')?.textContent,li.textContent||''));
    doc.querySelectorAll('[data-correction],mark.wrong-word').forEach(n=>add(n.textContent,n.getAttribute('data-correction')||n.title?.replace(/^(?:แก้เป็น:|เสนอให้ตรวจทาน:)\s*/,''),n.parentElement?.textContent||''));
    return {file_name:fileName.slice(0,500),bot_output:(doc.body.textContent||'').slice(0,20000),corrections:corrections.slice(0,100)};
  },start(mode){
    const id=crypto.randomUUID(),started=performance.now();let finished=false;
    return {finish(status,wrongCount=null,outcome=status==='SUCCESS'?'complete':'failed',details=null){
      if(finished)return;finished=true;
      if(details)privateDetails.set(id,details);
      const record={id,mode,status,duration_ms:Math.min(86400000,Math.round(performance.now()-started)),wrong_count:wrongCount,outcome};
      try{localStorage.setItem(key,JSON.stringify([...read(),record]));void flush();}catch{console.warn('Usage record could not be queued');}
    }};
  }};
  window.addEventListener('online',flush);setInterval(flush,15000);void flush();
})();
