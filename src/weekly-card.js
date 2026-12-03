export const MAX_CARD_PHRASE=48;
export const MAX_CARD_ALIAS=20;
export const CARD_THEMES={
 off:{label:'Folga',tag:'PLANTÃO: ZERO',headline:['FOLGA','ATIVADA'],sunday:['DOMINGO','OFF'],color:'red',phrases:[
  'Hoje a cozinha é dos outros.','Meu turno hoje é no sofá.','Se precisar de mim, não precisa.','Meu único pedido hoje é delivery.','Hoje até meu despertador folgou.']},
 rush:{label:'Pós-pico',tag:'SERVIÇO ENCERRADO',headline:['PICO DO','ALMOÇO'],color:'black',phrases:[
  'Vim, vi, sobrevivi.','O pico passou. Eu também, raspando.','Saí do pico. O pico não saiu de mim.','O último pedido trouxe mais três.','Comanda em dia. Coluna nem tanto.']},
 squad:{label:'Modo equipe',tag:'MODO COZINHA',headline:['NA BOA','RESENHA'],color:'gold',phrases:[
  'No ponto certo.','Quem nunca gritou “atrás!” não sabe.','O tempero é segredo. A resenha, não.','A equipe tá de parabéns. Agora focou.','O segredo da casa é não perder a resenha.']},
};
export const CARD_FORMATS={story:{label:'Status',width:1080,height:1920},square:{label:'Quadrado',width:1080,height:1080}};
export const CARD_COLORS={
 red:{label:'Vermelho Triamicci',base:'#a91c16',shade:'#711510',ink:'#fff7e8',accent:'#ffc36a',edge:'#e99370',stage:'#241511',glow:'#4b2920'},
 black:{label:'Carvão',base:'#292622',shade:'#121110',ink:'#fff5e2',accent:'#ff9c69',edge:'#a59680',stage:'#11141b',glow:'#33333d'},
 gold:{label:'Mostarda',base:'#f8ce62',shade:'#d3912d',ink:'#312010',accent:'#a1241b',edge:'#ffe19c',stage:'#2a1b13',glow:'#594129'},
};
const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('pt-BR',{granularity:'grapheme'}):null;
export const cardChars=value=>segmenter?[...segmenter.segment(value)].map(x=>x.segment):Array.from(value);
export const limitCardText=(value,max)=>cardChars(String(value??'').replace(/[\p{Cs}\ufffe\uffff]/gu,'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu,' ')).slice(0,max).join('');
export const normalizeCardText=(value,max)=>limitCardText(value,max).trim().replace(/\s+/gu,' ');
const xml=value=>String(value).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[x]);
let measuring;
const fontStack='Arial, Helvetica, sans-serif';
function widthOf(text,size,weight){
 if(typeof document!=='undefined'&&measuring===undefined)measuring=document.createElement('canvas').getContext('2d');
 if(measuring){measuring.font=weight+' '+size+'px '+fontStack;return measuring.measureText(text).width;}
 return cardChars(text).reduce((w,x)=>w+(/^[ iIl!.,:;]$/u.test(x)?.29:/^[MW@]$/u.test(x)?.95:/[\p{Extended_Pictographic}]/u.test(x)?1.16:.62),0)*size;
}
function fitSize(text,maxWidth,initial,weight){
 return Math.max(12,Math.floor(Math.min(initial,initial*maxWidth/Math.max(1,widthOf(text,initial,weight)))));
}
function wrapPhrase(value,maxWidth,size){
 const lines=[];let line='';
 for(const word of value.split(' ')){
  if(widthOf(word,size,700)>maxWidth){
   if(line){lines.push(line);line='';}
   for(const char of cardChars(word)){
    if(line&&widthOf(line+char,size,700)>maxWidth){lines.push(line);line='';}
    line+=char;
   }
   continue;
  }
  const joined=line?line+' '+word:word;
  if(widthOf(joined,size,700)<=maxWidth)line=joined;
  else{lines.push(line);line=word;}
 }
 if(line)lines.push(line);
 return lines;
}
export function weeklyCardSvg({theme='off',color,phrase,alias,format='story',sunday=false}={}){
 const t=Object.hasOwn(CARD_THEMES,theme)?CARD_THEMES[theme]:CARD_THEMES.off;
 const c=Object.hasOwn(CARD_COLORS,color)?CARD_COLORS[color]:CARD_COLORS[t.color];
 const text=normalizeCardText(phrase,MAX_CARD_PHRASE)||t.phrases[0];
 const signer=normalizeCardText(alias,MAX_CARD_ALIAS)||'EQUIPE';
 const f=Object.hasOwn(CARD_FORMATS,format)?CARD_FORMATS[format]:CARD_FORMATS.story;
 const square=f.height===1080;
 // Keep the complete card, including its frame, inside the safe area of the shared image.
 const frame={x:84,y:square?84:302,w:912,h:square?912:1316,r:square?60:70};
 const left=70,right=frame.w-left,span=right-left;
 const first=square?426:652,second=square?540:784;
 const headline=sunday&&t.sunday?t.sunday:t.headline;
 const heroSize=Math.min(...[headline[0],headline[1]+'.'].map(line=>fitSize(line,span-10,square?110:122,900)));
 let captionSize=square?38:42,lines=wrapPhrase(text,span-22,captionSize);
 while(lines.length>2&&captionSize>31){captionSize-=2;lines=wrapPhrase(text,span-22,captionSize);}
 const signerSize=fitSize(signer,span-240,square?42:48,800);
 const bottom=frame.h-(square?75:93),caption=second+(square?81:99);
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${f.width}" height="${f.height}" viewBox="0 0 ${f.width} ${f.height}">
 <title>Card da Semana do Triamicci</title>
 <defs>
  <radialGradient id="stage" cx="52%" cy="39%" r="69%"><stop stop-color="${c.glow}"/><stop offset="1" stop-color="${c.stage}"/></radialGradient>
  <linearGradient id="paper" x2="85%" y2="100%"><stop stop-color="${c.base}"/><stop offset="1" stop-color="${c.shade}"/></linearGradient>
  <linearGradient id="rim" x2="90%" y2="100%"><stop stop-color="#fff5d8" stop-opacity=".90"/><stop offset=".43" stop-color="${c.edge}" stop-opacity=".88"/><stop offset="1" stop-color="${c.edge}" stop-opacity=".34"/></linearGradient>
  <clipPath id="card-clip"><rect width="${frame.w}" height="${frame.h}" rx="${frame.r}"/></clipPath>
  <filter id="depth" x="-30%" y="-30%" width="160%" height="180%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="34"/></filter>
 </defs>
 <rect data-stage="matte" width="${f.width}" height="${f.height}" fill="url(#stage)"/>
 <g data-card="floating" transform="translate(${frame.x} ${frame.y})">
  <rect y="44" x="5" width="${frame.w-10}" height="${frame.h-12}" rx="${frame.r}" fill="#000" opacity=".78" filter="url(#depth)"/>
  <rect y="10" width="${frame.w}" height="${frame.h}" rx="${frame.r}" fill="#090806" opacity=".62"/>
  <g clip-path="url(#card-clip)">
   <rect width="${frame.w}" height="${frame.h}" fill="url(#paper)"/>
   <path d="M ${frame.w+100} ${square?93:198} Q ${frame.w-360} ${square?258:360}, ${frame.w-170} ${square?728:982} Q ${frame.w-94} ${square?869:1190}, ${frame.w+9} ${frame.h+35}" fill="none" stroke="${c.ink}" stroke-opacity=".09" stroke-width="${square?145:174}"/>
   <path d="M ${frame.w+92} ${square?160:280} Q ${frame.w-176} ${square?430:575}, ${frame.w+88} ${square?799:1100}" fill="none" stroke="${c.ink}" stroke-opacity=".08" stroke-width="3"/>
  </g>
  <rect data-card-rim="true" x="2" y="2" width="${frame.w-4}" height="${frame.h-4}" rx="${frame.r-2}" fill="none" stroke="url(#rim)" stroke-width="4"/>
  <rect x="11" y="11" width="${frame.w-22}" height="${frame.h-22}" rx="${frame.r-11}" fill="none" stroke="${c.ink}" stroke-opacity=".16" stroke-width="1.5"/>
  <g fill="${c.ink}" font-family="${fontStack}">
   <rect x="${left}" y="72" width="104" height="69" rx="13" fill="${c.ink}" fill-opacity=".10" stroke="${c.ink}" stroke-opacity=".62" stroke-width="2"/>
   <text x="${left+20}" y="121" font-size="43" font-weight="900">T</text><path d="M${left+52} 122l16-30 16 30z"/>
   <text x="${right}" y="99" text-anchor="end" font-size="22" font-weight="800" letter-spacing="3">COLEÇÃO DA EQUIPE</text>
   <text x="${right}" y="133" text-anchor="end" font-size="20" font-weight="700" letter-spacing="3">CARD DA SEMANA</text>
   <path d="M${left} 175h${span}M${left} ${bottom-105}h${span}" stroke="${c.ink}" opacity=".42" stroke-width="2"/>
   <rect x="${left}" y="${first-213}" width="44" height="5" rx="2.5" fill="${c.accent}"/>
   <text x="${left}" y="${first-165}" font-size="28" font-weight="800" letter-spacing="4">${t.tag}</text>
   <text x="${left-4}" y="${first}" font-size="${heroSize}" font-weight="900" letter-spacing="-3">${headline[0]}</text>
   <text x="${left-4}" y="${second}" font-size="${heroSize}" font-weight="900" letter-spacing="-3">${headline[1]}<tspan fill="${c.accent}">.</tspan></text>
   ${lines.map((line,i)=>`<text data-card-caption="true" x="${left}" y="${caption+i*(captionSize+9)}" font-size="${captionSize}" font-weight="700">${xml(line)}</text>`).join('')}
   <text x="${left}" y="${bottom-39}" font-size="${signerSize}" font-weight="800">${xml(signer)}</text>
   <text x="${left}" y="${bottom}" font-size="20" font-weight="800" letter-spacing="4">TRIAMICCI</text>
   <text x="${right}" y="${bottom-33}" text-anchor="end" font-size="21" font-weight="750">Faça o seu</text>
   <text x="${right}" y="${bottom}" text-anchor="end" font-size="21" font-weight="750">no Triamicci</text>
  </g>
 </g></svg>`;
}
export function renderWeeklyCardPng(svg){
 return new Promise((resolve,reject)=>{
  const image=new Image(),url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}));
  image.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('Não foi possível renderizar a arte.'));};
  image.onload=()=>{try{const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;const ctx=canvas.getContext('2d');if(!ctx)throw Error('Renderização indisponível.');ctx.drawImage(image,0,0);canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Não foi possível gerar o PNG.')),'image/png');}catch(e){reject(e);}finally{URL.revokeObjectURL(url);}};
  image.src=url;
 });
}
