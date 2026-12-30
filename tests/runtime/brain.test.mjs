import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { gateway } from '../../runtime/brain.mjs';
import { runtimePaths } from '../../runtime/core/workspace.mjs';
import { readJsonl, atomicWriteJson } from '../../runtime/core/io.mjs';

const ports = ['web','phone','desk','web'].map((source,i) => ({
  source, token:String(i).repeat(40), profile:i === 3 ? 'other' : 'one'
}));
const sample = { id:'a',topic:'明信片邮票',content:'选月亮，落款留白。',privacy:'low' };

async function listen(t,s) {
  s.listen(0,'127.0.0.1');
  await once(s,'listening');
  t.after(() => s.close());
  return 'http://127.0.0.1:' + s.address().port;
}
async function fixture(t,options={}) {
  const root = await mkdtemp(join(tmpdir(),'everthread-'));
  const config = { root, ports, ...options };
  let s = gateway(config), base = await listen(t,s);
  async function send(i, op, input, status=200) {
    const r = await fetch(base+'/v1/'+op,{ method:'POST',
      headers:{Authorization:'Bearer '+(ports[i]?.token ?? 'unknown'),'Content-Type':'application/json'},
      body:JSON.stringify(input) });
    const data = await r.json();
    assert.equal(r.status,status,JSON.stringify(data));
    return data;
  }
  return {root,send,base,paths:runtimePaths(join(root,'user-one')),
    async restart() { await new Promise(resolve=>s.close(resolve));s=gateway(config);base=await listen(t,s) }};
}

test('same identity across ports, isolated second identity, revision survives restart',async t=>{
  const {send,paths,restart}=await fixture(t);
  await send(0,'remember',sample);
  assert.equal((await send(1,'recall',{query:''})).items[0].source,'web');
  await send(1,'remember',{...sample,content:'现在改为灯塔。'});
  await restart();
  const result=await send(2,'recall',{query:'之前的明信片呢'});
  assert.deepEqual(result.items.map(x=>x.content),['现在改为灯塔。']);
  assert.equal(result.last.source,'phone');
  assert.equal((await readJsonl(paths.accepted)).length,2);
  assert.deepEqual((await send(3,'recall',{query:''})).items,[]);
  await send(3,'recall',{query:'',profile:'one'},400);
  await send(4,'recall',{query:''},401);
});

test('quiet memories resurface on cues, not unprompted; review gates stay closed',async t=>{
  const {send}=await fixture(t);
  await send(0,'remember',{...sample,quiet:true});
  for(const privacy of ['medium','high','guarded']){
    const r=await send(1,'remember',{...sample,id:privacy,privacy,content:'not public'});
    assert.equal(r.current,false);
    assert.equal(r.outcome,privacy==='medium'?'deferred':'needs_human_review');
  }
  await send(0,'remember',{topic:'nothing',content:'private'},400);
  assert.deepEqual((await send(1,'recall',{query:''})).items,[]);
  const r=await send(2,'recall',{query:'明信片邮票'});
  assert.equal(r.sleeping,1);
  assert.deepEqual(r.items.map(x=>x.content),[sample.content]);
  assert.equal(r.items[0].reason,'reawakened');
  assert.equal((await send(1,'recall',{query:''})).items.length,0);
});

test('concurrent retries are idempotent; latest accepted item beyond old budget is retrievable',async t=>{
  const {send,paths}=await fixture(t);
  const results=await Promise.all(Array.from({length:6},()=>send(0,'remember',sample)));
  assert.equal(results.filter(x=>!x.duplicate).length,1);
  await send(0,'remember',{...sample,content:'conflict'},409);
  for(let i=0;i<25;i++)await send(1,'remember',{...sample,topic:'note'+i,id:'x'+i,content:'item '+i});
  assert.equal((await readJsonl(paths.captureInbox)).length,26);
  assert.equal((await send(0,'recall',{query:''})).items[0].topic,'note24');
  assert.equal((await send(2,'recall',{query:'明信片邮票'})).items[0].topic,sample.topic);
  assert.ok((await send(2,'recall',{query:'item'})).items.length<=3);
});

test('loopback chat adapter relays data, not credentials; a failed call cannot replace shared context',async t=>{
  const requests=[];
  const endpoint=await listen(t,createServer(async(req,res)=>{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const input=JSON.parse(Buffer.concat(chunks));requests.push({input,auth:req.headers.authorization});
    if(input.model==='fail') {res.writeHead(503);res.end('private details');return}
    res.end(JSON.stringify({choices:[{message:{role:'assistant',content:'收到，换灯塔。'}}]}));
  }));
  const {send,restart,paths}=await fixture(t,{upstream:endpoint,key:'local-demo',shareRecent:true});
  const ask=(i,content,model='fake',code=200)=>send(i,'chat/completions',
    {model,messages:[{role:'user',content}]},code);
  await send(0,'remember',sample);
  await ask(0,'改用灯塔好吗');
  const fail=await ask(1,'不要纳入','fail',502);
  assert.equal(fail.error,'chat provider failed');
  await restart();await ask(1,'上一句是什么');
  const ctx=JSON.parse(requests.at(-1).input.messages.at(-2).content.split('\n')[1]);
  assert.equal(ctx.recent.user,'改用灯塔好吗');
  assert.equal(ctx.recent.source,'web');assert.equal(ctx.items[0].content,sample.content);
  assert.equal(requests[0].auth,'Bearer local-demo');
  assert.equal((await readJsonl(paths.accepted)).length,1);
  await ask(3,'这是谁');assert.equal(requests.at(-1).input.messages.length,1);
  await send(1,'chat/completions',{stream:true},422);
});

test('CLI reads the same server over HTTP; this mode does not expose a demo page',async t=>{
  const {base,send}=await fixture(t);
  await send(0,'remember',sample);
  const child=spawn(process.execPath,['runtime/brain.mjs','recall'],{env:{...process.env,
    BRAIN_TOKEN:ports[2].token,BRAIN_PORT:new URL(base).port}});
  let text='';child.stdout.on('data',d=>{text+=d});
  child.stdin.end(JSON.stringify({query:'月亮'}));
  const [status]=await once(child,'close');
  assert.equal(status,0);assert.equal(JSON.parse(text).items[0].content,sample.content);
  assert.equal((await fetch(base)).status,401);
  await send(1,'chat/completions',{},503);
});
test('shared working turn is off by default, including after an opt-out restart',async t=>{
  const {root,restart,send}=await fixture(t);
  await atomicWriteJson(join(root,'user-one','working-turn.json'),
    {timestamp:new Date().toISOString(),source:'web',user:'previous',assistant:'response'});
  await restart();
  assert.equal((await send(1,'recall',{query:''})).recent,null);
});

