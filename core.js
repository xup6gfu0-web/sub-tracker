const DAY = 86400000;
export const CURRENCIES = ['TWD','USD','JPY','EUR'];
export const RATES = Object.freeze({TWD:1,USD:32,JPY:0.22,EUR:35});
export const CATEGORIES = ['影音串流','音樂','AI 工具','雲端儲存','創作者會員','軟體服務','其他'];
export const CYCLES = {weekly:'每週',monthly:'每月',quarterly:'每季',semiannual:'每半年',annual:'每年'};
export const PAYMENTS = ['信用卡','簽帳金融卡','LINE Pay','Apple Pay','Google Pay','PayPal','電信代收','其他'];
export const ICONS = ['📺','🎬','🎵','🤖','☁️','🎨','💻','✨','🎮','📚','🧾'];
export const TEMPLATES = [
 ['Netflix',0,'🎬'],['Disney+',0,'📺'],['YouTube Premium',0,'📺'],['Spotify',1,'🎵'],['巴哈姆特動畫瘋',0,'🎬'],
 ['LINE TV',0,'📺'],['ChatGPT',2,'🤖'],['iCloud+',3,'☁️'],['Google One',3,'☁️'],['Apple Music',1,'🎵'],
 ['Claude',2,'🤖'],['Patreon',4,'🎨'],['Adobe Creative Cloud',5,'💻'],['Microsoft 365',5,'💻'],['Nintendo Switch Online',6,'🎮']
];
export const months = {monthly:1,quarterly:3,semiannual:6,annual:12};
export const uid = () => globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)+Date.now();
export const pad = n => String(n).padStart(2,'0');
export const today = (d=new Date()) => d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const utc = s => new Date(s+'T00:00:00Z');
const iso = d => d.toISOString().slice(0,10);
const validDate = s => typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && s>='1900-01-01' && s<='2200-12-31' && !isNaN(utc(s)) && iso(utc(s))===s;
export const addDays = (s,n) => iso(new Date(+utc(s)+n*DAY));
export function addMonths(s,n){
 const d=utc(s), y=d.getUTCFullYear(), m=d.getUTCMonth()+n;
 return iso(new Date(Date.UTC(y,m,Math.min(d.getUTCDate(),new Date(Date.UTC(y,m+1,0)).getUTCDate()))));
}
export const monthStart = s => s.slice(0,7)+'-01';
export const weekday = s => utc(s).getUTCDay();
export const firstCharge = item => item.trial ? item.trialEnd : item.start;
export function billedOn(item,date){
 return !(item.pauses||[]).some(p=>date>=p.from && (!p.until || date<p.until));
}
function startIndex(first, from, cycle){
 if(first>=from)return 0;
 if(cycle==='weekly')return Math.max(0,Math.floor((+utc(from)-+utc(first))/DAY/7));
 const f=utc(first), t=utc(from);
 return Math.max(0,Math.floor(((t.getUTCFullYear()-f.getUTCFullYear())*12+t.getUTCMonth()-f.getUTCMonth())/months[cycle]));
}
function nth(first,cycle,i){return cycle==='weekly' ? addDays(first,i*7) : addMonths(first,i*months[cycle]);}
export function datesBetween(item,from,to){
 const first=firstCharge(item), dates=[];
 if(first>to)return dates;
 for(let i=startIndex(first,from,item.cycle);;i++){
  const date=nth(first,item.cycle,i);if(date>to)break;
  if(date>=from&&billedOn(item,date))dates.push(date);
 }
 return dates;
}
export function nextCharge(item,from=today()){
 if(!isActive(item))return null;
 const first=firstCharge(item);
 for(let i=startIndex(first,from,item.cycle);i<startIndex(first,from,item.cycle)+500;i++){
  const date=nth(first,item.cycle,i);if(date>=from&&billedOn(item,date))return date;
 }
 return null;
}
export const isActive = x => !(x.pauses||[]).some(p=>!p.until);
export const twd = (item,rates) => item.amount*rates[item.currency];
export const yearly = (item,rates) => twd(item,rates)*(item.cycle==='weekly'?52:12/months[item.cycle]);
export function charges(items,rates,from,to){
 return items.flatMap(item=>datesBetween(item,from,to).map(date=>({item,date,twd:twd(item,rates)}))).sort((a,b)=>a.date.localeCompare(b.date)||a.item.name.localeCompare(b.item.name,'zh-Hant'));
}
export const fresh = () => ({schemaVersion:1,updatedAt:'1970-01-01T00:00:00.000Z',subscriptions:[],cards:[],history:[],rates:{...RATES}});
// 信用卡繳款截止日：結帳日當天（含）以前的扣款列入該期帳單，繳款截止日在結帳日之後。
// 月份沒有那一天（例如 31 日遇到 2 月）就用該月最後一天。
export const CARD_PAYMENT = '信用卡';
export const MAX_CARDS = 30;
export function dayOfMonth(ym,day){
 const y=Number(ym.slice(0,4)), m=Number(ym.slice(5,7))-1;
 return ym+'-'+pad(Math.min(day,new Date(Date.UTC(y,m+1,0)).getUTCDate()));
}
const shiftMonth = (ym,n) => addMonths(ym+'-01',n).slice(0,7);
export function closingFor(card,date){
 const c=dayOfMonth(date.slice(0,7),card.closingDay);
 return date<=c?c:dayOfMonth(shiftMonth(date.slice(0,7),1),card.closingDay);
}
export function dueFor(card,closing){
 // 截止日（每月幾日）大於結帳日就在同月，否則在下個月；小月被壓到月底而不晚於結帳日時，順延一天。
 const ym=card.dueDay>card.closingDay?closing.slice(0,7):shiftMonth(closing.slice(0,7),1);
 const d=dayOfMonth(ym,card.dueDay);
 return d>closing?d:addDays(closing,1);
}
export function cardBills(items,cards,rates,from,to){
 const bills=[];
 for(const card of cards){
  const mine=items.filter(x=>x.cardId===card.id);
  for(let ym=shiftMonth(from.slice(0,7),-2);ym<=to.slice(0,7);ym=shiftMonth(ym,1)){
   const closing=dayOfMonth(ym,card.closingDay), due=dueFor(card,closing);
   if(due<from||due>to)continue;
   const periodStart=addDays(dayOfMonth(shiftMonth(ym,-1),card.closingDay),1);
   const list=charges(mine,rates,periodStart,closing);
   bills.push({card,closing,due,periodStart,charges:list,total:list.reduce((n,c)=>n+c.twd,0)});
  }
 }
 return bills.sort((a,b)=>a.due.localeCompare(b.due)||a.card.name.localeCompare(b.card.name,'zh-Hant'));
}
export const safeURL = u => {try{const x=new URL(u);return x.protocol==='https:'||x.protocol==='http:'?x.href:'';}catch{return '';}};
function check(ok,message){if(!ok)throw new Error(message);}
const shortString = (x,n) => typeof x==='string' && x.length<=n;
const validTime = t => typeof t==='string' && /^\d{4}-\d{2}-\d{2}T/.test(t) && Number.isFinite(Date.parse(t));
export const ACTIONS = {create:'新增',edit:'修改',pause:'暫停',resume:'恢復',delete:'刪除',import:'匯入備份',settings:'調整設定'};
const validDay = d => Number.isInteger(d)&&d>=1&&d<=31;
export function normalizeCard(x){
 check(x&&typeof x==='object','信用卡格式不正確。');
 check(shortString(x.id,100)&&x.id&&shortString(x.name,40)&&x.name.trim(),'請填寫信用卡名稱（40 字以內）。');
 check(validDay(x.closingDay)&&validDay(x.dueDay),'結帳日與繳款截止日要是每月 1 到 31 日。');
 return {id:x.id,name:x.name.trim(),closingDay:x.closingDay,dueDay:x.dueDay};
}
export function normalizeItem(x){
 check(x&&typeof x==='object','訂閱格式不正確。');
 check(shortString(x.id,100)&&x.id && shortString(x.name,90)&&x.name.trim(),'缺少訂閱名稱或識別碼。');
 check(CATEGORIES.includes(x.category)&&CURRENCIES.includes(x.currency)&&Object.hasOwn(CYCLES,x.cycle),'分類、幣別或週期不正確。');
 check(typeof x.amount==='number'&&Number.isFinite(x.amount)&&x.amount>=0&&x.amount<=1e9,'金額必須介於 0 與 10 億。');
 check(validDate(x.start)&&(!x.trial||(validDate(x.trialEnd)&&x.trialEnd>x.start)),'起始日無效，或首次扣款日未晚於試用起始日。');
 const pauses=x.pauses??[];
 check(Array.isArray(pauses)&&pauses.every((p,i)=>p&&validDate(p.from)&&(p.until===null?i===pauses.length-1:(validDate(p.until)&&p.until>=p.from))&&(!i||(pauses[i-1]?.until&&p.from>=pauses[i-1].until))),'暫停期間不正確。');
 const image=x.image?safeURL(x.image):'', cancel=x.cancel?safeURL(x.cancel):'';
 check((!x.image || image)&&(!x.cancel || cancel)&&image.length<=2048&&cancel.length<=2048,'請使用有效的 HTTP 或 HTTPS 網址。');
 return {id:x.id,name:x.name.trim(),icon:ICONS.includes(x.icon)?x.icon:ICONS[0],image,category:x.category,amount:x.amount,currency:x.currency,cycle:x.cycle,start:x.start,trial:!!x.trial,trialEnd:x.trial?x.trialEnd:'',payment:PAYMENTS.includes(x.payment)?x.payment:'',cardId:x.payment===CARD_PAYMENT&&shortString(x.cardId,100)?x.cardId:'',cancel,pauses:pauses.map(p=>({from:p.from,until:p.until}))};
}
export function normalizeData(x){
 check(x&&x.schemaVersion===1&&validTime(x.updatedAt)&&Array.isArray(x.subscriptions)&&Array.isArray(x.history),'不是支援的訂閱備份（格式版本 1）。');
 const rawCards=x.cards??[];
 check(Array.isArray(rawCards)&&rawCards.length<=MAX_CARDS,'備份內的信用卡資料不正確。');
 const cards=rawCards.map(normalizeCard), cardIds=new Set(cards.map(c=>c.id));
 check(cardIds.size===cards.length,'備份內有重複的信用卡識別碼。');
 const subscriptions=x.subscriptions.map(normalizeItem).map(y=>y.cardId&&!cardIds.has(y.cardId)?{...y,cardId:''}:y), ids=new Set(subscriptions.map(y=>y.id));
 check(ids.size===subscriptions.length,'備份內有重複的訂閱識別碼。');
 const rates={...RATES,...(x.rates??{})};
 for(const c of CURRENCIES)check(typeof rates[c]==='number'&&Number.isFinite(rates[c])&&rates[c]>0&&rates[c]<=1e6,'備份內有無效的匯率。');
 const history=x.history.map(h=>{
  check(h&&shortString(h.id,100)&&h.id&&validTime(h.at)&&Object.hasOwn(ACTIONS,h.action)&&shortString(h.name,120)&&shortString(h.device,45)&&Array.isArray(h.changes)&&h.changes.length<=35,'備份內有無效的異動紀錄。');
  return {id:h.id,at:new Date(h.at).toISOString(),action:h.action,name:h.name,device:h.device,changes:h.changes.map(c=>{
   check(c&&shortString(c.label,120)&&shortString(c.before,4096)&&shortString(c.after,4096),'備份內有無效的異動明細。');return {label:c.label,before:c.before,after:c.after};
  })};
 });
 return {schemaVersion:1,updatedAt:new Date(x.updatedAt).toISOString(),subscriptions,cards,history,rates:{TWD:1,USD:rates.USD,JPY:rates.JPY,EUR:rates.EUR}};
}
