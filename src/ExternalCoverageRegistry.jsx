import React,{useCallback,useEffect,useState} from 'react';
import './coverage-workbench.css';
import {eligibleSkills} from '../server/team/profile-rules.js';
import {validateExternalProfessional} from '../server/coverage/external-registry.js';

const sectors={cozinha:'Cozinha',frente:'Frente',caixa:'Caixa',apoio:'Apoio',gestao:'Gestão'};
const days={seg:'Segunda-feira',ter:'Terça-feira',qua:'Quarta-feira',qui:'Quinta-feira',sex:'Sexta-feira',sab:'Sábado',dom:'Domingo'};
const axes={start:'Disponível a partir de',end:'Disponível até',breakStart:'Início da pausa',breakEnd:'Fim da pausa'};
const skillLabel={ifood:'iFood',lideranca:'Liderança'};
const label=key=>skillLabel[key]||key.charAt(0).toUpperCase()+key.slice(1);
const blank=()=>({name:'',jobTitle:'',sector:'cozinha',contact:'',status:'active',skills:[],certifications:[],availability:[]});

export default function ExternalCoverageRegistry({request,run,busy,refreshKey}){
 const [people,setPeople]=useState(null),[editor,setEditor]=useState(null),[feedback,setFeedback]=useState(''),[error,setError]=useState('');
 const refresh=useCallback(async()=>{
  try{const data=await request('externalList');setPeople(data.professionals||[]);setError('');}
  catch(e){setError(e.message||'Não foi possível carregar o cadastro externo.');}
 },[request]);
 useEffect(()=>{void refresh();},[refresh,refreshKey]);
 const change=(key,value)=>setEditor(previous=>({...previous,[key]:value}));
 const edit=(person)=>{setEditor(person||blank());setFeedback('');setError('');};
 const setSkill=(key,value)=>setEditor(previous=>({...previous,skills:value?[...previous.skills,key]:previous.skills.filter(s=>s!==key),
  certifications:value?previous.certifications:previous.certifications.filter(s=>s!==key)}));
 const setCertification=(key,value)=>setEditor(previous=>({...previous,certifications:value?[...previous.certifications,key]:previous.certifications.filter(s=>s!==key)}));
 const addDay=()=>{
  const day=Object.keys(days).find(key=>!editor.availability.some(a=>a.day===key));
  if(day)change('availability',[...editor.availability,{day,start:'08:00',end:'16:20',breakStart:'',breakEnd:''}]);
 };
 const updateSlot=(index,key,value)=>change('availability',editor.availability.map((slot,i)=>i===index?{...slot,[key]:value}:slot));
 const save=async event=>{
  event.preventDefault();
  const professional=validateExternalProfessional(editor);
  if(!professional){setError('Confira os dados, as habilidades e os horários. Se houver uma pausa, informe início e fim dentro da faixa.');return;}
  const result=await run(()=>editor.uid?request('externalUpdate',{id:editor.uid,changes:professional}):request('externalCreate',{professional}));
  if(!result)return;
  setEditor(null);await refresh();setFeedback(result.message||'Cadastro externo salvo.');
 };
 return <section className="ti-cov-panel ti-cwb-externals" aria-label="Cadastro de profissionais externos">
  <header className="ti-cov-row ti-cwb-external-head"><div><h2>Profissionais externos</h2><p>Cadastro separado da equipe e da escala 5×2.</p></div>
   {!editor&&<button type="button" disabled={busy} onClick={()=>edit(null)}>Cadastrar externo</button>}
  </header>
  {error&&<p role="alert">{error}</p>}{feedback&&<p role="status">{feedback}</p>}
  {!people&&!error&&<p role="status">Carregando profissionais externos…</p>}
  {error&&!people&&<button type="button" onClick={refresh}>Tentar novamente</button>}
  {editor?<form className="ti-cov-policy" onSubmit={save}>
   <h3>{editor.uid?'Editar profissional externo':'Novo profissional externo'}</h3>
   <div className="ti-cov-fields">
    <label>Nome<input required minLength={2} maxLength={100} value={editor.name} onChange={e=>change('name',e.target.value)}/></label>
    <label>Cargo<input required minLength={2} maxLength={80} value={editor.jobTitle} onChange={e=>change('jobTitle',e.target.value)} placeholder="Ex.: Cozinheiro"/></label>
    <label>Setor<select aria-label="Setor" value={editor.sector} onChange={e=>setEditor({...editor,sector:e.target.value,skills:[],certifications:[]})}>{Object.entries(sectors).map(([id,text])=><option key={id} value={id}>{text}</option>)}</select></label>
    <label>Situação<select aria-label="Situação" value={editor.status} onChange={e=>change('status',e.target.value)}><option value="active">Ativo</option><option value="inactive">Inativo</option></select></label>
    <label>Contato para convocação (opcional)<input maxLength={120} value={editor.contact||''} onChange={e=>change('contact',e.target.value)}/></label>
   </div>
   <fieldset className="ti-cwb-external-fields"><legend>Habilidades e certificações</legend>
    <div className="ti-cwb-skills">{eligibleSkills(editor.sector).map(key=><div key={key}>
     <label className="ti-cov-check"><input type="checkbox" checked={editor.skills.includes(key)} onChange={e=>setSkill(key,e.target.checked)}/>{label(key)}</label>
     <label className="ti-cov-check"><input type="checkbox" disabled={!editor.skills.includes(key)} checked={editor.certifications.includes(key)} onChange={e=>setCertification(key,e.target.checked)}/>Certificação de {label(key)}</label>
    </div>)}</div>
   </fieldset>
   <fieldset className="ti-cwb-external-fields"><legend>Disponibilidade semanal</legend>
    <p>Um dia sem faixa cadastrada não pode ser selecionado. Informe a pausa apenas se a pessoa não estiver disponível nesse intervalo.</p>
    {editor.availability.map((slot,i)=><div className="ti-cov-fields ti-cwb-external-slot" key={i}>
     <label>Dia<select aria-label={'Dia da faixa '+(i+1)} value={slot.day} onChange={e=>updateSlot(i,'day',e.target.value)}>{Object.entries(days).map(([k,text])=><option key={k} value={k} disabled={slot.day!==k&&editor.availability.some(a=>a.day===k)}>{text}</option>)}</select></label>
     {Object.entries(axes).map(([k,text])=><label key={k}>{text}<input type="time" required={k==='start'||k==='end'} value={slot[k]||''} onChange={e=>updateSlot(i,k,e.target.value)}/></label>)}
     <button type="button" className="ti-cov-quiet" aria-label={'Remover disponibilidade de '+days[slot.day]} onClick={()=>change('availability',editor.availability.filter((_,j)=>i!==j))}>Remover</button>
    </div>)}
    <button type="button" className="ti-cov-quiet" disabled={editor.availability.length>=7} onClick={addDay}>Adicionar dia</button>
   </fieldset>
   <footer className="ti-cov-actions"><button type="button" className="ti-cov-quiet" onClick={()=>setEditor(null)}>Cancelar</button><button type="submit" disabled={busy}>Salvar profissional externo</button></footer>
  </form>:people?.length?<ul className="ti-cov-team ti-cwb-external-rows">{people.map(person=><li key={person.uid}><div><strong>{person.name}</strong><small>{person.jobTitle} · {sectors[person.sector]} · {person.status==='active'?'Ativo':'Inativo'}</small></div>
   <button type="button" className="ti-cov-quiet" disabled={busy} onClick={()=>edit(person)} aria-label={'Editar '+person.name}>Editar</button></li>)}</ul>:people&&<p>Nenhum profissional externo cadastrado.</p>}
 </section>;
}
