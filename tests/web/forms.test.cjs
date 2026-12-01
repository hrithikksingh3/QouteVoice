const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ts=require('typescript'),React=require('react'),{create,act}=require('react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT=true;
const root=path.resolve(__dirname,'../../apps/web');
const webRequire=require('node:module').createRequire(path.join(root,'package.json')); // resolve next/* like the app does
function component(file,api,runtime={}){
  const cache=new Map();
  function load(filename){
    filename=path.resolve(filename);if(!path.extname(filename))filename=fs.existsSync(filename+'.tsx')?filename+'.tsx':filename+'.ts';
    if(cache.has(filename))return cache.get(filename);
    const output=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
    const exports={};cache.set(filename,exports);
    const customRequire=id=>{
      if(id==='@/lib/api')return {api,money:(v,c='INR')=>c+' '+v};
      if(id==='@/components/ConfirmProvider')return {useConfirm:()=>async()=>true,ConfirmProvider:({children})=>children};
      if(id==='@/components/Shell')return {Shell:({children})=>React.createElement('main',null,children)};
      if(id==='@/components/EditorDialog')return {EditorDialog:({children})=>React.createElement('section',null,children)};
      if(id==='next/link')return ({children,...props})=>React.createElement('a',props,children);
      if(id.startsWith('@/'))return load(path.join(root,id.slice(2)));
      if(id.startsWith('.'))return load(path.join(path.dirname(filename),id));
      return webRequire(id);
    };
    const schedule=runtime.setTimeout||setTimeout;
    const browserWindow={confirm:()=>true,setTimeout:schedule,clearTimeout,...runtime.window};
    vm.runInNewContext(output,{exports,require:customRequire,console,Error,setTimeout:schedule,clearTimeout,AbortController,window:browserWindow,URLSearchParams,location:{search:runtime.search||''},history:{replaceState(){}}},{filename});
    return exports;
  }
  return load(path.join(root,file));
}
const client={id:'client-1',name:'Before',company:'Studio',email:'hello@example.test'};
test('client editor updates an existing client, not creates a duplicate',async()=>{
  const calls=[];let saved;const {ClientEditor}=component('components/ClientEditor.tsx',async(p,o)=>{calls.push([p,o]);return {...client,name:'After'}});
  let view;await act(async()=>{view=create(React.createElement(ClientEditor,{client,onSaved:c=>saved=c,onCancel(){}}))});
  await act(async()=>view.root.findAllByType('input')[0].props.onChange({target:{value:'After'}}));
  await act(async()=>view.root.findByType('form').props.onSubmit({preventDefault(){}}));
  assert.equal(calls[0][0],'/clients/client-1');assert.equal(calls[0][1].method,'PUT');assert.equal(JSON.parse(calls[0][1].body).name,'After');assert.equal(saved.name,'After');
  await act(async()=>view.unmount());
});
test('optional blank email is sent as null and failures remain visible',async()=>{
  let body;const {ClientEditor}=component('components/ClientEditor.tsx',async(p,o)=>{body=JSON.parse(o.body);throw new Error('Please check your details.')});
  let view;await act(async()=>{view=create(React.createElement(ClientEditor,{onSaved(){},onCancel(){}}))});
  await act(async()=>view.root.findByType('form').props.onSubmit({preventDefault(){}}));
  assert.equal(body.email,null);assert.equal(view.root.findByProps({role:'alert'}).children[0],'Please check your details.');
  assert.equal(view.root.findAllByType('button')[0].props.disabled,false);await act(async()=>view.unmount());
});
test('service editor provides platform and deliverable suggestions for an empty account',async()=>{
  const {DeliverableEditor}=component('components/DeliverableEditor.tsx',async()=>[{name:'Instagram',active:true},{name:'YouTube',active:true}]);
  let view;await act(async()=>{view=create(React.createElement(DeliverableEditor,{onSaved(){},onCancel(){}}))});
  assert.equal(view.root.findByType('select').findAllByType('option').length,2);
  assert.ok(view.root.findByType('datalist').findAllByType('option').some(o=>o.props.value==='Reel'));
  await act(async()=>view.root.findByType('select').props.onChange({target:{value:'YouTube'}}));
  assert.ok(view.root.findByType('datalist').findAllByType('option').some(o=>o.props.value==='Short'));
  await act(async()=>view.unmount());
});
test('client directory exposes working edit and delete actions',async()=>{
  const calls=[];let rows=[client];const {default:Clients}=component('app/clients/page.tsx',async(p,o)=>{calls.push([p,o]);if(o?.method==='DELETE'){rows=[];return}return {items:rows,total:rows.length}});
  let view;await act(async()=>{view=create(React.createElement(Clients))});
  const button=text=>view.root.findAllByType('button').find(b=>b.children.join('')===text);
  assert.ok(button('Edit'));await act(async()=>button('Delete').props.onClick());
  assert.ok(calls.some(([p,o])=>p==='/clients/client-1'&&o?.method==='DELETE'));
  assert.ok(button('Add your first client'));await act(async()=>view.unmount());
});
test('package editor persists changes through PUT and includes item rates',async()=>{
  const calls=[];const d={id:'d1',name:'Reel',platform:'Instagram',defaultRate:100,currency:'INR',active:true};
  const p={id:'p1',name:'Launch',currency:'INR',active:true,discountAmount:0,individualValue:100,finalPrice:100,items:[{deliverableId:'d1',name:'Reel',quantity:1,unitRate:100}]};
  const {default:Packages}=component('app/packages/page.tsx',async(url,options)=>{calls.push([url,options]);return url==='/deliverables'?[d]:url==='/packages'?[p]:p});
  let view;await act(async()=>{view=create(React.createElement(Packages))});
  await act(async()=>view.root.findAllByType('button').find(b=>b.children.join('')==='Edit package').props.onClick());
  await act(async()=>view.root.findByType('form').props.onSubmit({preventDefault(){}}));
  const update=calls.find(([url,o])=>url==='/packages/p1'&&o?.method==='PUT');assert.ok(update);assert.equal(JSON.parse(update[1].body).items[0].unitRate,100);
  await act(async()=>view.unmount());
});
test('quotation autosave queues one follow-up save instead of a retry loop',()=>{
  const page=fs.readFileSync(path.join(root,'app/quotations/new/page.tsx'),'utf8');
  assert.doesNotMatch(page,/setCycle\s*\(/);
  assert.match(page,/pendingSave\.current=true/);
  assert.match(page,/savedSuccessfully&&\(pendingSave\.current\|\|editRevision\.current!==savedRevision\.current\)/);
  assert.match(page,/conflictRetry\.current/);
  assert.match(page,/retryConflict=e instanceof ApiError&&e\.status===409/);
  assert.match(page,/editRevision=useRef\(0\),savedRevision=useRef\(0\)/);
  assert.match(page,/id&&valid&&!saving&&!dirty/);
  assert.doesNotMatch(page,/serialized===lastSaved\.current/);
  assert.doesNotMatch(page,/\[ready,valid,totals,serialized/);
});
test('an existing saved draft unlocks Preview & generate even when the API includes additional fields',async()=>{
  const quotation={id:'quote-1',status:'Draft',client:{id:'client-1',name:'Acme'},clientId:'client-1',campaignName:'Launch',issueDate:'2026-10-11',expiryDate:'2026-11-11',currency:'INR',discountAmount:0,taxRate:0,adjustmentAmount:0,paymentTerms:'',terms:'',notes:'',items:[{platform:'Instagram',name:'Reel',quantity:1,unitRate:4000,amount:4000}],packages:[]};
  const {default:NewQuote}=component('app/quotations/new/page.tsx',async url=>{
    if(url==='/clients?pageSize=100')return {items:[client]};
    if(url==='/deliverables'||url==='/packages')return [];
    if(url==='/profile')return {currency:'INR'};
    if(url==='/quotations/quote-1')return {quotation};
    throw new Error('Unexpected request: '+url);
  },{search:'?draft=quote-1'});
  let view;await act(async()=>{view=create(React.createElement(NewQuote));await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve))});
  const preview=view.root.findAllByType('a').find(link=>link.children.join('').includes('Preview & generate'));
  assert.ok(preview);assert.equal(preview.props.href,'/quotations/view/?id=quote-1'); // the static export has no /quotations/<id> page
  await act(async()=>view.unmount());
});
test('a pricing-preview request failure does not lock a saved quotation',async()=>{
  const quotation={id:'quote-2',status:'Draft',clientId:'client-1',campaignName:'Launch',issueDate:'2026-10-11',expiryDate:'2026-11-11',currency:'INR',discountAmount:0,taxRate:0,adjustmentAmount:0,paymentTerms:'',terms:'',notes:'',items:[{platform:'Instagram',name:'Reel',quantity:1,unitRate:4000}],packages:[]};
  const {default:NewQuote}=component('app/quotations/new/page.tsx',async url=>{
    if(url==='/clients?pageSize=100')return {items:[client]};
    if(url==='/deliverables'||url==='/packages')return [];
    if(url==='/profile')return {currency:'INR'};
    if(url==='/quotations/quote-2')return {quotation};
    if(url==='/quotations/calculate')throw new Error('Pricing preview unavailable');
    throw new Error('Unexpected request: '+url);
  },{search:'?draft=quote-2',setTimeout:fn=>{fn();return 0}});
  let view;await act(async()=>{view=create(React.createElement(NewQuote));await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve))});
  assert.ok(view.root.findAllByType('a').some(link=>link.children.join('').includes('Preview & generate')));
  await act(async()=>view.unmount());
});

