import {expenseCategories} from './categories.mjs';

const normalize=value=>String(value??'').normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640]/g,'')
 .replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه')
 .toLowerCase().replace(/[^\p{L}\p{N}\s]/gu,' ').trim().replace(/\s+/g,' ');
const cues = Object.freeze({
 education:['درس','دروس','حضانة','مدرسة','مدارس','جامعه','كورسات','كورس','كتب دراسية','مصاريف الدراسة','سنتر تعليمي'],
 food:['خضار','فاكهة','فواكه','غدا','غداء','عشاء','فطار','افطار','اكل','وجبة','ساندوتش','مطعم','عيش','فراخ','لحمة','سمك'],
 groceries:['سوبر ماركت','بقالة','منظفات','مناديل','اكياس زبالة'],
 health:['دواء','ادوية','علاج','صيدلية','كشف طبي','تحاليل','مستشفى'],
 transport:['مواصلات','تاكسي','بنزين','اوبر','كريم مشوار','مترو','اتوبيس','ركنة'],
 home:['صيانة البيت','إيجار البيت','ايجار الشقة','اثاث','سباك','نجار'],
 bills:['فاتورة النت','فاتورة المياه','فاتورة الكهرباء','شحن الرصيد','فاتورة الغاز','فاتورة الموبايل','فاتوره الميه','فاتوره النت','فاتوره الكهربا'],
 personal:['شامبو','منتجات الشعر','كوافير','مزيل عرق','غسول','حلاق'],
 clothing:['ملابس','هدوم','جزمة','بنطلون','تي شيرت','تيشيرت','فستان','جاكت']
});

const rules=Object.entries(cues).map(([category,items])=>[category,items
 .map(item=>normalize(item).split(' ').map(word=>word.startsWith('ال')?word:'(?:ال)?'+word).join(' '))
 .map(pattern=>new RegExp('(?:^| )(?:[وفبكل])?'+pattern+'(?: |$)'))]);
export function suggestCategory(description, selected='') {
 if(selected&&Object.hasOwn(expenseCategories,selected)) return '';
 const value = normalize(description);
 if(value.length<3 || /^(مش|من غير|الغاء)( |$)/.test(value)) return '';
 const matched=rules.filter(([,patterns])=>patterns.some(p=>p.test(value)));
 return matched.length===1?matched[0][0]:'';
}
