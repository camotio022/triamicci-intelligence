import {useLayoutEffect,useRef} from 'react';

// A focused view owns the one app-header back slot while it is mounted/open.
export function useHeaderBack(register,label,action,disabled=false){
 const latest=useRef(action);
 useLayoutEffect(()=>{latest.current=action;},[action]);
 useLayoutEffect(()=>{
  if(!register||!label)return;
  const entry={label,disabled,action:()=>latest.current()};
  register(entry);
  return ()=>register(current=>current===entry?null:current);
 },[register,label,disabled]);
}
