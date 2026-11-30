// Family entries already have a 300-character description and no category column.
// Keep a versioned, validated envelope for new expenses, and read old text unchanged.
export const expenseCategories=Object.freeze({
 food:'أكل وشرب',groceries:'سوق وبقالة',health:'علاج وصيدلية',transport:'مواصلات',
 home:'مصاريف البيت',bills:'فواتير وخدمات',education:'تعليم',personal:'عناية شخصية',
 clothing:'ملابس',other:'أخرى'
});
export const legacyCategory='uncategorized';
const marker='[MEZ:1:';
const nonempty=value=>typeof value==='string'&&value.trim().length>0;
export function formatExpense(category,note){
 if(!Object.hasOwn(expenseCategories,category)||!nonempty(note))return null;
 const text=marker+category+']\n'+note.trim();
 return text.length<=300?text:null;
}
export function entryDetails(row){
 const raw=row.description??'';
 if(row.kind!=='expense')return {category:'',label:'—',note:raw};
 const match=/^\[MEZ:1:([a-z]+)\]\n([\s\S]+)$/.exec(raw);
 if(match&&Object.hasOwn(expenseCategories,match[1])&&nonempty(match[2]))
  return {category:match[1],label:expenseCategories[match[1]],note:match[2]};
 return {category:legacyCategory,label:'غير مصنّف',note:raw};
}
