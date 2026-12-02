// Exercise the mounted /family client component with synthetic auth/data.
// Install esbuild and jsdom as no-save test dependencies, or set QA_MODULES
// to a directory containing those packages.
const path=require('node:path');
const load=name=>require(process.env.QA_MODULES?path.join(process.env.QA_MODULES,name):name);
const {buildSync}=load('esbuild');
const {JSDOM}=load('jsdom');
const assert=require('node:assert/strict');
const React=require('react');
const {act}=React;

const dom=new JSDOM('<div id="root"></div>',{url:'https://example.test/family',pretendToBeVisual:true});
Object.assign(global,{window:dom.window,document:dom.window.document,sessionStorage:dom.window.sessionStorage,location:dom.window.location,FormData:dom.window.FormData,IS_REACT_ACT_ENVIRONMENT:true});
let clipboard='';
Object.defineProperty(global.navigator,'clipboard',{value:{writeText:async text=>{clipboard=text}},configurable:true});
const {createRoot}=require('react-dom/client');
const spaces=[
 {id:'space-a',owner_id:'owner',member_id:'a',accepted_at:'ok',label:'حساب الاختبار الأول'},
 {id:'space-b',owner_id:'owner',member_id:'b',accepted_at:'ok',label:'حساب الاختبار التاني'},
];
const description='[MEZ:1:groceries]\nخضار السوق';
const items=[
 {id:'a-new',space_id:'space-a',kind:'expense',amount:'275.50',currency:'EGP',occurred_on:'2026-11-30',description,purchase_merchant:'سوق الحي',purchase_channel:'store',purchase_payment:'cash'},
 {id:'a-old',space_id:'space-a',kind:'expense',amount:'200',currency:'EGP',occurred_on:'2026-11-29',description,purchase_merchant:'سوق تاني',purchase_channel:'store',purchase_payment:'card'},
 {id:'b-new',space_id:'space-b',kind:'expense',amount:'800',currency:'EGP',occurred_on:'2026-11-30',description:'[MEZ:1:education]\nكتب الدراسة'},
];
items.push(
 {id:'paid',space_id:'space-a',kind:'allowance',amount:'7000',currency:'EGP',occurred_on:'2026-11-01',description:'مدخول تجريبي'},
 {id:'not-paid',space_id:'space-a',kind:'allowance',amount:'4500',currency:'EGP',occurred_on:'2026-11-01',status:'pending',description:'مدخول لسه'},
 ...[['home',1800],['education',900],['food',1300]].map(([cat,amount])=>({id:cat,space_id:'space-a',kind:'expense',amount,currency:'EGP',occurred_on:'2026-11-25',description:'[MEZ:1:'+cat+']\nتجربة'}))
);
const comments=[
 {id:'test-a',entry_id:'a-new',created_at:'2026-12-01T02:00:00Z',author_side:'member',body:'رسالة تجريبية أولى'},
 {id:'test-b',entry_id:'b-new',created_at:'2026-12-01T02:00:00Z',author_side:'member',body:'تعليق خاص بالسجل التاني'}
];
const sent=[];
let user='owner',migration=true;
const mock={auth:{
 getSession:async()=>({data:{session:{user:{id:user}}}}),
 onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})
},from(table){
 const filters={};let insertBody=null, cols='';
 const read=()=>{
  if(!migration && table==='family_purchase_comments')return {error:{code:'PGRST205'}};
  if(!migration && cols.includes('purchase_merchant'))return {error:{code:'42703'}};
  const allowed=spaces.filter(s=>s.owner_id===user||s.member_id===user);
  const allowedItems=items.filter(r=>allowed.some(s=>s.id===r.space_id));
  const scope=table==='family_spaces'?allowed:table==='family_entries'?allowedItems:comments.filter(r=>allowedItems.some(x=>x.id===r.entry_id));
  if(insertBody){
   sent.push({table,body:insertBody});
   if(table==='family_purchase_comments'){
    const record={...insertBody,created_at:'2026-12-01T08:00:00Z'};comments.push(record);return {data:record};
   }
   items.unshift({...insertBody,id:'insert-test'});return {data:null};
  }
  return {data:scope.filter(r=>Object.entries(filters).every(([k,v])=>r[k]===v))};
 };
 return {select(projection){cols=projection;return this;},eq(k,v){filters[k]=v;return this;},order(){return this;},limit(){return this;},or(){return this;},range:async()=>read(),then(resolve){resolve(read());},insert(body){insertBody=body;return this;},single:async()=>read()};
}};
const moduleHolder={exports:{}};
const bundle=buildSync({entryPoints:['app/family/page.jsx'],bundle:true,format:'cjs',platform:'node',jsx:'automatic',external:['react','react/jsx-runtime','../../lib/supabase'],loader:{'.css':'empty'},write:false}).outputFiles[0].text;
new Function('require','module','exports',bundle)(name=>name==='../../lib/supabase'?{supabase:mock}:require(name),moduleHolder,moduleHolder.exports);
const query=(selector,parent=document)=>parent.querySelector(selector);
const find=(selector,pattern,parent=document)=>[...parent.querySelectorAll(selector)].find(el=>pattern.test(el.textContent));
const props=node=>node[Object.keys(node).find(k=>k.startsWith('__reactProps'))];
const click=async node=>{assert.ok(node);await act(async()=>{node.click()});};
const change=async(node,value)=>{assert.ok(node);await act(async()=>{node.value=value;props(node).onChange({target:node})});};
const submit=async node=>{assert.ok(node);await act(async()=>{await props(node).onSubmit({preventDefault(){},currentTarget:node})});};
async function mount(id,enabled=true){
 user=id;migration=enabled;
 const root=createRoot(query('#root'));
 await act(async()=>{root.render(React.createElement(moduleHolder.exports.default));});
 return root;
};
async function close(root){await act(async()=>root.unmount());}
async function run(){
 let root=await mount('owner');
 await change(query('.family-dashboard-heading select'),'2026-11');
 assert.match(query('.family-balance-value').textContent,/٢٬٥٢٤٫٥/);
 assert.equal(query('.family-balance progress').value,64);
 assert.equal(document.querySelectorAll('.family-top li').length,3);
 assert.match(query('.family-flow.ledger-allowance').textContent,/\+٧٬٠٠٠/);
 assert.match(query('.family-flow.ledger-expense').textContent,/−٤٬٤٧٥٫٥/);
 assert.equal(find('button',/إضافة مصروف أو فاتورة/),undefined);
 await click(find('button',/راجع المصاريف والفواتير/));
 await click(query('.purchase-open'));
 assert.match(query('.purchase-thread').textContent,/رسالة تجريبية أولى/);
 assert.match(query('.purchase-thread').textContent,/سوق الحي/);
 assert.match(query('.purchase-thread').textContent,/كاش/);
 assert.match(query('.purchase-thread').textContent,/ده سعر سابق/);
 await click(find('button',/طلب مراجعة من مافريك/));
 await click(find('button',/نسخ طلب مراجعة لمافريك/));
 assert.match(clipboard,/275.50 EGP/);
 assert.doesNotMatch(clipboard,/رسالة تجريبية|حساب الاختبار|a-new/);
 await change(query('.purchase-thread form textarea'),'هل قارنتي سعر الكيلو؟');
 await submit(query('.purchase-thread form'));
 assert.match(query('.purchase-thread').textContent,/هل قارنتي سعر الكيلو/);
 assert.equal(sent.at(-1).body.author_side,'owner');
 assert.equal(sent.at(-1).body.entry_id,'a-new');
 query('.ledger-picker').open=true;
 await click(find('.ledger-account-card button',/حساب الاختبار التاني/));
 await change(query('.family-dashboard-heading select'),'2026-11');
 await click(find('button',/راجع المصاريف والفواتير/));
 await click(query('.purchase-open'));
 assert.match(query('.purchase-thread').textContent,/تعليق خاص بالسجل التاني/);
 assert.doesNotMatch(query('.purchase-thread').textContent,/هل قارنتي سعر الكيلو/);
 await close(root);

 root=await mount('a');
 assert.equal(query('.ledger-picker'),null);
 await change(query('.family-dashboard-heading select'),'2026-11');
 await click(find('.family-top button',/مصاريف البيت/));
 assert.equal(query('.ledger-category-filter select').value,'home');
 await click(find('.family-dashboard-nav button',/حسابي/));
 await click(find('button',/افتح شات المصاريف/));
 await click(query('.purchase-open'));
 assert.match(query('.purchase-thread').textContent,/هل قارنتي سعر الكيلو/);
 assert.doesNotMatch(query('.purchase-thread').textContent,/مراجعة وبديل أوفر|تعليق خاص بالسجل التاني/);
 await change(query('.purchase-thread form textarea'),'أيوه، قارنت السعر.');
 await submit(query('.purchase-thread form'));
 assert.match(query('.purchase-thread').textContent,/أيوه، قارنت السعر/);
 assert.equal(sent.at(-1).body.author_side,'member');
 await click(find('.family-dashboard-nav button',/حسابي/));
 await click(find('button',/إضافة مصروف أو فاتورة/));
 const add=query('.ledger-add form');
 assert.equal(query('.ledger-add').open,true);
 assert.equal(document.activeElement,query('[name=description]',add));
 await change(query('[name=description]',add),'خضار من السوق');
 await change(query('[name=category]',add),'groceries');
 query('[name=amount]',add).value='30';
 query('[name=purchase_merchant]',add).value='سوق تجريبي';
 query('[name=purchase_channel]',add).value='store';
 query('[name=purchase_payment]',add).value='card';
 await submit(add);
 assert.equal(sent.at(-1).body.purchase_merchant,'سوق تجريبي');
 assert.equal(sent.at(-1).body.purchase_channel,'store');
 assert.equal(sent.at(-1).body.purchase_payment,'card');
 await close(root);

 root=await mount('a',false);
 await change(query('.family-dashboard-heading select'),'2026-11');
 await click(find('button',/افتح شات المصاريف/));
 await click(query('.purchase-open'));
 assert.match(query('.purchase-thread').textContent,/الشات لسه مش متفعّل/);
 assert.equal(query('[name=purchase_merchant]'),null);
 assert.ok(query('.ledger-add [name=amount]'));
 await close(root);
 console.log('Mounted app UI: compact monthly dashboard, EGP flows/progress, category navigation, owner/member comment exchange, switching privacy, copy request, purchase metadata and missing migration fallback passed.');
}
run().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>dom.window.close());
