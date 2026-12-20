import {CURRENCIES,RATES,CATEGORIES,CYCLES,PAYMENTS,ICONS,TEMPLATES,ACTIONS,uid,pad,today,addDays,addMonths,monthStart,weekday,nextCharge,isActive,twd,yearly,charges,fresh,safeURL,normalizeData,normalizeItem,normalizeCard,cardBills,closingFor,dueFor,CARD_PAYMENT,MAX_CARDS} from './core.js';
import {createDrive,syncChoice} from './drive.js';

const KEY='subscription-ledger/v1/', stateKey=KEY+'state', configKey=KEY+'settings', recoveryKey=KEY+'recovery';
const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined&&text!==null)node.textContent=text;if(cls)node.className=cls;return node;};
function button(text,cls,cb){const b=el('button',text,'btn '+(cls||''));b.type='button';b.onclick=cb;return b;}
function get(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
function put(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}}
function readState(){
 try{const s=get(stateKey,null);return s?{data:normalizeData(s.data),pending:!!s.pending}:{data:fresh(),pending:false};}
 catch{return {data:fresh(),pending:false,invalid:true};}
}
let {data,pending,invalid}=readState();
let settings={clientId:'',device:'',account:'',...get(configKey,{})};
const f=$('item-form'), field=n=>f.elements.namedItem(n);
const drive=createDrive();
let editCardId=null, filter='', period='monthly', currentMonth=monthStart(today()), editId=null, editBase='', stateLabel='未連線', note='', timer, toastTimer, running=false, resync=false, verified=-1;
const money=(n,code='TWD')=>code==='TWD'?'NT$'+new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2}).format(n):new Intl.NumberFormat('zh-TW',{style:'currency',currency:code,currencyDisplay:'symbol',maximumFractionDigits:code==='JPY'?0:2}).format(n);
const taiwan=n=>money(n,'TWD');
const dateLabel=d=>d.replaceAll('-','/');
const dateShort=d=>Number(d.slice(5,7))+'/'+Number(d.slice(8));
const categoryColor=c=>['sky','mint','rose','sky','sun','mint','sun'][CATEGORIES.indexOf(c)]||'sun';
const eventColor=a=>({create:'mint',edit:'sky',pause:'sun',resume:'mint',delete:'rose',import:'sky',settings:'sun'})[a]||'sky';
function fill(select,choices){
 select.replaceChildren(...choices.map(x=>{
  const [v,label]=typeof x==='string'?[x,x]:x;const o=el('option',label);o.value=v;return o;
 }));
}
function toast(message){
 const box=$('toast');box.textContent=message;box.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>box.hidden=true,4800);
}
function blank(mark,title,desc){
 const box=el('div',null,'empty');box.append(el('span',mark,'empty-icon'),el('strong',title),el('p',desc));return box;
}
function showStatus(label=stateLabel, message=note){
 stateLabel=label;note=message;$('status-text').textContent=label;
 $('status').dataset.state=label;
 $('cloud-note').textContent=(note||(!drive.authorized()?'尚未連線。完成 Client ID 設定後，即可連接。':''))+(invalid?' 本機原始資料格式異常，請先匯出或匯入有效備份。':'');
 const connected=drive.authorized()&&verified===drive.generation();
 $('top-connect').textContent=connected?'立即同步':'連接 Google 雲端';
 $('connect').textContent=connected?'重新連接 Google 雲端':'連接 Google 雲端';
 $('disconnect').hidden=!connected;
 $('sync').disabled=!connected;
 for(const id of ['top-connect','connect'])$(id).disabled=label==='連線中';
}
function save(){
 if(!put(stateKey,{data,pending})){toast('無法寫入本機儲存，請立即匯出 JSON 備份。');return false;}
 return true;
}
function stamp(){return new Date(Math.max(Date.now(),Date.parse(data.updatedAt)+1)).toISOString();}
function log(action,name,changes){
 const at=stamp();
 data={...data,updatedAt:at,history:[{id:uid(),at,action,name,device:settings.device||(window.innerWidth<700?'手機':'電腦'),changes},...data.history]};
 pending=true;invalid=false;save();render();
 if(drive.authorized()){showStatus('待同步','已先寫入本機，稍後同步至 Google Drive。');queueSync();}
 else showStatus('未連線','已先寫入本機；連接後會與 Google Drive 比對。');
}
function queueSync(){clearTimeout(timer);timer=setTimeout(syncNow,1500);}
async function syncNow(){
 if(!drive.authorized()||verified!==drive.generation()||!settings.account)return;
 if(!navigator.onLine){showStatus('離線','待連線後重新同步。');return;}
 if(invalid){showStatus('需處理','本機資料格式異常，請先匯出原始資料，再匯入有效備份。');return;}
 if(running){resync=true;return;}
 if(pending && ['待同步'].includes(stateLabel))clearTimeout(timer);
 const gen=drive.generation();
 running=true;showStatus('同步中','正在比對本機與 Google Drive 的更新時間。');
 try{
  const remote=await drive.read();
  if(gen!==drive.generation())return;
  const current=data;
  const choice=syncChoice(current,remote?.data,pending);
  if(choice==='push'){
   await drive.write(current,remote?.id);
   if(gen!==drive.generation())return;
   if(data!==current){resync=true;return;}
   pending=false;save();
  }else if(choice!=='same'){
   if(choice==='backup-pull'){
    if(!put(recoveryKey,current))throw new Error('本機空間不足，無法先保存衝突備份。未取代資料。');
    toast('已載入雲端版本。被取代的本機版本可在設定下載。');
   }
   data=remote.data;pending=false;save();render();
  }else{pending=false;save();}
  showStatus('已同步','最近同步：'+new Date().toLocaleString('zh-TW')+'。');
 }catch(e){
  if(gen!==drive.generation())return;
  if(e.status===401)drive.disconnect();
  showStatus(drive.authorized()?'同步失敗':'未連線',e.message==='Failed to fetch'?'網路或 Google Drive 暫時無法連線，本機內容仍保留。':e.message);
 }finally{
  running=false;
  if(resync){resync=false;queueSync();}
 }
}
function validClient(id){return /^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(id);}
function connect(){
 if(!validClient(settings.clientId)){location.hash='settings';toast('請先在設定填入並儲存正確的 Google OAuth Client ID。');return;}
 drive.connect(settings.clientId,{
  change:showStatus,error:m=>{showStatus('未連線',m);toast(m);},
  ready: async user=>{
   const account=settings.clientId+'|'+user.permissionId;
   if(settings.account&&settings.account!==account){
    drive.disconnect();showStatus('未連線','偵測到不同 Google 帳號。為保護本機資料，未同步；請選原帳號，或使用新的瀏覽器使用者設定檔。');toast('不同 Google 帳號，已停止同步。');return;
   }
   settings.account=account;put(configKey,settings);verified=drive.generation();await syncNow();
  }
 });
}
function downloadBackup(payload,name='sub-tracker-backup'){
 const u=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
 const a=el('a');a.href=u;a.download=name+'-'+today()+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),3000);
}
function confirmAction(title,detail,label='確認'){
 const d=$('confirm-dialog');$('confirm-title').textContent=title;$('confirm-detail').textContent=detail;$('confirm-yes').textContent=label;d.returnValue='';d.showModal();
 return new Promise(resolve=>d.addEventListener('close',()=>resolve(d.returnValue==='yes'),{once:true}));
}
function tag(name,cls){return el('span',name,'tag '+cls);}
function rowCharge(c,withDate=false){
 const row=el('div',null,'charge-row');
 const content=el('div');
 content.append(el('strong',c.item.name),el('span',((withDate?dateShort(c.date)+' · ':'')+money(c.item.amount,c.item.currency)),'sub'));
 row.append(content,el('strong',taiwan(c.twd),'amount'));return row;
}
const cardOf=id=>id?data.cards.find(c=>c.id===id):null;
const paymentLabel=x=>x.payment+(cardOf(x.cardId)?' · '+cardOf(x.cardId).name:'');
const cardRule=c=>'每月 '+c.closingDay+' 日結帳 · '+c.dueDay+' 日繳款截止';
function billRow(b){
 const row=el('div',null,'charge-row due-row'), content=el('div');
 content.append(el('strong','💳 '+b.card.name+' 繳款截止'),el('span',dateShort(b.due)+' · '+(b.charges.length?'含 '+b.charges.length+' 筆訂閱':'這期沒有記在這張卡的訂閱'),'sub'));
 row.append(content,el('strong',b.charges.length?taiwan(b.total):'—','amount'));return row;
}
function billDetail(b){
 const box=el('section',null,'bill');
 box.append(billRow(b),el('p','結帳日 '+dateLabel(b.closing)+'，帳單期間 '+dateShort(b.periodStart)+'–'+dateShort(b.closing)+'。只算這裡記錄的訂閱，實際卡費以銀行帳單為準。','hint'));
 if(b.charges.length)box.append(...b.charges.map(c=>rowCharge(c,true)));
 return box;
}
function itemArtwork(x){
 const icon=el('span',x.icon,'item-icon '+categoryColor(x.category));icon.setAttribute('aria-hidden','true');
 if(x.image){
  const img=el('img');img.alt='';img.referrerPolicy='no-referrer';img.loading='lazy';
  img.onerror=()=>img.remove();img.src=x.image;icon.append(img);
 }
 return icon;
}
function itemCard(x){
 const active=isActive(x), next=nextCharge(x), card=el('article',null,'item'+(active?'':' paused'));
 const top=el('div',null,'item-top'), left=el('div',null,'item-main'), name=el('div',null,'item-text');
 name.append(el('h3',x.name),el('p',money(x.amount,x.currency)+'／'+CYCLES[x.cycle].replace(/^每/,'')+(x.currency==='TWD'?'':' · 約 '+taiwan(twd(x,data.rates))),'sub'));
 left.append(itemArtwork(x),name);top.append(left,tag(x.category,categoryColor(x.category)));card.append(top);
 const details=el('div',null,'item-details');
 details.append(el('span',active?(x.trial&&x.trialEnd>today()?'試用中 · ':'')+(next?'下次 '+dateShort(next):'無預計扣款'):'已暫停'),el('span','月均 '+taiwan(yearly(x,data.rates)/12)));
 if(x.payment)details.append(el('span',paymentLabel(x)));card.append(details);
 const actions=el('div',null,'row compact');
 actions.append(button('編輯','mini',()=>openEditor(x)),button(active?'暫停':'恢復','mini',()=>changePause(x.id)),button('刪除','mini danger',()=>removeItem(x.id)));
 if(x.cancel){
  const link=el('a','退訂連結 ↗','cancel-link');link.href=x.cancel;link.target='_blank';link.rel='noopener noreferrer';actions.append(link);
 }
 card.append(actions);return card;
}
function renderOverview(){
 const items=data.subscriptions.filter(x=>!filter||x.category===filter), active=items.filter(isActive);
 const year=active.reduce((t,x)=>t+yearly(x,data.rates),0);
 const now=today(), from=monthStart(now), end=addDays(addMonths(from,1),-1);
 const actual=charges(items,data.rates,from,end).reduce((t,x)=>t+x.twd,0);
 $('total').textContent=taiwan(period==='annual'?year:year/12);
 $('total-caption').textContent=period==='annual'?'平均每年支出':'平均每月支出';
 for(const k of ['monthly','annual'])$(k).setAttribute('aria-pressed',String(period===k));
 $('stats').replaceChildren(...[
  ['年化總額',taiwan(year),'按週期換算','sky','01'],
  ['使用中項目',active.length+' 項','包含免費試用','rose','02'],
  ['平均每項（月）',taiwan(active.length?year/12/active.length:0),'以使用中項目計','mint','03'],
  ['本月訂閱費用',taiwan(actual),'依各日期的預估扣款','sun','04']
 ].map(([label,value,hint,c,no])=>{const a=el('article',null,'card stat '+c);a.append(el('span',no,'stat-no'),el('h2',label),el('p',value,'stat-number'),el('p',hint,'sub'));return a;}));
 const near=charges(items,data.rates,now,addDays(now,29));
 const dues=cardBills(data.subscriptions,data.cards,data.rates,now,addDays(now,29));
 $('card-dues').hidden=!dues.length;$('card-due-list').replaceChildren(...dues.map(billRow));
 $('upcoming').replaceChildren(...(near.length?near.map(c=>rowCharge(c,true)):[blank('↗','近期沒有扣款','接下來 30 天沒有預估扣款。')]));
 $('count').textContent=items.length+' 項';
 $('list').replaceChildren(...(items.length?items.map(itemCard):[blank('＋',filter?'此分類尚無訂閱':'還沒有訂閱','用「新增訂閱」開始記錄你的固定支出。')]));
}
function renderCalendar(){
 const from=currentMonth, end=addDays(addMonths(from,1),-1);
 const entries=charges(data.subscriptions,data.rates,from,end), grouped=new Map();
 for(const c of entries){if(!grouped.has(c.date))grouped.set(c.date,[]);grouped.get(c.date).push(c);}
 const bills=cardBills(data.subscriptions,data.cards,data.rates,from,end), dueOn=new Map();
 for(const b of bills){if(!dueOn.has(b.due))dueOn.set(b.due,[]);dueOn.get(b.due).push(b);}
 $('current-month').textContent=from.slice(0,4)+' 年 '+from.slice(5,7)+' 月';
 $('month-total').textContent='本月扣款合計 '+taiwan(entries.reduce((n,c)=>n+c.twd,0))+(bills.length?' · 卡費繳款截止 '+bills.length+' 筆':'');
 const grid=$('calendar-grid'), lead=weekday(from), cells=[];
 for(const d of ['日','一','二','三','四','五','六'])cells.push(el('div',d,'weekday'));
 for(let i=0;i<42;i++){
  const d=addDays(from,i-lead), contents=grouped.get(d)||[], due=dueOn.get(d)||[];
  const cell=el('div',null,'day'+(!d.startsWith(from.slice(0,7))?' out':'')+(d===today()?' today':''));
  if(contents.length||due.length){
   const b=el('button',null,'day-button');b.type='button';b.setAttribute('aria-label',dateLabel(d)+'，'+[contents.length?contents.length+' 筆扣款':'',due.length?due.map(x=>x.card.name).join('、')+' 繳款截止':''].filter(Boolean).join('，'));
   b.append(el('span',Number(d.slice(8)),'date'));
   const marks=[...due.map(x=>el('span','💳 '+x.card.name+' 截止','day-item due')),...contents.map(c=>el('span',c.item.name+' · '+taiwan(c.twd),'day-item '+categoryColor(c.item.category)))];
   b.append(...marks.slice(0,2));
   if(marks.length>2)b.append(el('span','＋'+(marks.length-2),'day-more'));
   b.onclick=()=>{
    $('day-title').textContent=dateLabel(d)+(contents.length?' 扣款明細':' 卡費繳款截止');
    const parts=due.map(billDetail);
    if(contents.length){
     if(due.length)parts.push(el('h3','當天扣款','day-section'));
     parts.push(el('p','合計 '+taiwan(contents.reduce((n,c)=>n+c.twd,0)),'calc-preview'),...contents.map(c=>rowCharge(c)));
    }
    $('day-data').replaceChildren(...parts);$('day-dialog').showModal();
   };
   cell.append(b);
  }else cell.append(el('span',Number(d.slice(8)),'date'));
  cells.push(cell);
 }
 grid.replaceChildren(...cells);
}
function renderHistory(){
 const items=[...data.history].sort((a,b)=>b.at.localeCompare(a.at));
 if(!items.length){$('history-list').replaceChildren(blank('↻','尚無異動記錄','新增或修改訂閱後會顯示在這裡。'));return;}
 $('history-list').replaceChildren(...items.map(h=>{
  const a=el('article',null,'event'), head=el('div',null,'row event-head'), displayTime=new Date(h.at).toLocaleString('zh-TW',{hour12:false});
  head.append(tag(ACTIONS[h.action],eventColor(h.action)),el('strong',h.name),el('span',displayTime+' · '+h.device,'sub'));
  a.append(head);
  for(const c of h.changes){
   const p=el('p',null,'diff');p.append(el('b',c.label+'：'),el('span',c.before||'無','before'),el('span',' → '),el('span',c.after||'無'));
   a.append(p);
  }
  return a;
 }));
}
const labels={name:'服務名稱',icon:'圖示',image:'圖片網址',category:'分類',price:'扣款金額',cycle:'週期',start:'起始日',trial:'試用期',payment:'付款方式',cancel:'退訂連結',active:'狀態'};
function values(x){
 return !x?{}:{name:x.name, icon:x.icon,image:x.image,category:x.category,price:money(x.amount,x.currency)+' '+x.currency,cycle:CYCLES[x.cycle],start:x.start,trial:x.trial?'至 '+x.trialEnd+' 首次扣款':'無試用',payment:paymentLabel(x),cancel:x.cancel,active:isActive(x)?'使用中':'暫停'};
}
function diff(a,b){
 const x=values(a),y=values(b);
 return Object.entries(labels).filter(([k])=>(x[k]||'')!==(y[k]||'')).map(([k,label])=>({label,before:x[k]||'',after:y[k]||''}));
}
function readForm(){
 const x=data.subscriptions.find(x=>x.id===editId);
 return normalizeItem({
  id:editId||'draft',name:field('name').value, icon:field('icon').value,image:field('image').value.trim(),
  category:field('category').value,amount:field('amount').value===''?NaN:Number(field('amount').value),currency:field('currency').value,
  cycle:field('cycle').value,start:field('start').value,trial:field('trial').checked,trialEnd:field('trialEnd').value,
  payment:field('payment').value,cardId:cardOf(field('cardId').value)?field('cardId').value:'',cancel:field('cancel').value.trim(),pauses:x?.pauses||[]
 });
}
function fillCardChoices(selected=''){
 fill(field('cardId'),[['','未指定哪一張'],...data.cards.map(c=>[c.id,c.name])]);
 field('cardId').value=data.cards.some(c=>c.id===selected)?selected:'';
 field('cardId').disabled=!data.cards.length;
 $('card-hint').textContent=data.cards.length?'會在扣款月曆標出這筆落在哪一期卡費。':'還沒有信用卡。到「設定」新增卡片的結帳日和繳款截止日後，就能在這裡選。';
}
function calcForm(){
 $('trial-row').hidden=!field('trial').checked;field('trialEnd').required=field('trial').checked;
 $('card-row').hidden=field('payment').value!==CARD_PAYMENT;
 try{
  const x=readForm(), date=nextCharge(x), card=cardOf(x.cardId);
  $('calc-preview').textContent='下次扣款：'+(date?dateLabel(date):'暫停中')+' · 月均約 '+taiwan(yearly(x,data.rates)/12)+(date&&card?' · 算進 '+card.name+' '+dateLabel(dueFor(card,closingFor(card,date)))+' 截止的卡費':'');
 }
 catch{$('calc-preview').textContent='填齊名稱、金額及起始日後，會顯示預估下次扣款與月均金額。';}
}
function renderTemplates(){
 const query=$('template-query').value.trim().toLowerCase();
 const found=TEMPLATES.filter(([n,k])=> !query||(n+' '+CATEGORIES[k]).toLowerCase().includes(query));
 $('template-results').replaceChildren(...(found.length?found.slice(0,query?15:9).map(([n,k,i])=>button(i+' '+n,'mini',()=>{
  field('name').value=n;field('category').value=CATEGORIES[k];field('icon').value=i;field('image').value='';field('amount').focus();calcForm();
 })): [el('span','找不到符合的範本，可直接輸入服務名稱。','hint')]));
}
function openEditor(x=null){
 editId=x?.id??null;editBase=x?JSON.stringify(x):'';
 $('edit-title').textContent=x?'編輯訂閱':'新增訂閱';$('templates').hidden=!!x;
 f.reset();$('form-error').textContent='';$('template-query').value='';
 const values=x||{name:'',icon:ICONS[0],image:'',category:CATEGORIES[0],amount:'',currency:'TWD',cycle:'monthly',start:today(),trial:false,trialEnd:'',payment:'',cardId:'',cancel:''};
 fillCardChoices(values.cardId);
 for(const n of ['name','icon','image','category','amount','currency','cycle','start','trialEnd','payment','cancel'])field(n).value=values[n];
 field('trial').checked=values.trial;renderTemplates();calcForm();$('editor').showModal();
}
async function changePause(id){
 const x=data.subscriptions.find(z=>z.id===id);if(!x)return;
 const d=today(), pauses=x.pauses.slice();const active=isActive(x);
 if(active){
  pauses.push({from:d,until:null});
 }else{
  const last=pauses.at(-1);
  pauses[pauses.length-1]={...last,until:d<last.from?last.from:d};
 }
 const y={...x,pauses};
 data={...data,subscriptions:data.subscriptions.map(z=>z.id===id?y:z)};
 log(active?'pause':'resume',x.name,diff(x,y));
 toast(active?'已暫停。此操作不會向服務商退訂。':'已恢復，沿用原扣款週期。');
}
async function removeItem(id){
 const x=data.subscriptions.find(z=>z.id===id);if(!x)return;
 if(!await confirmAction('刪除訂閱？','「'+x.name+'」會從訂閱與扣款月曆移除；異動記錄仍會保留。這不會取消服務商的訂閱。','刪除'))return;
 if(!data.subscriptions.some(z=>z.id===id))return;
 data={...data,subscriptions:data.subscriptions.filter(z=>z.id!==id)};log('delete',x.name,diff(x,null));toast('已刪除訂閱。');
}
function renderCards(){
 $('card-list').replaceChildren(...data.cards.map(c=>{
  const used=data.subscriptions.filter(x=>x.cardId===c.id).length, row=el('div',null,'card-entry'), text=el('div');
  text.append(el('strong','💳 '+c.name),el('span',cardRule(c)+' · 綁定 '+used+' 筆訂閱','sub'));
  const actions=el('div',null,'row compact');actions.append(button('編輯','mini',()=>editCard(c)),button('刪除','mini danger',()=>removeCard(c.id)));
  row.append(text,actions);return row;
 }));
 $('card-save').disabled=!editCardId&&data.cards.length>=MAX_CARDS;
}
function resetCardForm(){
 editCardId=null;$('card-name').value='';$('card-closing').value='1';$('card-due').value='15';
 $('card-save').textContent='新增信用卡';$('card-cancel').hidden=true;
}
function editCard(c){
 editCardId=c.id;$('card-name').value=c.name;$('card-closing').value=String(c.closingDay);$('card-due').value=String(c.dueDay);
 $('card-save').textContent='儲存變更';$('card-cancel').hidden=false;$('card-name').focus();
}
async function removeCard(id){
 const c=data.cards.find(z=>z.id===id);if(!c)return;
 const used=data.subscriptions.filter(x=>x.cardId===id);
 if(!await confirmAction('刪除這張信用卡？','「'+c.name+'」會從繳款截止日移除。'+(used.length?used.length+' 筆訂閱仍記為信用卡付款，但會改成未指定哪一張。':''),'刪除'))return;
 if(!data.cards.some(z=>z.id===id))return;
 const changes=[{label:'信用卡',before:c.name+'（'+cardRule(c)+'）',after:''}];
 if(used.length)changes.push({label:'綁定的訂閱',before:used.map(x=>x.name).join('、').slice(0,4000),after:'未指定哪一張'});
 data={...data,cards:data.cards.filter(z=>z.id!==id),subscriptions:data.subscriptions.map(x=>x.cardId===id?{...x,cardId:''}:x)};
 if(editCardId===id)resetCardForm();
 log('settings','信用卡：'+c.name,changes);toast('已刪除信用卡。');
}
function renderSettings(){
 renderCards();
 for(const c of CURRENCIES.slice(1)){const i=$('rate-'+c);if(document.activeElement!==i)i.value=data.rates[c];}
 const recovery=$('recovery');recovery.hidden=!get(recoveryKey,null);
}
function render(){renderOverview();renderCalendar();renderHistory();renderSettings();}
function switchTab(){
 const id=location.hash.slice(1);
 const tab=['overview','calendar','history','settings'].includes(id)?id:'overview';
 for(const section of document.querySelectorAll('.view'))section.hidden=section.id!==tab;
 for(const link of document.querySelectorAll('nav a'))if(link.dataset.tab===tab)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
 if(tab==='calendar')renderCalendar();
 window.scrollTo(0,0);
}