test('shared conversation order holds across overlapping ports, not across users',async t=>{
  const requests=[];
  let release,signal;
  const arrived=new Promise(resolve=>{signal=resolve});
  const gate=new Promise(resolve=>{release=resolve});
  const endpoint=await listen(t,createServer(async(req,res)=>{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const input=JSON.parse(Buffer.concat(chunks));requests.push(input);
    if(input.messages.at(-1).content==='first'){signal();await gate}
    res.end(JSON.stringify({choices:[{message:{content:'response'}}]}));
  }));
  const {send}=await fixture(t,{upstream:endpoint,shareRecent:true});
  const ask=(i,content)=>send(i,'chat/completions',{model:'fake',messages:[{role:'user',content}]});
  const first=ask(0,'first');await arrived;
  const second=ask(1,'second');
  try{await ask(3,'other');assert.equal(requests.length,2)}finally{release()}
  await Promise.all([first,second]);
  assert.ok(requests.at(-1).messages[0].content.includes('first'));
});
import { memoryModel, groundedSummary, memorySubject, attributedSummary, recallSummary } from '../../runtime/memory-api.mjs';
import { continuity } from '../../runtime/continuity.mjs';

function apiAt(base) {
  return memoryModel({BRAIN_MEMORY_BASE_URL:base,BRAIN_MEMORY_MODEL:'test-judge',BRAIN_MEMORY_API_KEY:'test-only'});
}
test('memory endpoint is optional, explicit and limited to TLS or loopback',()=>{
  assert.equal(memoryModel({}),null);
  assert.throws(()=>memoryModel({BRAIN_MEMORY_MODEL:'partial'}));
  for (const url of ['http://example.org','https://user@example.org','https://example.org/v1?key=abc'])
    assert.throws(()=>apiAt(url));
});

test('memory API receives only a single observation. Persistence, associated cues, fading and isolation',async t=>{
  const requests=[];
  const base=await listen(t,createServer(async(req,res)=>{
    let body='';for await(const chunk of req)body+=chunk;
    const data=JSON.parse(body);
    requests.push({data,path:req.url,auth:req.headers.authorization});
    const {text}=JSON.parse(data.messages[1].content);
    const value=text.includes('今天')?{label:'fade',cues:['茶歇']}:
      text==='嗯嗯'?{label:'skip',cues:[]}:{label:'keep',cues:['航班','选座']};
    res.end(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(value)}}]}));
  }));
  const {send,restart,root,paths}=await fixture(t,{model:apiAt(base+'/v1/')});
  const note=(topic,content,privacy='low')=>send(0,'observe',{topic,content,privacy});
  for(const text of ['别记下这个故事','我的密码是蓝天','gg-gcli-example-secret'])
    assert.equal((await note('note',text)).decision,'protected');
  assert.equal((await note('note','私事','high')).decision,'protected');
  assert.equal((await note('note','她说想去玩')).decision,'review');
  assert.equal(requests.length,0);
  const content='以后出差订飞机票，我都要靠窗的座位。';
  assert.equal((await note('行程',content)).decision,'keep');
  assert.equal((await note('行程','只限今天改座')).decision,'review');
  assert.equal((await note('见面','今天去露台')).decision,'fade');
  assert.equal((await note('闲聊','嗯嗯')).decision,'skip');
  await send(1,'remember',sample);
  assert.equal((await note(sample.topic,'改邮票')).decision,'review');
  assert.equal(requests[0].path,'/v1/chat/completions');
  assert.equal(requests[0].auth,'Bearer test-only');
  assert.equal(requests[0].data.model,'test-judge');
  assert.deepEqual(requests[0].data.messages.slice(1),[{role:'user',content:JSON.stringify({text:content})}]);
  assert.equal((await readJsonl(paths.accepted)).length,3);
  await restart();
  const result=await send(1,'recall',{query:'航班'});
  assert.equal(result.items[0].reason,'association');
  assert.equal(result.items[0].content,content);
  assert.deepEqual((await send(3,'recall',{query:'航班'})).items,[]);
  const future=continuity(join(root,'user-one'));
  const week=await future.recall('',8);
  assert.equal(week.sleeping,1);
  assert.ok(week.items.some(m=>m.retention==='keep'));
  assert.ok(!week.items.some(m=>m.retention==='fade'));
  assert.equal((await future.recall('见面',8)).items[0].reason,'reawakened');
  assert.equal(requests.length,5);
});

test('bad responses, redirects and outages do not create memories',async t=>{
  let hits=0;
  const base=await listen(t,createServer((req,res)=>{
    const n=hits++;
    if(n===0)res.writeHead(307,{Location:'/redirected'});
    if(n===1 || n===2)res.writeHead(503);
    res.end(JSON.stringify({choices:[{message:{content:n===3?'broken':'{"label":"keep","cues":[],"topic":"override"}'}}]}));
  }));
  const {send}=await fixture(t,{model:apiAt(base)});
  for(const decision of ['unavailable','unavailable','unavailable','review'])
    assert.equal((await send(0,'observe',sample)).decision,decision);
  assert.equal(hits,5); // one bounded retry for 503 only
  assert.deepEqual((await send(1,'recall',{query:''})).items,[]);
});

test('optional automatic memory does not delay the answer, next port waits for classification',async t=>{
  let done;
  const gate=new Promise(resolve=>{done=resolve});
  const upstream=await listen(t,createServer((req,res)=>{
    res.end(JSON.stringify({choices:[{message:{content:'assistant-only'}}]}));
  }));
  const calls=[];
  const model={classify:async text=>{calls.push(text);await gate;return {label:'keep',cues:['航班']}}};
  const {send}=await fixture(t,{model,auto:true,upstream});
  const ask=content=>send(0,'chat/completions',{model:'chat',messages:[{role:'user',content}]});
  try {
    const answer=await ask('以后出差靠窗');
    assert.equal(answer.choices[0].message.content,'assistant-only');
  } finally {done()}
  const next=await send(1,'recall',{query:'航班'});
  assert.equal(next.items[0].reason,'association');
  await ask('这个别记');
  await send(1,'recall',{query:''});
  assert.deepEqual(calls,['以后出差靠窗']);
});

