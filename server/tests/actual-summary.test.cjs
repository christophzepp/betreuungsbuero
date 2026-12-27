'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {summary, monthsEnding} = require('../src/integrations/actual/summary');

const accounts = [{id:'bank'}, {id:'cash'}, {id:'private', offbudget:true}];
const categories = [
  {id:'salary', name:'Gehalt', is_income:true},
  {id:'rent', name:'Miete', is_income:false},
  {id:'power', name:'Strom', is_income:false}
];
const payees = [{id:'landlord', name:'Vermieter'}, {id:'utility', name:'Stadtwerke'},
  {id:'internal', name:'Eigenes Konto', transfer_acct:'cash'}];
function fixture(rows, queries=[]) {
  return {
    getAccounts: async()=>accounts, getCategories:async()=>categories, getPayees:async()=>payees,
    getTransactions:async (account, from, to)=>{
      queries.push([account,from,to]);
      return rows.filter(r=>r.account===account);
    }
  };
}
const txn = (id,amount,extra={})=>({id,amount,date:'2024-02-01',account:'bank',cleared:true,...extra});
const part = (id,amount,category,extra={})=>txn(id,amount,{category,is_child:true,parent_id:'parent',...extra});
const split = (rows, amount=-300)=>txn('parent',amount,{is_parent:true,subtransactions:rows});
const compare = rows=>summary(fixture(rows),'2024-02','2024-03-20');

test('Actual rechnet mit vier Kalendermonaten über den Jahreswechsel bis zum Stichtag',async()=>{
  assert.deepEqual(monthsEnding('2024-02'),['2023-11','2023-12','2024-01','2024-02']);
  for(const month of ['24-02','2024-00','2024-13','2024-02-15',null,{},'']) {
    assert.throws(()=>monthsEnding(month),{code:'MONTH'});
  }
  const queries=[];
  const api=fixture([txn('today',12,{date:'2024-02-15'}),txn('tomorrow',23,{date:'2024-02-16'}),
    txn('leap',34,{date:'2024-02-29'}),txn('off',45,{account:'private'})],queries);
  const result=await summary(api,'2024-02','2024-02-15');
  assert.deepEqual(queries,[['bank','2023-11-01','2024-02-15'],['cash','2023-11-01','2024-02-15']]);
  assert.equal(result.to,'2024-02-15');
  assert.equal(result.income,12);
  const full=await summary(api,'2024-02','2024-03-01');
  assert.equal(full.to,'2024-02-29');
  assert.equal(full.income,69);
  await assert.rejects(summary(api,'2024-03','2024-02-29'),{code:'MONTH'});
});

test('Actual saldiert Erstattungen und Rückzahlungen centgenau. Keine Doppelzählung der Teilbuchungen',async()=>{
  const result=await compare([
    txn('income',123456,{category:'salary',notes:'Privater Text'}),
    txn('repayment',-456,{category:'salary'}),
    txn('expense',-50123,{category:'rent',cleared:false}),
    txn('refund',123,{category:'rent'}),
    split([part('sub1',-101,'rent'),part('sub2',-199,'power')]),
    txn('unknown-out',-10,{category:'missing',account:'cash',cleared:false,reconciled:true}),
    txn('unknown-in',42,{account:'cash'}),
    txn('zero',0),txn('previous',9999,{date:'2024-01-31'})
  ]);
  assert.deepEqual(result,{
    month:'2024-02',to:'2024-02-29',accounts:2,income:123042,expenses:50310,net:72732,
    count:7,uncategorized:2,uncleared:1,excluded:0,recurring:[],
    categories:[
      {kind:'income',id:'salary',category:'Gehalt',cents:123000},
      {kind:'expenses',id:'rent',category:'Miete',cents:50101},
      {kind:'expenses',id:'',category:'Ohne Kategorie',cents:10},
      {kind:'income',id:'',category:'Ohne Kategorie',cents:42},
      {kind:'expenses',id:'power',category:'Strom',cents:199}
    ]
  });
  assert.doesNotMatch(JSON.stringify(result),/Privater Text|unknown-out|sub1/);
});

