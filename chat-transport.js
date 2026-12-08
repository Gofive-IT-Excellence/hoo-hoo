/* One bounded retry for a transient n8n gateway failure; one UI usage record. */
(function(root){
  async function send(endpoint,message,fetcher=fetch){
    for(let attempt=0;attempt<2;attempt++){
      const response=await fetcher(endpoint,{method:'POST',signal:AbortSignal.timeout(45000),headers:{'Content-Type':'application/json'},body:JSON.stringify({message})});
      if(response.status===502 && attempt===0) continue;
      return response;
    }
  }
  const api={send};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(root)root.HooHooChatTransport=api;
})(typeof window!=='undefined'?window:null);