const seat = '出差选座';
const firstChoice = '以后出差选座都靠窗。';
const revision = '纠正一下，以后出差选座改成靠过道。';
const exception = '就这次例外，出差选座临时改到中间。';
const fix = '先核对退款明细再计算净收入';
const story = '上次导出月报漏了退款，后来' + fix + '就正常了。';
const judge = {classify:async text=>({
  label:text===exception?'fade':'keep',cues:['航班'],scope:text===story?'导出月报':seat,
  replace:text===revision,lesson:text===story?fix:''
})};

test('cross-port correction supersedes, retains evidence and cannot be reversed by an exception or replay',async t=>{
  let calls=0;
  const {send,paths,restart}=await fixture(t,{model:{classify:text=>{calls++;return judge.classify(text)}}});
  const observe=(i,id,content)=>send(i,'observe',{id,content,privacy:'low'});
  assert.equal((await observe(0,'a',firstChoice)).current,true);
  assert.equal((await observe(1,'b',revision)).corrected,true);
  assert.equal((await observe(2,'c',exception)).decision,'review');
  assert.equal((await observe(0,'d',firstChoice)).decision,'review');
  assert.equal((await observe(3,'b',revision)).decision,'review');
  await restart();
  const before=calls;
  const replay=await observe(0,'a',firstChoice);
  assert.equal(calls,before);
  await send(0,'observe',{id:'a',content:'unrelated',privacy:'low'},409);
  assert.deepEqual((await send(1,'recall',{query:'导出通讯录'})).items,[]);
  assert.equal((await send(1,'recall',{query:''})).items[0].content,revision);
  assert.equal(replay.duplicate,true);
  assert.equal(replay.current,false);
  assert.deepEqual((await send(2,'recall',{query:seat})).items.map(x=>x.content),[revision]);
  const history=await readJsonl(paths.accepted);
  assert.equal(history.length,2);
  assert.ok(history[1].tags.includes('supersedes:'+history[0].id));
  await send(0,'remember',{topic:seat,content:'手动选择座位',privacy:'low'});
  assert.equal((await observe(1,'e',revision)).decision,'review');
});

test('a learned remedy is task-specific, survives restart and does not expose the mistake as a rule',async t=>{
  const {send,restart,paths}=await fixture(t,{model:judge});
  const res=await send(0,'observe',{privacy:'low',content:story});
  assert.equal(res.learned,true);
  assert.equal((await readJsonl(paths.accepted))[0].content,story);
  await restart();
  for (const query of ['导出月报','请导出本月的月报']) {
    const {items}=await send(1,'recall',{query});
    assert.equal(items.length,1);
    assert.equal(items[0].when,'导出月报');
    assert.equal(items[0].reason,'lesson');
    assert.equal(items[0].content,fix);
  }
  for (const query of ['','航班','导出通讯录','退款','翻译月报']) {
    assert.deepEqual((await send(1,'recall',{query})).items,[]);
  }
  assert.deepEqual((await send(3,'recall',{query:'导出月报'})).items,[]);
});

test('a model cannot invent an action, strip negation or convert a temporary override to permanent',async t=>{
  let response;
  const {send,paths}=await fixture(t,{model:{classify:async()=>response}});
  for(const [text,scope,lesson] of [
    [story,'导出月报','把全部退款作废'],[story,'导出季报',fix],
    ['以后导出月报不要跳过核对','导出月报','跳过核对'],
    ['上次导出月报后来先核对也没解决','导出月报','先核对'],
    [exception,seat,'']
  ]) {
    response={label:'keep',scope,lesson,cues:[]};
    assert.equal((await send(0,'observe',{content:text,privacy:'low'})).decision,'review');
  }
  assert.deepEqual(await readJsonl(paths.captureInbox),[]);
});

test('ordinary chat learns from user feedback and the next client receives only the relevant fix',async t=>{
  const inputs=[];
  const upstream=await listen(t,createServer(async(req,res)=>{
    let body='';for await(const chunk of req)body+=chunk;
    inputs.push(JSON.parse(body).messages);
    res.end(JSON.stringify({choices:[{message:{content:'模拟回答'}}]}));
  }));
  const {send}=await fixture(t,{model:judge,auto:true,upstream});
  const ask=(i,content)=>send(i,'chat/completions',{model:'main',messages:[{role:'user',content}]});
  await ask(0,story);
  await ask(1,'能帮我导出本月的月报吗？');
  const packet=JSON.parse(inputs[1][0].content.split('\n')[1]);
  assert.equal(packet.items[0].content,fix);
  assert.equal(packet.items[0].reason,'lesson');
  assert.equal(inputs[1][0].content.includes('漏了退款'),false);
  await ask(2,'可以导出通讯录吗？');
  assert.equal(inputs[2].length,1);
});

const [problem,trial,success]=["今天导出月报时漏了退款，净收入算错了。","导出月报我打算试试先核对退款明细再计算净收入，还没验证。","导出月报用上次那个办法，今天验证通过了，数字都对上了！"];
function stages(extra={}) {
  const steps={
    [problem]:['issue'], [trial]:['trial',fix], [success]:['confirmed'],
    ...extra
  };
  return {async classify(text) {
    const [label,lesson='',scope='导出月报']=steps[text]??['review'];
    return {label,lesson,scope,cues:[]};
  }};
}
test('unverified steps are deferred, confirmed solution links exact evidence across ports and restarts',async t=>{
  const {send,paths,restart}=await fixture(t,{model:stages()});
  const log=(i,id,content)=>send(i,'observe',{privacy:'low',id,content});
  const a=await log(0,'issue',problem);
  const b=await log(1,'trial',trial);
  for(const result of [a,b]){
    assert.equal(result.outcome,'deferred');
    assert.equal(result.current,false);
    assert.equal(result.learned,false);
  }
  assert.deepEqual((await send(2,'recall',{query:'导出月报'})).items,[]);
  assert.equal((await readJsonl(paths.accepted)).length,0);
  await restart();
  assert.equal((await log(1,'trial',trial)).duplicate,true);
  assert.equal((await log(3,'check',success)).decision,'review');
  const c=await log(2,'check',success);
  assert.equal(c.linked,true);assert.equal(c.learned,true);assert.equal(c.current,true);
  await restart();
  assert.equal((await log(2,'check',success)).duplicate,true);
  const [issue,attempt]=await readJsonl(paths.deferred);
  const accepted=await readJsonl(paths.accepted);
  assert.equal(accepted.length,1);
  assert.ok(accepted[0].tags.includes('case:'+issue.id));
  assert.ok(accepted[0].tags.includes('from-trial:'+attempt.id));
  const {items}=await send(0,'recall',{query:'导出本月的月报'});
  assert.deepEqual(items.map(m=>[m.reason,m.content]),[['lesson',fix]]);
  assert.deepEqual((await send(0,'recall',{query:'导出通讯录'})).items,[]);
  assert.deepEqual((await send(3,'recall',{query:'导出月报'})).items,[]);
});

