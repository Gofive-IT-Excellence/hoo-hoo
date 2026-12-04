/* Retry content-free usage records without blocking document results. */
(() => {
  const key='hoohoo.pending-usage.v1';
  let flushing=false;
  const read=()=>{try{return JSON.parse(localStorage.getItem(key)||'[]');}catch{return [];}};
  async function flush(){
    if(flushing)return;flushing=true;
    try{
      for(const record of read()){
        try{
          const response=await fetch('/api/usage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(record),signal:AbortSignal.timeout(10000)});
          if(!response.ok)break;
          localStorage.setItem(key,JSON.stringify(read().filter(item=>item.id!==record.id)));
        }catch{break;}
      }
    }finally{flushing=false;}
  }
  window.HooHooUsage={start(mode){
    const id=crypto.randomUUID(),started=performance.now();let finished=false;
    return {finish(status,wrongCount=null,outcome=status==='SUCCESS'?'complete':'failed'){
      if(finished)return;finished=true;
      const record={id,mode,status,duration_ms:Math.min(86400000,Math.round(performance.now()-started)),wrong_count:wrongCount,outcome};
      try{localStorage.setItem(key,JSON.stringify([...read(),record]));void flush();}catch{console.warn('Usage record could not be queued');}
    }};
  }};
  window.addEventListener('online',flush);setInterval(flush,15000);void flush();
})();
