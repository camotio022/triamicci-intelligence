import React,{useEffect,useRef,useState} from 'react';
import {Bot,ArrowUp,X,ShieldCheck,History,Plus,Trash2,PanelLeftClose,SquarePen,Search,FileText,Ellipsis} from 'lucide-react';
import {sessionAuth as auth} from './firebase.js';
import {apiFetch} from './api-fetch.js';
import AIMessageFormat from './AIMessageFormat.jsx';
import {draftDisplayTitle} from './ai-draft-presentation.js';
import {consumeAssistantSSE} from './ai-stream.js';
import './operational-ai.css';

import AssistantResultCard from './AssistantResultCard.jsx';

export default function OperationalAI(){
 const [messages,setMessages]=useState([]);
 const [draft,setDraft]=useState('');
 const [showMore,setShowMore]=useState(false);
 const [pending,setPending]=useState(false);
 const [error,setError]=useState('');
 const [liveText,setLiveText]=useState('');
 const dialogRef=useRef(null);
 const [threadId,setThreadId]=useState(()=>crypto.randomUUID());
 const [threads,setThreads]=useState([]);
 const [showHistory,setShowHistory]=useState(false);
 const [historyBusy,setHistoryBusy]=useState(false);
 const [historyError,setHistoryError]=useState('');
 const [historySearch,setHistorySearch]=useState('');
 const v1DraftUi=import.meta.env.VITE_AI_PERMISSIONS_V1_ENABLED==='true';
 const [showDrafts,setShowDrafts]=useState(false);
 const [savedDrafts,setSavedDrafts]=useState([]);
 const [draftDetail,setDraftDetail]=useState(null);
 const [draftsError,setDraftsError]=useState('');
 const [draftReceipt,setDraftReceipt]=useState(null);
 const [viewportHeight,setViewportHeight]=useState(null);
 const composerRef=useRef(null),textareaRef=useRef(null),historyTriggerRef=useRef(null),drawerRef=useRef(null);
 const endRef=useRef(null),moreRef=useRef(null);
 async function historyApi(action,threadId){
  const token=await auth.currentUser?.getIdToken();
  if(!token)throw Error('Faça login novamente.');
  const response=await apiFetch('/api/production/manage',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
   body:JSON.stringify({action,threadId})});
  const data=await response.json();
  if(!response.ok)throw Error(data.message||'Não foi possível consultar as conversas.');
  return data;
 }
 async function aiDraftApi(action,id){
  const token=await auth.currentUser?.getIdToken();if(!token)throw Error('Faça login novamente.');
  const response=await apiFetch('/api/production/manage',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action,id})});
  const data=await response.json();if(!response.ok)throw Error(data.message||'Falha ao consultar rascunhos.');return data;
 }
 async function openDrafts(){
  if(pending)return;setDraftsError('');setShowDrafts(true);
  try{const data=await aiDraftApi('assistantDraftList');setSavedDrafts(data.drafts||[]);}catch(e){setDraftsError(e.message);}
 }
 async function openDraft(id){try{setDraftsError('');const data=await aiDraftApi('assistantDraftGet',id);setDraftDetail(data.draft);}catch(e){setDraftsError(e.message);}}
 async function deleteDraft(id){if(!window.confirm('Excluir este rascunho privado?'))return;try{await aiDraftApi('assistantDraftDelete',id);setSavedDrafts(prev=>prev.filter(x=>x.id!==id));if(draftDetail?.id===id)setDraftDetail(null);}catch(e){setDraftsError(e.message);}}
 async function refreshThreads(){
  const data=await historyApi('assistantHistoryList');
  setThreads(data.threads||[]);
 }
 useEffect(()=>{refreshThreads().catch(e=>setHistoryError(e.message));},[]);
 useEffect(()=>{
  const viewport=window.visualViewport;
  if(!viewport)return;
  const update=()=>setViewportHeight(Math.round(viewport.height+viewport.offsetTop));
  update();viewport.addEventListener('resize',update);viewport.addEventListener('scroll',update);
  return()=>{viewport.removeEventListener('resize',update);viewport.removeEventListener('scroll',update);};
 },[]);
 useEffect(()=>{const field=textareaRef.current;if(field){field.style.height='auto';field.style.height=Math.min(field.scrollHeight,144)+'px';}},[draft]);
 useEffect(()=>{
  if(!showHistory)return;
  const onKey=e=>{if(e.key==='Escape'){setShowHistory(false);(window.matchMedia('(max-width: 760px)').matches?moreRef:historyTriggerRef).current?.focus();}};
  document.addEventListener('keydown',onKey);
  const old=document.body.style.overflow;document.body.style.overflow='hidden';
  drawerRef.current?.querySelector('input')?.focus();
  return()=>{document.removeEventListener('keydown',onKey);document.body.style.overflow=old;};
 },[showHistory]);
 useEffect(()=>{const area=dialogRef.current;if(area)area.scrollTop=area.scrollHeight;},[messages.length,liveText]);
 function newConversation(){
  if(pending)return;
  setThreadId(crypto.randomUUID());setMessages([]);setDraft('');setError('');setShowHistory(false);setDraftReceipt(null);textareaRef.current?.focus();
 }
 async function openConversation(id){
  if(pending||historyBusy)return;
  setHistoryBusy(true);setHistoryError('');
  try{const data=await historyApi('assistantHistoryGet',id);setThreadId(id);setMessages(data.messages||[]);setDraft('');setError('');setShowHistory(false);}
  catch(e){setHistoryError(e.message);}finally{setHistoryBusy(false);}
 }
 async function deleteConversation(id){
  if(pending||historyBusy||!window.confirm('Apagar esta conversa do histórico?'))return;
  setHistoryBusy(true);setHistoryError('');
  try{await historyApi('assistantHistoryDelete',id);setThreads(old=>old.filter(t=>t.id!==id));if(threadId===id)newConversation();}
  catch(e){setHistoryError(e.message);}finally{setHistoryBusy(false);}
 }
 async function submit(event){
  event.preventDefault();
  const message=draft.trim();
  if(pending||message.length<2)return;
  const previous=messages;
  const own={role:'user',text:message,hasPhoto:false};
  setMessages([...previous,own]);setDraft('');setError('');setDraftReceipt(null);setLiveText('');setPending(true);
  try{
   const token=await auth.currentUser?.getIdToken();
   if(!token)throw Error('Faça login para conversar com o assistente.');
   // Streaming requests bypass the JSON caching client: consume bytes as they arrive.
   const response=await fetch('/api/production/manage',{method:'POST',
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    cache:'no-store',
    body:JSON.stringify({action:'assistantChat',stream:true,threadId,message})});
   const result=await consumeAssistantSSE(response,part=>setLiveText(part));
   if(!result.text.trim())throw Error('O assistente não retornou uma resposta.');
   setMessages(old=>[...old,{role:'assistant',text:result.text,card:result.card}]);
   setLiveText('');
   if(result.draftSaved)setDraftReceipt(result.draftSaved);
   if(result.historySaved)refreshThreads().catch(()=>{});
   else setHistoryError('Resposta recebida, mas não foi possível guardar esta conversa.');
  }catch(e){setError(e.message||'Erro temporário.');setMessages(previous);setLiveText('');setDraft(message);}
  finally{setPending(false);}
 }
 const filteredThreads=threads.filter(t=>(t.title||'').toLocaleLowerCase('pt-BR').includes(historySearch.toLocaleLowerCase('pt-BR')));
 return <section className="ti-ai-page" style={viewportHeight?{'--ti-ai-viewport-height':viewportHeight+'px'}:undefined} aria-label="Assistente operacional">
  <header className="ti-ai-head">
   <div className="ti-ai-heading"><span className="ti-ai-symbol"><Bot size={21}/></span><div><h1>Assistente Triamicci</h1></div></div>
   <div className="ti-ai-heading-actions">
    {v1DraftUi&&<button type="button" className="ti-ai-icon-button ti-ai-desktop-control" onClick={openDrafts} aria-label="Abrir rascunhos privados" disabled={pending}><FileText size={20}/></button>}
    <button ref={historyTriggerRef} type="button" className="ti-ai-icon-button ti-ai-desktop-control" onClick={()=>setShowHistory(true)} aria-label="Abrir histórico de conversas" aria-haspopup="dialog" disabled={pending}><History size={21}/></button>
    <button type="button" className="ti-ai-icon-button" onClick={newConversation} aria-label="Nova conversa" disabled={pending}><SquarePen size={21}/></button>
    <button ref={moreRef} type="button" className="ti-ai-icon-button ti-ai-more" aria-label="Mais opções do Assistente" aria-expanded={showMore} onClick={()=>setShowMore(v=>!v)} disabled={pending}><Ellipsis size={21}/></button>
    {showMore&&<div className="ti-ai-more-items" onKeyDown={e=>{if(e.key==='Escape'){setShowMore(false);moreRef.current?.focus();}}}>
     <button type="button" onClick={()=>{setShowMore(false);setShowHistory(true);}}>Histórico de conversas</button>
     {v1DraftUi&&<button type="button" onClick={()=>{setShowMore(false);openDrafts();}}>Rascunhos privados</button>}
    </div>}

   </div>
  </header>
  <p className="ti-ai-privacy"><ShieldCheck size={14}/> Consulta interna · sem alterar dados da loja</p>
  {draftReceipt&&<p className="ti-ai-draft-receipt" role="status"><FileText size={15}/> Rascunho privado salvo. Nenhuma operação executada.</p>}
  <div className="ti-ai-dialog" ref={dialogRef} role="log" aria-live="off" aria-label="Mensagens da conversa">
   {!messages.length&&!pending&&<div className="ti-ai-welcome">
    <span className="ti-ai-welcome-icon"><Bot size={25}/></span>
    <h2>Como posso ajudar hoje?</h2>
    <p>Consulte os dados que seu perfil pode acessar.</p>
    <div className="ti-ai-chips">{['Quanto tem de arroz na Reserva e no Giro?','O que está na produção de hoje?','Quantas pessoas estão escaladas no domingo?'].map(q=><button key={q} type="button" onClick={()=>{setDraft(q);textareaRef.current?.focus();}}>{q}</button>)}</div>
   </div>}
   {messages.map((m,i)=><article className={'ti-ai-msg '+(m.role==='user'?'is-user':'is-ai')} key={i}>
     {m.role==='assistant'?<div className="ti-ai-agent-name"><Bot size={17}/> Assistente</div>:null}
     {m.role==='assistant'?<><AssistantResultCard value={m.card}/>{m.card?.type==='stock'?null:<AIMessageFormat text={m.text}/>}</>:<p>{m.text}</p>}
     {m.hasPhoto&&<small>Foto anexada</small>}
    </article>)}
   {pending&&(liveText?<article className="ti-ai-msg is-ai ti-ai-streaming"><div className="ti-ai-agent-name"><Bot size={17}/> Assistente <i className="ti-ai-cursor" aria-hidden="true"/></div><AIMessageFormat text={liveText}/></article>:<p className="ti-ai-loading" role="status">Preparando a resposta…</p>)}
   <div ref={endRef}/>
  </div>
  <form className="ti-ai-compose" ref={composerRef} onSubmit={submit}>
   {error&&<p className="ti-ai-error" role="alert">{error}</p>}
   <label className="sr-only" htmlFor="ti-ai-question">Pergunte algo sobre sua operação</label>
   <textarea ref={textareaRef} id="ti-ai-question" value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();e.currentTarget.form?.requestSubmit();}}} maxLength={1800} rows={1} placeholder="Pergunte sobre sua operação…" disabled={pending}/>
   <div className="ti-ai-actions">
    <span className="ti-ai-compose-hint">Somente leitura</span>
    <button className="ti-ai-send" type="submit" aria-label="Enviar pergunta" disabled={pending||draft.trim().length<2}><ArrowUp size={20}/></button>
   </div>
  </form>
  {v1DraftUi&&showDrafts&&<div className="ti-ai-drawer-layer">
   <button type="button" className="ti-ai-drawer-backdrop" aria-label="Fechar rascunhos" onClick={()=>{setShowDrafts(false);setDraftDetail(null);}}/>
   <aside className="ti-ai-drawer ti-ai-drafts-drawer" role="dialog" aria-modal="true" aria-label="Rascunhos privados do assistente">
    <div className="ti-ai-drawer-top"><strong>Rascunhos privados</strong><button type="button" onClick={()=>{setShowDrafts(false);setDraftDetail(null);}} aria-label="Fechar rascunhos"><X size={22}/></button></div>
    <p className="ti-ai-drafts-disclaimer"><ShieldCheck size={15}/> Somente leitura · nenhuma operação executada</p>
    {draftsError&&<p role="alert" className="ti-ai-error">{draftsError}</p>}
    {draftDetail?<div className="ti-ai-draft-details">
     <button type="button" className="ti-ai-draft-back" onClick={()=>setDraftDetail(null)}>Voltar aos rascunhos</button>
     <span className="ti-ai-draft-kicker">Documento para revisão</span>
     <h3>{draftDisplayTitle(draftDetail.type,draftDetail.title)}</h3>
     <div className="ti-ai-draft-body"><AIMessageFormat text={draftDetail.body}/></div>
     <p className="ti-ai-draft-warning"><ShieldCheck size={15}/> Rascunho privado. Não altera a produção, o estoque, as escalas ou as notificações.</p>
    </div>:<div className="ti-ai-threads">{!savedDrafts.length&&<p className="ti-ai-history-empty">Nenhum rascunho salvo ainda.</p>}{savedDrafts.map(item=><div className="ti-ai-thread" key={item.id}><button type="button" onClick={()=>openDraft(item.id)}><span>{draftDisplayTitle(item.type,item.title)}</span><small>{item.updatedAt?new Date(item.updatedAt).toLocaleDateString('pt-BR'):'Sem data'} · Rascunho</small></button><button type="button" className="ti-ai-remove-thread" onClick={()=>deleteDraft(item.id)} aria-label={'Excluir rascunho '+draftDisplayTitle(item.type,item.title)}><Trash2 size={16}/></button></div>)}</div>}
   </aside>
  </div>}
  {showHistory&&<div className="ti-ai-drawer-layer">
   <button type="button" className="ti-ai-drawer-backdrop" aria-label="Fechar histórico" onClick={()=>setShowHistory(false)}/>
   <aside className="ti-ai-drawer" ref={drawerRef} role="dialog" aria-modal="true" aria-label="Histórico do Assistente Triamicci">
    <div className="ti-ai-drawer-top"><strong>Conversas</strong><button type="button" aria-label="Fechar painel de conversas" onClick={()=>{setShowHistory(false);(window.matchMedia('(max-width: 760px)').matches?moreRef:historyTriggerRef).current?.focus();}}><PanelLeftClose size={22}/></button></div>
    <button type="button" className="ti-ai-new-thread" onClick={newConversation} disabled={pending}><Plus size={19}/> Nova conversa</button>
    <label className="ti-ai-history-search"><Search size={17}/><input type="search" value={historySearch} onChange={e=>setHistorySearch(e.target.value)} placeholder="Buscar conversa" aria-label="Buscar conversa pelo título"/></label>
    {historyError&&<p className="ti-ai-error" role="alert">{historyError}</p>}
    <div className="ti-ai-threads">
     {!filteredThreads.length&&<p className="ti-ai-history-empty">{threads.length?'Nenhum resultado encontrado.':'Nenhuma conversa salva ainda.'}</p>}
     {filteredThreads.map(t=><div className="ti-ai-thread" key={t.id}>
      <button type="button" onClick={()=>openConversation(t.id)} disabled={historyBusy||pending} aria-current={t.id===threadId?'page':undefined}><span>{t.title||'Conversa sem título'}</span><small>{t.updatedAt?new Date(t.updatedAt).toLocaleDateString('pt-BR'):'Sem data'}</small></button>
      <button type="button" className="ti-ai-remove-thread" disabled={historyBusy||pending} aria-label={'Apagar '+t.title} onClick={()=>deleteConversation(t.id)}><Trash2 size={16}/></button>
     </div>)}
    </div>
    <div className="ti-ai-drawer-note"><ShieldCheck size={15}/> Histórico privado da sua conta e unidade</div>
   </aside>
  </div>}
 </section>;
}