test('wrong task, negative feedback, multiple trials and a rejected remedy cannot promote a guess',async t=>{
  const second='导出月报我想试试先刷新缓存';
  const failed='导出月报还是失败了';
  const other='导出年报验证通过了';
  const unsure='导出月报并没有验证通过';
  const {send,paths}=await fixture(t,{model:stages({
    [second]:['trial','先刷新缓存'],[failed]:['issue'],
    [other]:['confirmed','','导出年报'],[unsure]:['confirmed']
  })});
  const note=async content=>(await send(0,'observe',{privacy:'low',content})).decision;
  assert.equal(await note(trial),'review');
  assert.equal(await note(problem),'pending');
  assert.equal(await note(trial),'pending');
  assert.equal(await note(unsure),'review');
  assert.equal(await note(other),'review');
  assert.equal(await note(second),'pending');
  assert.equal(await note(success),'review');
  assert.equal(await note(failed),'pending');
  assert.equal(await note(success),'review');
  assert.deepEqual(await readJsonl(paths.accepted),[]);
});

test('direct user solution closes a previous issue; protected content never opens one',async t=>{
  const {send,paths}=await fixture(t,{model:stages({[story]:['confirmed',fix]})});
  const log=(content,privacy='low')=>send(0,'observe',{content,privacy});
  assert.equal((await log(problem,'medium')).decision,'protected');
  assert.equal((await log('别记，'+problem)).decision,'protected');
  assert.deepEqual(await readJsonl(paths.captureInbox),[]);
  await log(problem);
  const c=await log(story);
  assert.ok(c.linked&&c.current&&c.learned);
  assert.equal((await log(success)).decision,'review');
});


test('automatic chat links turns through a JSON API without sending previous turns to the assessor',async t=>{
  const turns=[],observed=[];
  const upstream=await listen(t,createServer(async(req,res)=>{
    let raw='';for await(const chunk of req)raw+=chunk;
    const {model,messages}=JSON.parse(raw);
    let content='收到。';
    if(model==='test-judge'){
      const {text}=JSON.parse(messages[1].content);
      observed.push(messages.slice(1));
      content=JSON.stringify(await stages().classify(text));
    }else turns.push(messages);
    res.end(JSON.stringify({choices:[{message:{content}}]}));
  }));
  const {send,restart}=await fixture(t,{model:apiAt(upstream+'/v1'),auto:true,upstream});
  const say=(i,content)=>send(i,'chat/completions',{model:'chat',messages:[{role:'user',content}]});
  await say(0,problem);
  await say(1,trial);
  await send(2,'recall',{query:''}); // Wait for the pending assessment, not a fixed delay.
  await restart();
  await say(2,success);
  await say(0,'帮我导出本月的月报好吗？');
  assert.deepEqual(observed,[problem,trial,success].map(text=>[{role:'user',content:JSON.stringify({text})}]));
  assert.deepEqual(turns.map(m=>m.length),[1,1,1,2]);
  const packet=JSON.parse(turns[3][0].content.split('\n')[1]);
  assert.equal(packet.items[0].reason,'lesson');
  assert.equal(packet.items[0].content,fix);
  assert.equal(turns[3][0].content.includes('还没验证'),false);
});

test('explicit topic can connect a scoped proposal and bare confirmation; identity alone cannot',async t=>{
  const ok='今天验证通过了！';
  const {send}=await fixture(t,{model:stages({[ok]:['confirmed','','']})});
  const log=(content,topic)=>send(0,'observe',{content,topic,privacy:'low'});
  await log(problem,'报表一');
  await log(trial,'报表一');
  assert.equal((await log(ok)).decision,'review');
  assert.equal((await log(ok,'报表二')).decision,'review');
  assert.equal((await log(ok,'报表一')).learned,true);
});


test('Kelivo mobile: authenticated list, pinned chat, text stream and isolated automatic recall',async t=>{
  const requests=[];
  const upstream=await listen(t,createServer(async(req,res)=>{
    let raw='';for await(const chunk of req) raw+=chunk;
    const data=JSON.parse(raw);
    requests.push(data);
    res.writeHead(200,{'content-type':'text/event-stream'});
    for (const content of ['收到','偏好。','']) {
      const line=Buffer.from('data: '+JSON.stringify({model:data.model,id:'chatcmpl-test',created:1,
        choices:[{delta:{content},finish_reason:content?null:'stop'}]})+'\r\n\r\n');
      res.write(line.subarray(0,4));
      res.write(line.subarray(4));
    }
    res.end('data: [DONE]\n\n');
  }));
  const {send,base}=await fixture(t,{model:judge,auto:true,upstream,chatOnly:true,chatModel:'text-model'});
  const headers={Authorization:'Bearer '+ports[0].token,'Content-Type':'application/json'};
  assert.equal((await fetch(base+'/v1/models')).status,401);
  const models=await (await fetch(base+'/v1/models',{headers})).json();
  assert.equal(models.data[0].id,'text-model');
  await send(0,'recall',{query:''},404);
  await send(0,'chat/completions',{model:'not-allowed'},400);
  for(const text of [firstChoice,'出差选座你记得吗？']){
    const res=await fetch(base+'/v1/chat/completions',{method:'POST',headers,body:JSON.stringify({
      stream:true,model:'text-model',messages:[{role:'user',content:[{type:'text',text}]}]})});
    assert.match(res.headers.get('content-type'),/event-stream/);
    assert.match(await res.text(),/收到.*偏好。.*\[DONE\]/s);
  }
  assert.equal(requests[0].stream,true);
  assert.equal(requests[0].messages[0].content,firstChoice);
  assert.ok(requests[1].messages[0].content.includes(firstChoice));
});


