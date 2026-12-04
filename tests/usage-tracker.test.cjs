const {test}=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');const fs=require('node:fs');
test('retries pending event with same id, does not block or duplicate finish',async()=>{
 const values=new Map();let fail=true,calls=[];const context={window:{addEventListener(){}},localStorage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)},crypto:{randomUUID:()=> '00000000-0000-4000-8000-000000000001'},performance:{now:()=>100},AbortSignal,console,setInterval(){},fetch:async(u,o)=>{calls.push(JSON.parse(o.body));return {ok:!fail};}};
 vm.runInNewContext(fs.readFileSync('usage-tracker.js','utf8'),context);await new Promise(setImmediate);
 const task=context.window.HooHooUsage.start('single');task.finish('SUCCESS',2);task.finish('SUCCESS',2);await new Promise(setImmediate);
 assert.equal(JSON.parse([...values.values()][0]).length,1);assert.equal(calls.length,1);fail=false;
 // Simulate reload: pending durable browser queue is retried automatically.
 vm.runInNewContext(fs.readFileSync('usage-tracker.js','utf8'),context);await new Promise(setImmediate);
 assert.equal(calls.length,2);assert.equal(calls[0].id,calls[1].id);assert.equal(JSON.parse([...values.values()][0]).length,0);
 assert.deepEqual(Object.keys(calls[0]).sort(),['duration_ms','id','mode','outcome','status','wrong_count']);
});