fill($('filter'),[['','全部分類'],...CATEGORIES]);$('filter').onchange=e=>{filter=e.target.value;renderOverview();};
fill(field('category'),CATEGORIES);fill(field('icon'),ICONS);fill(field('currency'),CURRENCIES);
fill(field('cycle'),Object.entries(CYCLES));fill(field('payment'),[['','未指定'],...PAYMENTS]);
$('rates-inputs').replaceChildren(...CURRENCIES.slice(1).map(c=>{
 const l=el('label',c+' → TWD'), i=el('input');
 i.id='rate-'+c;i.type='number';i.min='0.000001';i.max='1000000';i.step='any';i.required=true;i.inputMode='decimal';l.append(i);return l;
}));
const recovery=button('下載被取代的本機版本','',()=>{const d=get(recoveryKey,null);if(d)downloadBackup(d,'sub-tracker-recovery');});recovery.id='recovery';$('import').after(recovery);
for(const k of ['monthly','annual'])$(k).onclick=()=>{period=k;renderOverview();};
$('prev-month').onclick=()=>{if(currentMonth>'1900-01-01')currentMonth=addMonths(currentMonth,-1);renderCalendar();};
$('next-month').onclick=()=>{if(currentMonth<'2200-12-01')currentMonth=addMonths(currentMonth,1);renderCalendar();};
$('today-btn').onclick=()=>{currentMonth=monthStart(today());renderCalendar();};
$('add').onclick=()=>openEditor();
$('template-query').oninput=renderTemplates;
$('template-query').onkeydown=e=>{if(e.key==='Enter')e.preventDefault();};
f.oninput=()=>{ $('form-error').textContent='';calcForm();};
f.onsubmit=e=>{
 e.preventDefault();
 try{
  let x=readForm();
  if(editId){
   const old=data.subscriptions.find(y=>y.id===editId);
   if(!old||JSON.stringify(old)!==editBase)throw new Error('這筆訂閱剛在其他分頁或裝置更新。請關閉表單再重新開啟，以免蓋掉較新的資料。');
   const delta=diff(old,x);if(!delta.length){$('editor').close();return;}
   data={...data,subscriptions:data.subscriptions.map(y=>y.id===x.id?x:y)};log('edit',x.name,delta);
  }else{
   x={...x,id:uid()};data={...data,subscriptions:[...data.subscriptions,x]};log('create',x.name,diff(null,x));
  }
  $('editor').close();toast('已儲存訂閱。');
 }catch(e){$('form-error').textContent=e.message;}
};
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>$(b.dataset.close).close();
$('client-id').value=settings.clientId;$('device-name').value=settings.device;
$('cloud-settings').onsubmit=e=>{
 e.preventDefault();
 const clientId=$('client-id').value.trim(), device=$('device-name').value.trim();
 if(clientId&&!validClient(clientId)){toast('Client ID 應以 .apps.googleusercontent.com 結尾。');return;}
 if(settings.clientId!==clientId){
  drive.disconnect();settings.account='';
  showStatus('未連線','設定已更新，請連接對應的 Google Cloud 專案及帳號。');
 }
 settings={...settings,clientId,device};if(put(configKey,settings))toast('已儲存此裝置的設定。');else toast('無法儲存裝置設定。');
};
$('top-connect').onclick=()=>drive.authorized()?syncNow():connect();$('connect').onclick=connect;$('sync').onclick=syncNow;
$('disconnect').onclick=()=>{drive.disconnect();clearTimeout(timer);showStatus('未連線','已中斷這個分頁的授權，不影響既有本機及雲端資料。');};
const dayChoices=Array.from({length:31},(_,i)=>[String(i+1),'每月 '+(i+1)+' 日']);
fill($('card-closing'),dayChoices);fill($('card-due'),dayChoices);resetCardForm();
$('card-cancel').onclick=resetCardForm;
$('card-form').onsubmit=e=>{
 e.preventDefault();
 try{
  const old=editCardId?data.cards.find(c=>c.id===editCardId):null;
  if(editCardId&&!old){resetCardForm();throw new Error('這張卡剛在其他分頁或裝置被刪除。');}
  if(!old&&data.cards.length>=MAX_CARDS)throw new Error('最多記錄 '+MAX_CARDS+' 張信用卡。');
  const c=normalizeCard({id:old?.id||uid(),name:$('card-name').value,closingDay:Number($('card-closing').value),dueDay:Number($('card-due').value)});
  if(old){
   const changes=[['卡片名稱','name',v=>v],['結帳日','closingDay',v=>'每月 '+v+' 日'],['繳款截止日','dueDay',v=>'每月 '+v+' 日']].filter(([,k])=>old[k]!==c[k]).map(([label,k,show])=>({label,before:show(old[k]),after:show(c[k])}));
   if(!changes.length){resetCardForm();return;}
   data={...data,cards:data.cards.map(z=>z.id===c.id?c:z)};resetCardForm();log('settings','信用卡：'+c.name,changes);toast('已更新信用卡。');
  }else{
   data={...data,cards:[...data.cards,c]};resetCardForm();log('settings','信用卡：'+c.name,[{label:'新增信用卡',before:'',after:c.name+'（'+cardRule(c)+'）'}]);toast('已新增信用卡。編輯訂閱時可以指定這張卡。');
  }
 }catch(err){toast(err.message);}
};
$('rates-form').onsubmit=e=>{
 e.preventDefault();
 const rates={...data.rates}, changes=[];
 for(const c of CURRENCIES.slice(1)){const v=Number($('rate-'+c).value);if(v!==rates[c]){changes.push({label:c+' → TWD',before:String(rates[c]),after:String(v)}); rates[c]=v;}}
 if(!changes.length){toast('匯率沒有變更。');return;}
 data={...data,rates};log('settings','參考匯率',changes);toast('已更新參考匯率。');
};
$('export').onclick=()=>downloadBackup(invalid?get(stateKey,data):data);
$('import').onclick=()=>$('import-file').click();
$('import-file').onchange=async e=>{
 const input=e.target, file=input.files[0];input.value='';if(!file)return;
 try{
  if(file.size>10*1024*1024)throw new Error('JSON 備份超過 10 MB，未匯入。');
  const next=normalizeData(JSON.parse(await file.text()));
  const ok=await confirmAction('匯入並取代資料？','備份含 '+next.subscriptions.length+' 項訂閱。匯入會取代目前資料，並在連線時同步。','匯入並取代');
  if(!ok)return;
  if(!put(recoveryKey,invalid?get(stateKey,data):data))throw new Error('無法先保存原有資料，未匯入。請手動備份後再試。');
  const before=data.subscriptions.length;
  const updatedAt=next.updatedAt>data.updatedAt?next.updatedAt:data.updatedAt;
  data={...next,updatedAt};log('import','JSON 備份',[{label:'訂閱項數',before:String(before),after:String(next.subscriptions.length)}]);toast('已匯入 JSON 備份。');
 }catch(e){toast(e instanceof SyntaxError?'這不是有效的 JSON 檔。':e.message);}
};
addEventListener('hashchange',switchTab);
addEventListener('online',()=>{if(drive.authorized())syncNow();});
addEventListener('offline',()=>{if(drive.authorized())showStatus('離線','待連線後重新同步。');});
addEventListener('storage',e=>{
 if(e.key!==stateKey)return;
 const updated=readState();if(updated.invalid)return;
 data=updated.data;pending=updated.pending;render();
 if(pending&&drive.authorized())queueSync();
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){render();if(drive.authorized())syncNow();}});
setInterval(()=>{if(!document.hidden&&drive.authorized())syncNow();},60000);
showStatus();switchTab();render();
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});