test('Alpha 5: mixed questions keep an exact self-report, not quotes, secrets or invented scenarios',async t=>{
  const observed=[];
  const {send,paths}=await fixture(t,{model:{async classify(text){
    observed.push(text); return {label:'keep',cues:[]};
  }}});
  const put=content=>send(0,'observe',{content,privacy:'low'});
  const wanted=['我平时买笔记本都选方格纸','如果去旅行，我一般喜欢坐火车','我自己喜欢乌龙茶','我喜欢打羽毛球'];
  for(const s of ['我平时买笔记本都选方格纸，你呢？','如果去旅行，我一般喜欢坐火车。','她说喜欢可乐，但我自己喜欢乌龙茶。','我喜欢打羽毛球，如果明天下雨怎么办？']){
    assert.equal((await put(s)).current,true);
  }
  for(const s of ['假设我是飞行员，我会喜欢飞机吗？','她说我喜欢可乐','他告诉我：“我喜欢可乐。”','她喜欢可乐。','我喜欢猫吗？','我喜欢猫，才怪！']) {
    assert.equal((await put(s)).decision,'review');
  }
  for(const s of ['我平时爱散步，别记。','我平时习惯用的验证码是123456。','我喜欢猫，不要把我这段话存入记忆。']){
    assert.equal((await put(s)).decision,'protected');
  }
  assert.deepEqual(observed,wanted);
  assert.deepEqual((await readJsonl(paths.accepted)).map(m=>m.content),wanted);
});

async function mobileFixture(t,options={}){
  const turns=[],pulse=[];
  const upstream=await listen(t,createServer(async(req,res)=>{
    let body='';for await(const chunk of req)body+=chunk;
    const {messages}=JSON.parse(body);
    turns.push(messages);
    const content=messages.at(-1).content==='protected reply'?'这里有验证码':'示例答复';
    res.end(JSON.stringify({choices:[{message:{content}}]}));
  }));
  const f=await fixture(t,{upstream,shareRecent:true,volatileRecent:true,auto:true,pulse:m=>pulse.push(m),...options});
  const say=(i,content)=>f.send(i,'chat/completions',{model:'test',messages:[{role:'user',content}]});
  return {...f,say,pulse,turns};
}
test('Alpha 5: volatile handoff expires, clears on protection, isolated from other profiles, disk and restarts',async t=>{
  const {say,send,root,restart,turns}=await mobileFixture(t,{recentMs:320,model:{classify:async()=>({label:'skip'})}});
  const peek=async i=>(await send(i,'recall',{query:''})).recent;
  await say(0,'准备做一个手工灯笼');
  assert.equal((await peek(1)).user,'准备做一个手工灯笼');
  assert.equal(await peek(3),null);
  await say(2,'下一步呢？');
  assert.ok(turns.at(-1)[0].content.includes('手工灯笼'));
  await say(0,'别记录这句');
  assert.equal(await peek(1),null);
  await say(0,'protected reply');
  assert.equal(await peek(1),null);
  await say(1,'测试过期');
  await new Promise(r=>setTimeout(r,375));
  assert.equal(await peek(1),null);
  await say(1,'测试重启');
  await peek(1);
  await restart();
  assert.equal(await peek(0),null);
  await assert.rejects(readFile(join(root,'user-one','working-turn.json')),{code:'ENOENT'});
});
test('Alpha 5: slow observation cannot stall next chat; ordered correction, duplicate and isolated profiles',async t=>{
  let unblock;
  const hold=new Promise(resolve=>{unblock=resolve});
  const calls=[];
  const {say,send,turns,pulse,paths}=await mobileFixture(t,{model:{async classify(text){
    calls.push(text);if(text===firstChoice)await hold;
    return judge.classify(text);
  }}});
  let timer;
  try{
    await say(0,firstChoice);
    await Promise.race([say(1,revision),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('queue blocked')),1400)})]);
    assert.ok(turns.at(-1)[0].content.includes(firstChoice));
    await say(1,revision);
    assert.deepEqual(calls,[firstChoice]);
    await say(3,revision);
    assert.equal(turns.at(-1).length,1);
    assert.deepEqual((await send(3,'recall',{query:''})).items,[]);
  }finally{clearTimeout(timer);unblock()}
  const recalled=await send(0,'recall',{query:seat});
  assert.deepEqual(recalled.items.map(m=>m.content),[revision]);
  assert.equal((await readJsonl(paths.accepted)).length,2);
  assert.ok(pulse.some(m=>m.status==='duplicate'));
});
test('pulse is metadata only; errors from custom adapters cannot poison later calls',async t=>{
  let n=0;
  const {pulse,say,send}=await mobileFixture(t,{model:{async classify(text){
    n++;
    if(n===1)throw new DOMException(text,'TimeoutError');
    if(n===2)throw Error(text);
    if(n===3)return {label:'skip'};
    return {label:'keep',cues:[]};
  }}});
  for(const text of ['测试慢请求','测试上游故障','你好','你呢？','这条别记','我的书签喜欢蓝色']){
    await say(0,text);
    await send(0,'recall',{query:''});
  }
  assert.equal(n,4);
  assert.deepEqual(pulse.map(p=>p.status),['timeout','failure','skip','review','protected','saved']);
  assert.deepEqual(pulse.map(p=>p.diagnostics),[
    {error:'timeout'},{error:'adapter'},undefined,undefined,undefined,{summary:'original_missing'}]);
  for (const {diagnostics,...p} of pulse) {
    assert.deepEqual(Object.keys(p).sort(),['depth','ms','status']);
    assert.ok(Number.isFinite(p.ms)&&p.ms>=0);
  }
});
test('Alpha 5: overload is bounded, never retried',async t=>{
  let release,n=0;const gate=new Promise(r=>{release=r});
  const {say,pulse,send}=await mobileFixture(t,{model:{async classify(){n++;await gate;return {label:'skip'}}}});
  try{for(let i=0;i<5;i++)await say(0,'对话'+i)}finally{release()}
  await send(0,'recall',{query:''});
  assert.equal(n,4);assert.equal(pulse.filter(m=>m.status==='overflow').length,1);
});


const lenses={one:'创作搭档，珍惜画画时的幽默和默契。',other:'财务同事，注重复核思路。'};
const rating=(value,summary='',extra={})=>({label:'keep',cues:[],summary,
  value:{fact:false,personal:'',subjective:'',anchor:'',...value},...extra});

