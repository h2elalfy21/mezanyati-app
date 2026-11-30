// The same signed-in account can use either space. Only an accepted member
// with no current ledgers they administer defaults to "مصروفي".
export async function defaultFamilyLanding(client,userId,search,signal){
 if(!userId||new URLSearchParams(search).get('view')==='personal')return false;
 try{
  const query=(column)=>{
   const base=client.from('family_spaces').select('id').eq(column,userId).is('revoked_at',null);
   return (column==='member_id'?base.not('accepted_at','is',null):base).limit(1).abortSignal(signal);
  };
  const [member,owner]=await Promise.all([query('member_id'),query('owner_id')]);
  return !signal.aborted&&!member.error&&!owner.error&&member.data?.length>0&&owner.data?.length===0;
 }catch{return false;}
}
