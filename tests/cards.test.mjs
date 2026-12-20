import test from 'node:test';
import assert from 'node:assert/strict';
import {dayOfMonth,closingFor,dueFor,cardBills,normalizeData,normalizeItem,normalizeCard,fresh,addDays,RATES} from '../core.js';

const card=(closingDay,dueDay,id='c1',name='玉山')=>({id,name,closingDay,dueDay});
const item=(over={})=>normalizeItem({id:'s1',name:'Netflix',category:'影音串流',amount:390,currency:'TWD',cycle:'monthly',start:'2026-01-10',payment:'信用卡',cardId:'c1',...over});

test('月份沒有那一天時用月底', ()=>{
 assert.equal(dayOfMonth('2027-02',31),'2027-02-28');
 assert.equal(dayOfMonth('2028-02',30),'2028-02-29');
 assert.equal(dayOfMonth('2026-04',31),'2026-04-30');
 assert.equal(dayOfMonth('2026-12',5),'2026-12-05');
});

test('結帳日當天以前算本期，之後算下一期', ()=>{
 const c=card(5,20);
 assert.equal(closingFor(c,'2026-12-05'),'2026-12-05');
 assert.equal(closingFor(c,'2026-12-06'),'2027-01-05');
 assert.equal(closingFor(c,'2026-11-30'),'2026-12-05');
});

test('截止日在結帳日之後：同月或下個月', ()=>{
 assert.equal(dueFor(card(5,20),'2026-12-05'),'2026-12-20');
 assert.equal(dueFor(card(25,10),'2026-12-25'),'2027-01-10');
 assert.equal(dueFor(card(15,15),'2026-12-15'),'2027-01-15');
 assert.equal(dueFor(card(31,31),'2027-02-28'),'2027-03-31');
 assert.equal(dueFor(card(28,31),'2027-03-28'),'2027-03-31');
 assert.equal(dueFor(card(28,31),'2027-02-28'),'2027-03-01');
 assert.equal(dueFor(card(30,5),'2027-02-28'),'2027-03-05');
});

test('跨年：12 月下旬的扣款落在 1 月截止的帳單', ()=>{
 const c=card(25,10), items=[item({start:'2026-01-28'})];
 const bills=cardBills(items,[c],RATES,'2027-01-01','2027-01-31');
 assert.equal(bills.length,1);
 assert.equal(bills[0].due,'2027-01-10');
 assert.equal(bills[0].closing,'2026-12-25');
 assert.equal(bills[0].periodStart,'2026-11-26');
 assert.deepEqual(bills[0].charges.map(x=>x.date),['2026-11-28']);
 assert.equal(bills[0].total,390);
});

test('每筆扣款只算進一期，而且和 closingFor 一致', ()=>{
 for(const [cd,dd] of [[5,20],[25,10],[31,15],[30,5],[1,1],[28,31]]){
  const c=card(cd,dd), items=[item({start:'2026-01-31'}),item({id:'s2',name:'週刊',cycle:'weekly',start:'2026-01-03'})];
  const bills=cardBills(items,[c],RATES,'2026-03-01','2027-06-30');
  const seen=new Map();
  for(const b of bills){
   assert.ok(b.due>b.closing);
   for(const ch of b.charges){
    const k=ch.item.id+ch.date;assert.ok(!seen.has(k),'重複 '+k);seen.set(k,1);
    assert.equal(closingFor(c,ch.date),b.closing);
    assert.equal(dueFor(c,b.closing),b.due);
   }
  }
  // 每個月結帳一次：截止日不重複，帳單期間首尾相接
  assert.equal(new Set(bills.map(b=>b.due)).size,bills.length);
  for(let i=1;i<bills.length;i++)assert.equal(bills[i].periodStart,addDays(bills[i-1].closing,1));
 }
});

test('只算綁定這張卡的訂閱', ()=>{
 const items=[item(),item({id:'s2',name:'Spotify',cardId:'c2'}),item({id:'s3',name:'LINE TV',payment:'LINE Pay',cardId:'c1'})];
 assert.equal(items[2].cardId,'');
 const bills=cardBills(items,[card(5,20),card(5,20,'c2','國泰')],RATES,'2026-12-01','2026-12-31');
 assert.equal(bills.length,2);
 const byCard=Object.fromEntries(bills.map(b=>[b.card.id,b.charges.map(c=>c.item.name)]));
 assert.deepEqual(byCard,{c1:['Netflix'],c2:['Spotify']});
});

test('暫停期間的扣款不算進卡費', ()=>{
 const items=[item({pauses:[{from:'2026-11-01',until:null}]})];
 const [b]=cardBills(items,[card(5,20)],RATES,'2026-12-01','2026-12-31');
 assert.equal(b.charges.length,0);assert.equal(b.total,0);
});

test('舊資料沒有信用卡也能讀入', ()=>{
 const old={schemaVersion:1,updatedAt:'2026-12-01T00:00:00.000Z',history:[],rates:{...RATES},subscriptions:[{id:'a',name:'Netflix',icon:'🎬',category:'影音串流',amount:390,currency:'TWD',cycle:'monthly',start:'2026-01-10',trial:false,trialEnd:'',payment:'信用卡',cancel:'',pauses:[]}]};
 const d=normalizeData(old);
 assert.deepEqual(d.cards,[]);
 assert.equal(d.subscriptions[0].cardId,'');
 assert.deepEqual(normalizeData(fresh()).cards,[]);
});

test('信用卡資料會隨備份與同步保存，失效的卡片綁定會清掉', ()=>{
 const d=normalizeData({...fresh(),updatedAt:'2026-12-01T00:00:00.000Z',cards:[card(5,20)],subscriptions:[item(),item({id:'s2',cardId:'gone'})]});
 assert.deepEqual(d.cards,[card(5,20)]);
 assert.equal(d.subscriptions[0].cardId,'c1');
 assert.equal(d.subscriptions[1].cardId,'');
 assert.deepEqual(normalizeData(JSON.parse(JSON.stringify(d))),d);
});

test('信用卡欄位驗證', ()=>{
 assert.throws(()=>normalizeCard({id:'x',name:'',closingDay:5,dueDay:20}));
 assert.throws(()=>normalizeCard({id:'x',name:'A',closingDay:0,dueDay:20}));
 assert.throws(()=>normalizeCard({id:'x',name:'A',closingDay:5,dueDay:32}));
 assert.throws(()=>normalizeCard({id:'x',name:'A',closingDay:5.5,dueDay:20}));
 assert.deepEqual(normalizeCard({id:'x',name:' 玉山 ',closingDay:5,dueDay:20}),card(5,20,'x','玉山'));
 assert.throws(()=>normalizeData({...fresh(),cards:[card(5,20),card(6,21)]}),/重複/);
});