test('Alpha 6: one assessment, two layers, exact excerpt on request, restart and correction',async t=>{
  const content='冬天我喜欢喝暖茶呀，晚上我不太喜欢喝咖啡～';
  const summary='用户冬天喜欢喝暖茶，晚上不太喜欢喝咖啡。';
  const update='从现在起，冬天喝暖茶改为喝果汁。';
  const calls=[];
  const {send,paths,restart}=await fixture(t,{model:{async classify(text){
    calls.push(text);
    return rating({fact:true},text===content?summary.slice(2):'改喝牛奶',{scope:'暖茶',replace:text===update});
  }}});
  const put=()=>send(0,'observe',{id:'winter',content,privacy:'low'});
  const find=async query=>(await send(1,'recall',{query})).items[0];
  assert.equal((await put()).current,true);
  await restart();
  assert.equal((await put()).duplicate,true);
  assert.deepEqual(calls,[content]);
  assert.equal((await readJsonl(paths.captureInbox))[0].summary,summary);
  assert.equal((await readJsonl(paths.accepted))[0].content,content);
  const result=await find('暖茶');
  assert.equal(result.layer,'semantic');
  assert.equal(result.content,summary);
  assert.ok(!JSON.stringify(result).includes(content));
  assert.equal((await find('暖茶当时的原话')).content,content);
  assert.equal((await find('暖茶，不要原话')).content,summary);
  assert.equal((await send(2,'observe',{content:update,privacy:'low'})).corrected,true);
  assert.equal((await find('暖茶')).content,update);
  assert.equal((await put()).current,false);
  assert.equal(calls.length,2);
});

test('Alpha 6: distinct lenses; personal and subjective alone survive; moments are not standing preferences',async t=>{
  const text='哈哈，咱俩把鼠标画成小老鼠了！';
  const call=[];
  const {send,restart,root,paths}=await fixture(t,{lenses,model:{async classify(s,ctx){
    call.push(ctx);
    if (s.includes('纸鹤')) return rating({personal:'对我很重要'});
    return ctx.lens===lenses.one ? rating({subjective:'humor',anchor:'画成小老鼠'},'咱俩把鼠标画成小老鼠了。',{scope:'鼠标'}) : {label:'skip'};
  }}});
  const write=(i,content)=>send(i,'observe',{privacy:'low',content,nominated:true,lens:'假冒'});
  assert.equal((await write(0,text)).current,true);
  assert.equal((await write(3,text)).decision,'skip');
  assert.deepEqual(call,[{lens:lenses.one,nominated:false},{lens:lenses.other,nominated:false}]);
  assert.equal((await write(1,'第一只纸鹤对我很重要。')).current,true);
  await restart();
  const future=continuity(join(root,'user-one'));
  const moment=(await future.recall('小老鼠',365)).items[0];
  assert.equal(moment.kind,'moment');
  assert.deepEqual(moment.values,['subjective']);
  assert.equal(moment.resonance,'humor');
  assert.equal(moment.nominated,false);
  assert.equal(moment.layer,'semantic');
  assert.equal((await future.recall('小老鼠的原话')).items[0].content,text);
  assert.deepEqual((await future.recall('纸鹤')).items[0].values,['personal']);
  assert.deepEqual((await future.recall('写一封邮件')).items,[]);
  assert.equal((await readJsonl(paths.accepted)).length,2);
  assert.deepEqual((await send(3,'recall',{query:'小老鼠'})).items,[]);
});

test('Alpha 6: respects refusal, short lifetime, evidence and summary boundaries',async t=>{
  let result, n=0;
  const {send,paths}=await fixture(t,{lenses,model:{async classify(){n++;return result}}});
  const put=content=>send(0,'observe',{content,privacy:'low'});
  result=rating({subjective:'care',anchor:'雨伞'});
  assert.equal((await put('不要记住我画的雨伞。')).decision,'protected');
  assert.equal(n,0);
  assert.equal((await put('明信片画完了。')).decision,'review');
  result=rating({personal:'请记住'});
  assert.equal((await put('画完了。')).decision,'review');
  result=rating({subjective:'care',anchor:'雨伞'},{},{replace:true,scope:'雨伞'});
  assert.equal((await put('今后雨伞改用红色')).decision,'review');
  const text='我喜欢在周五用两张蓝纸，这对我很重要。';
  result=rating({fact:true,personal:'对我很重要',subjective:'creativity',anchor:'蓝纸'},'每天用三张白纸。');
  await put(text);
  const m=(await send(1,'recall',{query:'蓝纸'})).items[0];
  assert.equal(m.content,text);
  assert.deepEqual(m.values,['fact','personal','subjective']);
  result=rating({fact:true,subjective:'care',anchor:'雨伞'},'带雨伞',{label:'fade'});
  assert.equal((await put('只限今天带雨伞')).decision,'fade');
  const rows=await readJsonl(paths.captureInbox);
  assert.equal(rows.length,2);
  assert.ok(rows.every(r=>!r.summary));
});

test('Alpha 6: chat nomination in SSE and JSON is a hint, never a bypass or a second API call',async t=>{
  const requests=[],inputs=[];
  const upstream=await listen(t,createServer(async(req,res)=>{
    let raw='';for await(const c of req) raw+=c;
    const body=JSON.parse(raw);
    if (body.model==='test-judge') {
      const input=JSON.parse(body.messages[1].content);
      inputs.push(input);
      const chosen=input.text.includes('飞起来');
      const r=chosen ? rating({subjective:'milestone',anchor:'风筝'},'风筝飞起来了') : {label:'skip'};
      return res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(r)}}]}));
    }
    requests.push(body.messages);
    if (!body.stream) return res.end(JSON.stringify({choices:[{message:{content:'[[moment]]好呀'}}]}));
    res.writeHead(200,{'content-type':'text/event-stream'});
    for(const s of ['','[[mo','ment',']]飞','啦','']) {
      res.write('data: '+JSON.stringify({choices:[{delta:{content:s},finish_reason:null}]})+'\n\n');
    }
    res.end('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
  }));
  const {send,paths,base}=await fixture(t,{lenses,model:apiAt(upstream),upstream,auto:true,
    chatModel:'test',shareRecent:true,volatileRecent:true});
  const content='呀，风筝飞起来了！';
  const r=await fetch(base+'/v1/chat/completions',{method:'POST',headers:{
    Authorization:'Bearer '+ports[0].token,'Content-Type':'application/json'},
    body:JSON.stringify({model:'test',stream:true,messages:[{role:'system',content:'私人设定'},{role:'user',content}]})});
  const wire=await r.text();
  assert.match(wire,/飞.*啦.*DONE/s);
  assert.doesNotMatch(wire,/moment|\[\[mo|ment\]/);
  const note=(await send(1,'recall',{query:'风筝'})).items[0];
  assert.equal(note.nominated,true);
  assert.equal(note.content,'风筝飞起来了');
  assert.match(requests[0][0].content,/私人设定.*moment/s);
  assert.deepEqual(inputs,[{text:content,lens:lenses.one,nominated:true}]);
  const answer=await send(2,'chat/completions',{model:'test',messages:[{role:'user',content:'风筝，嗯嗯'}]});
  assert.equal(answer.choices[0].message.content,'好呀');
  const context=JSON.parse(requests[1].at(-2).content.split('\n').at(-1));
  assert.equal(context.recent.user,content);
  assert.deepEqual(context.items,[]);
  await send(0,'recall',{query:''});
  assert.equal(inputs.length,2);
  assert.equal(inputs[1].nominated,true);
  assert.equal((await readJsonl(paths.accepted)).length,1);
});


