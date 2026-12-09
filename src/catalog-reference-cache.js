const VERSION=1;
const prefix='tri:catalog:v1:';
export function clearCatalogReference(storage,identity){try{if(identity)storage?.removeItem(prefix+identity);}catch{}}
const allowed=['id','name','status','unit','physicalUnit','category','aliases','labelCategory','catalogId','operationalCatalogVersion','trackExpiry','lotTrackingMode','portionWeight','weightUnit','source','operationalUnitOverride','receivingUnitOverride','minStock','profile'];
const revision=/^(?:initial|[a-f0-9-]{36})$/;
const idPattern=/^[a-f0-9]{40}$/;
const scalar=value=>value===null||['string','number','boolean'].includes(typeof value)?value:null;
const productView=p=>Object.fromEntries(allowed.filter(f=>p[f]!==undefined).map(k=>[
 k,k==='aliases'?(Array.isArray(p[k])?p[k].filter(x=>typeof x==='string'):[]):
 k==='profile'&&p[k]?{controlMode:scalar(p[k].controlMode),countUnit:scalar(p[k].countUnit)}:scalar(p[k])
]));
const productValid=p=>p&&idPattern.test(p.id)&&typeof p.name==='string';
const cursorValid=p=>revision.test(p?.cursor||'')&&revision.test(p?.centralCursor||'');
function load(storage,key){
 try{
  const d=JSON.parse(storage?.getItem(key)||'null');
  if(d?.version===VERSION&&cursorValid(d)&&Array.isArray(d.products)&&d.products.length<=200&&d.products.every(productValid))
   return {...d,products:d.products.map(productView)};
 }catch{}
 return null;
}
export function mergeCatalogReference(prior,reply){
 if(!cursorValid(reply))return null;
 if(reply.unchanged)return prior&&prior.cursor===reply.cursor&&prior.centralCursor===reply.centralCursor?prior:null;
 if(!Array.isArray(reply.products)||reply.products.length>200||!reply.products.every(productValid))return null;
 if(reply.delta&&(!prior||prior.centralCursor!==reply.centralCursor||!Array.isArray(reply.removed)||reply.removed.some(id=>!idPattern.test(id))))return null;
 const map=new Map(reply.delta?prior.products.map(x=>[x.id,x]):[]);
 if(reply.delta)for(const id of reply.removed)map.delete(id);
 for(const p of reply.products)map.set(p.id,productView(p));
 if(map.size>200)return null;
 return {version:VERSION,cursor:reply.cursor,centralCursor:reply.centralCursor,products:[...map.values()].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))};
}
export function createCatalogReferenceLoader({read,legacy,scope,storage,now=()=>Date.now(),maxAgeMs=6*60*60*1000}){
 const pending=new Map();
 return async function loadReference(){
  const identity=scope(),parts=identity.split(':');
  if(parts.length!==4||!parts[0]||!parts[1]||!parts[2]||parts[3]!=='active')return legacy();
  const key=prefix+identity;
  if(pending.has(key))return pending.get(key);
  const promise=(async()=>{
   const cached=load(storage,key);
   const prior=cached&&Number.isFinite(cached.snapshotAt)&&now()-cached.snapshotAt<maxAgeMs&&now()>=cached.snapshotAt?cached:null;
   const query=prior?{since:prior.cursor,centralSince:prior.centralCursor}:{};
   let result;
   try{result=await read(query);}catch(e){
    if(scope()===identity&&e.status===400&&e.data?.message==='Ação inválida.')return legacy();
    throw e;
   }
   if(scope()!==identity)throw Error('A sessão mudou. Abra a tela novamente.');
   if(result?.protocol!==1)return legacy(); // compatibilidade com a versão anterior
   const accept=reply=>reply.protocol===VERSION&&reply.unitId===parts[1]&&reply.role===parts[2];
   if(!accept(result))throw Error('O catálogo pertence a outra sessão.');
   let merged=mergeCatalogReference(prior,result);
   if(!merged){
    result=await read({});
    if(scope()!==identity||!accept(result))throw Error('A sessão do catálogo mudou.');
    merged=mergeCatalogReference(null,result);
   }
   if(!merged)throw Error('Não foi possível verificar a revisão do catálogo.');
   try{storage?.setItem(key,JSON.stringify({...merged,snapshotAt:result.unchanged||result.delta?prior?.snapshotAt??now():now()}));}catch{}
   return {products:merged.products};
  })();
  pending.set(key,promise);
  try{return await promise;}finally{if(pending.get(key)===promise)pending.delete(key);}
 };
}

export function createProductionWorkspaceLoader({canUseReference,loadReference}){
 return async function loadWorkspace(api){
  const result=await api('list',{includeProducts:true,...(canUseReference()?{catalogReferenceOnly:true}:{})});
  if(!result.referenceOnly)return result;
  const reference=await loadReference();
  return {...result,products:reference.products};
 };
}
