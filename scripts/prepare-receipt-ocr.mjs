import {mkdirSync,copyFileSync,readdirSync,existsSync} from 'node:fs';
import path from 'node:path';
const root='public/receipt-ocr';
const core='node_modules/tesseract.js-core';
for(const p of [root,root+'/core',root+'/lang'])mkdirSync(p,{recursive:true});
copyFileSync('node_modules/tesseract.js/dist/worker.min.js',root+'/worker.min.js');
for(const f of readdirSync(core).filter(x=>/^tesseract-core.*\.wasm(?:\.js)?$/.test(x)))copyFileSync(path.join(core,f),path.join(root,'core',f));
for(const code of ['eng','ara']){
 const pkg='node_modules/@tesseract.js-data/'+code;
 const f=['4.0.0_best_int','4.0.0_fast','4.0.0'].map(v=>path.join(pkg,v,code+'.traineddata.gz')).find(existsSync);
 if(!f)throw new Error('Missing receipt OCR language: '+code);
 copyFileSync(f,path.join(root,'lang',code+'.traineddata.gz'));
}
copyFileSync('node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs',root+'/pdf.worker.min.mjs');
