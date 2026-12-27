'use strict';
const {fail}=require('./transport');

function monthsEnding(month) {
  if(typeof month!=='string'|| !/^(?:19|20|21)\d\d-(?:0[1-9]|1[0-2])$/.test(month)) fail('MONTH');
  const [y,m]=month.split('-').map(Number);
  return Array.from({length:4},(_,i)=>new Date(Date.UTC(y,m-4+i,1)).toISOString().slice(0,7));
}
function add(a,b) {
  if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||!Number.isSafeInteger(a+b)) fail('AMOUNT');
  return a+b;
}
function title(value) {return typeof value==='string'?value.trim().slice(0,180):'';}
function validDate(value) {
  if(typeof value!=='string'|| !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date=new Date(value+'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===value;
}

async function summary(api, month, today) {
  const months=monthsEnding(month);
  const end=new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).toISOString().slice(0,10);
  if(month>today.slice(0,7)) fail('MONTH');
  const to=today<end?today:end;
  const accounts=(await api.getAccounts()).filter(a=>!a.offbudget);
  const categories=new Map((await api.getCategories()).map(c=>[c.id,c]));
  const payees=new Map((await api.getPayees()).map(p=>[p.id,p]));
  const seen=new Set(), totals=new Map(), history=new Map();
  const result={month,to,accounts:accounts.length,income:0,expenses:0,count:0,uncategorized:0,uncleared:0,excluded:0};
  for(const account of accounts){
    const transactions=await api.getTransactions(account.id,months[0]+'-01',to);
    for(const txn of transactions){
      if(txn?.tombstone || txn?._deleted) continue;
      if(!validDate(txn?.date)) fail('AMOUNT');
      if(txn.date>to || txn.date<months[0]+'-01') continue;
      if(!txn.id || seen.has(txn.id) || txn.is_child || txn.parent_id || txn.account!==account.id ||
          !Number.isSafeInteger(txn.amount) || (txn.subtransactions!=null && !Array.isArray(txn.subtransactions))) fail('AMOUNT');
      seen.add(txn.id);
      const index=months.indexOf(txn.date.slice(0,7)), current=index===3;
      if(index<0) fail('AMOUNT');
      if(txn.starting_balance_flag || txn.transfer_id) { if(current) result.excluded++; continue; }
      const split=txn.subtransactions?.length>0;
      const rows=split?txn.subtransactions:[txn];
      if(txn.error || (txn.is_parent&&!split) || rows.reduce((v,r)=>add(v,r?.amount),0)!==txn.amount) fail('AMOUNT');
      let included=false;
      for(const row of rows) {
        if(split) {
          if(!row.id || seen.has(row.id) || row.account!==account.id || row.date!==txn.date ||
              (row.parent_id && row.parent_id!==txn.id) || row.error || row.tombstone ||
              row._deleted || row.is_parent || row.subtransactions?.length) fail('AMOUNT');
          seen.add(row.id);
        }
        const payee=payees.get(row.payee||txn.payee);
        if(row.transfer_id || row.starting_balance_flag || payee?.transfer_acct) {
          if(current) result.excluded++;
          continue;
        }
        if(!row.amount) continue;
        const cat=categories.get(row.category);
        const kind=(cat?cat.is_income:row.amount>0)?'income':'expenses';
        const cents=kind==='income'?row.amount:-row.amount;
        const category=title(cat?.name)||'Ohne Kategorie';
        if(current) {
          included=true;
          if(!cat) result.uncategorized++;
          result[kind]=add(result[kind],cents);
          const key=JSON.stringify([kind,cat?.id||null]);
          const item=totals.get(key)||{kind,id:cat?.id||'',category,cents:0};
          item.cents=add(item.cents,cents);
          totals.set(key,item);
        }
        if(payee && title(payee.name) && cents>0) {
          const key=JSON.stringify([account.id,payee.id,cat?.id||'',kind]);
          const item=history.get(key)||{kind,category,payee:title(payee.name),amounts:[[],[],[],[]]};
          item.amounts[index].push(cents);
          history.set(key,item);
        }
      }
      if(current && included) {result.count++; if(!txn.cleared && !txn.reconciled) result.uncleared++;}
    }
  }
  result.net=add(result.income,-result.expenses);
  result.categories=[...totals.values()].sort((a,b)=>a.category.localeCompare(b.category,'de'));
  result.recurring=[];
  for(const {kind,category,payee,amounts} of history.values()){
    const prior=amounts.slice(0,3);
    if(!prior.every(a=>a.length===1)) continue;
    const [low,typical,high]=prior.flat().sort((a,b)=>a-b);
    if(high-low>typical*0.1) continue;
    result.recurring.push({kind,category,payee,typical,actual:amounts[3].reduce(add,0),count:amounts[3].length});
  }
  return result;
}
module.exports={summary,monthsEnding,title};
