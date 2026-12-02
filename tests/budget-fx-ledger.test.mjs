import assert from 'node:assert/strict';
import test from 'node:test';
import {filterFxHistory,parseLedgerAmount,missingLedgerSchema,sameLedgerEntry} from '../lib/fx-ledger.mjs';
test('Save exact amounts with decimal-place guard and Arabic digits',()=>{
 assert.equal(parseLedgerAmount('٩٠٠٫٠٥'),'900.05');
 assert.equal(parseLedgerAmount('۱۲۴۰۰٫۱'),'12400.10');
 for(const input of ['0','-13.00','1.005','1e6','1234567890123','1,2','1,000',' '])assert.equal(parseLedgerAmount(input),null,input);
 assert.equal(parseLedgerAmount('−٣٫٢',{signed:true}),'-3.20');
 assert.equal(parseLedgerAmount('0',{signed:true}),'0.00');
});
test('History matches both sides but cannot mix filter criteria from opposite legs',()=>{
 const fx={source_account_id:'fab',source_currency:'AED',destination_account_id:'cash',destination_currency:'SAR',occurred_on:'2026-12-01'};
 assert.equal(filterFxHistory([fx],{account:'fab'}).length,1);
 assert.equal(filterFxHistory([fx],{account:'cash',currency:'SAR'}).length,1);
 assert.equal(filterFxHistory([fx],{account:'fab',currency:'SAR'}).length,0);
 assert.equal(filterFxHistory([fx],{account:'cash',date:'2026-12-02'}).length,0);
 assert.equal(filterFxHistory([fx],{kind:'income'}).length,0);
});
test('Lost-response retries only count as successful if the saved payload matches',()=>{
 assert.equal(sameLedgerEntry({source_amount:900,destination_amount:912.3,note:''},{source_amount:'900.00',destination_amount:'912.30',note:''}),true);
 assert.equal(sameLedgerEntry({source_amount:900,destination_amount:913.3,note:''},{source_amount:'900.00',destination_amount:'912.30',note:''}),false);
 assert.equal(missingLedgerSchema({code:'PGRST202'}),true);
 assert.equal(missingLedgerSchema({code:'42501'}),false);
});
