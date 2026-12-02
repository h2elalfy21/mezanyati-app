import assert from 'node:assert/strict';
import test from 'node:test';
import {analyzeStatement,bankTitle,isStatementDate,markContestedMatches,parseStatementSuggestions,statementMoney} from '../lib/bank-statement.mjs';
test('extracts only unambiguous local OCR rows, with reviewed false',()=>{
 const lines=parseStatementSuggestions([
  '٢٠٢٦-١١-٢٩ محطة قطار −٨٢٣٫٤٠ SAR',
  '2026-11-30 FAB Salary Credit 7000.00 AED CR',
  '25/11/2026 رسوم ماكينة 5.00 AED DR',
  '2026-11-31 invalid date -25.00',
  '04/11/2026 ambiguous date -25.00',
  '2026-11-30 available balance 1000.00 AED CR',
  '2026-11-30 Acme 120.00 200.00 AED DR',
  '2026-11-30 Acme 23.00 AED',
  '2026-11-30 Acme +12.00 AED DR',
  '2026-11-30 internal transfer -92.40 AED',
  '2026-11-30 supermarket 123456789 -13.00 AED',
 ].join('\n'));
 assert.deepEqual(lines.map(x=>[x.date,x.amount,x.currency,x.direction,x.reviewed]),[
  ['2026-11-29','823.40','SAR','expense',false],['2026-11-30','7000.00','AED','income',false],
  ['2026-11-25','5.00','AED','expense',false],['2026-11-30','92.40','AED','transfer',false],
  ['2026-11-30','13.00','AED','expense',false],
 ]);
 assert.doesNotMatch(lines[4].title,/123456789/);
 assert.doesNotMatch(bankTitle('shop AE123456789123456789123'),/123456789/);
 assert.equal(statementMoney('١٬٩٨٥٫٢٥'),'1985.25');
 assert.equal(statementMoney('−٠٫٥٠',true),'-0.50');
 assert.equal(isStatementDate('2026-02-29'),false);
});
test('suggests a match or correction only with same date, direction and descriptor; never matches one ledger row twice',()=>{
 const line={date:'2026-11-29',direction:'expense',amount:'125',title:'محطة القطار'};
 const a={id:'a',occurred_on:line.date,kind:'expense',amount:125,note:'محطة القطار'}, other={id:'b',occurred_on:line.date,kind:'expense',amount:125,note:'سوبر ماركت'};
 assert.equal(analyzeStatement(line,[other]).status,'missing');
 assert.equal(analyzeStatement(line,[a,other]).status,'matched');
 assert.equal(analyzeStatement(line,[{...a,amount:120}]).status,'different');
 assert.equal(analyzeStatement(line,[{...a,kind:'income'}]).status,'missing');
 assert.equal(analyzeStatement(line,[{...a,occurred_on:'2026-11-30',note:'Possibly shifted value'}]).status,'near');
 assert.equal(analyzeStatement(line,[{...a,account_id:null,note:'Legacy value'}]).status,'near');
 assert.equal(analyzeStatement(line,[{...a,occurred_on:'2026-12-01'}]).status,'missing');
 assert.equal(analyzeStatement({...line,direction:'transfer'},[a]).status,'neutral');
 assert.deepEqual(markContestedMatches([analyzeStatement(line,[a]),analyzeStatement(line,[a])]).map(x=>x.status),['ambiguous','ambiguous']);
});