test('every internal link and navigation target points at a page that exists in the static export', () => {
  const appDir = path.join(root, 'app');
  const pages = new Set(['/']);
  (function walk(dir, prefix) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(path.join(dir, entry.name), prefix + '/' + entry.name);
      else if (entry.name === 'page.tsx' && prefix) pages.add(prefix);
    }
  })(appDir, '');
  const files = [];
  function collect(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) collect(full); else if (/\.(tsx|ts)$/.test(entry.name)) files.push(full);
    }
  }
  collect(appDir);
  collect(path.join(root, 'components'));
  const bad = [];
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    for (const m of source.matchAll(/(?:href=\{?|push\(|replace\(|replaceState\(null,"",)\s*["'`](\/[a-zA-Z0-9\-\/]*)/g)) {
      const target = m[1].replace(/\/$/, '') || '/';
      if (!pages.has(target)) bad.push(path.relative(root, file) + ' -> ' + m[1]);
    }
  }
  assert.deepEqual(bad, [], 'links to routes with no page: ' + bad.join(', '));
});

test('API paths never carry a trailing slash (the Worker routes /clients, not /clients/)', () => {
  const bad = [];
  const scan = file => {
    const source = fs.readFileSync(file, 'utf8');
    // A complete path literal is followed by `,` or `)`; a literal followed by `+` is a prefix being extended.
    for (const m of source.matchAll(/\bapi[A-Za-z]*(?:<[^>]*>)?\(\s*["'`](\/[^"'`]*)["'`]\s*([,)+]?)/g)) {
      if (m[2] === '+') { if (/\/\?/.test(m[1])) bad.push(path.relative(root, file) + ' -> ' + m[1]); continue; }
      if (/\/(\?|$)/.test(m[1]) && m[1] !== '/') bad.push(path.relative(root, file) + ' -> ' + m[1]);
    }
  };
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full); else if (/\.(tsx|ts)$/.test(entry.name)) scan(full);
    }
  }
  walk(path.join(root, 'app'));
  walk(path.join(root, 'components'));
  assert.deepEqual(bad, []);
});
