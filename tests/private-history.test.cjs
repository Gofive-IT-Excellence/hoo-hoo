const {test}=require('node:test');const assert=require('node:assert/strict');const {JSDOM}=require('jsdom');const fs=require('node:fs');
test('history extracts literal corrections and omits executable markup',()=>{const w=new JSDOM('',{url:'https://hoo-hoo.go5.online',runScripts:'outside-only'}).window;w.fetch=async()=>({ok:true});w.AbortSignal.timeout=()=>undefined;w.eval(fs.readFileSync('usage-tracker.js','utf8'));const d=w.HooHooUsage.fromHtml('<script>secretCode()</script><style>bad</style><section class="correction-panel"><li><mark>ผิด</mark> → <b>ถูก</b></li></section><span data-correction="ถูก">ผิด</span>','test.pdf');assert.equal(d.corrections.length,1);assert.equal(d.corrections[0].wrong,'ผิด');assert.equal(d.corrections[0].correct,'ถูก');assert.ok(!d.bot_output.includes('secretCode'));w.close();});
test('private content is transmitted but never queued in localStorage',async()=>{const w=new JSDOM('',{url:'https://hoo-hoo.go5.online',runScripts:'outside-only'}).window;let sent;w.fetch=async(_,r)=>{sent=JSON.parse(r.body);return {ok:false};};w.AbortSignal.timeout=()=>undefined;w.eval(fs.readFileSync('usage-tracker.js','utf8'));w.HooHooUsage.start('chat').finish('SUCCESS',null,'complete',{user_input:'PRIVATE',bot_output:'ANSWER'});await new Promise(r=>setImmediate(r));assert.equal(sent.details.user_input,'PRIVATE');assert.ok(!w.localStorage.getItem('hoohoo.pending-usage.v1').includes('PRIVATE'));assert.equal(JSON.parse(w.localStorage.getItem('hoohoo.pending-usage.v1')).length,1);w.close();});
test('image thumbnails scale to 640 and stay out of localStorage',async()=>{
 const w=new JSDOM('',{url:'https://hoo-hoo.go5.online',runScripts:'outside-only'}).window;let sent,closed=false,canvas;
 w.HTMLCanvasElement.prototype.getContext=()=>({fillRect(){},drawImage(){}});
 w.HTMLCanvasElement.prototype.toDataURL=function(){canvas=this;return 'data:image/jpeg;base64,PRIVATE_IMAGE';};
 w.createImageBitmap=async()=>({width:1280,height:240,close(){closed=true;}});
 w.fetch=async(_,r)=>{sent=JSON.parse(r.body);return {ok:false};};w.AbortSignal.timeout=()=>undefined;w.eval(fs.readFileSync('usage-tracker.js','utf8'));
 await w.HooHooUsage.start('single',[{type:'image/png',name:'test.png'}]).finish('SUCCESS',1,'complete',{file_name:'test.png'});await new Promise(r=>setImmediate(r));
 assert.equal(canvas.width,640);assert.equal(canvas.height,120);assert.ok(closed);assert.equal(sent.details.previews.length,1);assert.ok(!w.localStorage.getItem('hoohoo.pending-usage.v1').includes('PRIVATE_IMAGE'));w.close();
});
test('PDF preview uses first page and cleanup failure does not lose the record',async()=>{
 const w=new JSDOM('',{url:'https://hoo-hoo.go5.online',runScripts:'outside-only'}).window;let sent,requested;
 w.HTMLCanvasElement.prototype.getContext=()=>({});w.HTMLCanvasElement.prototype.toDataURL=()=> 'data:image/jpeg;base64,PDF';
 w.loadPdfJs=async()=>({getDocument:()=>({promise:Promise.resolve({numPages:3,getPage:async n=>{requested=n;return {getViewport:({scale})=>({width:600*scale,height:800*scale}),render:()=>({promise:Promise.resolve()})};},destroy:async()=>{throw Error('cleanup');}})})});
 w.fetch=async(_,r)=>{sent=JSON.parse(r.body);return {ok:true};};w.AbortSignal.timeout=()=>undefined;w.eval(fs.readFileSync('usage-tracker.js','utf8'));
 await w.HooHooUsage.start('single',[{type:'application/pdf',name:'test.pdf',arrayBuffer:async()=>new ArrayBuffer(0)}]).finish('SUCCESS');await new Promise(r=>setImmediate(r));
 assert.equal(requested,1);assert.match(sent.details.previews[0].label,/หน้า 1 จาก 3/);w.close();
});