test('Actual lässt Umbuchungen, Anfangsbestände, gelöschte und außerhalb des Budgets liegende Posten außen vor',async()=>{
  const result=await compare([
    txn('initial',51000,{starting_balance_flag:true}),
    txn('transfer',-1000,{transfer_id:'other'}),txn('other',1000,{transfer_id:'transfer',account:'cash'}),
    txn('internal',24000,{payee:'internal'}),txn('gone',33,{tombstone:true}),
    txn('removed',50,{_deleted:true}),txn('off',9999,{account:'private'}),
    split([part('a',-105,'power'),part('b',-195,'rent',{transfer_id:'elsewhere'})])
  ]);
  assert.equal(result.excluded,5);
  assert.equal(result.count,1);
  assert.equal(result.income,0);
  assert.equal(result.expenses,105);
  assert.equal(result.net,-105);
});

test('Actual erkennt nur regelmäßige Vorgänge des gleichen Kontos, Empfängers und der gleichen Kategorie',async()=>{
  const payments=(amounts,extra={})=>amounts.map((amount,i)=>txn('id'+i,-amount,{
    payee:'landlord',category:'rent',date:['2023-11-10','2023-12-10','2024-01-10','2024-02-10'][i],...extra
  }));
  const three=payments([9940,10000,10020]);
  const expected={kind:'expenses',category:'Miete',payee:'Vermieter',typical:10000};
  assert.deepEqual((await compare(three)).recurring,[{...expected,actual:0,count:0}]);
  assert.deepEqual((await compare([...payments([9940,10000,10020,5000]),txn('second',-5500,
    {payee:'landlord',category:'rent'})])).recurring,[{...expected,actual:10500,count:2}]);
  for(const rows of [three.slice(1),payments([6000,8000,10000]),[...three,{...three[0],id:'additional'}],
    ...[{account:'cash'},{payee:'utility'},{category:'power'}].map(extra=>[{...three[0],...extra},...three.slice(1)])]) {
    assert.deepEqual((await compare(rows)).recurring,[]);
  }
});

test('Actual stoppt bei fehlenden Centbeträgen, Rundungsbedarf, Überlauf und mehrdeutigen Buchungen',async()=>{
  const invalid=[
    ...[undefined,null,'0',NaN,0.5,Infinity,Number.MAX_SAFE_INTEGER+1].map(amount=>[txn('bad',amount)]),
    [txn('one',Number.MAX_SAFE_INTEGER),txn('two',1)],
    [txn('same',50),txn('same',20,{account:'cash'})],
    [txn('',2)], [txn('orphan',100,{is_child:true})], [txn('broken',100,{error:{difference:100}})],
    [split([])],[split([part('one',-299,'power')])],[split([part('one',undefined,'power')])],
    [split([part('one',-1.5,'power'),part('two',-298.5,'rent')])]
  ];
  for(const rows of invalid) await assert.rejects(compare(rows),{code:'AMOUNT'},JSON.stringify(rows));
  const api=fixture([]);
  api.getTransactions=async()=>[txn('one',10,{account:'foreign'})];
  await assert.rejects(summary(api,'2024-02','2024-02-15'),{code:'AMOUNT'});
});

test('Actual verwirft widersprüchliche Teilbuchungen selbst bei korrekter Summe',async()=>{
  const first=part('one',-100,'rent'),second=part('two',-200,'power');
  for(const wrong of [{id:'one'},{account:'cash'},{parent_id:'other'},{error:{difference:1}},
    {id:''},{date:'2024-02-02'},{tombstone:true},{_deleted:true},{is_parent:true},{subtransactions:[first]}]) {
    await assert.rejects(compare([split([first,{...second,...wrong}])]),{code:'AMOUNT'},JSON.stringify(wrong));
  }
});

test('Actual verwendet nur vollständige, gültige Buchungstage',async()=>{
  for(const date of [undefined,null,'2024-02-00','2024-02-12T00:00:00Z','2023-11-31']) {
    await assert.rejects(compare([txn('day',100,{date})]),{code:'AMOUNT'},String(date));
  }
});