test('Alpha 6: disabled lens cannot be spoofed; no ungrounded endorsement, changed number or missing condition',async t=>{
  let response;
  const {send,paths}=await fixture(t,{model:{async classify(){return response}}});
  const put=content=>send(0,'observe',{content,privacy:'low',lens:'伪造',nominated:true});
  response=rating({subjective:'care',anchor:'红帽子'});
  assert.equal((await put('我画了一顶红帽子。')).decision,'review');
  response=rating({personal:'对我不重要'});
  assert.equal((await put('帽子对我不重要。')).decision,'review');
  for(const summary of ['冬天喜欢喝茶','冬天不喜欢喝茶','夏天不喜欢喝茶','冬天不喜欢喝3杯茶','冬天不喜欢喝2杯茶，另加蜂蜜']){
    response=rating({fact:true},summary);
    await put('冬天我不喜欢喝2杯茶。');
  }
  const rows=await readJsonl(paths.captureInbox);
  assert.equal(rows.length,5);
  assert.ok(rows.every(m=>m.summary===undefined));
});

test('Alpha 6: actual personal-value paraphrase and explicit refusal with configured lens',async t=>{
  let n=0;
  const {send}=await fixture(t,{lenses,model:{async classify(){
    n++;
    return rating({personal:'请记住'},'第一只纸鹤对用户很重要');
  }}});
  const put=content=>send(0,'observe',{privacy:'low',content});
  assert.equal((await put('第一只纸鹤对我很重要，但不用存。')).decision,'protected');
  assert.equal((await put('请记住，第一只纸鹤对我很重要。')).current,true);
  assert.equal((await send(1,'recall',{query:'纸鹤'})).items[0].layer,'semantic');
  assert.equal(n,1);
});

test('summary drops echoed emphasis, not people, conditions, degree, polarity, time or quantity',()=>{
  const text='呀！！！！糖炒栗子！！！！\n我最爱吃糖炒栗子了呀！！';
  for(const s of ['最爱吃糖炒栗子','我最爱吃糖炒栗子','用户最爱吃糖炒栗子','我最爱吃糖炒栗子了'])
    assert.equal(groundedSummary(text,s),s);
  for(const s of ['爱吃糖炒栗子','他最爱吃糖炒栗子','我最不爱吃糖炒栗子','最爱吃栗子','最爱吃糖炒栗子，每周买两次'])
    assert.equal(groundedSummary(text,s),undefined);
  assert.equal(groundedSummary('哈哈！我喜欢听雨！我喜欢听雨！','我喜欢听雨'),'我喜欢听雨');
  for (const [raw,unsafe] of [
    ['红茶！我只在冬天爱喝红茶！','我爱喝红茶'],
    ['蓝纸！周一我用两张蓝纸。','我用蓝纸'],
    ['酸奶！我最爱喝酸奶了，不过最近不喝。','我最爱喝酸奶'],
    ['花灯！朋友最喜欢花灯！','我最喜欢花灯'],
    ['我喜欢榴莲了！','我喜欢榴莲'],
    ['海报！海报！我最喜欢海报了！','我只喜欢海报']
  ]) assert.equal(groundedSummary(raw,unsafe),undefined);
});

test('summary rejection or absence can use a verified excerpt; never changes a decision or raw evidence',async t=>{
  let calls=0;
  const {send,restart,paths}=await fixture(t,{lenses,model:{async classify(){
    calls++;
    const r=rating({fact:true,subjective:'care',anchor:'桂花糕'},'她不爱吃桂花糕');
    if(calls===2) delete r.summary;
    if(calls===3) r.label='skip';
    return r;
  }}});
  const content='哇！桂花糕！！\n我最爱吃桂花糕了呀！';
  const put=id=>send(0,'observe',{content,id,privacy:'low'});
  assert.equal((await put('a')).diagnostics.summary,'excerpt_rejected');
  assert.equal((await put('b')).diagnostics.summary,'excerpt_missing');
  assert.equal((await put('c')).decision,'skip');
  await restart();
  const saved=await readJsonl(paths.captureInbox);
  assert.equal(saved.length,2);
  assert.ok(saved.every(e=>e.content===content && e.summary==='用户最爱吃桂花糕'));
  const first=async query=>(await send(1,'recall',{query})).items[0];
  const m=await first('桂花糕');
  assert.equal(m.layer,'semantic');
  assert.deepEqual(m.values,['fact','subjective']);
  assert.equal(m.content,'用户最爱吃桂花糕');
  assert.equal((await first('桂花糕的原话')).content,content);
  assert.equal((await put('a')).duplicate,true);
  assert.equal(calls,3);
});

test('one transient failure retries only the judge; same request, one chat, one saved event and one safe pulse',async t=>{
  const calls=[];
  const api=await listen(t,createServer(async(req,res)=>{
    let body='';for await(const c of req)body+=c;
    calls.push(body);
    if(calls.length===1) return res.writeHead(503).end('private-provider-error');
    const result=rating({fact:true},'最爱吃米糕');
    res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(result)}}]}));
  }));
  const {say,turns,send,pulse,paths}=await mobileFixture(t,{model:apiAt(api),lenses});
  await say(0,'米糕！我最爱吃米糕了！');
  const saved=await send(1,'recall',{query:'米糕'});
  assert.equal(turns.length,1);
  assert.equal(calls.length,2);
  assert.equal(calls[0],calls[1]);
  assert.equal(saved.items[0].content,'用户最爱吃米糕');
  assert.equal((await readJsonl(paths.accepted)).length,1);
  assert.equal(pulse.length,1);
  assert.equal(pulse[0].status,'saved');
  assert.deepEqual(pulse[0].diagnostics,{retry:'http_503',summary:'accepted'});
  assert.doesNotMatch(JSON.stringify(pulse),/米糕|private-provider|test-only|创作搭档/u);
});

