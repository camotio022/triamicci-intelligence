import React,{useEffect,useRef,useState} from 'react';
import {ArrowLeft,Download,Image,LockKeyhole,Share2,Sparkles} from 'lucide-react';
import {CARD_COLORS,CARD_FORMATS,CARD_THEMES,MAX_CARD_ALIAS,MAX_CARD_PHRASE,cardChars,limitCardText,normalizeCardText,renderWeeklyCardPng,weeklyCardSvg} from './weekly-card.js';
import './weekly-card.css';

export default function WeeklyCard({onBack}){
 const [theme,setTheme]=useState('off'),[color,setColor]=useState('red'),[alias,setAlias]=useState('');
 const [format,setFormat]=useState('story'),[sunday,setSunday]=useState(false);
 const [suggestion,setSuggestion]=useState(0),[custom,setCustom]=useState(false),[phrase,setPhrase]=useState('');
 const [review,setReview]=useState(null),[output,setOutput]=useState(null),[notice,setNotice]=useState(''),[sharing,setSharing]=useState(false);
 const titleRef=useRef(null),reviewRef=useRef(null),editRef=useRef(null);
 const selected=CARD_THEMES[theme];
 const title=(sunday&&selected.sunday?selected.sunday:selected.headline).join(' ');
 const svg=weeklyCardSvg({theme,color,alias,format,sunday,phrase:custom?phrase:selected.phrases[suggestion]});
 useEffect(()=>{titleRef.current?.focus({preventScroll:true})},[]);
 useEffect(()=>{
  if(!review)return;
  reviewRef.current?.focus({preventScroll:true});
  let keep=true,url;
  renderWeeklyCardPng(review.svg).then(blob=>{
   if(!keep)return;
   url=URL.createObjectURL(blob);
   setOutput({preview:review,file:new File([blob],review.format==='square'?'triamicci-card-quadrado.png':'triamicci-card-status.png',{type:'image/png'}),url});
  }).catch(()=>{if(keep)setNotice('Não consegui gerar a imagem. Volte para editar e tente novamente.')});
  return()=>{keep=false;if(url)URL.revokeObjectURL(url)};
 },[review]);
 const choose=id=>{setTheme(id);setColor(CARD_THEMES[id].color);setSuggestion(0);setCustom(false)};
 const openPreview=()=>{setNotice('');setOutput(null);setReview({svg,title,format});window.scrollTo({top:0,behavior:'instant'});};
 const editAgain=()=>{setReview(null);setOutput(null);setNotice('');requestAnimationFrame(()=>editRef.current?.focus({preventScroll:true}));};
 const ready=output?.preview===review&&Boolean(output?.file);
 let canShare=false;
 if(ready&&typeof navigator.share==='function'&&typeof navigator.canShare==='function'){
  try{canShare=navigator.canShare({files:[output.file]});}catch{}
 }
 const share=async()=>{
  if(!ready||!canShare||sharing)return;
  setSharing(true);setNotice('');
  try{await navigator.share({files:[output.file]});}
  catch(error){if(error?.name!=='AbortError')setNotice('Não foi possível abrir o compartilhamento. Você pode baixar o PNG.');}
  finally{setSharing(false)}
 };
 return <section className="wc-workspace" aria-labelledby="wc-title">
  <header className="wc-hero">
   <button type="button" className="wc-quiet" onClick={onBack}><ArrowLeft size={17} aria-hidden="true"/> Voltar ao perfil</button>
   <div><p>TRIAMICCI · COLEÇÃO DA EQUIPE</p><h2 id="wc-title" ref={titleRef} tabIndex={-1}>Card da Semana</h2><span>Uma arte da equipe pra postar do seu jeito.</span></div>
  </header>
  {review?<div className="wc-grid wc-review"><section className="wc-panel" aria-labelledby="wc-review-heading">
   <h3 id="wc-review-heading" ref={reviewRef} tabIndex={-1}>Prévia do status</h3>
   <p><strong>{review.format==='square'?'Quadrado · 1:1':'Status · 9:16'}</strong>. A moldura faz parte da imagem. Confira antes de compartilhar ou baixar.</p>
   {notice&&<p className="wc-notice" role="alert">{notice}</p>}
   {!ready&&!notice&&<p role="status">Preparando PNG…</p>}
   {ready&&<div className="wc-actions">
    {canShare&&<button className="wc-primary" type="button" onClick={share} disabled={sharing}><Share2 size={17} aria-hidden="true"/> Compartilhar imagem</button>}
    <a className={canShare?'wc-quiet':'wc-primary'} href={output.url} download={output.file.name}><Download size={17} aria-hidden="true"/> Baixar PNG</a>
   </div>}
   <button type="button" className="wc-quiet" onClick={editAgain}>Voltar a editar</button>
  </section><div className="wc-preview-panel"><img className="wc-poster" data-format={review.format} alt={'Prévia do Card da Semana: '+review.title} src={ready?output.url:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(review.svg)}/></div></div>:
  <div className="wc-grid"><section className="wc-panel" aria-labelledby="wc-build">
   <h3 id="wc-build">Crie o seu card</h3>
   <p>Escolha a situação e a frase. O tema é uma escolha sua, não um aviso oficial de escala.</p>
   <fieldset><legend>Estilo</legend><div className="wc-options">{Object.entries(CARD_THEMES).map(([id,t],i)=><button ref={i===0?editRef:null} aria-pressed={theme===id} key={id} type="button" onClick={()=>{if(id!==theme)choose(id)}}>{t.label}</button>)}</div></fieldset>
   {theme==='off'&&<label className="wc-sunday"><input type="checkbox" checked={sunday} onChange={e=>setSunday(e.target.checked)}/> Usar o título “Domingo OFF”</label>}
   <fieldset><legend>Formato da imagem</legend><div className="wc-options">{Object.entries(CARD_FORMATS).map(([id,f])=><button key={id} type="button" aria-pressed={format===id} onClick={()=>setFormat(id)}>{f.label} <small>{id==='story'?'9:16':'1:1'}</small></button>)}</div></fieldset>
   <label>Apelido <span className="wc-optional">opcional</span><input value={alias} onChange={e=>setAlias(limitCardText(e.target.value,MAX_CARD_ALIAS))} placeholder="Como quer aparecer?" autoComplete="off" aria-describedby="wc-alias-limit"/></label>
   <small id="wc-alias-limit" className="wc-hint">{cardChars(alias).length}/{MAX_CARD_ALIAS} caracteres</small>
   <fieldset><legend>Frase do card</legend><div className="wc-options"><button type="button" aria-pressed={!custom} onClick={()=>setCustom(false)}><Sparkles size={15} aria-hidden="true"/> Sugestões</button><button type="button" aria-pressed={custom} onClick={()=>setCustom(true)}>Escrever a minha</button></div></fieldset>
   {custom?<label><span className="wc-visually-hidden">Sua frase</span><textarea value={phrase} onChange={e=>setPhrase(limitCardText(e.target.value,MAX_CARD_PHRASE))} rows={2} placeholder="Manda a sua resenha…" aria-describedby="wc-phrase-limit"/><small id="wc-phrase-limit" className="wc-hint">{cardChars(phrase).length}/{MAX_CARD_PHRASE} caracteres</small></label>:
    <label><span className="wc-visually-hidden">Frases sugeridas</span><select value={suggestion} onChange={e=>setSuggestion(Number(e.target.value))}>{selected.phrases.map((p,i)=><option key={p} value={i}>{p}</option>)}</select></label>}
   <label>Cor<select value={color} onChange={e=>setColor(e.target.value)}>{Object.entries(CARD_COLORS).map(([id,c])=><option key={id} value={id}>{c.label}</option>)}</select></label>
   <div className="wc-privacy"><LockKeyhole size={17} aria-hidden="true"/><span>O app não coloca horário, nome completo, foto ou escala de colegas na imagem. Use só o que você quer mostrar.</span></div>
   <button className="wc-primary" type="button" onClick={openPreview} disabled={custom&&!normalizeCardText(phrase,MAX_CARD_PHRASE)}><Image size={17} aria-hidden="true"/> Ver prévia e compartilhar</button>
  </section><div className="wc-preview-panel"><span>COMO FICA NO STATUS</span><img className="wc-poster" data-format={format} alt={'Prévia do Card da Semana: '+title} src={'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)}/></div></div>}
 </section>;
}
