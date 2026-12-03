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
 red:{label:'Vermelho Triamicci',base:'#a71916',ink:'#fff5e2',accent:'#ffcc57',rings:'#881411'},
 black:{label:'Carvão',base:'#242320',ink:'#fff5e2',accent:'#ff8e5b',rings:'#3c3b35'},
 gold:{label:'Mostarda',base:'#f4c751',ink:'#352313',accent:'#9d1916',rings:'#e5af36'},
};
const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('pt-BR',{granularity:'grapheme'}):null;
export const cardChars=value=>segmenter?[...segmenter.segment(value)].map(x=>x.segment):Array.from(value);
export const limitCardText=(value,max)=>cardChars(String(value??'').replace(/[\p{Cs}\ufffe\uffff]/gu,'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu,' ')).slice(0,max).join('');
export const normalizeCardText=(value,max)=>limitCardText(value,max).trim().replace(/\s+/gu,' ');
const xml=value=>String(value).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[x]);
function phraseLines(value){
 const lines=[];let line='';
 for(const word of value.split(' ')){
  if(cardChars(word).length>22){if(line){lines.push(line);line=''}const letters=cardChars(word);for(let i=0;i<letters.length;i+=22)lines.push(letters.slice(i,i+22).join(''));continue;}
  const joined=line?line+' '+word:word;
  if(cardChars(joined).length<=22)line=joined;
  else{lines.push(line);line=word;}
 }
 if(line)lines.push(line);return lines;
}
export function weeklyCardSvg({theme='off',color,phrase,alias,format='story',sunday=false}={}){
 const t=Object.hasOwn(CARD_THEMES,theme)?CARD_THEMES[theme]:CARD_THEMES.off;
 const c=Object.hasOwn(CARD_COLORS,color)?CARD_COLORS[color]:CARD_COLORS[t.color];
 const text=normalizeCardText(phrase,MAX_CARD_PHRASE)||t.phrases[0];
 const signer=normalizeCardText(alias,MAX_CARD_ALIAS)||'EQUIPE';
 const lines=phraseLines(text);
 const signerSize=Math.min(53,Math.floor(650/Math.max(cardChars(signer).length,1)));
 const f=Object.hasOwn(CARD_FORMATS,format)?CARD_FORMATS[format]:CARD_FORMATS.story;
 const square=f.height===1080;
 const headline=sunday&&t.sunday?t.sunday:t.headline;
 // Keep all meaningful content inside the frame, not under common story UI overlays.
 const top=square?78:256,bottom=square?1001:1635,tag=square?339:704,first=square?499:905,second=square?623:1049;
 const phraseY=square?707:1164;
 const font=square?140:153;
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${f.width}" height="${f.height}" viewBox="0 0 ${f.width} ${f.height}"><title>Card da Semana do Triamicci</title>
 <defs><pattern id="lines" width="1080" height="14" patternUnits="userSpaceOnUse"><path d="M0 2h1080" stroke="#1b1311" stroke-opacity=".14" stroke-width="3"/></pattern></defs>
 <rect width="1080" height="${f.height}" fill="${c.base}"/><rect width="1080" height="${f.height}" fill="url(#lines)"/>
 <g fill="none" stroke="${c.rings}" stroke-width="45"><circle cx="1230" cy="${square?572:1010}" r="710"/><circle cx="1230" cy="${square?572:1010}" r="475"/><circle cx="1230" cy="${square?572:1010}" r="253"/></g>
 <g fill="${c.ink}" font-family="Arial, Helvetica, sans-serif">
  <rect x="78" y="${top}" width="132" height="88" rx="6" fill="none" stroke="${c.ink}" stroke-width="3"/>
  <text x="102" y="${top+62}" font-size="49" font-weight="900">T</text><path d="M142 ${top+63}l19-36 19 36z"/>
  <text x="1000" y="${top+34}" text-anchor="end" font-size="28" font-weight="800" letter-spacing="4">COLEÇÃO DA EQUIPE</text>
  <text x="1000" y="${top+72}" text-anchor="end" font-size="24" font-weight="800" letter-spacing="4">CARD DA SEMANA</text>
  <path d="M80 ${top+123}h920M80 ${bottom-150}h920" stroke="${c.ink}" opacity=".72" stroke-width="3"/>
  <text x="80" y="${tag}" font-size="33" font-weight="800" letter-spacing="5">${t.tag}</text>
  <text x="69" y="${first}" font-size="${font}" font-weight="900" letter-spacing="-8">${headline[0]}</text>
  <text x="69" y="${second}" font-size="${font}" font-weight="900" letter-spacing="-8">${headline[1]}<tspan fill="${c.accent}">.</tspan></text>
  ${lines.map((line,i)=>`<text x="81" y="${phraseY+i*(square?43:54)}" font-size="${square?37:42}" font-weight="700">${xml(line)}</text>`).join('')}
  <text x="80" y="${bottom-66}" font-size="${Math.min(square?45:53,signerSize)}" font-weight="900">${xml(signer)}</text>
  <text x="82" y="${bottom-16}" font-size="25" font-weight="800" letter-spacing="5">TRIAMICCI</text>
  <text x="1000" y="${bottom-53}" text-anchor="end" font-size="26" font-weight="800">Faça o seu</text>
  <text x="1000" y="${bottom-16}" text-anchor="end" font-size="26" font-weight="800">no Triamicci</text>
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
