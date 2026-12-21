// Build a mutation for only the affected rows. Full replacement belongs to restore.
export function mutation(base,state,table,target,options={}) {
  const path='/admin/'+table;
  if(Array.isArray(target)) return {path,method:'PATCH',body:{ids:target,...options}};
  const current=state[table].find(item=>item.id===target);
  const exists=base[table].some(item=>item.id===target);
  return {
    path:exists?path+'/'+encodeURIComponent(target):path,
    method:!exists?'POST':current?'PUT':'DELETE',
    body:current?{item:current,...options}:{}
  };
}

export function mergeRows(rows,delta,{afterId,prepend=false}={}) {
  const changes=new Map(delta.items.map(row=>[row.id,row]));
  const removed=new Set(delta.removed);
  const result=[];
  for(const row of rows) {
    if(!removed.has(row.id)) result.push(changes.get(row.id)??row);
    changes.delete(row.id);
  }
  const offset=afterId?result.findIndex(row=>row.id===afterId)+1:prepend?0:result.length;
  result.splice(offset,0,...changes.values());
  return result;
}

export async function commitChange(call,base,table,change) {
  const send=revision=>call(change.path,change.method,{...change.body,revision});
  try {
    return {delta:await send(base.revision)};
  } catch(error) {
    if(error.status!==409 || error.message.includes('tab ini')) throw error;
    const fresh=await call('/admin/catalog');
    const id=change.body.item?.id;
    const find=source=>source[table].find(row=>row.id===id);
    // Never replay a destructive action or a change to a different version of this row.
    if(change.method==='PUT' && find(fresh) &&
        JSON.stringify(find(base))===JSON.stringify(find(fresh))) {
      return {delta:await send(fresh.revision),fresh};
    }
    error.fresh=fresh;
    error.message='Katalog sudah diperbarui. Periksa kembali perubahan sebelum mencoba lagi.';
    error.conflictingId=change.method==='PUT'?id:null;
    throw error;
  }
}
