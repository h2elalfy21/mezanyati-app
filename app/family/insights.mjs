import {entryDetails} from './categories.mjs';
import {minor} from './report.mjs';

const cairoDate = new Intl.DateTimeFormat('en-GB', {
 timeZone:'Africa/Cairo', year:'numeric', month:'2-digit', day:'2-digit'
});
export function cairoDateKey(now = new Date()) {
 const parts = Object.fromEntries(cairoDate.formatToParts(now).map(part=>[part.type,part.value]));
 return parts.year+'-'+parts.month+'-'+parts.day;
}

// The caller passes only rows already authorized for the selected ledger.
export function spendingInsights(rows, month, today = cairoDateKey()) {
 const current = today.slice(0,7);
 const target = month || current;
 const day = Number(today.slice(8,10));
 const [year,monthNumber] = current.split('-').map(Number);
 const daysInMonth = new Date(Date.UTC(year,monthNumber,0)).getUTCDate();
 const previousMonth = new Date(Date.UTC(year,monthNumber-2,1)).toISOString().slice(0,7);
 const lastComparableDay = Math.min(day,new Date(Date.UTC(year,monthNumber-1,0)).getUTCDate());
 const previousCutoff = previousMonth+'-'+String(lastComparableDay).padStart(2,'0');
 let expense = 0, allowance = 0, previousExpense = 0, opening = 0;
 const groups = new Map();
 const start = target+'-01';

 for(const row of rows) {
  if(row.currency!=='EGP' || typeof row.occurred_on!=='string' || row.transfer_recorded) continue;
  // Persisted family allowance entries have no status today. If a caller passes
  // explicit workflow status, do not treat anticipated money as received.
  if(row.kind==='allowance' && row.status!=null && !['received','posted','confirmed','settled'].includes(row.status)) continue;
  const value = minor(row.amount);
  if(!Number.isSafeInteger(value) || value<=0) continue;
  const date = row.occurred_on;
  if(date>today) continue;
  if(target===current && row.kind==='expense' && date.startsWith(previousMonth+'-') && date<=previousCutoff) previousExpense+=value;
  // Prior posted movements determine opening; do not manufacture income rows.
  if(date<start){
   if(row.kind==='allowance') opening+=value;
   if(row.kind==='expense') opening-=value;
   continue;
  }
  if(!date.startsWith(target+'-')) continue;
  if(row.kind==='allowance') {allowance+=value;continue;}
  if(row.kind!=='expense') continue;
  expense+=value;
  const {category,label} = entryDetails(row);
  const group = groups.get(category) || {category,label,value:0};
  group.value+=value;
  groups.set(category,group);
 }

 const categories = [...groups.values()]
  .sort((a,b)=>b.value-a.value||a.category.localeCompare(b.category))
  .map(g=>({...g,share:g.value/expense}));
 const available = opening+allowance;
 const closing = available-expense;
 const shareSpent = available>0 ? expense/available : null;
 const early = target===current && day<=Math.floor(daysInMonth/2);
 const fast = early && shareSpent!==null && shareSpent>=0.45 && shareSpent>=day/daysInMonth+0.10;
 const increased = target===current && expense>0 && previousExpense>0 ? (expense-previousExpense)/previousExpense : null;
 const risingEarly = early && increased!==null && increased>=0.25 && expense-previousExpense>=10000;
 return {
  target,isCurrent:target===current,expense,allowance,opening,available,closing,categories,shareSpent,increased,previousExpense,
  daysLeft:daysInMonth-day,warning:fast?'fast':risingEarly?'rising':null
 };
}
