'use client';
import {spendingInsights,cairoDateKey} from './insights.mjs';

const compact = new Intl.NumberFormat('ar-EG',{maximumFractionDigits:2});
const money = minor => compact.format(minor/100);
const monthLabel = new Intl.DateTimeFormat('ar-EG',{timeZone:'UTC',month:'long',year:'numeric'});
const monthText = value => monthLabel.format(new Date(value+'-01T12:00:00Z'));
const categoryNotes = Object.freeze({
 home:'مستلزمات وفواتير البيت', food:'أكل ومشروبات', groceries:'مشتريات البيت', education:'دروس ومستلزمات المدرسة',
 health:'علاج وصيدلية', transport:'تنقل ومشاوير', bills:'فواتير واشتراكات', personal:'عناية شخصية',
 clothing:'ملابس وأحذية', other:'مصروفات أخرى', uncategorized:'مصروفات من غير تصنيف'
});

export function FamilyOverview({rows,month,memberView,busy,currencyOmitted,hasReviews,onAdd,onReview,onExpenses}) {
 const {allowance,expense,categories,shareSpent,isCurrent,target}=spendingInsights(rows,month || cairoDateKey().slice(0,7));
 const remainder=allowance-expense;
 const hasActivity=allowance>0||expense>0;
 const progress=shareSpent===null?null:Math.min(100,Math.round(shareSpent*100));
 return <div className="family-overview">
  <section className="family-balance" aria-labelledby="family-balance-label">
   <p id="family-balance-label">{isCurrent?'فاضل من مصروف الشهر':'فاضل من مصروف '+monthText(target)}</p>
   <div className="family-balance-value"><strong><bdi>{money(remainder)}</bdi></strong><span>جنيه</span></div>
   {progress!==null&&<progress max={100} value={progress} aria-label="نسبة المصروف من المدخول المسجّل"/>}
   <p>{hasActivity?<>{'اتصرف '}<bdi>{money(expense)}</bdi>{allowance>0?<> من إجمالي <bdi>{money(allowance)}</bdi> جنيه</>:' جنيه، من غير مدخول مسجّل'}</>:'لسه مفيش مدخول أو مصروف مسجّل للفترة دي.'}</p>
   {shareSpent!==null&&shareSpent>1&&<p>المصروف عدى المدخول المسجّل.</p>}
  </section>
  <div className="family-flow-pair">
   <div className="family-flow ledger-allowance"><span>＋ مدخول وصل</span><strong><bdi>+{money(allowance)}</bdi> جنيه</strong></div>
   <div className="family-flow ledger-expense"><span>− المصروف</span><strong><bdi>−{money(expense)}</bdi> جنيه</strong></div>
  </div>
  {currencyOmitted&&<p className="family-currency-note">الملخص بالجنيه المصري. الحركات القديمة بعملات تانية بتفضل ظاهرة بعملتها في سجل الحركات.</p>}
  <section aria-labelledby="family-top-label" className="family-top">
   <div className="family-top-title"><h3 id="family-top-label">الفلوس راحت فين؟</h3><small>أكبر ٣ بنود</small></div>
   {categories.length?<ol>
    {categories.slice(0,3).map((category,index)=><li key={category.category}><button type="button" onClick={()=>onExpenses(category.category)}>
     <span className="family-top-rank" aria-hidden="true">{compact.format(index+1)}</span>
     <span className="family-top-description"><strong>{category.label}</strong><small>{categoryNotes[category.category]}</small></span>
     <strong className="family-top-amount"><bdi>−{money(category.value)}</bdi> جنيه</strong>
    </button></li>)}
   </ol>:<p className="family-top-empty">أول ما يتسجّل مصروف هيظهر هنا أكبر بنود الصرف.</p>}
  </section>
  {memberView&&<button type="button" className="family-primary" disabled={busy} onClick={onAdd}>إضافة مصروف أو فاتورة</button>}
  <button type="button" className={memberView?'family-review-link':'family-primary'} onClick={onReview}>{hasReviews?(memberView?'افتح شات المصاريف':'راجع المصاريف والفواتير'):'افتح المراجعة'}</button>
 </div>;
}