test('redacted failures distinguish network response, JSON layers, truncated replies and retry exhaustion',async t=>{
  let hits=0;
  const api=await listen(t,createServer((req,res)=>{
    const n=hits++;
    if(n===0) return res.writeHead(401).end('response-secret');
    if(n===1) return res.writeHead(429,{'Retry-After':'90'}).end();
    if(n===2) return res.end('response-secret');
    if(n===3) return res.end('{"choices":[{"message":{"content":"invalid-json"}}]}');
    if(n===4) return res.end('{"choices":[{"finish_reason":"length"}]}');
    if(n===5 || n===6) return res.writeHead(502).end('response-secret');
    if(n===7) return res.writeHead(429,{'Retry-After':'0'}).end();
    res.end('{"choices":[{"message":{"content":"{\\"label\\":\\"skip\\"}"}}]}');
  }));
  const {say,send,pulse,paths}=await mobileFixture(t,{model:apiAt(api)});
  for(let i=0;i<7;i++){
    await say(0,'独立样本'+i);
    await send(0,'recall',{query:''});
  }
  assert.equal(hits,9);
  assert.deepEqual(pulse.map(m=>m.diagnostics),[
    {error:'http_401'},{error:'http_429'},{error:'response_json'},{error:'judgment_json'},
    {error:'truncated'},{retry:'http_502',error:'http_502'},{retry:'http_429'}
  ]);
  assert.equal(pulse.at(-1).status,'skip');
  assert.equal((await readJsonl(paths.captureInbox)).length,0);
  assert.doesNotMatch(JSON.stringify(pulse),/secret|独立样本|invalid-json|test-only/u);
});


test('attribution separates speaker, subject and assistant perspective through storage and chat',async t=>{
  const text='呀！！小笼包！！\n我最爱吃小笼包了呀！';
  const seen=[];
  const {send,paths,restart,turns,say}=await mobileFixture(t,{
    lenses,userNames:{one:'小叶',other:'小满'},shareRecent:false,
    model:{async classify(s,opts){
      seen.push({s,opts});
      return s===text?rating({fact:true,subjective:'care',anchor:'小笼包'},'我最爱吃小笼包'):{label:'skip'};
    }}
  });
  await send(0,'observe',{content:text,privacy:'low',subject:'assistant',userName:'冒充'});
  const [row]=await readJsonl(paths.captureInbox);
  assert.equal(row.content,text);
  assert.equal(row.summary,'用户最爱吃小笼包');
  assert.ok(row.tags.includes('subject:user') && row.tags.includes('speaker:user'));
  assert.doesNotMatch(JSON.stringify({row,seen}),/小叶|小满|冒充/);
  await restart();
  const peek=async(i,query)=>(await send(i,'recall',{query})).items[0];
  const item=await peek(2,'小笼包');
  assert.equal(item.content,'小叶最爱吃小笼包');
  assert.equal(item.speaker,'user');
  assert.equal(item.subject,'user');
  assert.equal(item.resonanceBy,'assistant');
  const original=await peek(1,'小笼包的原话');
  assert.equal(original.content,text);
  assert.equal(original.speaker,'user');
  assert.equal(original.layer,'original');
  assert.equal(await peek(3,'小笼包'),undefined);
  await send(3,'observe',{content:text,privacy:'low'});
  assert.equal((await peek(3,'小笼包')).content,'小满最爱吃小笼包');
  await say(1,'谁爱吃小笼包？');
  const context=turns.at(-1).at(-2).content;
  assert.match(context,/不是助手/);
  assert.equal(JSON.parse(context.split('\n').at(-1)).items[0].content,'小叶最爱吃小笼包');
  assert.doesNotMatch(context,/我最爱吃|小满/);
});

test('group, quoted, third party and ambiguous claims never turn into individual preferences',async t=>{
  for(const text of ['他最爱吃汤圆','我妈妈喜欢汤圆','我们的同事喜欢汤圆','你爱吃汤圆','小圆说“我喜欢汤圆”','我跟同事都喜欢汤圆','她喜欢汤圆，我喜欢茶']){
    assert.equal(memorySubject(text),'unspecified',text);
    assert.equal(attributedSummary(text,'用户喜欢汤圆'),undefined);
  }
  const content='我们都喜欢汤圆呀！';
  assert.equal(memorySubject(content),'group');
  assert.equal(attributedSummary(content,'用户喜欢汤圆'),undefined);
  assert.equal(attributedSummary(content,'我们都喜欢汤圆'),'我们都喜欢汤圆');
  const {send}=await fixture(t,{userNames:{one:'小叶'},model:{async classify(){
    return rating({fact:true},'我们都喜欢汤圆',{scope:'汤圆'});
  }}});
  await send(0,'observe',{content,privacy:'low'});
  const [group]=(await send(1,'recall',{query:'汤圆'})).items;
  assert.equal(group.speaker,'user');
  assert.equal(group.subject,'group');
  assert.equal(group.content,'我们都喜欢汤圆');
  assert.equal(attributedSummary('我喜欢茶','用户喜欢茶'),'用户喜欢茶');
  assert.equal(attributedSummary('我不喜欢茶','用户喜欢茶'),undefined);
  assert.equal(attributedSummary('I like tea.','The user likes tea.'),'The user likes tea.');
  assert.equal(attributedSummary('我喜欢茶','我们喜欢茶'),undefined);
});

test('legacy automatic memory gets scoped attribution at read time with no ledger rewrite',async t=>{
  const {captureEvent}=await import('../../runtime/capture/gateway.mjs');
  const {send,root,paths}=await fixture(t,{userNames:{one:'小叶'}});
  const text='哇！小饼干！！我最爱吃小饼干了呀！';
  const profile=join(root,'user-one');
  const event={id:'web:legacy',source:'web',timestamp:new Date().toISOString(),content:text,
    tags:['event','topic:饼干','auto:keep','value:fact','value:subjective','resonance:care'],
    confidence:0.8,salience:0.9,privacy:'low'};
  await captureEvent(profile,event);
  const before=await readFile(paths.captureInbox,'utf8');
  const read=async query=>(await send(0,'recall',{query})).items[0];
  assert.equal((await read('饼干')).content,'小叶最爱吃小饼干');
  assert.equal((await read('饼干原话')).content,text);
  assert.equal(await readFile(paths.captureInbox,'utf8'),before);
  assert.equal(recallSummary(text,'我最爱吃小饼干'),'用户最爱吃小饼干');
  assert.equal(recallSummary(text,'我不吃小饼干'),undefined);
  await send(0,'remember',{...sample,subject:'user',userName:'冒充'});
  const manual=await read(sample.topic);
  assert.equal(manual.speaker,undefined);
  assert.equal(manual.content,sample.content);
});
