/*! DKST Avatar Studio player. Made by tools/build-engine.mjs; only the limits below are meant to be changed. */
// 머리 자세 제한값입니다. 50이면 고개가 -50 ~ 50% 안에서만 움직입니다. (1 ~ 100)
const PoseYawLimit   = 35;   // 좌우 회전 (yaw)
const PosePitchLimit = 55;   // 상하 끄덕임 (pitch)
const PoseRollLimit  = 100;  // 좌우 기울기 (roll)

const module2=(()=>{

// Multilingual lip sync without a model or a server.
//
// 1. The sentence is turned into mouth shapes (visemes) by script and language.
// 2. The rendered voice is analysed every 10 ms: loudness, hiss, nasality and
//    a rough vowel quality that needs no language knowledge.
// 3. A duration-aware alignment finds when each sound is actually spoken.
// 4. Neighbouring shapes blend; m/b/p always close the lips completely.
//
// Where spelling does not reveal the vowel (Han characters, Arabic, ...) the
// shape 'x' takes its vowel from the audio instead.

// Every expression the avatar can put on, from 0 (none) to 1. The names are also
// the tags the language model answers with (internal/llm/service.go).
//   jaw smile blink purse brow   as the sliders
//   inner outer  inner and outer end of the brows, up (+) or down (-)
//   knit         brows drawn together      skew   one brow up, the other down
//   wide         eyes wide open            wink   one eye shut for a moment
//   frown        corners of the mouth down smirk  one corner up
//   chin         lower lip pushed up       sneer  upper lip and nose drawn up
//   stretch      mouth drawn wide          press  lips pressed together
//   blush lean cock lookX lookY            colour, head and gaze
//   twitch       a corner that jerks up now and then; smirk and twitch: + the right one
//                on the screen, - the left one
//   bite         lower lip drawn in under the upper teeth
const EMOTIONS={
 중립:{},
 미소:{smile:0.62,brow:0.12,lean:-0.06,cock:0.2},
 웃음:{smile:0.92,jaw:0.62,blink:0.19,brow:0.14,lean:-0.12,cock:0.12},
 놀람:{brow:0.9,wide:1,jaw:0.56,purse:0.12,lean:-0.16},
 슬픔:{inner:1,outer:-0.45,knit:0.35,frown:1,chin:0.55,blink:0.20,lean:0.34,cock:-0.16,lookY:0.05},
 화남:{inner:-1,outer:0.15,knit:1,wide:0.35,press:0.9,frown:0.45,sneer:0.18,lean:0.18},
 공포:{inner:0.95,outer:0.45,knit:0.6,wide:1,stretch:1,jaw:0.26,frown:0.25,lean:-0.22},
 걱정:{inner:0.7,knit:0.45,frown:0.4,lean:0.12,cock:-0.16},
 싫음:{sneer:1,inner:-0.6,knit:0.65,blink:0.24,frown:0.55,lean:-0.10,cock:0.14},
 당황:{brow:0.35,inner:0.4,stretch:0.7,smile:0.12,jaw:0.10,blush:0.5,wide:0.35,lookX:0.07},
 부끄러움:{smile:0.42,inner:0.3,blush:1,blink:0.18,lean:0.24,cock:0.26,lookX:-0.07,lookY:0.07},
 의심:{skew:1,knit:0.3,blink:0.20,press:0.35,frown:0.2,cock:-0.2,lookX:0.04},
 생각:{skew:0.45,knit:0.25,purse:0.32,lean:-0.10,cock:0.2,lookX:0.09,lookY:-0.09},
 피곤:{blink:0.46,inner:0.3,outer:-0.2,frown:0.35,lean:0.26,cock:0.1},
 윙크:{wink:1,smile:0.62,smirk:0.55,brow:0.12,lean:-0.06,cock:0.3},
 '왼쪽 입꼬리 씰룩':{twitch:-1,smirk:-0.10},
 '오른쪽 입꼬리 씰룩':{twitch:1,smirk:0.10},
 '입술 깨물기':{bite:1,jaw:0.24,chin:0.5,inner:0.35,blink:0.16,smirk:0.18,lean:0.10,cock:0.16,lookX:0.05,lookY:0.04}
};
// Movements of the mouth rather than feelings: the language model is not offered these.
const GESTURES=['왼쪽 입꼬리 씰룩','오른쪽 입꼬리 씰룩','입술 깨물기'];
const EMOTION_TAG=new RegExp('\\[(?:'+Object.keys(EMOTIONS).join('|')+')\\]','gu');

// A chat reply as it should be heard. Voices read an emoji out by its name, so
// emoji, their :shortcodes:, (… 이모지) notes and stray expression tags are dropped.
function spokenText(text){
 return String(text??'')
  .replace(EMOTION_TAG,' ')
  .replace(/[([（][^()[\]（）\n]{0,30}(?:이모지|이모티콘|emoji|emoticon)[)\]）]/giu,' ')
  .replace(/(?<![\p{L}\p{N}]):[a-z][a-z0-9]+(?:[_+-][a-z0-9]+)*:(?![\p{L}\p{N}])/gu,' ')
  .replace(/([0-9#*])\uFE0F?\u20E3/gu,'$1')
  .replace(/(?![©®™‼⁉])\p{Extended_Pictographic}(?:[\uFE0E\uFE0F\u200D\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}]|\p{Extended_Pictographic})*/gu,' ')
  .replace(/[\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\uFE0E\uFE0F]/gu,' ')
  .replace(/[^\S\n]+/gu,' ').replace(/ +(?=[.!?,。！？、，…~]|$)/gmu,'').trim();
}

function dominantScript(line){
 if(/[\uAC00-\uD7A3]/u.test(line))return 'ko';
 if(/[\u3040-\u30FF]/u.test(line))return 'ja';
 if(/\p{Script=Han}/u.test(line))return 'zh';
 if(/\p{Script=Latin}/u.test(line))return 'lat';
 return '';
}

// Keep short sentences together so Pokka can choose its own token boundaries.
// Preserves paragraph and script/language boundaries so multilingual text is never mixed.
function speechChunks(text,group=true){
 // '[[' starts a command in the macOS voice; /tts turns it down.
 const source=String(text??'').trim().replace(/\[(?=\[)/g,'[ ');
 // One sentence each; without a full stop in reach, cut at a space before 320.
 if(!group)return (source.match(/[^.!?。\n]+[.!?。]*/g)??[]).flatMap(line=>{
  const parts=[];let rest=Array.from(line);
  while(rest.length>320){
   const space=rest.lastIndexOf(' ',319),cut=space>0?space+1:320;
   parts.push(rest.slice(0,cut).join(''));rest=rest.slice(cut);
  }
  return [...parts,rest.join('')];
 }).filter(s=>/[\p{L}\p{N}]/u.test(s));
 if(!/[\p{L}\p{N}]/u.test(source))return [];

 // Split by blank lines first, and also split when consecutive lines switch script/language.
 const blocks=[];
 for(const para of source.split(/\r?\n\s*\r?\n+/)){
  let cur='',curScript='';
  for(const rawLine of para.split(/\r?\n/)){
   const line=rawLine.trim();
   if(!line)continue;
   const sc=dominantScript(line);
   if(cur&&curScript&&sc&&sc!==curScript){
    blocks.push(cur);
    cur=line;curScript=sc;
   }else{
    cur=cur?`${cur} ${line}`:line;
    if(!curScript)curScript=sc;
   }
  }
  if(cur)blocks.push(cur);
 }

 const chunks=[];
 for(const block of blocks){
  const rest=Array.from(block.replace(/\s+/gu,' '));
  // Aim for 120 characters, allowing a longer intact sentence up to /tts's 320.
  let start=0;
  while(rest.length-start>120){
   const end=Math.min(start+320,rest.length);
   let sentence=0,space=0;
   for(let i=start+1;i<=end;i++){
    if(rest[i]===' ')space=i;
    const isCjkEnd=/[。！？]/u.test(rest[i-1]);
    const isAsciiEnd=/[.!?]/u.test(rest[i-1])&&(i===rest.length||rest[i]===' ');
    if(isCjkEnd||isAsciiEnd){
     // Avoid leaving a short greeting or sign-off alone at either end.
     if(end===rest.length&&(i-start<25||end-i<25))continue;
     if(i-start>120&&sentence)break;
     sentence=i;
     if(i-start>=120)break;
    }
   }
   const cut=sentence||(end===rest.length?end:space||end);
   chunks.push(rest.slice(start,cut).join('').trim());
   start=cut;
   if(rest[start]===' ')start++;
  }
  if(start<rest.length)chunks.push(rest.slice(start).join(''));
 }
 return chunks.filter(s=>/[\p{L}\p{N}]/u.test(s));
}

const HOP=0.01;

// [jaw, wide, round, dominance, class, typical length in ms]
const VISEMES={
 a:[0.62,0.06,0.00,1.0,'v',115],
 e:[0.40,0.24,0.00,1.0,'v',105],
 A:[0.44,0.00,0.14,1.0,'v',105], // Korean ㅓ, schwa-like open back vowels
 o:[0.34,0.00,0.72,1.0,'v',110],
 u:[0.20,0.00,0.92,1.0,'v',100],
 U:[0.17,0.18,0.00,0.9,'v',85],  // Korean ㅡ, unrounded close vowels
 i:[0.17,0.34,0.00,1.0,'v',95],
 y:[0.17,0.00,0.78,1.0,'v',95],  // ü
 x:[0.32,0.08,0.10,1.0,'v',105], // vowel taken from the audio
 // The separate seal closes the jaw completely. A light weight here
 // keeps a short vowel between two closures from being suppressed twice.
 P:[0.00,0.00,0.05,0.65,'p',75], // b p: lips closed, silent
 M:[0.00,0.00,0.00,0.65,'m',75], // m: lips closed, voiced
 F:[0.07,0.08,0.00,1.6,'s',80],
 S:[0.11,0.16,0.00,0.8,'s',90],
 C:[0.13,0.00,0.34,0.9,'s',85],  // sh ch j
 D:[0.29,0.09,0.00,1.0,'h',75],  // dental th: weak friction, tongue forward
 T:[0.17,0.05,0.00,0.45,'p',55],
 N:[0.18,0.05,0.00,0.45,'m',60],
 L:[0.24,0.03,0.00,0.40,'l',50],
 R:[0.20,0.00,0.40,0.80,'l',55],
 K:[0.24,0.00,0.00,0.18,'p',60],
 G:[0.24,0.00,0.00,0.18,'m',60], // ng
 H:[0.28,0.00,0.00,0.10,'h',45],
 W:[0.14,0.00,0.92,1.2,'l',50],
 J:[0.15,0.28,0.00,0.8,'l',45],
 _:[0.00,0.00,0.00,0.8,'_',0]
};

// ---------------------------------------------------------------- Korean ----
const ONSETS=['K','K','N','T','T','L','M','P','P','S','S','','C','C','C','K','T','P','H'];
const VOWELS=['a','e','Ja','Je','A','e','JA','Je','o','Wa','We','We','Jo','u','WA','We','Wi','Ju','U','Ui','i'];
// Final consonants: [spoken shape, onset that moves to a following vowel, rest]
const CODAS=['',['K','K'],['K','K'],['K','S','K'],['N','N'],['N','C','N'],['N','N'],['T','T'],['L','L'],['K','K','L'],['M','M','L'],['L','P','L'],['L','S','L'],['L','T','L'],['P','P','L'],['L','L'],['M','M'],['P','P'],['P','S','P'],['T','S'],['T','S'],['G',null],['T','C'],['T','C'],['K','K'],['T','T'],['P','P'],['T','']];
const NASAL={K:'G',T:'N',P:'M'};

function koreanVisemes(word){
 const syl=[...word].map(c=>c.charCodeAt(0)-0xAC00).filter(c=>c>=0&&c<11172).map(c=>[Math.floor(c/588),Math.floor(c/28)%21,c%28]);
 let out='',carry=null;
 for(let i=0;i<syl.length;i++){
  const [on,vo,co]=syl[i],next=syl[i+1];
  let onset=carry??ONSETS[on];
  let vowel=VOWELS[vo];
  if(onset&&vo===19)vowel='i';                 // 희 -> 히
  if(onset&&onset!=='H'&&vo===7)vowel='e';     // 계 -> 게
  if(onset==='S'&&(vo===20||vowel[0]==='J'||vo===16))onset='C'; // 시 is palatal
  if(onset==='C')vowel=vowel.replace(/^J/,'');
  out+=onset+vowel;
  carry=null;
  if(!co)continue;
  const [spoken,link,rest]=CODAS[co],following=next&&ONSETS[next[0]];
  if(following===''&&link!==null){
   if(rest)out+=rest;
   carry=link;
   // 같이 -> 가치, 굳이 -> 구지
   if(link==='T'&&(next[1]===20||next[1]===6)&&(co===7||co===25))carry='C';
  }else if(following==='H'&&(NASAL[spoken]||co===11||co===5)){
   // One aspirated onset: 입학, 굳히다, 읽히다, 넓히다.
   const split=co===5||co===9||co===11||co===14;
   if(split)out+=rest;
   carry=split?link:spoken;
   if((co===7&&next[1]===20)||co===22||co===23)carry='C';
  }else{
   let final=spoken;
   if(next&&co===27)final=''; // 좋다, 놓는
   if(co===11&&on===7&&vo===0)final='P'; // 밟다, 밟는
   // A voiced nasal needs a different acoustic match from a silent
   // stop, even when both close the lips (합니다 -> 함니다).
   if(following==='L'&&(final==='K'||final==='P'||final==='G'||final==='M'))carry='N';
   if(following==='M'||following==='N'||carry==='N')final=NASAL[final]||final;
   if(final==='N'&&following==='L')final='L'; // 신라
   if(final==='L'&&following==='N')carry='L'; // 설날
   out+=final;
  }
 }
 // Two closures in a row are one longer closure: 입문, 밥보다.
 return out.replace(/P+M+/g,'M').replace(/M+/g,'M').replace(/P+/g,'P');
}

const KD=['영','일','이','삼','사','오','육','칠','팔','구'];
function koreanNumber(digits){
 if(digits.length>16||digits.length>1&&digits[0]==='0')return [...digits].map(d=>d==='0'?'공':KD[+d]).join('');
 if(/^0+$/.test(digits))return '영';
 let out='';
 for(let end=digits.length,unit=0;end>0;end-=4,unit++){
  const group=digits.slice(Math.max(0,end-4),end);let s='';
  [...group].forEach((d,i)=>{
   const place=['','십','백','천'][group.length-1-i];
   if(d!=='0')s+=(d==='1'&&place?'':KD[+d])+place;
  });
  if(s)out=(unit===1&&s==='일'&&end<=4?'':s)+['','만','억','조'][unit]+out;
 }
 return out.replace(/^일만/,'만');
}
const NATIVE1=['','한','두','세','네','다섯','여섯','일곱','여덟','아홉'];
const NATIVE10=['','열','스물','서른','마흔','쉰','예순','일흔','여든','아흔'];
function koreanCount(n){
 return n===20?'스무':NATIVE10[Math.floor(n/10)]+NATIVE1[n%10];
}
const LETTERS_KO={a:'에이',b:'비',c:'씨',d:'디',e:'이',f:'에프',g:'지',h:'에이치',i:'아이',j:'제이',k:'케이',l:'엘',m:'엠',n:'엔',o:'오',p:'피',q:'큐',r:'알',s:'에스',t:'티',u:'유',v:'브이',w:'더블유',x:'엑스',y:'와이',z:'지'};
function normalizeKorean(text){
 return text
  .replace(/(\d),(?=\d{3})/g,'$1')
  .replace(/(\d+)\s*(시간|시|개|명|살|마리|번째|잔|권|장|대|곳|가지|달)(?![간])/g,(m,n,u)=>+n>0&&+n<100&&!(u==='시'&&+n>12)?koreanCount(+n)+u:koreanNumber(n)+u)
  .replace(/(\d+)\.(\d+)/g,(m,a,b)=>koreanNumber(a)+'점'+[...b].map(d=>KD[+d]).join(''))
  .replace(/\d+/g,koreanNumber)
  .replace(/%/g,'퍼센트').replace(/℃|°C/g,'도').replace(/&/g,'앤')
  .replace(/\b[A-Z]{2,6}\b/g,w=>[...w.toLowerCase()].map(c=>LETTERS_KO[c]).join(''));
}

// ---------------------------------------------------------------- Latin -----
// Ordered longest-first rewrite rules, applied left to right.
const rules=list=>list.trim().split(/\s+/).map(r=>r.split('=')).map(([k,v])=>[k,v||'']).sort((a,b)=>b[0].length-a[0].length);
const COMMON=`b=P p=P m=M f=F v=F w=W s=S z=S t=T d=T n=N l=L r=L k=K g=K c=K q=K x=KS h=H j=C y=J ng=G ch=C sh=C ph=F th=T
 a=a e=e i=i o=o u=u ä=e ö=y ü=y ø=y å=o æ=e œ=y ß=S ñ=NJ ç=S`;
const LATIN={
 // Equal length rules use the first match. English r and th must win
 // over the generic Latin approximations.
 en:rules('r=R th=D '+COMMON+` a=e e=e i=i o=a u=A y=i wh=W ck=K qu=KW tion=CAN sion=CAN ture=CA dge=C tch=C kn=N wr=R gh= igh=aJ
  ee=i ea=i oo=u ou=aW ow=oW oa=oW ai=eJ ay=eJ ey=i ei=eJ ie=i oi=oJ oy=oJ au=o aw=o ew=Ju ue=u ar=aR er=AR ir=AR ur=AR or=oR
  all=oL alk=oK ould=UT ough=o augh=o eigh=eJ ce=Se ci=Si cy=Si ge=Ce gi=Ci ss=S ll=L tt=T pp=P bb=P mm=M nn=N ff=F rr=R dd=T gg=K zz=S`),
 es:rules(COMMON+` v=P j=H ll=J h= qu=K gue=Ke gui=Ki ce=Se ci=Si z=S ge=He gi=Hi y=J ia=Ja ie=Je io=Jo ua=Wa ue=We ui=Wi rr=L ch=C`),
 pt:rules(COMMON+` j=C lh=LJ nh=NJ ch=C qu=K h= ão=aWN õe=oJN ou=o ei=eJ x=C ce=Se ci=Si ge=Ce gi=Ci`),
 it:rules(COMMON+` ch=K gh=K ce=Ce ci=Ci cia=Ca cio=Co ciu=Cu ge=Ce gi=Ci gia=Ca gio=Co gli=LJi gn=NJ sc=SK sce=Ce sci=Ci qu=KW h= zz=TS z=TS`),
 fr:rules(COMMON+` j=C ch=C ou=u oi=Wa eau=o au=o ai=e ei=e eu=y œu=y u=y gn=NJ qu=K h= an=aN en=aN on=oN in=eN un=AN ain=eN ein=eN ill=iJ
  ce=Se ci=Si ge=Ce gi=Ci oin=WeN y=i ien=JeN tion=SJoN er=e ez=e est=e et=e`),
 de:rules(COMMON+` w=F v=F j=J z=TS sch=C ch=H ei=aJ ie=i eu=oJ äu=oJ au=aW ah=a eh=e ih=i oh=o uh=u th=T qu=KF st=ST sp=SP tsch=C ck=K tz=TS`),
 vi:rules(COMMON+` ư=U ơ=A â=A ê=e ô=o đ=T d=S gi=S ph=F th=T tr=C ch=C nh=NJ ng=G ngh=G kh=K x=S s=S y=i v=F qu=KW`),
 xx:rules(COMMON)
};
const EN_WORDS={
 the:'DA',this:'DiS',that:'DeT',these:'DiS',those:'DoWS',them:'DeM',then:'DeN',they:'DeJ',there:'DeR',their:'DeR',
 though:'DoW',through:'DRu',thought:'DoT',three:'DRi',think:'DiGK',thank:'DeGK',thanks:'DeGKS',with:'WiD',
 mother:'MADAR',father:'FaDAR',brother:'PRADAR',other:'ADAR',thomas:'TaMAS',thyme:'TaJM',
 world:'WARLT',tongue:'TAG',little:'LiTL',a:'A',of:'AF',to:'Tu',you:'Ju',your:'JoR',are:'aR',one:'WAN',two:'Tu',what:'WAT',who:'Hu',was:'WAS',were:'WAR',have:'HeF',do:'Tu',does:'TAS',done:'TAN',said:'SeT',people:'PiPL',my:'MaJ',by:'PaJ',i:'aJ',why:'WaJ',is:'iS',his:'HiS',he:'Hi',she:'Ci',we:'Wi',me:'Mi',be:'Pi',go:'KoW',no:'NoW',so:'SoW',some:'SAM',come:'KAM',love:'LAF',would:'WUT',could:'KUT',should:'CUT',good:'KUT',great:'KReJT',hi:'HaJ',hello:'HeLoW',know:'NoW',now:'NaW',how:'HaW',about:'APaWT',our:'aWAR',today:'TuTeJ',very:'FeRi',water:'WoTAR',move:'MuF',money:'MANi',eye:'aJ',eyes:'aJS',and:'eNT'};
const DIGITS={en:['zero','one','two','three','four','five','six','seven','eight','nine'],es:['cero','uno','dos','tres','cuatro','cinco','seis','siete','ocho','nueve'],fr:['zéro','un','deux','trois','quatre','cinq','six','sept','huit','neuf'],de:['null','eins','zwei','drei','vier','fünf','sechs','sieben','acht','neun'],it:['zero','uno','due','tre','quattro','cinque','sei','sette','otto','nove'],pt:['zero','um','dois','três','quatro','cinco','seis','sete','oito','nove'],vi:['không','một','hai','ba','bốn','năm','sáu','bảy','tám','chín']};

function latinVisemes(word,lang){
 let w=word.toLowerCase().normalize('NFC').replace(/['’\-]/g,'');
 if(lang==='en'){
  if(EN_WORDS[w])return EN_WORDS[w];
  // magic e: make, time, home, cute
  const m=w.match(/^(.*?)([aeiou])([bcdfgklmnpqrstvz])e(s|d)?$/);
  if(m){
   const mid={a:'eJ',e:'i',i:'aJ',o:'oW',u:'u'}[m[2]];
   return latinVisemes(m[1],'en')+mid+apply(m[3]==='c'?'s':m[3]==='g'?'j':m[3],LATIN.en)+(m[4]?'S':'');
  }
  if(w.length<=3&&/[^aeiou]y$/.test(w))return apply(w.slice(0,-1),LATIN.en)+'aJ';
  if(w.length>3)w=w.replace(/([^aeiouy])ed$/,'$1d').replace(/([^aeiou])e$/,'$1');
 }
 if(lang==='fr')w=w.replace(/(?:es|ent|e)$/,m=>w.length>m.length+1?'':m).replace(/([aeiouyàâéèêîôûù].*)[tdsxpz]+$/,'$1');
 let out=apply(w,LATIN[lang]||LATIN.xx);
 if(lang==='en')out=out.replace(/([^aeiouUAJ])J(?![aeiouUA])/g,'$1i');
 return out;
}
function apply(w,table){
 let out='';
 for(let i=0;i<w.length;){
  let hit=table.find(([k])=>w.startsWith(k,i));
  if(!hit){
   const base=w[i].normalize('NFD')[0];
   hit=base!==w[i]?table.find(([k])=>k===base):null;
   out+=hit?hit[1]:'';i++;continue;
  }
  out+=hit[1];i+=hit[0].length;
 }
 return out;
}

const HINTS={
 es:/[¿¡ñ]|\b(el|los|las|una|que|está|por|para|hola|gracias|muy|pero)\b/gi,
 pt:/[ãõ]|\b(não|você|uma|obrigad[oa]|olá|está|muito|com|para|isso)\b/gi,
 fr:/[çœêèùû]|\b(le|les|des|est|vous|je|une|bonjour|merci|pour|avec|dans|c'est)\b/gi,
 de:/[äöüß]|\b(der|die|das|und|ist|ich|nicht|ein|eine|sie|guten|danke|mit)\b/gi,
 it:/\b(il|gli|che|sono|una|ciao|grazie|per|molto|non|è|della|buongiorno)\b/gi,
 vi:/[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/gi,
 en:/\b(the|and|is|are|you|to|of|it|this|that|what|hello|thank|have|my|for|with|i)\b/gi
};
function detectLatin(text){
 let best='en',score=0;
 for(const [lang,re] of Object.entries(HINTS)){
  const n=(text.match(re)||[]).length*(lang==='vi'?2:1);
  if(n>score){score=n;best=lang}
 }
 return best;
}

// ------------------------------------------------- Kana, Cyrillic, others ---
const ROW={'':'あいうえお',K:'かきくけこがぎぐげご',S:'さすせそざずぜぞ',C:'しちじぢ',T:'たてとだでど',TS:'つづ',N:'なにぬねの',H:'はひへほ',F:'ふ',P:'ばびぶべぼぱぴぷぺぽ',M:'まみむめも',L:'らりるれろ'};
const KANA={'や':'Ja','ゆ':'Ju','よ':'Jo','わ':'Wa','を':'o','ん':'N','っ':'','ぁ':'a','ぃ':'i','ぅ':'u','ぇ':'e','ぉ':'o','ゔ':'Fu','ゎ':'Wa'};
{
 const col={};
 'aiueo'.split('').forEach((v,k)=>['あいうえお','かきくけこ','がぎぐげご','さしすせそ','ざじずぜぞ','たちつてと','だぢづでど','なにぬねの','はひふへほ','ばびぶべぼ','ぱぴぷぺぽ','まみむめも','らりるれろ'].forEach(r=>{col[r[k]]=v}));
 for(const [c,s] of Object.entries(ROW))for(const k of s)KANA[k]=c+col[k];
}
function kanaVisemes(s){
 s=s.replace(/(.)は(?=$|[ァ-ヺ])/g,'$1わ'); // topic particle, こんにちは
 let out='';
 for(const raw of s){
  const code=raw.charCodeAt(0),c=code>=0x30A1&&code<=0x30F6?String.fromCharCode(code-0x60):raw;
  if(c==='ー'){out+=out.match(/[aeiou]$/)?.[0]||'';continue}
  if('ゃゅょ'.includes(c)){out=out.replace(/[iu]$/,'')+({'ゃ':'a','ゅ':'u','ょ':'o'})[c];continue}
  if('ぁぃぅぇぉ'.includes(c)&&/[aeiou]$/.test(out)){out=out.slice(0,-1)+KANA[c];continue}
  out+=KANA[c]??'';
 }
 return out;
}
const map=s=>Object.fromEntries(s.trim().split(/\s+/).map(p=>{const [k,v='']=p.split('=');return [k,v]}));
const LETTERS=map(`а=a б=P в=F г=K ґ=K д=T е=Je ё=Jo ж=C з=S и=i й=J к=K л=L м=M н=N о=o п=P р=L с=S т=T у=u ф=F х=H ц=TS ч=C ш=C щ=C ъ= ы=U ь= э=e ю=Ju я=Ja і=i ї=Ji є=Je ў=W
 α=a ά=a β=F γ=K δ=T ε=e έ=e ζ=S η=i ή=i θ=T ι=i ί=i κ=K λ=L μ=M ν=N ξ=KS ο=o ό=o π=P ρ=L σ=S ς=S τ=T υ=i ύ=i φ=F χ=H ψ=PS ω=o ώ=o
 ا=a أ=a إ=i آ=a ى=a ة=a ب=Px م=Mx ف=Fx و=W ي=i س=Sx ش=Cx ص=Sx ز=Sx ث=Sx ج=Cx ر=Lx ل=Lx ن=Nx ت=Tx د=Tx ط=Tx ض=Tx ذ=Tx ظ=Tx ك=Kx ق=Kx خ=Hx ح=Hx ه=Hx ع=x غ=Kx ء= پ=Px چ=Cx گ=Kx
 א=a ב=Px מ=Mx ם=M פ=Px ף=F ו=o י=i ש=Cx ס=Sx צ=TSx ז=Sx ר=Lx ל=Lx נ=Nx ן=N ת=Tx ט=Tx ד=Tx כ=Kx ך=K ק=Kx ג=Kx ח=Hx ה=a ע=x
 अ=A आ=a इ=i ई=i उ=u ऊ=u ए=e ऐ=e ओ=o औ=o ा=a ि=i ी=i ु=u ू=u े=e ै=e ो=o ौ=o ं=N ँ=N ्=
 ะ=a า=a ั=a ิ=i ี=i ึ=U ื=U ุ=u ู=u เ= แ= โ= ไ= ใ= ำ=aM อ=A`);
const INDIC={'प':'P','फ':'P','ब':'P','भ':'P','म':'M','व':'F','स':'S','श':'C','ष':'C','च':'C','छ':'C','ज':'C','झ':'C','न':'N','ण':'N','र':'L','ल':'L','य':'J','त':'T','थ':'T','द':'T','ध':'T','ट':'T','ठ':'T','ड':'T','ढ':'T','क':'K','ख':'K','ग':'K','घ':'K','ह':'H'};
const THAI={'ม':'M','บ':'P','ป':'P','ผ':'P','พ':'P','ภ':'P','ฝ':'F','ฟ':'F','ว':'W','ส':'S','ซ':'S','ศ':'S','ษ':'S','จ':'C','ฉ':'C','ช':'C','น':'N','ณ':'N','ง':'G','ย':'J','ร':'L','ล':'L','ห':'H','ฮ':'H'};
function letterVisemes(w){
 let out='';const ch=[...w.toLowerCase()];
 for(let i=0;i<ch.length;i++){
  const c=ch[i],n=ch[i+1];
  if(INDIC[c]){out+=INDIC[c]+(n&&/[\u093E-\u094D]/.test(n)||!n?'':'A');continue}
  if(/[\u0E01-\u0E2E]/.test(c)&&c!=='อ'){
   const lead={'เ':'e','แ':'e','โ':'o','ไ':'aJ','ใ':'aJ'}[ch[i-1]];
   const vowelNext=n&&/[\u0E30-\u0E3A\u0E47อ]/.test(n);
   out+=(THAI[c]||(/[ดตถทธฎฏฐฑฒ]/.test(c)?'T':'K'))+(lead||(vowelNext||i&&i===ch.length-1?'':'x'));continue;
  }
  out+=LETTERS[c]??LETTERS[c.normalize('NFD')[0]]??(/\p{L}/u.test(c)?'Kx':'');
 }
 return out.replace(/x(?=[aeiouUA])/g,'').replace(/JJ/g,'J');
}
// ICU orders Han characters by pinyin, which reveals the initial consonant and
// therefore every lip closure, without shipping a dictionary.
const PINYIN=[...'阿八嚓哒妸发旮哈讥咔垃妈拏噢妑七呥扨它穵夕丫帀'],INITIAL=['','P','TS','T','','F','K','H','C','K','L','M','N','','P','C','R','S','T','W','C','J','TS'];
let collator;
function hanVisemes(c,chinese){
 if(!chinese)return 'KxTx';
 try{
  collator??=new Intl.Collator('zh-u-co-pinyin');
  let k=PINYIN.length-1;while(k>0&&collator.compare(c,PINYIN[k])<0)k--;
  return INITIAL[k]+'x';
 }catch{return 'Kx'}
}

// Sentence -> list of viseme keys. '_' marks a possible pause, ',' a likely one.
function textVisemes(text){
 text=String(text||'').normalize('NFC').replace(/[\p{Extended_Pictographic}\uFE0F]/gu,' ');
 const korean=/[가-힣]/.test(text),kana=/[ぁ-ヶ]/.test(text),lang=detectLatin(text);
 if(korean)text=normalizeKorean(text);
 else if(kana||/\p{Script=Han}/u.test(text))text=text.replace(/\d/g,'x');
 else text=text.replace(/\d/g,d=>' '+(DIGITS[lang]||DIGITS.en)[+d]+' ');
 const out=[];
 const push=s=>{for(const c of s)if(VISEMES[c]&&(c!==out.at(-1)||VISEMES[c][4]==='v'))out.push(c)};
 for(const m of text.matchAll(/[가-힣]+|[ぁ-ゖァ-ヺー]+|\p{Script=Han}|[\p{Script=Latin}\p{M}'’]+|[\p{L}\p{M}]+|[,、，;:；：.!?。！？…\n—–]+|\s+/gu)){
  const w=m[0];
  if(/^[가-힣]/.test(w))push(koreanVisemes(w));
  else if(/^[ぁ-ヺー]/.test(w))push(kanaVisemes(w));
  else if(/^\p{Script=Han}/u.test(w))push(hanVisemes(w,!kana&&!korean));
  else if(/^x+$/.test(w))push('Kx'.repeat(w.length));
  else if(/^\p{Script=Latin}/u.test(w))push(latinVisemes(w,lang));
  else if(/^[\p{L}\p{M}]/u.test(w))push(letterVisemes(w));
  else if(out.length&&out.at(-1)!==',')out.at(-1)==='_'?out[out.length-1]=/\s/.test(w)?'_':',':out.push(/^\s+$/.test(w)?'_':',');
 }
 while(out.length&&'_,'.includes(out.at(-1)))out.pop();
 return out;
}

// ---------------------------------------------------------------- Audio -----
function fft(re,im){
 const n=re.length;
 for(let i=1,j=0;i<n;i++){
  let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;
  if(i<j){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t}
 }
 for(let len=2;len<=n;len<<=1){
  const a=-2*Math.PI/len,h=len>>1;
  for(let k=0;k<h;k++){
   const c=Math.cos(a*k),s=Math.sin(a*k);
   for(let i=k;i<n;i+=len){
    const j=i+h,x=re[j]*c-im[j]*s,y=re[j]*s+im[j]*c;
    re[j]=re[i]-x;im[j]=im[i]-y;re[i]+=x;im[i]+=y;
   }
  }
 }
}
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const quantile=(a,q)=>{const s=Float32Array.from(a).sort();return s.length?s[Math.min(s.length-1,Math.floor(q*s.length))]:0};

function analyzeSpeech(samples,rate){
 const factor=Math.max(1,Math.round(rate/16000)),sr=rate/factor,x=new Float32Array(Math.floor(samples.length/factor));
 for(let i=0;i<x.length;i++){let s=0;for(let k=0;k<factor;k++)s+=samples[i*factor+k];x[i]=s/factor}
 const n=Math.max(1,Math.ceil(samples.length/rate/HOP)),W=512;
 const window=Float32Array.from({length:W},(_,i)=>0.5-0.5*Math.cos(2*Math.PI*i/W));
 const db=new Float32Array(n),hiss=new Float32Array(n),low=new Float32Array(n),f1=new Float32Array(n),f2=new Float32Array(n);
 const re=new Float32Array(W),im=new Float32Array(W);
 const edge=[90,450,620,1150,1500,2900,3600,sr/2].map(f=>Math.min(W/2,Math.round(f*W/sr)));
 for(let t=0;t<n;t++){
  const mid=Math.round((t+0.5)*HOP*sr);let near=0;
  for(let i=0;i<W;i++){const v=x[mid-W/2+i]||0;re[i]=v*window[i];im[i]=0;if(Math.abs(i-W/2)<sr*0.008)near+=v*v}
  fft(re,im);
  const band=(a,b)=>{let s=1e-9;for(let k=edge[a];k<edge[b];k++)s+=re[k]*re[k]+im[k]*im[k];return s};
  const all=band(0,7);
  db[t]=10*Math.log10(near/(sr*0.016)+1e-10);
  hiss[t]=band(6,7)/all;low[t]=band(0,1)/all;
  f1[t]=Math.log(band(2,3)/band(0,1));   // open vowels lift 0.6-1.1 kHz
  f2[t]=Math.log(band(4,5)/band(1,3));   // front vowels lift 1.5-2.9 kHz
 }
 const top=quantile(db,0.95),level=new Float32Array(n);
 for(let t=0;t<n;t++)level[t]=top<-65?0:clamp((db[t]-top+38)/38);
 // Rank vowel quality against this very voice: no fixed formant table.
 const open=new Float32Array(n),front=new Float32Array(n),voiced=[];
 for(let t=0;t<n;t++)if(level[t]>0.72&&hiss[t]<0.35)voiced.push(t);
 const scale=(src,dst)=>{
  const v=voiced.map(t=>src[t]),a=quantile(v,0.08),b=quantile(v,0.92),m=(a+b)/2,s=Math.max(0.5,(b-a)/2);
  for(let t=0;t<n;t++)dst[t]=clamp((src[t]-m)/s,-1.3,1.3);
 };
 if(voiced.length){scale(f1,open);scale(f2,front)}
 return {n,level,hiss,low,open,front,peakDb:top};
}

// Expected [open, front] of each vowel on the same relative scale.
const QUALITY={a:[0.9,-0.1],e:[0.2,0.6],A:[0.5,-0.5],o:[0,-0.9],u:[-0.8,-0.6],U:[-0.7,0.1],i:[-0.9,0.9],y:[-0.8,0.5]};
function frameCosts(key,au){
 const c=new Float64Array(au.n+1),cls=key===','?'_':VISEMES[key][4],q=QUALITY[key];
 for(let t=0;t<au.n;t++){
  const l=au.level[t],h=au.hiss[t],b=au.low[t];let v;
  if(cls==='v')v=2.4*(1-l)*(1-l)*2+2.2*h+(q?0.55*((au.open[t]-q[0])**2*0.6+(au.front[t]-q[1])**2*0.4)*l:0);
  else if(cls==='m')v=1.6*Math.abs(l-0.68)+1.5*h+1.1*(1-b);
  else if(cls==='s')v=2.0*(1-Math.min(1,h*1.7))+0.8*Math.max(0,l-0.85);
  else if(cls==='p')v=1.9*Math.max(0,l-0.30)*1.3;
  else if(cls==='l')v=1.5*Math.abs(l-0.80)+1.4*h+0.25;
  else if(cls==='h')v=1.2*Math.abs(l-0.60)+0.35;
  else v=5.5*Math.max(0,l-0.10);
  c[t+1]=c[t]+v;
 }
 return c;
}

// Semi-Markov alignment: every sound gets a contiguous span whose length is
// free but pulled toward its typical share of the utterance.
function alignVisemes(keys,au){
 const seg=['_',...keys,'_'],S=seg.length,T=au.n;
 const pause=k=>k==='_'||k===',';
 let speech=0;for(let t=0;t<T;t++)if(au.level[t]>0.22)speech++;
 const total=keys.reduce((s,k)=>s+(pause(k)?0:VISEMES[k][5]),0)/1000/HOP;
 const speed=clamp(speech/Math.max(1,total),0.35,3);
 const cost={};for(const k of new Set(seg))cost[k]=frameCosts(k,au);
 // Expected position along the voiced frames bounds the search.
 const voicedAt=new Float32Array(T+1);for(let t=0;t<T;t++)voicedAt[t+1]=voicedAt[t]+(au.level[t]>0.22?1:0);
 const band=Math.max(45,0.22*speech);
 let prev=new Float64Array(T+1).fill(Infinity);prev[0]=0;
 const back=[];let done=0;
 for(let s=0;s<S;s++){
  const k=seg[s],quiet=pause(k),typ=quiet?0:Math.max(1.5,VISEMES[k][5]/1000/HOP*speed);
  const cur=new Float64Array(T+1).fill(Infinity),from=new Int32Array(T+1).fill(-1),c=cost[k];
  const max=quiet?Math.min(T,s===0||s===S-1?T:160):Math.min(T,Math.ceil(typ*4+6)),min=quiet?0:speed<0.6?1:2;
  const pen=new Float64Array(max+1);
  for(let d=0;d<=max;d++)pen[d]=quiet?(k===','?(d<6?0.8:0):s&&s<S-1&&d>0&&d<6?1.2:0):1.5*Math.log(Math.max(0.5,d)/typ)**2;
  const at=total?done/total*speech:0;if(!quiet)done+=VISEMES[k][5]/1000/HOP;
  for(let a=0;a<=T;a++){
   if(prev[a]===Infinity||s&&Math.abs(voicedAt[a]-at)>band)continue;
   const base=prev[a]-c[a];
   for(let d=min,e=Math.min(max,T-a);d<=e;d++){
    const v=base+c[a+d]+pen[d];
    if(v<cur[a+d]){cur[a+d]=v;from[a+d]=a}
   }
  }
  back.push(from);prev=cur;
 }
 if(prev[T]===Infinity)return null;
 const out=[];
 for(let s=S-1,t=T;s>=0;s--){const a=back[s][t];if(t>a)out.push({key:seg[s]===','?'_':seg[s],start:a,end:t});t=a}
 return out.reverse();
}

// ---------------------------------------------------------------- Motion ----
function audioShape(open,front){
 return [0.18+0.21*(clamp(open,-1,1)+1),0.30*clamp(front)*clamp(0.8-0.5*open),0.80*clamp(-front)*clamp(0.55-0.6*open)];
}

const ease=t=>{t=clamp(t);return t*t*(3-2*t)};
// The vowels that stand out in loudness and length, spaced like head movements
// in conversation rather than on every syllable.
function stressBeats(spans,au){
 const found=[];
 for(const p of spans){
  if(VISEMES[p.key][4]!=='v')continue;
  let level=0;for(let t=p.start;t<p.end;t++)level+=au.level[t]/(p.end-p.start);
  if(level<0.4)continue;
  found.push({time:(p.start+Math.min(6,(p.end-p.start)/2))*HOP,score:level+0.35*Math.min(1.5,(p.end-p.start)*HOP*1000/VISEMES[p.key][5]/1.4)});
 }
 const picked=[];
 for(const b of [...found].sort((a,b)=>b.score-a.score))if(picked.every(q=>Math.abs(q.time-b.time)>0.72))picked.push(b);
 const top=picked[0]?.score||1,brow=Math.max(1,Math.round(picked.length/3));
 return picked.map((b,i)=>{
  // Repeatable variety without a random source: the same line moves the same way.
  const h=Math.sin((b.time+1)*127.1)*43758.5453,r=h-Math.floor(h);
  return {time:b.time,size:clamp(0.45+0.55*(1-(top-b.score)*2.2),0.35,1),turn:(r-0.5)*2,tilt:Math.sin(r*37),brow:i<brow};
 }).sort((a,b)=>a.time-b.time);
}

// Weights for GNM tongue components 350..353. They move together:
// 351 advances the tongue, 352/353 lift the blade and curl the tip.
// Korean ㄹ and English L rise behind the teeth, R draws back, and
// only dental th reaches the incisors. Unlisted sounds relax the tongue.
const TONGUE={
 L:[0.26,0.16,0.97,0.95], N:[0.22,0.12,0.90,0.80], T:[0.21,0.12,0.82,0.90],
 D:[0.20,0.90,0.71,0.55], R:[0.04,-0.26,0.23,0.18],
 S:[0.10,0.12,0.34,0.24], C:[0.15,0.02,0.54,0.12],
 K:[0.07,-0.12,0.22,-0.57], G:[0.09,-0.14,0.28,-0.48],
 i:[0.10,0.09,0.43,-0.12], e:[0.06,0.07,0.24,-0.10],
 a:[-0.05,0.02,-0.12,-0.08], A:[-0.02,-0.06,-0.08,-0.12],
 o:[0.03,-0.10,0.07,-0.20], u:[0.08,-0.16,0.18,-0.28], U:[0.08,-0.06,0.23,-0.22]
};

/** motion(seconds) returns [jaw, wide, round]. tongue(seconds) returns
 * independent PCA weights or null when the tongue is at rest. */
function createLipSync(samples,rate,text){
 const au=analyzeSpeech(samples,rate),T=au.n,keys=textVisemes(text);
 let spans=keys.length?alignVisemes(keys,au):null;
 const aligned=!!spans;
 // No usable text (or it cannot fit the audio): follow the voice alone.
 if(!spans){
  spans=[];
  for(let t=0;t<T;t+=6)spans.push({key:au.level[t]>0.25?'x':'_',start:t,end:Math.min(T,t+6)});
 }
 const sum=[0,1,2].map(()=>new Float32Array(T)),weight=new Float32Array(T).fill(1e-4),closed=new Float32Array(T);
 const tongueTrack=aligned?[0,1,2,3].map(()=>new Float32Array(T)):null;
 const tongueWeight=aligned?new Float32Array(T):null;
 for(const p of spans){
  let [jaw,wide,round,dom,cls]=VISEMES[p.key];
  if(p.key==='x'){
   let o=0,f=0,w=1e-3;for(let t=p.start;t<p.end;t++){const g=au.level[t]*(1-au.hiss[t]);o+=g*au.open[t];f+=g*au.front[t];w+=g}
   [jaw,wide,round]=audioShape(o/w,f/w);
  }
  const mid=(p.start+p.end-1)/2,half=Math.max(1,(p.end-p.start)/2);
  // When we know the sounds, taper their influence before the next
  // vowel centre. Long tails otherwise mix opposing shapes (우, 이).
  const seal=p.key==='P'||p.key==='M';
  const reach=aligned?(cls==='v'?3.8:seal?2.6:3):(cls==='v'?5.5:4);
  const hold=aligned?Math.max(half*0.6,half-2):half*0.6;
  const target=TONGUE[p.key];
  for(let t=Math.max(0,Math.floor(p.start-24));t<Math.min(T,p.end+24);t++){
   const out=Math.max(0,Math.abs(t-mid)-hold)/reach;
   const d=dom*Math.exp(aligned?-0.5*out*out:-out);
   weight[t]+=d;sum[0][t]+=d*jaw;sum[1][t]+=d*wide;sum[2][t]+=d*round;
   if(tongueTrack){
    // Stops and taps can have little influence on the jaw but need
    // a distinct, brief tongue contact between neighbouring vowels.
    const distance=Math.max(0,Math.abs(t-mid)-hold);
    const w=(target&&cls!=='v'?3:1)*Math.exp(-0.5*(distance/2.6)**2);
    tongueWeight[t]+=w;
    if(target)for(let k=0;k<4;k++)tongueTrack[k][t]+=w*target[k];
   }
  }
  if(seal||p.key==='F'){
   const amount=seal?1:0.75;
   // Keep even a 20 ms stop visible through its acoustic midpoint.
   const end=seal?Math.max(p.end,p.start+4):p.end;
   for(let t=Math.max(0,p.start-5);t<Math.min(T,end+5);t++){
    const gap=Math.max(p.start-t,t-end+1,0);
    closed[t]=Math.max(closed[t],amount*ease(1-gap/5));
   }
  }
 }
 const track=[0,1,2].map(()=>new Float32Array(T)),gates=new Float32Array(T);
 let loud=0;
 for(let t=0;t<T;t++){
  let near=0;for(let k=-3;k<=3;k++)near=Math.max(near,au.level[clamp(t+k,0,T-1)]);
  loud+=(near-loud)*(near>loud?0.45:0.16);
  gates[t]=clamp((loud-0.14)/0.22);
  const effort=0.72+0.38*clamp((loud-0.5)/0.5);
  track[0][t]=sum[0][t]/weight[t]*effort*(1-closed[t]);
 }
 for(let t=0;t<T;t++){
  // Ease in and out of silence without blurring the seal itself.
  let gate=gates[t];
  if(aligned){
   gate=0;
   for(let k=-2;k<=2;k++)gate+=gates[clamp(t+k,0,T-1)];
   gate/=5;
  }
  track[0][t]*=gate;
  track[1][t]=sum[1][t]/weight[t]*gate*(1-0.6*closed[t]);
  track[2][t]=sum[2][t]/weight[t]*gate*(1-0.35*closed[t]);
  if(tongueTrack){
   const scale=gate*(1-closed[t])/tongueWeight[t];
   for(const channel of tongueTrack)channel[t]*=scale;
  }
 }
 const beats=stressBeats(spans,au);
 // Lips prepare a sound slightly before it is heard.
 const lead=aligned?0.015:0.035;
 // [nod, turn, tilt, brow] around each stressed syllable, about -1..1.
 const gesture=sec=>{
  const out=[0,0,0,0];
  for(const b of beats){
   const u=sec-b.time;
   if(u<-0.3||u>0.75)continue;
   const s=b.size*ease((u+0.26)/0.26)*(1-ease(u/0.68));
   out[0]+=s;out[1]+=s*b.turn;out[2]+=s*b.tilt;if(b.brow)out[3]+=s;
  }
  return out;
 };
 const sample=(channels,sec)=>{
  const f=(sec+lead)/HOP-0.5,i=Math.floor(f);
  if(sec<-0.05||i>=T)return null;
  const a=clamp(i,0,T-1),b=clamp(i+1,0,T-1),u=clamp(f-i);
  // Some voices start on the very first sample. Use the player's
  // pre-roll instead of jumping straight from rest to an open vowel.
  const onset=aligned&&sec<0?ease((sec+0.05)/0.05):1;
  return channels.map(v=>onset*(v[a]+(v[b]-v[a])*u));
 };
 const tongue=sec=>{
  const drive=tongueTrack&&sample(tongueTrack,sec);
  return drive?.some(x=>Math.abs(x)>0.001)?drive:null;
 };
 return {spans,beats,gesture,tongue,peak:Math.pow(10,au.peakDb/20),motion:sec=>sample(track,sec)||[0,0,0]};
}

// How large an avatar speaks: 1 as the voice has it, 2 about twice as open, 0.5 half.
// Shut lips stay shut and a wide open mouth does not run into its limit. The width and
// the rounding of the lips follow at half the rate.
function mouthSize(shape,size=1){
 if(!(size>0)||size===1)return shape;
 const grow=(v,k)=>1-(1-Math.min(1,Math.max(0,v)))**k,half=1+(size-1)/2;
 return [grow(shape[0],size),grow(shape[1],half),grow(shape[2],half)];
}

// Mix speech into the five expression sliders [jaw, smile, blink, purse, brow].
// talk (0..1) hands the mouth over from the sliders to the voice and back.
function applySpeech(v,[jaw,wide,round],emotion,talk=1){
 const mood=Math.max(v[1]*(1-talk*(0.5-0.5*jaw)),emotion?.[0]||0);
 v[0]=Math.min(1,v[0]*(1-talk)+jaw);
 v[1]=Math.min(1,Math.max(wide,mood*(1-0.7*round)+0.4*wide));
 v[3]=Math.min(1,v[3]*(1-talk)+round);
 v[4]=Math.max(v[4],emotion?.[1]||0);
 return v;
}

// Screen-relative studio directions. Eye axes use the gaze sliders' convention
// (positive Y looks up). Head pitch is positive downwards.
const POSE_PRESETS={
 '자세 초기화':{lookX:0,lookY:0,pYaw:0,pPitch:0,pRoll:0},
 '왼쪽 보기':{lookX:-100,lookY:0},
 '오른쪽 보기':{lookX:100,lookY:0},
 '위에 보기':{lookX:0,lookY:100},
 '아래 보기':{lookX:0,lookY:-100},
 '왼쪽으로 기울이기':{pRoll:-100},
 '오른쪽으로 기울이기':{pRoll:100},
 '고개 들기':{pPitch:-100},
 '고개 숙이기':{pPitch:100},
 '왼쪽으로 돌리기':{pYaw:-100},
 '오른쪽으로 돌리기':{pYaw:100}
};
const FACE_PRESETS=['무표정',...Object.keys(EMOTIONS).filter(k=>k!=='중립')];
const tagNames=new Map([...FACE_PRESETS,...Object.keys(POSE_PRESETS)].map(name=>[name.replaceAll(' ',''),name]));
tagNames.set('위보기','위에 보기');
tagNames.set('중립','무표정');

// Offsets count spoken characters, independent of whitespace folding, discarded
// punctuation-only chunks and OS/Pokka differences in sentence grouping.
const spokenChars=s=>s.match(/[\p{L}\p{N}]/gu)?.length||0;
function speechSection(text,group){
 const events=[];
 let clean='',last=0,count=0;
 for(const match of text.matchAll(/\{([^{}:\n]+):([^{}\n]*)\}/gu)){
  const name=tagNames.get(match[1].replace(/\s/g,''));
  if(!name)continue;
  const [raw,speed,...extra]=match[2].split(':').map(s=>s.trim());
  if(!/^\d{1,3}$/.test(raw)||Number(raw)>100)throw Error(name+' 강도는 0~100 사이의 정수로 입력하세요.');
  if(speed!==undefined&&(extra.length||!/^\d{1,3}$/.test(speed)||+speed<10||+speed>100)){
   throw Error(name+' 행동 속도는 10~100 사이의 정수로 입력하세요.');
  }
  const part=text.slice(last,match.index);
  clean+=part;count+=spokenChars(part);last=match.index+match[0].length;
  const event={name,power:Number(raw),offset:count};
  if(speed!==undefined)event.speed=Number(speed);
  events.push(event);
 }
 clean+=text.slice(last);
 let start=0,next=0;
 const lines=speechChunks(clean,group);
 if(!lines.length&&events.length)return [{line:'',cues:events}];
 return lines.map((line,i)=>{
  const end=start+spokenChars(line),cues=[];
  while(next<events.length&&(events[next].offset<end||i===lines.length-1)){
   const event=events[next++];
   cues.push({...event,offset:event.offset-start});
  }
  start=end;
  return {line,cues};
 });
}

// An explicit pause is a hard synthesis boundary, independent of punctuation.
// Put commands just before a pause on the silent clip, including leading cues.
function speechScript(text,group=true){
 const result=[];
 function append(section,pause){
  const chunks=speechSection(section,group);
  const last=chunks.at(-1);
  const end=last?spokenChars(last.line):0;
  const tail=last?last.cues.filter(c=>c.offset===end):[];
  if(last&&!last.line)chunks.pop();
  result.push(...chunks);
  // Give a final expression time to be seen, but don't delay a plain reset.
  if(!pause&&result.length&&tail.some(c=>c.power>0&&c.name!=='무표정'&&c.name!=='자세 초기화'))pause=1.2;
  if(!pause)return;
  if(last)last.cues.length-=tail.length;
  result.push({line:'',pause,cues:tail.map(c=>({...c,offset:0}))});
 }
 let start=0;
 for(const m of text.matchAll(/\{\s*쉼\s*(?::([^{}\n]*))?\}/gu)){
  const raw=m[1]?.trim()??'1';
  if(!/^\d+(?:\.\d+)?$/.test(raw)||+raw<0.1||+raw>60)throw Error('쉼은 0.1~60초 사이로 입력하세요.');
  append(text.slice(start,m.index),+raw);
  start=m.index+m[0].length;
 }
 append(text.slice(start),0);
 return result;
}

// Map a text boundary to the onset of the next voiced shape. Fall back to a
// proportional time if the audio was too short to align individual phonemes.
function timedCues({line,cues},spans,duration){
 if(!cues.length)return [];
 const chars=[...line.matchAll(/[\p{L}\p{N}]/gu)];
 const sounds=spans.filter(p=>p.key!=='_');
 const voiced=s=>textVisemes(s).filter(k=>k!=='_'&&k!==',').length;
 const aligned=sounds.length===voiced(line);
 let previous=0;
 return cues.map(({offset,...cue})=>{
  let time=0;
  if(offset>=chars.length)time=duration;
  else if(offset>0){
   const index=voiced(line.slice(0,chars[offset].index));
   time=aligned&&sounds[index]?sounds[index].start*HOP:duration*offset/chars.length;
  }
  previous=Math.max(previous,Math.min(duration,time));
  return {...cue,time:previous};
 });
}

return {EMOTIONS,GESTURES,spokenText,speechChunks,VISEMES,koreanVisemes,detectLatin,textVisemes,analyzeSpeech,alignVisemes,createLipSync,mouthSize,applySpeech,POSE_PRESETS,FACE_PRESETS,speechScript,timedCues};
})();
const module3=(()=>{

// Teeth, gums and tongue, shared by the desktop renderer and the PWA.
//
// /oral delivers the GNM mouth interior: accurate in shape, but with about sixty
// vertices per tooth and one flat colour per part. This module rounds it off once
// at load and derives what enamel, gums and tongue need to look wet and alive:
// where one tooth meets the next, and how far a point is from the biting edge.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const smooth=(e0,e1,x)=>{const t=clamp((x-e0)/(e1-e0),0,1);return t*t*(3-2*t)};

// One mesh with any number of values per vertex, all of them linear in position.
function rings(tri,count){
 const edges=new Map(),near=Array.from({length:count},()=>[]);
 for(let t=0;t<tri.length;t+=3)for(let k=0;k<3;k++){
  const a=tri[t+k],b=tri[t+(k+1)%3],c=tri[t+(k+2)%3],key=a<b?a*count+b:b*count+a;
  const e=edges.get(key);
  if(e)e.push(c);else{edges.set(key,[a,b,c]);near[a].push(b);near[b].push(a)}
 }
 const rim=Array.from({length:count},()=>[]);
 for(const [a,b,,d] of edges.values())if(d===undefined){rim[a].push(b);rim[b].push(a)}
 return {edges,near,rim};
}

function blend(values,size,near,rim,own,border){
 const out=new Float32Array(values.length);
 for(let v=0;v<near.length;v++){
  const edge=rim[v].length===2,list=edge?rim[v]:rim[v].length?[]:near[v];
  const w=list.length?(edge?border:own(list.length)):1;
  for(let k=0;k<size;k++){
   let s=0;
   for(const u of list)s+=values[u*size+k];
   out[v*size+k]=w*values[v*size+k]+(list.length?(1-w)/list.length*s:0);
  }
 }
 return out;
}

// Loop subdivision. Smoothing pulls a crown inward, so the control points are
// first pushed out by the same amount and the tooth keeps its size.
function subdivide({tri,size,values},keep=3){
 const count=values.length/size,{edges,near,rim}=rings(tri,count);
 const beta=n=>n===3?3/16:3/(8*n),limit=n=>1-n/(n+3/(8*beta(n)));
 const src=values.slice();
 for(let pass=0;pass<2;pass++){
  const flat=blend(src,size,near,rim,limit,2/3);
  for(let v=0;v<count;v++)for(let k=0;k<keep;k++)src[v*size+k]+=values[v*size+k]-flat[v*size+k];
 }
 const even=blend(src,size,near,rim,n=>1-n*beta(n),3/4);
 const out=new Float32Array((count+edges.size)*size);
 out.set(even);
 const id=new Map();let next=count;
 for(const [key,[a,b,c,d]] of edges){
  id.set(key,next);
  for(let k=0;k<size;k++){
   const ends=src[a*size+k]+src[b*size+k];
   out[next*size+k]=d===undefined?ends/2:0.375*ends+0.125*(src[c*size+k]+src[d*size+k]);
  }
  next++;
 }
 const mid=(a,b)=>id.get(a<b?a*count+b:b*count+a),fine=new Uint32Array(tri.length*4);
 for(let t=0,o=0;t<tri.length;t+=3){
  const [a,b,c]=[tri[t],tri[t+1],tri[t+2]],ab=mid(a,b),bc=mid(b,c),ca=mid(c,a);
  for(const v of [a,ab,ca,b,bc,ab,c,ca,bc,ab,bc,ca])fine[o++]=v;
 }
 return {tri:fine,size,values:out};
}

function normals(values,size,tri,out=new Float32Array(values.length/size*3)){
 out.fill(0);
 for(let t=0;t<tri.length;t+=3){
  const a=tri[t]*size,b=tri[t+1]*size,c=tri[t+2]*size;
  const ux=values[b]-values[a],uy=values[b+1]-values[a+1],uz=values[b+2]-values[a+2];
  const vx=values[c]-values[a],vy=values[c+1]-values[a+1],vz=values[c+2]-values[a+2];
  const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;
  for(let k=0;k<3;k++){const o=tri[t+k]*3;out[o]+=x;out[o+1]+=y;out[o+2]+=z}
 }
 for(let i=0;i<out.length;i+=3){const l=Math.hypot(out[i],out[i+1],out[i+2])||1;out[i]/=l;out[i+1]/=l;out[i+2]/=l}
 return out;
}

// How deep a vertex lies in a groove: 0 on open enamel, 1 between two teeth.
function grooves(values,size,tri){
 const count=values.length/size,{near}=rings(tri,count),n=normals(values,size,tri);
 let depth=new Float32Array(count);
 for(let v=0;v<count;v++){
  let s=0,len=0;
  for(const u of near[v]){
   const d=[0,1,2].map(k=>values[u*size+k]-values[v*size+k]);
   s+=d[0]*n[v*3]+d[1]*n[v*3+1]+d[2]*n[v*3+2];len+=Math.hypot(...d);
  }
  depth[v]=len?clamp(2.2*s/len,0,1):0;
 }
 return depth;
}

// Cheeks and throat are left to the dark plane behind the mouth. The mesh wall
// is cut through the front teeth and showed as black flecks beside them.
const BACK=20;
const partOf=c=>c[0]>0.85?0:c[0]>0.7?1:c[0]>0.5?2:3; // teeth, tongue, gums, wall

function refineOral(data,{teeth=2,tongue=1}={}){
 const pcaSize=data.pca&&data.tongue?.length?data.pca.length/data.tongue.length:0;
 const slot=new Map((pcaSize?data.tongue:[]).map((v,i)=>[v,i]));
 const build=(want,levels,extra)=>{
  const size=11+extra,map=new Map(),tri=[];
  for(let t=0;t<data.tri.length;t+=3){
   const f=[data.tri[t],data.tri[t+1],data.tri[t+2]];
   if(!f.every(v=>want(partOf(data.rgb[v])))||f.every(v=>data.v[v][2]<BACK))continue;
   for(const v of f){if(!map.has(v))map.set(v,map.size);tri.push(map.get(v))}
  }
  // x y z, jaw x y z, teeth, tongue, gums, groove, lower arch
  let mesh={tri:new Uint32Array(tri),size,values:new Float32Array(map.size*size)};
  for(const [v,i] of map){
   const at=mesh.values.subarray(i*size,(i+1)*size),j=data.jaw[v],lower=Math.hypot(...j)>=1.1;
   at.set([data.v[v][0],data.v[v][1]+49,data.v[v][2]]);
   if(lower)at.set(j,3);
   const part=partOf(data.rgb[v]);
   if(part<3)at[6+part]=1;
   at[10]=lower?1:0;
   for(let k=0;k<extra;k++)at[11+k]=data.pca[Math.floor(k/3)*data.tongue.length*3+slot.get(v)*3+k%3];
  }
  if(!map.size)return mesh;
  grooves(mesh.values,size,mesh.tri).forEach((g,i)=>{mesh.values[i*size+9]=g});
  for(let l=0;l<levels;l++)mesh=subdivide(mesh);
  return mesh;
 };
 const hard=build(p=>p===0||p===2,teeth,0),soft=build(p=>p===1,tongue,pcaSize);
 const nh=hard.values.length/hard.size,ns=soft.values.length/soft.size,n=nh+ns;
 const out={count:n,tongueStart:nh,tongueCount:ns,position:new Float32Array(n*3),jaw:new Float32Array(n*3),
  part:new Float32Array(n*3),form:new Float32Array(n*3),normal:new Float32Array(n*3),
  tri:new Uint32Array(hard.tri.length+soft.tri.length),tongueTri:soft.tri,pca:null,pcaCount:pcaSize/3};
 for(const [m,at] of [[hard,0],[soft,nh]])for(let i=0;i<m.values.length/m.size;i++){
  const r=m.values.subarray(i*m.size,(i+1)*m.size),o=(at+i)*3;
  out.position.set(r.subarray(0,3),o);out.jaw.set(r.subarray(3,6),o);out.part.set(r.subarray(6,9),o);
  out.form[o]=clamp(r[9],0,1);out.form[o+1]=0.5;out.form[o+2]=r[10];
 }
 out.normal.set(normals(hard.values,hard.size,hard.tri));
 out.normal.set(normals(soft.values,soft.size,soft.tri),nh*3);
 out.tri.set(hard.tri);
 for(let i=0;i<soft.tri.length;i++)out.tri[hard.tri.length+i]=soft.tri[i]+nh;
 if(pcaSize){
  out.pca=new Float32Array(ns*pcaSize);
  for(let i=0;i<ns;i++)for(let k=0;k<pcaSize;k++)out.pca[k*ns+i]=soft.values[i*soft.size+11+k];
 }
 bitingEdge(out,nh);
 return out;
}

// form.y runs from 0 at the biting edge to 1 at the gums, along the whole arch.
function bitingEdge(out,nh){
 const BINS=72,along=i=>clamp((Math.atan2(out.position[i*3],out.position[i*3+2]-20)/2.2+0.5)*(BINS-1),0,BINS-1);
 for(const lower of [0,1]){
  const s=lower?-1:1,edge=new Float32Array(BINS).fill(Infinity);
  const mine=i=>out.part[i*3]>0.8&&Math.round(out.form[i*3+2])===lower;
  for(let i=0;i<nh;i++)if(mine(i)){const b=Math.round(along(i));edge[b]=Math.min(edge[b],s*out.position[i*3+1])}
  const seen=[...edge].filter(Number.isFinite);
  if(!seen.length)continue;
  const fill=seen.sort((a,b)=>a-b)[seen.length>>1];
  const line=edge.map((v,b)=>{
   let m=0,w=0;
   for(let k=-2;k<=2;k++){const e=edge[clamp(b+k,0,BINS-1)];if(Number.isFinite(e)){m+=e;w++}}
   return w?m/w:fill;
  });
  for(let i=0;i<nh;i++)if(Math.round(out.form[i*3+2])===lower){
   const f=along(i),b=Math.min(BINS-2,Math.floor(f)),e=line[b]+(line[b+1]-line[b])*(f-b);
   // Subdivision rounds a crown into a pebble. Real front teeth end in a nearly
   // straight edge with small corners: what lies just above it moves down to it.
   // No mouth is its own mirror image: a slow wave along the arch leaves every
   // tooth a little longer, shorter or more slanted than its twin.
   const X=out.position[i*3];
   out.position[i*3+1]+=s*out.part[i*3]*(0.17*Math.sin(X*0.37+1.1)+0.11*Math.sin(X*0.83+lower*2.0));
   let d=s*out.position[i*3+1]-e;
   if(d>0&&d<9){const t=out.part[i*3];d-=0.72*t*d*Math.exp(-d/1.15);out.position[i*3+1]=s*(d+e)}
   out.form[i*3+1]=clamp(d/8.5,0,1);
  }
 }
}

// Teeth, tongue and mouth backing share the portrait camera and skull.
const mouthPoseShader=`
 uniform mat3 uPoseMat;
 uniform vec3 uHeadPivot,uPoseShift;
 uniform vec4 uOralLens;
 vec3 poseMouth(vec3 p){
  if(uFlatProj<0.5)return uHeadPivot+uPoseShift+uPoseMat*(p-uHeadPivot);
  vec2 centre=uOralLens.yz;
  float d=uOralLens.x;
  p.xy=centre+(p.xy-centre)*(d-(p.z-uOralLens.w))/d;
  p=uHeadPivot+uPoseShift+uPoseMat*(p-uHeadPivot);
  p.xy=centre+(p.xy-centre)*d/max(60.0,d-(p.z-uOralLens.w));
  return p;
 }
`;
const vertexShader=`
 attribute vec3 aJaw,aPart,aForm;
 uniform float open,uFlatProj,uLower;
${mouthPoseShader}
 varying vec3 vPart,vForm,vPos,vNormal,vView;
 void main(){
  vPart=aPart;vForm=aForm;
  // Behind a photographed mouth the lower arch rides a little higher than the
  // chin and the tongue lower, so both show over the lip in a wide mouth, as in
  // a real one. The bare model has lips that fit it already.
  vPos=position+aJaw*open;
  vPos.y-=uFlatProj*aPart.y*3.2*smoothstep(0.10,0.70,open);
  vPos.y+=uFlatProj*(1.0-aPart.y)*aForm.z*3.0*smoothstep(0.10,0.55,open)*smoothstep(40.0,52.0,position.z)*(1.0-0.7*smoothstep(7.0,13.0,abs(position.x)));
  vPos.y+=uLower*(1.0-aPart.y)*aForm.z;
  vNormal=uPoseMat*normalize(normalMatrixOf(modelMatrix)*normal);
  vec4 world=modelMatrix*vec4(vPos,1.0);
  world.xyz=poseMouth(world.xyz);
  vView=cameraPosition-world.xyz;
  if(uFlatProj>0.5){
   float camZ=max(cameraPosition.z,100.0),z=clamp(world.z,-80.0,120.0),s=(camZ-z)/camZ;
   world.x=cameraPosition.x+(world.x-cameraPosition.x)*s;
   world.y=cameraPosition.y+(world.y-cameraPosition.y)*s;
   world.z=z;
  }
  gl_Position=projectionMatrix*viewMatrix*world;
 }`.replace('attribute','mat3 normalMatrixOf(mat4 m){return mat3(m);}\n attribute');

// Reference for the look, all in linear light.
// Enamel and gums: spectrophotometer studies (Korean upper central incisors about
// L*75, canines three points darker and redder; attached gums about L*50 a*24).
// Balance: measured on close-up photographs of open mouths, relative to the skin
// next to them. Upper central incisors 1.0-1.6, lateral 0.6 of that, canines 0.5,
// molars 0.2, lower incisors 0.5; the space behind the teeth only 0.02-0.04, and
// wine red, not black.
const TOOTH_TO_SKIN=1.75;
// Shade, depth and the lip above take about a third away again, so what the light
// aims at lies above what is seen. A bright, softly lit portrait shows its teeth
// a little whiter than a spectrometer does.
const TOOTH_MAX=1.12;
const ENAMEL=[0.585,0.511,0.402];

const fragmentShader=`
 uniform float open,uSmile,uFlatProj,uWhite;
 uniform vec3 uLight;
 varying vec3 vPart,vForm,vPos,vNormal,vView;
 float hash(vec3 p){p=fract(p*0.3183+vec3(0.71,0.113,0.419));p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
 float noise(vec3 p){
  vec3 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
   mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
 }
 vec3 bump(vec3 n,vec3 p,float size,float amount){
  float e=0.35/size,c=noise(p*size);
  return normalize(n-amount*(vec3(noise((p+vec3(e,0,0))*size),noise((p+vec3(0,e,0))*size),noise((p+vec3(0,0,e))*size))-c));
 }
 void main(){
  vec2 at=vec2(vPos.x/(24.5+3.0*uSmile),(vPos.y+open*10.0)/(8.6+open*19.0+7.0*uSmile));
  float r2=dot(at,at);
  if(r2>1.0||vPos.z<${(BACK+4).toFixed(1)})discard;
  float teeth=smoothstep(0.42,0.58,vPart.x),tongue=smoothstep(0.4,0.6,vPart.y),gum=(1.0-teeth)*(1.0-tongue);
  float lower=vForm.z,groove=vForm.x,rise=vForm.y,side=abs(vPos.x);
  vec3 V=normalize(vView),N=normalize(vNormal);
  if(dot(N,V)<0.0)N=-N;
  float rim=dot(N,V); // the outline of a crown is soft, not cut out
  // Detail lives on the surface, so it moves with the jaw instead of swimming.
  vec3 q=vPos+vec3(0.0,open*14.0*lower,0.0);
  float papilla=noise(q*vec3(3.4,3.4,2.8));
  vec3 wet=bump(N,q,1.5,0.42*tongue+0.16*gum+0.03);
  vec3 tooth=bump(N,q*vec3(1.0,0.35,1.0),1.0,0.10); // shallow upright lobes
  N=normalize(mix(bump(N,q,3.2,0.22*tongue+0.10*gum),tooth,teeth));

  vec3 L=normalize(vec3(-0.30,0.46,0.84)),H=normalize(L+V);
  float wrap=clamp((dot(N,L)+0.35)/1.35,0.0,1.0),facing=clamp(dot(N,V),0.0,1.0);

  // Enamel: yellower and darker towards the gums; at the biting edge it turns
  // see-through, cooler, and the dark of the mouth shines in.
  vec3 enamel=vec3(${ENAMEL.map(v=>v.toFixed(3)).join()});
  enamel*=mix(vec3(1.0),vec3(0.90,0.80,0.64),smoothstep(0.10,1.25,rise));
  enamel*=mix(vec3(1.0),vec3(0.86,0.90,0.95),0.8*smoothstep(0.13,0.02,rise));
  // Between the dentine lobes and the very edge lies clear enamel: greyer, with
  // fingers reaching up, closed off by a fine opaque rim.
  float fingers=0.10+0.05*noise(vec3(q.x*1.7,3.0,lower*4.0));
  float clear_=smoothstep(0.015,0.05,rise)*(1.0-smoothstep(0.6*fingers,1.5*fingers,rise))*smoothstep(10.0,7.0,side);
  enamel=mix(enamel,enamel*vec3(0.80,0.83,0.87),0.75*clear_);
  // No two teeth share a shade, and none is even: upright bands of denser and
  // clearer enamel, faint growth lines across, a milky fleck here and there.
  enamel*=mix(vec3(0.955,0.935,0.90),vec3(1.03,1.03,1.04),noise(vec3(q.x*0.21+2.0,lower*9.0,3.0)));
  enamel*=0.955+0.09*noise(vec3(q.x*1.15,q.y*0.16,lower*5.0));
  enamel*=0.985+0.03*noise(vec3(q.x*0.5,q.y*3.2,8.0));
  enamel=mix(enamel,enamel*1.10+0.02,smoothstep(0.66,0.86,noise(q*vec3(0.55,0.45,0.5)+11.0))*0.7);
  enamel*=mix(vec3(1.0),vec3(0.95,0.89,0.80),smoothstep(9.0,15.0,side));
  enamel*=mix(vec3(1.0),vec3(0.52,0.33,0.25),smoothstep(0.10,0.75,groove));
  // Whiter teeth are also less yellow.
  enamel*=uWhite*mix(vec3(1.0),vec3(0.96,1.0,1.10),clamp((uWhite-1.0)/0.35,-1.0,1.0));
  vec3 gums=mix(vec3(0.300,0.105,0.092),vec3(0.360,0.150,0.128),noise(q*1.1));
  vec3 flesh=vec3(0.420,0.128,0.128)*(0.84+0.30*papilla)*(0.94+0.12*noise(q*0.35+7.0));
  // The furrow along the middle of the tongue fades out towards the tip.
  flesh*=1.0-0.26*exp(-pow((vPos.x+0.5*sin(vPos.z*0.21))/1.2,2.0))*smoothstep(54.0,42.0,vPos.z);
  vec3 albedo=enamel*teeth+gums*gum+flesh*tongue;

  // Light only enters between the lips: it fades with depth, towards the corners
  // and under the upper lip.
  float lip=4.75-0.5*open+uSmile*(2.6+0.012*side*side);
  float across=mix(1.0,0.74,smoothstep(3.5,8.5,side))*mix(1.0,0.70,smoothstep(8.5,14.5,side))*mix(1.0,0.30,smoothstep(14.5,21.0,side));
  float depth=mix(smoothstep(24.0,57.0,vPos.z),pow(smoothstep(24.0,52.0,vPos.z),1.25),tongue);
  float light=(0.04+0.96*depth)*across
   *(1.0-0.50*smoothstep(0.60,1.0,r2))
   *(1.0-0.22*smoothstep(-3.4,0.6,vPos.y-lip))
   *mix(1.0,mix(0.60,0.34,smoothstep(0.05,0.8,rise)),lower*teeth)
   *(1.0-0.45*tongue*smoothstep(-5.0-9.0*open,1.0-5.0*open,vPos.y));
  // What shade there is, is filled by light off red tissue, never grey.
  vec3 filled=pow(vec3(clamp(light,0.0,1.0)),vec3(0.86,1.14,1.12));
  // Light scatters inside enamel and tissue, which softens the shaded side.
  vec3 lit=albedo*filled*mix(0.34+0.72*wrap,0.52+0.52*wrap,teeth);
  lit*=mix(1.0,0.76+0.24*facing,teeth);

  // Saliva. On a crown it draws the light into an upright streak, on the tongue
  // it breaks up into small glints.
  vec3 upright=normalize(vec3(N.x,0.22*N.y,N.z)),Hu=normalize(vec3(H.x,0.10*H.y,H.z));
  float nh=max(dot(wet,H),0.0),fres=0.04+0.96*pow(1.0-facing,5.0);
  float streak=pow(max(dot(upright,Hu),0.0),420.0)*smoothstep(0.06,0.22,rise)*smoothstep(1.0,0.55,rise);
  float gloss=teeth*(0.13*streak+0.10*pow(nh,160.0)+0.035*pow(nh,18.0)+0.06*fres)
   +tongue*(0.70*pow(nh,45.0)*smoothstep(0.45,0.72,papilla)+0.045*pow(nh,9.0))
   +gum*(0.18*pow(nh,80.0)+0.02*pow(nh,10.0));
  lit+=vec3(1.0,0.98,0.94)*gloss*light;

  // Far back everything dissolves into the dark of the throat.
  float back=smoothstep(24.0,34.0,vPos.z),near=mix(back,1.0,max(tongue,lower));
  lit*=near*(1.0-smoothstep(0.70,1.0,r2));
  // The outline of a crown turns away into shade; drawn as shade and not as
  // transparency, or the neighbour behind it goes missing in dark specks.
  lit*=mix(1.0,0.50+0.50*smoothstep(0.0,0.30,rim),teeth);
  lit*=uLight;
  // Highlights ease towards white like film instead of clipping flat.
  float peak=max(lit.r,max(lit.g,lit.b));
  if(peak>0.72)lit*=(0.72+0.26*(1.0-exp(-(peak-0.72)/0.26)))/peak;
  lit=max(lit,vec3(0.011,0.0011,0.0017)*uLight.r);
  gl_FragColor=vec4(lit,(1.0-smoothstep(0.93,1.0,r2))*smoothstep(0.03,0.09,open)*mix(mix(1.0,smoothstep(36.0,47.0,vPos.z),lower),smoothstep(25.0,40.0,vPos.z),tongue));
  // The bare model is drawn without blending.
  gl_FragColor.a=mix(1.0,gl_FragColor.a,uFlatProj);
  #include <colorspace_fragment>
 }`;

const luma=c=>0.2126*c[0]+0.7152*c[1]+0.0722*c[2];

// How strongly, and in which tint, the photograph is lit. The skin tells: scaled
// so that the front teeth keep their natural brightness next to this skin. Skin
// is no grey card, so its hue only counts by half.
function mouthLight(skin){
 if(!skin)return [1.45,1.45,1.45];
 const usual=[0.503,0.319,0.227],y=Math.max(0.02,luma(skin));
 const tint=skin.map((v,k)=>Math.sqrt(clamp(v/y/(usual[k]/luma(usual)),0.5,2)));
 const seen=ENAMEL.map((v,k)=>v*tint[k]),want=Math.min(TOOTH_MAX,TOOTH_TO_SKIN*y);
 return tint.map(v=>v*want/luma(seen));
}

// The mouth interior as one object. Jaw motion happens on the graphics card; only
// the tongue is touched here, and only while something bends it.
function buildOral(T,data,motionUniforms,options){
 const m=refineOral(data,options),g=new T.BufferGeometry();
 g.setIndex(new T.BufferAttribute(m.tri,1));
 for(const [name,values] of [['position',m.position.slice()],['normal',m.normal],['aJaw',m.jaw],['aPart',m.part],['aForm',m.form]])
  g.setAttribute(name,new T.BufferAttribute(values,3));
 const material=new T.ShaderMaterial({side:T.DoubleSide,vertexShader,fragmentShader,
  uniforms:{open:{value:0},uSmile:{value:0},uLower:{value:0},uWhite:{value:1},uLight:{value:new T.Vector3(...mouthLight(null))},uFlatProj:{value:0},...motionUniforms}});
 const mesh=new T.Mesh(g,material);
 mesh.frustumCulled=false;mesh.renderOrder=2;
 let last='';
 return {mesh,refined:m,
  // skin: linear RGB of the lit face in the photograph, or null.
  setSkin(skin){const l=mouthLight(skin);material.uniforms.uLight.value.set(...l);return l},
  // What tuneOral says beyond the pose of the whole mouth.
  setTeeth(pose){material.uniforms.uLower.value=pose?.lower||0;material.uniforms.uWhite.value=pose?.bright??1},
  // drive: weights of the tongue shapes, when the model has them.
  setJaw(j,smile=0,drive=null){
   material.uniforms.open.value=j;material.uniforms.uSmile.value=smile;
   const key=drive?j.toFixed(4)+drive.map(v=>v.toFixed(3)).join():'';
   if(key===last)return;
   last=key;
   const at=m.tongueStart*3,p=g.attributes.position.array,rest=m.position,n=m.tongueCount;
   for(let i=0;i<n*3;i++)p[at+i]=rest[at+i];
   if(drive&&m.pca){
    let strength=0;
    for(let c=0;c<Math.min(m.pcaCount,drive.length);c++){
     if(!drive[c])continue;
     strength=Math.max(strength,Math.abs(drive[c]));
     for(let k=0;k<3;k++)for(let i=0;i<n;i++)p[at+i*3+k]+=drive[c]*m.pca[(c*3+k)*n+i];
    }
    // Ease in the dental clearance too. Clamping a near-zero drive
    // at full strength would pop the resting tip up between sounds.
    const contact=smooth(0,0.28,strength);
    for(let i=0;i<n;i++){
     const o=at+i*3,down=m.jaw[o+1]*j,tip=smooth(40,56,p[o+2]+m.jaw[o+2]*j),y=p[o+1]+down;
     p[o+1]+=contact*tip*(clamp(y,-22*j+0.4,-0.5)-y);
    }
   }
   normals(p.subarray(at),3,m.tongueTri,g.attributes.normal.array.subarray(at));
   // The subdivided dental arches occupy most of both buffers and stay fixed.
   for(const attr of [g.attributes.position,g.attributes.normal]){
    attr.clearUpdateRanges?.();
    attr.addUpdateRange?.(at,n*3);
    attr.needsUpdate=true;
   }
  }
 };
}

return {subdivide,refineOral,mouthPoseShader,TOOTH_TO_SKIN,TOOTH_MAX,ENAMEL,mouthLight,buildOral};
})();
const module4=(()=>{
const {applySpeech,mouthSize}=module2;


// Cumulative orientations, Rz(roll) Ry(yaw) Rx(pitch). Keep the requested
// skull orientation exact even when the three controls are used together.
function orient(m,yaw,pitch,roll){
 const a=Math.cos(pitch),b=Math.sin(pitch),c=Math.cos(yaw),d=Math.sin(yaw),e=Math.cos(roll),f=Math.sin(roll);
 return m.set(c*e,e*d*b-f*a,e*d*a+f*b, f*c,f*d*b+e*a,f*d*a-e*b, -d,c*b,c*a);
}

// Where the neck turns: x, y and depth in head mm. The measured joint when there is
// one. Old GMR files retain the midpoint Y and clipped Z only. Other rigs use the
// neutral template.
function neckJoint(data){
 const p=data?.headPivot,joint=data?.neckJoint;
 const valid=Array.isArray(p)&&p.length>=3&&p.slice(0,3).every(Number.isFinite);
 const measured=Array.isArray(joint)&&joint.length===3&&joint.every(Number.isFinite);
 const [x,y,z]=measured?joint:valid&&data.fitMode==='gmr-v4'?[p[0],2*p[1]-23,p[2]-25]:[valid?p[0]:0,-47,-44];
 return [x,y,Math.max(-58,Math.min(-32,z))];
}

// ---------------------------------------------------------------------------
// The skeleton under the portrait, set by hand
//
// Offsets in mm from where the joints are found automatically, in the plane of the
// photograph (x right, y up); the third number is depth, towards the viewer. chin is
// the height from which the neck starts to give way. move: how far the shoulders go
// along with the head, 0 (as photographed) to 1.
// ---------------------------------------------------------------------------
const RIG={head:[30,35,25],neck:[40,60,25],left:[90,90],right:[90,90],chin:30};
// At full follow the skin below the jaw turns half as far as the skull,
// easing to zero at the collar. That is the default, 1. Less holds the neck still under
// a turning head, down to none at 0; at 2 the skin below the jaw turns as far as the head.
const NECK_FOLLOW=1,NECK_FOLLOW_MAX=2;
function clampRig(value){
 if(!value||typeof value!=='object')return null;
 const num=(v,m)=>typeof v==='number'&&Number.isFinite(v)?Math.round(Math.max(-m,Math.min(m,v))*10)/10:0,out={};
 for(const key of ['head','neck','left','right']){
  const v=RIG[key].map((m,i)=>num(value[key]?.[i],m)+0);
  if(v.some(Boolean))out[key]=v;
 }
 const chin=num(value.chin,RIG.chin),move=typeof value.move==='number'&&Number.isFinite(value.move)?Math.round(Math.max(0,Math.min(1,value.move))*100)/100:0;
 if(chin)out.chin=chin;
 if(move)out.move=move;
 if(typeof value.follow==='number'&&Number.isFinite(value.follow)){const f=Math.round(Math.max(0,Math.min(NECK_FOLLOW_MAX,value.follow))*100)/100;if(f!==NECK_FOLLOW)out.follow=f}
 return Object.keys(out).length?out:null;
}
// ---------------------------------------------------------------------------
// The outline of the face, drawn by hand
//
// Hair and shade can hide where the jaw ends and how high the skull is. Both lines are
// points in the picture (0-1, v up), from left to right as seen: jaw from ear to ear by
// way of the chin, top from temple to temple over the crown under the hair.
// ---------------------------------------------------------------------------
const OUTLINE={jaw:7,top:5};
function clampOutline(value){
 if(!value||typeof value!=='object')return null;
 const out={};
 for(const [key,n] of Object.entries(OUTLINE)){
  const line=value[key];
  if(Array.isArray(line)&&line.length===n&&line.every(p=>Array.isArray(p)&&p.length===2&&p.every(v=>typeof v==='number'&&v>=-0.5&&v<=1.5)))out[key]=line.map(p=>p.map(v=>Math.round(v*1e5)/1e5));
 }
 return Object.keys(out).length?out:null;
}
// A smooth line through the points.
function outlineCurve(points,per=16){
 const out=[],n=points.length,at=i=>i<0?points[0].map((v,k)=>2*v-points[1][k]):i>=n?points[n-1].map((v,k)=>2*v-points[n-2][k]):points[i];
 const gap=(p,q)=>Math.max(1e-6,Math.sqrt(Math.hypot(p[0]-q[0],p[1]-q[1])));
 for(let i=0;i<n-1;i++){
  // Centripetal: no loops where two points lie close together.
  const [a,b,c,d]=[at(i-1),at(i),at(i+1),at(i+2)],t1=gap(a,b),t2=t1+gap(b,c),t3=t2+gap(c,d);
  for(let s=0;s<per;s++){
   const t=t1+(t2-t1)*s/per,mix=(p,q,u,v)=>p.map((x,k)=>(x*(v-t)+q[k]*(t-u))/(v-u));
   const p1=mix(a,b,0,t1),p2=mix(b,c,t1,t2),p3=mix(c,d,t2,t3);
   out.push(mix(mix(p1,p2,0,t2),mix(p2,p3,t1,t3),t1,t2));
  }
 }
 out.push(points[n-1].slice());
 return out;
}
// How far such a line lies from a point, by the angle from straight down (-1 down, 1 up).
// 0 where it does not reach.
function outlineRadius(curve,centre,angles,way=-1){
 const polar=curve.map(([x,y])=>[Math.atan2(x-centre[0],way*(y-centre[1])),Math.hypot(x-centre[0],y-centre[1])]);
 return Float32Array.from(angles,a=>{
  let r=0;
  for(let i=1;i<polar.length;i++){
   const [p,q]=[polar[i-1],polar[i]];
   if(Math.abs(p[0]-q[0])>2||(a-p[0])*(a-q[0])>0)continue;
   const t=Math.abs(q[0]-p[0])<1e-9?0:(a-p[0])/(q[0]-p[0]);
   r=Math.max(r,p[1]+(q[1]-p[1])*t);
  }
  return r;
 });
}
const onPlane=(map,[u,v])=>map.slice(0,2).map(m=>m[0]*u+m[1]*v+m[2]);
const onPicture=(map,[x,y])=>{const [[a,b,c],[d,e,f]]=map,det=a*e-b*d;return [((x-c)*e-(y-f)*b)/det,((y-f)*a-(x-c)*d)/det]};
// The outline of the fitted head about a point: how far its outermost vertex lies.
function meshRim(pos,neck,centre,angles,way,deep){
 const out=new Float32Array(angles.length),step=Math.abs(angles[1]-angles[0]);
 for(let i=0,v=0;i<pos.length;i+=3,v++){
  if(neck[v]>0.3||pos[i+2]<deep)continue;
  const x=pos[i]-centre[0],y=pos[i+1]-centre[1],a=Math.atan2(x,way*y),r=Math.hypot(x,y),b=Math.round((a-angles[0])/step);
  for(let k=Math.max(0,b-2);k<=Math.min(angles.length-1,b+2);k++)out[k]=Math.max(out[k],r);
 }
 return out;
}
const CROWN=1.25,CROWN_N=81,crownAngles=Float32Array.from({length:CROWN_N},(_,i)=>CROWN*(2*i/(CROWN_N-1)-1));
const browPoint=(features,map)=>{const e=features.eyes,[a,b]=[onPlane(map,[e[0],e[1]]),onPlane(map,[e[2],e[3]])];return [(a[0]+b[0])/2,(a[1]+b[1])/2+12]};
// Brings the skull of the fitted head to the line drawn over the crown. The face stays.
function fitCrown(pos,neck,uv,map,features,top){
 if(!top||!features?.eyes)return false;
 const centre=browPoint(features,map),own=meshRim(pos,neck,centre,crownAngles,1,-1e9);
 const goal=outlineRadius(outlineCurve(top.map(p=>onPlane(map,p))),centre,crownAngles,1);
 const known=goal.reduce((n,v)=>n+(v>0),0);
 if(known<CROWN_N/3||own.some(r=>!r))return false;
 const share=gaussLine(goal.map((g,i)=>g?Math.max(0.7,Math.min(1.4,g/own[i]))-1:0),3);
 for(let i=0;i<pos.length;i+=3){
  const x=pos[i]-centre[0],y=pos[i+1]-centre[1],a=Math.atan2(x,y),r=Math.hypot(x,y),f=(a/CROWN+1)*0.5*(CROWN_N-1);
  if(y<0||f<0||f>CROWN_N-1)continue;
  const k=Math.min(CROWN_N-2,Math.floor(f)),t=f-k,rim=own[k]*(1-t)+own[k+1]*t;
  const w=(share[k]*(1-t)+share[k+1]*t)*smooth01(0.38,0.92,r/rim)*smooth01(4,34,y);
  pos[i]+=w*x;pos[i+1]+=w*y;
 }
 uvFromHead(pos,uv,map);
 return true;
}
// The points to begin with: the lines as they are now.
function outlinePoints({pos,neck,map,features,jaw,centre}){
 const angles=Float32Array.from({length:121},(_,i)=>2.1*(i/60-1)),rim=meshRim(pos,neck,centre,angles,-1,12);
 const at=a=>{const f=(1+a/JAW_SPAN)*0.5*(JAW_N-1),r=Math.abs(a)<=JAW_SPAN?jaw.radius[Math.round(f)]:jaw.radius[a<0?0:JAW_N-1]*Math.max(1,Math.min(1.3,rim[Math.round((a/2.1+1)*60)]/jaw.radius[a<0?0:JAW_N-1]));return onPicture(map,[centre[0]+Math.sin(a)*r,centre[1]-Math.cos(a)*r])};
 const eyes=browPoint(features,map),own=gaussLine(meshRim(pos,neck,eyes,crownAngles,1,-1e9),2);
 return {jaw:[-1.95,-1.3,-0.7,0,0.7,1.3,1.95].map(at),
  top:[-1.2,-0.62,0,0.62,1.2].map(a=>{const r=own[Math.round((a/CROWN+1)*0.5*(CROWN_N-1))];return onPicture(map,[eyes[0]+Math.sin(a)*r,eyes[1]+Math.cos(a)*r])})};
}

// Where the shoulders are: about a head's width out from the neck, a little below the
// outline of the body there. open(x,y): whether the photograph shows something. A
// picture cut off before the shoulder has the joint at its edge.
function shoulderJoints(open,x0,chinY,foot){
 return [-1,1].map(side=>{
  for(let reach=152;reach>=70;reach-=4){
   for(let y=chinY-4;y>foot+4;y-=2)if([0,-3,-6].every(d=>open(x0+side*reach,y+d)))return [x0+side*reach,Math.max(foot+2,y-16)];
  }
  return [x0+side*120,Math.max(foot+2,chinY-62)];
 });
}

// Three joints carry the head: low in the neck, under the skull and, for nods, just
// above that. GMR stored a raised midpoint and a forward-biased Z (see fitFromGMR).
// neckJoint undoes that bias within bounds since legacy files have already clipped
// the measurements.
function createHeadMotion(T){
 const poseMat=new T.Matrix3(),lower=new T.Matrix3(),turn=new T.Matrix3(),chest=new T.Matrix3();
 const pivot=new T.Vector3(),base=new T.Vector3(),axis=new T.Vector3(),nod=new T.Vector3();
 const shift=new T.Vector3(),lowShift=new T.Vector3(),tmp=new T.Vector3();
 // A second pose without yaw lets the skin twist around the neck without
 // cancelling a simultaneous nod, lean or motion of the shoulders.
 const lean=new T.Matrix3(),lowLean=new T.Matrix3(),leanShift=new T.Vector3(),lowLeanShift=new T.Vector3();
 const lens=new T.Vector4(1e6,0,0,0),bend=new T.Vector4(0,1,0,1),ends=new T.Vector4(-120,-130,120,-130),root=new T.Vector3(0,-90,-260);
 const goes=[new T.Vector3(),new T.Vector3()];
 const uniforms={uPoseMat:{value:poseMat},uHeadPivot:{value:pivot},uPoseShift:{value:shift},
  uNeckAngles:{value:new T.Vector3()},uLean:{value:lean},uLowLean:{value:lowLean},uLeanShift:{value:leanShift},uLowLeanShift:{value:lowLeanShift},
  uLowerPose:{value:lower},uNeckOffset:{value:lowShift},uOralLens:{value:lens},
  uBend:{value:bend},uShoulders:{value:ends},uRigRoot:{value:root},uNeckFollow:{value:NECK_FOLLOW},uShoulderL:{value:goes[0]},uShoulderR:{value:goes[1]}};
 let source=null,rig=null,last=[0,0,0];
 // Plane of the photograph <-> space, at a depth.
 const deep=z=>source?.photo?(lens.x-z+lens.w)/lens.x:1;
 const solid=(x,y,z,to)=>{const k=deep(z);return to.set(lens.y+(x-lens.y)*k,lens.z+(y-lens.z)*k,z)};
 const flat=p=>{const k=Math.max(0.08,deep(p.z));return [lens.y+(p.x-lens.y)/k,lens.z+(p.y-lens.z)/k]};
 // A joint moved by hand: across in the photograph, then in depth.
 const moved=(p,by)=>{if(by?.some(Boolean)){const [x,y]=flat(p);solid(x+by[0],y+by[1],p.z+by[2],p)}return p};
 function place(){
  const {data,photo,layer}=source,p=data.headPivot;
  const valid=Array.isArray(p)&&p.length>=3&&p.slice(0,3).every(Number.isFinite);
  const [x,y,depth]=neckJoint(data);
  if(photo){
   pivot.copy(photo.uLensPivot.value);
   lens.copy(photo.uLens.value);
  }else{
   pivot.fromArray(valid?p:[0,-18,-25]);
   lens.set(1e6,0,0,0);
  }
  solid(x,Math.max(-60,Math.min(-32,y)),depth,axis);
  base.copy(axis);base.y-=43;base.z+=4;
  moved(axis,rig?.head);moved(base,rig?.neck);
  // The two may not pass each other.
  base.y=Math.min(base.y,axis.y-14);
  const chinY=Number.isFinite(layer?.chinY)?layer.chinY:axis.y-30,low=chinY-42,high=chinY-2;
  const from=low+(rig?.neck?.[1]||0),to=Math.max(from+14,high+(rig?.chin||0));
  bend.set(low,high,from,to);
  const [bx,by]=flat(base);
  root.set(bx,by,Number.isFinite(layer?.foot)?layer.foot:by-150);
  const auto=layer?.shoulders||[[bx-120,by-40],[bx+120,by-40]];
  ends.set(...[0,1].flatMap(i=>{
   const v=rig?.[i?'right':'left'],side=i?1:-1,q=[auto[i][0]+(v?.[0]||0),auto[i][1]+(v?.[1]||0)];
   return [side*Math.max(40,side*(q[0]-bx))+bx,q[1]];
  }));
  axis.sub(pivot);base.sub(pivot);
  nod.copy(axis);nod.y+=21;nod.z+=5;
 }
 // layer: what the portrait itself says, { chinY, foot, shoulders }.
 function bind(data,photo,layer=null){
  source={data,photo,layer};rig=clampRig(data.face?.rig);place();
 }
 function set(value){
  if(!source)return;
  rig=clampRig(value);place();update(...last);
 }
 function articulate(yaw,pitch,roll,f,skull,lower,shift,lowShift){
  // Animation weights for a small turn, nod and side bend, not clinical ROM.
  // A small accompanying bend below the skull cancels at the upper
  // joint. Pure yaw still leaves the eyes level, including on reversal.
  const coupling=0.025*yaw*Math.cos(pitch);
  // However far it goes along, the neck never leans further than the head.
  orient(lower,f*(0.26*yaw-0.10*roll),f*0.20*pitch,(f>1?0.40+0.30*f:0.70*f)*roll+f*coupling);
  orient(turn,yaw,0.20*pitch,0.85*roll+0.4*coupling);
  orient(skull,yaw,pitch,roll);
  // For a child joint J, add (Rparent - Rchild) J to the translation.
  // This keeps its centre attached to the parent as the neck bends.
  lowShift.copy(base).sub(tmp.copy(base).applyMatrix3(lower));
  shift.copy(lowShift).add(tmp.copy(axis).applyMatrix3(lower)).sub(tmp.copy(axis).applyMatrix3(turn))
   .add(tmp.copy(nod).applyMatrix3(turn)).sub(tmp.copy(nod).applyMatrix3(skull));
 }
 function update(yaw,pitch,roll){
  last=[yaw,pitch,roll];
  const f=rig?.follow??NECK_FOLLOW;
  uniforms.uNeckFollow.value=Math.min(1,f);
  uniforms.uNeckAngles.value.set(yaw*f,pitch*f,roll*f);
  articulate(yaw,pitch,roll,f,poseMat,lower,shift,lowShift);
  articulate(0,pitch,roll,f,lean,lowLean,leanShift,lowLeanShift);
  // The collarbones turn about the root of the neck and carry the shoulders.
  const move=rig?.move||0;
  orient(chest,0.35*move*yaw,0.10*move*pitch,move*(0.30*roll+0.12*yaw));
  goes.forEach((to,i)=>{
   solid(i?ends.z:ends.x,i?ends.w:ends.y,base.z+pivot.z+12,tmp).sub(pivot).sub(base);
   to.copy(tmp).applyMatrix3(chest).sub(tmp);
  });
 }
 // The skeleton in the plane of the photograph, as the head is held right now. side: seen
 // from the side instead, depth and height in mm; the chin is then a line front to back.
 function joints(eyeY=0,side=false){
  const see=p=>side?[p.z,p.y]:flat(p),at=(p,m,by)=>see(m?p.applyMatrix3(m).add(by).add(pivot):p.add(pivot)),[bx]=flat(base.clone().add(pivot));
  const skull=(x,y,z)=>at(solid(x,y,z,new T.Vector3()).sub(pivot),poseMat,shift),[ax]=flat(axis.clone().add(pivot));
  return {
   neck:at(base.clone()),head:at(axis.clone(),lower,lowShift),
   crown:skull(ax,eyeY+92,axis.z+pivot.z),chin:side?skull(bx,bend.w,78):skull(bx-46,bend.w,axis.z+pivot.z+50),chinEnd:side?skull(bx,bend.w,-20):skull(bx+46,bend.w,axis.z+pivot.z+50),
   left:see(new T.Vector3(...solid(ends.x,ends.y,-20,tmp).toArray()).add(goes[0])),
   right:see(new T.Vector3(...solid(ends.z,ends.w,-20,tmp).toArray()).add(goes[1]))
  };
 }
 return {uniforms,bind,update,poseMat,joints,rig:set};
}

// Quadratic skin weights for chest, lower neck and skull. Both endpoints
// are exact. Use the same field for normals, photo layers and the solid mesh.
const neckPoseShader=`
 uniform mat3 uPoseMat,uLowerPose;
 uniform vec3 uHeadPivot,uPoseShift,uNeckOffset;
 uniform vec4 uBend,uShoulders; // heights where the neck bends: found, wanted. ends of the collarbones
 uniform float uNeckFollow; // 0: the neck stays and gives way close to the head, 1: all of it bends
 uniform vec3 uRigRoot,uShoulderL,uShoulderR; // root of the neck, foot of the picture. where the ends go
 vec3 neckBlend(vec3 q,vec3 low,vec3 high,float w){
  float h=mix(smoothstep(0.30,1.0,w),w,uNeckFollow);
  return (1.0-w)*(1.0-w)*q+(1.0-(1.0-w)*(1.0-w)-h*h)*low+h*h*high;
 }
 vec3 bendNeck(vec3 p,float w,float point){
  vec3 q=p-point*uHeadPivot;
  return point*uHeadPivot+neckBlend(q,uLowerPose*q+point*uNeckOffset,uPoseMat*q+point*uPoseShift,w);
 }
 uniform mat3 uLean,uLowLean;
 uniform vec3 uLeanShift,uLowLeanShift;
 vec3 leanNeck(vec3 p,float w){
  vec3 q=p-uHeadPivot;
  return uHeadPivot+neckBlend(q,uLowLean*q+uLowLeanShift,uLean*q+uLeanShift,w);
 }
 // The weight found for a point, once the stretch that bends has been moved by hand.
 // The skull stays rigid.
 float rigWeight(vec2 xy,float w){
  if(uBend.xy==uBend.zw)return w;
  float by=smoothstep(uBend.z,uBend.w,xy.y)-smoothstep(uBend.x,uBend.y,xy.y);
  by*=0.42*(1.0-smoothstep(48.0,76.0,abs(xy.x-uRigRoot.x)))*(1.0-smoothstep(0.85,1.0,w));
  return clamp(w+by,0.0,1.0);
 }
 // How far the shoulders carry a point of the body. Beyond the joint everything goes
 // along with it, towards the foot of the picture nothing does.
 vec3 shoulderShift(vec2 xy,float w){
  bool left=xy.x<uRigRoot.x;
  vec2 end=left?uShoulders.xy:uShoulders.zw;
  float t=clamp((xy.x-uRigRoot.x)/(end.x-uRigRoot.x),0.0,1.0);
  float top=mix(uRigRoot.y,end.y,t)-6.0,foot=uRigRoot.z;
  // A picture that ends close below the shoulders leaves them little room.
  float hold=smoothstep(foot,foot+clamp(top-foot,60.0,110.0),xy.y);
  return (left?uShoulderL:uShoulderR)*t*hold*(1.0-w)*(1.0-w);
 }
`;

// Rasterize the fitted exterior, not just the triangles that can safely
// sample the photo. Vertex density varies strongly across the cheek and jaw.
function rasterFace(pos,indices,neck,field,stride,step){
 const mid=stride/2;
 for(let i=0;i<indices.length;i+=3){
  const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
  if(neck&&(neck[a/3]+neck[b/3]+neck[c/3])>1.05)continue;
  const ax=pos[a]/step+mid,ay=pos[a+1]/step+mid;
  const bx=pos[b]/step+mid,by=pos[b+1]/step+mid;
  const cx=pos[c]/step+mid,cy=pos[c+1]/step+mid;
  const area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
  if(!(area>1e-7))continue;
  const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),x1=Math.min(stride-1,Math.floor(Math.max(ax,bx,cx)));
  const y0=Math.max(0,Math.ceil(Math.min(ay,by,cy))),y1=Math.min(stride-1,Math.floor(Math.max(ay,by,cy)));
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
   const u=((x-ax)*(cy-ay)-(y-ay)*(cx-ax))/area;
   const v=((y-ay)*(bx-ax)-(x-ax)*(by-ay))/area;
   if(u<0||v<0||u+v>1)continue;
   const z=(1-u-v)*pos[a+2]+u*pos[b+2]+v*pos[c+2];
   const k=y*stride+x;
   if(z>-50&&z>field[k])field[k]=z;
  }
 }
}

// Limit the depth drop at the silhouette to 1.3 mm per lateral mm. The whole face is
// stretched towards the viewer afterwards (wholeDepth), up to twice as steep. At the
// maximum photo yaw this keeps adjacent samples from folding over each other.
// This envelope applies only to projected motion, never to the stored head.
function extendContour(front,stride,step){
 const field=front.slice(),cost=1.3*step,diagonal=cost*Math.SQRT2;
 for(const direction of [1,-1]){
  for(let row=1;row<stride-1;row++){
   const y=direction>0?row:stride-1-row;
   for(let col=1;col<stride-1;col++){
    const x=direction>0?col:stride-1-col,k=y*stride+x,prev=k-direction*stride;
    field[k]=Math.max(field[k],field[k-direction]-cost,field[prev]-cost,
      field[prev-1]-diagonal,field[prev+1]-diagonal);
   }
  }
 }
 return field;
}

// Both meshes sample one photograph. Build a continuous rotation surface in
// head space (mm) so holes in the fitted mesh expose the same moving pixels.
// Keep the original vertex Z for depth testing and expression geometry.
function portraitPose(head,back,headWeight,triangles,neck){
 const step=4, radius=5, stride=256, mid=stride/2;
 const front=new Float32Array(stride*stride).fill(-Infinity);
 const base=new Float32Array(front.length).fill(-Infinity);
 const follow=new Float32Array(front.length);
 function scatter(pos,field){
  for(let i=0;i<pos.length;i+=3){
   const x=Math.round(pos[i]/step)+mid,y=Math.round(pos[i+1]/step)+mid;
   if(x<0||x>=stride||y<0||y>=stride)continue;
   const k=y*stride+x;
   // One sample per cell prevents dense lip and eyelid vertices dominating.
   if(pos[i+2]>field[k]){
    field[k]=pos[i+2];
    if(field===base)follow[k]=headWeight[i/3];
   }
  }
 }
 if(triangles)rasterFace(head,triangles,neck,front,stride,step);
 else scatter(head,front);
 scatter(back,base);
 const envelope=triangles?extendContour(front,stride,step):null;
 function sample(pos){
  const result=new Float32Array(pos.length/3*2),cover=new Float32Array(pos.length/3);
  for(let i=0,j=0;i<pos.length;i+=3,j+=2){
   const x=pos[i]/step+mid,y=pos[i+1]/step+mid;
   let localZ=0,localW=0,faceZ=0,faceW=0,baseZ=0,baseW=0,motion=0,floorZ=0,total=0;
   for(let r=Math.max(0,Math.ceil(y-radius));r<=Math.min(stride-1,y+radius);r++){
    for(let c=Math.max(0,Math.ceil(x-radius));c<=Math.min(stride-1,x+radius);c++){
     const k=r*stride+c;
     const t=1-((x-c)**2+(y-r)**2)/(radius*radius);
     if(t<=0)continue;
     const w=t**4;
     if(envelope){floorZ+=envelope[k]*w;total+=w}
     if(front[k]!==-Infinity){
      faceZ+=front[k]*w;faceW+=w;
      const near=Math.max(0,1-(1-t)*4)**3;
      localZ+=near*front[k];localW+=near;
     }
     if(base[k]!==-Infinity){baseZ+=base[k]*w;baseW+=w;motion+=follow[k]*w}
    }
   }
   // A full kernel weighs pi*radius^2/5. Feather sparse coverage near
   // hair and jaw, while bridging small gaps under the nose and eyelids.
   const a=Math.min(1,faceW/12);
   const mix=a*a*(3-2*a);
   cover[i/3]=mix;
   const z=baseW?baseZ/baseW:pos[i+2];
   const weight=baseW?motion/baseW:pos===back?headWeight[i/3]:1;
   result[j]=faceW?z+(faceZ/faceW-z)*mix:z;
   if(total>0){
    result[j]=Math.max(result[j],floorZ/total);
    // Recover foreshortening at the nose and brow, inside the well-sampled
    // face only. The broad field continues to guard the silhouette.
    const inner=smooth01(46,22,Math.abs(pos[i]))*smooth01(-56,-28,pos[i+1])*smooth01(57,28,pos[i+1]);
    if(localW>2)result[j]+=inner*mix*Math.max(-2,Math.min(3,localZ/localW-result[j]));
   }
   result[j+1]=weight+(1-weight)*mix;
  }
  return {result,cover};
 }
 const h=sample(head),b=sample(back);
 return {head:h.result,back:b.result,cover:b.cover};
}

// The model's head is bald, and the photograph is laid over it. Hair stands two or three
// centimetres higher: without a depth of its own that part became a board leaning back from
// the hairline, plainly in sight even with the chin up. It is a dome, too: the skull drawn
// out from the hairline to the outline of the hair, so that it turns away towards the crown.
// at(x,y): how much of the figure covers a point (head mm), below 0 outside the picture. Changes the depths in pose and
// returns how much of each point was set here.
function hairDome(pos,pose,head,tri,neck,at){
 const step=2,N=200,mid=N/2,skull=new Float32Array(N*N).fill(-Infinity),share=new Float32Array(pos.length/3);
 rasterFace(head,tri,neck,skull,N,step);
 const get=(x,y)=>{const c=Math.round(x/step)+mid,r=Math.round(y/step)+mid;return c<0||r<0||c>=N||r>=N?-Infinity:skull[r*N+c]};
 // Straight above the middle of the forehead lies the middle of the skull.
 const cx=0,cy=62,D=96,own=new Float32Array(D),far=new Float32Array(D),rim=new Float32Array(D),cut=new Uint8Array(D),CROWN=-5,dir=i=>(-20+i*220/(D-1))*Math.PI/180;
 for(let i=0;i<D;i++){
  const c=Math.cos(dir(i)),n=Math.sin(dir(i));
  let r=0,R=0;
  for(let q=10;q<140;q+=1)if(get(cx+q*c,cy+q*n)>-Infinity)r=q;
  for(let q=10,gap=0;q<170&&gap<5;q+=1){const v=at(cx+q*c,cy+q*n);if(v>0.5){R=q;gap=0}else{if(v<0&&gap<3)cut[i]=1;gap++}}
  own[i]=r;far[i]=R;
 }
 if(own.some(r=>r<30))return share;
 const even=(a,s)=>{const o=a.slice();for(let i=0;i<D;i++){let v=0,w=0;for(let k=-12;k<=12;k++){const j=Math.max(0,Math.min(D-1,i+k)),g=Math.exp(-k*k/(2*s*s));v+=g*o[j];w+=g}a[i]=v/w}};
 // Where the picture ends before the hair does, the hair goes on as it does elsewhere,
 // or as thick as hair usually is.
 const known=Array.from(own.keys()).filter(i=>!cut[i]&&Math.abs(dir(i)-Math.PI/2)<1.1).map(i=>Math.min(30,far[i]-own[i])).sort((p,q)=>p-q),usual=known.length>8?Math.max(14,known[known.length>>1]):20;
 for(let i=0;i<D;i++)if(cut[i])far[i]=Math.max(far[i]+6,own[i]+usual);
 even(own,2);
 // Hair that hangs down beside the head is not part of the dome.
 for(let i=0;i<D;i++)far[i]=Math.max(own[i],Math.min(own[i]+42,far[i]));
 even(far,5);
 for(let i=0;i<D;i++){const c=Math.cos(dir(i)),n=Math.sin(dir(i));let z=null;for(let q=own[i];q>own[i]-14&&z===null;q-=1){const v=get(cx+q*c,cy+q*n);if(v>-Infinity)z=v}rim[i]=z??20}
 even(rim,5);
 // The dome on a grid, smoothed, and nowhere so steep that the picture could fold.
 const M=96,g=4,half=M/2,field=new Float32Array(M*M),set=new Float32Array(M*M);
 for(let r=0;r<M;r++)for(let c=0;c<M;c++){
  const x=(c-half)*g,y=(r-half)*g+40,dx=x-cx,dy=y-cy,q=Math.hypot(dx,dy),deg=Math.atan2(dy,dx)*180/Math.PI,turn=(deg<-90?deg+360:deg)+20,f=Math.max(0,Math.min(D-1.001,turn*(D-1)/220)),i=Math.floor(f),t=f-i,pick=a=>a[i]*(1-t)+a[i+1]*t;
  const r0=0.64*pick(own),r1=pick(own),R=pick(far),k=r*M+c;
  if(q<1){field[k]=get(x,y);set[k]=0;continue}
  const u=Math.max(0,Math.min(1,(q-r0)/(R-r0))),from=q<=r0?q:r0+u*(r1-2-r0),z=get(cx+dx/q*from,cy+dy/q*from),thick=Math.min(12,0.4*(R-r1));
  // Seen from the front the outline is the crown itself, about over the ears.
  const skin=(z>-Infinity?z:pick(rim))+thick*smooth01(0,0.4,u)*smooth01(1,0.55,u),round=CROWN+(skin-CROWN)*(1-Math.max(0,(u-0.12)/0.88)**1.6),full=smooth01(4,18,R-r1);
  field[k]=skin+full*(round-skin);
  set[k]=smooth01(42,74,y)*smooth01(0,0.12,u);
 }
 const blur=new Float32Array(M*M);
 for(let r=0;r<M;r++)for(let c=0;c<M;c++){let v=0,w=0;for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++){const y=r+a,x=c+b;if(y<0||x<0||y>=M||x>=M||!Number.isFinite(field[y*M+x]))continue;const h=Math.exp(-(a*a+b*b)/2.4);v+=h*field[y*M+x];w+=h}blur[r*M+c]=w?v/w:0}
 const down=2.8*g,side=1.7*g,both=Math.hypot(down,side);
 for(const way of [1,-1])for(let r=1;r<M-1;r++){const y=way>0?r:M-1-r;for(let c=1;c<M-1;c++){const x=way>0?c:M-1-c,k=y*M+x,p=k-way*M;blur[k]=Math.max(blur[k],blur[k-way]-side,blur[p]-down,blur[p-1]-both,blur[p+1]-both)}}
 for(let i=0,k=0;i<pos.length;i+=3,k+=2){
  const fx=pos[i]/g+half,fy=(pos[i+1]-40)/g+half;
  if(fx<1||fy<1||fx>=M-2||fy>=M-2)continue;
  const c=Math.floor(fx),r=Math.floor(fy),a=fx-c,b=fy-r,o=r*M+c,mix=f=>(f[o]*(1-a)+f[o+1]*a)*(1-b)+(f[o+M]*(1-a)+f[o+M+1]*a)*b,w=mix(set)*pose[k+1];
  if(!(w>0))continue;
  pose[k]+=w*(mix(blur)-pose[k]);share[i/3]=w;
 }
 return share;
}

// Use the front intersection in the source camera as the depth of the
// photograph behind the face. Keep small holes (nostrils) attached to
// their rim. Out past the cheek, pin an uncovered ear to the skull.
function fitPhotoSupport(pos,tri,neck,at,pose,centre,jaw,bare){
 const tips=[-1,1].map(side=>{
  let width=0,z=0;
  for(let i=0;i<pos.length;i+=3){
   const x=(pos[i]-centre[0])*side,y=pos[i+1]-centre[1];
   if(y>15&&y<48&&x>width){width=x;z=pos[i+2]}
  }
  return {width,z};
 });
 const ears=new Float32Array(pose.length);
 const size=320,mid=size/2,field=new Float32Array(size*size).fill(-Infinity);
 rasterFace(pos,tri,neck,field,size,1);
 for(let i=0,k=0;i<at.length;i+=3,k+=2){
  const x=at[i],y=at[i+1],dx=x-centre[0],dy=y-centre[1],e=dx<0?0:1;
  const X=Math.round(x)+mid,Y=Math.round(y)+mid;
  if(X<6||Y<6||X>=size-6||Y>=size-6)continue;
  const {d,a}=sampleJaw(jaw,centre,x,y);
  const root=bare[e]?.ear,tip=tips[e];
  if(root&&tip.width>root){
   ears[k]=smooth01(root-18,root+5,Math.abs(dx))*smooth01(root+36,root+18,Math.abs(dx))*smooth01(-10,16,dy)*smooth01(93,55,dy);
   ears[k+1]=tip.z;
  }
  const cheek=root?smooth01(1.15,1.55,a)*smooth01(-18,16,dy)*smooth01(124,55,dy):0;
  const inner=smooth01(60,44,Math.abs(dx))*smooth01(96,63,dy);
  const hold=Math.max(inner,cheek)*smooth01(-4,16,dy);
  let sum=0,w=0;
  if(hold>0)for(let j=-5;j<=5;j++)for(let r=-5;r<=5;r++){
   const z=field[(Y+j)*size+X+r];
   if(z<0)continue;
   const weight=1/(1+((Y+j-mid-y)**2+(X+r-mid-x)**2))**1.5;
   sum+=z*weight;w+=weight;
  }
  if(w>0){
   pose[k]+=hold*(sum/w-pose[k]);
   pose[k+1]+=hold*(1-pose[k+1]);
  }
  // Ease into the mandibular arch where sparse silhouette samples
  // would otherwise fold the support back over the jaw.
  if(root){
   const band=smooth01(0.76,1.02,a)*smooth01(-20,-4,d)*smooth01(28,7,d)*smooth01(1.93,1.42,a);
   const z=jaw.chinZ-0.012*Math.min(66,Math.abs(dx))**2;
   pose[k]+=band*(z-pose[k]);
   pose[k+1]+=band*(1-pose[k+1]);
  }
  if(cheek>0&&tip.width>root){
   const ear=cheek*smooth01(root-11,root+7,Math.abs(dx))*smooth01(-8,15,dy);
   pose[k]+=ear*(0.4*tip.z-pose[k]);
   pose[k+1]+=ear*(1-pose[k+1]);
  }
 }
 return ears;
}

// The visible throat belongs to the photograph. Use the spine of the
// fitted head as its centre and blend to the existing shoulder pose.
function fitPhotoNeck(pose,at,middle,chinY,half,depth){
 const throat=new Float32Array(at.length/3);
 for(let i=0;i<throat.length;i++){
  const x=at[3*i]-middle,up=at[3*i+1]-chinY;
  const w=smooth01(-42,6,up)*smooth01(half+34,half,Math.abs(x));
  pose[2*i]+=w*(depth+NECK_DEPTH*Math.sqrt(Math.max(0,1-(x/half)**2))-pose[2*i]);
  pose[2*i+1]=0.50*w;
  throat[i]=w;
 }
 return throat;
}

// Local coordinates use a 63 mm interocular distance. Positive y points down.
function portraitFeatures(data){
 let p=data.points;
 if(typeof p==='string'){try{p=JSON.parse(p)}catch{return null}}
 if(!Array.isArray(p)||p.length<6||!p.slice(0,6).every(v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite)))return null;
 const w=data.imgWidth,h=data.imgHeight;
 const dx=(p[1][0]-p[0][0])*w,dy=(p[1][1]-p[0][1])*h;
 const dist=Math.hypot(dx,dy);
 if(!(dist>1&&w>0&&h>0))return null;
 const uv=([x,y])=>[x,1-y];
 const half=Math.hypot((p[4][0]-p[3][0])*w,(p[4][1]-p[3][1])*h)*31.5/dist;
 const axes=[dx/(63*w),-dy/(63*h),-dy/(63*w),-dx/(63*h)];
 const mouth=uv(p[5]);
 let chin=34,chinUv=null;
 if(p.length>=7&&Array.isArray(p[6])&&p[6].length===2&&p[6].every(Number.isFinite)){
  chinUv=uv(p[6]);
  const cUv=chinUv,det=axes[0]*axes[3]-axes[1]*axes[2];
  if(Math.abs(det)>1e-9){
   const cy=(-axes[1]*(cUv[0]-mouth[0])+axes[0]*(cUv[1]-mouth[1]))/det;
   if(Number.isFinite(cy))chin=Math.max(24,Math.min(48,cy));
  }
 }
 let cornerTilt=0,cornerBend=0;
 const det=axes[0]*axes[3]-axes[1]*axes[2];
 if(Math.abs(det)>1e-9){
  const uL=uv(p[3]),uR=uv(p[4]);
  const lyL=(-axes[1]*(uL[0]-mouth[0])+axes[0]*(uL[1]-mouth[1]))/det;
  const lyR=(-axes[1]*(uR[0]-mouth[0])+axes[0]*(uR[1]-mouth[1]))/det;
  if(Number.isFinite(lyL)&&Number.isFinite(lyR)){
   cornerTilt=Math.max(-3.5,Math.min(3.5,0.5*(lyR-lyL)));
   cornerBend=Math.max(-2.5,Math.min(2.5,0.5*(lyR+lyL)));
  }
 }
 return {eyes:[...uv(p[0]),...uv(p[1])],mouth,half:Math.max(15,Math.min(31,half)),chin,chinUv,axes,cornerTilt,cornerBend};
}

// Find the dark contact line near the lip landmarks. Fit a smooth quadratic
// regularized around the detected mouth-corner slope so asymmetric lighting never skews roll.
function lipCurve(img,{mouth,axes,half,cornerTilt=0,cornerBend=0}){
 const canvas=document.createElement('canvas');
 canvas.width=128;canvas.height=32;
 const ctx=canvas.getContext('2d');
 const [a,b,c,d]=axes;
 const det=a*d-b*c;
 ctx.setTransform(2*d/det/img.width, -2*b/det/img.width,
                  2*c/det/img.height,-2*a/det/img.height,
                  64-2*(d*mouth[0]-c*(mouth[1]-1))/det,
                  16-2*(a*(mouth[1]-1)-b*mouth[0])/det);
 ctx.drawImage(img,0,0);
 const pixels=ctx.getImageData(0,0,128,32).data;
 let sum=0,tilt=0,curve=0,x2=0,x4=0;
 for(let i=-8;i<=8;i++){
  const x=i/10, col=64+Math.round(2*half*x);
  const priorRow=15.5+2*(cornerTilt*x+cornerBend*x*x);
  let best=Infinity,y=0;
  const wPrior=0.75+0.95*x*x;
  for(let row=8;row<=24;row++){
   let score=wPrior*(row-priorRow)**2;
   for(let k=-2;k<=2;k++){
    const off=4*(128*row+col+k);
    score+=(pixels[off]+pixels[off+1]*2+pixels[off+2])/20;
   }
   if(score<best){best=score;y=(row-15.5)/2}
  }
  sum+=y;tilt+=x*y;curve+=x*x*y;x2+=x*x;x4+=x**4;
 }
 const bend=(curve-x2*sum/17)/(x4-x2*x2/17);
 return [(sum-bend*x2)/17,tilt/x2,Math.max(-2,Math.min(2,bend))];
}

// Where the lips really touch: how far, in mm, the dark line runs below (+) or
// above (-) the fitted curve, from the left corner to the right one. The bow of the
// upper lip and small waves matter: lips that part along any other line are torn.
const SEAM_N=33;
function seamLine(px,w,h,{mouth,axes,half},curve){
 const cols=2*SEAM_N-1,rows=49,step=0.1,mid=(rows-1)/2;
 const lum=(X,Y)=>{
  const fx=(mouth[0]+X*axes[0]+Y*axes[2])*w-0.5,fy=(1-mouth[1]-X*axes[1]-Y*axes[3])*h-0.5;
  const x=Math.max(0,Math.min(w-2,Math.floor(fx))),y=Math.max(0,Math.min(h-2,Math.floor(fy))),a=Math.min(1,Math.max(0,fx-x)),b=Math.min(1,Math.max(0,fy-y));
  const at=o=>0.3*px[o]+0.59*px[o+1]+0.11*px[o+2],o=(y*w+x)*4;
  return (at(o)*(1-a)+at(o+4)*a)*(1-b)+(at(o+w*4)*(1-a)+at(o+w*4+4)*a)*b;
 };
 // The darkest path from corner to corner that never jumps.
 let cost=new Float64Array(rows);const back=[];
 for(let c=0;c<cols;c++){
  const u=2*c/(cols-1)-1,base=curve[0]+curve[1]*u+curve[2]*u*u,v=new Float64Array(rows);let mean=0;
  for(let r=0;r<rows;r++){for(const d of [-0.3,0,0.3])v[r]+=lum(u*half+d,base+(r-mid)*step)/3;mean+=v[r]/rows}
  const next=new Float64Array(rows),from=new Int8Array(rows);
  for(let r=0;r<rows;r++){
   let best=Infinity;
   for(let d=-3;d<=3;d++){const q=r+d;if(q<0||q>=rows)continue;const k=cost[q]+0.012*d*d;if(k<best){best=k;from[r]=d}}
   next[r]=best+v[r]/Math.max(20,mean)+0.05*((r-mid)*step)**2;
  }
  cost=next;back.push(from);
 }
 let r=cost.indexOf(Math.min(...cost));const path=new Float32Array(cols);
 for(let c=cols-1;c>=0;c--){path[c]=(r-mid)*step;r+=back[c][r]}
 return Float32Array.from({length:SEAM_N},(_,i)=>{
  let sum=0,all=0;
  for(let d=-3;d<=3;d++){const c=2*i+d;if(c<0||c>=cols)continue;const k=Math.exp(-d*d/3);sum+=k*path[c];all+=k}
  return sum/all;
 });
}

// Estimate the resting chin tip Y (in head-mm) from non-neck face vertices near the midline.
function estimateChinY(pos,neckWeight){
 let minY=Infinity;
 const count=Math.floor(pos.length/3);
 for(let i=0;i<count;i++){
  const nw=neckWeight?neckWeight[i]:0;
  if(nw>=0.35)continue;
  const x=pos[i*3],y=pos[i*3+1];
  if(Math.abs(x)<24&&y<-55&&y<minY)minY=y;
 }
 return Number.isFinite(minY)?Math.max(-122,Math.min(-75,minY)):-96;
}

// Eye patches are resampled in local mm (x right, y down, 63 mm interocular).
const EYE_PATCH={x0:-24,y0:-14,w:48,h:28,ppm:6};

function polyFit(xs,ys,deg){
 const n=deg+1,A=Array.from({length:n},()=>new Float64Array(n+1));
 for(let i=0;i<xs.length;i++){
  const p=[1];for(let k=1;k<2*n;k++)p.push(p[k-1]*xs[i]);
  for(let r=0;r<n;r++){for(let c=0;c<n;c++)A[r][c]+=p[r+c];A[r][n]+=p[r]*ys[i]}
 }
 for(let r=0;r<n;r++)A[r][r]+=1e-6;
 for(let c=0;c<n;c++){
  let m=c;for(let r=c+1;r<n;r++)if(Math.abs(A[r][c])>Math.abs(A[m][c]))m=r;
  [A[c],A[m]]=[A[m],A[c]];
  for(let r=0;r<n;r++){if(r===c)continue;const f=A[r][c]/A[c][c];for(let k=c;k<=n;k++)A[r][k]-=f*A[c][k]}
 }
 return A.map((row,i)=>row[n]/row[i]);
}
const polyAt=(c,x)=>c.reduceRight((s,v)=>s*x+v,0);
function robustFit(xs,ys,deg){
 let keep=xs.map((_,i)=>i),coef=null;
 for(let it=0;it<3;it++){
  if(keep.length<deg+3)return coef;
  coef=polyFit(keep.map(i=>xs[i]),keep.map(i=>ys[i]),deg);
  const res=keep.map(i=>Math.abs(polyAt(coef,xs[i])-ys[i])).sort((a,b)=>a-b);
  const lim=Math.max(0.35,2.5*res[Math.floor(res.length/2)]);
  keep=xs.map((_,i)=>i).filter(i=>Math.abs(polyAt(coef,xs[i])-ys[i])<=lim);
 }
 return coef;
}
const smooth01=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)};

// Analyse one eye patch: fit the iris circle and constrained parabolic lid
// margins, then build (0) an iris-free sclera plate (alpha = almond eye opening),
// (1) a catchlight-free completed circular iris plate (alpha = iris disc), and
// (2) the extracted real corneal catchlight plate.
function analyzeEye(rgb,PW,PH,side=-1,hint=null,locks=null){
 const {x0,y0,ppm}=EYE_PATCH;
 const L=new Float32Array(PW*PH),W=new Float32Array(PW*PH);
 for(let i=0;i<L.length;i++){
  const R=rgb[i*3],G=rgb[i*3+1],B=rgb[i*3+2];
  L[i]=0.3*R+0.59*G+0.11*B;
  W[i]=L[i]-1.25*Math.max(0,R-G)-0.55*Math.max(0,R-B);
 }
 const col=x=>Math.round((x-x0)*ppm-0.5),row=y=>Math.round((y-y0)*ppm-0.5);
 const at=(arr,x,y)=>{const c=col(x),r=row(y);return c<0||r<0||c>=PW||r>=PH?0:arr[r*PW+c]};
 const lum=(x,y)=>at(L,x,y),whiteAt=(x,y)=>at(W,x,y);
 const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

 // Iris: strongest dark-inside/bright-outside circle on the lateral arcs.
 const arcs=[];for(let d=-52;d<=52;d+=4){const t=d*Math.PI/180;arcs.push([Math.cos(t),Math.sin(t)],[-Math.cos(t),Math.sin(t)])}
 let best={s:-1,cx:0,cy:1,r:5.5};
 for(let cy=-2.5;cy<=3.5;cy+=0.25)for(let cx=-2.5;cx<=2.5;cx+=0.25)for(let r=4.25;r<=7.25;r+=0.25){
  let s=0;for(const [u,v] of arcs)s+=lum(cx+u*(r+0.5),cy+v*(r+0.5))-lum(cx+u*(r-0.5),cy+v*(r-0.5));
  s=s/arcs.length-0.002*(cx*cx+cy*cy);
  if(s>best.s)best={s,cx,cy,r};
 }
 const {cx,cy,r}=best;
 const ringL=[],ringW=[],inner=[],cheekW=[];
 for(let d=-28;d<=28;d+=4){
  const t=d*Math.PI/180;
  for(let k=1;k<=4.2;k+=0.4){
   for(const sgn of [1,-1]){
    const sx=cx+sgn*Math.cos(t)*(r+k),sy=cy+Math.sin(t)*(r+k);
    ringL.push(lum(sx,sy));ringW.push(whiteAt(sx,sy));
   }
  }
 }
 for(let d=20;d<=160;d+=10){const t=d*Math.PI/180;for(let k=0.55;k<=0.88;k+=0.11)inner.push(lum(cx+Math.cos(t)*r*k,cy+Math.sin(t)*r*k))}
 for(let x=cx-6;x<=cx+6;x+=0.8)for(let y=cy+r+2.2;y<=cy+r+4.6;y+=0.6)cheekW.push(whiteAt(x,y));
 ringL.sort((a,b)=>a-b);ringW.sort((a,b)=>a-b);inner.sort((a,b)=>a-b);cheekW.sort((a,b)=>a-b);
 const sclera=Math.max(0.25,ringL[Math.floor(ringL.length*0.85)]||0.65);
 const scleraW=Math.max(0.15,ringW[Math.floor(ringW.length*0.85)]||0.55);
 const skinW=cheekW[cheekW.length>>1]??(0.6*scleraW);
 const irisMed=inner[inner.length>>1]||0.25;
 const botWThresh=Math.max(0.48*scleraW,Math.min(0.82*scleraW,0.44*scleraW+0.56*skinW));

 // Sample upper/lower lid points on cool-white sclera flanks + across the iris.
 const tu=[],ty=[],bu=[],by=[];
 let xMinFlank=cx-r-2.5,xMaxFlank=cx+r+2.5;
 for(let c=0;c<PW;c++){
  const x=x0+(c+0.5)/ppm,u=x-cx;
  if(Math.abs(u)<r+0.45||Math.abs(x)>21)continue;
  let start=cy,wm=-1;
  for(let y=cy-2.0;y<=cy+2.8;y+=1/ppm){
   const wv=whiteAt(x,y);
   if(lum(x,y)>0.54*sclera&&wv>wm){wm=wv;start=y}
  }
  if(wm<Math.max(0.52*scleraW,botWThresh+0.02))continue;
  let top=null,bot=null;
  for(let y=start;y>=y0+0.5;y-=1/ppm){
   const lAvg=(lum(x,y)+lum(x,y-1/ppm))*0.5,wAvg=(whiteAt(x,y)+whiteAt(x,y-1/ppm))*0.5;
   if(lAvg<0.58*sclera||wAvg<Math.min(0.50*scleraW,botWThresh-0.03)){top=y;break}
  }
  for(let y=start;y<=Math.min(y0+27.5,cy+r+3.2);y+=1/ppm){
   const lAvg=(lum(x,y)+lum(x,y+1/ppm))*0.5,wAvg=(whiteAt(x,y)+whiteAt(x,y+1/ppm))*0.5;
   if(wAvg<botWThresh||lAvg<0.62*sclera){bot=y;break}
  }
  if(top!==null&&bot!==null&&bot-top>0.55&&top<cy+2.2&&bot>cy-0.8){
   tu.push(u);ty.push(top);bu.push(u);by.push(bot);
   if(x<xMinFlank)xMinFlank=x;
   if(x>xMaxFlank)xMaxFlank=x;
  }
 }

 // Before a dark iris a shaded lid and the fold above it are easily taken for one another.
 // Where the white meets the lid on either side there is no such doubt: a bow through both
 // tells how far up the lid can be in between.
 const bow=(()=>{
  const l=tu.filter(u=>u<0).length,all=tu.length;
  if(l<6||all-l<6)return null;
  const c=robustFit(tu,ty,2);
  return c&&c[2]>0.004&&c[2]<0.11?c:null;
 })();
 // The fold of the lid beside the iris: the dark line next above the lashes.
 const foldBow=(()=>{
  if(!bow)return null;
  const fu=[],fy=[];
  for(const way of [-1,1])for(let e=0.2;e<=4.2;e+=1/ppm){
   const u=way*(r+e),x=cx+u,from=polyAt(bow,u),v=[];
   if(Math.abs(x)>21)continue;
   for(let y=from-0.9;y>=from-6&&y>y0+0.6;y-=1/ppm)v.push([y,(lum(x-0.17,y)+2*lum(x,y)+lum(x+0.17,y))/4]);
   let best=0,at=null;
   for(let i=2;i<v.length-3;i++){
    let below=0,above=0;for(let j=Math.max(0,i-9);j<i;j++)below=Math.max(below,v[j][1]);for(let j=i+1;j<Math.min(v.length,i+10);j++)above=Math.max(above,v[j][1]);
    const deep=(Math.min(below,above)-v[i][1])/Math.max(0.08,Math.min(below,above));
    if(deep>best){best=deep;at=v[i][0]}
   }
   if(best>0.12){fu.push(u);fy.push(at)}
  }
  const l=fu.filter(u=>u<0).length;
  if(l<6||fu.length-l<6)return null;
  const c=robustFit(fu,fy,2),miss=c&&fu.map((u,i)=>Math.abs(polyAt(c,u)-fy[i])).sort((a,b)=>a-b)[fu.length>>1];
  return c&&miss<0.3&&bow[0]-c[0]>1.2&&bow[0]-c[0]<4?c:null;
 })();
 // Direct lid anchors across the iris center prevent center oscillation or cheek drop.
 const darks=[],first_=tu.length;
 for(let u=-0.70*r;u<=0.70*r;u+=0.5){
  const x=cx+u,chord=Math.sqrt(Math.max(0,r*r-u*u));
  // Upper lid: scan downward from upper-lid skin above the limbus into the first dark lash line
  // (staying strictly above the pupil core y <= cy - 0.52*r).
  let lashY=null;
  for(let y=cy-chord-2.0;y<=cy-0.52*r;y+=1/ppm){
   if(lum(x,y)<Math.min(0.46*sclera,irisMed*1.35)){lashY=y;break}
  }
  if(lashY!==null){
   // Step to the lower edge of the lash line (typically 0.45..0.85 mm thick)
   let marginY=lashY+0.55;
   for(let y=lashY+0.2;y<=Math.min(cy-0.48*r,lashY+1.4);y+=1/ppm){
    if(lum(x,y)>lum(x,lashY)+0.05){marginY=y;break}
   }
   marginY=clamp(marginY,cy-chord-0.3,cy-0.52*r);
   tu.push(u);ty.push(marginY);darks.push(lashY);
  }
  // Lower lid: check for scleral show below limbus, else iris-to-warm-skin boundary
  const yLimb=cy+chord;
  let botY=yLimb;
  if(whiteAt(x,yLimb+0.5)>botWThresh+0.02&&lum(x,yLimb+0.5)>0.62*sclera){
   for(let y=yLimb+0.35;y<=yLimb+2.4;y+=1/ppm){
    if(whiteAt(x,y)<botWThresh||lum(x,y)<0.60*sclera){botY=y;break}
    botY=y;
   }
  }else{
   for(let y=cy+0.68*r;y<=yLimb+0.6;y+=1/ppm){
    if(lum(x,y)>irisMed+0.14&&whiteAt(x,y)<botWThresh+0.04){botY=y;break}
   }
  }
  botY=clamp(botY,cy+0.70*r,yLimb+1.5);
  bu.push(u);by.push(botY);
 }

 // Is what was found over the iris the fold itself, running on from either side? Then the
 // lid with its lashes lies in the dark below it, and its edge follows the bow.
 if(foldBow&&darks.length>5&&Math.abs(darks.map((y,i)=>y-polyAt(foldBow,tu[first_+i])).sort((a,b)=>a-b)[darks.length>>1])<0.45)
  for(let i=0;i<darks.length;i++)ty[first_+i]=Math.max(ty[first_+i],polyAt(bow,tu[first_+i]));

 const rawTop=(tu.length>=6&&robustFit(tu,ty,2))||[cy-0.76*r,0,0.032];
 const rawBot=(bu.length>=6&&robustFit(bu,by,2))||[cy+0.95*r,0,-0.016];
 const topC=[clamp(rawTop[0],cy-r-0.4,cy-0.50*r),clamp(rawTop[1]||0,-0.25,0.25),clamp(rawTop[2]||0.032,0.016,0.068)];
 const botC=[clamp(rawBot[0],cy+0.70*r,cy+r+1.2),clamp(rawBot[1]||0,-0.22,0.22),clamp(rawBot[2]||-0.016,-0.042,-0.006)];
 const topAt=x=>polyAt(topC,x-cx);
 const botAt=x=>polyAt(botC,x-cx);
 const xMin=clamp(xMinFlank-3.0,cx-r-12.0,cx-r-3.0);
 const xMax=clamp(xMaxFlank+3.0,cx+r+3.0,cx+r+12.0);

 // Detect full AU43 closure span [lidMin, lidMax] extending well past the outer winged
 // lashes / liner (눈끝) and inner tear-lake, while distinguishing lateral lashes from
 // vertical hair bangs (bangs are dark both at cy and on the cheek 7mm below cy).
 const scanCorner=(dir)=>{
  const sclEnd=dir<0?xMinFlank:xMaxFlank;
  let reach=sclEnd,hairLimit=dir<0?-23.2:23.2;
  for(let step=0.5;step<=12.0;step+=0.5){
   const x=sclEnd+dir*step;
   if(Math.abs(x)>22.4)break;
   let minMid=1,cheekSum=0,cheekCnt=0,browSum=0,browCnt=0;
   for(let y=cy-3.8;y<=cy+4.2;y+=0.5)minMid=Math.min(minMid,lum(x,y));
   for(let y=cy+5.4;y<=cy+8.8;y+=0.8){cheekSum+=lum(x,y);cheekCnt++}
   for(let y=cy-8.2;y<=cy-5.2;y+=0.8){browSum+=lum(x,y);browCnt++}
   const cheekL=cheekCnt?cheekSum/cheekCnt:0.6;
   const browL=browCnt?browSum/browCnt:0.6;
   if(cheekL<0.28&&browL<0.30){hairLimit=x-dir*0.4;break} // reached vertical dark side-hair bang
   if(cheekL-minMid>0.10)reach=x;
  }
  return {reach,hairLimit};
 };
 const cL=scanCorner(-1),cR=scanCorner(1);
 const padL=side<0?3.6:2.4,padR=side>0?3.6:2.4;
 const lidMin=clamp(Math.max(cL.hairLimit,Math.min(cL.reach-padL,side<0?cx-r-13.4:cx-r-8.2)),-23.2,cx-r-6.5);
 const lidMax=clamp(Math.min(cR.hairLimit,Math.max(cR.reach+padR,side>0?cx+r+13.4:cx+r+8.2)),cx+r+6.5,23.2);

 // Natural almond aperture: extend right up to the upper lash roots & lower watery rim
 // so zero pale sclera sliver shows when the dark iris rotates to extreme gaze angles.
 const A=new Float32Array(PW*PH),hairless=new Float32Array(PW*PH).fill(1);
 for(let rr=0;rr<PH;rr++)for(let c=0;c<PW;c++){
  const x=x0+(c+0.5)/ppm,y=y0+(rr+0.5)/ppm,k=rr*PW+c;
  const t=topAt(x),b=botAt(x);
  if(b<=t+0.05)continue;
  let a=smooth01(t-0.55,t+0.15,y)*smooth01(b+0.30,b-0.25,y)*smooth01(xMin-0.6,xMin+0.8,x)*smooth01(xMax+0.6,xMax-0.8,x);
  // Keep overhanging dark eyelashes outside the iris core on top of the eyeball
  if(y<t+0.35&&Math.hypot(x-cx,y-cy)>r+0.15){
   hairless[k]=smooth01(0.14,0.30,L[k]);
  }
  A[k]=a;
 }
 // Softened by a pixel, or the edge of the moved iris would be cut in steps along them.
 const soften=()=>{for(let rr=1;rr<PH-1;rr++)for(let c=1;c<PW-1;c++){
  const k=rr*PW+c;if(!A[k])continue;
  let sum=4*hairless[k];
  for(const d of [1,-1,PW,-PW])sum+=2*hairless[k+d];
  for(const d of [PW+1,PW-1,1-PW,-1-PW])sum+=hairless[k+d];
  A[k]*=sum/16;
 }};
 soften();

 // Plate 0. Estimate the diffuse colour of each exposed flank, excluding
 // the warm waterline, lashes and wet highlights. Per-row estimates would
 // bake a horizontal band through the iris when only one flank is visible.
 const scl=new Float32Array(rgb);
 const flank=sign=>{
  const samples=[];
  for(let j=row(cy-r);j<=row(cy+r);j++)for(let i=0;i<4*ppm;i++){
   const x=cx+sign*(r+0.7+i/ppm),y=y0+(j+0.5)/ppm,k=j*PW+col(x);
   if(y<topAt(x)+0.45||y>botAt(x)-0.38||A[k]<0.8||locks?.[k])continue;
   if(W[k]<0.63*scleraW||L[k]<0.62*sclera||L[k]>1.16*sclera)continue;
   samples.push(k);
  }
  if(samples.length<6)return null;
  samples.sort((a,b)=>W[a]-W[b]);
  const clean=samples.slice(Math.floor(samples.length*0.48),Math.ceil(samples.length*0.94));
  return [0,1,2].map(j=>clean.reduce((s,k)=>s+rgb[k*3+j],0)/clean.length);
 };
 const left=flank(-1),right=flank(1);
 const base=left||right||[sclera,sclera*0.98,sclera*0.96];
 const from=left||base,to=right||base;
 // Preserve fine tonal variation from the visible white, without copying
 // the photographed iris edge or a second catchlight into the cleared disc.
 const detail=(x,y)=>{
  const k=row(y)*PW+col(x);
  if(A[k]<0.85||W[k]<0.6*scleraW||locks?.[k])return 0;
  const low=(L[k-2]+L[k+2]+L[k-2*PW]+L[k+2*PW])*0.25;
  return clamp(L[k]-low,-0.012,0.012);
 };
 // The light on the white is read from the photograph as well: how it darkens towards
 // either lid, and what is left at the edge of the filled part. A shade made up for the
 // filled part alone would leave the old iris standing there as a faint disc.
 const bins=24,step=0.35,toneAt=(x,j)=>{const t=smooth01(-r-1,r+1,x-cx);return from[j]*(1-t)+to[j]*t};
 const toneLum=x=>0.299*toneAt(x,0)+0.587*toneAt(x,1)+0.114*toneAt(x,2);
 const seen=(x,y)=>{
  const k=row(y)*PW+col(x);
  return y>topAt(x)&&y<botAt(x)-0.25&&A[k]>=0.55&&!locks?.[k]&&W[k]>0.5*scleraW&&L[k]<1.25*sclera?k:-1;
 };
 const profile=(depth,model)=>{
  const ratios=Array.from({length:bins},()=>[]);
  for(let y=cy-r-3;y<cy+r+3;y+=1/ppm)for(const sign of [-1,1])for(let e=1.4;e<5.5;e+=1/ppm){
   const x=cx+sign*(r+e),k=seen(x,y);
   if(k<0)continue;
   const b=Math.floor(depth(x,y)/step);
   if(b>=0&&b<bins)ratios[b].push(L[k]/toneLum(x));
  }
  // Seen in the picture where possible, the usual fall-off where not.
  const out=ratios.map((v,b)=>v.length<5?NaN:v.sort((p,q)=>p-q)[Math.floor(v.length*0.6)]);
  const known=out.findIndex(Number.isFinite);
  if(known<0)return Float32Array.from(out,(_,b)=>model((b+0.5)*step));
  for(let b=known-1;b>=0;b--)out[b]=out[b+1]*model((b+0.5)*step)/model((b+1.5)*step);
  for(let b=known+1;b<bins;b++)if(!Number.isFinite(out[b]))out[b]=out[b-1];
  return gaussLine(Float32Array.from(out,v=>clamp(v,0.2,1.15)),1.1);
 };
 const read=(line,d)=>{const f=clamp(d/step-0.5,0,bins-1.001),b=Math.floor(f);return line[b]*(1-f+b)+line[b+1]*(f-b)};
 const over=profile((x,y)=>y-topAt(x),d=>1-0.87*Math.exp(-d/1.92));
 const lit=(x,y)=>read(over,y-topAt(x));
 // What is left at either edge, evened out along it so that no row draws a stripe.
 const rest=[-1,1].map(sign=>{
  const sum=new Float32Array(PH),n=new Float32Array(PH);
  for(let rr=0;rr<PH;rr++){
   const y=y0+(rr+0.5)/ppm,dy=y-cy;
   for(let e=1.7;e<4.2;e+=1/ppm){
    const h=(r+e)**2-dy*dy;if(h<=0)continue;
    const x=cx+sign*Math.sqrt(h),k=seen(x,y);
    if(k>=0){sum[rr]+=Math.log(clamp(L[k]/Math.max(0.02,toneLum(x)*lit(x,y)),0.75,1.3));n[rr]++}
   }
  }
  const a=gaussLine(sum,1.5*ppm),b=gaussLine(n,1.5*ppm);
  return a.map((v,k)=>v/(b[k]+0.6));
 });
 for(let rr=0;rr<PH;rr++)for(let c=0;c<PW;c++){
  const X=x0+(c+0.5)/ppm,Y=y0+(rr+0.5)/ppm,x=X-cx,y=Y-cy,k=rr*PW+c;
  const w=smooth01(r+3.0,r+1.25,Math.hypot(x,y));
  if(!w)continue;
  const t=smooth01(-r-1,r+1,x);
  const dx=r+0.85+Math.abs(Math.abs(x)-3.5),dy=cy+0.72*y+0.6;
  const grain=detail(cx-dx,dy)*(1-t)+detail(cx+dx,dy)*t;
  const light=lit(X,Y)*Math.exp(rest[0][rr]*(1-t)+rest[1][rr]*t);
  for(let j=0;j<3;j++){
   const tone=from[j]*(1-t)+to[j]*t;
   scl[k*3+j]+=w*(tone*light+grain-rgb[k*3+j]);
  }
 }
 // Detect bright corneal catchlights inside the iris/pupil so Plate 1 stays pure iris
 // and Plate 2 carries the portrait's real specular highlights at ~22% corneal parallax.
 const catchMask=new Uint8Array(PW*PH);
 const catchCut=Math.max(irisMed+0.16,0.48*sclera);
 for(let rr=0;rr<PH;rr++)for(let c=0;c<PW;c++){
  const x=x0+(c+0.5)/ppm,y=y0+(rr+0.5)/ppm,rho=Math.hypot(x-cx,y-cy),k=rr*PW+c;
  if(rho<0.80*r&&A[k]>0.35&&L[k]>catchCut)catchMask[k]=1;
 }
 // Dilate catchlight mask by 2 px (~0.33 mm) so bright halo rims don't leak into iris donors.
 const catchDil=new Uint8Array(catchMask);
 for(let rr=2;rr<PH-2;rr++)for(let c=2;c<PW-2;c++){
  if(!catchMask[rr*PW+c])continue;
  for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++)catchDil[(rr+a)*PW+c+b]=1;
 }

 const vis=(x,y)=>{
  const c=col(x),rr=row(y);if(c<0||rr<0||c>=PW||rr>=PH)return false;
  const k=rr*PW+c;
  if(A[k]<0.68||catchDil[k])return false;
  if(y<topAt(x)+0.85&&L[k]<0.74*irisMed)return false;
  // Tear line and rim of the lower lid are no part of the iris either.
  if(y>botAt(x)-1.1&&L[k]>1.3*irisMed)return false;
  return true;
 };

 // Find dark pupil fallback color for deep-center catchlight pixels where an entire small ring is bright.
 let pupilRGB=[irisMed*0.35,irisMed*0.32,irisMed*0.30],pMin=Infinity;
 for(let rr=0;rr<PH;rr++)for(let c=0;c<PW;c++){
  const x=x0+(c+0.5)/ppm,y=y0+(rr+0.5)/ppm,rho=Math.hypot(x-cx,y-cy),k=rr*PW+c;
  if(rho<0.45*r&&vis(x,y)&&L[k]<pMin){pMin=L[k];pupilRGB=[rgb[k*3],rgb[k*3+1],rgb[k*3+2]]}
 }

 // Plate 1 (Iris): bidirectional circumferential blend eliminates Voronoi radial seams.
 const iris=new Float32Array(rgb),disc=new Float32Array(PW*PH),inpainted=new Uint8Array(PW*PH);
 for(let rr=0;rr<PH;rr++)for(let c=0;c<PW;c++){
  const x=x0+(c+0.5)/ppm,y=y0+(rr+0.5)/ppm,rho=Math.hypot(x-cx,y-cy),k=rr*PW+c;
  disc[k]=smooth01(r+0.42,r-0.28,rho);
  if(rho>r+0.65||vis(x,y))continue;
  inpainted[k]=1;
  const th=Math.atan2(y-cy,x-cx);
  let kP=-1,dP=999,kN=-1,dN=999;
  for(const rad of [rho,Math.min(r*0.75,rho+0.6),Math.min(r*0.80,rho+1.2)]){
   for(let d=3;d<=180;d+=3){
    if(kP<0){const t=th+d*Math.PI/180,xs=cx+rad*Math.cos(t),ys=cy+rad*Math.sin(t);if(vis(xs,ys)){kP=row(ys)*PW+col(xs);dP=d}}
    if(kN<0){const t=th-d*Math.PI/180,xs=cx+rad*Math.cos(t),ys=cy+rad*Math.sin(t);if(vis(xs,ys)){kN=row(ys)*PW+col(xs);dN=d}}
    if(kP>=0&&kN>=0)break;
   }
   if(kP>=0||kN>=0)break;
  }
  if(kP>=0&&kN>=0){
   const wP=1/dP,wN=1/dN,ws=wP+wN;
   for(let j=0;j<3;j++)iris[k*3+j]=(rgb[kP*3+j]*wP+rgb[kN*3+j]*wN)/ws;
  }else if(kP>=0||kN>=0){
   const kk=kP>=0?kP:kN;
   for(let j=0;j<3;j++)iris[k*3+j]=rgb[kk*3+j];
  }else{
   for(let j=0;j<3;j++)iris[k*3+j]=pupilRGB[j];
  }
 }
 const irisSrc=iris.slice();
 for(let rr=1;rr<PH-1;rr++)for(let c=1;c<PW-1;c++){
  const k=rr*PW+c;if(!inpainted[k])continue;
  for(let j=0;j<3;j++){let s=0;for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)s+=irisSrc[((rr+a)*PW+c+b)*3+j];iris[k*3+j]=s/9}
 }

 // The catchlight is measured against the iris as it was photographed.
 const lit0=iris.slice();
 // A whole round iris out of the photographed one. The lids hide part of it, and a window
 // or the sky mirrored in the cornea lies over another; turning with the iris, both would
 // show as patches with straight edges. What is clean stays pixel for pixel. The rest is
 // taken from clean places of the same iris that lie as far from the pupil, so that ring
 // for ring it has the colour and the fibres of the original.
 const rings=Math.ceil((r+0.7)*ppm),turns=240,tones=new Float32Array(rings*turns*3),good=new Float32Array(rings*turns);
 const lumOf=(o)=>0.3*tones[o]+0.59*tones[o+1]+0.11*tones[o+2];
 for(let b=0;b<rings;b++)for(let t=0;t<turns;t++){
  const rho=(b+0.5)/ppm,th=t/turns*2*Math.PI,x=cx+rho*Math.cos(th),y=cy+rho*Math.sin(th);
  const u=clamp((x-x0)*ppm-0.5,0,PW-1.001),v=clamp((y-y0)*ppm-0.5,0,PH-1.001),i=Math.floor(u),j=Math.floor(v),p=u-i,q=v-j,k=j*PW+i,o=(b*turns+t)*3;
  for(let c=0;c<3;c++)tones[o+c]=(rgb[k*3+c]*(1-p)+rgb[k*3+3+c]*p)*(1-q)+(rgb[(k+PW)*3+c]*(1-p)+rgb[(k+PW)*3+3+c]*p)*q;
  if(rho<r-0.15&&A[k]>0.68&&!catchDil[k]&&!catchDil[k+PW+1]&&y>topAt(x)+0.9&&y<botAt(x)-0.55)good[b*turns+t]=1;
 }
 // The lid shades the iris below it. That shade stays with the lid when the eye turns, so
 // it is taken off the iris here and laid on again where the picture is drawn; looking
 // straight ahead both cancel out. Its depth and reach, in linear light, come from how the
 // rings darken towards the lid.
 const irisShade=[0,1],shadeAt=y=>1-irisShade[0]*Math.exp(-Math.max(0,y)/irisShade[1]);
 // The colour of each ring: the usual one among what is seen of it, rather the darker.
 const ring=[0,1,2].map(()=>new Float32Array(rings));
 const readRings=()=>{
  for(const line of ring)line.fill(NaN);
  for(let b=0;b<rings;b++){
   const list=[];for(let t=0;t<turns;t++)if(good[b*turns+t])list.push((b*turns+t)*3);
   if(list.length<turns*0.08)continue;
   list.sort((p,q)=>lumOf(p)-lumOf(q));
   const part=list.slice(Math.floor(list.length*0.25),Math.max(Math.floor(list.length*0.25)+1,Math.ceil(list.length*0.62)));
   for(let c=0;c<3;c++)ring[c][b]=part.reduce((sum,o)=>sum+tones[o+c],0)/part.length;
  }
  for(let c=0;c<3;c++){
   const first=ring[c].findIndex(Number.isFinite);
   let last=first<0?pupilRGB[c]:ring[c][first];
   for(let b=0;b<rings;b++)ring[c][b]=last=Number.isFinite(ring[c][b])?ring[c][b]:last;
   ring[c].set(gaussLine(ring[c],0.8));
  }
 };
 {
  const seen=tones.slice(),below=new Float32Array(rings*turns);
  for(let b=0;b<rings;b++)for(let t=0;t<turns;t++){const rho=(b+0.5)/ppm,th=t/turns*2*Math.PI;below[b*turns+t]=cy+rho*Math.sin(th)-topAt(cx+rho*Math.cos(th))}
  // The right shade is the one without which every ring is most even all around.
  const logs=[];
  for(let b=Math.round(0.36*rings);b<rings-Math.round(0.9*ppm);b++){
   const list=[];for(let t=0;t<turns;t+=2){const k=b*turns+t,o=k*3;if(good[k])list.push([Math.log(Math.max(0.02,0.3*seen[o]+0.59*seen[o+1]+0.11*seen[o+2])),below[k]])}
   if(list.length<20)continue;
   const mid=list.map(v=>v[0]).sort((p,q)=>p-q)[list.length>>1];
   logs.push(list.filter(v=>Math.abs(v[0]-mid)<0.7));
  }
  let least=Infinity;
  if(logs.length>5)for(let depth=0;depth<=0.9;depth+=0.05)for(let reach=0.6;reach<=1.8;reach+=0.2){
   let miss=0,all=0;
   for(const list of logs){
    let a=0,q=0;for(const [v,d] of list){const e=v-Math.log(1-depth*Math.exp(-d/reach))/2.2;a+=e;q+=e*e}
    miss+=q-a*a/list.length;all+=list.length;
   }
   miss=miss/all+0.001*depth*depth;
   if(miss<least){least=miss;irisShade[0]=depth;irisShade[1]=reach}
  }
  for(let k=0;k<below.length;k++){const up=Math.pow(shadeAt(below[k]),-1/2.2);for(let c=0;c<3;c++)tones[k*3+c]=Math.min(1,seen[k*3+c]*up)}
  readRings();
 }
 // Nothing within the pupil is lighter than its edge: that would be a reflection.
 for(let b=Math.round(0.42*rings);b>=0;b--)for(let c=0;c<3;c++)ring[c][b]=Math.min(ring[c][b],ring[c][b+1]+0.004);
 const irisLum=b=>Math.max(0.03,0.3*ring[0][b]+0.59*ring[1][b]+0.11*ring[2][b]);
 // Small specks of light around the catchlight go with it.
 for(let b=0;b<rings;b++)for(let t=0;t<turns;t++){const k=b*turns+t;if(lumOf(k*3)>1.4*irisLum(b)+0.05&&tones[k*3+2]>1.3*ring[2][b]+0.05)good[k]=0}
 // Dirty is what differs from its ring over a whole patch. Fibres are finer than that.
 // A reflection adds the same light to all colours, a shade takes some from all of them.
 const low=new Float32Array(rings*turns),veil=new Float32Array(rings*turns),cast=new Float32Array(rings*turns*3);
 {
  const from=new Float32Array(rings*turns),grey=new Float32Array(rings*turns),n=good.slice();
  for(let b=0;b<rings;b++)for(let t=0;t<turns;t++){
   const k=b*turns+t;if(!good[k])continue;
   from[k]=lumOf(k*3)-irisLum(b);grey[k]=Math.min(tones[k*3]-ring[0][b],tones[k*3+1]-ring[1][b],tones[k*3+2]-ring[2][b]);
  }
  const smear=(src,reachT,reachB)=>{
   const mid=new Float32Array(rings*turns),out=new Float32Array(rings*turns);
   for(let b=0;b<rings;b++){const w=Math.max(1,Math.min(reachT*4,Math.round(reachT*rings*0.6/(b+1))));for(let t=0;t<turns;t++){let sum=0;for(let d=-w;d<=w;d++)sum+=src[b*turns+(t+d+turns)%turns];mid[b*turns+t]=sum}}
   for(let t=0;t<turns;t++)for(let b=0;b<rings;b++)for(let d=-reachB;d<=reachB;d++)if(b+d>=0&&b+d<rings)out[b*turns+t]+=mid[(b+d)*turns+t];
   return out;
  };
  const top=smear(from,5,2),haze=smear(grey,5,2),all=smear(n,5,2);
  for(let c=0;c<3;c++){const one=smear(n.map((v,k)=>v*(tones[k*3+c]-ring[c][Math.floor(k/turns)])),5,2);for(let k=0;k<n.length;k++)if(all[k]>0)cast[k*3+c]=one[k]/all[k]}
  for(let k=0;k<low.length;k++)if(all[k]>0){low[k]=top[k]/all[k];veil[k]=haze[k]/all[k]}
 }
 const pale=smooth01(0.22,0.42,irisLum(Math.floor(0.7*rings)));
 let clean=new Float32Array(rings*turns);
 for(let b=0;b<rings;b++)for(let t=0;t<turns;t++){
  const k=b*turns+t,own=irisLum(b)+0.06;
  // Light on one side of the iris has the colour of the iris, a window mirrored in front
  // of it has its own. In a dark iris even a faint mirror image counts.
  const hue=Math.log(Math.max(0.01,cast[k*3]+0.01)/Math.max(0.01,cast[k*3+2]+0.01))-Math.log((ring[0][b]+0.01)/(ring[2][b]+0.01));
  const lit=smooth01(0.5,0.25,Math.abs(hue))*smooth01(0.17,0.26,irisLum(b))*(1-smooth01(0.45,0.7,veil[k]/own));
  const part=Math.max(veil[k]*(1-0.6*lit),-0.6*low[k])/own;
  clean[k]=good[k]*(1-smooth01(0.15+0.21*pale,0.26+0.32*pale,part));
 }
 // Keep a little away from every edge, and blend over it.
 {
  const worn=clean.map((_,k)=>{const b=Math.floor(k/turns),t=k%turns;let least=1;
   for(let e=-2;e<=2;e++)for(let d=-4;d<=4;d++)if(b+e>=0&&b+e<rings)least=Math.min(least,clean[(b+e)*turns+(t+d+turns)%turns]+(b+e>=(r-0.15)*ppm?1:0));
   return good[k]||(b+0.5)/ppm>=r-0.15?least*(b+0.5<(r-0.15)*ppm?1:0):0});
  clean=worn.map((_,k)=>{const b=Math.floor(k/turns),t=k%turns;let sum=0,n=0;
   for(let e=-1;e<=1;e++)for(let d=-4;d<=4;d++)if(b+e>=0&&b+e<rings){sum+=worn[(b+e)*turns+(t+d+turns)%turns];n++}
   return Math.min(worn[k],sum/n)});
 }
 const sure=clean.map((_,k)=>{const b=Math.floor(k/turns),t=k%turns;let sum=0,n=0;
  for(let e=-3;e<=3;e++)for(let d=-14;d<=14;d+=2)if(b+e>=0&&b+e<rings){sum+=clean[(b+e)*turns+(t+d+turns)%turns];n++}
  return smooth01(0.30,0.85,sum/n)});
 const whole=new Float32Array(rings*turns*3);
 // The edge of the pupil is a circle: within it, and just around, only the ring counts.
 let core=0,ends_=0;for(let b=0;b<Math.round(0.12*rings)+1;b++){core+=irisLum(b);ends_++}
 core/=ends_;const outer=irisLum(Math.floor(0.62*rings));
 let pupilAt=0;while(pupilAt<0.6*rings&&irisLum(pupilAt)<core+0.5*(outer-core))pupilAt++;
 if(outer-core<0.03)pupilAt=Math.round(0.3*rings);
 for(let b=0;b<rings;b++){
  const blue=(b+0.5)/ppm<0.55*r?smooth01(1.12,1.4,ring[2][b]/Math.max(0.01,ring[0][b])):0,least=Math.min(ring[0][b],ring[1][b],ring[2][b]);
  for(let t=0;t<turns;t++){
   const k=b*turns+t,half=turns/2,own=clean[k];
   // Clean places stay as photographed. Only near what is filled in does their broad light
   // and colour run out, so that no seam shows; what is taken from elsewhere brings its
   // fibres alone.
   let left=1-own;const sum=[0,1,2].map(c=>own*(tones[k*3+c]-(1-sure[k])*cast[k*3+c])/Math.max(0.01,ring[c][b]));
   // Its mirror images first, then further round.
   for(const from of [half-t,-t,half+t,t+30,t-30,t+60,t-60,t+90,t-90]){
    if(left<=0.002)break;
    const at=b*turns+((from%turns)+turns)%turns,w=left*clean[at];
    if(w<=0)continue;
    for(let c=0;c<3;c++)sum[c]+=w*(tones[at*3+c]-cast[at*3+c])/Math.max(0.01,ring[c][b]);
    left-=w;
   }
   for(let c=0;c<3;c++){
    // The pupil sends back no light: a blue one only mirrors the sky.
    const base=ring[c][b]+0.75*blue*(least*[1.04,1,0.97][c]-ring[c][b]);
    whole[k*3+c]=base*(1+(sum[c]+left-1)*(0.12+0.88*smooth01(pupilAt,pupilAt+4,b)));
   }
  }
 }
 for(let rr=0;rr<PH;rr++)for(let c=0;c<PW;c++){
  const x=x0+(c+0.5)/ppm-cx,y=y0+(rr+0.5)/ppm-cy,rho=Math.hypot(x,y);
  if(rho>r+0.6)continue;
  // Near its edge the ring just inside goes on, a little darker.
  const f=clamp(Math.min(rho,r-0.42)*ppm-0.5,0,rings-1.001),b=Math.floor(f),p=f-b,g=((Math.atan2(y,x)/(2*Math.PI)*turns)%turns+turns)%turns,t=Math.floor(g),q=g-t,t1=(t+1)%turns,edge=1-0.16*smooth01(r-0.45,r+0.3,rho);
  const o=(rr*PW+c)*3,mix4=(from,j)=>(from[(b*turns+t)*3+j]*(1-q)+from[(b*turns+t1)*3+j]*q)*(1-p)+(from[((b+1)*turns+t)*3+j]*(1-q)+from[((b+1)*turns+t1)*3+j]*q)*p;
  // Going round by rings has cost some sharpness; clean places get theirs back.
  const crisp=rho<r-0.45?Math.min(...[b*turns+t,b*turns+t1,(b+1)*turns+t,(b+1)*turns+t1].map(k=>clean[k]*sure[k])):0,up=crisp?Math.pow(shadeAt(y0+(rr+0.5)/ppm-topAt(x+cx)),-1/2.2):0;
  for(let j=0;j<3;j++)iris[o+j]=edge*(mix4(whole,j)+(crisp?crisp*(Math.min(1,rgb[o+j]*up)-mix4(tones,j)):0));
 }

 // The limbus can include a pale strip of the photographed white or
 // tear line. Sample its colour slightly inwards, keeping the disc alpha
 // and the central catchlight residual independent of this correction.
 irisSrc.set(iris);
 // Plate 2 (Catchlight): exact linear-light positive residual inside the eye opening & iris core.
 const spec=new Float32Array(PW*PH*3),specA=new Float32Array(PW*PH);
 for(let rr=0;rr<PH;rr++)for(let c=0;c<PW;c++){
  const x=x0+(c+0.5)/ppm,y=y0+(rr+0.5)/ppm,rho=Math.hypot(x-cx,y-cy),k=rr*PW+c;
  if(rho>r-1.4&&rho<r+0.7){
   const t=smooth01(r-1.4,r+0.45,rho),inset=0.64*t*ppm/rho;
   const u=c-(x-cx)*inset,v=rr-(y-cy)*inset,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
   for(let channel=0;channel<3;channel++){
    const o=3*(j*PW+i)+channel;
    const upper=irisSrc[o]*(1-a)+irisSrc[o+3]*a,lower=irisSrc[o+3*PW]*(1-a)+irisSrc[o+3*PW+3]*a;
    iris[k*3+channel]=((1-b)*upper+b*lower)*(1-0.07*t);
   }
  }
  const wSpec=A[k]*smooth01(0.84*r,0.62*r,rho)*smooth01(topAt(x)+0.15,topAt(x)+0.85,y);
  if(wSpec<=0.01)continue;
  let m=0;
  for(let j=0;j<3;j++){
   const linDiff=Math.max(0,Math.pow(Math.max(0,rgb[k*3+j]),2.2)-Math.pow(Math.max(0,lit0[k*3+j]),2.2))*wSpec;
   const diff=Math.pow(linDiff,1/2.2);
   spec[k*3+j]=diff;if(diff>m)m=diff;
  }
  specA[k]=Math.min(1,m);
 }

 // Reconstruct the skin of the lid up to the eye corners.
 const firstC=[ // up to version 1 of the settings; lines set by hand are moved from it
  // As in the mesh: the upper lid does nearly all of the way and comes to rest
  // along the lower one, in a bow that hangs from corner to corner.
  Math.max(0.09*topC[0]+0.91*botC[0],cy+0.56*r),
  clamp(0.09*topC[1]+0.91*botC[1],-0.18,0.18),
  clamp(0.09*topC[2]+0.91*botC[2],-0.050,-0.0145)
 ];
 // Inner and outer corner of the eye. The two lid curves are fitted around the
 // iris and cross too early; the dark line of the upper lid leads to the real
 // corners, so follow it both ways until it runs out.
 const corner=way=>{ // way: -1 to the nose, 1 to the temple
  const q=[topC[0]-botC[0],(topC[1]-botC[1])*way*side,topC[2]-botC[2]];
  const root=q[2]>0.004?clamp((Math.sqrt(Math.max(0,q[1]*q[1]-4*q[2]*q[0]))-q[1])/(2*q[2]),8.5,13.5):11;
  const most=root+(way<0?5.2:3.2),soft=(x,y)=>{let v=0;for(const d of [-0.3,0,0.3])v+=lum(x,y+d)+lum(x+d,y);return v/6};
  const at=d=>cx+d*way*side,poly=d=>{const u=at(d)-cx;return polyAt(topC,u)};
  let d=6,y=poly(6)-0.2,slope=clamp((poly(6)-poly(5))*1.0,0.25,0.9),strong=0,miss=0,end=null;const seen=[];
  for(;d<=most;d+=0.25){
   let best=-1,by=y+slope*0.25;
   for(let k=way<0?-0.4:-0.8;k<=1.0;k+=0.1){
    const yy=y+slope*0.25+k,l=soft(at(d),yy),back=0.5*(soft(at(d),yy-2.6)+soft(at(d),yy+2.6));
    const c=back-l-0.07*Math.abs(k);
    if(c>best){best=c;by=yy}
   }
   strong=Math.max(strong,best);
   if(best<0.30*strong||best<0.025){if(++miss>=3)break;y+=slope*0.25;continue}
   miss=0;slope=clamp(0.8*slope+0.2*(by-y)/0.25,-0.4,1.3);y=by;seen.push([d,y]);end=[d,y];
  }
  const D=clamp(end?end[0]:root+2.4,root+(way<0?1.2:1.0),most);
  let Y=end?end[1]:poly(Math.min(root,10.5))+0.6;
  const mid=0.5*(polyAt(topC,root*way*side)+polyAt(botC,root*way*side));
  Y=clamp(Y,mid+(way<0?0.8:-3.2),mid+(way<0?4.6:2.0));
  return [at(D),way<0?Y:Y+1.0];
 };
 const canthus=[hint?[cx+hint[0]*side,cy+hint[1]]:corner(-1),corner(1)];
 // A shut eye is a bow that hangs from corner to corner. The upper lid passes over the
 // edge of the lower one and rests a little below it, deepest just outside the middle,
 // however far the open eye is drawn up at the temple. Its end lies below the corner of
 // the open eye and not at the tip of the liner.
 const lowest=clamp(Math.max(botC[0]+0.5,canthus[0][1]+0.9),botC[0]+0.1,botC[0]+2.2);
 const closing=[[...canthus[0]],[cx+side*Math.min(Math.abs(canthus[1][0]-cx),14.6),clamp(canthus[1][1]+2.2,lowest-3.3,lowest-1.3)]];
 const bend=clamp(-0.92*(lowest-closing[1][1])/Math.pow(Math.abs(closing[1][0]-cx),2),-0.030,-0.009);
 const closeC=[lowest,-4*bend*side,bend];
 // A lid curve that ends in both corners and stays level beyond them.
 const meet=(c,x,ends=canthus,bow=false)=>{
  const way=(x-cx)*side<0?0:1,[kx,ky]=ends[way],reach=Math.abs(kx-cx),d=Math.min(Math.abs(x-cx),reach),s=Math.sign(x-cx);
  const from=c[2]>0?6:way?4:1.5,flat=way?0.42:1;
  if(d<=from)return polyAt(c,x-cx);
  const span=reach-from,t=(d-from)/span,p=polyAt(c,s*from),m=s*(c[1]+2*c[2]*s*from)*span,e=ky-p,a=1-t;
  if(bow)return p+m*t+(e-m)*t*t;
  return p*(1+2*t)*a*a+m*t*a*a+ky*t*t*(3-2*t)-flat*e*t*t*a;
 };
 const lidU=u=>{const a=Math.abs(u);return Math.sign(u)*(a<=9.5?a:9.5+2.8*(1-Math.exp(-(a-9.5)/2.8)))};
 const topCurve=x=>meet(topC,x);
 const botCurve=x=>meet(botC,x);
 const contactAt=x=>{
  return meet(closeC,x,closing,true);
 };
 // The opening itself, column by column. The two curves fitted around the iris leave the
 // lids towards both corners: they would cut the iris off there, or let the white of the
 // ball show over the lid. So each line follows the edge the picture shows, as one
 // unbroken path near its curve.
 const skinness=k=>rgb[k*3]-rgb[k*3+2],trace=(line,score,most)=>{
  const c0=clamp(col(Math.min(canthus[0][0],canthus[1][0])),2,PW-3),c1=clamp(col(Math.max(canthus[0][0],canthus[1][0])),2,PW-3),span=Math.round(most*ppm),n=2*span+1;
  let cost=new Float32Array(n).fill(0);const back=[];
  for(let c=c0;c<=c1;c++){
   const x=x0+(c+0.5)/ppm,at=line(x),from=new Int8Array(n),next=new Float32Array(n);
   for(let q=0;q<n;q++){
    let top=-Infinity;
    for(let d=-2;d<=2;d++){const v=(cost[q+d]??-Infinity)-0.05*d*d;if(v>top){top=v;from[q]=d}}
    const off=(q-span)/ppm;next[q]=top+score(c,x,at+off)-0.012*off*off;
   }
   cost=next;back.push(from);
  }
  const out=new Float32Array(PW).fill(NaN);
  let q=cost.indexOf(Math.max(...cost));
  for(let c=c1;c>=c0;c--){out[c]=line(x0+(c+0.5)/ppm)+(q-span)/ppm;q+=back[c-c0][q]}
  const raw=out.slice();
  for(let c=c0;c<=c1;c++){let sum=0,all=0;for(let d=-5;d<=5;d++)if(Number.isFinite(raw[c+d])){const w=Math.exp(-d*d/12.5);sum+=w*(raw[c+d]-line(x0+(c+d+0.5)/ppm));all+=w}out[c]=line(x0+(c+0.5)/ppm)+sum/all}
  return out;
 };
 const band=(c,y,a,b,f)=>{let sum=0,n=0;for(let d=a;d<=b;d+=1/ppm){const j=row(y+d);if(j<0||j>=PH)continue;sum+=f(j*PW+c);n++}return n?sum/n:0};
 // Below: from white or iris to skin, which is much redder.
 const under=trace(botCurve,(c,x,y)=>Math.max(-0.1,Math.min(0.35,band(c,y,0.1,0.7,skinness)-band(c,y,-0.7,-0.1,skinness))),2.2);
 // Above: from the dark line of the lashes to white. Before the iris both are dark, and
 // the fitted curve knows best.
 // Unless it runs over skin: there it has to come down to the iris.
 const irisSkin=ring[0][Math.round(0.7*rings)]-ring[2][Math.round(0.7*rings)];
 const over_=trace(topCurve,(c,x,y)=>{
  const beside=smooth01(0.2,1.2,Math.hypot(x-cx,y-cy)-r);
  // Below the line there must be white, or the path would jump to the far side of the lashes.
  const below=band(c,y,0.1,0.6,k=>W[k]),edge=Math.max(-0.1,Math.min(0.35,0.8*(below-band(c,y,-0.6,-0.1,k=>W[k]))));
  return beside*(edge>0?edge*(0.15+0.85*smooth01(0.25,0.6,below/scleraW)):edge)-(1-beside)*(0.06*(y-topAt(x))**2+0.8*Math.max(0,band(c,y,0,0.5,skinness)-irisSkin-0.06));
 },2.2);
 const inX=canthus[0][0],outX=canthus[1][0];
 for(let c=0;c<PW;c++){
  const x=x0+(c+0.5)/ppm,t=over_[c],b=under[c];
  // The inner corner with its red flesh stays as it is.
  const ends=smooth01(2.2,3.6,(inX-x)*side*-1)*smooth01(0.2,1.2,(outX-x)*side);
  for(let rr=0;rr<PH;rr++){
   const y=y0+(rr+0.5)/ppm,k=rr*PW+c;
   if(!Number.isFinite(t)||!Number.isFinite(b)||b<=t+0.05){A[k]=0;continue}
   A[k]=ends*smooth01(t-0.40,t+0.20,y)*smooth01(b+0.25,b-0.25,y);
   hairless[k]=y<t+0.35&&Math.hypot(x-cx,y-cy)>r+0.15?smooth01(0.14,0.30,L[k]):1;
  }
 }
 soften();

 // Skin tone of this very photo, from the cheek under the eye. Every hair test is
 // relative to it, so a dim or warm photo is not mistaken for hair.
 const cheekPix=[];
 for(let y=cy+r+2.4;y<=cy+r+6.4;y+=0.5)for(let x=cx-r-3;x<=cx+r+3;x+=0.6){
  const c=col(x),rr=row(y);
  if(c>=0&&c<PW&&rr>=0&&rr<PH)cheekPix.push(rr*PW+c);
 }
 cheekPix.sort((a,b)=>L[a]-L[b]);
 const cheekAt=cheekPix[Math.floor(cheekPix.length*0.6)]??0;
 const cheekTone=[rgb[cheekAt*3],rgb[cheekAt*3+1],rgb[cheekAt*3+2]],skinTone=Math.max(0.08,L[cheekAt]);

 // Side hair hanging over an outer corner stays in front of the lid. It is a
 // column dark both above and below the eye that reaches in from the side;
 // brows, lashes, a fringe above or the iris itself never qualify.
 const lidOpen=new Float32Array(PW).fill(1);
 for(const dir of locks?[-side]:[-1,1])for(let x=dir*23.6;(x-cx)*dir>r+2.5;x-=dir/ppm){
  const band=(a,b)=>{const v=[];for(let y=a;y<=b;y+=0.5)v.push(lum(x,clamp(y,y0+0.2,y0+EYE_PATCH.h-0.2)));return v.sort((p,q)=>p-q)[v.length>>1]};
  if(band(cy+5.4,cy+9)>0.56*skinTone||band(cy-1.5,cy+3)>0.56*skinTone)break;
  lidOpen[clamp(col(x),0,PW-1)]=0;
 }
 const openSrc=lidOpen.slice();
 for(let c=0;c<PW;c++){
  let sum=0,n=0;
  for(let k=-8;k<=8;k++){sum+=openSrc[clamp(c+k,0,PW-1)];n++}
  lidOpen[c]=Math.min(openSrc[c],smooth01(0.35,1,sum/n));
 }

 // Strands and brows that must stay in front, pixel by pixel: dark areas wider
 // than a lash that enter from the top or the sides. The lid line is not one.
 const inLid=(x,y)=>x>lidMin-1&&x<lidMax+1&&y>Math.min(polyAt(topC,lidU(x-cx)),topC[0]+0.5)-3&&y<Math.max(polyAt(botC,lidU(x-cx)),polyAt(topC,lidU(x-cx))+3)+2;
 const thick=new Uint8Array(PW*PH),front=new Uint8Array(PW*PH),queue=[];
 for(let rr=2;rr<PH-2;rr++)for(let c=2;c<PW-2;c++){
  const x=x0+(c+0.5)/ppm,y=y0+(rr+0.5)/ppm;
  if(Math.hypot(x-cx,y-cy)<r+1)continue;
  let dark=1;
  for(let a=-2;a<=2&&dark;a++)for(let b=-2;b<=2;b++)if(L[(rr+a)*PW+c+b]>0.55*skinTone){dark=0;break}
  if(dark)thick[rr*PW+c]=inLid(x,y)?2:1;
 }
 const reachHair=(rr,c)=>{const k=rr*PW+c;if(thick[k]===1&&!front[k]){front[k]=1;queue.push(k)}};
 for(let c=0;c<PW;c++)reachHair(2,c);
 for(let rr=0;rr<PH;rr++){reachHair(rr,2);reachHair(rr,PW-3)}
 while(queue.length){
  const k=queue.pop(),rr=Math.floor(k/PW),c=k%PW;
  for(const [a,b] of [[1,0],[-1,0],[0,1],[0,-1]]){const i=rr+a,j=c+b;if(i>=0&&i<PH&&j>=0&&j<PW)reachHair(i,j)}
 }
 // Across the lid itself only a lock clearly wider than liner or a winged lash
 // counts.
 const strand=front.slice(),R5=[];
 for(let a=-5;a<=5;a++)for(let b=-5;b<=5;b++)if(a*a+b*b<=26)R5.push([a,b]);
 for(let rr=5;rr<PH-5;rr++)for(let c=5;c<PW-5;c++){
  if(thick[rr*PW+c]!==2)continue;
  let wide=1;for(const [a,b] of R5)if(L[(rr+a)*PW+c+b]>0.55*skinTone){wide=0;break}
  if(wide)thick[rr*PW+c]=3;
 }
 // It must come in from right above and leave below, straight or outward.
 for(let c=5;c<PW-5;c++){
  const x=x0+(c+0.5)/ppm,out=x<cx?-1:1;
  let first=-1,last=-1;
  for(let rr=0;rr<PH;rr++)if(inLid(x,y0+(rr+0.5)/ppm)){if(first<0)first=rr;last=rr}
  if(first<0)continue;
  const near=(rr,lo,hi)=>{for(let b=lo;b<=hi;b++)for(let a=-3;a<=3;a++){const i=rr+a,j=c+b*out;if(i>=0&&i<PH&&j>=0&&j<PW&&front[i*PW+j])return true}return false};
  if(!near(first-3,-5,5)||!near(last+3,-6,34))continue;
  for(let rr=first;rr<=last;rr++)if(thick[rr*PW+c]===3)for(const [a,b] of R5){
   const i=rr+a,j=c+b;if(i>=0&&i<PH&&j>=0&&j<PW)strand[i*PW+j]=1;
  }
 }
 // Hair at the outer corner that is known as such lies on a layer of its own (see
 // hairMatte): the lid runs on below it.
 if(locks)for(let rr=0;rr<PH;rr++)for(let c=0;c<PW;c++)if((x0+(c+0.5)/ppm-cx)*side>11.5)strand[rr*PW+c]=0;
 const lidPaint=new Float32Array(PW*PH).fill(1);
 for(let rr=0;rr<PH;rr++)for(let c=0;c<PW;c++){
  if(!strand[rr*PW+c])continue;
  for(let a=-5;a<=5;a++)for(let b=-5;b<=5;b++){
   const i=rr+a,j=c+b;if(i<0||j<0||i>=PH||j>=PW)continue;
   const k=i*PW+j;lidPaint[k]=Math.min(lidPaint[k],smooth01(2.4,5.4,Math.hypot(a,b)));
  }
 }
 for(let k=0;k<PW*PH;k++)lidPaint[k]=Math.min(lidPaint[k],lidOpen[k%PW]);
 for(const [step,span,count] of [[1,PW,PH],[PW,PH,PW]]){
  const src=lidPaint.slice();
  for(let l=0;l<count;l++)for(let i=0;i<span;i++){
   const base=step===1?l*PW:l;let sum=0;
   for(let d=-5;d<=5;d++)sum+=src[base+clamp(i+d,0,span-1)*step];
   lidPaint[base+i*step]=sum/11;
  }
 }

 const skinLow=new Float32Array(PW*3),skinHigh=new Float32Array(PW*3);
 const sampleCleanBand=(xCenter,yLo,yHi)=>{
  const cand=[];
  for(let sy=yLo;sy<=yHi;sy+=0.5){
   for(let sx=xCenter-2.6;sx<=xCenter+2.6;sx+=0.5){
    const c=col(sx),rr=row(sy);
    if(c<0||c>=PW||rr<0||rr>=PH)continue;
    const k=rr*PW+c;
    // Reject dark hair bangs / mascara lash tips while preserving warm outer eyeshadow tone
    if(L[k]<0.62*skinTone)continue;
    cand.push({l:L[k],r:rgb[k*3],g:rgb[k*3+1],b:rgb[k*3+2]});
   }
  }
  if(cand.length<6)return null;
  cand.sort((a,b)=>a.l-b.l);
  const pick=cand[Math.min(cand.length-1,Math.floor(cand.length*0.68))];
  return [pick.r,pick.g,pick.b];
 };
 const rawLow=new Float32Array(PW*3),rawHigh=new Float32Array(PW*3),lows=[],highs=[];
 for(let c=0;c<PW;c++){
  const x=x0+(c+0.5)/ppm,t=Math.min(topCurve(x),contactAt(x));
  const lo=sampleCleanBand(x,Math.max(y0+0.5,t-7.6),Math.max(y0+1.4,t-3.8));
  const hi=sampleCleanBand(x,Math.max(y0+0.5,t-11.0),Math.max(y0+2.0,t-6.2));
  lows.push(lo);highs.push(hi);
 }
 // Columns fully covered by a fringe borrow from the nearest visible skin.
 for(const [list,out] of [[lows,rawLow],[highs,rawHigh]]){
  for(let c=0;c<PW;c++){
   let a=c,b=c;while(a>=0&&!list[a])a--;while(b<PW&&!list[b])b++;
   const p=list[a]||list[b]||(list===highs?lows.find(Boolean):null)||cheekTone,q=list[b]||p,t=b>a&&a>=0&&b<PW?(c-a)/(b-a):0;
   for(let j=0;j<3;j++)out[c*3+j]=p[j]+(q[j]-p[j])*t;
  }
 }
 for(let c=0;c<PW;c++){
  const c0=Math.max(0,c-14),c1=Math.min(PW-1,c+14),cnt=c1-c0+1;
  for(let j=0;j<3;j++){
   let sl=0,sh=0;
   for(let k=c0;k<=c1;k++){sl+=rawLow[k*3+j];sh+=rawHigh[k*3+j]}
   skinLow[c*3+j]=sl/cnt;skinHigh[c*3+j]=sh/cnt;
  }
 }
 // Measure actual clean-skin micro-grain amplitude below lower lashes, then synthesize
 // non-repeating aperiodic isotropic pore grain across PW x PH (zero mirror-tile diamonds).
 const poreDiffs=[];
 for(let gy=cy+r+4.8;gy<=Math.min(y0+EYE_PATCH.h-1.2,cy+r+7.6);gy+=0.6){
  for(let gx=cx-r;gx<=cx+r;gx+=0.6){
   const g0=lum(gx,gy);
   if(g0<0.42)continue;
   const gAvg=0.25*(lum(gx+0.4,gy)+lum(gx-0.4,gy)+lum(gx,gy+0.4)+lum(gx,gy-0.4));
   const d=Math.abs(g0-gAvg);
   if(d<0.022)poreDiffs.push(d);
  }
 }
 poreDiffs.sort((a,b)=>a-b);
 const poreAmp=clamp((poreDiffs.length?poreDiffs[Math.floor(poreDiffs.length*0.65)]:0.007)*1.25,0.004,0.014);
 const rawNoise=new Float32Array(PW*PH);
 let pSeed=side<0?135791:246813;
 for(let i=0;i<PW*PH;i++){
  pSeed=(pSeed*16807)%2147483647;
  rawNoise[i]=(pSeed/2147483647)-0.5;
 }
 const poreField=new Float32Array(PW*PH);
 for(let rr=0;rr<PH;rr++){
  const r0=Math.max(0,rr-1),r1=Math.min(PH-1,rr+1);
  for(let c=0;c<PW;c++){
   const c0=Math.max(0,c-1),c1=Math.min(PW-1,c+1);
   const blur=(rawNoise[r0*PW+c0]+2*rawNoise[r0*PW+c]+rawNoise[r0*PW+c1]
    +2*rawNoise[rr*PW+c0]+4*rawNoise[rr*PW+c]+2*rawNoise[rr*PW+c1]
    +rawNoise[r1*PW+c0]+2*rawNoise[r1*PW+c]+rawNoise[r1*PW+c1])/16;
   const hp=rawNoise[rr*PW+c]*0.55+blur*0.85;
   poreField[rr*PW+c]=hp*poreAmp*2.1;
  }
 }
 const lidSkin=new Float32Array(PW*PH*3);
 for(let rr=0;rr<PH;rr++){
  const y=y0+(rr+0.5)/ppm;
  for(let c=0;c<PW;c++){
   const x=x0+(c+0.5)/ppm,k=rr*PW+c;
   const t=Math.min(topCurve(x),contactAt(x)),closedY=contactAt(x);
   const vLid=clamp((y-(t-4.8))/Math.max(2.6,closedY-(t-4.8)),0,1);
   const rhoN=Math.hypot((x-cx)/(r+3.6),(y-(cy+0.8))/(r+2.8));
   const dome=1+0.018*Math.max(0,1-rhoN*rhoN)-0.022*smooth01(0.74,1.0,vLid);
   const gr=poreField[k];
   for(let j=0;j<3;j++){
    const base=skinHigh[c*3+j]+(skinLow[c*3+j]-skinHigh[c*3+j])*vLid;
    lidSkin[k*3+j]=clamp(base*dome+gr,0,1);
   }
  }
 }

 // Rasterize tapered, outward-tilted, gently curved eyelashes along contactAt(x)
 // (adapted from GNM-FACS-Rig margin.mjs lashFan) from nasal lash start to outer 눈끝.
 const lashInk=new Float32Array(PW*PH);let lashFull=0.7;
 const xNasal=side<0?Math.min(lidMax-1.4,cx+r+4.8):Math.max(lidMin+1.4,cx-r-4.8);
 const xTemporal=side<0?lidMin+0.9:lidMax-0.9;
 const lashSpanMM=Math.abs(xTemporal-xNasal);
 if(lashSpanMM>6){
  let seed=side<0?48271:91813;
  const rand=()=>((seed=(seed*16807)%2147483647)/2147483647);
  // How dark and long they are is taken from the lashes of the open eye: mascara shows
  // there as ink above the edge of the lid.
  let ink=0,seen=0;
  for(let x=cx-r*1.3;x<=cx+r*1.3;x+=0.35)for(let up=0.9;up<=2.9;up+=0.4){
   const back=0.5*(lum(x-0.9,topCurve(x-0.9)-up)+lum(x+0.9,topCurve(x+0.9)-up));
   ink+=clamp(1-lum(x,topCurve(x)-up)/Math.max(0.05,back),0,1);seen++;
  }
  let edge_=0,edges=0;for(let x=cx-r;x<=cx+r;x+=0.5){edge_+=clamp(1-Math.min(lum(x,topCurve(x)),lum(x,topCurve(x)-0.4))/Math.max(0.05,skinW||0.6),0,1);edges++}
  const full=clamp(0.35+4.5*ink/Math.max(1,seen)+0.45*edge_/Math.max(1,edges),0.45,1);
  lashFull=full;
  // They grow in small bunches whose tips lean together.
  const COUNT=112,bunch=Array.from({length:30},()=>rand()-0.5);
  for(let n=0;n<COUNT;n++){
   // f=0 at nasal end, f=1 at temporal outer end (눈끝)
   const f=0.02+0.96*(n+rand())/COUNT,g=Math.min(29,Math.floor(f*30)),lean=bunch[g];
   const rx=xNasal+(xTemporal-xNasal)*f;
   const ry=contactAt(rx)+(rand()-0.5)*0.16;
   // From a shut lid they hang down and forward and turn up at the tips: short beside the
   // nose, longest outside the middle, fanning out to the temple.
   const len=(3.4+rand()*2.7)*(0.42+0.70*smooth01(0.0,0.58,f))*(1-0.20*smooth01(0.88,1.0,f))*(0.62+0.38*full);
   const tilt=-0.16+1.12*f+0.42*lean+0.22*(rand()-0.5);
   const curl=-(0.10+rand()*0.22)*(0.4+f);
   const alpha=(0.42+0.40*rand())*full*smooth01(0.0,0.16,f)*(1-0.15*smooth01(0.92,1.0,f));
   const steps=Math.max(8,Math.ceil(len*ppm*1.8));
   for(let s=0;s<=steps;s++){
    const t=s/steps;
    const hx=rx+side*len*t*(tilt-curl*t);
    // Store distance from the lash root curve. The live margin can
    // change with blink or manual edits without detaching the tips.
    const hy=ry+len*t*(0.94-0.16*f-0.20*t*t)-contactAt(hx);
    const radMM=0.19-0.10*t;
    const cMid=col(hx),rMid=row(hy),radPx=Math.ceil(radMM*ppm+1.2);
    for(let dr=-radPx;dr<=radPx;dr++){
     const rr2=rMid+dr;if(rr2<0||rr2>=PH)continue;
     const py=y0+(rr2+0.5)/ppm;
     for(let dc=-radPx;dc<=radPx;dc++){
      const cc2=cMid+dc;if(cc2<0||cc2>=PW)continue;
      const px=x0+(cc2+0.5)/ppm;
      const d2=((px-hx)*(px-hx)+(py-hy)*(py-hy))/(radMM*radMM);
      if(d2>3.2)continue;
      const a=alpha*(1-0.70*t*t)*Math.exp(-d2)*0.34;
      const idx=rr2*PW+cc2;
      lashInk[idx]=Math.min(1,lashInk[idx]+a*(1-lashInk[idx]));
     }
    }
   }
  }
 }

 return {lashFull,canthus,closing,firstC,cx,cy,r,sclera,scleraW,skinW,irisMed,topC,botC,closeC,xMin,xMax,lidMin,lidMax,lidOpen,lidPaint,A,scl,iris,disc,spec,specA,lidSkin,lashInk,irisShade,samples:{tu,ty,bu,by}};
}

// One stable network per eye in unrolled globe coordinates (mm). Deposit
// tapered, branching paths into the atlas once, never per animation frame.
function scleraVessels(eye){
 const {x0,y0,w,h,ppm}=EYE_PATCH,W=w*ppm,H=h*ppm,out=new Uint8Array(W*H);
 let seed=eye?38141:73013;
 const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
 function vessel(x,y,dir,length,slope,strength,depth){
  let drift=0;
  const n=Math.ceil(length*ppm*2),branch=Math.floor(n*(0.32+0.38*random()));
  for(let i=0;i<n;i++){
   const t=i/n,u=(x-x0)*ppm-0.5,v=(y-y0)*ppm-0.5;
   const radius=0.44+0.42*strength*(1-t),power=strength*(1-smooth01(0.55,1,t));
   for(let r=Math.max(0,Math.floor(v)-2);r<=Math.min(H-1,v+2);r++){
    for(let c=Math.max(0,Math.floor(u)-2);c<=Math.min(W-1,u+2);c++){
     const d2=(c-u)**2+(r-v)**2,k=r*W+c;
     out[k]=Math.max(out[k],Math.round(255*power*Math.exp(-0.5*d2/(radius*radius))));
    }
   }
   if(depth&&i===branch){
    const fork=(random()<0.5?-1:1)*(0.3+0.42*random());
    vessel(x,y,dir,length*(0.28+0.25*random()),slope+fork,strength*0.67,depth-1);
   }
   drift=0.86*drift+0.52*(random()-0.5);
   x+=dir*length/n;y+=(slope+drift)*length/n;
  }
 }
 for(const side of [-1,1])for(let i=0;i<10;i++){
  const y=(i-4.5)*1.6+random()-0.5,x=14+random()*6;
  vessel(side*x,y,-side,x-5-random()*4,-0.055*y+0.4*(random()-0.5),0.52+random()*0.48,2);
 }
 return out;
}

const EYE_COLS=5;
// Build an RGBA atlas: columns = [sclera+aperture, cleanIris+disc, catchlight, cleanLidSkin+hairOpening, vessels], rows = [left, right].
// The fifth tile keeps vessels in alpha. Its RGB channels are free for
// temple shadow, skin reconstruction boundary and nearby strands. These
// masks stay in photo coordinates while the eyelid moves under the hair.
function templeMasks(atlas,{eyes,axes},{matte,w,h}){
 const {x0,y0,w:width,h:height,ppm}=EYE_PATCH,W=width*ppm,H=height*ppm;
 if(atlas.length!==2*W*H*EYE_COLS*4)return;
 // The atlas is sRGB. Store coverage so texture samples decode to linear weights.
 const encode=v=>Math.round(255*(v<=0.0031308?12.92*v:1.055*v**(1/2.4)-0.055));
 for(let e=0;e<2;e++){
  const hair=new Float32Array(W*H),fill=new Float32Array(W*H);
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){
   const x=x0+(i+0.5)/ppm,y=y0+(j+0.5)/ppm;
   const u=Math.floor(w*(eyes[2*e]+axes[0]*x+axes[2]*y)),v=Math.floor(h*(1-eyes[2*e+1]-axes[1]*x-axes[3]*y));
   if(u<0||u>=w||v<0||v>=h)continue;
   const k=4*(v*w+u);
   hair[j*W+i]=matte[k]/255;
   fill[j*W+i]=matte[k+1]/255;
  }
  const blur=(a,r)=>meanWH(meanWH(a,W,H,r),W,H,r);
  const soft=blur(hair,3*ppm),near=blur(hair,4),swap=blur(fill,2*ppm);
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){
   const k=j*W+i,o=4*((e*H+j)*W*EYE_COLS+4*W+i);
   atlas[o]=encode(smooth01(0.005,0.46,soft[k]));
   atlas[o+1]=encode(smooth01(0.002,0.24,swap[k]));
   atlas[o+2]=encode(near[k]);
  }
 }
}

// The fold of a double eyelid as the open eye shows it: a dark line that runs above the
// edge of the lid from one corner to the other, bright skin on both sides of it. depth is
// the darkening as a share of that skin, 0 without a fold; sure says how much of the line
// is there, 0 to 0.06; at, tilt and bow give its height over the edge in millimetres,
// along k from -FOLD_ENDS to FOLD_ENDS. The line is often thin and close to the lashes, so
// it counts by its length, and no single lash or strand can add much.
const FOLD_REACH=1.5,FOLD_ENDS=1.6,FOLD_USUAL={depth:0,sure:0,at:2.6,tilt:0,bow:2};
function lidFold(rgb,PW,PH,{topC,cx,r}){
 const {x0,y0,ppm}=EYE_PATCH,N=41,STEP=0.1,LOW=0.4,M=92;
 const lum=(x,y)=>{
  const fx=(x-x0)*ppm-0.5,fy=(y-y0)*ppm-0.5,c=Math.floor(fx),q=Math.floor(fy),ax=fx-c,ay=fy-q;
  if(c<0||q<0||c+1>=PW||q+1>=PH)return NaN;
  const at=(i,j)=>{const k=(j*PW+i)*3;return 0.2*rgb[k]+0.5*rgb[k+1]+0.3*rgb[k+2]};
  return (at(c,q)*(1-ax)+at(c+1,q)*ax)*(1-ay)+(at(c,q+1)*(1-ax)+at(c+1,q+1)*ax)*ay;
 };
 // How much darker each spot is than the skin over and under it.
 const dips=new Float32Array(N*M).fill(NaN),column=new Float32Array(M);
 for(let n=0;n<N;n++){
  const u=(n/(N-1)*2-1)*FOLD_ENDS*r*FOLD_REACH,edge=topC[0]+topC[1]*u+topC[2]*u*u;
  for(let m=0;m<M;m++)column[m]=lum(cx+u,edge-LOW-m*STEP);
  for(let m=10;m<M-10;m++){
   let over=-Infinity,under=-Infinity;
   for(let i=5;i<=10;i++){over=Math.max(over,column[m+i]);under=Math.max(under,column[m-i])}
   const skin=Math.min(over,under),line=Math.min(column[m-1],column[m],column[m+1]);
   dips[n*M+m]=(skin-line)/Math.max(0.08,skin);
  }
 }
 let best=FOLD_USUAL;
 const along=[];
 for(let at=1.2;at<=7;at+=0.2)for(let tilt=-1.6;tilt<=1.61;tilt+=0.2)for(let bow=-1.6;bow<=3.61;bow+=0.4){
  let sum=0,seen=0;
  along.length=0;
  for(let n=0;n<N;n++){
   const k=(n/(N-1)*2-1)*FOLD_ENDS,up=at+tilt*k+bow*k*k,m=Math.round((up-LOW)/STEP);
   if(up<1.1||m>=M)continue;
   const dip=dips[n*M+m];
   if(!Number.isFinite(dip))continue;
   seen++;sum+=Math.max(0,Math.min(0.06,dip));along.push(dip);
  }
  const sure=sum/N;
  if(seen<36||sure<=best.sure)continue;
  best={sure,at,tilt,bow,depth:Math.max(0,along.slice().sort((a,b)=>a-b)[along.length>>1])};
 }
 return best.sure<0.012?{...best,depth:0}:best;
}
// How deep the fold is unless set by hand, 0 to 1. Whether there is one shows in both eyes
// together; once there is, even a fine one is a real fold with skin hanging over it.
const autoFold=atlas=>{
 const mean=key=>[0,1].reduce((s,e)=>s+(atlas.lids[e].fold?.[key]||0)/2,0);
 return Math.round(100*smooth01(0.0215,0.0275,mean('sure'))*(0.6+0.3*smooth01(0.02,0.14,mean('depth'))))/100;
};
// Per groove: start and end along the lid (inner to outer), height at
// each end (fold to lashes), bow, break along the path, width in mm, weight.
// Add shorter branches towards the outer corner without shifting earlier lines.
const LID_WRINKLES=[
 [0.08,0.97, 0.39,0.53, -0.065,0.63,0.160,1.00],
 [0.23,1.02, 0.68,0.56,  0.052,0.28,0.140,0.91],
 [0.42,1.04, 0.36,0.21, -0.046,0.48,0.125,0.88],
 [0.10,0.78, 0.59,0.79,  0.135,0.65,0.115,0.78],
 [0.58,1.05, 0.64,0.84,  0.030,0.46,0.120,0.88],
 [0.19,0.64, 0.36,0.30, -0.115,0.28,0.100,0.70],
 [0.57,0.99, 0.41,0.37, -0.040,0.53,0.108,0.86],
 [0.31,0.80, 0.46,0.53,  0.035,0.46,0.105,0.72],
 [0.70,1.05, 0.27,0.14, -0.047,0.00,0.105,0.83],
 [0.69,1.03, 0.80,0.62,  0.067,0.00,0.098,0.80],
 [0.12,0.42, 0.43,0.68, -0.045,0.00,0.103,0.72],
 [0.73,1.06, 0.40,0.56, -0.038,0.00,0.095,0.79]
];
const lidVectors=offset=>LID_WRINKLES.map(row=>'vec4('+row.slice(offset,offset+4).map(v=>v.toFixed(3)).join(',')+')').join(',\n');
// Follow the depth of the main fold until the fine lines are set independently.
const autoLidWrinkles=fold=>Math.round(2*smooth01(0,0.85,fold));
const foldLine=lid=>{const f=lid.fold||FOLD_USUAL;return [f.at,f.tilt,f.bow]};
function eyeAtlas(pixels,W,H,{eyes,axes},hair=null){
 const patches=[],found=[],known=[];
 const {x0,y0,w,h,ppm}=EYE_PATCH,PW=w*ppm,PH=h*ppm,COLS=EYE_COLS;
 const data=new Uint8Array(PW*COLS*PH*2*4),params=[],lids=[],spans=[],debug=[];
 for(let e=0;e<2;e++){
  const side=e===0?-1:1;
  const cu=eyes[e*2],cv=eyes[e*2+1],rgb=new Float32Array(PW*PH*3),locks=hair?new Uint8Array(PW*PH):null;
  for(let rr=0;rr<PH;rr++)for(let c=0;c<PW;c++){
   const x=x0+(c+0.5)/ppm,y=y0+(rr+0.5)/ppm;
   const u=cu+x*axes[0]+y*axes[2],v=cv+x*axes[1]+y*axes[3];
   if(hair){
    const [l,t,r,b]=hair.box,i=Math.floor((u-l)/(r-l)*hair.w),j=Math.floor((1-v-t)/(b-t)*hair.h);
    if(i>=0&&j>=0&&i<hair.w&&j<hair.h)locks[rr*PW+c]=hair.data[j*hair.w+i];
   }
   const fx=Math.min(W-1.001,Math.max(0,u*W-0.5)),fy=Math.min(H-1.001,Math.max(0,(1-v)*H-0.5));
   const ix=Math.floor(fx),iy=Math.floor(fy),ax=fx-ix,ay=fy-iy;
   for(let j=0;j<3;j++){
    const p=(yy,xx)=>pixels[(yy*W+xx)*4+j];
    rgb[(rr*PW+c)*3+j]=((p(iy,ix)*(1-ax)+p(iy,ix+1)*ax)*(1-ay)+(p(iy+1,ix)*(1-ax)+p(iy+1,ix+1)*ax)*ay)/255;
   }
  }
  patches.push(rgb);known.push(locks);found.push(analyzeEye(rgb,PW,PH,side,null,locks));
 }
 // Both inner corners sit alike. Where they disagree, the trail that ended
 // sooner has lost the lid line and takes its mirror image from the other eye.
 const inner=found.map((a,e)=>[(a.canthus[0][0]-a.cx)*(e?1:-1),a.canthus[0][1]-a.cy]);
 if(Math.hypot(inner[0][0]-inner[1][0],inner[0][1]-inner[1][1])>1.5){
  const e=inner[0][0]>inner[1][0]?0:1; // nasal is negative
  found[e]=analyzeEye(patches[e],PW,PH,e?1:-1,inner[1-e],known[e]);
 }
 for(let e=0;e<2;e++){
  const a=found[e],vessels=scleraVessels(e);
  // Catchlight alpha has room for the lash fan. Reserve its first mm
  // for the one-dimensional hair guard, outside the fan's footprint.
  const plates=[[0,a.scl,a.A],[1,a.iris,a.disc],[2,a.spec,a.lashInk],[3,a.lidSkin,a.lidPaint]];
  for(let rr=0;rr<PH;rr++)for(let c=0;c<PW;c++){
   const k=rr*PW+c;
   data[((e*PH+rr)*PW*COLS+4*PW+c)*4+3]=vessels[k];
   for(const [plate,src,al] of plates){
    const o=(((e*PH+rr)*PW*COLS)+plate*PW+c)*4;
    for(let j=0;j<3;j++)data[o+j]=Math.round(Math.min(1,Math.max(0,src[k*3+j]))*255);
    data[o+3]=Math.round((plate===2&&rr<ppm?a.lidOpen[c]:al[k])*255);
   }
  }
  // Use the fourth eye parameter for missing catchlight strength. Keep
  // bright existing reflections intact, only supply light for a dark iris.
  const peak=a.specA.reduce((m,v)=>Math.max(m,v),0);
  params.push([a.cx,a.cy,a.r,1-smooth01(0.24,0.68,peak)]);
  lids.push({top:a.topC,bot:a.botC,close:a.closeC,canthus:a.canthus,ends:a.closing,first:a.firstC,lash:a.lashFull,shade:a.irisShade,fold:lidFold(patches[e],PW,PH,a)});
  spans.push(a.lidMin,a.lidMax);
  debug.push({cx:a.cx,cy:a.cy,r:a.r,sclera:+a.sclera.toFixed(3),scleraW:+a.scleraW.toFixed(3),skinW:+a.skinW.toFixed(3),irisMed:+a.irisMed.toFixed(3),topC:a.topC,botC:a.botC,closeC:a.closeC,xMin:+a.xMin.toFixed(2),xMax:+a.xMax.toFixed(2),lidMin:+a.lidMin.toFixed(2),lidMax:+a.lidMax.toFixed(2),n:a.samples.tu.length});
 }
 return {data,width:PW*COLS,height:PH*2,params,lids,spans,debug};
}

// The shape of the closed eye. Found in the photograph, or set by hand: per eye
// (left in the picture first) the inner corner, the height in the middle and the
// outer corner, in the millimetres of that eye with y pointing down.
function autoEyelids(atlas){
 return [0,1].map(e=>{
  const {close,canthus,ends:[inner,outer]=canthus}=atlas.lids[e];
  return {inner:[...inner],mid:close[0],outer:[...outer]};
 });
}
// How far each point may leave the place found in the photograph.
const LID_REACH={inner:[5,5],mid:6,outer:[6,6]};
function clampEyelids(value,atlas){
 const given=value?.eyes,ok=n=>typeof n==='number'&&Number.isFinite(n);
 if(!Array.isArray(given)||given.length!==2||!given.every(e=>e&&ok(e.mid)&&[e.inner,e.outer].every(q=>Array.isArray(q)&&q.length===2&&q.every(ok))))return null;
 const near=(v,at,reach)=>Math.round(Math.max(at-reach,Math.min(at+reach,v))*100)/100;
 const level=(v,top)=>ok(v)?Math.round(Math.max(0,Math.min(top,v))*100)/100:1;
 // Older saves used a 0–1 strength. Keep zero off and a positive setting visible.
 const count=ok(value.wrinkleCount)?Math.round(Math.max(0,Math.min(LID_WRINKLES.length,value.wrinkleCount))):
  ok(value.wrinkles)?(value.wrinkles<=0?0:Math.max(1,Math.round(4*Math.min(1,value.wrinkles)))):null;
 const auto=autoEyelids(atlas),pair=(q,at,reach)=>q.map((v,k)=>near(v,at[k],reach[k]));
 // Version 1 was set against the line of that time. What was moved by hand stays moved.
 const from=value.version!==1?null:atlas.lids.map((l,i)=>l.first&&{inner:auto[i].inner.map((v,k)=>v-l.canthus[0][k]),mid:auto[i].mid-l.first[0],outer:auto[i].outer.map((v,k)=>v-l.canthus[1][k])});
 const eyes=given.map((e,i)=>from?.[i]?{inner:e.inner.map((v,k)=>v+from[i].inner[k]),mid:e.mid+from[i].mid,outer:e.outer.map((v,k)=>v+from[i].outer[k])}:e);
 return {version:2,
  eyes:eyes.map((e,i)=>({inner:pair(e.inner,auto[i].inner,LID_REACH.inner),mid:near(e.mid,auto[i].mid,LID_REACH.mid),outer:pair(e.outer,auto[i].outer,LID_REACH.outer)})),
  lash:level(value.lash,1.5),volume:level(value.volume,2),fold:ok(value.fold)?level(value.fold,1):autoFold(atlas),
  ...(count!=null?{wrinkleCount:count}:{}),
  ...(ok(value.wrinkleDepth)?{wrinkleDepth:level(value.wrinkleDepth,2)}:{}),
  ...(typeof value.mask==='string'&&value.mask&&value.mask.length<=LID_MASK_CHARS?{mask:value.mask}:{})};
}
// Painted by hand, per eye: where clean lid skin has to cover the photograph (up
// to 32) and where the photograph has to stay (down to -32). A map in eye
// millimetres, both eyes side by side, stored as runs of equal cells.
const LID_MASK={x:-26,y:-20,w:52,h:36,ppm:4};
const MASK_W=LID_MASK.w*LID_MASK.ppm*2,MASK_H=LID_MASK.h*LID_MASK.ppm,MASK_SIZE=MASK_W*MASK_H,LID_MASK_CHARS=200000;
const emptyLidMask=()=>new Int8Array(MASK_SIZE);
function encodeLidMask(mask){
 if(!mask.some(Boolean))return '';
 const size=mask.length;let s='';
 for(let i=0;i<size;){
  let n=1;
  while(n<255&&i+n<size&&mask[i+n]===mask[i])n++;
  s+=String.fromCharCode(n,mask[i]+32);i+=n;
 }
 return btoa(s);
}
const decodeLidMask=text=>decodeMask(text,MASK_SIZE,LID_MASK_CHARS);
function decodeMask(text,size,most){
 const mask=new Int8Array(size);
 if(typeof text!=='string'||!text||text.length>most)return mask;
 let s='';
 try{s=atob(text)}catch{return mask}
 let i=0;
 for(let k=0;k+1<s.length;k+=2){
  const n=s.charCodeAt(k),v=s.charCodeAt(k+1)-32;
  if(!n||v<-32||v>32||i+n>size)return new Int8Array(size);
  mask.fill(v,i,i+n);i+=n;
 }
 return i===size?mask:new Int8Array(size);
}
// One dab of the brush between two points. reach collects how strongly this
// stroke covers each cell, so going over a place twice does not add up.
function dabLidMask({mask,base,reach},e,from,to,{radius,soft,target},{x,y,w,h,ppm,stride=MASK_W}=LID_MASK){
 const W=w*ppm,H=h*ppm,off=e*W,dx=to[0]-from[0],dy=to[1]-from[1],len=dx*dx+dy*dy;
 const lo=(v,o)=>Math.max(0,Math.floor((v-radius-o)*ppm)),hi=(v,o,n)=>Math.min(n-1,Math.ceil((v+radius-o)*ppm));
 const core=radius*(1-soft);
 for(let r=lo(Math.min(from[1],to[1]),y);r<=hi(Math.max(from[1],to[1]),y,H);r++)
  for(let c=lo(Math.min(from[0],to[0]),x);c<=hi(Math.max(from[0],to[0]),x,W);c++){
   const px=x+(c+0.5)/ppm,py=y+(r+0.5)/ppm,t=len?Math.max(0,Math.min(1,((px-from[0])*dx+(py-from[1])*dy)/len)):0;
   const d=Math.hypot(px-from[0]-t*dx,py-from[1]-t*dy);
   if(d>=radius)continue;
   const q=d<=core?1:1-(d-core)/(radius-core),a=q*q*(3-2*q),k=r*stride+off+c;
   if(a<=reach[k])continue;
   reach[k]=a;mask[k]=Math.round(base[k]+(target-base[k])*a);
  }
}
function paintLidTexture(texture,mask){
 const px=texture.image.data;
 for(let i=0;i<MASK_SIZE;i++){px[i*4]=mask[i]>0?mask[i]*255/32:0;px[i*4+1]=mask[i]<0?-mask[i]*255/32:0}
 texture.needsUpdate=true;
}
function lidMaskTexture(T,text){
 const texture=new T.DataTexture(new Uint8Array(MASK_SIZE*4).fill(255),MASK_W,MASK_H,T.RGBAFormat);
 texture.minFilter=texture.magFilter=T.LinearFilter;
 paintLidTexture(texture,decodeLidMask(text));
 return texture;
}
// Everything the shader needs for the closed lids; value null means automatic.
function eyelidShape(atlas,value=null){
 const auto=autoEyelids(atlas),set=clampEyelids(value,atlas);
 const bow=(e,cx)=>{ // slope and curvature of the parabola through the three points
  const a=e.inner[0]-cx,b=e.outer[0]-cx,p=(e.inner[1]-e.mid)/a,q=(e.outer[1]-e.mid)/b,c=(q-p)/(b-a);
  return [p-c*a,c];
 };
 const eyes=(set?.eyes||auto),close=eyes.map((e,i)=>{
  const c=atlas.lids[i].close,cx=atlas.params[i][0];
  if(!set)return [...c];
  // Only the change is added, so the first touch never makes the line jump.
  const now=bow(e,cx),was=bow(auto[i],cx);
  return [c[0]+e.mid-auto[i].mid,c[1]+now[0]-was[0],Math.max(-0.09,Math.min(-0.0005,c[2]+now[1]-was[1]))];
 });
 const fold=set?.fold??autoFold(atlas);
 return {close,ends:eyes.map(e=>[...e.inner,...e.outer]),look:[set?.lash??1,set?.volume??1,fold],
  wrinkleCount:set?.wrinkleCount??autoLidWrinkles(fold),autoWrinkles:set?.wrinkleCount==null,
  wrinkleDepth:set?.wrinkleDepth??1,eyes:eyes.map(e=>({inner:[...e.inner],mid:e.mid,outer:[...e.outer]})),custom:Boolean(set)};
}
// Height of the closed line at x, for the guide drawn while editing. Mirrors
// lidLine() in the shader.
function closedLineAt(close,ends,cx,side,x){
 const nose=(x-cx)*side<0,kx=nose?ends[0]:ends[2],ky=nose?ends[1]:ends[3];
 const reach=Math.abs(kx-cx),d=Math.min(Math.abs(x-cx),reach),s=Math.sign(x-cx),from=nose?1.5:4;
 const at=u=>close[0]+close[1]*u+close[2]*u*u;
 if(d<=from)return at(s*d);
 const span=reach-from,t=(d-from)/span,a=1-t,q=at(s*from),m=s*(close[1]+2*close[2]*s*from)*span;
 // One even bend into the corner: it hangs like a bow and never turns level again.
 return q+m*t+(ky-q-m)*t*t;
}

// Small features of the face set by hand. fold and plump run from -1 (smoothed
// away) over 0 (as photographed) to 1. Dimples are placed in the millimetres of
// the mouth frame, y pointing down.
const DEFAULT_SKIN=Object.freeze({bump:1,roughness:0,gloss:1,softness:0,lipGloss:0});
const MAX_DIMPLES=6;
// ---------------------------------------------------------------------------
// The fold from the wing of the nose past the corner of the mouth. Most of it is
// already in the photograph; a smile has to deepen that one, not one of our own.
// ---------------------------------------------------------------------------
const CREASE_TOP=-44,CREASE_STEP=5,CREASE_NODES=12,CREASE_POINTS=4;
const ramp=(a,b,v)=>{const t=Math.max(0,Math.min(1,(v-a)/(b-a)));return t*t*(3-2*t)};
// Where the fold of a face without one would form, mm beside the mouth at height y (down).
const plainCrease=(y,half)=>{const c=Math.max(0,Math.min(1,(y+25)/31.5));return 18.5+(half-10)*(1-(1-c)**1.3)};
// at(x,y): the photograph around the mouth in mm, x right and y down.
// Gives for both sides the distance from the middle and how deep it is, 0 to 1.
function findCreases(at,half){
 const H=0.25,X0=6,Y0=-54,NX=201,NY=289,rows=117,cols=141,X=k=>12+k*H,Y=r=>-46+r*0.5;
 const blur=(from,mm)=>{
  const R=Math.ceil(2.3*mm/H),w=Array.from({length:2*R+1},(_,k)=>Math.exp(-0.5*((k-R)*H/mm)**2)),sum=w.reduce((a,b)=>a+b);
  for(const [sx,sy] of [[1,0],[0,1]]){
   const o=new Float32Array(from.length);
   for(let j=0;j<NY;j++)for(let i=0;i<NX;i++){
    let v=0;
    for(let k=-R;k<=R;k++)v+=w[k+R]*from[Math.max(0,Math.min(NY-1,j+k*sy))*NX+Math.max(0,Math.min(NX-1,i+k*sx))];
    o[j*NX+i]=v/sum;
   }
   from=o;
  }
  return from;
 };
 return [-1,1].map(side=>{
  const raw=new Float32Array(NX*NY);
  for(let j=0;j<NY;j++)for(let i=0;i<NX;i++){const c=at(side*(X0+i*H),Y0+j*H);raw[j*NX+i]=0.3*c[0]+0.59*c[1]+0.11*c[2]}
  // Pores and single hairs out; what is left over tells a beard from skin.
  const L=blur(raw,0.55),rough=blur(L.map((v,i)=>Math.abs(raw[i]-v)),1.4);
  const cell=(x,y)=>Math.max(0,Math.min(NY-1,Math.round((y-Y0)/H)))*NX+Math.max(0,Math.min(NX-1,Math.round((x-X0)/H)));
  const l=(x,y)=>L[cell(x,y)],middle=a=>a.sort((p,q)=>p-q)[a.length>>1];
  const tone=Math.max(0.02,Float32Array.from(L).sort()[L.length*0.6|0]),cheek=[];
  for(let y=-45;y<=-22;y+=1.5)for(let x=30;x<=46;x+=2)cheek.push(rough[cell(x,y)]);
  const grain=middle(cheek)/tone;
  // How much darker than the skin on both sides, along a short piece of the line.
  const V=new Float32Array(rows*cols);
  for(let r=0;r<rows;r++)for(let k=0;k<cols;k++){
   const x=X(k),y=Y(r),off=x-plainCrease(y,half),free=ramp(half+3,half+6,x+Math.max(0,-y-5)*0.9);
   if(off<-7||off>17||free<=0)continue; // the corner of the mouth has a shadow of its own
   let best=0;
   for(const lean of [0.15,0.6,1.1]){
    const n=Math.hypot(1,lean),nx=1/n,ny=-lean/n,tx=lean/n,ty=1/n;
    let v=0;
    for(let q=-2;q<=2;q++){
     const cx=x+tx*q*1.1,cy=y+ty*q*1.1;
     if(l(cx+nx*3,cy+ny*3)<0.62*tone||l(cx-nx*2.4,cy-ny*2.4)<0.66*tone)continue; // hair, the edge of the face
     const c=l(cx,cy);
     let d=0;
     for(const far of [1.6,2.8])d=Math.max(d,Math.min(l(cx+nx*far,cy+ny*far),l(cx-nx*far,cy-ny*far))-c);
     v+=Math.min(0.08,(d+0.25*Math.max(0,l(cx+nx*2,cy+ny*2)-l(cx-nx*2,cy-ny*2)))/Math.max(0.05,c))/5;
    }
    best=Math.max(best,v);
   }
   const h=rough[cell(x,y)]/tone;
   V[r*cols+k]=best*free*(1-ramp(1.2*grain+0.012,1.5*grain+0.030,h));
  }
  // The best unbroken line that leaves the nose and runs down and out. The wing of the
  // nose has a groove too, but that one does not run outwards.
  const S=new Float32Array(rows*cols),B=new Int16Array(rows*cols);
  for(let r=0;r<rows;r++)for(let k=0;k<cols;k++){
   const o=r*cols+k,off=X(k)-plainCrease(Y(r),half);
   let top=r?-1e9:0;
   if(r)for(let m=Y(r)<-9?1:-1;m<=(Y(r)<-3?3:2);m++){
    const a=k-m;
    if(a<0||a>=cols)continue;
    const v=S[o-cols-m]-0.004*(m-1)*(m-1);
    if(v>top){top=v;B[o]=a}
   }
   S[o]=top+V[o]-0.0004*Math.max(0,off-12,-off-5)**2-0.00001*off*off;
  }
  let k=0;
  for(let i=1;i<cols;i++)if(S[(rows-1)*cols+i]>S[(rows-1)*cols+k])k=i;
  const path=[],deep=[];
  for(let r=rows-1;r>=0;r--){path[r]=X(k);deep[r]=V[r*cols+k];k=B[r*cols+k]}
  // Is it a fold at all? What counts is the piece that has left the nose.
  let own=0;
  for(let r=0;r<rows;r++)if(Y(r)>=-26&&Y(r)<=-12)own+=deep[r]/29;
  const sure=ramp(0.020,0.036,own);
  const x=[],depth=[];
  for(let n=0;n<CREASE_NODES;n++){
   const y=CREASE_TOP+n*CREASE_STEP;
   let sw=0,sx=0,gw=0,gd=0;
   for(let r=0;r<rows;r++){
    const g=Math.exp(-0.5*((Y(r)-y)/2.6)**2),w=g*(deep[r]+0.002);
    sw+=w;sx+=w*(path[r]-plainCrease(Y(r),half));gw+=g;gd+=g*deep[r];
   }
   // Towards the ends it runs out; below the corner of the mouth it is another line.
   x.push(plainCrease(y,half)+ramp(0,0.4,sure)*sx/sw);
   depth.push(sure*ramp(0.008,0.045,gd/gw)*ramp(8,-5,y));
  }
  return {x,depth,own};
 });
}
// The same for a photograph as canvas pixels. Without one: the plain line, no depth.
function creaseLines(pixels,features){
 if(!features)return null;
 const none=()=>({x:Array.from({length:CREASE_NODES},(_,n)=>plainCrease(CREASE_TOP+n*CREASE_STEP,features.half)),depth:Array(CREASE_NODES).fill(0)});
 if(!pixels)return [none(),none()];
 const {px,w,h}=pixels,[a,b,c,d]=features.axes,[u,v]=features.mouth;
 return findCreases((x,y)=>{
  const fx=Math.max(0,Math.min(w-1.01,(u+a*x+c*y)*w-0.5)),fy=Math.max(0,Math.min(h-1.01,(1-v-b*x-d*y)*h-0.5)),i=Math.floor(fx),j=Math.floor(fy),p=fx-i,q=fy-j,o=(j*w+i)*4,e=o+w*4;
  return [0,1,2].map(n=>((px[o+n]*(1-p)+px[o+4+n]*p)*(1-q)+(px[e+n]*(1-p)+px[e+4+n]*p)*q)/255);
 },features.half);
}
// Points of the line at rest, to be moved by hand, from the nose down.
function creasePoints({x,depth}){
 const first=depth.findIndex(v=>v>0.3),top=first<0?-32:Math.max(-42,Math.min(-28,CREASE_TOP+first*CREASE_STEP));
 return Array.from({length:CREASE_POINTS},(_,i)=>{const y=top+(-2-top)*i/(CREASE_POINTS-1),k=(y-CREASE_TOP)/CREASE_STEP,n=Math.floor(k);return [x[n]+(x[n+1]-x[n])*(k-n),y]});
}
// The line through points set by hand; there it is as deep as asked.
function creaseThrough(points){
 const p=points.map(q=>[Math.abs(q[0]),q[1]]).sort((a,b)=>a[1]-b[1]),x=[],depth=[],last=p.length-1;
 const slope=i=>i?i<last?(p[i+1][0]-p[i-1][0])/Math.max(1,p[i+1][1]-p[i-1][1]):(p[i][0]-p[i-1][0])/Math.max(1,p[i][1]-p[i-1][1]):(p[1][0]-p[0][0])/Math.max(1,p[1][1]-p[0][1]);
 for(let n=0;n<CREASE_NODES;n++){
  const y=CREASE_TOP+n*CREASE_STEP;
  if(y<=p[0][1])x.push(p[0][0]+slope(0)*(y-p[0][1]));
  else if(y>=p[last][1])x.push(p[last][0]+slope(last)*(y-p[last][1]));
  else{
   let i=0;while(y>p[i+1][1])i++;
   const h=Math.max(0.5,p[i+1][1]-p[i][1]),t=(y-p[i][1])/h,u=1-t;
   x.push((1+2*t)*u*u*p[i][0]+t*u*u*h*slope(i)+t*t*(3-2*t)*p[i+1][0]-t*t*u*h*slope(i+1));
  }
  depth.push(ramp(6,0,p[0][1]-y)*ramp(6,0,y-p[last][1]));
 }
 return {x,depth};
}
// How the muscles of a smile pull, 1 is the ordinary smile: corners of the mouth out and
// up, the cheeks up, and how far the fold deepens.
const SMILE={out:[0,1.6],up:[0,1.3],cheek:[0,2],crease:[0,2]};
function clampSmile(value){
 if(!value||typeof value!=='object')return null;
 const out={};
 for(const [k,[lo,hi]] of Object.entries(SMILE)){const v=value[k];out[k]=typeof v==='number'&&Number.isFinite(v)?Math.round(Math.max(lo,Math.min(hi,v))*100)/100:1}
 return Object.values(out).some(v=>v!==1)?out:null;
}
function clampCreases(value){
 if(!value||typeof value!=='object')return null;
 const out={};
 for(const [k,s] of [['left',-1],['right',1]]){
  const p=value[k];
  if(!Array.isArray(p)||p.length!==CREASE_POINTS||!p.every(q=>Array.isArray(q)&&q.length===2&&q.every(Number.isFinite)))continue;
  out[k]=p.map(([x,y])=>[s*Math.round(Math.max(8,Math.min(56,s*x))*100)/100,Math.round(Math.max(-50,Math.min(16,y))*100)/100]).sort((a,b)=>a[1]-b[1]);
 }
 return out.left||out.right?out:null;
}

// face.glasses: glasses in the photograph, see glasses.mjs. mask: what was painted, 1 to 32
// is glasses, -32 to -1 is not. off: they stay on the skin. lift: how far in front of the
// nose they sit, 0 to 2; 1 is where glasses usually do.
function clampGlasses(value){
 if(!value||typeof value!=='object')return null;
 const out={};
 if(typeof value.mask==='string'&&value.mask&&decodeMotionMask(value.mask).some(Boolean))out.mask=value.mask;
 if(value.off===true)out.off=true;
 if(Number.isFinite(value.lift)){const lift=Math.round(Math.max(0,Math.min(2,value.lift))*100)/100;if(lift!==1)out.lift=lift}
 return Object.keys(out).length?out:null;
}
function clampFace(value){
 if(!value||typeof value!=='object')return null;
 const num=(v,lo,hi,none)=>typeof v==='number'&&Number.isFinite(v)?Math.round(Math.max(lo,Math.min(hi,v))*100)/100:none;
 const dimples=(Array.isArray(value.dimples)?value.dimples:[]).filter(d=>d&&[d.x,d.y].every(v=>typeof v==='number'&&Number.isFinite(v))).slice(0,MAX_DIMPLES)
  .map(d=>({x:num(d.x,-60,60),y:num(d.y,-60,60),size:num(d.size,1,8,3),depth:num(d.depth,0,1,0.6)}));
 const out={version:1,fold:num(value.fold,-1,1,0),plump:num(value.plump,-1,1,0),veins:num(value.veins,0,1,0),dimples,smileOnly:value.smileOnly===true};
 const v=value.skin;
 if(v&&typeof v==='object'){
  const skin={bump:num(v.bump,0,2,1),roughness:num(v.roughness,-1,1,0),gloss:num(v.gloss,0,2,1),softness:num(v.softness,0,1,0),lipGloss:num(v.lipGloss,0,1,0)};
  if(Object.keys(DEFAULT_SKIN).some(k=>skin[k]!==DEFAULT_SKIN[k]))out.skin=skin;
 }
 const form=clampForm(value.form);if(form)out.form=form;
 const teeth=clampTeeth(value.teeth);if(teeth)out.teeth=teeth;
 const rig=clampRig(value.rig);if(rig)out.rig=rig;
 const outline=clampOutline(value.outline);if(outline)out.outline=outline;
 const smile=clampSmile(value.smile);if(smile)out.smile=smile;
 const creases=clampCreases(value.creases);if(creases)out.creases=creases;
 if(typeof value.motionMask==='string'&&value.motionMask.length<=MOTION_CHARS&&value.motionMask)out.motionMask=value.motionMask;
 const glasses=clampGlasses(value.glasses);if(glasses)out.glasses=glasses;
 const talk=num(value.talk,0.5,2,1);if(talk!==1)out.talk=talk;
 return out.smile||out.creases||out.glasses||out.motionMask||out.outline||out.talk||out.fold||out.plump||out.veins||out.skin||out.form||out.teeth||out.rig||dimples.length?out:null;
}
// creases: what creaseLines() found in the photograph.
function faceUniforms(T,value,creases=null){
 const u={uCrease:{value:Array.from({length:CREASE_NODES},()=>new T.Vector4(200,200,0,0)),found:creases},uSmileMove:{value:new T.Vector4(1,1,1,1)},uLipGloss:{value:0},uSkinParams:{value:new T.Vector4()},uFold:{value:0},uVeins:{value:0},uPlump:{value:0},uDimpleSmile:{value:0},uDimples:{value:Array.from({length:MAX_DIMPLES},()=>new T.Vector4())}};
 setFaceUniforms(u,value);
 return u;
}
function setFaceUniforms(u,value){
 const f=clampFace(value),skin=f?.skin||DEFAULT_SKIN;
 u.uLipGloss.value=skin.lipGloss;
 u.uSkinParams.value.set(skin.bump,skin.roughness,skin.gloss,skin.softness);
 u.uVeins.value=f?.veins||0;u.uFold.value=f?.fold||0;u.uPlump.value=f?.plump||0;u.uDimpleSmile.value=f?.smileOnly?1:0;
 const pull=f?.smile;u.uSmileMove?.value.set(pull?.out??1,pull?.up??1,pull?.cheek??1,pull?.crease??1);
 const found=u.uCrease?.found;
 if(found){
  const [l,r]=['left','right'].map((k,i)=>f?.creases?.[k]?creaseThrough(f.creases[k]):found[i]);
  u.uCrease.value.forEach((v,n)=>v.set(l.x[n],r.x[n],l.depth[n],r.depth[n]));
 }
 u.uDimples.value.forEach((v,i)=>{const d=f?.dimples[i];v.set(d?.x||0,d?.y||0,d?.size||1,d?.depth||0)});
}

// Convenience wrapper for browser Image -> eyeAtlas.
function buildEyeAtlas(img,features,hairMask=null){
 const defLids=[-1,1].map(s=>({top:[-2.6,0,0.036],bot:[7.2,0,-0.020],close:[5.2,0,-0.016],canthus:[[-13.5*s,4.5],[14*s,1]]}));
 const empty={data:new Uint8Array(4),width:1,height:1,params:[[0,1.3,5.5,0],[0,1.3,5.5,0]],lids:defLids,spans:[-20,14,-14,20],hasAtlas:0};
 if(typeof document==='undefined'||!img||!features?.eyes||!features?.axes)return empty;
 const c=document.createElement('canvas');
 c.width=img.width;c.height=img.height;
 const ctx=c.getContext('2d');
 if(!ctx)return empty;
 ctx.drawImage(img,0,0);
 const px=ctx.getImageData(0,0,c.width,c.height).data;
 const at=eyeAtlas(px,c.width,c.height,features,decodeHairMap(hairMask));
 return {...at,hasAtlas:1};
}

// Normalize the canonical /oral dental arch so upper & lower central incisor midlines sit
// at x = 0.00 mm, the raw GNM template's built-in -1.91 deg clockwise incisal cant is
// leveled bilaterally to <0.02mm, and pointed canine cusps tuck into a natural Smile Arc.
function normalizeOralGeometry(oralData){
 if(!oralData?.v||!oralData?.rgb||!oralData?.jaw||oralData._normalized)return oralData;
 const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
 const smooth=(e0,e1,x)=>{const t=clamp((x-e0)/(e1-e0),0,1);return t*t*(3-2*t)};
 const fitCant=(isLower)=>{
  const pts=[];
  for(let i=0;i<oralData.v.length;i++){
   if(oralData.rgb[i][0]<0.85||oralData.v[i][2]<44)continue;
   const lo=Math.hypot(oralData.jaw[i][0],oralData.jaw[i][1],oralData.jaw[i][2])>=1.0;
   if(lo!==isLower)continue;
   pts.push({x:oralData.v[i][0],y:oralData.v[i][1]+49});
  }
  let sumX=0,cntX=0,sXY=0,sXX=0;
  for(const p of pts)if(Math.abs(p.x)<20){sumX+=p.x;cntX++}
  const xMid=cntX>=6?clamp(sumX/cntX,-1.5,1.5):0;
  for(let bx=2.0;bx<=17.0;bx+=2.5){
   const L=pts.filter(p=>Math.abs((p.x-xMid)+bx)<1.5).sort((a,b)=>isLower?b.y-a.y:a.y-b.y);
   const R=pts.filter(p=>Math.abs((p.x-xMid)-bx)<1.5).sort((a,b)=>isLower?b.y-a.y:a.y-b.y);
   if(L.length>=1&&R.length>=1){
    const yL=L.length>=2?0.5*(L[0].y+L[1].y):L[0].y;
    const yR=R.length>=2?0.5*(R[0].y+R[1].y):R[0].y;
    sXY+=bx*(yR-yL)*0.5;
    sXX+=bx*bx;
   }
  }
  return {xMid,slope:sXX>1?clamp(sXY/sXX,-0.08,0.08):0};
 };
 const upC=fitCant(false),loC=fitCant(true);
 for(let i=0;i<oralData.v.length;i++){
  const [x,y0,z]=oralData.v[i];
  const jw=clamp(Math.hypot(oralData.jaw[i][0],oralData.jaw[i][1],oralData.jaw[i][2])/14,0,1);
  const frontW=smooth(18,38,z);
  const xNew=x-((1-jw)*upC.xMid+jw*loC.xMid)*frontW;
  const slope=(1-jw)*upC.slope+jw*loC.slope;
  const canineTuck=1.42*smooth(11.5,18.0,Math.abs(xNew))*(1-jw)*smooth(44,54,z);
  const dy=(-slope*xNew+canineTuck)*frontW;
  const enamelZ=oralData.rgb[i][0]>0.85?0.24*smooth(42,52,z):0;
  oralData.v[i]=[xNew,y0+dy,z+enamelZ];
 }
 // Strip anterior inner-lip socket curtain triangles (GroupMouthSock at z > 41mm) so their
 // dark shared boundary edges never speckle or occlude the upper canine crowns/gums.
 if(Array.isArray(oralData.tri)){
  const frontSock=new Uint8Array(oralData.v.length);
  for(let i=0;i<oralData.v.length;i++){
   if(oralData.rgb[i][0]<0.25&&oralData.v[i][2]>41.0)frontSock[i]=1;
  }
  const cleanTri=[];
  for(let t=0;t<oralData.tri.length;t+=3){
   const a=oralData.tri[t],b=oralData.tri[t+1],c=oralData.tri[t+2];
   if(frontSock[a]||frontSock[b]||frontSock[c])continue;
   cleanTri.push(a,b,c);
  }
  oralData.tri=cleanTri;
 }
 oralData._normalized=true;
 return oralData;
}

// Fit exact 6-DOF 3D dental arch placement (center X/Y at anterior arch centroid z=58.5,
// skull-and-lip coupled roll, damped 3D yaw matching the 2D portrait aperture, gentle
// anatomical Smile-Arc pitch, and arch scale) from backdropMesh UV->XY correspondence.
function fitOralPose(features,seam,bUv,bPos,facing=0,fallbackOral=null,points=null){
 const fb=Array.isArray(fallbackOral)&&fallbackOral.length>=4?fallbackOral:[0,-49,1,1];
 if(!features||!bUv||!bPos||bUv.length<6)return {x:fb[0],y:fb[1],sx:fb[2],sy:fb[3],roll:0,yaw:0,pitch:0.065,pivotZ:58.5};
 const n=Math.min(Math.floor(bUv.length/2),Math.floor(bPos.length/3));
 // Fit local UV->XY affine map weighted to the central facial region so torso/shoulders cannot skew roll.
 const fitAffine=(faceOnly)=>{
  const ATA=[[1e-8,0,0],[0,0,0],[0,0,0]];
  ATA[1][1]=1e-8;ATA[2][2]=1e-8;
  const ATX=[0,0,0],ATY=[0,0,0];
  let cnt=0;
  const step=Math.max(1,Math.floor(n/900));
  for(let i=0;i<n;i+=step){
   const u=bUv[i*2],v=bUv[i*2+1];
   if(faceOnly&&(u<0.20||u>0.80||v<0.18||v>0.82))continue;
   const q=[u,v,1],X=bPos[i*3],Y=bPos[i*3+1];
   cnt++;
   for(let r=0;r<3;r++){
    ATX[r]+=q[r]*X;ATY[r]+=q[r]*Y;
    for(let c=0;c<3;c++)ATA[r][c]+=q[r]*q[c];
   }
  }
  return cnt>=(faceOnly?16:3)?{ATA,ATX,ATY}:null;
 };
 const sys=fitAffine(true)||fitAffine(false);
 if(!sys)return {x:fb[0],y:fb[1],sx:fb[2],sy:fb[3],roll:0,yaw:0,pitch:0.065,pivotZ:58.5};
 const solve3=(M,b)=>{
  const A=M.map((row,i)=>[...row,b[i]]);
  for(let c=0;c<3;c++){
   let m=c;for(let r=c+1;r<3;r++)if(Math.abs(A[r][c])>Math.abs(A[m][c]))m=r;
   [A[c],A[m]]=[A[m],A[c]];
   if(Math.abs(A[c][c])<1e-9)return null;
   for(let r=0;r<3;r++){if(r===c)continue;const f=A[r][c]/A[c][c];for(let k=c;k<=3;k++)A[r][k]-=f*A[c][k]}
  }
  return A.map((row,i)=>row[3]/row[i]);
 };
 const mxC=solve3(sys.ATA,sys.ATX),myC=solve3(sys.ATA,sys.ATY);
 if(!mxC||!myC)return {x:fb[0],y:fb[1],sx:fb[2],sy:fb[3],roll:0,yaw:0,pitch:0.065,pivotZ:58.5};
 const uvToWorld=(u,v)=>[mxC[0]*u+mxC[1]*v+mxC[2],myC[0]*u+myC[1]*v+myC[2]];
 const [a,b,c,d]=features.axes,[mu,mv]=features.mouth,h=features.half;
 const s0=seam?.[0]||0,s1=seam?.[1]||0,s2=seam?.[2]||0;
 const localToWorld=(lx,ly)=>uvToWorld(mu+a*lx+c*ly,mv+b*lx+d*ly);

 const [xL,yL]=localToWorld(-h,s0-s1+s2);
 const [xC,yC]=localToWorld(0,s0);
 const [xR,yR]=localToWorld(h,s0+s1+s2);
 const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
 const seamRoll=Math.atan2(yR-yL,xR-xL);
 const [exL,eyL]=uvToWorld(features.eyes[0],features.eyes[1]);
 const [exR,eyR]=uvToWorld(features.eyes[2],features.eyes[3]);
 const eyeRoll=Math.hypot(exR-exL,eyR-eyL)>12?Math.atan2(eyR-eyL,exR-exL):seamRoll;

 let pts=points;
 if(typeof pts==='string'){try{pts=JSON.parse(pts)}catch{pts=null}}
 let roll=seamRoll;
 let xAnchor=0.65*xC+0.35*0.5*(xL+xR);
 if(Array.isArray(pts)&&pts.length>=5&&Array.isArray(pts[3])&&Array.isArray(pts[4])){
  const [cxL,cyL]=uvToWorld(pts[3][0],1-pts[3][1]);
  const [cxR,cyR]=uvToWorld(pts[4][0],1-pts[4][1]);
  if(Number.isFinite(cxL)&&Number.isFinite(cxR)&&Math.hypot(cxR-cxL,cyR-cyL)>8){
   const cornerRoll=Math.atan2(cyR-cyL,cxR-cxL);
   // Match the rendered upper-lip cutout angle (seamRoll, which already transforms through
   // interocular axes) stabilized by the anatomical mouth-corner axis.
   roll=0.62*seamRoll+0.38*cornerRoll;
   xAnchor=0.58*xC+0.42*0.5*(cxL+cxR);
  }
 }
 // Teeth sit in the skull. Lips are often a little crooked, and teeth that follow them
 // look slanted: the line of the eyes says more about how the head is held.
 if(Math.hypot(exR-exL,eyR-eyL)>12&&Math.abs(roll-eyeRoll)<0.2)roll=0.30*roll+0.70*eyeRoll;
 roll=clamp(roll,-0.40,0.40);

 const facingYaw=Number.isFinite(facing)?Math.asin(clamp(facing,-0.85,0.85)):0;
 let geomYaw=facingYaw;
 let geomPitch=0;
 if(Array.isArray(pts)&&pts.length>=3&&Array.isArray(pts[2])&&pts[2].length===2){
  const [nx,ny]=uvToWorld(pts[2][0],1-pts[2][1]);
  const eyeMidX=0.5*(exL+exR),eyeMidY=0.5*(eyL+eyR);
  // Measure horizontal nose offset relative to the eye-to-mouth facial midline (roll-invariant!)
  const midAtNoseX=0.5*(eyeMidX+xAnchor);
  if(Number.isFinite(nx))geomYaw=clamp((nx-midAtNoseX)/62.0,-0.28,0.28);
  const eyeToMouth=eyeMidY-yC;
  if(Number.isFinite(ny)&&eyeToMouth>25){
   const noseRatio=(eyeMidY-ny)/eyeToMouth;
   geomPitch=clamp((noseRatio-0.555)*0.55,-0.08,0.09);
  }
 }

 // Damp 3D yaw to match the planar 2D mouth cutout in portrait() so one posterior side
 // never swings inward into view while keeping natural 3D incisor perspective.
 const rawYaw=Math.abs(facingYaw)>1e-4?0.65*facingYaw+0.35*geomYaw:geomYaw;
 const yaw=clamp(0.58*rawYaw,-0.20,0.20);
 const pitch=clamp(0.065+geomPitch,-0.04,0.13);
 const chordW=Math.hypot(xR-xL,yR-yL);
 const sx=clamp((chordW/Math.max(0.88,Math.cos(yaw)))/46.8,0.64,1.52);
 const sy=clamp(0.52*(fb[3]||sx)+0.48*sx,0.68,1.36);
 return {x:xAnchor,y:yC,sx,sy,roll,yaw,pitch,pivotZ:58.5};
}

// Heal small interior triangle holes in photoTri from the full mesh, fit a smooth quartic
// jawline envelope y(x) = c0 + c1*(x/50) + c2*(x/50)^2 + c4*(x/50)^4, and compute outer-only fade.
function preparePhotoHeadMesh(pos,normal,neckWeight,lipMask,tri,photoCount,vertCount){
 const baseTri=tri.subarray(0,photoCount);
 const edgeCnt=new Map();
 const eKey=(a,b)=>a<b?a*vertCount+b:b*vertCount+a;
 for(let i=0;i<baseTri.length;i+=3){
  const a=baseTri[i],b=baseTri[i+1],c=baseTri[i+2];
  for(const [u,v] of [[a,b],[b,c],[c,a]]){const k=eKey(u,v);edgeCnt.set(k,(edgeCnt.get(k)||0)+1)}
 }
 const hasLip=lipMask.some(v=>Math.abs(v)>0.05);
 const isLip=v=>hasLip?Math.abs(lipMask[v])>0.05:(Math.abs(pos[v*3])<34&&pos[v*3+1]>-70&&pos[v*3+1]<-24&&pos[v*3+2]>18);

 // Group non-lip open boundary edges into connected components to identify small interior holes.
 const bndAdj=new Map();
 for(const [k,cnt] of edgeCnt){
  if(cnt!==1)continue;
  const a=Math.floor(k/vertCount),b=k-a*vertCount;
  if(isLip(a)&&isLip(b))continue;
  if(!bndAdj.has(a))bndAdj.set(a,[]);
  if(!bndAdj.has(b))bndAdj.set(b,[]);
  bndAdj.get(a).push(b);bndAdj.get(b).push(a);
 }
 const seen=new Set(),comps=[];
 for(const start of bndAdj.keys()){
  if(seen.has(start))continue;
  const comp=[],st=[start];seen.add(start);
  while(st.length){
   const u=st.pop();comp.push(u);
   for(const w of (bndAdj.get(u)||[]))if(!seen.has(w)){seen.add(w);st.push(w)}
  }
  comps.push(comp);
 }
 comps.sort((a,b)=>b.length-a.length);
 const holeVerts=new Set();
 for(let i=1;i<comps.length;i++)if(comps[i].length<45)for(const v of comps[i])holeVerts.add(v);

 // Fit smooth quartic jawline envelope across the lower frontal face vertices.
 const bins=Array.from({length:27},()=>[]);
 const used=new Uint8Array(vertCount);
 for(let i=0;i<baseTri.length;i++)used[baseTri[i]]=1;
 for(let v=0;v<vertCount;v++){
  if(!used[v]||neckWeight[v]>0.34)continue;
  const x=pos[v*3],y=pos[v*3+1],z=pos[v*3+2],nz=normal?normal[v*3+2]:1;
  if(Math.abs(x)>52||y>-48||z<20||nz<0.18)continue;
  const b=Math.min(26,Math.max(0,Math.floor((x+52)/4)));
  bins[b].push({x,y});
 }
 const envX=[],envY=[];
 for(const b of bins){
  if(b.length<2)continue;
  b.sort((p,q)=>p.y-q.y);
  const pick=b[Math.min(b.length-1,Math.floor(b.length*0.10))];
  // Sit 1.4mm inside the outermost triangle tips so per-pixel analytic feather reaches 0
  // strictly inside the triangle interior with zero visible polygon facets/scallops.
  envX.push(pick.x/50);envY.push(pick.y+1.4);
 }
 let jawPoly=[-84.5,0,22,4];
 if(envX.length>=7){
  // Fit y(u) = c0 + c1*u + c2*u^2 + c4*u^4 via ridge least squares
  const M=Array.from({length:4},()=>new Float64Array(5));
  for(let i=0;i<envX.length;i++){
   const u=envX[i],f=[1,u,u*u,u**4];
   for(let r=0;r<4;r++){for(let c=0;c<4;c++)M[r][c]+=f[r]*f[c];M[r][4]+=f[r]*envY[i]}
  }
  for(let r=0;r<4;r++)M[r][r]+=1e-4;
  for(let c=0;c<4;c++){
   let m=c;for(let r=c+1;r<4;r++)if(Math.abs(M[r][c])>Math.abs(M[m][c]))m=r;
   [M[c],M[m]]=[M[m],M[c]];
   for(let r=0;r<4;r++){if(r===c)continue;const f=M[r][c]/M[c][c];for(let k=c;k<=4;k++)M[r][k]-=f*M[c][k]}
  }
  const sol=M.map((row,i)=>row[4]/row[i]);
  if(sol.every(Number.isFinite)){
   jawPoly=[Math.max(-120,Math.min(-70,sol[0])),Math.max(-8,Math.min(8,sol[1])),Math.max(8,Math.min(42,sol[2])),Math.max(-6,Math.min(22,sol[3]))];
  }
 }
 const jawAt=x=>{const u=x/50;return jawPoly[0]+jawPoly[1]*u+jawPoly[2]*u*u+jawPoly[3]*u**4};

 // Restore missing interior-hole triangles (strictly below the lower lip, never bridging lips)
 // and sawtooth notches along the smooth jaw curve.
 const extra=[];
 if(photoCount<tri.length){
  for(let i=photoCount;i<tri.length;i+=3){
   const a=tri[i],b=tri[i+1],c=tri[i+2];
   if(isLip(a)||isLip(b)||isLip(c))continue;
   const xm=(pos[a*3]+pos[b*3]+pos[c*3])/3;
   const ym=(pos[a*3+1]+pos[b*3+1]+pos[c*3+1])/3;
   const zm=(pos[a*3+2]+pos[b*3+2]+pos[c*3+2])/3;
   const nzm=normal?(normal[a*3+2]+normal[b*3+2]+normal[c*3+2])/3:1;
   const nwm=(neckWeight[a]+neckWeight[b]+neckWeight[c])/3;
   if(zm<20||nzm<0.16||nwm>0.36||ym>-56)continue;
   const touchesHole=holeVerts.has(a)||holeVerts.has(b)||holeVerts.has(c);
   if(touchesHole||(Math.abs(xm)<50&&ym>=jawAt(xm)-3.2&&(used[a]+used[b]+used[c])>=1)){
    extra.push(a,b,c);
   }
  }
 }
 let outTri=tri,outPhotoCount=photoCount;
 if(extra.length){
  outTri=new Uint32Array(tri.length+extra.length);
  outTri.set(baseTri,0);
  outTri.set(extra,photoCount);
  outTri.set(tri.subarray(photoCount),photoCount+extra.length);
  outPhotoCount=photoCount+extra.length;
 }

 // Recompute outer-only face fade on the healed photo triangle prefix.
 const active=outTri.subarray(0,outPhotoCount);
 const ec2=new Map(),adj=Array.from({length:vertCount},()=>[]);
 for(let i=0;i<active.length;i+=3){
  const a=active[i],b=active[i+1],c=active[i+2];
  for(const [u,v] of [[a,b],[b,c],[c,a]]){
   const k=eKey(u,v);ec2.set(k,(ec2.get(k)||0)+1);
   adj[u].push(v);adj[v].push(u);
  }
 }
 const bnd2=new Map();
 const lipEdge=new Float32Array(vertCount);
 for(const [k,cnt] of ec2){
  if(cnt!==1)continue;
  const a=Math.floor(k/vertCount),b=k-a*vertCount;
  let nonLip=0;
  for(const v of [a,b]){if(isLip(v))lipEdge[v]=1;else nonLip++}
  if(nonLip===2){
   if(!bnd2.has(a))bnd2.set(a,[]);
   if(!bnd2.has(b))bnd2.set(b,[]);
   bnd2.get(a).push(b);bnd2.get(b).push(a);
  }
 }
 const seen2=new Set(),comps2=[];
 for(const s of bnd2.keys()){
  if(seen2.has(s))continue;
  const comp=[],st=[s];seen2.add(s);
  while(st.length){const u=st.pop();comp.push(u);for(const w of (bnd2.get(u)||[]))if(!seen2.has(w)){seen2.add(w);st.push(w)}}
  comps2.push(comp);
 }
 comps2.sort((a,b)=>b.length-a.length);
 const outerSeeds=comps2[0]||[];
 const dist=new Int8Array(vertCount).fill(-1);
 const q=[];
 for(const v of outerSeeds){dist[v]=0;q.push(v)}
 for(let qi=0;qi<q.length;qi++){
  const u=q[qi],d=dist[u];
  if(d>=5)continue;
  for(const w of adj[u])if(dist[w]===-1){dist[w]=d+1;q.push(w)}
 }
 const fade=new Float32Array(vertCount);
 for(let v=0;v<vertCount;v++){
  const d=dist[v];
  let f=d===0?0:d===1?0.25:d===2?0.55:d===3?0.82:d===4?0.96:1;
  const nw=neckWeight[v];
  if(nw>0.35)f*=1-0.88*smooth01(0.35,0.95,nw);
  fade[v]=f;
 }
 return {tri:outTri,photoCount:outPhotoCount,fade,lipEdge,jawPoly};
}


// ---------------------------------------------------------------------------
// Jaw/neck separation and mesh relief
//
// The photo used to move as one continuous sheet, so the chin dragged the neck
// skin along. The jawline is now a real occlusion edge: the head (in front)
// turns rigidly, while the neck (behind) follows less and fills in the skin
// that the chin uncovers. All coordinates are head-space mm, y up.
// ---------------------------------------------------------------------------
// Where the outline of the head is kept, in head millimetres; see headRim.
const RIM={x:-128,y:-160,size:256,n:384};
const JAW_SPAN=1.6; // LUT half-range, radians from straight down
const JAW_EASE=26; // mm over which the jaw separation fades out
const JAW_N=193;
const RELIEF_N=128,RELIEF_STEP=2;

// Head-space XY is an exact affine function of the photo UV.
function fitUvToHead(uv,pos){
 const M=Array.from({length:3},()=>new Float64Array(5));
 const n=uv.length/2,step=Math.max(1,Math.floor(n/1500));
 for(let i=0;i<n;i+=step){
  const q=[uv[i*2],uv[i*2+1],1];
  for(let r=0;r<3;r++){
   for(let c=0;c<3;c++)M[r][c]+=q[r]*q[c];
   M[r][3]+=q[r]*pos[i*3];M[r][4]+=q[r]*pos[i*3+1];
  }
 }
 for(let c=0;c<3;c++){
  let m=c;for(let r=c+1;r<3;r++)if(Math.abs(M[r][c])>Math.abs(M[m][c]))m=r;
  [M[c],M[m]]=[M[m],M[c]];
  if(Math.abs(M[c][c])<1e-9)return null;
  for(let r=0;r<3;r++){if(r===c)continue;const f=M[r][c]/M[c][c];for(let k=c;k<5;k++)M[r][k]-=f*M[c][k]}
 }
 return [3,4].map(k=>M.map((row,i)=>row[k]/row[i]));
}

// ---------------------------------------------------------------------------
// The fitted head as it really is
//
// GMR reconstructs a head in front of a pinhole camera. The stored XY is where
// each vertex lands in the photograph, so nearer parts are enlarged and farther
// parts shrunk: the ears end up too close together and the skull too narrow.
// That is right for texturing and wrong as a shape. These helpers undo it with
// the camera the fit was made with, which also works for saved avatars.
// ---------------------------------------------------------------------------
// {d: eye distance from the camera, x,y: optical axis, z: eye depth}, all mm.
function photoCamera(data,map,pos,features){
 if(data.lens)return data.lens; // measured by fitLens
 const flat={d:1e6,x:0,y:0,z:0};
 if(data.fitMode!=='gmr-v4'||!map||!features)return flat;
 const w=data.imgWidth,h=data.imgHeight,at=(u,v)=>map.map(m=>m[0]*u+m[1]*v+m[2]);
 const mm=Math.hypot(map[0][0],map[1][0])/w;            // mm per photo pixel
 const focal=Math.hypot(w,h)*Math.sqrt(3)/2;            // same as cropGMRROI
 // Eye joints sit about 12.5 mm behind the cornea.
 let z=0;
 for(const e of [0,2]){
  const [x,y]=at(features.eyes[e],features.eyes[e+1]);let top=-Infinity;
  for(let i=0;i<pos.length;i+=3)if((pos[i]-x)**2+(pos[i+1]-y)**2<16&&pos[i+2]>top)top=pos[i+2];
  if(top===-Infinity)return flat;
  z+=(top-12.5)/2;
 }
 const [x,y]=at(0.5,0.5),d=focal*mm;
 return Number.isFinite(d)&&d>150?{d,x,y,z}:flat;
}

// Photo-plane mm -> real head mm.
function trueShape(pos,cam){
 const out=new Float32Array(pos.length);
 for(let i=0;i<pos.length;i+=3){
  const k=Math.max(0.1,(cam.d-(pos[i+2]-cam.z))/cam.d);
  out[i]=cam.x+(pos[i]-cam.x)*k;out[i+1]=cam.y+(pos[i+1]-cam.y)*k;out[i+2]=pos[i+2];
 }
 return out;
}

function meshNormals(pos,tri){
 const n=new Float32Array(pos.length);
 for(let i=0;i<tri.length;i+=3){
  const [a,b,c]=[tri[i]*3,tri[i+1]*3,tri[i+2]*3];
  const ux=pos[b]-pos[a],uy=pos[b+1]-pos[a+1],uz=pos[b+2]-pos[a+2],vx=pos[c]-pos[a],vy=pos[c+1]-pos[a+1],vz=pos[c+2]-pos[a+2];
  const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;
  for(const k of [a,b,c]){n[k]+=x;n[k+1]+=y;n[k+2]+=z}
 }
 for(let i=0;i<n.length;i+=3){const l=Math.hypot(n[i],n[i+1],n[i+2])||1;n[i]/=l;n[i+1]/=l;n[i+2]/=l}
 return n;
}

// The photograph as a function of head-space mm: pick(x,y) gives sRGB 0..1.
function photoReader(img,map,onPixels,maxSide=1024){
 const det=map?map[0][0]*map[1][1]-map[0][1]*map[1][0]:0;
 if(typeof document==='undefined'||Math.abs(det)<1e-9)return null;
 const c=document.createElement('canvas'),k=Math.min(1,maxSide/Math.max(img.width,img.height));
 c.width=Math.max(1,Math.round(img.width*k));c.height=Math.max(1,Math.round(img.height*k));
 const ctx=c.getContext('2d',{willReadFrequently:true});
 if(!ctx)return null;
 ctx.drawImage(img,0,0,c.width,c.height);
 const px=ctx.getImageData(0,0,c.width,c.height).data;
 onPixels?.(px,c.width,c.height);
 return (x,y)=>{
  const qx=x-map[0][2],qy=y-map[1][2];
  const u=(qx*map[1][1]-qy*map[0][1])/det,v=(qy*map[0][0]-qx*map[1][0])/det;
  const fx=Math.min(c.width-1.01,Math.max(0,u*c.width-0.5)),fy=Math.min(c.height-1.01,Math.max(0,(1-v)*c.height-0.5));
  const ix=Math.floor(fx),iy=Math.floor(fy),s=[0,0,0];
  for(const [ox,oy,w] of [[0,0,(1-fx+ix)*(1-fy+iy)],[1,0,(fx-ix)*(1-fy+iy)],[0,1,(1-fx+ix)*(fy-iy)],[1,1,(fx-ix)*(fy-iy)]]){
   const o=((iy+oy)*c.width+ix+ox)*4;
   for(let j=0;j<3;j++)s[j]+=w*px[o+j]*px[o+3]/65025;
  }
  return s;
 };
}

// Where each ear ends, on the mesh and in the photograph, mm. An ear under hair
// gives null: hair next to the cheek says nothing about the ear behind it.
function earEnds(pick,pos,eyes){
 const mid=[0,1].map(k=>(eyes[0][k]+eyes[1][k])/2);
 const lum=c=>0.3*c[0]+0.59*c[1]+0.11*c[2],warm=c=>(c[0]-c[2])/Math.max(0.05,c[0]);
 const cheek=[-24,-18,18,24].flatMap(x=>[-26,-32].map(y=>pick(mid[0]+x,mid[1]+y))).sort((a,b)=>lum(a)-lum(b))[4];
 const skin=c=>lum(c)>0.38*lum(cheek)&&lum(c)<1.5*lum(cheek)&&warm(c)>0.45*warm(cheek);
 return [-1,1].map(dir=>{
  let mesh=null;const ends=[];
  for(let y=mid[1]-40;y<=mid[1]+8;y+=2){
   let far=null;
   for(let i=0;i<pos.length;i+=3){
    if(Math.abs(pos[i+1]-y)>2||pos[i+2]<-50||pos[i+2]>5)continue;
    if(!far||dir*(pos[i]-far[0])>0)far=[pos[i],pos[i+1],pos[i+2]];
   }
   if(!far)continue;
   if(!mesh||dir*(far[0]-mesh[0])>0)mesh=far;
   // Strands may cross between cheek and ear, so take the outermost patch of
   // skin that is wide enough to be an ear. One that never ends is no ear.
   let from=null,end=null;
   for(let d=-12;d<=30;d+=0.5){
    if(d<30&&skin(pick(far[0]+dir*d,y))){if(from===null)from=d}
    else if(from!==null){if(d-from>=3)end=d<30?d-0.5:null;from=null}
   }
   if(end!==null)ends.push(dir*(far[0]+dir*end));
  }
  if(!mesh||ends.length<7)return null;
  ends.sort((a,b)=>a-b);
  // The ear's widest stretch: several rows that agree with each other.
  const n=ends.length,top=ends[n-2];
  if(top-ends[Math.max(0,n-6)]>6)return null;
  return {mesh,photo:dir*top};
 });
}

// The reconstruction had to assume a lens. Ears sit some 90 mm behind the eyes,
// so a wrong lens shows there first: too wide a lens draws them in towards the
// face. Keep the solid shape, and find the camera distance that puts the visible
// ears where the photograph has them. Changes pos and uv in place.
function fitLens({pick,data,pos,uv,map,features}){
 if(!pick||!map||!features)return null;
 const at=(u,v)=>map.map(m=>m[0]*u+m[1]*v+m[2]);
 const eyes=[at(features.eyes[0],features.eyes[1]),at(features.eyes[2],features.eyes[3])];
 // The stored mesh is always the untouched one, so start from its own camera.
 let cam=photoCamera({...data,lens:null},map,pos,features);
 if(cam.d>1e5){
  // Fitted to landmarks only: no lens at all so far.
  let top=0;
  for(const [x,y] of eyes){let z=-Infinity;for(let i=0;i<pos.length;i+=3)if((pos[i]-x)**2+(pos[i+1]-y)**2<16)z=Math.max(z,pos[i+2]);top+=z/2}
  if(!Number.isFinite(top))return null;
  const [x,y]=at(0.5,0.5);cam={d:1e6,x,y,z:top-12.5};
 }
 const first=cam.d;let before=null,after=null;
 // The search follows the mesh outwards, so an ear further away needs a few turns.
 for(let turn=0;turn<5;turn++){
  const found=earEnds(pick,pos,eyes).filter(Boolean).map(({mesh,photo})=>{
   const behind=cam.z-mesh[2],solid=(mesh[0]-cam.x)*(1+behind/cam.d),t=(photo-cam.x)/solid;
   // Skin that stops short of the mesh is a cheek with hair in front of the ear.
   const short=(mesh[0]-photo)*Math.sign(mesh[0]-cam.x);
   return behind>30&&Math.abs(solid)>30&&(first>1e5||short<3)?{t,behind,off:Math.abs(photo-mesh[0])}:null;
  }).filter(Boolean);
  if(!found.length)break;
  after=found.reduce((s,e)=>s+e.off,0)/found.length;
  if(before===null){before=after;if(before>26)return null}
  if(after<1)break;
  // t is the size of the ear plane against the eye plane: d/(d+behind).
  const near=found.reduce((s,e)=>s+Math.min(0.32,Math.max(0.035,1/e.t-1))/e.behind,0)/found.length,d=1/near;
  // Nobody is photographed from closer than the reconstruction assumed.
  if(!(d>Math.min(first,450))||Math.abs(d-cam.d)<0.02*d)break;
  for(let i=0;i<pos.length;i+=3){
   const h=pos[i+2]-cam.z,k=Math.max(0.1,(cam.d-h)/cam.d)*d/Math.max(60,d-h);
   pos[i]=cam.x+(pos[i]-cam.x)*k;pos[i+1]=cam.y+(pos[i+1]-cam.y)*k;
  }
  cam={...cam,d};
 }
 if(cam.d===first)return before===null?null:{before,after,d:first,from:first};
 uvFromHead(pos,uv,map);
 data.lens=cam;
 return {before,after,d:cam.d,from:first};
}

// The head of the model has eyeballs of their own behind lids with an inner rim. Turned,
// ball and lid shift against each other, and the photograph on them would break along that
// rim: a thin line across the iris, a step in the lashes. The picture needs one unbroken
// sheet there, so around each eye every point is brought to the same smooth height.
// eyes: their centres in head mm. Gives new positions (across the photograph nothing
// moves) and how much of each point belongs to such a sheet.
function closeSockets(pos,tri,eyes){
 const out=new Float32Array(pos),share=new Float32Array(pos.length/3),A=27,B=17,W=2*A+1,H=2*B+1,FAR=-1e9;
 for(const [cx,cy] of eyes){
  const top=new Float32Array(W*H).fill(FAR),x0=cx-A,y0=cy-B;
  for(let t=0;t<tri.length;t+=3){
   const [a,b,c]=[tri[t]*3,tri[t+1]*3,tri[t+2]*3],ax=pos[a]-x0,ay=pos[a+1]-y0,bx=pos[b]-x0,by=pos[b+1]-y0,ux=pos[c]-x0,uy=pos[c+1]-y0;
   const l=Math.max(0,Math.ceil(Math.min(ax,bx,ux))),r=Math.min(W-1,Math.floor(Math.max(ax,bx,ux)));
   const d=Math.max(0,Math.ceil(Math.min(ay,by,uy))),u=Math.min(H-1,Math.floor(Math.max(ay,by,uy)));
   if(l>r||d>u)continue;
   const area=(bx-ax)*(uy-ay)-(ux-ax)*(by-ay);
   if(Math.abs(area)<1e-9)continue;
   for(let y=d;y<=u;y++)for(let x=l;x<=r;x++){
    const q=((x-ax)*(uy-ay)-(ux-ax)*(y-ay))/area,s=((bx-ax)*(y-ay)-(x-ax)*(by-ay))/area;
    if(q<-1e-6||s<-1e-6||q+s>1+1e-6)continue;
    const z=pos[a+2]+q*(pos[b+2]-pos[a+2])+s*(pos[c+2]-pos[a+2]);
    if(z>top[y*W+x])top[y*W+x]=z;
   }
  }
  // Smoothed twice, first along, then across; what the mesh does not cover is left out.
  const S=2.2,R=6,g=Array.from({length:2*R+1},(_,i)=>Math.exp(-((i-R)**2)/(2*S*S)));
  let sum=Float64Array.from(top,z=>z>FAR?z:0),n=Float64Array.from(top,z=>z>FAR?1:0);
  for(const step of [1,W]){
   const s2=new Float64Array(W*H),n2=new Float64Array(W*H);
   for(let y=0;y<H;y++)for(let x=0;x<W;x++)for(let i=-R;i<=R;i++){
    const p=step===1?x+i:y+i;
    if(p<0||p>=(step===1?W:H))continue;
    const k=y*W+x;s2[k]+=g[i+R]*sum[k+i*step];n2[k]+=g[i+R]*n[k+i*step];
   }
   sum=s2;n=n2;
  }
  for(let i=0;i<pos.length;i+=3){
   const x=pos[i]-x0,y=pos[i+1]-y0;
   if(x<0||y<0||x>=W-1||y>=H-1)continue;
   const w=smooth01(1,0.72,Math.hypot((x-A)/A,(y-B)/B));
   if(!w)continue;
   const c=Math.floor(x),r=Math.floor(y),f=x-c,h=y-r;
   // What lies well behind the lids stays there: the back of the ball, the socket.
   const front=Math.max(top[r*W+c],top[r*W+c+1],top[(r+1)*W+c],top[(r+1)*W+c+1]),behind=smooth01(6.5,3,front-pos[i+2]);
   if(!behind)continue;
   let z=0,m=0;
   for(const [k,v] of [[r*W+c,(1-f)*(1-h)],[r*W+c+1,f*(1-h)],[(r+1)*W+c,(1-f)*h],[(r+1)*W+c+1,f*h]])if(n[k]>1e-3){z+=v*sum[k]/n[k];m+=v}
   if(m>1e-3){out[i+2]+=w*behind*(z/m-pos[i+2]);share[i/3]=w*behind}
  }
 }
 return {pos:out,share};
}

function uvFromHead(pos,uv,[r0,r1]){
 const det=r0[0]*r1[1]-r0[1]*r1[0];
 if(uv&&Math.abs(det)>1e-9)for(let i=0;i<uv.length/2;i++){
  const x=pos[i*3]-r0[2],y=pos[i*3+1]-r1[2];
  uv[i*2]=(x*r1[1]-y*r0[1])/det;uv[i*2+1]=(y*r0[0]-x*r1[0])/det;
 }
}

// How far the mesh is from the photograph, in mm on the photo plane. The photo
// side comes from the image itself (iris circle, dark line between the lips).
function fitReport(input){
 const m=fitMarks(input);
 if(!m)return null;
 const off=p=>p?Math.hypot(p.to[0]-p.from[0],p.to[1]-p.from[1]):null;
 return {eyes:m.eyes.map(off),mouth:m.lips?Math.abs(m.lips[3].to[1]-m.lips[3].from[1]):null};
}

// Matching points on the fitted mesh (from) and in the photograph (to), head-space
// mm: both eyeball poles and seven points along the line where the lips meet.
function fitMarks({pos,normal,tri,lid,lip,map,features,irises,seam}){
 if(!map||!features)return null;
 const at=(u,v)=>map.map(m=>m[0]*u+m[1]*v+m[2]),[a,b,c,d]=features.axes;
 const local=(u,v,x,y)=>at(u+a*x+c*y,v+b*x+d*y);
 // The pole of each eyeball is the vertex where the most triangles meet.
 const degree=new Uint8Array(lid.length);
 for(let i=0;i<tri.length;i++)degree[tri[i]]++;
 const eyes=[0,1].map(e=>{
  const to=local(features.eyes[e*2],features.eyes[e*2+1],irises[e][0],irises[e][1]);
  let best=-1;
  for(let i=0;i<lid.length;i++){
   if(Math.abs(lid[i]-0.75)>1e-4||normal[i*3+2]<0.5||(pos[i*3]-to[0])**2+(pos[i*3+1]-to[1])**2>225)continue;
   if(best<0||degree[i]>degree[best])best=i;
  }
  return best<0||degree[best]<12?null:{from:[pos[best*3],pos[best*3+1]],to};
 });
 // Lip line of the mesh: midway between the lowest upper and highest lower lip.
 const front=[];
 let left=Infinity,right=-Infinity;
 for(let i=0;i<lip.length;i++)if(lip[i]&&normal[i*3+2]>0.05){
  front.push(i);left=Math.min(left,pos[i*3]);right=Math.max(right,pos[i*3]);
 }
 if(right-left<16)return {eyes,lips:null,local};
 const lineAt=x=>{
  for(const reach of [1.6,2.6,4]){
   let up=Infinity,low=-Infinity;
   for(const i of front){
    if(Math.abs(pos[i*3]-x)>reach)continue;
    if(lip[i]>0)up=Math.min(up,pos[i*3+1]);else low=Math.max(low,pos[i*3+1]);
   }
   if(Number.isFinite(up+low))return (up+low)/2;
  }
  return null;
 };
 const lips=[];
 for(let k=-3;k<=3;k++){
  const t=k/3,x=(left+right)/2+t*(right-left)/2,y=lineAt(x);
  if(y===null)return {eyes,lips:null,local};
  lips.push({from:[x,y],to:local(...features.mouth,t*features.half,seam[0]+seam[1]*t+seam[2]*t*t)});
 }
 return {eyes,lips,local};
}

// Bring eyes and lips of a fitted head exactly onto the photograph. The fit is
// already close; what remains is a small smooth push that dies out before the
// nose, chin and cheeks, which keep the shape the model found. Changes pos in
// place and rewrites uv so the mesh still samples the photo right below itself.
function alignFace({pos,uv,...rest}){
 const input={pos,...rest},before=fitReport(input),marks=fitMarks(input);
 if(!marks)return {before,after:before};
 const LIMIT=6,REACH=12;
 const held=[],pull=[];
 for(const m of [...marks.eyes,...(marks.lips||[])]){
  if(!m)continue;
  const dx=m.to[0]-m.from[0],dy=m.to[1]-m.from[1],len=Math.hypot(dx,dy),k=Math.min(1,LIMIT/Math.max(1e-6,len));
  held.push(m.from);pull.push([dx*k,dy*k]);
 }
 if(!held.length)return {before,after:before};
 // Fixed points, in the photo's own eye and mouth frames.
 const {features}=rest,[ex,ey]=[(features.eyes[0]+features.eyes[2])/2,(features.eyes[1]+features.eyes[3])/2];
 const fixed=[marks.local(ex,ey,0,0),marks.local(ex,ey,0,30)];
 for(const x of [-15,15])fixed.push(marks.local(ex,ey,x,34));
 for(const x of [-50,50])fixed.push(marks.local(ex,ey,x,30));
 for(const x of [-18,0,18])fixed.push(marks.local(...features.mouth,x,features.chin-3));
 for(const p of fixed){held.push(p);pull.push([0,0])}
 const n=held.length,kernel=(p,q)=>Math.exp(-((p[0]-q[0])**2+(p[1]-q[1])**2)/(2*REACH*REACH));
 const M=held.map((p,i)=>[...held.map((q,j)=>kernel(p,q)+(i===j?2e-3:0)),...pull[i]]);
 for(let c=0;c<n;c++){
  let m=c;for(let r=c+1;r<n;r++)if(Math.abs(M[r][c])>Math.abs(M[m][c]))m=r;
  [M[c],M[m]]=[M[m],M[c]];
  for(let r=0;r<n;r++){
   if(r===c)continue;
   const f=M[r][c]/M[c][c];
   for(let k=c;k<n+2;k++)M[r][k]-=f*M[c][k];
  }
 }
 const weight=M.map((row,i)=>[row[n]/row[i],row[n+1]/row[i]]);
 for(let v=0;v<pos.length;v+=3){
  const near=smooth01(-10,20,pos[v+2]);
  if(near<=0)continue;
  let dx=0,dy=0;
  const p=[pos[v],pos[v+1]];
  for(let i=0;i<n;i++){const k=kernel(p,held[i]);dx+=k*weight[i][0];dy+=k*weight[i][1]}
  pos[v]+=near*dx;pos[v+1]+=near*dy;
 }
 uvFromHead(pos,uv,rest.map);
 return {before,after:fitReport(input)};
}

function gaussLine(a,sigma){
 const rad=Math.ceil(sigma*3),out=new Float32Array(a.length);
 for(let i=0;i<a.length;i++){
  let s=0,w=0;
  for(let k=-rad;k<=rad;k++){
   const g=Math.exp(-k*k/(2*sigma*sigma));
   s+=g*a[Math.min(a.length-1,Math.max(0,i+k))];w+=g;
  }
  out[i]=s/w;
 }
 return out;
}

// Seen from the chin, a jawline only ever turns upward. Where the measured line
// flattens out again it has left the jaw for the side of the neck; carry on in
// the direction the jaw had, until the two meet.
function roundJaw(radius,guide){
 const out=radius.slice(),mid=(JAW_N-1)/2,BACK=12;
 for(const dir of [-1,1]){
  const x=[],y=[];
  let turned=-Infinity;
  for(let k=0;k<=mid;k++){
   const i=mid+dir*k,a=JAW_SPAN*k/mid,sin=Math.sin(a),cos=Math.cos(a);
   if(a>0.45&&k>BACK){
    const heading=Math.atan2(y[k-1]-y[k-1-BACK],x[k-1]-x[k-1-BACK]);
    turned=Math.max(turned,Math.min(heading,1.45));
    // The ray at this angle against the line that keeps the heading.
    const u=Math.cos(turned),v=Math.sin(turned),den=sin*v+cos*u;
    if(den>0.05){
     const most=(x[k-1]*v-y[k-1]*u)/den;
     if(out[i]>most)out[i]=Math.max(most,guide[i]-10);
    }
   }
   x[k]=sin*out[i];y[k]=-cos*out[i];
  }
 }
 return out;
}

// Polar jawline around the mouth: the fitted mesh outline is the prior, then a
// smooth minimum-cost path snaps it to the skin edge in the photo.
// lum(x,y) returns 0..1 photo luminance at head-space mm.
// label(x,y), when available, returns the face-parsing class at head-space mm.
// The underside of a softly lit chin has two edges: the light ends first, then the skin of
// the face. Cut at the first, the strip between them stays on the neck as a second chin.
// The neck is warmer in tone, so the change of colour tells where the face really ends.
// One angle alone can mislead, by a shade within the face or a faint change, so the edge
// is the one unbroken line that has the most change along its whole way.
function chinEdge(radius,rgb,centre){
 const n=radius.length,D=43,at=k=>-3+0.25*k,FINE=21; // the edge lies 0 to 5 mm outside
 const angle=i=>JAW_SPAN*(2*i/(n-1)-1),gain=[];
 for(let i=0;i<n;i++){
  const row=new Float32Array(FINE);gain.push(row);
  if(Math.abs(angle(i))>1.35){for(let s=0;s<FINE;s++)row[s]=-0.4*s;continue}
  const cool=[],light=[];
  for(let k=0;k<D;k++){
   let s=0,b=0;
   for(let t=-3;t<=3;t++){
    const a=angle(i)+0.02*t,[u,v,w]=rgb(centre[0]+Math.sin(a)*(radius[i]+at(k)),centre[1]-Math.cos(a)*(radius[i]+at(k)));
    s+=u+v+w;b+=w;
   }
   light.push(s/21);cool.push(b/Math.max(0.01,s));
  }
  const mean=(list,from,to)=>{let t=0;for(let k=from;k<=to;k++)t+=list[k];return t/(to-from+1)};
  const skin=Math.max(0.02,mean(light,2,8));
  let dark=false;
  for(let s=0;s<FINE;s++){
   // Just inside against just outside, the soft edge itself left out. Where the tone of the
   // face comes back further out, the face has not ended yet.
   const k=12+s;let back=0,sum=0,seen=0;
   for(let q=k+2;q<=k+9&&light[q+1]>=0.45*skin;q++){back=Math.max(back,(cool[q-1]+cool[q]+cool[q+1])/3);sum+=cool[q];seen++}
   const tone=seen<4?0:mean(cool,k-6,k-1)-0.4*sum/seen-0.6*back,shade=(mean(light,k-5,k-2)-mean(light,k+1,k+4))/skin;
   // Dark hair or cloth is no neck: past the first of it the face has ended.
   dark||=light[k+2]<0.45*skin;
   const change=Math.max(0,Math.min(1.5,(tone-0.002)/0.008));
   row[s]=dark?-0.4*s:change+0.2*Math.min(1,change)*Math.max(-0.5,Math.min(1,shade/0.15))-0.012*s;
  }
 }
 const best=[Float32Array.from(gain[0])],from=[];
 for(let i=1;i<n;i++){
  const now=new Float32Array(FINE),back=new Int8Array(FINE);
  for(let s=0;s<FINE;s++){
   let top=-Infinity;
   for(let d=-1;d<=1;d++){const v=(best[i-1][s+d]??-Infinity)-0.35*Math.abs(d);if(v>top){top=v;back[s]=d}}
   now[s]=top+gain[i][s];
  }
  best.push(now);from.push(back);
 }
 const path=new Float32Array(n);
 let s=best[n-1].indexOf(Math.max(...best[n-1]));
 for(let i=n-1;i>=0;i--){path[i]=0.25*s;if(i)s+=from[i-1][s]}
 const even=gaussLine(path,3);
 return radius.map((r,i)=>r+even[i]);
}
const clampEdge=v=>Math.min(0.08,Math.max(0,v-0.03));
// drawn: the radius at every angle as set by hand, 0 where it was not.
function jawContour(lum,centre,pos,normal,neck,chin=0,rgb=null,label=null,drawn=null){
 const angle=i=>JAW_SPAN*(2*i/(JAW_N-1)-1);
 const prior=new Float32Array(JAW_N);
 let chinZ=-1e9,chinR=0;
 for(let v=0;v<neck.length;v++){
  if(neck[v]>0.45||normal[v*3+2]<0.03||pos[v*3+2]<-15)continue;
  const dx=pos[v*3]-centre[0],dy=pos[v*3+1]-centre[1],r=Math.hypot(dx,dy);
  const f=(Math.atan2(dx,-dy)/JAW_SPAN+1)*0.5*(JAW_N-1),b=Math.round(f);
  if(b<0||b>=JAW_N||r>95)continue;
  for(let k=Math.max(0,b-2);k<=Math.min(JAW_N-1,b+2);k++)if(r>prior[k])prior[k]=r;
  if(Math.abs(b-(JAW_N-1)/2)<14&&r>chinR)chinR=r;
  if(Math.abs(b-(JAW_N-1)/2)<14&&r>(chin||33)-9&&r<(chin||33)+2)chinZ=Math.max(chinZ,pos[v*3+2]);
 }
 // The chin landmark decides where the face ends. Mesh weights alone are not
 // proof: a pitched head or missing weights would push the outline down onto
 // the neck and cut it in two.
 if(!(chin>=20&&chin<=60))chin=Math.min(chinR,48);
 for(let i=0;i<JAW_N;i++){
  const s=Math.sin(angle(i)),c=Math.cos(angle(i)),q=0.012*s*s;
  // Radius of the jaw parabola y = -chin + 0.012 x^2 at this angle.
  const limit=q>1e-5?(-c+Math.sqrt(c*c+4*q*chin))/(2*q):chin/Math.max(0.05,c);
  if(!prior[i]||prior[i]>limit+3||Math.abs(angle(i))<0.5&&prior[i]<limit-7)prior[i]=limit;
 }
 for(let i=JAW_N-2;i>=0;i--)if(!prior[i])prior[i]=prior[i+1];
 if(chinZ<-100)chinZ=45;
 // When face-parsing labels are available, measure the actual face-skin boundary
 // radially around the mouth so light backgrounds, V-lines, and rounded cheeks
 // all get an accurate prior instead of relying solely on a generic parabola.
 const skinR=new Float32Array(JAW_N),outCls=new Int8Array(JAW_N).fill(-1);
 let skinCount=0;
 if(label){
  const isFace=v=>v===1||v===11||v===12||v===13;
  for(let i=0;i<JAW_N;i++){
   const s=Math.sin(angle(i)),c=-Math.cos(angle(i));
   let last=0,miss=0;
   for(let r=12;r<=92;r+=0.5){
    const v=label(centre[0]+s*r,centre[1]+c*r);
    if(isFace(v)){last=r;miss=0}
    else if(last>0&&++miss>=4){
     outCls[i]=v;break;
    }
   }
   if(last>=20&&last<=85){skinR[i]=last;skinCount++}
  }
  if(skinCount>JAW_N*0.6){
   for(let i=1;i<JAW_N;i++)if(!skinR[i])skinR[i]=skinR[i-1];
   for(let i=JAW_N-2;i>=0;i--)if(!skinR[i])skinR[i]=skinR[i+1];
  }
 }
 const hasLabel=skinCount>JAW_N*0.6;
 const skinGuide=hasLabel?gaussLine(skinR,3.5):null;
 const guide=hasLabel?skinGuide:gaussLine(prior,3);

 const K=41,step=0.4,off=k=>(k-(K-1)/2)*step;
 const tones=[];
 for(let i=JAW_N>>2;i<JAW_N*3>>2;i++)tones.push(lum(centre[0]+Math.sin(angle(i))*(guide[i]-9),centre[1]-Math.cos(angle(i))*(guide[i]-9)));
 const tone=tones.sort((a,b)=>a-b)[tones.length>>1];
 const cost=new Float32Array(JAW_N*K),from=new Int16Array(JAW_N*K);
 for(let i=0;i<JAW_N;i++){
  const s=Math.sin(angle(i)),c=-Math.cos(angle(i)),bg=hasLabel&&outCls[i]===0;
  for(let k=0;k<K;k++){
   const r=guide[i]+off(k);
   let edge=0;
   // A clear edge further in means the jaw was already crossed here: this one
   // is the side of the neck, a collar or the background behind them.
   const crossed=lum(centre[0]+s*(r-4.4),centre[1]+c*(r-4.4))-lum(centre[0]+s*(r-2.4),centre[1]+c*(r-2.4));
   for(const [d,w] of [[0.7,0.5],[1.5,0.35],[2.6,0.15]]){
    const outer=lum(centre[0]+s*(r+d),centre[1]+c*(r+d)),g=lum(centre[0]+s*(r-d),centre[1]+c*(r-d))-outer;
    // Hair and background are far stronger edges than chin against neck, but
    // no better evidence, so they must not outbid it. Against a bright
    // background the edge sign is inverted, so use its magnitude there.
    const mag=bg?Math.abs(g):(g>0?g:-0.4*g);
    edge+=w*Math.min(outer<0.5*tone?0.13:0.22,mag);
   }
   // With face-parsing labels, keep the path anchored near the true skin
   // boundary while allowing luminance edges to refine sub-millimetre placement.
   const anchor=hasLabel?(outCls[i]===17?0.032:0.048)*Math.pow((r-skinGuide[i])/2.5,2):0.010*Math.pow(off(k)/4,2);
   const own=anchor+0.9*clampEdge(crossed)-edge;
   let best=0;
   if(i){
    best=Infinity;
    for(let j=Math.max(0,k-3);j<=Math.min(K-1,k+3);j++){
     const t=cost[(i-1)*K+j]+0.004*(j-k)*(j-k);
     if(t<best){best=t;from[i*K+k]=j}
    }
   }
   cost[i*K+k]=own+best;
  }
 }
 let k=0;for(let j=1;j<K;j++)if(cost[(JAW_N-1)*K+j]<cost[(JAW_N-1)*K+k])k=j;
 let radius=new Float32Array(JAW_N);
 for(let i=JAW_N-1;i>=0;i--){radius[i]=guide[i]+off(k);k=from[i*K+k]}
 // Without labels, roundJaw prevents luminance DP from drifting onto the neck.
 // With labels, the skin/neck boundary is already known, so only smooth gently.
 radius=hasLabel?gaussLine(radius,3.2):gaussLine(roundJaw(gaussLine(radius,4),guide),2.5);
 // The shadow can split into two edges under the chin. Smooth in Cartesian
 // space, keeping a broad tilt but removing local dents in the lower arc.
 const arc=radius.map((v,i)=>v*Math.cos(angle(i))+0.010*(v*Math.sin(angle(i)))**2);
 const broad=gaussLine(arc,11);
 for(let i=0;i<JAW_N;i++){
  const a=Math.abs(angle(i));
  if(a<0.8)radius[i]+=(broad[i]-arc[i])*(1-smooth01(0.38,0.8,a))/Math.cos(a);
 }

 if(rgb)radius=chinEdge(radius,rgb,centre);

 if(drawn){
  // Beyond the ends of the line its last radius holds.
  const mid=(JAW_N-1)/2,own=drawn.slice();
  for(const side of [-1,1])for(let k=1;k<=mid;k++)if(!own[mid+side*k])own[mid+side*k]=own[mid+side*(k-1)];
  radius=gaussLine(own,1.5);
 }

 // Separate only where skin (or light clothing) lies behind the jaw. Hair that
 // falls across the jaw stays attached to the head sheet, as before.
 const inside=[];
 for(let i=0;i<JAW_N;i++){
  if(Math.abs(angle(i))>1.0)continue;
  const r=radius[i]-7;
  inside.push(lum(centre[0]+Math.sin(angle(i))*r,centre[1]-Math.cos(angle(i))*r));
 }
 inside.sort((a,b)=>a-b);
 const skin=Math.max(0.08,inside[inside.length>>1]);
 const open=new Float32Array(JAW_N);
 for(let i=0;i<JAW_N;i++){
  const a=angle(i);let out=0;
  for(const d of [3,5,7,9])out+=lum(centre[0]+Math.sin(a)*(radius[i]+d),centre[1]-Math.cos(a)*(radius[i]+d))/4;
  open[i]=smooth01(0.36,0.62,out/skin);
  // A shadowed neck may be darker than the hair on the lit side. Check
  // chroma against skin just inside this same ray before ending the split.
  if(rgb&&open[i]<1&&Math.abs(a)<1.25){
   const at=d=>rgb(centre[0]+Math.sin(a)*(radius[i]+d),centre[1]-Math.cos(a)*(radius[i]+d));
   const [r,g,b]=at(-7),base=Math.max(0.01,r+g+b);
   let skinBelow=0;
   // Skin in shadow turns redder as it gets darker. So does brown hair, but not right
   // below the chin.
   const under=smooth01(0.95,0.65,Math.abs(a));
   for(const d of [4,7,10]){
    const [u,v,w]=at(d),sum=Math.max(0.01,u+v+w);
    const error=Math.hypot(r/base-u/sum,b/base-w/sum);
    const warm=u/sum>r/base&&w/sum<b/base?1-0.6*under*smooth01(0.24,0.36,sum/base):1;
    skinBelow+=smooth01(0.18,0.34,sum/base)*smooth01(0.095,0.035,error*warm)*smooth01(0.015,0.075,(u-w)/sum);
   }
   open[i]=Math.max(open[i],skinBelow/3);
  }
 }
 // Follow the neck skin from the chin to where hair, clothing or the background
 // takes over on each side. The separation eases to zero before that point, so
 // the two layers part gradually and never tear at the end of the jawline.
 const mid=(JAW_N-1)/2,win=new Float32Array(JAW_N);
 const reach=i=>radius[i]*Math.abs(Math.sin(angle(i)));
 const ends=[-1,1].map(dir=>{
  let end=0,miss=0;
  for(let i=mid;i>=0&&i<JAW_N&&Math.abs(angle(i))<1.35;i+=dir){
   if(open[i]<0.5){if(++miss>4)break}
   else{miss=0;end=Math.max(end,reach(i))}
  }
  return end;
 });
 // A side that is covered early parts less; both sides agree at the chin.
 const strength=ends.map(end=>smooth01(0,JAW_EASE*1.1,end)),middle=(strength[0]+strength[1])/2;
 for(let i=0;i<JAW_N;i++){
  const a=Math.abs(angle(i)),e=i<mid?0:1,x=reach(i);
  if(a>=1.4)continue;
  const amount=middle+(strength[e]-middle)*smooth01(0,12,x);
  win[i]=amount*smooth01(ends[e]-1.5,Math.max(3,ends[e]-JAW_EASE),x)*smooth01(1.40,1.15,a);
 }
 return {radius,win,skin,chinZ,chinR:radius[(JAW_N-1)/2]};
}

// Fit the actual mesh to the same contour used for compositing. Move a
// band on both sides of the rim together so the chin stays joined to the
// neck. Reproject UVs after fitting to preserve the original photograph.
function fitJawMesh(pos,normal,neck,uv,map,jaw,centre,drawn=false){
 const near=drawn?22:10,most=drawn?[-16,16]:[-7,4];
 const rim=new Float32Array(JAW_N),mid=(JAW_N-1)/2;
 for(let i=0,v=0;i<pos.length;i+=3,v++){
  // Grazing normals straddle the silhouette. Exclude the neck behind it,
  // even where a front-facing neck vertex projects past the cheek.
  if(neck[v]>0.28||normal[i+2]<-0.15||pos[i+2]<-8)continue;
  const x=pos[i]-centre[0],y=pos[i+1]-centre[1],r=Math.hypot(x,y);
  const bin=Math.round((1+Math.atan2(x,-y)/JAW_SPAN)*mid);
  if(bin<0||bin>=JAW_N||Math.abs(r-jaw.radius[bin])>near)continue;
  for(let k=Math.max(0,bin-2);k<=Math.min(JAW_N-1,bin+2);k++)rim[k]=Math.max(rim[k],r);
 }
 const delta=gaussLine(rim.map((r,i)=>r?Math.max(most[0],Math.min(most[1],jaw.radius[i]-r)):0),5);
 for(let i=0;i<pos.length;i+=3){
  const x=pos[i]-centre[0],y=pos[i+1]-centre[1],r=Math.hypot(x,y),a=Math.atan2(x,-y);
  if(Math.abs(a)>=2.04||r<18)continue;
  // Carry the correction up the side of the cheek, fading before the ear.
  const f=Math.min(JAW_N-1,Math.max(0,(1+a/JAW_SPAN)*mid)),j=Math.min(JAW_N-2,Math.floor(f)),t=f-j;
  const offset=delta[j]*(1-t)+delta[j+1]*t;
  const extension=Math.max(0,Math.abs(a)-JAW_SPAN);
  const d=r-(jaw.radius[j]*(1-t)+jaw.radius[j+1]*t)+offset-20*extension;
  const weight=(1-smooth01(3,21,Math.abs(d)))*(1-smooth01(1.48,2.04,Math.abs(a)))*smooth01(-28,6,pos[i+2])*smooth01(18,30,r);
  pos[i]+=weight*offset*x/r;pos[i+1]+=weight*offset*y/r;
 }
 uvFromHead(pos,uv,map);
}

// The photo already contains the shadow the chin casts on the neck. Measure it
// (as a linear-light gain, 1 = unshaded neck) so it can travel with the chin
// instead of staying behind as a second jawline. rgb(x,y) returns linear RGB.
const SHADOW_ROWS=64,SHADOW_MM=48;
// lines: brightness along rays from the jaw into the neck, 0 where there is no skin, or
// null; dist(k): their depth, mm. Gives for each ray where the shadow has run out.
function shadowEnds(lines,dist){
 const NEAR=11,N=lines.length,R=lines.find(Boolean)?.length||0;
 const ends=lines.map(line=>{
  if(!line)return 0;
  // Skin without a gap, as far down as it goes, without the grain of it.
  let last=0;while(last+1<R&&(dist(last)<3||line[last]>0))last++;
  if(dist(last)<NEAR+4)return NEAR;
  const y=gaussLine(line.slice(0,last),1.2/dist(1)),step=Math.round(3.5/dist(1));
  let k=0;while(dist(k)<NEAR)k++;
  // Still getting brighter by more than the roundness of a neck would explain.
  // The middle of a deep shadow is even as well: there it is much brighter further down.
  const deep=k=>{let most=0;for(let i=k;i<last&&dist(i)<dist(k)+14;i++)most=Math.max(most,y[i]);return y[k]<0.62*most};
  while(k+step<last&&dist(k)<SHADOW_MM-14&&(y[k+step]>1.075*y[k]||deep(k)))k++;
  return Math.max(NEAR,Math.min(dist(k),dist(last)-4));
 });
 // One shadow has one outline: rays without skin take the end from beside them.
 const sum=gaussLine(ends,9),n=gaussLine(ends.map(v=>v?1:0),9);
 return ends.map((v,i)=>n[i]>0.01?Math.max(NEAR,sum[i]/n[i]):NEAR);
}
function neckShadow(rgb,jaw,centre){
 const N=JAW_N,R=SHADOW_ROWS,out=new Float32Array(N*R*3).fill(1);
 const dist=k=>k*SHADOW_MM/(R-1);
 const skin=Math.pow(jaw.skin,2.2),rows=[];
 for(let i=0;i<N;i++){
  const a=JAW_SPAN*(2*i/(N-1)-1),s=Math.sin(a),c=-Math.cos(a);
  const line=[];
  for(let k=0;k<R;k++){const d=Math.max(1.3,dist(k)),r=jaw.radius[i]+d;line.push(rgb(centre[0]+s*r,centre[1]+c*r))}
  rows.push({line,ref:null});
 }
 const bright=c=>0.3*c[0]+0.59*c[1]+0.11*c[2];
 // Side light can make the neck much brighter than the face. A white collar is brighter,
 // too, but without the warmth of skin.
 const isNeck=(c,y)=>!(y<0.30*skin||y>2.6*skin||y>1.25*skin&&c[2]>0.72*c[0]);
 // Where the shadow ends: some are a narrow line, others reach halfway down the neck.
 // The skin is only taken as lit where it has stopped getting brighter.
 const ends=shadowEnds(rows.map(({line},i)=>jaw.win[i]>0.05?line.map(c=>{const y=bright(c);return isNeck(c,y)||y<0.30*skin&&y>0.07*skin&&c[0]>1.35*c[2]?y:0}):null),dist);
 for(let i=0;i<N;i++){
  const ref=[0,0,0],{line}=rows[i],end=ends[i];let n=0;
  for(let k=0;k<R;k++){
   if(dist(k)<end||dist(k)>end+8||!isNeck(line[k],bright(line[k])))continue;
   for(let j=0;j<3;j++)ref[j]+=line[k][j];n++;
  }
  rows[i].end=end;
  if(n>=5&&jaw.win[i]>0.05)rows[i].ref=ref.map(v=>v/n);
 }
 // Past the end of the neck there is only background: no shade is read from that.
 jaw.open?.forEach((end,e)=>{
  if(!end)return;
  const mid=(N-1)/2,side=e?1:-1,last=Math.max(1,Math.floor((end-0.16)/JAW_SPAN*mid));
  for(let k=last+1;k<=mid;k++)rows[mid+side*k]=rows[mid+side*last];
 });
 // Share one neck tone along the jaw so side lighting never becomes shadow.
 for(let i=0;i<N;i++){
  if(!rows[i].ref)continue;
  for(let k=0;k<R;k++){
   // Per channel, because shadowed skin is warmer as well as darker.
   const v=rows[i].line[k].map((c,j)=>c/Math.max(0.004,rows[i].ref[j]));
   for(let j=0;j<3;j++){
    const g=Math.min(1,Math.max(0.05,v[j]));
    out[(k*N+i)*3+j]=1+(g-1)*smooth01(rows[i].end+6,rows[i].end-1,dist(k));
   }
  }
 }
 const line=new Float32Array(N);
 for(let k=0;k<R;k++)for(let j=0;j<3;j++){
  for(let i=0;i<N;i++)line[i]=out[(k*N+i)*3+j];
  const g=gaussLine(line,7);
  for(let i=0;i<N;i++)out[(k*N+i)*3+j]=g[i];
 }
 return out;
}

// Keep the original gain to remove the photographed shadow. Only its
// low frequencies follow the jaw, so a neck crease cannot travel with it.
// Store both halves in one texture to keep the per-frame sample count fixed.
function jawShadowAtlas(shadow){
 const size=JAW_N*SHADOW_ROWS,out=new Float32Array(size*8).fill(1);
 if(!shadow)return out;
 const profile=new Float32Array(SHADOW_ROWS);
 for(let i=0;i<JAW_N;i++)for(let c=0;c<3;c++){
  for(let k=0;k<SHADOW_ROWS;k++){
   const j=k*JAW_N+i;
   out[j*4+c]=profile[k]=shadow[j*3+c];
  }
  const soft=gaussLine(profile,2.2*(SHADOW_ROWS-1)/SHADOW_MM);
  for(let k=0;k<SHADOW_ROWS;k++)out[(size+k*JAW_N+i)*4+c]=soft[k];
 }
 // Hair can hide the entire neck sample beside the cheek, leaving unit
 // gain. Store contact visibility in the moving half's spare channel.
 // Add very little where the photograph already has a dark shadow.
 for(let i=0;i<JAW_N;i++){
  const angle=Math.abs(JAW_SPAN*(2*i/(JAW_N-1)-1));
  const side=1-smooth01(1.22,1.58,angle);
  for(let k=0;k<SHADOW_ROWS;k++){
   const p=(size+k*JAW_N+i)*4,d=k*SHADOW_MM/(SHADOW_ROWS-1),gain=out[p+1];
   const near=0.33*smooth01(0.20,0.48,gain)*Math.exp(-d/2.5);
   const soft=0.67*smooth01(0.47,0.98,gain)*Math.exp(-d/5);
   out[p+3]=1-side*(near+soft)*(1-smooth01(18,24,d));
  }
 }
 return out;
}

// Left and right border of the neck just below the chin, head-space mm. The
// skin uncovered by a lifted chin must come from between them: mirroring
// straight outward would leave the neck and fetch the background instead.
function neckSpan(lum,jaw,centre){
 const left=[],right=[],top=centre[1]-jaw.chinR;
 for(let y=top-5;y>top-17;y-=1){
  for(const [dir,list] of [[-1,left],[1,right]]){
   let x=0;
   while(x<70){
    const l=lum(centre[0]+dir*(x+1),y);
    if(l<0.42*jaw.skin||l>1.6*jaw.skin)break;
    x++;
   }
   list.push(x);
  }
 }
 const mid=a=>a.sort((p,q)=>p-q)[a.length>>1];
 return [centre[0]-Math.max(18,Math.min(64,mid(left))),centre[0]+Math.max(18,Math.min(64,mid(right)))];
}

// How far clean neck skin reaches below the jaw before a collar, a chain or the
// chest takes over, mm. The fill behind the chin is taken from this strip.
function neckRoom(lum,jaw,centre){
 const runs=[];
 for(let a=-0.5;a<=0.501;a+=0.1){
  const f=(a/JAW_SPAN+1)*0.5*(JAW_N-1),R=jaw.radius[Math.round(f)],s=Math.sin(a),c=-Math.cos(a);
  const at=d=>lum(centre[0]+s*(R+d),centre[1]+c*(R+d));
  let d=8,ref=(at(6)+at(7)+at(8))/3;
  while(d<26){
   const v=at(d+1);
   if(Math.abs(v-ref)>0.16*Math.max(0.15,ref)||Math.abs(v-at(d-1))>0.12*Math.max(0.15,ref))break;
   ref+=0.2*(v-ref);d++;
  }
  runs.push(d);
 }
 runs.sort((p,q)=>p-q);
 return Math.max(9,Math.min(24,runs[2]-1));
}

// Per direction, how far below the jaw light clothing begins, mm (at most 34).
// Clothing is brighter and far less warm than the skin next to it; hair is
// neither and may move with the jaw it lies on.
function collarSlack(rgb,jaw,centre){
 const MOST=34,raw=new Float32Array(JAW_N).fill(MOST);
 const warm=c=>(c[0]-c[2])/Math.max(0.05,c[0]);
 for(let i=0;i<JAW_N;i++){
  const a=JAW_SPAN*(2*i/(JAW_N-1)-1),s=Math.sin(a),c=-Math.cos(a);
  const inner=rgb(centre[0]+s*(jaw.radius[i]-6),centre[1]+c*(jaw.radius[i]-6)),limit=0.55*warm(inner);
  for(let d=3,hit=0;d<MOST;d++){
   const p=rgb(centre[0]+s*(jaw.radius[i]+d),centre[1]+c*(jaw.radius[i]+d));
   const cloth=0.3*p[0]+0.59*p[1]+0.11*p[2]>0.62*jaw.skin&&warm(p)<limit;
   hit=cloth?hit+1:0;
   if(hit===2){raw[i]=Math.max(6,d-2);break}
  }
 }
 const low=raw.map((_,i)=>{let m=MOST;for(let k=-6;k<=6;k++)m=Math.min(m,raw[Math.min(JAW_N-1,Math.max(0,i+k))]);return m});
 return gaussLine(low,4);
}

// Per direction, how far the jaw outline may drop with an open mouth, mm. Where
// the neck is a separate layer nothing limits it; where the skin is uncut it can
// only go as far as it can give way below. Between the two the limit changes
// slowly along the jaw: a sudden change would show as a dent in the outline.
function jawTravel(jaw,slack){
 const FREE=40,EASE=0.30,bin=2*JAW_SPAN/(JAW_N-1),out=new Float32Array(JAW_N);
 for(let i=0;i<JAW_N;i++){const cut=smooth01(0.65,0.95,jaw.win[i]);out[i]=0.62*slack[i]*(1-cut)+FREE*cut}
 for(let i=1;i<JAW_N;i++)out[i]=Math.min(out[i],out[i-1]+EASE*bin*jaw.radius[i]);
 for(let i=JAW_N-2;i>=0;i--)out[i]=Math.min(out[i],out[i+1]+EASE*bin*jaw.radius[i]);
 return gaussLine(out,5);
}

// Linear colour of the lit skin around the mouth. rgb(x,y) returns sRGB 0..1.
function faceTone(rgb,jaw,centre){
 const seen=[];
 for(let i=0;i<JAW_N;i+=3){
  const a=JAW_SPAN*(2*i/(JAW_N-1)-1);
  if(Math.abs(a)<1.25)for(const d of [6,10])seen.push(rgb(centre[0]+Math.sin(a)*(jaw.radius[i]-d),centre[1]-Math.cos(a)*(jaw.radius[i]-d)));
 }
 const tone=c=>0.3*c[0]+0.59*c[1]+0.11*c[2];
 seen.sort((a,b)=>tone(a)-tone(b));
 // The brighter half: teeth sit in front, where the light reaches them.
 const best=seen.slice(seen.length>>1,Math.ceil(seen.length*0.9));
 return best.length?[0,1,2].map(k=>Math.pow(best.reduce((s,c)=>s+c[k],0)/best.length,2.2)):null;
}

function sampleJaw(jaw,centre,x,y){
 const dx=x-centre[0],dy=y-centre[1];
 const f=Math.min(1,Math.max(0,(Math.atan2(dx,-dy)/JAW_SPAN+1)*0.5))*(JAW_N-1);
 const i=Math.min(JAW_N-2,Math.floor(f)),t=f-i;
 return {a:Math.abs(Math.atan2(dx,-dy)),d:Math.hypot(dx,dy)-(jaw.radius[i]*(1-t)+jaw.radius[i+1]*t),win:jaw.win[i]*(1-t)+jaw.win[i+1]*t};
}

// A visible ear borders the cheek for several rows.
function earRoot(label,centre,side){
 const roots=[];
 if(label)for(let row=20;row<=50;row++){
  const part=x=>label(centre[0]+side*x,centre[1]+row);
  for(let x=40;x<86;x++)if([7,8].includes(part(x))&&part(x-2)===1){roots.push(x-0.23*(row-22));break}
 }
 roots.sort((a,b)=>a-b);
 return roots.length>=10?roots[roots.length>>1]:0;
}

// The sides on which nothing but the background lies beside the neck. There the jaw can
// part from the neck all the way to its corner, and the head turns without dragging the
// neck along. For each side null, or the outline of the neck where it goes in behind the
// jaw: x from the mouth, the height and the angle on the jawline.
// solid(x,y): something in the picture; label(x,y): part of the face, if known.
function bareNeck(solid,jaw,centre,label=null,lum=null){
 const mid=(JAW_N-1)/2;
 return [-1,1].map(side=>{
  const at=(a,d)=>{const r=jaw.radius[Math.max(0,Math.min(JAW_N-1,Math.round(mid*(1+side*a/JAW_SPAN))))]+d;return [centre[0]+side*Math.sin(a)*r,centre[1]-Math.cos(a)*r]};
  let corner=0;
  for(let a=0.6;a<1.52;a+=0.01)if([0,0.02,0.04].every(e=>!solid(...at(a+e,4)))){corner=a;break}
  if(corner<0.95)return null;
  const y=at(corner,3)[1],rows=[],collar=[];
  for(let h=2;h<=16;h++){
   let x=15;while(x<80&&solid(centre[0]+side*(x+1),y-h))x++;
   if(label&&label(centre[0]+side*(x-3),y-h)===16)collar.push(h);
   if(x<25||x>70||(label?label(centre[0]+side*(x-3),y-h)!==14:lum&&lum(centre[0]+side*(x-3),y-h)<0.5*jaw.skin))continue;
   if([3,6,9].some(d=>solid(centre[0]+side*(x+d),y-h)))continue;
   rows.push([h,x]);
  }
  // A high shirt collar can leave just a short run of exposed skin.
  const short=rows.length>=4&&rows[3][0]===5&&collar.filter(h=>h>5).length>=7;
  if(rows.length<9&&!short)return null;
  const top=rows.slice(0,4);
  const ear=earRoot(label,centre,side);
  return {x:top.reduce((s,r)=>s+r[1],0)/top.length+0.6,y,corner,ear};
 });
}
// Across an exposed neck, preserve the broad change of light from left to
// right. Never repeat a patch containing the silhouette or the chin shadow.
function neckTones(pick,label,jaw,centre,bare,room){
 if(!bare.every(Boolean))return null;
 const tones=new Float32Array(13*3);
 const y=centre[1]-jaw.chinR;
 for(let i=-6;i<=6;i++){
  const width=bare[i<0?0:1].x;
  const samples=[];
  for(let h=6;h<=(label?26:room);h+=2)for(let dx=-4;dx<=4;dx+=2){
   const x=centre[0]+i*(width-6)/6+dx;
   if(label&&label(x,y-h)!==14)continue;
   const c=pick(x,y-h);
   if(c[0]<0.25*jaw.skin||c[2]>c[0]*1.06)continue;
   samples.push(c);
  }
  if(samples.length<4)return null;
  samples.sort((a,b)=>a[1]-b[1]);
  const band=samples.slice(Math.floor(samples.length*0.4),Math.ceil(samples.length*0.8));
  for(let c=0;c<3;c++)tones[3*(6+i)+c]=(band.reduce((s,v)=>s+v[c],0)/band.length)**2.2;
 }
 // Confine the fine grain sample to a continuous patch of neck. A
 // short crop or a high collar can leave only a few millimetres.
 let depth=room;
 if(label)for(let h=6;h<=29;h++){
  if([-12,-6,0,6,12].some(dx=>label(centre[0]+dx,y-h)!==14))break;
  depth=h;
 }
 return {tones,depth};
}
// Past that corner the picture itself shows where the cheek ends. The jawline found is put
// there, or the cut would take a slice off the cheek, and eased into it before the corner.
function freeJaw(jaw,bare,solid,centre,drawn=false){
 const win=jaw.win.slice(),radius=jaw.radius.slice(),mid=(JAW_N-1)/2,step=JAW_SPAN/mid;
 for(const e of [0,1]){
  if(!bare[e])continue;
  const side=e?1:-1,off=new Float32Array(mid+1),from=Math.min(mid-2,Math.ceil((bare[e].corner+0.10)/step));
  for(let k=from;k<=mid;k++){
   const a=k*step,r=jaw.radius[mid+side*k];let d=-6;
   while(d<9&&solid(centre[0]+side*Math.sin(a)*(r+d+0.25),centre[1]-Math.cos(a)*(r+d+0.25)))d+=0.25;
   off[k]=d>=9||d<=-6?(k>from?off[k-1]:0):d+0.1;
  }
  for(let k=0;k<from;k++)off[k]=off[from]*smooth01(from-0.22/step,from,k);
  const even=gaussLine(off,1.5);
  for(let k=1;k<=mid;k++){const i=mid+side*k;win[i]=Math.max(win[i],smooth01(0.1,0.5,k*step));if(!drawn)radius[i]+=even[k]}
 }
 // Both ends meet open air. A low-confidence patch under the chin
 // must not carry a stripe of the original neck along with the head.
 if(bare.every(Boolean))win.fill(1);
 return {...jaw,win,radius,open:bare.map(b=>b?.corner||0)};
}

// Where the jaw parts from the neck nothing of the head is seen beyond its rim. The sheet
// falls away steeply there, and in a turned head its cells fold over the cheek and bite
// teeth out of the outline. So it goes on beyond the rim as deep as it is just inside.
function carryRim(pose,bPos,jaw,centre){
 const mid=(JAW_N-1)/2,sum=new Float32Array(JAW_N),n=new Float32Array(JAW_N),at=i=>sampleJaw(jaw,centre,bPos[i],bPos[i+1]);
 const bin=i=>Math.round((1+Math.atan2(bPos[i]-centre[0],centre[1]-bPos[i+1])/JAW_SPAN)*mid);
 for(let i=0;i<bPos.length;i+=3){
  const b=bin(i),{d}=at(i);
  if(b<-6||b>JAW_N+5||d<-5||d>1)continue;
  for(let k=Math.max(0,b-4);k<=Math.min(JAW_N-1,b+4);k++){const w=1/(1+Math.abs(k-b));sum[k]+=w*pose[i/3*2];n[k]+=w}
 }
 for(let k=1;k<JAW_N;k++)if(!n[k]&&n[k-1]){sum[k]=sum[k-1];n[k]=n[k-1]}
 for(let k=JAW_N-2;k>=0;k--)if(!n[k]&&n[k+1]){sum[k]=sum[k+1];n[k]=n[k+1]}
 if(!n[mid])return;
 const rim=gaussLine(sum.map((v,k)=>v/n[k]),6);
 for(let i=0,j=0;i<bPos.length;i+=3,j+=2){
  const a=Math.atan2(bPos[i]-centre[0],centre[1]-bPos[i+1]),e=a<0?0:1;
  const {d}=at(i),f=Math.max(0,Math.min(JAW_N-1,(1+a/JAW_SPAN)*mid)),k=Math.min(JAW_N-2,Math.floor(f)),t=f-k,edge=rim[k]*(1-t)+rim[k+1]*t;
  if(!jaw.open?.[e])continue;
  const w=smooth01(-4,1,d)*smooth01(40,24,d)*smooth01(1.75,1.3,Math.abs(a))*smooth01(0.05,0.3,Math.abs(a));
  pose[j]+=w*(edge-pose[j]);pose[j+1]+=w*(1-pose[j+1]);
 }
}

// Split one pose surface into a rigid head and a calmer neck. The two agree
// wherever the window is zero, so the layers never open a seam there.
function splitJawPose(back,bPos,jaw,centre){
 const head=back.slice(),neck=back.slice(),chinY=centre[1]-jaw.chinR;
 for(let i=0,j=0;i<bPos.length;i+=3,j+=2){
  const x=bPos[i],y=bPos[i+1],{d,win,a}=sampleJaw(jaw,centre,x,y);
  // Everything inside the jawline is one rigid skull; where hair keeps the
  // layers joined, that rigidity eases out over the hair instead of the skin.
  const rigid=smooth01(HAIR_LAYERS?36:16,1,d)*smooth01(1.55,1.25,a);
  head[j+1]+=rigid*(1-head[j+1]);
  // Jaw depth follows one smooth arch, so no part of the chin outruns the rest.
  const edge=smooth01(-16,-2,d)*rigid,arch=jaw.chinZ-0.016*(x-centre[0])**2;
  if(arch>head[j])head[j]+=edge*(arch-head[j]);
  neck[j]=head[j];neck[j+1]=head[j+1];
  if(win<=0)continue;
  const w=win*(1-smooth01(22,48,d));
  neck[j]+=w*(-6-neck[j]);
  neck[j+1]+=w*(0.42*smooth01(chinY-42,chinY-2,y)-neck[j+1]);
 }
 return {head,neck};
}

// With the hair on a layer of its own nothing keeps jaw and neck together at the sides
// any more: they part all along the jawline, nearly up to the ears. But only as far as
// the outline found is the real one. If the face still goes on outside of it, a turn
// would tear a hole there. label(x,y): part of the face at a point in head mm.
function jawTrust(jaw,centre,label,covered=false){
 const mid=(JAW_N-1)/2;
 const ends=[-1,1].map(side=>{
  let end=0,miss=0,known=0;
  for(let k=1;k<=mid;k++){
   const a=JAW_SPAN*k/mid;if(a>1.42)break;
   const r=jaw.radius[mid+side*k],at=d=>label(centre[0]+side*Math.sin(a)*(r+d),centre[1]-Math.cos(a)*(r+d));
   const out=[4,6,8].map(at);
   known+=out.some(v=>v>0)?1:0;
   // A separate throat can cover the skin hidden by a high collar.
   // Without it keep that part of the photograph intact.
   if(out.filter(v=>v===1).length>=2||(!covered&&[3,6,9,12].some(d=>at(d)===15||at(d)===16))){if(++miss>3)break}
   else{miss=0;end=a}
  }
  return known>20?end:0;
 });
 // Where one side is wrong the other is not much of a witness either.
 const least=Math.min(...ends);
 return least<1.05?[least,least]:ends;
}
const jawReach=end=>smooth01(1.05,1.36,end);
function wideJaw(jaw,ends){
 const win=jaw.win.slice(),mid=(JAW_N-1)/2;
 for(let i=0;i<JAW_N;i++){const end=ends[i<mid?0:1];win[i]=Math.max(win[i],end>0.45?smooth01(end,end-0.22,Math.abs(JAW_SPAN*(i/mid-1))):0)}
 return {...jaw,win};
}
// Where the parting is new the hidden neck gets the pose it has below the chin.
function freeNeck(pose,bPos,jaw,centre){
 const out=pose.slice(),chinY=centre[1]-jaw.chinR;
 for(let i=0,j=0;i<bPos.length;i+=3,j+=2){
  const {d,win}=sampleJaw(jaw,centre,bPos[i],bPos[i+1]),w=win*(1-smooth01(22,48,d));
  out[j]+=w*(-6-out[j]);out[j+1]+=w*(0.42*smooth01(chinY-42,chinY-2,bPos[i+1])-out[j+1]);
 }
 return out;
}

// Reads the decoded hair mask at a point in head mm; map: picture to head.
function hairReader(found,map){
 if(!found||!map)return ()=>0;
 const [[a,b,e],[c,d,f]]=map,det=a*d-b*c,{w,h,box:[l,t,r,m],data}=found;
 return (x,y)=>{
  const u=(d*(x-e)-b*(y-f))/det,v=(a*(y-f)-c*(x-e))/det;
  const i=Math.floor((u-l)/(r-l)*w),j=Math.floor((1-v-t)/(m-t)*h);
  return i>=0&&i<w&&j>=0&&j<h?data[j*w+i]:0;
 };
}
// On which side the hair falls behind the neck: 1, or 0 where it hangs in front, over
// the cheek or the neck. hair(x,y): how much of it lies at a point in head mm.
function hairBehind(hair,jaw,centre,{half,x:middle}){
 const chinY=centre[1]-jaw.chinR,mid=(JAW_N-1)/2;
 return [-1,1].map(side=>{
  let over=0,n=0,low=0,m=0;
  for(let a=0.70;a<=1.15;a+=0.05){
   const r=jaw.radius[Math.round(mid*(1+side*a/JAW_SPAN))];
   for(const d of [4,7,10]){over+=hair(centre[0]+side*Math.sin(a)*(r-d),centre[1]-Math.cos(a)*(r-d));n++}
  }
  for(let u=0.5;u<=0.8;u+=0.1)for(let y=chinY-24;y<=chinY+8;y+=4){low+=hair(middle+side*u*half,y);m++}
  return 1-smooth01(0.12,0.40,Math.max(over/n,low/m));
 });
}
// What lies under the hair, whatever the hairstyle: the inside of the cut-out person near
// hair, in the colour of that hair. Head, scarf and hair all move differently, and
// without it the background shines through wherever they part. It stays clear of the
// outline, so nothing new shows around the person. RGB and the distance from the outline
// as a share of CORE_MM, or null without hair.
const CORE_MM=24;
function hairCore(photo,parts,map){
 if(!photo||!parts||!map)return null;
 const {px,w:pw,h:ph}=photo,{matte,w:mw,h:mh}=parts,ppm=ph/Math.hypot(map[0][1],map[1][1]);
 if(!(ppm>0.5))return null;
 const scale=Math.min(1,1.8/ppm),w=Math.max(8,Math.round(pw*scale)),h=Math.max(8,Math.round(ph*scale)),n=w*h,mm=ppm*scale,R=v=>Math.max(1,Math.round(v*mm));
 const solid=new Float32Array(n),hair=new Float32Array(n),rgb=[0,1,2].map(()=>new Float32Array(n));
 let count=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const k=y*w+x,o=4*(Math.min(ph-1,Math.floor((y+0.5)/h*ph))*pw+Math.min(pw-1,Math.floor((x+0.5)/w*pw)));
  if(px[o+3]<150)continue;
  solid[k]=1;
  if(matte[4*(Math.min(mh-1,Math.floor((y+0.5)/h*mh))*mw+Math.min(mw-1,Math.floor((x+0.5)/w*mw)))]<170)continue;
  hair[k]=1;count++;for(let j=0;j<3;j++)rgb[j][k]=px[o+j];
 }
 if(count<40*mm*mm)return null;
 // Close narrow gaps, then every hole that the background does not reach from outside.
 const wide=meanWH(solid,w,h,R(1.2)).map(v=>v>1e-4?1:0),shut=meanWH(wide,w,h,R(1.2)).map(v=>v>0.9999?1:0);
 for(let k=0;k<n;k++)if(solid[k])shut[k]=1;
 const seen=new Uint8Array(n),stack=new Int32Array(n),outside=new Float32Array(n),holes=[];
 const spread=start=>{
  let top=0,size=0,open=false;stack[top++]=start;seen[start]=1;
  while(size<top){
   const k=stack[size++],x=k%w,y=(k-x)/w;
   if(!x||!y||x===w-1||y===h-1)open=true;
   for(const o of [x?k-1:-1,x<w-1?k+1:-1,k-w,k+w])if(o>=0&&o<n&&!seen[o]&&!shut[o]){seen[o]=1;stack[top++]=o}
  }
  if(open)for(let i=0;i<size;i++)outside[stack[i]]=1;
  else holes.push(stack.slice(0,size));
 };
 for(let k=0;k<n;k++)if(!shut[k]&&!seen[k])spread(k);
 // Loops of loose strands along the outline are open in the photograph and stay so.
 const rim=meanWH(outside,w,h,R(9)),close=meanWH(outside,w,h,R(4.5));
 for(const hole of holes)if(hole.length<140*mm*mm){
  const edge=hole.length<7*mm*mm?close:rim;
  if(hole.every(k=>edge[k]<1e-5))for(const k of hole)shut[k]=1;
 }
 // How deep inside, in cells: the farther the head turns, the more has to stay clear.
 const deep=Float32Array.from(shut,v=>v?1e4:0),step=(k,o,d)=>{if(deep[o]+d<deep[k])deep[k]=deep[o]+d};
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const k=y*w+x;if(x)step(k,k-1,1);if(y){step(k,k-w,1);if(x)step(k,k-w-1,1.414);if(x<w-1)step(k,k-w+1,1.414)}}
 for(let y=h-1;y>=0;y--)for(let x=w-1;x>=0;x--){const k=y*w+x;if(x<w-1)step(k,k+1,1);if(y<h-1){step(k,k+w,1);if(x)step(k,k+w-1,1.414);if(x<w-1)step(k,k+w+1,1.414)}}
 const near=meanWH(meanWH(hair,w,h,R(12)),w,h,R(5)),data=new Uint8Array(n*4);
 // It reaches well under the cheek, which moves away over it.
 // Close by the very strands, farther off their mean.
 // The rim of the hair has skin or background mixed in.
 const pure=meanWH(hair,w,h,R(0.9));
 for(let k=0;k<n;k++)if(hair[k]&&pure[k]<0.9){hair[k]=0;for(const v of rgb)v[k]=0}
 const tones=[0.5,2.5,14].map(r=>({m:meanWH(hair,w,h,R(r)),c:rgb.map(v=>meanWH(v,w,h,R(r)))}));
 for(let k=0;k<n;k++){
  const alpha=Math.min(1,deep[k]/(CORE_MM*mm))*smooth01(0.03,0.10,near[k]);
  const t=tones.find(({m})=>m[k]>0.12)||(tones[2].m[k]>0.004?tones[2]:null);
  if(!t||alpha<=0)continue;
  // Inside a head of hair little light is left.
  for(let j=0;j<3;j++)data[4*k+j]=Math.round(0.66*t.c[j][k]/t.m[k]);
  data[4*k+3]=Math.round(255*alpha);
 }
 return {data,w,h};
}
// Scan the edited matte in head millimetres. A lock falling behind a shoulder
// narrows from the inside out, while one on the chest stays beside the collar.
// Keep the last broad strip as a source for hair hidden behind clothing.
const HAIR_TOP=64,HAIR_ROWS=HAIR_TOP+64;
function rearHairRows(parts,map,chinY,{half,x:middle}){
 const {matte,w,h}=parts,[[a,b,e],[c,d,f]]=map,det=a*d-b*c;
 const rows=new Float32Array(HAIR_ROWS*2*4),long=[0,0],rear=[0,0],short=[0,0];
 for(const side of [-1,1]){
  const k=side<0?0:1,lines=[];
  for(let i=0;i<HAIR_ROWS;i++){
   const y=chinY+HAIR_TOP-i-f;
   let start=0,best=0,inner=0,outer=0;
   for(let r=Math.floor(half*0.48);r<=190;r++){
    const x=middle+side*r-e,u=(d*x-b*y)/det,v=(a*y-c*x)/det;
    const found=u>=0&&u<1&&v>0&&v<=1&&matte[4*(Math.floor((1-v)*h)*w+Math.floor(u*w))]>190;
    if(!found){start=0;continue}
    if(!start)start=r;
    if(r-start>best){best=r-start;inner=start;outer=r}
   }
   lines.push({inner,outer,best});
  }
  // Require substantial hair from the cheek to the shoulder. Neither a
  // short bob nor a stray dark patch on a jacket should grow a new tail.
  const broad=lines.slice(HAIR_TOP-12,HAIR_TOP+42);
  // A tied tail can be broad at the jaw but leaves the upper cheek
  // exposed. Only a continuous side lock needs a backing there.
  const cheek=lines.slice(HAIR_TOP-58,HAIR_TOP-36).filter(r=>r.best>=13&&r.inner<half*1.65);
  const bob=cheek.length>=16&&lines.slice(HAIR_TOP-32,HAIR_TOP-6).filter(r=>r.best>=13&&r.inner<half*1.42).length>=22;
  const low=lines.slice(HAIR_TOP+32,HAIR_TOP+64).filter(r=>r.best>=10);
  if(broad.filter(r=>r.best>=10).length>=49&&low.length>=10)long[k]=1;
  else if(bob)short[k]=1;
  else{
   // A tail starts behind the jaw and runs down past the collar.
   // Use its actual silhouette. Do not tile it up towards the ear.
   const tail=lines.slice(HAIR_TOP-20,HAIR_TOP+12).filter(r=>r.best>=14&&r.inner>half*0.78);
   if(cheek.length<8&&tail.length>=24)rear[k]=1;
   continue;
  }
  const inset=low.filter(r=>r.inner>half*1.35).length/Math.max(1,low.length);
  rear[k]=long[k]?smooth01(0.3,0.75,inset):0;
  const left=gaussLine(lines.map(r=>r.inner),3),right=gaussLine(lines.map(r=>r.outer),3);
  // Stay below the earrings, and above the tips. Use the nearest
  // complete row at either end of the usable band.
  const usable=i=>lines[i].best>=14&&right[i]-left[i]>=14&&left[i]<half*1.55&&i>=HAIR_TOP-30&&i<=HAIR_TOP+(long[k]?12:-13);
  let source=lines.findIndex((_,i)=>usable(i));
  if(source<0){long[k]=short[k]=rear[k]=0;continue}
  for(let i=0;i<HAIR_ROWS;i++){
   // Once covered, continue down the back using the texture above the
   // shoulder. Never sample a collar or cast an isolated strand as a sheet.
   if(usable(i))source=i;
   const j=4*(i*2+k);
   rows[j]=left[source]+3;
   rows[j+1]=right[source]-3;
   rows[j+2]=HAIR_TOP-source;
   rows[j+3]=Math.max(0,rows[j+1]-rows[j]);
  }
 }
 return {rows,long,rear,short};
}

// Weight of that for each vertex, signed by the side it is on.
function behindWeights(bPos,behind,{half,x:middle},chinY,tied=[1,1],cloth=null){
 const out=new Float32Array(bPos.length/3);
 for(let i=0;i<out.length;i++){
  const u=(bPos[i*3]-middle)/half,y=bPos[i*3+1],k=u<0?0:1;
  out[i]=Math.sign(u)*behind[k]*0.92*Math.max(tied[k]?0:cloth?.[i]||0,smooth01(0.45,0.95,Math.abs(u))
   // Tied hair from the ear down. The rest belongs to the cheek and lets go below the jaw.
   *(tied[u<0?0:1]?smooth01(chinY+46,chinY-16,y):smooth01(chinY+4,chinY-24,y)));
 }
 return out;
}
// How high the clothes reach beside the neck, left and right, in mm above the chin.
function clothTops(label,middle,chinY){
 return [-1,1].map(side=>{
  for(let up=40;up>-60;up-=2){let n=0;for(let x=28;x<=66;x+=2){const v=label(middle+side*x,chinY+up);if(v===15||v===16)n++}if(n>=3)return up}
  return -60;
 });
}
// How firmly hair is held by the clothes it runs into, 0-1 per vertex: ends tucked into a
// scarf or a collar stay there. Along the jaw the hair belongs to the face.
function clothNear(label,bPos,jaw,centre){
 const out=new Float32Array(bPos.length/3),low=centre[1]-jaw.chinR,tops=clothTops(label,centre[0],low);
 // Tips that only touch a low collar are free: that is how a bob hangs.
 const tucked=tops.map(top=>smooth01(5,11,top));
 for(let i=0;i<out.length;i++){
  const x=bPos[i*3],y=bPos[i*3+1],into=tucked[x<centre[0]?0:1];
  if(!into)continue;
  if(Math.abs(x-centre[0])>95||y>low+60||y<low-60)continue;
  const free=smooth01(-6,12,sampleJaw(jaw,centre,x,y).d);
  if(!free)continue;
  let near=99;
  for(let r=0;r<=30&&near>98;r+=2)for(let a=0;a<(r?12:1);a++){const v=label(x+r*Math.sin(a*Math.PI/6),y-r*Math.cos(a*Math.PI/6));if(v===15||v===16){near=r;break}}
  out[i]=into*free*smooth01(30,4,near);
 }
 return out;
}
// Where the pose of the hair must not be evened out: everywhere but along the cheek.
function edgeHold(bPos,jaw,centre){
 return Float32Array.from({length:bPos.length/3},(_,i)=>{
  const {d,a}=sampleJaw(jaw,centre,bPos[i*3],bPos[i*3+1]);
  return 1-smooth01(-22,-10,d)*smooth01(26,12,d)*smooth01(0.7,0.95,a);
 });
}

// Colours for the whole head from the one photograph, per vertex. What the camera saw
// keeps its pixels (known, 0..1). Everything else, the back of the head, behind the ears,
// below the chin, takes the tone of what lies next to it on the surface. On the scalp
// that is the hair (scalp, 0..1), elsewhere the skin without it.
// colour(u,v,scalp) returns linear r, g, b, how much of a person is there and how much hair.
// Height of the hairline over the brows by the distance behind the rim of the ears, mm.
const LINE=[[-112,50],[-92,48],[-74,38],[-60,16],[-50,-8],[-42,-12],[-32,2],[-20,13],[4,13],[16,2],[30,-34],[46,-58],[80,-68]];
// Close to an edge that hides something the pixel may show either side.
const RING=[0,2,4].flatMap(r=>r?Array.from({length:8},(_,i)=>[Math.round(r*Math.cos(i*Math.PI/4)),Math.round(r*Math.sin(i*Math.PI/4))]):[[0,0]]);
function headPaint({pos,uv,normal,tri,brow,ear,wide},colour){
 const n=pos.length/3,N=512,depth=new Float32Array(N*N).fill(-Infinity),px=v=>uv[v*2]*N-0.5,py=v=>(1-uv[v*2+1])*N-0.5;
 for(let i=0;i<tri.length;i+=3){
  const a=tri[i],b=tri[i+1],c=tri[i+2],ax=px(a),ay=py(a),bx=px(b)-ax,by=py(b)-ay,cx=px(c)-ax,cy=py(c)-ay,area=bx*cy-by*cx;
  if(!(Math.abs(area)>1e-6))continue;
  const X0=Math.max(0,Math.ceil(ax+Math.min(0,bx,cx))),X1=Math.min(N-1,Math.floor(ax+Math.max(0,bx,cx)));
  const Y0=Math.max(0,Math.ceil(ay+Math.min(0,by,cy))),Y1=Math.min(N-1,Math.floor(ay+Math.max(0,by,cy)));
  for(let y=Y0;y<=Y1;y++)for(let x=X0;x<=X1;x++){
   const s=((x-ax)*cy-(y-ay)*cx)/area,t=(bx*(y-ay)-by*(x-ax))/area;
   if(s<0||t<0||s+t>1)continue;
   const z=(1-s-t)*pos[a*3+2]+s*pos[b*3+2]+t*pos[c*3+2],k=y*N+x;
   if(z>depth[k])depth[k]=z;
  }
 }
 const fill=new Float32Array(n*3),known=new Float32Array(n),scalp=new Float32Array(n),strand=new Float32Array(n),sure=new Uint8Array(n);
 for(let v=0;v<n;v++){
  const y=pos[v*3+1],z=pos[v*3+2];
  // Where hair starts on a head: from the forehead over the temples, down in front of
  // the ears, around them and along the nape. The ears themselves stay free.
  const back=ear-z,k=LINE.findIndex(p=>back<p[0]),[b0,h0]=LINE[Math.max(0,k<0?LINE.length-1:k-1)],[b1,h1]=LINE[k<0?LINE.length-1:k];
  const line=brow+h0+(b1>b0?(back-b0)/(b1-b0):0)*(h1-h0);
  const lobe=smooth01(wide-13,wide-8,Math.abs(pos[v*3]))*smooth01(-36,-28,back)*smooth01(26,18,back)*smooth01(brow+12,brow+4,y);
  scalp[v]=smooth01(line-7,line+7,y)*(1-lobe);
  const X=Math.round(px(v)),Y=Math.round(py(v));
  if(X<1||Y<1||X>N-2||Y>N-2)continue;
  let front=-Infinity;for(const [i,j] of RING)front=Math.max(front,depth[Math.max(0,Math.min(N-1,Y+j))*N+Math.max(0,Math.min(N-1,X+i))]);
  const c=colour(uv[v*2],uv[v*2+1],scalp[v]),seen=smooth01(12,5,front-z)*c[3];
  strand[v]=c[4]??1;
  known[v]=seen*smooth01(0.12,0.42,normal[v*3+2]);
  if(known[v]>0.6){sure[v]=1;for(let j=0;j<3;j++)fill[v*3+j]=c[j]}
 }
 // Vertices at the same place belong together even where the mesh is cut for its texture.
 const near=Array.from({length:n},()=>[]);
 for(let i=0;i<tri.length;i+=3)for(const [a,b] of [[0,1],[1,2],[2,0]]){near[tri[i+a]].push(tri[i+b]);near[tri[i+b]].push(tri[i+a])}
 const twin=new Map();
 for(let v=0;v<n;v++){const k=`${Math.round(pos[v*3]*50)},${Math.round(pos[v*3+1]*50)},${Math.round(pos[v*3+2]*50)}`,o=twin.get(k);if(o===undefined)twin.set(k,v);else{near[v].push(o);near[o].push(v)}}
 // From the edge of what is known inwards, then evened out. Hair and skin each on their
 // own, or whichever lies closer would run over the whole head.
 const flood=ok=>{
  const out=fill.slice(),done=new Uint8Array(n);let edge=[];
  for(let v=0;v<n;v++)if(sure[v]&&ok(v)){done[v]=1;edge.push(v)}
  if(edge.length<12)return null;
  const own=done.slice();
  while(edge.length){
   const next=new Set();for(const v of edge)for(const o of near[v])if(!done[o])next.add(o);
   edge=[...next];
   for(const v of edge){let w=0;const s=[0,0,0];for(const o of near[v])if(done[o]===1){w++;for(let j=0;j<3;j++)s[j]+=out[o*3+j]}for(let j=0;j<3;j++)out[v*3+j]=s[j]/w}
   for(const v of edge)done[v]=1;
  }
  for(let pass=0;pass<60;pass++)for(let v=0;v<n;v++){
   if(own[v]||!done[v])continue;
   let w=1;const s=[out[v*3],out[v*3+1],out[v*3+2]];
   for(const o of near[v]){w++;for(let j=0;j<3;j++)s[j]+=out[o*3+j]}
   for(let j=0;j<3;j++)out[v*3+j]=s[j]/w;
  }
  return out;
 };
 const flesh=flood(v=>scalp[v]<0.1)||fill,hair=flood(v=>scalp[v]>0.9&&strand[v]>0.6)||flood(v=>scalp[v]>0.9)||flesh;
 for(let v=0;v<n;v++)for(let j=0;j<3;j++)fill[v*3+j]=flesh[v*3+j]+(hair[v*3+j]-flesh[v*3+j])*scalp[v];
 const paint=new Float32Array(n*4);
 for(let v=0;v<n;v++){paint.set(fill.subarray(v*3,v*3+3),v*4);paint[v*4+3]=known[v]}
 return {paint,scalp};
}

// ---------------------------------------------------------------------------
// The neck as it really is: the fitted mesh, wearing the skin of the photograph
//
// Cut out of the flat picture, a neck carries along what happened to lie beside it: a
// strip of cheek behind the jaw, the inside of a collar. The mesh has its own outline
// from every side and goes on behind chin, hair and collar, where the photograph shows
// something else. Only clothes stay on the flat layer, in front of it.
// ---------------------------------------------------------------------------
// Two maps in the layout of the picture. skin: tone of the neck everywhere, without the
// shadow of the chin, and how surely the photograph itself shows neck; cloth: 0..255.
function neckMaps(px,w,h,found,shadeAt){
 if(!found?.labels)return null;
 const k=Math.min(1,512/Math.max(w,h)),W=Math.max(1,Math.round(w*k)),H=Math.max(1,Math.round(h*k)),n=W*H,{box:[l,t,r,m],labels}=found;
 const lin=new Float32Array(n*3),part=new Int8Array(n),solid=new Float32Array(n);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const o=y*W+x,x0=Math.floor(x/k),y0=Math.floor(y/k),x1=Math.max(x0+1,Math.min(w,Math.floor((x+1)/k))),y1=Math.max(y0+1,Math.min(h,Math.floor((y+1)/k)));
  let a=0,c=0;const sum=[0,0,0];
  for(let j=y0;j<y1;j++)for(let i=x0;i<x1;i++){const q=(j*w+i)*4,v=px[q+3]/255;a+=v;c++;for(let e=0;e<3;e++)sum[e]+=px[q+e]/255*v}
  solid[o]=a/c;for(let e=0;e<3;e++){lin[o*3+e]=a>0?(sum[e]/a)**2.2:0}
  const i=Math.floor(((x+0.5)/W-l)/(r-l)*found.w),j=Math.floor(((y+0.5)/H-t)/(m-t)*found.h);
  part[o]=i>=0&&i<found.w&&j>=0&&j<found.h?labels[j*found.w+i]:-1;
 }
 const R=Math.max(1,Math.round(0.006*Math.max(W,H))),sure=test=>meanWH(Float32Array.from(part,(v,o)=>test(v)&&solid[o]>0.98?1:0),W,H,R).map(v=>v>0.985?1:0);
 const neck=sure(v=>v===14),count=neck.reduce((a,v)=>a+v,0);
 if(count<40)return null;
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const o=y*W+x;if(!neck[o])continue;
  const g=shadeAt((x+0.5)/W,1-(y+0.5)/H);
  for(let e=0;e<3;e++)lin[o*3+e]/=Math.max(0.25,g[e]);
 }
 const soft=meanWH(meanWH(neck,W,H,R*2),W,H,R*2),heart=soft.map(v=>v>0.93?1:0),tone=spread(lin,heart.reduce((a,v)=>a+v,0)<40?neck:heart,W,H,3),skin=new Uint8Array(n*4),out=new Uint8Array(n);
 const wide=[0,1,2].map(e=>{const v=new Float32Array(n);for(let o=0;o<n;o++)v[o]=tone[o*4+e];const near=meanWH(meanWH(v,W,H,R),W,H,R),q=Math.round(0.02*Math.max(W,H)),far=meanWH(meanWH(v,W,H,q),W,H,q);for(let o=0;o<n;o++)far[o]+=(near[o]-far[o])*smooth01(0.02,0.5,soft[o]);return far});
 for(let o=0;o<n;o++){
  for(let e=0;e<3;e++)skin[o*4+e]=Math.round(255*Math.min(1,wide[e][o])**(1/2.2));
  // Its rim is lit from behind and stays out, or it is left as a line on the neck.
  skin[o*4+3]=Math.round(255*smooth01(0.90,1,soft[o]));
 }
 // The clothes take a narrow strip of what lies next to them along, with the shade in the
 // fold, and run out softly into the neck. The face itself is never part of it.
 const all=Float32Array.from(part,v=>v<0||v===15||v===16?1:0),strip=meanWH(meanWH(all,W,H,R*2),W,H,R);
 // Beside the tips of hair that strip is their shade and would stay on the neck as a smudge.
 const beside=meanWH(meanWH(Float32Array.from(part,v=>v===17?1:0),W,H,R*2),W,H,R);
 // So is the dark tip of a pale collar between hair and neck.
 const lum=o=>0.2126*lin[o*3]+0.7152*lin[o*3+1]+0.0722*lin[o*3+2],stain=new Float32Array(n);
 const pale=meanWH(Float32Array.from(part,(v,o)=>(v===15||v===16)&&lum(o)>0.42?1:0),W,H,R*5),skinNear=meanWH(Float32Array.from(part,v=>v===14?1:0),W,H,R*3);
 for(let o=0;o<n;o++)if(pale[o]>0.02&&skinNear[o]>0.03&&beside[o]>0.01&&lum(o)<0.40)stain[o]=1;
 const stained=meanWH(meanWH(stain,W,H,R),W,H,1);
 for(let o=0;o<n;o++)out[o]=Math.round(255*(1-smooth01(0.15,0.6,stained[o]))*Math.max(all[o],part[o]===1?0:smooth01(0.04,0.42,strip[o])*(1-smooth01(0.02,0.12,beside[o]))));
 // Crumbs of the collar between the tips of the hair would hang in the air.
 const body=Float32Array.from(part,(v,o)=>v!==0&&v!==17&&solid[o]>0.6?1:0),core=meanWH(body,W,H,R*2).map(v=>v>0.93?1:0),firm=meanWH(core,W,H,R*2);
 for(let o=0;o<n;o++)out[o]=Math.round(out[o]*smooth01(0.02,0.10,firm[o]));
 // Once a collar crosses the neck, it continues under the hair. Otherwise
 // the mesh paints a second strip of skin beyond the shirt when a lock
 // swings away. Extend only the exclusion mask, never the shirt texture.
 const outside=Float32Array.from(part,v=>v===1||v===14||v===17||v===7||v===8?0:1);
 const middle=Math.round(neck.reduce((a,v,i)=>a+v*(i%W),0)/count),minRun=Math.max(2,R);
 for(let y=0;y<H;y++)for(const dir of [-1,1]){
  let cloth=0;
  for(let x=middle;x>=0&&x<W;x+=dir){
   const i=y*W+x;
   if(part[i]===15||part[i]===16)cloth++;
   else if(part[i]===17&&cloth>=minRun)outside[i]=1;
   else cloth=0;
  }
 }
 const inner=meanWH(meanWH(outside,W,H,R*2),W,H,R),pair=new Uint8Array(n*2);
 for(let o=0;o<n;o++){pair[o*2]=out[o];pair[o*2+1]=Math.round(255*smooth01(0.93,0.995,inner[o]))}
 return {skin,cloth:pair,w:W,h:H};
}
// The part of the mesh that is neck. It is made at least as wide as the photograph shows
// the neck to be; where it is too wide, the picture ends it. label(x,y): part of the
// face at a point in head mm.
function neckPiece(pos,neck,tri,chinY,{half,x:middle},label,normal=null){
 const at=y=>Math.max(0,Math.min(39,Math.round((y-chinY+90)/3))),own=[0,1].map(()=>new Float32Array(40)),seen=[0,1].map(()=>new Float32Array(40));
 for(let v=0;v<neck.length;v++){
  const y=pos[v*3+1],x=pos[v*3]-middle;
  if(neck[v]<0.6||y<chinY-90||y>chinY+27)continue;
  const s=x<0?0:1;own[s][at(y)]=Math.max(own[s][at(y)],Math.abs(x));
 }
 // Where the photograph shows the side of a neck against the background, that is how wide
 // it is. Beside hair or a collar it goes on behind them: like a column there, a little
 // wider towards the ears and the shoulders.
 const free=[0,1].map(()=>new Uint8Array(40)),cap=[0,1].map(()=>new Float32Array(40).fill(1e3));
 for(let i=0;i<40;i++)for(const s of [0,1]){
  const at=x=>label(middle+(s?x:-x),chinY-90+i*3);
  for(let x=8;x<half*1.5;x+=1)if(at(x)===14)seen[s][i]=x;
  if(seen[s][i])free[s][i]=[2,3,4,5].every(k=>at(seen[s][i]+k)===0)?1:0;
  // Nor can it reach where the background is seen.
  for(let x=20;x<half*1.7;x+=1)if(at(x)===0&&at(x+1.5)===0){cap[s][i]=x;break}
 }
 const grow=[0,1].map(s=>{
  const v=new Float32Array(40);
  for(let i=0;i<40;i++){
   const up=i*3-90,column=half*(1.02+0.14*smooth01(-14,24,up)+0.22*smooth01(-26,-70,up));
   v[i]=free[s][i]&&i>=12?seen[s][i]+0.8:Math.max(column,i>=12?seen[s][i]+2:0);
  }
  for(let i=0;i<40;i++)v[i]=Math.min(v[i],Math.min(...cap[s].slice(Math.max(0,i-2),i+3)));
  // One quiet curve: the outline of a neck has no steps.
  const line=gaussLine(v,3.2),held=own[s].slice();
  // A sparse mesh has rows without a point of its own.
  for(let i=1;i<40;i++)if(!(held[i]>15))held[i]=held[i-1];
  for(let i=38;i>=0;i--)if(!(held[i]>15))held[i]=held[i+1];
  const body=gaussLine(Float32Array.from(held,(w,i)=>w>15?w:v[i]),1.6);
  // Narrower than the mesh only where the picture shows the edge itself.
  const shown=gaussLine(Float32Array.from(free[s],(f,i)=>f&&i>=18?1:0),2);
  return Float32Array.from(line,(w,i)=>Math.max(1-0.18*shown[i],Math.min(1.6,w/Math.max(15,body[i]))));
 });
 const out=pos.slice();
 for(let v=0;v<neck.length;v++){
  const f=Math.max(0,Math.min(38.99,(pos[v*3+1]-chinY+90)/3)),i=Math.floor(f),x=pos[v*3]-middle,g=grow[x<0?0:1];
  out[v*3]=middle+x*(1+(g[i]+(g[i+1]-g[i])*(f-i)-1)*smooth01(0.2,0.7,neck[v]));
 }
 const index=[];
 for(let i=0;i<tri.length;i+=3){
  const t=[tri[i],tri[i+1],tri[i+2]],mean=(neck[t[0]]+neck[t[1]]+neck[t[2]])/3;
  // With the underside of the jaw, which comes into view as the head turns.
  if(mean<0.08&&!(normal&&t.some(v=>normal[v*3+2]<0.5)&&t.every(v=>pos[v*3+1]<chinY+96))||t.some(v=>pos[v*3+1]<chinY-84||Math.abs(out[v*3]-middle)>1.5*half&&pos[v*3+1]<chinY-6))continue;
  index.push(...t);
 }
 return {position:out,index:Uint32Array.from(index)};
}

// How wide the neck is and where its middle lies, in head mm, from the parts of the
// face; found: the decoded mask, map: picture to head.
function neckWidth(found,map,chinY,x){
 const rows=[];
 if(found?.labels&&map){
  const {w,h,box:[l,t,r,m],labels}=found;
  for(let j=0;j<h;j++){
   let a=-1,b=-1;for(let i=0;i<w;i++)if(labels[j*w+i]===14){if(a<0)a=i;b=i}
   if(a<0)continue;
   const v=1-(t+(j+0.5)/h*(m-t)),at=i=>{const u=l+(i+0.5)/w*(r-l);return [map[0][0]*u+map[0][1]*v+map[0][2],map[1][0]*u+map[1][1]*v+map[1][2]]},p=at(a),q=at(b);
   // Right below the chin; further down it widens into the shoulders.
   if(p[1]<chinY+4&&p[1]>chinY-22&&q[0]-p[0]>30)rows.push([(q[0]-p[0])/2,(p[0]+q[0])/2]);
  }
 }
 const middle=k=>rows.map(v=>v[k]).sort((a,b)=>a-b)[rows.length>>1];
 // Hair or a collar may hide a side, so only a plausible width counts.
 return rows.length>3?{half:Math.max(42,Math.min(60,middle(0))),x:x+Math.max(-6,Math.min(6,middle(1)-x))}:{half:48,x};
}
// The collar and a tied tail can hide different amounts of each
// side. Measure the two edges above the collar, without counting
// isolated label pixels or the part that flares into the shoulders.
function neckSides(label,chinY,{half,x}){
 return [-1,1].map(side=>{
  const rows=[];
  for(let y=-5;y<=28;y++){
   let run=0,edge=0;
   for(let r=8;r<=half*1.5;r++){
    if(label(x+side*r,chinY+y)===14){
     if(++run>=3)edge=r;
    }else run=0;
   }
   if(edge>=half*0.75)rows.push(edge);
  }
  if(rows.length<6)return half;
  rows.sort((a,b)=>a-b);
  return Math.min(half*1.29,rows[Math.floor(rows.length*0.8)]+1.5);
 });
}
// The skin of the neck lies around the joint it turns on, like a column: its sides are
// as deep as the joint and hardly move when the head turns. Taken from the face in front
// of them they would slide along with the jaw.
const NECK_DEPTH=36;
// Per-vertex section of the visible neck. Use the jaw even for older photos
// without a segmentation map. Both sheets meet at the sides of the collar,
// but only the rear one can turn independently underneath the chin.
function neckTwist(pos,jaw,centre,chinY,{half,x:middle},behind){
 const out=new Float32Array(4*pos.length/3);
 for(let i=0,k=0;i<pos.length;i+=3,k+=4){
  const x=pos[i]-middle,up=pos[i+1]-chinY,across=Math.abs(x);
  if(across>=half+37||up>=56)continue;
  const {d}=sampleJaw(jaw,centre,pos[i],pos[i+1]);
  const join=behind?smooth01(-14,5,d):smooth01(-2,18,d);
  const edge=smooth01(half-16,half+5,across);
  const mask=(join*(1-edge)+0.85*smooth01(-2,19,d)*edge)*smooth01(half+37,half+8,across)*smooth01(56,23,up);
  if(!mask)continue;
  // Blend distance along the jaw normal and vertical distance. This
  // keeps the falloff continuous where the jaw curves toward the ears.
  const t=Math.max(0,Math.min(1,1-(0.68*d+0.32*(4-up))/50));
  out[k]=x/(half+6*smooth01(14,52,-up));
  out[k+1]=0.5*t**1.6;
  out[k+2]=mask;
  out[k+3]=half;
 }
 return out;
}
// Muscles pull the sides along a little, so not all the way.
const NECK_HOLD=0.8;
// cut: the layer behind the jaw. The other one carries the jaw itself, which must not bend.
// The pose of the hair: that of the face on and right around it, its own further out and
// where it is tied behind the neck, left and right.
function withFace(own,face,bPos,jaw,centre,tied=[0,0]){
 const out=own.slice();
 for(let i=0;i<out.length/2;i++){
  const w=smooth01(24,12,sampleJaw(jaw,centre,bPos[i*3],bPos[i*3+1]).d)*(1-tied[bPos[i*3]<centre[0]?0:1]);
  for(let j=0;j<2;j++)out[i*2+j]+=w*(face[i*2+j]-out[i*2+j]);
 }
 return out;
}
function neckColumn(pose,bPos,jaw,centre,{half,x:middle},depth,cut,throat=null,reach=[0,0]){
 const out=pose.slice(),chinY=centre[1]-jaw.chinR;
 for(let i=0,j=0;i<bPos.length;i+=3,j+=2){
  const x=bPos[i],y=bPos[i+1],{d}=sampleJaw(jaw,centre,x,y);
  // Hair changes what is visible, not the shape of the neck. Ease both
  // depth and twist over a broad band on each surface independently.
  // A zero depth correction must not turn off the twist mid-triangle.
  const f=NECK_HOLD*(cut?smooth01(-30,15,d):smooth01(3,52,d))*smooth01(chinY+45,chinY+12,y);
  const u=Math.abs(x-middle)/half;
  out[j]+=f*(depth+NECK_DEPTH*Math.sqrt(Math.max(0,1-u*u))-out[j]);
  // Stop before clothing and the lateral hair curtain. The uncut surface
  // must stay rigid on the skull; the hidden neck can extend under it.
  if(throat){
   const below=cut?smooth01(-32,12,d):smooth01(2,46,d);
   // Where jaw and neck part up to the ear, the side of the neck holds still as well.
   const g=reach[x<middle?0:1],top=cut?26*g:0;
   throat[j/2]=below*smooth01(1.23+0.27*g,0.72+0.40*g,u)*smooth01(chinY-66,chinY-36,y)
    *smooth01(chinY+40+top,chinY+10+top,y);
  }
 }
 return out;
}

// Repair missing neck weights from the chin landmark so the neck and shoulders
// never turn rigidly with the face. Valid model weights are left alone.
function repairNeckWeight(pos,neck,chinY){
 let low=0,n=0;
 for(let v=0;v<neck.length;v++)if(pos[v*3+1]<chinY-14){n++;low+=neck[v]}
 if(!n||low/n>0.5)return false;
 for(let v=0;v<neck.length;v++){
  const y=pos[v*3+1],z=pos[v*3+2];
  // The neck starts at the chin in front and near the skull base behind.
  neck[v]=smooth01(chinY+4+0.30*Math.max(0,45-z),chinY-16+0.30*Math.max(0,45-z),y);
 }
 return true;
}

// Pose of the fitted head for the wire view. Head and neck of the photograph lie on two
// layers, so below the jaw the lines have to follow the neck. On the face layer alone
// the chin would run down into the neck as one slope.
function wirePose(pose,pos,neck,layerPos,layerPose){
 const out=pose.slice(),step=6,cells=new Map(),key=(x,y)=>x*4096+y;
 for(let i=0;i<layerPos.length/3;i++){
  const k=key(Math.round(layerPos[i*3]/step),Math.round(layerPos[i*3+1]/step));
  if(!cells.has(k))cells.set(k,[]);
  cells.get(k).push(i);
 }
 for(let v=0;v<neck.length;v++){
  const t=smooth01(0.12,0.55,neck[v]);
  if(!(t>0))continue;
  const x=pos[v*3],y=pos[v*3+1],cx=Math.round(x/step),cy=Math.round(y/step);
  let z=0,w=0,all=0;
  for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(const i of cells.get(key(cx+a,cy+b))||[]){
   const g=Math.exp(-((layerPos[i*3]-x)**2+(layerPos[i*3+1]-y)**2)/18);
   z+=g*layerPose[i*2];w+=g*layerPose[i*2+1];all+=g;
  }
  if(all<1e-4)continue;
  out[v*2]+=t*(z/all-out[v*2]);out[v*2+1]+=t*(w/all-out[v*2+1]);
 }
 return out;
}

// Relax the pose of hair and clothing between fixed face vertices; the fitted
// mesh says nothing about them, and its facets would show up as waves in hair.
function relaxPose(pose,tri,hold,passes=40){
 const n=hold.length,cnt=new Uint8Array(n),s=new Float32Array(n*2);
 for(let i=0;i<tri.length;i++)cnt[tri[i]]=Math.min(255,cnt[tri[i]]+2);
 for(let p=0;p<passes;p++){
  s.fill(0);
  for(let i=0;i<tri.length;i+=3)for(let k=0;k<3;k++){
   const a=tri[i+k],b=tri[i+(k+1)%3];
   s[a*2]+=pose[b*2];s[a*2+1]+=pose[b*2+1];s[b*2]+=pose[a*2];s[b*2+1]+=pose[a*2+1];
  }
  for(let v=0;v<n;v++){
   const w=0.8*(1-hold[v]);
   if(!w||!cnt[v])continue;
   for(let c=0;c<2;c++)pose[v*2+c]+=w*(s[v*2+c]/cnt[v]-pose[v*2+c]);
  }
 }
}

// Smooth outer-surface normals (xy) plus coverage on a head-space grid.
function reliefField(pos,normal,neck,tri){
 const N=RELIEF_N,mid=N/2,z=new Float32Array(N*N).fill(-1e9);
 let f=new Float32Array(N*N*3);
 for(let i=0;i<tri.length;i+=3){
  const v=[tri[i],tri[i+1],tri[i+2]];
  if(neck[v[0]]+neck[v[1]]+neck[v[2]]>2.1)continue;
  const X=v.map(k=>pos[k*3]/RELIEF_STEP+mid),Y=v.map(k=>pos[k*3+1]/RELIEF_STEP+mid);
  const area=(X[1]-X[0])*(Y[2]-Y[0])-(Y[1]-Y[0])*(X[2]-X[0]);
  if(!(area>1e-7))continue;
  for(let y=Math.max(0,Math.ceil(Math.min(...Y)));y<=Math.min(N-1,Math.floor(Math.max(...Y)));y++){
   for(let x=Math.max(0,Math.ceil(Math.min(...X)));x<=Math.min(N-1,Math.floor(Math.max(...X)));x++){
    const b=((x-X[0])*(Y[2]-Y[0])-(y-Y[0])*(X[2]-X[0]))/area;
    const c=((y-Y[0])*(X[1]-X[0])-(x-X[0])*(Y[1]-Y[0]))/area,a=1-b-c;
    if(a<0||b<0||c<0)continue;
    const d=a*pos[v[0]*3+2]+b*pos[v[1]*3+2]+c*pos[v[2]*3+2],k=y*N+x;
    if(d<=z[k]||d<-60)continue;
    z[k]=d;
    f[k*3]=a*normal[v[0]*3]+b*normal[v[1]*3]+c*normal[v[2]*3];
    f[k*3+1]=a*normal[v[0]*3+1]+b*normal[v[1]*3+1]+c*normal[v[2]*3+1];
    f[k*3+2]=1;
   }
  }
 }
 for(let pass=0;pass<3;pass++){
  const g=new Float32Array(f.length);
  for(let y=1;y<N-1;y++)for(let x=1;x<N-1;x++)for(let j=0;j<3;j++){
   let s=0;
   for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)s+=f[((y+a)*N+x+b)*3+j]*(2-Math.abs(a))*(2-Math.abs(b));
   g[(y*N+x)*3+j]=s/16;
  }
  f=g;
 }
 return f;
}

// The closed lid of the mesh, as it lies on the eyeball: surface normals per eye,
// in columns along the eye (mm) and rows counted from the lid margin upward.
const LID_COLS=64,LID_ROWS=32;
function lidField({pos,tri,delta,map,features}){
 const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
 const out=new Float32Array(LID_COLS*LID_ROWS*2*4),W=LID_COLS,H=LID_ROWS;
 for(let i=0;i<W*H*2;i++)out[i*4+2]=1;
 if(!delta||!map||!features)return out;
 const n=pos.length/3,shut=new Float32Array(pos.length);
 for(let i=0;i<shut.length;i++)shut[i]=pos[i]+delta[i];
 const normal=meshNormals(shut,tri),a=features.axes;
 const dir=(x,y)=>[map[0][0]*x+map[0][1]*y,map[1][0]*x+map[1][1]*y];
 const ex=dir(a[0],a[1]),ey=dir(a[2],a[3]),det=ex[0]*ey[1]-ex[1]*ey[0];
 if(!(Math.abs(det)>1e-6))return out;
 for(let e=0;e<2;e++){
  const c=map.map(m=>m[0]*features.eyes[e*2]+m[1]*features.eyes[e*2+1]+m[2]);
  const local=(p,i,o)=>{const x=p[i*3]-o[0],y=p[i*3+1]-o[1];return [(x*ey[1]-y*ey[0])/det,(y*ex[0]-x*ex[1])/det]};
  const X=new Float32Array(n),Y=new Float32Array(n),fall=new Float32Array(n),near=[];
  for(let i=0;i<n;i++){
   const [x,y]=local(shut,i,c);X[i]=x;Y[i]=y;
   if(Math.abs(x)<25&&Math.abs(y)<25&&pos[i*3+2]>0){fall[i]=y-local(pos,i,c)[1];near.push(i)}
  }
  // The margin is what travels furthest in its column.
  let margin=new Float32Array(W).fill(NaN);
  for(let k=0;k<W;k++){
   const x=(k+0.5)/W*48-24,list=near.filter(i=>Math.abs(X[i]-x)<1.6);
   const most=Math.max(0,...list.map(i=>fall[i]));
   if(most<2)continue;
   const rim=list.filter(i=>fall[i]>0.88*most);
   margin[k]=rim.reduce((s,i)=>s+Y[i],0)/rim.length;
  }
  const first=margin.findIndex(Number.isFinite);
  if(first<0)continue;
  for(let k=first-1;k>=0;k--)margin[k]=margin[k+1];
  for(let k=first+1;k<W;k++)if(!Number.isFinite(margin[k]))margin[k]=margin[k-1];
  for(let pass=0;pass<4;pass++)margin=margin.map((v,k)=>(margin[Math.max(0,k-1)]+2*v+margin[Math.min(W-1,k+1)])/4);
  const depth=new Float32Array(W*H).fill(-1e9);
  let f=new Float32Array(W*H*3);for(let i=0;i<W*H;i++)f[i*3+2]=1;
  const cx=i=>(X[i]+24)/48*W-0.5,cy=i=>{const g=clamp(cx(i),0,W-1),j=Math.min(W-2,Math.floor(g));return (Y[i]-margin[j]-(margin[j+1]-margin[j])*(g-j)+15)/16*H-0.5};
  const inside=new Uint8Array(n);for(const i of near)inside[i]=1;
  for(let t=0;t<tri.length;t+=3){
   const v=[tri[t],tri[t+1],tri[t+2]];
   if(!v.every(i=>inside[i]))continue;
   const x=v.map(cx),y=v.map(cy),area=(x[1]-x[0])*(y[2]-y[0])-(y[1]-y[0])*(x[2]-x[0]);
   if(Math.abs(area)<1e-7||normal[v[0]*3+2]<0)continue;
   for(let j=Math.max(0,Math.ceil(Math.min(...y)));j<=Math.min(H-1,Math.floor(Math.max(...y)));j++)
    for(let i=Math.max(0,Math.ceil(Math.min(...x)));i<=Math.min(W-1,Math.floor(Math.max(...x)));i++){
     const b=((i-x[0])*(y[2]-y[0])-(j-y[0])*(x[2]-x[0]))/area,g=((j-y[0])*(x[1]-x[0])-(i-x[0])*(y[1]-y[0]))/area,w=[1-b-g,b,g];
     if(w.some(q=>q<-1e-6))continue;
     const z=w.reduce((s,q,m)=>s+q*shut[v[m]*3+2],0),k=j*W+i;
     if(z<=depth[k])continue;
     depth[k]=z;for(let m=0;m<3;m++)f[k*3+m]=w[0]*normal[v[0]*3+m]+w[1]*normal[v[1]*3+m]+w[2]*normal[v[2]*3+m];
    }
  }
  for(let pass=0;pass<3;pass++){
   const g=new Float32Array(f.length);
   for(let j=0;j<H;j++)for(let i=0;i<W;i++)for(let m=0;m<3;m++){
    let s=0;
    for(let p=-1;p<=1;p++)for(let q=-1;q<=1;q++)s+=f[(clamp(j+p,0,H-1)*W+clamp(i+q,0,W-1))*3+m]*(2-Math.abs(p))*(2-Math.abs(q));
    g[(j*W+i)*3+m]=s/16;
   }
   f=g;
  }
  for(let i=0;i<W*H;i++){for(let m=0;m<3;m++)out[(e*W*H+i)*4+m]=f[i*3+m];out[(e*W*H+i)*4+3]=1}
 }
 return out;
}
const floats=b64=>{const s=atob(b64),u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return new Float32Array(u.buffer)};

const jawShader=`
 #define JAW_DROP 16.0
 #define JAW_WIDTH 64.0
 uniform sampler2D uJawTex,uReliefTex;
 uniform vec3 uHeadX,uHeadY;
 uniform vec2 uJawC;
 uniform float uJawOn,uSkinLum;
 uniform sampler2D uHairTex;
 uniform vec3 uHairX,uHairY;
 // a: hair in front of the face, rgb: what may lie behind it
 uniform float uMatteOn;
 vec4 hairMap(vec2 uv){
  vec2 t=vec2(dot(uHairX,vec3(uv,1.0)),dot(uHairY,vec3(uv,1.0)));
  if(min(t.x,t.y)<=0.0||max(t.x,t.y)>=1.0)return vec4(0.0);
  return textureLod(uHairTex,t,0.0);
 }
 vec4 hairAt(vec2 uv){
  if(uMatteOn>0.5)return vec4(0.0); // it is drawn on a layer of its own
  vec4 hair=hairMap(uv);
  // Long hair runs on past the lower edge of the map. Hand it over to the layer of
  // neck and shoulders little by little, or the edge shows as a line across it.
  vec2 t=vec2(dot(uHairX,vec3(uv,1.0)),dot(uHairY,vec3(uv,1.0)));
  hair.a*=smoothstep(0.0,0.22,min(1.0-t.y,t.y+0.16))*smoothstep(0.0,0.04,min(t.x,1.0-t.x));
  return hair;
 }
 // r: how freely the hair swings here, g: coarse hair or vertical support after separation,
 // b: signed distance to the jaw, a: fraction behind the face (including hidden jaw)
 uniform sampler2D uSwingTex;
 float farAt(vec2 uv){return (textureLod(uSwingTex,uv,0.0).b*255.0-128.0)/8.0;}
 // The photograph taken apart, see hairMatte.
 uniform sampler2D uMatteTex,uBackTex;
 vec4 matteAt(vec2 uv){return textureLod(uMatteTex,vec2(uv.x,1.0-uv.y),0.0);}
 // The photograph without its hair: what the hair hid has been filled in, as with
 // a clone stamp. Face, jaw, lids and neck are drawn from this alone.
 vec4 unveiled(vec4 c,vec2 uv){
  if(uMatteOn<0.5)return c;
  vec4 m=matteAt(uv);
  if(m.g+m.b<=0.0)return c;
  vec4 b=textureLod(uBackTex,vec2(uv.x,1.0-uv.y),0.0);
  return vec4(mix(c.rgb,b.rgb,m.g),mix(c.a,smoothstep(0.35,0.75,b.a),m.g)*(1.0-smoothstep(0.0,0.3,m.b)));
 }
 vec4 photoLod(vec2 uv,float lod){return unveiled(textureLod(uPhotoTex,uv,lod),uv);}
 vec4 photoGrad(vec2 uv,vec2 gx,vec2 gy){return unveiled(textureGrad(uPhotoTex,uv,gx,gy),uv);}
 vec4 weighed(vec4 c){return vec4(c.rgb*c.a,c.a);}
 // The hair at uv, rid of the background it was photographed against.
 uniform sampler2D uUnderTex; // skin and clothes under the hair, lit like the neck
 uniform vec3 uHairTone;
 vec4 cleanAt(vec4 c,vec2 uv){
  vec2 at=vec2(uv.x,1.0-uv.y);
  vec4 found=textureLod(uMatteTex,at,0.0);
  vec2 rim=vec2(found.b,found.a*smoothstep(0.0,0.05,found.r));
  if(rim.x+rim.y>0.0){
   // The hair further in: how bright it is there, in the colour of all of it.
   float deep=textureLod(uUnderTex,at,0.0).a;
   vec3 own=uHairTone*deep*deep,grey=vec3(0.3,0.59,0.11);
   c.rgb=mix(c.rgb,own*clamp(dot(c.rgb,grey)/max(dot(own,grey),0.002),0.6,1.3),rim.y);
   c.a*=1.0-rim.x;
  }
  return weighed(c);
 }
 uniform vec4 uSwing; // where the middle (xy) and the tips (zw) hang, mm, y down
 uniform vec3 uAir; // size of the slight stir in the air, mm, and its two phases
 uniform mat2 uMmToUv;
 // How far the hair at uv is from its place in the photograph, in uv.
 vec2 swingAt(vec2 uv){
  if(uAir.x==0.0&&dot(abs(uSwing),vec4(1.0))<0.01)return vec2(0.0);
  float free=textureLod(uSwingTex,uv,0.0).r;
  if(free<0.004)return vec2(0.0);
  vec2 h=vec2(dot(uHeadX,vec3(uv,1.0)),dot(uHeadY,vec3(uv,1.0)));
  // Locks do not move as one sheet: phase and size wander across the hair.
  float lock_=sin(h.x*0.115+sin(h.y*0.021)*1.3);
  vec2 d=mix(uSwing.xy,uSwing.zw,free)*(1.0+0.16*lock_);
  d+=uAir.x*vec2(sin(uAir.y+h.x*0.052-h.y*0.017)+0.55*sin(uAir.z-h.x*0.093-h.y*0.029),0.22*sin(uAir.z+h.x*0.07));
  return uMmToUv*(d*free);
 }
 // One photograph, hair that swings: the locks painted by hand slide over the picture.
 // r: how freely, also beyond them. g: what goes along with them. The second map leads
 // from under a lock to the nearest place beside it.
 uniform sampler2D uSwayTex,uBesideTex;
 uniform vec3 uSwayX,uSwayY;
 uniform float uSwayOn;
 float gSway=0.0; // how much of this pixel is a lock, or what it has uncovered
 vec4 swayMap(vec2 uv){
  vec2 t=vec2(dot(uSwayX,vec3(uv,1.0)),dot(uSwayY,vec3(uv,1.0)));
  if(min(t.x,t.y)<=0.0||max(t.x,t.y)>=1.0)return vec4(0.0);
  return textureLod(uSwayTex,t,0.0);
 }
 // rest: what is seen here while the hair hangs still. Where a lock has left, the
 // picture beside it goes on underneath, mirrored at its edge so that nothing breaks off.
 vec4 swayed(vec4 rest,vec2 uv){
  gSway=0.0;
  if(uSwayOn<0.5)return rest;
  vec2 gx=dFdx(uv),gy=dFdy(uv);
  vec4 s=swayMap(uv);
  if(s.r<0.004)return rest;
  vec2 h=vec2(dot(uHeadX,vec3(uv,1.0)),dot(uHeadY,vec3(uv,1.0)));
  float lock_=sin(h.x*0.115+sin(h.y*0.021)*1.3);
  vec2 d=mix(uSwing.xy,uSwing.zw,s.r)*(1.0+0.16*lock_);
  d+=uAir.x*vec2(sin(uAir.y+h.x*0.052-h.y*0.017)+0.55*sin(uAir.z-h.x*0.093-h.y*0.029),0.22*sin(uAir.z+h.x*0.07));
  d*=s.r;
  vec2 from=uv-uMmToUv*d;
  float moved=smoothstep(0.0,0.6,length(d)),lock=swayMap(from).g,left=s.g;
  if(max(lock,left)<=0.0)return rest;
  vec2 t=vec2(dot(uSwayX,vec3(uv,1.0)),dot(uSwayY,vec3(uv,1.0)));
  vec2 aside=(textureLod(uBesideTex,t,0.0).rg*255.0-127.5)/6.0;
  vec4 c=textureGrad(uPhotoTex,from,gx,gy),b=textureLod(uPhotoTex,uv+uMmToUv*(2.0*aside),clamp(0.7*length(aside),0.0,3.5));
  gSway=max(lock,left)*moved;
  vec4 still=vec4(rest.rgb*rest.a,rest.a),under=mix(still,vec4(b.rgb*b.a,b.a),left);
  vec4 seen=mix(still,mix(under,vec4(c.rgb*c.a,c.a),lock),moved);
  return vec4(seen.rgb/max(seen.a,0.004),seen.a);
 }
 float strandAt(vec2 uv){
  if(uMatteOn>0.5)return 0.0;
  vec2 t=vec2(dot(uHairX,vec3(uv,1.0)),dot(uHairY,vec3(uv,1.0)));
  // The fine map covers the face; around it the coarse one takes over.
  vec2 rim=min(t,1.0-t);
  float in_=smoothstep(0.015,0.05,min(rim.x,rim.y)),k=textureLod(uSwingTex,uv,0.0).g;
  if(in_>0.0)k=mix(k,textureLod(uHairTex,t,0.0).a,in_);
  return smoothstep(0.12,0.62,k);
 }
 vec2 headOf(vec2 uv){return vec2(dot(uHeadX,vec3(uv,1.0)),dot(uHeadY,vec3(uv,1.0)));}
 vec2 uvOf(vec2 h){
  vec2 q=h-vec2(uHeadX.z,uHeadY.z);
  return vec2(q.x*uHeadY.y-q.y*uHeadX.y,q.y*uHeadX.x-q.x*uHeadY.x)/(uHeadX.x*uHeadY.y-uHeadX.y*uHeadY.x);
 }
 // x: signed mm outside the jawline, y: separation window, z: angle from down
 uniform vec4 uBareL,uBareR; // outline of a neck with nothing beside it, see bareNeck; x: half width or 0, y: ear root, z: jaw corner, w: lobe
 uniform float uMeshNeck;
 uniform vec2 uLongHair,uRearHair,uSideHair;
 uniform vec2 uWideJaw; // how far the outline of the jaw is certain, left and right, rad
 float jawReach(float a){return smoothstep(1.05,1.36,a<0.0?uWideJaw.x:uWideJaw.y);}
 // When the mesh has a reliable outline and a throat behind it, it owns
 // the neck at every pose. Fall back to the photo on unsupported sides.
 float neckCover(float side){
  return uMeshNeck*jawReach(side);
 }
 uniform mat3 uPoseMat;
 vec3 jawAt(vec2 h){
  vec2 d=h-uJawC;
  float a=atan(d.x,-d.y);
  vec2 l=texture2D(uJawTex,vec2((a/${JAW_SPAN.toFixed(1)}*${((JAW_N-1)/JAW_N).toFixed(5)}+1.0)*0.5,0.5)).xy;
  float sure=a<0.0?uWideJaw.x:uWideJaw.y;
  if(sure>0.45){
   float away=smoothstep(0.004,0.075,length(uPoseMat[2].xy)+0.6*abs(uPoseMat[0].y));
   l.y=max(l.y,(1.0-smoothstep(sure-0.22,sure,abs(a)))*max(away,neckCover(a)));
  }
  return vec3(length(d)-l.x,l.y,a);
 }
 // x: room below the jaw, y: how far the outline itself may drop, mm
 vec2 jawSlack(float a){
  vec2 s=texture2D(uJawTex,vec2((a/${JAW_SPAN.toFixed(1)}*${((JAW_N-1)/JAW_N).toFixed(5)}+1.0)*0.5,0.5)).zw;
  return vec2(max(6.0,s.x),s.y);
 }
 // Inverse displacement in the portrait's mouth frame, shared by the skin
 // and the neck shadow. Ease into the hinge instead of clipping at the sides.
 float jawDrop(vec2 h,float x,float opening){
  vec3 edge=jawAt(h);
  vec2 slack=jawSlack(edge.z);
  float side=min(1.0,abs(x)/JAW_WIDTH);
  float lever=(1.0-side*side)*(1.0-side*side*side*side);
  float drop=JAW_DROP*sin(opening*0.42)/sin(0.42)*lever;
  drop=drop*slack.y/pow(pow(drop,4.0)+pow(slack.y,4.0)+1e-4,0.25);
  float held=drop*(1.0-smoothstep(0.35*drop,slack.x,edge.x));
  // Travel follows the whole mandible. The hair mask controls visibility,
  // never the cheek's displacement: a local stop would pinch the jaw.
  float own=texture2D(uJawTex,vec2((edge.z/${JAW_SPAN.toFixed(1)}*${((JAW_N-1)/JAW_N).toFixed(5)}+1.0)*0.5,0.5)).y;
  return mix(held,drop,smoothstep(0.65,0.95,own));
 }
 // Millimetres outside the fitted head, ears and all, the neck not counted.
 uniform sampler2D uRimTex;
 uniform float uRimOn;
 uniform vec4 uLobe; // height of the ear lobes, left and right, and of the chin; w: hair not shown
 float headRim(vec2 h){return (textureLod(uRimTex,vec2(h.x-(${RIM.x.toFixed(1)}),${(RIM.y+RIM.size).toFixed(1)}-h.y)/${RIM.size.toFixed(1)},0.0).r*255.0-128.0)*0.1;}
 // Signed offset of the visible mandibular rim. With face-parsing-guided
 // jawContour, the measured contour itself is the true rim across hairstyles.
 float jawOffset(float angle){
  return 0.0;
 }
 float jawCut(vec2 h){
  vec3 j=jawAt(h);
  // Let the cheek meet the hair tangentially. Ending the split at a hard
  // polar angle leaves wedges of the original neck attached to the face.
  float split=step(abs(j.z),1.42)*smoothstep(0.0,0.65,j.y);
  float turn=smoothstep(0.004,0.07,length(vec3(uPoseMat[2].xy,uPoseMat[0].y)));
  float a=abs(j.z);
  float lock=j.z<0.0?uLongHair.x+uSideHair.x:uLongHair.y+uSideHair.y;
  float backed=max(uMeshNeck,lock);
  float hinge=max(turn*jawReach(j.z)*backed,neckCover(j.z))*(1.0-smoothstep(1.78,2.05,a));
  // The polar table stops at mouth height. Transition smoothly into the
  // continuous 2D headRim SDF instead of a piecewise-linear kink at JAW_SPAN.
  float edge=uRimOn>0.5?mix(j.x,headRim(h),smoothstep(1.35,${JAW_SPAN.toFixed(1)},a)):j.x-38.0*max(0.0,a-${JAW_SPAN.toFixed(1)});
  float feather=1.3+(1.1+1.2*lock)*hinge*smoothstep(0.58,1.12,a);
  if(lock<0.5)hinge*=1.0-smoothstep(1.36,1.55,a);
  // Only the edge is translucent. Leave space for a wider blend
  // where the jaw rejoins the cheek or the neck is not fitted.
  feather=mix(feather,0.55+0.25*smoothstep(0.5,1.2,a),neckCover(j.z)*(1.0-smoothstep(1.26,1.67,a)));
  float extension=jawOffset(j.z);
  return max(split*smoothstep(-feather,feather,j.x-extension),hinge*smoothstep(-feather,feather,edge-extension));
 }
 // Share of the hair at h that hangs behind the face. The rest lies in front of it.
 float rearShare(vec2 h,float hair){
  float left=step(h.x,uJawC.x),rear=mix(uRearHair.y,uRearHair.x,left);
  float down=uLobe.z-h.y,x=abs(h.x-uJawC.x);
  // Keep the bob front/rear split aligned with the cheek silhouette so the
  // half-transparent transition band never sits on top of opaque cheek skin.
  float inside=uRimOn>0.5?(1.0-smoothstep(-0.5,4.0,headRim(h))):(1.0-smoothstep(50.0,61.0,x));
  float tied=rear*(1.0-mix(uLongHair.y,uLongHair.x,left));
  // Transition rear hair smoothly behind the ear (above the lobe) so dark
  // hair under the earlobe stays on the rear layer and never slices across
  // the ear or cheek when the head turns.
  float start=clamp(uLobe.z-mix(uLobe.y,uLobe.x,left),-66.0,-50.0);
  float lower=mix(smoothstep(start-16.0,start-3.0,down),smoothstep(-67.0,-53.0,down),tied);
  return rear*lower*(1.0-tied*smoothstep(65.0,73.0,x));
 }
 // Behind the corner of the jaw the photograph mostly shows hair. The skin made up
 // there ends where the head ends, in one sharp line, and is solid up to it.
 float rimCut(vec2 h,float angle,float made,float real,float cut){
  float a=abs(angle);
  float lobe=angle<0.0?uLobe.x:uLobe.y;
  // An ear in the picture keeps its own outline.
  float solid=uRimOn*made*smoothstep(1.1,1.35,a);
  float edge=smoothstep(-0.5,0.5,headRim(h)-jawOffset(angle)*(1.0-smoothstep(1.3,1.6,a)));
  // Skin the picture shows beside the ear is never outside of the head.
  float share=smoothstep(0.0,0.3,rearShare(h,1.0))*(1.0-uLobe.w);
  edge=mix(edge,min(cut,edge),(1.0-share)*real*smoothstep(1.3,1.5,a));
  return mix(cut,mix(edge,min(cut,edge),smoothstep(lobe-0.5,lobe+1.5,h.y)*(1.0-uLobe.w)),solid);
 }
 float jawMask(vec2 h){
  if(uJawOn<0.5)return 1.0;
  float cut=jawCut(h);
  if(uMatteOn>0.5){
   // Skin made up under the hair around the corner of the jaw belongs to neither.
   vec3 j=jawAt(h);
   float round_=max(neckCover(j.z),jawReach(j.z)*smoothstep(0.004,0.075,length(uPoseMat[2].xy)))*smoothstep(1.0,1.25,abs(j.z))*(1.0-smoothstep(1.62,1.85,abs(j.z)));
   float rear=h.x<uJawC.x?uRearHair.x:uRearHair.y;
   vec2 mask=matteAt(uvOf(h)).rg;
   // A tied tail leaves the cheek in open air. The green channel
   // marks retouched colour, not opacity. Cutting it here would let
   // the background shine right through opaque skin.
   round_*=1.0-rear*(1.0-smoothstep(0.05,0.52,mask.r));
   float tucked=rear*smoothstep(0.1,0.9,mask.r)*smoothstep(1.0,10.0,j.x)*(1.0-smoothstep(1.1,1.45,abs(j.z)));
   vec2 dx=uMmToUv[0]*2.2,dy=uMmToUv[1]*2.2,at=uvOf(h);
   float beside=max(mask.g,max(max(matteAt(at+dx).g,matteAt(at-dx).g),max(matteAt(at+dy).g,matteAt(at-dy).g)));
   // Only near hair: against the open background the picture shows the outline itself.
   if(beside>0.0){
    float hair=mask.r;
    for(int i=0;i<8;i++)hair=max(hair,matteAt(at+uMmToUv*vec2(cos(float(i)*0.7854),sin(float(i)*0.7854))*(i%2==0?7.0:3.5)).r);
    beside*=smoothstep(0.15,0.6,hair);
   }
   cut=1.0-(1.0-tucked)*(1.0-cut)*(1.0-round_*smoothstep(5.0,11.0,j.x)*smoothstep(0.7,1.0,mask.g));
   return 1.0-rimCut(h,j.z,smoothstep(0.12,0.6,beside),smoothstep(0.5,0.1,mask.g),cut);
  }
  // One photograph: the jaw parts from the neck only where both are in the picture.
  // Towards the ear the layers move together and there is nothing to separate.
  vec3 j=jawAt(h);
  cut=step(abs(j.z),(j.z<0.0?uBareL.x:uBareR.x)>0.0?1.55:1.42)*smoothstep(0.0,0.65,j.y)*smoothstep(-0.45,0.30,j.x);
  // Hair across the jaw stays with the head.
  return cut>0.0?1.0-cut*(1.0-max(hairAt(uvOf(h)).a,strandAt(uvOf(h)))):1.0;
 }
 // How far moving skin at uv, pushed by shift mm, stays clear of the hair.
 float clearOfHair(vec2 uv,vec2 shift){
  return 1.0-max(max(hairAt(uv).a,strandAt(uv-swingAt(uv))),hairAt(uvOf(headOf(uv)+shift)).a);
 }
 // The expression overlay ends inside the jawline; at the very edge its own
 // displaced copy would show through as specks.
 float jawInner(vec2 h){
  vec3 j=jawAt(h);
  return 1.0-(1.0-smoothstep(1.30,1.42,abs(j.z)))*smoothstep(-10.0,-3.0,j.x);
 }
`;

// Preserve the stored photo's texel grid unless the device or working
// memory budget requires downsampling. The fitting pass stays at 1024.
function surfaceLimit(w,h,maxSide=4096,maxPixels=8*1024*1024){
 const longest=Math.max(w,h);
 return Math.max(1,Math.floor(Math.min(longest,maxSide,longest*Math.sqrt(maxPixels/(w*h)))));
}

// One linear data texture in photo UVs. RG encodes the slope of a high-pass
// bump field, B perceptual roughness, A coverage. Rows run bottom to top.
function portraitSurface(px,w,h,{eyes,mouth,axes,half}){
 const out=new Uint8Array(w*h*4);
 // Neutral borders keep mip filtering from introducing a false slope.
 for(let k=0;k<out.length;k+=4){out[k]=out[k+1]=128;out[k+2]=150}
 const [a,b,c,d]=axes,det=a*d-b*c;
 if(Math.abs(det)<1e-10)return out;
 const lum=new Float32Array(w*h),bump=new Float32Array(w*h);
 for(let i=0;i<lum.length;i++){
  const k=i*4;
  lum[i]=(0.3*px[k]+0.59*px[k+1]+0.11*px[k+2])/255;
 }
 // Reject gradual baked lighting and strong edges (makeup, hair, nostrils).
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
  const i=y*w+x;
  const detail=lum[i]-0.25*(lum[i-1]+lum[i+1]+lum[i-w]+lum[i+w]);
  bump[i]=detail*smooth01(0.055,0.012,Math.abs(detail));
 }
 // Combine fine pores with a wider band for shallow creases. Measure
 // the latter in face millimetres so a larger input keeps the same scale.
 const radius=Math.max(2,Math.round(0.52*Math.hypot(a*w,b*h)));
 for(let y=radius;y<h-radius;y++)for(let x=radius;x<w-radius;x++){
  const i=y*w+x,r=radius,s=r*w;
  const mid=0.25*(lum[i-1]+lum[i+1]+lum[i-w]+lum[i+w]);
  const wide=0.25*(lum[i-r]+lum[i+r]+lum[i-s]+lum[i+s]);
  const peak=Math.max(Math.abs(lum[i]-lum[i-r]),Math.abs(lum[i]-lum[i+r]),Math.abs(lum[i]-lum[i-s]),Math.abs(lum[i]-lum[i+s]));
  bump[i]+=0.46*(mid-wide)*smooth01(0.105,0.025,peak);
 }
 const ex=(eyes[0]+eyes[2])*0.5,ey=(eyes[1]+eyes[3])*0.5;
 const lipX=(d*(mouth[0]-ex)-c*(mouth[1]-ey))/det;
 const lipY=(a*(mouth[1]-ey)-b*(mouth[0]-ex))/det;
 for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
  const u=(x+0.5)/w-ex,v=1-(y+0.5)/h-ey;
  // Landmark frame in mm, y positive downwards.
  const X=(d*u-c*v)/det,Y=(a*v-b*u)/det;
  const face=smooth01(1,0.66,(X/69)**2+((Y-14)/91)**2);
  if(!face)continue;
  const eye=smooth01(0.8,1.6,((Math.abs(X)-31.5)/21)**2+((Y+5)/17)**2);
  const nose=smooth01(1,0,(X/17)**2+((Y-lipY*0.44)/31)**2);
  const cheek=smooth01(1,0,((Math.abs(X)-34)/26)**2+((Y-23)/19)**2);
  // Keep the forehead sheen above the brows and fade out towards the temples.
  const forehead=smooth01(1,0.06,(X/49)**2+((Y+41)/24)**2);
  const lip=smooth01(1,0.32,((X-lipX)/half)**2+((Y-lipY)/10)**2);
  const i=y*w+x,k=((h-1-y)*w+x)*4;
  const edge=Math.max(Math.abs(lum[i+1]-lum[i-1]),Math.abs(lum[i+w]-lum[i-w]));
  const strength=560*smooth01(0.16,0.04,edge);
  out[k]=Math.round(128+strength*(bump[i-1]-bump[i+1]));
  out[k+1]=Math.round(128+strength*(bump[i+w]-bump[i-w]));
  out[k+2]=Math.round(255*(0.59-0.21*nose-0.157*forehead-0.17*cheek-0.23*lip));
  out[k+3]=Math.round(px[i*4+3]*face*eye);
 }
 return out;
}

// Hair in front of the face, on a map in millimetres around the mouth. Skin that
// moves passes behind it. What the photograph shows is found by itself; by hand
// more can be added (up to 32) or taken away (down to -32).
const HAIR_MASK={x:-96,y:-128,w:192,h:192,ppm:8/3,stride:512};
const HAIR_N=512,HAIR_CHARS=600000;
// All of the hair, down to the chest, on a coarser map in the same millimetres. The
// painting on it says the same as on the fine one; a second one says what swings.
const WIDE_MASK={x:-300,y:-200,w:600,h:600,ppm:4/3,stride:800};
const WIDE_N=800;
const emptyWideMask=()=>new Int8Array(WIDE_N*WIDE_N);
const decodeWideMask=text=>decodeMask(text,WIDE_N*WIDE_N,HAIR_CHARS);
const wideAt=k=>[WIDE_MASK.x+(k%WIDE_N+0.5)/WIDE_MASK.ppm,WIDE_MASK.y+(Math.floor(k/WIDE_N)+0.5)/WIDE_MASK.ppm];
// Same mouth-relative coordinates as the wide brush, independent of hair.
// At worst each cell needs a run of its own (two bytes before base64).
const MOTION_CHARS=4*Math.ceil(2*WIDE_N*WIDE_N/3);
const decodeMotionMask=text=>decodeMask(text,WIDE_N*WIDE_N,MOTION_CHARS);

// 0 outside, 1 protected face, 2 paintable, 3 paintable clothing.
// Keep transparent pixels separate so they do not dilute a pinned silhouette.
function motionRegions({mouth,axes},map,parsed,jaw,centre,pixels){
 const area=new Uint8Array(WIDE_N*WIDE_N);
 const [[a,b,c],[d,e,f]]=map;
 const {labels,w,h,box:[left,top,right,bottom]=[]}=parsed||{};
 for(let k=0;k<area.length;k++){
  const [x,y]=wideAt(k),u=mouth[0]+x*axes[0]+y*axes[2],v=mouth[1]+x*axes[1]+y*axes[3];
  if(u<0||u>=1||v<=0||v>1)continue;
  if(pixels&&pixels.px[4*(Math.floor((1-v)*pixels.h)*pixels.w+Math.floor(u*pixels.w))+3]<12)continue;
  const X=a*u+b*v+c,Y=d*u+e*v+f;
  let part=0;
  if(labels&&u>=left&&u<right&&1-v>=top){
   const i=Math.floor((u-left)*w/(right-left)),j=Math.floor((1-v-top)*h/(bottom-top));
   if(j<h)part=labels[j*w+i];
   // A close crop can end halfway down a jacket. Only continue clothing
   // confirmed in the last few rows, never extrapolate skin or hair.
   else if(h>=4&&y>40&&[1,2,3,4].every(n=>FACE_PARTS.cloth.includes(labels[(h-n)*w+i])))part=16;
  }
  area[k]=1;
  const face=part>=1&&part<=13;
  const inside=jaw&&y>=0?sampleJaw(jaw,centre,X,Y).d<1.5:Math.hypot(x/62,(y+32)/79)<1;
  if(face||inside)continue;
  area[k]=FACE_PARTS.cloth.includes(part)?3:2;
 }
 return area;
}

// Sample both sides of the jaw split from one field. Smooth hard strokes
// in portrait millimetres before sampling on the coarser support triangles.
function motionWeights(mask,area){
 const values=new Float32Array(mask.length),solid=new Float32Array(mask.length);
 const N=WIDE_N,dist=new Float32Array(area.length);
 for(let i=0;i<mask.length;i++){
  dist[i]=area[i]===1?0:100;
  if(area[i])solid[i]=1;
  if(area[i]>=2)values[i]=Math.max(0,mask[i])/32;
 }
 // The face can travel much farther than the width of one support
 // triangle. Leave room for this displacement outside the cheek and ear.
 for(const step of [1,-1]){
  for(let y=step>0?0:N-1;y>=0&&y<N;y+=step)for(let x=step>0?0:N-1;x>=0&&x<N;x+=step){
   const i=y*N+x;
   if(x-step>=0&&x-step<N)dist[i]=Math.min(dist[i],dist[i-step]+1);
   if(y-step<0||y-step>=N)continue;
   const j=i-step*N;
   dist[i]=Math.min(dist[i],dist[j]+1);
   if(x)dist[i]=Math.min(dist[i],dist[j-1]+Math.SQRT2);
   if(x+1<N)dist[i]=Math.min(dist[i],dist[j+1]+Math.SQRT2);
  }
 }
 const soften=v=>boxMean(boxMean(v,WIDE_N,5),WIDE_N,5);
 const small=soften(values),large=soften(solid);
 for(let i=0;i<small.length;i++){
  const mm=dist[i]/WIDE_MASK.ppm,weight=small[i]/Math.max(0.001,large[i]);
  small[i]=smooth01(3,17,mm)*weight;
  large[i]=smooth01(5,36,mm)*weight;
 }
 return {small,large};
}
// A value of the fine map at a point in mm; none beyond it.
const fineAt=(v,X,Y,none=0)=>{const i=Math.floor((X-HAIR_MASK.x)*HAIR_MASK.ppm),j=Math.floor((Y-HAIR_MASK.y)*HAIR_MASK.ppm);return i<0||j<0||i>=HAIR_N||j>=HAIR_N?none:v[j*HAIR_N+i]};
// Avatars painted before there was a wide map have their strokes on the fine one alone.
function widePaint(value){
 if(value?.wide)return decodeWideMask(value.wide);
 const out=emptyWideMask();
 if(!value?.mask)return out;
 const fine=decodeHairMask(value.mask);
 for(let k=0;k<out.length;k++)out[k]=fineAt(fine,...wideAt(k));
 return out;
}
// How much of every cell of the wide map is hair by itself, 0 to 1. found: what the model
// made of the photograph. Without it only the hair around the face is known (auto).
function wideHair(px,w,h,{mouth,axes,eyes},found,auto){
 const N=WIDE_N,out=new Float32Array(N*N);
 if(!found){if(auto)for(let k=0;k<N*N;k++)out[k]=fineAt(auto,...wideAt(k));return out}
 const rgba=new Uint8ClampedArray(N*N*4),p=new Float32Array(N*N),{w:fw,h:fh,box:[l,t,r,b],data}=found,det=axes[0]*axes[3]-axes[1]*axes[2];
 const pupils=[0,2].map(i=>{const u=eyes[i]-mouth[0],v=eyes[i+1]-mouth[1];return [(u*axes[3]-v*axes[2])/det,(v*axes[0]-u*axes[1])/det]});
 for(let k=0;k<N*N;k++){
  const [X,Y]=wideAt(k),u=mouth[0]+X*axes[0]+Y*axes[2],v=mouth[1]+X*axes[1]+Y*axes[3],fx=Math.floor(u*w),fy=Math.floor((1-v)*h);
  if(fx<0||fy<0||fx>=w||fy>=h)continue;
  const o=(fy*w+fx)*4;rgba.set([px[o],px[o+1],px[o+2],px[o+3]],k*4);
  // Up to the last cell the model has seen, and not beyond.
  const x=Math.max(0,Math.min(fw-1.001,(u-l)/(r-l)*fw-0.5)),y=Math.max(0,Math.min(fh-1.001,(1-v-t)/(b-t)*fh-0.5));
  if(u<l||u>r||1-v<t||1-v>b)continue;
  const ix=Math.floor(x),iy=Math.floor(y),tx=x-ix,ty=y-iy,q=iy*fw+ix;
  p[k]=(data[q]*(1-tx)+data[q+1]*tx)*(1-ty)+(data[q+fw]*(1-tx)+data[q+fw+1]*tx)*ty;
 }
 const fine=refineHair(p,rgba,N,3);
 for(let k=0;k<N*N;k++)if(fine[k]&&rgba[k*4+3]>20){
  const [X,Y]=wideAt(k);let v=fine[k];
  for(const [ex,ey] of pupils)v*=smooth01(0.8,1.2,Math.hypot((X-ex)/20,(Y-ey+4)/15));
  out[k]=v;
 }
 // The model sees the photograph down to the chest at most. Long hair that is cut off
 // there is followed further down by its colour, a little to the sides at every row.
 const end=Math.floor(((1-b-mouth[1])/axes[3]-WIDE_MASK.y)*WIDE_MASK.ppm);
 if(b<0.995&&end>8&&end<N-1){
  const from=end-3,mean=new Float32Array(N*3);let on=new Uint8Array(N);
  // Every lock keeps the colour of its own middle, not of its mixed edge.
  for(let c=0;c<N;c++){
   if(!(out[from*N+c]>0.9))continue;
   let e=c;while(e<N&&out[from*N+e]>0.9)e++;
   const sum=[0,0,0],inset=Math.floor((e-c)/5);let n=0;
   for(let r=from-6;r<=from;r++)for(let i=c+inset;i<e-inset;i++){for(let j=0;j<3;j++)sum[j]+=rgba[(r*N+i)*4+j];n++}
   if(n&&e-c>3)for(let i=c;i<e;i++){on[i]=1;for(let j=0;j<3;j++)mean[i*3+j]=sum[j]/n}
   c=e;
  }
  for(let r=from+1;r<N;r++){
   const next=new Uint8Array(N),tone=new Float32Array(N*3);let any=false;
   for(let c=1;c<N-1;c++){
    const q=on[c]?c:on[c-1]?c-1:on[c+1]?c+1:-1,k=r*N+c;
    if(q<0||rgba[k*4+3]<128)continue;
    let far=0;for(let j=0;j<3;j++)far=Math.max(far,Math.abs(rgba[k*4+j]-mean[q*3+j]));
    if(far>46)continue;
    next[c]=1;any=true;out[k]=Math.max(out[k],1);
    for(let j=0;j<3;j++)tone[c*3+j]=mean[q*3+j];
   }
   // Single bright threads do not end the lock below them.
   for(let c=2;c<N-2;c++)if(!next[c]&&on[c]&&(next[c-1]||next[c-2])&&(next[c+1]||next[c+2])){next[c]=1;out[r*N+c]=1;for(let j=0;j<3;j++)tone[c*3+j]=mean[c*3+j]}
   if(!any)break;
   on=next;mean.set(tone);
  }
 }
 return out;
}
// From every cell the way to the nearest marked one, in cells (8SSEDT).
function nearest(marked,N){
 const dx=new Float32Array(N*N),dy=new Float32Array(N*N);
 for(let k=0;k<N*N;k++)if(!marked[k])dx[k]=dy[k]=1e4;
 const pull=(k,q,x,y)=>{const a=dx[q]+x,b=dy[q]+y;if(a*a+b*b<dx[k]*dx[k]+dy[k]*dy[k]){dx[k]=a;dy[k]=b}};
 for(let r=0;r<N;r++){
  for(let c=0;c<N;c++){const k=r*N+c;if(!dx[k]&&!dy[k])continue;if(c)pull(k,k-1,-1,0);if(r){pull(k,k-N,0,-1);if(c)pull(k,k-N-1,-1,-1);if(c<N-1)pull(k,k-N+1,1,-1)}}
  for(let c=N-2;c>=0;c--){const k=r*N+c;if(dx[k]||dy[k])pull(k,k+1,1,0)}
 }
 for(let r=N-1;r>=0;r--){
  for(let c=N-1;c>=0;c--){const k=r*N+c;if(!dx[k]&&!dy[k])continue;if(c<N-1)pull(k,k+1,1,0);if(r<N-1){pull(k,k+N,0,1);if(c)pull(k,k+N-1,-1,1);if(c<N-1)pull(k,k+N+1,1,1)}}
  for(let c=1;c<N;c++){const k=r*N+c;if(dx[k]||dy[k])pull(k,k-1,-1,0)}
 }
 return [dx,dy];
}
// Skin of the cheeks and the neck on the wide map, as far as the model has told it apart.
function wideSkin({mouth,axes},found){
 if(!found?.labels)return null;
 const out=new Uint8Array(WIDE_N*WIDE_N),{w,h,box:[l,t,r,b],labels}=found;let any=false;
 for(let k=0;k<out.length;k++){
  const [X,Y]=wideAt(k);if(Y<-45)continue;
  const x=Math.floor((mouth[0]+X*axes[0]+Y*axes[2]-l)/(r-l)*w),y=Math.floor((1-mouth[1]-X*axes[1]-Y*axes[3]-t)/(b-t)*h);
  if(x<0||y<0||x>=w||y>=h)continue;
  const v=labels[y*w+x];if(v===1||v===14||v===7||v===8){out[k]=1;any=true}
 }
 return any?out:null;
}
// The maps the shader swings the hair with, see swayed(). paint: 0-32, the share of the
// full swing; only counts where there is hair. alpha: how solid the photograph is, 0 to 1. edge(X,Y): mm to the nearest
// side of the photograph a lock could be cut off at. skin: cheeks and neck; the closer to
// them the less a lock moves, so that little is uncovered no photograph shows.
function swayField(paint,cover,alpha=null,edge=()=>1e3,skin=null){
 const N=WIDE_N,mm=1/WIDE_MASK.ppm,cells=v=>Math.max(1,Math.round(v/mm)),hair=new Float32Array(N*N),mass=new Float32Array(N*N),free=new Float32Array(N*N),drop=new Float32Array(N*N);
 let any=false;
 for(let k=0;k<N*N;k++){
  if(!(paint[k]>0)||!(cover[k]>0.02))continue;
  // Faint paint moves the hair less; it does not make it any thinner.
  hair[k]=Math.min(1,paint[k]/4)*cover[k];
  if(cover[k]<0.25)continue;
  // A lock is held where the painting begins above it and hangs freer from there on.
  const c=k%N;let up=0;
  if(k>=N)up=Math.max(drop[k-N],c?drop[k-N-1]:0,c<N-1?drop[k-N+1]:0);
  drop[k]=up+mm;any=true;
  const Y=wideAt(k)[1];
  mass[k]=1;free[k]=Math.min(1,paint[k]/32)*smooth01(5,62,drop[k])*Math.max(0.35,smooth01(-90,0,Y))*(1-0.45*smooth01(95,170,Y));
 }
 if(!any)return null;
 // Where the painting ends but the hair goes on, it is held from below as well.
 const rise=new Float32Array(N*N).fill(1e4);
 for(let k=N*N-1;k>=0;k--){
  if(!mass[k])continue;
  const c=k%N;let down=1e4;
  if(k<N*(N-1))for(const q of [k+N,c?k+N-1:k+N,c<N-1?k+N+1:k+N])down=Math.min(down,mass[q]?rise[q]:cover[q]>0.6?0:1e4);
  rise[k]=down+mm;free[k]*=smooth01(0,45,rise[k]);
 }
 if(skin){const [x,y]=nearest(skin,N);for(let k=0;k<N*N;k++)if(mass[k])free[k]*=0.28+0.72*smooth01(2,28,Math.hypot(x[k],y[k])*mm)}
 // Carried on beyond the lock, to the sides as far as it can swing.
 const reach=cells(7),low=cells(1.5);let m=mass,s=free;
 for(let i=0;i<2;i++){m=boxMean(m,N,reach,low);s=boxMean(s,N,reach,low)}
 // What leaves with it: its soft rim, and against the open the loose threads as well.
 const rim=boxMean(hair,N,cells(1.4)),far=boxMean(hair,N,cells(4)),goes=new Float32Array(N*N);
 for(let k=0;k<N*N;k++)goes[k]=Math.max(smooth01(0.03,0.3,rim[k]),alpha?smooth01(0.004,0.05,far[k])*smooth01(0.9,0.5,alpha[k]):0);
 // From every cell under a lock the way to the nearest one beside it, in cells.
 const [dx,dy]=nearest(goes.map(v=>v>0.02?0:1),N);
 const most=20/mm;
 for(let k=0;k<N*N;k++){const l=Math.hypot(dx[k],dy[k]);if(l>most){dx[k]*=most/l;dy[k]*=most/l}}
 const wx=boxMean(dx,N,2),wy=boxMean(dy,N,2),map=new Uint8Array(N*N*4),beside=new Uint8Array(N*N*4);
 for(let k=0;k<N*N;k++){
  beside[k*4]=Math.round(127.5+wx[k]*mm*6);beside[k*4+1]=Math.round(127.5+wy[k]*mm*6);beside[k*4+3]=255;
  if(!(m[k]>0.0005))continue;
  const [X,Y]=wideAt(k);
  map[k*4]=Math.round(255*s[k]/m[k]*smooth01(0.0005,0.01,m[k])*smooth01(0,12,edge(X,Y)));
  map[k*4+1]=Math.round(255*goes[k]);map[k*4+3]=255;
 }
 return {map,beside};
}
const emptyHairMask=()=>new Int8Array(HAIR_N*HAIR_N);
const decodeHairMask=text=>decodeMask(text,HAIR_N*HAIR_N,HAIR_CHARS);
// Off: hair, face and neck are one photograph that bends as a whole, as before hair could
// swing. Nothing parts, so nothing has to be made up behind it. On: the hair is taken off
// the photograph and swings on a layer of its own in front of a neck built in 3D.
const HAIR_LAYERS=false;
// How strongly the hair swings, 0-1, as set by hand.
const hairPower=value=>Number.isFinite(value?.swing)?Math.max(0,Math.min(1,value.swing)):0.5;
function clampHair(value){
 const mask=typeof value?.mask==='string'&&value.mask&&value.mask.length<=HAIR_CHARS&&decodeHairMask(value.mask).some(Boolean)?value.mask:'',swing=hairPower(value);
 const map=text=>typeof text==='string'&&text&&text.length<=HAIR_CHARS&&decodeWideMask(text).some(Boolean)?text:'',wide=map(value?.wide),sway=map(value?.sway);
 if(!mask&&!wide&&!sway&&swing===0.5)return null;
 return {version:1,mask,...(wide&&{wide}),...(sway&&{sway}),...(swing!==0.5&&{swing})};
}
// Colours of the map (RGBA, 0-255) and how much of each cell is hair by itself.
// The hair as found by the face parsing model: run lengths, outside first.
function decodeHairMap(value){
 const {w,h,box,runs}=value||{};
 if(!(w>0&&h>0&&w*h<=1<<20)||!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite)||!(box[2]>box[0]&&box[3]>box[1])||typeof runs!=='string'||runs.length>HAIR_CHARS)return null;
 let bytes;try{bytes=atob(runs)}catch{return null}
 const data=new Uint8Array(w*h);let k=0,on=0,run=0,shift=0;
 for(let i=0;i<bytes.length;i++){
  const c=bytes.charCodeAt(i);run+=(c&127)*2**shift;shift+=7;
  if(c&128)continue;
  if(k+run>data.length)return null;
  if(on)data.fill(1,k,k+run);
  k+=run;on^=1;run=shift=0;
 }
 if(k!==data.length||shift)return null;
 const labels=decodeLabels(value.labels,data.length);
 return labels?{w,h,box,data,labels}:{w,h,box,data};
}
// What the face parsing model made of every cell (CelebAMask-HQ). Left and right it
// mixes up at times, so the two always go together.
const FACE_PARTS={skin:[1],brow:[2,3],eye:[4,5,6],ear:[7,8],nose:[10],lips:[11,12,13],neck:[14],cloth:[15,16],hair:[17]};
function decodeLabels(text,n){
 if(typeof text!=='string'||!text||text.length>HAIR_CHARS)return null;
 let bytes;try{bytes=atob(text)}catch{return null}
 const out=new Uint8Array(n);let k=0,v=0,shift=0;
 for(let i=0;i<bytes.length;i++){
  const c=bytes.charCodeAt(i);v+=(c&127)*2**shift;shift+=7;
  if(c&128)continue;
  const run=Math.floor(v/32);if(!run||k+run>n)return null;
  out.fill(v%32,k,k+run);k+=run;v=shift=0;
 }
 return k===n&&!shift?out:null;
}
// Mean over a rectangle around every cell.
function boxMean(v,N,rx,ry=rx){
 const t=new Float32Array(N*N),o=new Float32Array(N*N);
 for(const [src,dst,step,line,r] of [[v,t,1,N,rx],[t,o,N,1,ry]])for(let l=0;l<N;l++){
  let sum=0;const a=l*line;
  for(let i=-r;i<N;i++){
   if(i+r<N)sum+=src[a+(i+r)*step];
   if(i-r-1>=0)sum-=src[a+(i-r-1)*step];
   if(i>=0)dst[a+i*step]=sum/(Math.min(N-1,i+r)-Math.max(0,i-r)+1);
  }
 }
 return o;
}
// The model sees the photograph at 512 px. Its outline is moved onto the edge the
// photograph itself shows (guided filter on brightness).
function refineHair(p,rgba,N=HAIR_N,r=6){
 const I=new Float32Array(N*N),mul=(a,b)=>a.map((v,k)=>v*b[k]);
 for(let k=0;k<N*N;k++)I[k]=(0.3*rgba[k*4]+0.59*rgba[k*4+1]+0.11*rgba[k*4+2])/255;
 const mI=boxMean(I,N,r),mp=boxMean(p,N,r),ip=boxMean(mul(I,p),N,r),ii=boxMean(mul(I,I),N,r);
 const a=mI.map((m,k)=>(ip[k]-m*mp[k])/(ii[k]-m*m+0.0015)),b=mp.map((m,k)=>m-a[k]*mI[k]);
 const ma=boxMean(a,N,r),mb=boxMean(b,N,r);
 // Far from the outline the model has the last word.
 return I.map((v,k)=>mp[k]<=0?0:mp[k]>=0.999?1:smooth01(0.2,0.75,ma[k]*v+mb[k]));
}
function hairField(px,w,h,{mouth,axes,eyes},jaw=null,centre=null,map=null,skin=0.6,found=null){
 const N=HAIR_N,{x:x0,y:y0,ppm}=HAIR_MASK,rgba=new Uint8ClampedArray(N*N*4),s=new Float32Array(N*N),auto=new Float32Array(N*N);
 const at=k=>[x0+(k%N+0.5)/ppm,y0+(Math.floor(k/N)+0.5)/ppm];
 const uvAt=(X,Y)=>[mouth[0]+X*axes[0]+Y*axes[2],mouth[1]+X*axes[1]+Y*axes[3]];
 for(let k=0;k<N*N;k++){
  const [X,Y]=at(k);let r=0,g=0,b=0,a=0;
  for(const [i,j] of [[-0.1,-0.1],[0.1,-0.1],[-0.1,0.1],[0.1,0.1]]){
   const [u,v]=uvAt(X+i,Y+j),fx=Math.round(u*w-0.5),fy=Math.round((1-v)*h-0.5);
   if(fx<0||fy<0||fx>=w||fy>=h)continue;
   const o=(fy*w+fx)*4,q=px[o+3];r+=px[o]*q;g+=px[o+1]*q;b+=px[o+2]*q;a+=q;
  }
  if(a<400)continue;
  rgba.set([r/a,g/a,b/a,a/4],k*4);
  s[k]=smooth01(0.66,0.46,(0.3*r+0.59*g+0.11*b)/a/255/skin);
 }
 const det=axes[0]*axes[3]-axes[1]*axes[2];
 const pupils=[0,2].map(i=>{const u=eyes[i]-mouth[0],v=eyes[i+1]-mouth[1];return [(u*axes[3]-v*axes[2])/det,(v*axes[0]-u*axes[1])/det]});
 // Lids and brows look after the strands around them on their own.
 const clearOfEyes=(X,Y)=>{let v=1;for(const [ex,ey] of pupils)v*=1-smooth01(28,24,Math.abs(X-ex))*smooth01(-46,-41,Y-ey)*smooth01(18,13,Y-ey);return v};
 // Beside the chin the shade on the neck runs into the hair; that is left to the
 // painter. Where the jaw parts from the neck, what is dark there is its shadow.
 const besideChin=(X,Y)=>{
  const v=smooth01(4,-12,Y);
  if(!jaw||!v)return v;
  const [u,t]=uvAt(X,Y),{d,win}=sampleJaw(jaw,centre,map[0][0]*u+map[0][1]*t+map[0][2],map[1][0]*u+map[1][1]*t+map[1][2]);
  return v*(1-win*smooth01(-1,1,d));
 };
 if(found){
  const p=new Float32Array(N*N),{w:fw,h:fh,box:[l,t,r,b],data}=found;
  for(let k=0;k<N*N;k++){
   const [u,v]=uvAt(...at(k)),x=(u-l)/(r-l)*fw-0.5,y=(1-v-t)/(b-t)*fh-0.5,ix=Math.floor(x),iy=Math.floor(y),tx=x-ix,ty=y-iy;
   if(x<0||y<0||ix>fw-2||iy>fh-2)continue;
   const o=iy*fw+ix;p[k]=(data[o]*(1-tx)+data[o+1]*tx)*(1-ty)+(data[o+fw]*(1-tx)+data[o+fw+1]*tx)*ty;
  }
  const fine=refineHair(p,rgba);
  for(let k=0;k<N*N;k++)if(fine[k]&&rgba[k*4+3]){
   // Only the lids themselves stay free; a fringe over the brow is hair.
   const [X,Y]=at(k);let v=fine[k];
   for(const [ex,ey] of pupils)v*=smooth01(0.8,1.2,Math.hypot((X-ex)/20,(Y-ey+4)/15));
   // In one photograph hair and neck stretch together down there.
   auto[k]=HAIR_LAYERS?v:v*besideChin(X,Y);
  }
  return {rgba,auto};
 }
 // Without the model: hair hangs together and reaches in from above or from the
 // sides; brows, lips and nostrils do not.
 const near=new Uint8Array(N*N),queue=[];
 for(let k=0;k<N*N;k++){const [X,Y]=at(k);if(s[k]>0.8&&Y<30&&(Math.abs(X)>72||Y<-108)){near[k]=1;queue.push(k)}}
 for(let i=0;i<queue.length;i++){
  const k=queue[i],c=k%N;
  for(const [d,ok] of [[1,c<N-1],[-1,c>0],[N,k<N*(N-1)],[-N,k>=N]])if(ok&&!near[k+d]&&s[k+d]>0.35){near[k+d]=1;queue.push(k+d)}
 }
 for(const k of queue){
  // The soft rim of a strand belongs to it.
  for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){
   const q=k+j*N+i;
   if(q<0||q>=N*N||Math.abs(q%N-k%N)>2||auto[q])continue;
   const [X,Y]=at(q);auto[q]=s[q]*clearOfEyes(X,Y)*besideChin(X,Y);
  }
 }
 return {rgba,auto};
}
// How much of every cell is hair once the painting is taken into account.
function hairCover(auto,mask){
 return auto.map((v,k)=>mask[k]>0?Math.max(v,mask[k]/32):v*(1+mask[k]/32));
}
// What may lie behind the hair: the colours next to it, spread under it.
function hairPlate(rgba,cover){
 const N=HAIR_N,first=new Float32Array(N*N*4);
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){
  let most=0;const k=y*N+x;
  for(let j=-2;j<=2;j+=2)for(let i=-2;i<=2;i+=2)most=Math.max(most,cover[Math.min(N-1,Math.max(0,y+j))*N+Math.min(N-1,Math.max(0,x+i))]);
  const q=rgba[k*4+3]>200?Math.max(0,1-most*4):0;
  for(let j=0;j<3;j++)first[k*4+j]=rgba[k*4+j]*q;
  first[k*4+3]=q;
 }
 const levels=[first];
 for(let n=N;n>1;n>>=1){
  const from=levels[levels.length-1],m=n>>1,to=new Float32Array(m*m*4);
  for(let y=0;y<m;y++)for(let x=0;x<m;x++)for(let j=0;j<4;j++)
   to[(y*m+x)*4+j]=(from[(2*y*n+2*x)*4+j]+from[(2*y*n+2*x+1)*4+j]+from[((2*y+1)*n+2*x)*4+j]+from[((2*y+1)*n+2*x+1)*4+j])/4;
  levels.push(to);
 }
 for(let l=levels.length-2;l>=0;l--){
  const fine=levels[l],wide=levels[l+1],n=N>>l,m=n>>1;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const k=(y*n+x)*4,w=fine[k+3];
   if(w>=1)continue;
   const fx=Math.max(0,Math.min(m-1,x/2-0.25)),fy=Math.max(0,Math.min(m-1,y/2-0.25)),ix=Math.min(Math.max(0,m-2),Math.floor(fx)),iy=Math.min(Math.max(0,m-2),Math.floor(fy)),tx=fx-ix,ty=fy-iy,e=m>1?1:0;
   for(let j=0;j<4;j++){
    const v=(wide[(iy*m+ix)*4+j]*(1-tx)+wide[(iy*m+ix+e)*4+j]*tx)*(1-ty)+(wide[((iy+e)*m+ix)*4+j]*(1-tx)+wide[((iy+e)*m+ix+e)*4+j]*tx)*ty;
    fine[k+j]+=(1-w)*v;
   }
  }
  // Colours are kept multiplied by their weight; settle them before the next step.
  for(let k=0;k<fine.length;k+=4){const q=fine[k+3];if(q>1e-6){for(let j=0;j<3;j++)fine[k+j]/=q;fine[k+3]=1}}
 }
 return first;
}
// Photograph -> the unit square of the hair map.
function hairBox({mouth,axes:[a,b,c,d]},{x,y,w,h}=HAIR_MASK){
 const det=a*d-b*c;
 return [[d,-c],[-b,a]].map(([p,q],i)=>[p/det/w,q/det/w,-(p*mouth[0]+q*mouth[1])/det/w-(i?y:x)/w]);
}
// Mean over a rectangle around every pixel of a w x h field.
function meanWH(v,w,h,r){
 const t=new Float32Array(w*h),o=new Float32Array(w*h);
 for(let l=0;l<h;l++){
  let sum=0;const a=l*w;
  for(let i=-r;i<w;i++){
   if(i+r<w)sum+=v[a+i+r];
   if(i-r-1>=0)sum-=v[a+i-r-1];
   if(i>=0)t[a+i]=sum/(Math.min(w-1,i+r)-Math.max(0,i-r)+1);
  }
 }
 // Down the columns, but row by row: memory likes that far better.
 const sums=new Float64Array(w);
 for(let i=-r;i<h;i++){
  if(i+r<h)for(let x=0,k=(i+r)*w;x<w;x++,k++)sums[x]+=t[k];
  if(i-r-1>=0)for(let x=0,k=(i-r-1)*w;x<w;x++,k++)sums[x]-=t[k];
  if(i>=0){const m=Math.min(h-1,i+r)-Math.max(0,i-r)+1;for(let x=0,k=i*w;x<w;x++,k++)o[k]=sums[x]/m}
 }
 return o;
}
// Spreads known values (weight 1) smoothly over the rest. v: channels x w x h.
// The standard texture sheet of the GNM head, the same for every avatar: for each vertex
// of the head mesh its place on the sheet and the vertex across the middle of the face.
function readSkinSheet(buffer){
 if(!buffer||buffer.byteLength<4)return null;
 const n=new DataView(buffer).getUint32(0,true);
 if(!(n>0&&n<65535)||buffer.byteLength!==4+n*6)return null;
 const v=new Uint16Array(buffer.slice(4));
 return {count:n,mirror:v.subarray(0,n),u:v.subarray(n,2*n),v:v.subarray(2*n)};
}
// Fetched once. Without it the hidden skin is guessed on the photograph alone.
let sheetOnce=null;
function loadSkinSheet(get){
 return sheetOnce||=Promise.resolve().then(()=>get('/gnm-skin')).then(async r=>r.ok?readSkinSheet(await r.arrayBuffer()):null).catch(()=>null).then(v=>{if(!v)sheetOnce=null;return v});
}
// What the head shows at every pixel of the photograph: u, v on the sheet and x, y, the
// pixel that shows the same spot of the other half. -1 where there is no head.
function layOut(sheet,uv,tri,pos,w,h){
 const n=w*h,out={u:new Float32Array(n).fill(-1),v:new Float32Array(n),x:new Float32Array(n).fill(-1),y:new Float32Array(n)},depth=new Float32Array(n).fill(-Infinity);
 if(!sheet||sheet.count*2!==uv.length)return null;
 for(let i=0;i<tri.length;i+=3){
  const t=[tri[i],tri[i+1],tri[i+2]];if(t.some(k=>sheet.u[k]===65535))continue;
  const x=t.map(k=>uv[k*2]*w-0.5),y=t.map(k=>(1-uv[k*2+1])*h-0.5),area=(x[1]-x[0])*(y[2]-y[0])-(y[1]-y[0])*(x[2]-x[0]);
  if(!(Math.abs(area)>1e-9))continue;
  const other=t.map(k=>sheet.mirror[k]),both=other.every(k=>k!==65535);
  for(let Y=Math.max(0,Math.ceil(Math.min(...y)));Y<=Math.min(h-1,Math.max(...y));Y++)for(let X=Math.max(0,Math.ceil(Math.min(...x)));X<=Math.min(w-1,Math.max(...x));X++){
   const a=((X-x[0])*(y[2]-y[0])-(Y-y[0])*(x[2]-x[0]))/area,b=((x[1]-x[0])*(Y-y[0])-(y[1]-y[0])*(X-x[0]))/area,c=1-a-b;
   if(a< -0.01||b< -0.01||c< -0.01)continue;
   const k=Y*w+X,z=c*pos[t[0]*3+2]+a*pos[t[1]*3+2]+b*pos[t[2]*3+2];
   if(z<=depth[k])continue;
   depth[k]=z;
   out.u[k]=(c*sheet.u[t[0]]+a*sheet.u[t[1]]+b*sheet.u[t[2]])/65534;out.v[k]=(c*sheet.v[t[0]]+a*sheet.v[t[1]]+b*sheet.v[t[2]])/65534;
   out.x[k]=both?(c*uv[other[0]*2]+a*uv[other[1]*2]+b*uv[other[2]*2])*w-0.5:-1;
   out.y[k]=both?(1-(c*uv[other[0]*2+1]+a*uv[other[1]*2+1]+b*uv[other[2]*2+1]))*h-0.5:0;
  }
 }
 return out;
}
// The even tone of the skin on the sheet: what is seen of it is laid out there, the
// other half helps where one is hidden, and the rest is spread from around.
const SHEET_N=1024;
function sheetTone(sheet,lin,known){
 const N=SHEET_N,sum=new Float32Array(N*N*3),mass=new Float32Array(N*N),at_=k=>Math.min(N-1,Math.floor((1-sheet.v[k])*N))*N+Math.min(N-1,Math.floor(sheet.u[k]*N));
 for(let k=0;k<known.length;k++){
  if(!(known[k]>0)||sheet.u[k]<0)continue;
  const o=at_(k);mass[o]+=known[k];for(let j=0;j<3;j++)sum[o*3+j]+=known[k]*lin[k*3+j];
 }
 for(let o=0;o<N*N;o++)if(mass[o])for(let j=0;j<3;j++)sum[o*3+j]/=mass[o];
 const tone=lowFill(sum,mass.map(v=>v>0?1:0),N,N,o=>o-o%N+N-1-o%N);
 return tone&&(k=>tone.at(sheet.u[k]*N-0.5,(1-sheet.v[k])*N-0.5));
}
function spread(v,known,w,h,c){
 let first=new Float32Array(w*h*(c+1));
 for(let k=0;k<w*h;k++)if(known[k]>0){for(let j=0;j<c;j++)first[k*(c+1)+j]=v[k*c+j]*known[k];first[k*(c+1)+c]=known[k]}
 const s=c+1,levels=[{d:first,w,h}];
 while(levels.at(-1).w>1||levels.at(-1).h>1){
  const f=levels.at(-1),W=(f.w+1)>>1,H=(f.h+1)>>1,d=new Float32Array(W*H*s);
  for(let y=0;y<f.h;y++)for(let x=0;x<f.w;x++){const a=(y*f.w+x)*s,b=((y>>1)*W+(x>>1))*s;for(let j=0;j<s;j++)d[b+j]+=f.d[a+j]*0.25}
  // What is close by outweighs what is further away.
  for(let k=0;k<d.length;k+=s){const q=d[k+c],up=q>0?Math.min(1,q*4)/q:0;for(let j=0;j<s;j++)d[k+j]*=up}
  levels.push({d,w:W,h:H});
 }
 for(let l=levels.length-1;l>=0;l--){
  const f=levels[l],g=levels[l+1],d=f.d;
  for(let y=0;y<f.h;y++)for(let x=0;x<f.w;x++){
   const k=(y*f.w+x)*s,q=d[k+c];
   if(q>=1)continue;
   if(!g){if(q>0)for(let j=0;j<c;j++)d[k+j]/=q;d[k+c]=1;continue}
   const fx=Math.min(g.w-1,Math.max(0,x/2-0.25)),fy=Math.min(g.h-1,Math.max(0,y/2-0.25)),ix=Math.floor(fx),iy=Math.floor(fy),tx=fx-ix,ty=fy-iy,ex=ix+1<g.w?s:0,ey=iy+1<g.h?g.w*s:0,o=(iy*g.w+ix)*s;
   for(let j=0;j<c;j++)d[k+j]+=(1-q)*((g.d[o+j]*(1-tx)+g.d[o+ex+j]*tx)*(1-ty)+(g.d[o+ey+j]*(1-tx)+g.d[o+ey+ex+j]*tx)*ty);
   d[k+c]=1;
  }
 }
 return first;
}
// Where the hidden part begins it has to look like what is next to it, with the
// shade of the hair, the end of a brow and all. Going in, that wears off.
// Face and neck do not mix: which side of the jaw it is goes on inwards as well.
function joinUp(colour,lin,w,h,fixed,fill,reach,R,side,hidden,grain){
 const n=w*h,rim=new Uint8Array(n),edge=[],steps=new Uint16Array(n),part=new Uint8Array(n),tone=new Float32Array(n*3),line=[];
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const k=y*w+x;if((fill[k-1]>0||fill[k+1]>0||fill[k-w]>0||fill[k+w]>0)&&fixed(k)){rim[k]=1+side(k);edge.push(k)}}
 for(const k of edge)for(const q of [k-1,k+1,k-w,k+w])if(fill[q]>0&&!steps[q]&&!rim[q]&&hidden(q)===rim[k]-1){
  steps[q]=1;part[q]=rim[k];line.push(q);
  let m=0;const x=k%w,y=(k-x)/w;
  for(let v=Math.max(0,y-R);v<=Math.min(h-1,y+R);v++)for(let u=Math.max(0,x-R);u<=Math.min(w-1,x+R);u++){const o=v*w+u;if(rim[o]===rim[k]){m++;for(let j=0;j<3;j++)tone[q*3+j]+=lin[o*3+j]}}
  for(let j=0;j<3;j++)tone[q*3+j]/=m;
 }
 for(let i=0;i<line.length;i++){
  const k=line[i],x=k%w,y=(k-x)/w,d=steps[k]+1;if(d>reach||x<2||y<2||x>w-3||y>h-3)continue;
  for(const q of [k-1,k+1,k-w,k+w])if(fill[q]>0&&!steps[q]&&!rim[q]&&hidden(q)===part[k]-1){steps[q]=d;part[q]=part[k];line.push(q);for(let j=0;j<3;j++)tone[q*3+j]=tone[k*3+j]}
 }
 for(let pass=0;pass<16;pass++)for(let i=0;i<line.length;i++){
  const k=line[pass&1?line.length-1-i:i];if(steps[k]===1&&pass<14)continue;
  let a=0,b=0,c=0,m=0;for(const q of [k-1,k+1,k-w,k+w])if(steps[q]&&part[q]===part[k]){a+=tone[q*3];b+=tone[q*3+1];c+=tone[q*3+2];m++}
  if(m){tone[k*3]=a/m;tone[k*3+1]=b/m;tone[k*3+2]=c/m}
 }
 for(const k of line){const t=1-smooth01(0,reach,steps[k]),g=grain(k);for(let j=0;j<3;j++)colour[k*4+j]=mix1(colour[k*4+j],tone[k*3+j]*g,t)}
}
// Pores without end: overlapping cells, each a patch cut from another spot of a small
// square of real skin. grain: size*size deviations from 1.
function poresOf(grain,size,cell){
 const room=size-2*cell-1,pick=(i,j,s)=>{let v=Math.imul(i*73856093^j*19349663^s*83492791,1540483477);v^=v>>>15;v=Math.imul(v,2246822519);return ((v^v>>>13)>>>0)%Math.max(1,room)};
 if(room<1)return ()=>1;
 return (x,y)=>{
  const u=x/cell,v=y/cell,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,p=a*a*(3-2*a),q=b*b*(3-2*b);let sum=0,power=0;
  for(let e=0;e<2;e++)for(let f=0;f<2;f++){
   const m=(e?p:1-p)*(f?q:1-q);if(m<1e-3)continue;
   const X=pick(i+e,j+f,1)+Math.floor((a+1-e)*cell),Y=pick(i+e,j+f,2)+Math.floor((b+1-f)*cell);
   sum+=m*grain[Y*size+X];power+=m*m;
  }
  return 1+sum/Math.sqrt(power);
 };
}
// Keep the photographed chin and use mesh coverage at the sides, where
// the projected jaw line is only an extrapolation under the hair.
function jawFillWeight(distance,x,y,coverage){
 const side=smooth01(28,44,Math.abs(x))*smooth01(-39,-20,y);
 const neck=smooth01(-1,1,distance)*smooth01(-34,-6,y);
 return mix1(neck,1-coverage,side);
}
// Which pixels the bald head covers in the photograph: the mesh laid out by its uv.
function skullOf(uv,tri,neck,w,h,form=null){
 const depth=form?new Float32Array(w*h).fill(-Infinity):null;
 const out=new Float32Array(w*h);
 for(let i=0;i<tri.length;i+=3){
  const v=[tri[i],tri[i+1],tri[i+2]];if(v.some(k=>neck[k]>0.5))continue;
  const x=v.map(k=>uv[k*2]*w-0.5),y=v.map(k=>(1-uv[k*2+1])*h-0.5),area=(x[1]-x[0])*(y[2]-y[0])-(y[1]-y[0])*(x[2]-x[0]);
  if(!(Math.abs(area)>1e-9))continue;
  for(let Y=Math.max(0,Math.ceil(Math.min(...y)));Y<=Math.min(h-1,Math.max(...y));Y++)for(let X=Math.max(0,Math.ceil(Math.min(...x)));X<=Math.min(w-1,Math.max(...x));X++){
   const a=((X-x[0])*(y[2]-y[0])-(Y-y[0])*(x[2]-x[0]))/area,b=((x[1]-x[0])*(Y-y[0])-(y[1]-y[0])*(X-x[0]))/area;
   if(a< -0.01||b< -0.01||a+b>1.01)continue;
   const k=Y*w+X;
   out[k]=1;
   if(!form)continue;
   const at=(array,j)=>(1-a-b)*array[3*v[0]+j]+a*array[3*v[1]+j]+b*array[3*v[2]+j];
   const z=at(form.pos,2);
   if(z<=depth[k])continue;
   depth[k]=z;
   const nx=at(form.normal,0),ny=at(form.normal,1),nz=at(form.normal,2);
   form.light[k]=Math.max(-0.6,Math.min(0.16,0.55*(nz-0.82)+0.18*ny-0.04*nx));
  }
 }
 return out;
}
// The outline of the fitted head, neck apart, on a map in head millimetres: bytes that
// hold the distance outside of it, 128 + 10 per mm. Rows run from the top.
function headRim(uv,tri,neck,map,jaw,centre,label=null){
 const {x,y,size,n}=RIM,at=new Float32Array(uv.length);
 for(let k=0;k<uv.length;k+=2)for(let j=0;j<2;j++)at[k+j]=(map[j][0]*uv[k]+map[j][1]*uv[k+1]+map[j][2]-(j?y:x))/size;
 const inside=skullOf(at,tri,neck,n,n),mm=size/n;
 // Include actual face-skin and ear pixels above the mouth so the upper-cheek
 // and ear SDF matches the photograph rather than only the generic 3D mesh.
 if(label){
  for(let r=0;r<n;r++)for(let c=0;c<n;c++){
   const k=r*n+c;if(inside[k])continue;
   const X=x+(c+0.5)*mm,Y=y+size-(r+0.5)*mm;
   if(Y<=centre[1]-8)continue;
   const v=label(X,Y);
   if(v===1||v===7||v===8)inside[k]=1;
  }
 }
 const far=want=>{
  const d=Float32Array.from(inside,v=>v===want?0:1e4),step=(k,o,l)=>{if(d[o]+l<d[k])d[k]=d[o]+l};
  for(let r=0;r<n;r++)for(let c=0;c<n;c++){const k=r*n+c;if(c)step(k,k-1,1);if(r){step(k,k-n,1);if(c)step(k,k-n-1,1.414);if(c<n-1)step(k,k-n+1,1.414)}}
  for(let r=n-1;r>=0;r--)for(let c=n-1;c>=0;c--){const k=r*n+c;if(c<n-1)step(k,k+1,1);if(r<n-1){step(k,k+n,1);if(c)step(k,k+n-1,1.414);if(c<n-1)step(k,k+n+1,1.414)}}
  return d;
 };
 const out=far(1),deep=far(0);
 // The ear lobe, left and right: the height below which the head gets narrow at once.
 const lobe=[-1,1].map(side=>{
  const reach=Y=>{const row=Math.round((y+size-Y)/mm-0.5);for(let X=118;X>20;X--)if(inside[row*n+Math.round((centre[0]+side*X-x)/mm-0.5)])return X;return 0};
  let best=5,at=centre[1]+34;
  for(let Y=centre[1]+6;Y<centre[1]+66;Y+=0.5){const jump=reach(Y+2.5)-reach(Y);if(jump>best){best=jump;at=Y+1}}
  // The ear in the picture may hang lower than the fitted one.
  if(label)for(let Y=at-16;Y<at;Y+=0.5){let seen=0;for(let X=35;X<105;X+=0.5){const v=label(centre[0]+side*X,Y);if(v>6&&v<10)seen++}if(seen>5)return Y-0.5}
  return at;
 });
 // Towards the chin the line found in the photograph takes over.
 for(let r=0;r<n;r++)for(let c=0;c<n;c++){
  const k=r*n+c,X=x+(c+0.5)*mm,Y=y+size-(r+0.5)*mm,a=Math.abs(Math.atan2(X-centre[0],centre[1]-Y)),own=smooth01(1.3,1.65,a);
  if(own<1){out[k]=out[k]*own+(1-own)*sampleJaw(jaw,centre,X,Y).d/mm;deep[k]*=own}
 }
 // Triangles leave steps; a quiet curve does not.
 const even=meanWH(meanWH(out.map((v,k)=>Math.max(-14,Math.min(14,(v-deep[k])*mm))),n,n,1),n,n,1);
 return {data:Uint8Array.from(even,v=>Math.max(0,Math.min(255,Math.round(128+10*v)))),lobe};
}
// Even tones for what is hidden, worked out on a grid four times as coarse. known
// weighs the pixels that count; mirror gives the matching pixel on the other half.
function lowFill(lin,known,w,h,mirror=null){
 const q=4,W=Math.ceil(w/q),H=Math.ceil(h/q),n=W*H,sum=new Float32Array(n*3),mass=new Float32Array(n);
 for(let k=0;k<w*h;k++)if(known[k]>0){const x=k%w,o=(((k-x)/w)>>2)*W+(x>>2);mass[o]+=known[k];for(let j=0;j<3;j++)sum[o*3+j]+=lin[k*3+j]*known[k]}
 let any=0;const has=new Float32Array(n);
 // Each tone is an average over a few millimetres, or every speck leaves a streak.
 const soft=[0,1,2].map(j=>meanWH(Float32Array.from({length:n},(_,o)=>sum[o*3+j]),W,H,1)),m=meanWH(mass,W,H,1),tone=new Float32Array(n*3);
 for(let o=0;o<n;o++)if(mass[o]>3&&m[o]>0){has[o]=1;any++;for(let j=0;j<3;j++)tone[o*3+j]=soft[j][o]/m[o]}
 if(any<12)return null;
 const full=spread(tone,has,W,H,3),out=new Float32Array(n*3);
 for(let o=0;o<n;o++)for(let j=0;j<3;j++)out[o*3+j]=full[o*4+j];
 const relax=(v,c,passes)=>{
  for(let pass=0;pass<passes;pass++)for(let i=0;i<n;i++){
   const o=pass&1?n-1-i:i;if(has[o])continue;
   const x=o%W,l=x?o-1:o,r=x<W-1?o+1:o,t=o>=W?o-W:o,b=o<n-W?o+W:o;
   for(let j=0;j<c;j++)v[o*c+j]=0.25*(v[l*c+j]+v[r*c+j]+v[t*c+j]+v[b*c+j]);
  }
 };
 relax(out,3,80);
 if(mirror){
  const there=new Float32Array(n),other=new Float32Array(n*3),gain=new Float32Array(n*3),both=new Float32Array(n);let pairs=0;
  for(let o=0;o<n;o++){
   const x=o%W,y=(o-x)/W,k=mirror(Math.min(h-1,y*q+2)*w+Math.min(w-1,x*q+2));if(k<0)continue;
   const p=((((k-k%w)/w)>>2))*W+((k%w)>>2);if(!has[p])continue;
   there[o]=1;for(let j=0;j<3;j++)other[o*3+j]=tone[p*3+j];
   if(has[o]){both[o]=1;pairs++;for(let j=0;j<3;j++)gain[o*3+j]=Math.log(Math.max(tone[o*3+j],1e-4)/Math.max(other[o*3+j],1e-4))}
  }
  if(pairs>40){
   // The light differs from side to side; how much is carried on from where both show.
   // What is left over at the edge of the seen part is spread evenly over the hidden
   // one, as a stretched skin would: no step where the two meet.
   const g=spread(gain,both,W,H,3),sure=meanWH(meanWH(there,W,H,4),W,H,3),lit=[0,1,2].map(j=>meanWH(meanWH(Float32Array.from({length:n},(_,o)=>g[o*4+j]),W,H,3),W,H,3)),filled=spread(other,there,W,H,3),guide=new Float32Array(n*3),rest=new Float32Array(n*3);
   for(let o=0;o<n;o++){
    const t=smooth01(0.45,0.95,sure[o]);
    for(let j=0;j<3;j++){guide[o*3+j]=mix1(out[o*3+j],filled[o*4+j]*Math.exp(Math.max(-0.6,Math.min(0.6,lit[j][o]))),t);if(has[o])rest[o*3+j]=tone[o*3+j]-guide[o*3+j]}
   }
   const even=spread(rest,has,W,H,3);for(let o=0;o<n;o++)for(let j=0;j<3;j++)rest[o*3+j]=even[o*4+j];
   relax(rest,3,120);
   for(let o=0;o<n*3;o++)out[o]=guide[o]+rest[o];
  }
 }
 const c=[0,0,0];
 return {at(x,y){
  const fx=Math.max(0,Math.min(W-1.001,(x+0.5)/q-0.5)),fy=Math.max(0,Math.min(H-1.001,(y+0.5)/q-0.5)),ix=Math.floor(fx),iy=Math.floor(fy),tx=fx-ix,ty=fy-iy,o=(iy*W+ix)*3,r=ix+1<W?3:0,b=iy+1<H?W*3:0;
  for(let j=0;j<3;j++)c[j]=(out[o+j]*(1-tx)+out[o+r+j]*tx)*(1-ty)+(out[o+b+j]*(1-tx)+out[o+b+r+j]*tx)*ty;
  return c;
 }};
}
const LINEAR=Float32Array.from({length:256},(_,i)=>{const v=i/255;return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4});
const BYTES=Uint8Array.from({length:16385},(_,i)=>{const v=(i/16384)**2;return Math.round(255*(v<=0.0031308?v*12.92:1.055*v**(1/2.4)-0.055))});
const toByte=v=>BYTES[Math.round(16384*Math.sqrt(Math.max(0,Math.min(1,v))))];
// Estimate the hair contribution over the *face*, even where the original
// background plate changes to neck or cloth. Use the display space of the
// final blend. Store associated colour so filtering cannot pull skin into hair.
function jawHairPixel(out,i,photo,hair,skin,prior){
 let dot=0,norm=0;
 for(let j=0;j<3;j++){
  const b=toByte(skin[i+j]),d=toByte(hair[i+j])-b;
  dot+=(photo[i+j]-b)*d;norm+=d*d;
 }
 const measured=Math.max(0,Math.min(1,dot/Math.max(1,norm)));
 const confidence=smooth01(24*24,80*80,norm)*smooth01(0,0.15,prior)*smooth01(1,0.85,prior);
 const alpha=mix1(prior,measured,confidence);
 for(let j=0;j<3;j++)out[i+j]=Math.round(alpha*toByte(hair[i+j]));
 out[i+3]=Math.round(alpha*255);
}
// A cheek is darker along its outline, and beside the hair darker still. That shade has
// been taken out of the bare picture; the contact layer has to bring it along, or the
// cheek that an open jaw brings into view shines as a bright chip. share: how much of
// the bare picture is used at this pixel.
function jawShadePixel(out,i,photo,bare,share){
 const a=out[i+3]/255;let own=0,under=0;
 for(let j=0;j<3;j++){
  const w=[0.3,0.59,0.11][j],lit=toByte(mix1(LINEAR[photo[i+j]],LINEAR[bare[i+j]],share));
  own+=w*(photo[i+j]-out[i+j]);under+=w*lit;
 }
 // Where hair covers nearly all of it, nothing of the skin is left to measure.
 const keep=mix1(Math.max(0.4,Math.min(1,own/Math.max(1,(1-a)*under))),1,smooth01(0.7,0.92,a));
 out[i+3]=Math.round(255*(1-(1-a)*keep));
}
// Between the shade on the cheek and the hair a thread of pixels, or a small island,
// may have been taken for plain skin. On a moving jaw that is a bright chip, so gaps
// narrower than 2r in the cover are closed. Only along the jaw, up to reach from it.
function closeShade(contact,far,w,h,r,reach){
 const n=w*h,a=new Uint8Array(n),t=new Uint8Array(n),o=new Uint8Array(n);let any=false;
 for(let k=0;k<n;k++)if(a[k]=contact[k*4+3])any=true;
 if(!any)return;
 // The highest or the lowest value within r, one direction after the other.
 const rank=(src,dst,step,line,len,lines,top)=>{
  const at=new Int32Array(len);
  for(let l=0;l<lines;l++){
   const b=l*line;let head=0,tail=0;
   for(let i=0;i<len+r;i++){
    if(i<len){const v=src[b+i*step];while(tail>head&&(top?src[b+at[tail-1]*step]<=v:src[b+at[tail-1]*step]>=v))tail--;at[tail++]=i}
    const c=i-r;if(c<0)continue;
    while(at[head]<c-r)head++;
    dst[b+c*step]=src[b+at[head]*step];
   }
  }
 };
 rank(a,t,1,w,w,h,true);rank(t,o,w,1,h,w,true);rank(o,t,1,w,w,h,false);rank(t,o,w,1,h,w,false);
 const soft=meanWH(Float32Array.from(o),w,h,1);
 for(let k=0;k<n;k++){
  const d=Math.abs(far[k]);if(d>reach||soft[k]<=a[k])continue;
  contact[k*4+3]=Math.round(mix1(a[k],soft[k],smooth01(reach,0.6*reach,d)));
 }
}
// A cutout can lose the faint middle of an isolated strand. Pair narrow,
// dark ends only across clear air and only if both tangents agree. Work
// on the small photo readback, leaving the photograph and saved masks alone.
const WISP_LIMIT=4;
function strandGaps(photo,parts,map,chinY){
 if(!photo)return [];
 const {px,w,h}=photo,[[a,b,e],[c,d,f]]=map,ppm=h/Math.hypot(b,d);
 if(!Number.isFinite(ppm)||ppm<1)return [];
 const gaps=[],rows=new Map(),step=Math.round(3*ppm);
 const alpha=(x,y)=>px[(y*w+x)*4+3];
 for(let y=step;y<h-step;y++){
  const v=1-(y+0.5)/h,up=d*v+f-chinY;
  if(up+Math.max(0,c)<8||up+Math.min(0,c)>76)continue;
  const row=[];
  for(let i=0;i<w;){
   if(alpha(i,y)<32){i++;continue}
   const start=i;
   while(i<w&&alpha(i,y)>=32)i++;
   if(i-start>4*ppm||!start||i===w)continue;
   let mass=0,sum=0;
   for(let j=start;j<i;j++){const m=alpha(j,y)/255;mass+=m;sum+=j*m}
   const x=sum/mass,u=(x+0.5)/w,X=a*u+b*v+e,Y=c*u+d*v+f;
   if(Math.abs(X)<63||Math.abs(X)>115)continue;
   const k=4*(y*w+Math.round(x)),m=4*(Math.floor((1-v)*parts.h)*parts.w+Math.floor(u*parts.w));
   if(px[k+1]>145||parts.matte[m]<55)continue;
   row.push({x,X,Y,mass,k});
  }
  rows.set(y,row);
 }
 const near=(y,x)=>rows.get(y)?.find(r=>Math.abs(r.x-x)<1.9*ppm);
 for(const [y,row] of rows)for(const top of row){
  if(near(y+1,top.x))continue;
  const prev=near(y-step,top.x);
  if(!prev)continue;
  for(let j=y+Math.ceil(2*ppm);j<=y+11*ppm;j++){
   const end=rows.get(j)?.find(r=>!r.used&&Math.abs(r.x-top.x)<0.5*(j-y)+ppm);
   if(!end)continue;
   const next=near(j+step,end.x),slope=(end.x-top.x)/(j-y);
   if(!next||top.Y-end.Y<1||near(j-1,end.x)||Math.abs((top.x-prev.x)/step-slope)>0.34||
     Math.abs((next.x-end.x)/step-slope)>0.34)break;
   let clear=true;
   for(let n=y+1;n<j;n++)if(alpha(Math.round(top.x+slope*(n-y)),n)>64){clear=false;break}
   if(!clear)break;
   const colour=[0,1,2].map(i=>(px[prev.k+i]+px[next.k+i])/510);
   const radius=Math.min(0.55,Math.max(0.18,(prev.mass+next.mass)/(5*ppm)));
   gaps.push({line:[top.X,top.Y,end.X,end.Y],tone:[...colour,radius]});
   end.used=true;
   if(gaps.length===WISP_LIMIT)return gaps;
   break;
  }
 }
 return gaps;
}

// Threads of hair in the air: thin, dark, at least 7 mm long, and joined to the hair
// (isHair) at one end. A faint pixel or two in between does not part them.
function looseThreads(cut,w,h,ppm,isHair,isDark){
 const n=w*h,mm=v=>Math.max(1,Math.round(v*ppm)),out=new Uint8Array(n),mark=new Uint8Array(n);
 const bulk=meanWH(meanWH(cut,w,h,mm(2.6)).map(v=>v>0.85?1:0),w,h,mm(2.6)),hop=Math.max(2,Math.round(0.45*ppm));
 for(let s=0;s<n;s++){
  if(mark[s]||bulk[s]>0||cut[s]<0.04)continue;
  const list=[s];mark[s]=1;let joined=0,dark=0,weight=0,x0=w,x1=0,y0=h,y1=0;
  for(let i=0;i<list.length;i++){
   const k=list[i],x=k%w,y=(k-x)/w;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
   weight+=cut[k];if(isDark(k))dark+=cut[k];
   for(let j=-hop;j<=hop;j++)for(let e=-hop;e<=hop;e++){
    const X=x+e,Y=y+j,q=k+j*w+e;if(X<0||Y<0||X>=w||Y>=h||cut[q]<0.04)continue;
    if(bulk[q]>0||isHair(q))joined|=isHair(q)?1:0;
    if(bulk[q]>0||mark[q])continue;
    mark[q]=1;list.push(q);
   }
  }
  if(joined&&dark>0.6*weight&&Math.hypot(x1-x0,y1-y0)>7*ppm)for(const k of list)out[k]=1;
 }
 // Its soft rim belongs to it.
 for(let r=0;r<2;r++){const was=out.slice();for(let y=1;y<h-1;y++)for(let x=1,k=y*w+1;x<w-1;x++,k++)if(!bulk[k]&&(was[k-1]||was[k+1]||was[k-w]||was[k+w]))out[k]=1}
 return out;
}
// Skin behind the hair, into colour and plated.
// With the standard sheet at hand the skin behind the hair is a texture of its own:
// even tone from the sheet, brow, pores and folds from the same spot of the other half.
// A function of its own: grown any larger the one below runs at half the speed.
function sheetSkin(sheeted,{w,h,n,mm,ppm,X,middle,lin,colour,plated,shot,cut,deep,far,hair,near,stand,thick,edging,unseen,below,neckly,blendAt,earAt,byEye,partAt,feature,featured,pores,light,skull,sheet}){
 const pure=new Float32Array(n);
 for(let k=0;k<n;k++)if(sheet.u[k]>=0&&!stand[k]&&edging[k]<0.02&&cut[k]>0.98&&!unseen[k]&&shot[k]>0.98&&!(below&&neckly(k))&&feature(k,2)<0.05&&hair[k]<0.02&&deep[k]>ppm*3&&!(below&&far[k]>-4&&far[k]<30))pure[k]=1;
 const sure_=meanWH(pure,w,h,mm(0.9)),weight=meanWH(stand,w,h,mm(6)),shape=light?meanWH(light,w,h,mm(0.62)):null;
 const at=(v,c,x,y,j)=>{const X0=Math.max(0,Math.min(w-2,Math.floor(x))),Y0=Math.max(0,Math.min(h-2,Math.floor(y))),a_=Math.min(1,Math.max(0,x-X0)),b_=Math.min(1,Math.max(0,y-Y0)),o=(Y0*w+X0)*c+j;return (v[o]*(1-a_)+v[o+c]*a_)*(1-b_)+(v[o+w*c]*(1-a_)+v[o+w*c+c]*a_)*b_};
 // The two brows never sit quite alike: how far the other one has to move to lie on
 // what can be seen of this one, in pixels, for each half of the face.
 const brow_=partAt?.(['brow']),nudge=[[0,0],[0,0]],around_=brow_&&meanWH(meanWH(brow_,w,h,mm(7)),w,h,mm(5)).map(v=>smooth01(0,0.05,v));
 if(brow_)for(const half of [0,1]){
  const list=[],step=Math.max(1,mm(0.5));let own=0;
  for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step){const k=y*w+x;if(around_[k]>0.5&&(X[k]>=middle?1:0)===half&&sure_[k]>0.9&&sheet.x[k]>=0){list.push(k);own+=brow_[k]}}
  if(own<25)continue;
  let best=Infinity;const reach=8,unit=ppm*0.5;
  for(let a_=-reach;a_<=reach;a_++)for(let b_=-reach;b_<=reach;b_++){
   let e=0,m=0;
   for(const k of list){
    const q=k+Math.round(b_*unit)*w+Math.round(a_*unit);if(q<0||q>=n||sheet.x[q]<0)continue;
    const o=Math.round(sheet.y[q])*w+Math.round(sheet.x[q]);if(o<0||o>=n||stand[o])continue;
    m++;e+=Math.abs(brow_[o]-brow_[k]);
   }
   if(m<0.4*list.length)continue;
   const v=e/m+0.0004*(a_*a_+b_*b_);if(v<best){best=v;nudge[half]=[a_*unit,b_*unit]}
  }
 }
 // The eyes by their inner corners, which hair hardly ever hides.
 const eye_=partAt?.(['eye']),blink=[[0,0],[0,0]],lids=byEye&&brow_?meanWH(brow_,w,h,mm(3)).map((v,k)=>smooth01(0.002,0.03,byEye[k])*smooth01(0.12,0,v)):null;
 if(eye_&&lids){
  const inner_=[-1,-1];
  for(let k=0;k<n;k++)if(eye_[k]>0.6&&!stand[k]){const e=X[k]>=middle?1:0;if(inner_[e]<0||Math.abs(X[k]-middle)<Math.abs(X[inner_[e]]-middle))inner_[e]=k}
  if(inner_[0]>=0&&inner_[1]>=0)for(const e of [0,1]){
   const k=inner_[e],o=inner_[1-e];let sx=0,sy=0,m=0;const R=mm(2.5);
   for(let b_=-R;b_<=R;b_++)for(let a_=-R;a_<=R;a_++){const q=k+b_*w+a_;if(q<0||q>=n||sheet.x[q]<0)continue;sx+=sheet.x[q]+a_;sy+=sheet.y[q]-b_;m++}
   if(!m)continue;
   const dx=-(o%w-sx/m),dy=(o-o%w)/w-sy/m;if(Math.hypot(dx,dy)<ppm*5)blink[e]=[dx,dy];
  }
 }
 const skin_=new Float32Array(n*3),mine=new Float32Array(n);
 for(let k=0;k<n;k++){
  if(sheet.u[k]<0||unseen[k]||!(stand[k]||plated[k]>0||near[k]>0))continue;
  mine[k]=1-Math.min(1,blendAt(k));
  if(!mine[k])continue;
  const tone=[...sheeted(k)],r_=around_?around_[k]:0,to=nudge[X[k]>=middle?1:0],at_=blink[X[k]>=middle?1:0],e_=lids?lids[k]:0,q=r_||e_?Math.max(0,Math.min(n-1,k+Math.round(mix1(r_*to[1],at_[1],e_))*w+Math.round(mix1(r_*to[0],at_[0],e_)))):k,x=sheet.x[q],y=sheet.y[q];let seen_=0;const there=[0,0,0];
  if(x>=0&&y>=0&&x<w-1&&y<h-1){
   seen_=smooth01(0.55,0.95,at(sure_,1,x,y,0));
   if(seen_){const o=Math.round(y)*w+Math.round(x);if(sheet.u[o]<0)seen_=0;else{const t=sheeted(o);for(let j=0;j<3;j++)there[j]=Math.max(0.12,Math.min(1.35,at(lin,3,x,y,j)/Math.max(1e-3,t[j])))}}
  }
  const g=pores(k%w,(k-k%w)/w),gain=shape?shape[k]*(0.55+0.75*earAt(k))*smooth01(0.04,0.92,weight[k]):0;
  for(let j=0;j<3;j++)skin_[k*3+j]=tone[j]*mix1(g,there[j],seen_)*(1+gain*(1-seen_)*(j===0?0.84:1));
 }
 // The photograph against that texture, evened out over a few millimetres: beside the hair
 // what is darker is its shade, which leaves with it. Further off the texture gives way
 // to the light of the photograph.
 const lit=new Float32Array(n),off_=new Float32Array(n*3);
 for(let k=0;k<n;k++)if(mine[k]>0.5&&!stand[k]&&edging[k]<0.15&&cut[k]>0.98&&feature(k,2)<0.05){lit[k]=1;for(let j=0;j<3;j++)off_[k*3+j]=Math.max(-1.2,Math.min(0.5,Math.log(Math.max(1e-4,lin[k*3+j])/Math.max(1e-4,skin_[k*3+j]))))}
 const even=(mask,r)=>{const m=meanWH(meanWH(mask,w,h,mm(r)),w,h,mm(r*0.7)),v=[0,1,2].map(j=>meanWH(meanWH(Float32Array.from({length:n},(_,k)=>off_[k*3+j]*mask[k]),w,h,mm(r)),w,h,mm(r*0.7)));return (k,j)=>m[k]>1e-4?v[j][k]/m[k]:0};
 const shade=even(lit,1),beside_=meanWH(meanWH(thick,w,h,mm(4)),w,h,mm(3)).map(v=>smooth01(0.02,0.2,v));
 // Far from the hair: how much lighter or darker the photograph is than the texture.
 const by_=meanWH(meanWH(stand,w,h,mm(3.5)),w,h,mm(2.5)),open_=lit.map((v,k)=>v&&by_[k]<0.012&&beside_[k]<0.1&&edging[k]<0.004?1:0),wide=even(open_,1.4),mild=new Float32Array(n*3);
 for(let k=0;k<n;k++)if(open_[k])for(let j=0;j<3;j++)mild[k*3+j]=wide(k,j);
 const go=spread(mild,open_,w,h,3),close=meanWH(meanWH(open_,w,h,mm(12)),w,h,mm(8));
 for(let k=0;k<n;k++){
  if(!mine[k])continue;
  const t=smooth01(0,0.4,close[k]),s_=stand[k]?0:shot[k]*(1-smooth01(0.02,0.12,edging[k])*(brow_?1-0.5*brow_[k]:1)),b_=Math.max(beside_[k],smooth01(0.004,0.08,by_[k])),own_=Math.min(1,featured(k)+(byEye?smooth01(0.002,0.03,byEye[k]):0));
  for(let j=0;j<3;j++){
   const base=skin_[k*3+j]*Math.exp(t*go[k*4+j]);
   // Only what is darker there, and only as evenly as shade is.
   const d_=s_?Math.max(-0.6,Math.min(0,shade(k,j)-t*go[k*4+j])):0;
   // A line across bare skin right beside the hair is a hair.
   const photo_=Math.min(1,lin[k*3+j]*Math.exp(-b_*d_)),least=0.93*base*b_*(1-own_);
   colour[k*4+j]=mix1(colour[k*4+j],mix1(base,Math.max(photo_,least),s_),mine[k]);
  }
  if(!stand[k])plated[k]=Math.max(plated[k],b_,1-s_);
 }
 // The seam of the sheet on the crown: from beside it.
 if(skull){
  const full=spread(Float32Array.from({length:n*3},(_,o)=>colour[(o-o%3)/3*4+o%3]),mine.map(v=>v>0.9?1:0),w,h,3);
  for(let k=0;k<n;k++)if(skull[k]&&stand[k]&&sheet.u[k]<0&&!(below&&neckly(k)))for(let j=0;j<3;j++)colour[k*4+j]=full[k*4+j];
 }
}
// Takes the photograph apart. matte: r how much of a pixel is hair, g where the
// second picture stands in for the photograph, b how much of the hair is really
// old background, a how far its colour is off; back: what is there without the
// hair, a its coverage. Rows run from the top. The hair is what is left over, so
// at rest the two make up the photograph exactly.
function* hairMatteSteps(px,w,h,{mouth,axes,eyes,half=24},found,painted=null,below=null,skull=null,light=null,sheet=null){
 const n=w*h,[a,b,c,d]=axes,det=a*d-b*c,ppm=Math.abs(a)*w,mm=v=>Math.max(1,Math.round(v*ppm)),{w:fw,h:fh,box:[l,t,r,m],data}=found;
 const lin=new Float32Array(n*3),cut=new Float32Array(n),hair=new Float32Array(n),unseen=new Uint8Array(n),luma=new Float32Array(n),X=new Float32Array(n),Y=new Float32Array(n);
 for(let y=0,k=0;y<h;y++)for(let x=0;x<w;x++,k++){
  const o=k*4,u=(x+0.5)/w,v=1-(y+0.5)/h,p=u-mouth[0],q=v-mouth[1];
  X[k]=(p*d-q*c)/det;Y[k]=(q*a-p*b)/det;
  for(let j=0;j<3;j++)lin[k*3+j]=LINEAR[px[o+j]];
  luma[k]=(0.3*px[o]+0.59*px[o+1]+0.11*px[o+2])/255;cut[k]=px[o+3]/255;
  const fx=(u-l)/(r-l)*fw-0.5,fy=(1-v-t)/(m-t)*fh-0.5;
  if(!(fx>-0.5&&fy>-0.5&&fx<fw-0.5&&fy<fh-0.5)){unseen[k]=1;continue}
  const ix=Math.min(fw-2,Math.max(0,Math.floor(fx))),iy=Math.min(fh-2,Math.max(0,Math.floor(fy))),tx=Math.min(1,Math.max(0,fx-ix)),ty=Math.min(1,Math.max(0,fy-iy)),e=iy*fw+ix;
  hair[k]=(data[e]*(1-tx)+data[e+1]*tx)*(1-ty)+(data[e+fw]*(1-tx)+data[e+fw+1]*tx)*ty;
 }
 // The parts of the face on the same grid, 0..1, or null where the model said nothing.
 const partAt=found.labels?names=>{
  const is=new Uint8Array(32),out=new Float32Array(n),of_=found.labels;for(const name of names)for(const i of FACE_PARTS[name])is[i]=1;
  for(let y=0,k=0;y<h;y++){
   const fy=((y+0.5)/h-t)/(m-t)*fh-0.5,iy=Math.min(fh-2,Math.max(0,Math.floor(fy))),ty=Math.min(1,Math.max(0,fy-iy));
   for(let x=0;x<w;x++,k++){
    if(unseen[k])continue;
    const fx=((x+0.5)/w-l)/(r-l)*fw-0.5,ix=Math.min(fw-2,Math.max(0,Math.floor(fx))),tx=Math.min(1,Math.max(0,fx-ix)),e=iy*fw+ix;
    out[k]=(is[of_[e]]*(1-tx)+is[of_[e+1]]*tx)*(1-ty)+(is[of_[e+fw]]*(1-tx)+is[of_[e+fw+1]]*tx)*ty;
   }
  }
  return out;
 }:null;
 yield 0.06;
 const inside=meanWH(hair,w,h,mm(1.8)),around=meanWH(hair,w,h,mm(2.4)),near=meanWH(meanWH(hair,w,h,mm(5)),w,h,mm(4)).map(v=>v<1e-4?0:v),edge=meanWH(cut,w,h,mm(1.2)),soft=meanWH(hair,w,h,mm(0.5)),reach=meanWH(hair,w,h,mm(1.3));
 // Colours of the hair and of what it lies on, each carried across the outline.
 const sure=new Float32Array(n),free=new Float32Array(n);
 for(let k=0;k<n;k++){if(inside[k]>0.985&&cut[k]>0.9)sure[k]=1;if(around[k]<0.01&&edge[k]>0.985)free[k]=1}
 const pupils=[0,2].map(i=>{const p=eyes[i]-mouth[0],q=eyes[i+1]-mouth[1];return [(p*d-q*c)/det,(q*a-p*b)/det]});
 let skin=[0,0,0],count=0;
 for(let k=0;k<n;k++)if(Math.abs(Math.abs(X[k])-24)<6&&Math.abs(Y[k]+20)<6&&hair[k]===0){for(let j=0;j<3;j++)skin[j]+=lin[k*3+j];count++}
 skin=skin.map(v=>v/Math.max(1,count));
 const total=skin[0]+skin[1]+skin[2]||1;
 // The model paints thin strands too wide and takes ears for hair. What is as warm
 // as skin, and well brighter than the bright side of this hair, stays with the
 // face, or bits of it swing along. Fair hair can not be told apart like this.
 const bright=[],step=Math.max(1,Math.round(ppm*0.8));
 for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step){const k=y*w+x;if(sure[k]&&near[k]>0.97)bright.push(luma[k])}
 bright.sort((p,q)=>p-q);
 const skinLuma=(0.3*toByte(skin[0])+0.59*toByte(skin[1])+0.11*toByte(skin[2]))/255,top=bright.length?bright[Math.floor(bright.length*0.9)]:1,room=skinLuma-top,tells=count?smooth01(0.12,0.25,room):0;
 const tone=new Float32Array(n),redness=k=>{const s=lin[k*3]+lin[k*3+1]+lin[k*3+2]||1e-6;return (lin[k*3]-lin[k*3+2])/s/Math.max(0.03,(skin[0]-skin[2])/total)};
 yield 0.13;
 if(tells){
  // Skin in the shade of the hair is as dark as its shine, but still warm. That
  // shows only beside hair without any warmth of its own.
  const plain=new Float32Array(n);let warmHair=0,seen=0;
  for(let k=0;k<n;k++)if(hair[k]>0.5&&cut[k]>0.9){const r=redness(k);if(r<0.5)plain[k]=1;if(sure[k]&&near[k]>0.97){seen++;if(r>0.6)warmHair++}}
  const shaded=smooth01(0.2,0.08,warmHair/Math.max(1,seen)),body=shaded>0.5?plain:Float32Array.from(hair,(v,k)=>v>0.5&&cut[k]>0.9&&luma[k]<top?1:0),there=meanWH(body,w,h,mm(4)),level=meanWH(body.map((v,k)=>v*luma[k]),w,h,mm(4));
  // Warm hair can not be told by its colour, but it has strands; skin is even.
  const base=meanWH(luma,w,h,mm(0.5)),rough=meanWH(luma.map((v,k)=>Math.abs(v-base[k])),w,h,mm(1)),inland=meanWH(cut,w,h,mm(3));
  for(let k=0;k<n;k++){
   if(hair[k]<=0&&around[k]<=0||cut[k]<0.5)continue;
   const r=redness(k);let v=Math.max(smooth01(0.4,0.7,r)*smooth01(top+0.15*room,top+0.45*room,luma[k]),smooth01(0.6,0.85,r)*smooth01(top,top+0.25*room,luma[k]));
   if(there[k]>0.05&&inland[k]>0.97){
    const l=level[k]/there[k],even=smooth01(0.022,0.012,rough[k])*smooth01(0.97,0.995,inland[k]);
    v=Math.max(v,shaded*Math.max(smooth01(0.65,0.95,r)*smooth01(l+0.05,l+0.12,luma[k]),even*smooth01(0.4,0.65,r)*smooth01(l+0.02,l+0.08,luma[k])),(1-shaded)*even*smooth01(0.6,0.85,r)*smooth01(l+0.08,l+0.18,luma[k]));
   }
   tone[k]=tells*v;
  }
 }
 // A pixel or two between the strands is shine; skin comes in patches.
 yield 0.21;
 const patch=meanWH(tone,w,h,mm(0.6)),wideTone=meanWH(tone,w,h,mm(2.5)),rimmed=meanWH(cut,w,h,mm(3));
 // Along the outline a thin warm line is old background; an ear is wider.
 const face=tone.map((v,k)=>v*smooth01(0.3,0.6,patch[k])*(rimmed[k]<0.99?smooth01(0.3,0.42,wideTone[k]):1)),apart=meanWH(face,w,h,mm(1.6));
 for(let k=0;k<n;k++){if(apart[k]>0.02)sure[k]=0;if(face[k]>0.85&&edge[k]>0.985)free[k]=1}
 // Lashes, liner and their shade at the outer corner are not what the hair lies on.
 const pale=0.8*(0.3*toByte(skin[0])+0.59*toByte(skin[1])+0.11*toByte(skin[2]))/255;
 const nook=k=>pupils.some(([ex,ey])=>{const x=(X[k]-ex)*Math.sign(ex);return x>4&&x<26&&Math.abs(Y[k]-ey)<8});
 const tan=k=>{const s=lin[k*3]+lin[k*3+1]+lin[k*3+2]||1e-6;return smooth01(0.3,0.55,(lin[k*3]-lin[k*3+2])/s/Math.max(0.03,(skin[0]-skin[2])/total))*smooth01(0.04,0.1,s/total)*smooth01(0.98,0.9,around[k])};
 if(count)for(let k=0;k<n;k++)if(free[k]&&luma[k]<pale&&nook(k))free[k]=0;
 // How much of the ground within a few millimetres is skin. Only there can dark be
 // told from hair by its colour; on patterned cloth the model alone decides.
 yield 0.25;
 // Beside an eye, where the model sees no hair, a thin dark line is a lash.
 const byEye=partAt&&meanWH(meanWH(partAt(['eye']),w,h,mm(6)),w,h,mm(4)),isNeck=partAt?.(['neck']),isCloth=partAt?.(['cloth']);
 const wideR=mm(2.5),warm=Math.max(0.03,(skin[0]-skin[2])/total),share=meanWH(free,w,h,wideR),skinny=free.map((v,k)=>{
  // Skin is warm, shirts are not; the shaded neck is warmer still.
  const s=lin[k*3]+lin[k*3+1]+lin[k*3+2]||1e-6;
  // A warm coat is no skin for all that.
  return smooth01(0.5,0.72,(lin[k*3]-lin[k*3+2])/s/warm)*smooth01(0.08,0.18,s/total)*(isCloth?1-isCloth[k]:1);
 }),flesh=meanWH(skinny.map((v,k)=>v*free[k]),w,h,wideR),onSkin=k=>share[k]>0.01?smooth01(0.6,0.85,flesh[k]/share[k]):0;
 yield 0.27;
 const F=spread(lin,sure,w,h,3),B=spread(lin,free,w,h,3),alpha=new Float32Array(n);
 for(let k=0;k<n;k++){
  if(around[k]<0.01)continue;
  if(inside[k]>0.985&&apart[k]<0.02){alpha[k]=1;continue}
  let up=0,down=0;
  for(let j=0;j<3;j++){const e=F[k*4+j]-B[k*4+j];up+=(lin[k*3+j]-B[k*4+j])*e;down+=e*e}
  // Where hair and ground look alike, the model alone decides.
  const own=smooth01(0.004,0.03,down)*(count&&nook(k)?1:Math.max(onSkin(k),smooth01(0.02,0.15,apart[k]))),v=mix1(soft[k],Math.max(0,Math.min(1,up/Math.max(down,1e-6))),own);
  // The model errs by a millimetre at most: a dark fold further out is no hair.
  alpha[k]=Math.max(0,Math.min(1,(v-0.07)/0.84))*smooth01(0.02,0.3,reach[k]);
 }
 // Single strands beside the hair: thin dark lines that hang down over skin. A
 // closing along the rows bridges them, but keeps folds and shadows.
 const gap=mm(2.2),wide=new Float32Array(n),shut=new Float32Array(n);
 yield 0.31;
 for(const [src,dst,sign] of [[luma,wide,1],[wide,shut,-1]])for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const k=y*w+x;if(near[k]<=0){dst[k]=src[k];continue}
  let best=-9;for(let i=Math.max(0,x-gap);i<=Math.min(w-1,x+gap);i++)best=Math.max(best,sign*src[y*w+i]);
  dst[k]=sign*best;
 }
 // Right at the hair its tips point every way, so there the columns count too.
 yield 0.35;
 const tips=meanWH(hair,w,h,mm(3)),tall=luma.slice(),shutTall=luma.slice();
 for(const [src,dst,sign] of [[luma,tall,1],[tall,shutTall,-1]])for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const k=y*w+x;if(near[k]<=0)continue;
  let best=-9;for(let i=Math.max(0,y-gap);i<=Math.min(h-1,y+gap);i++)best=Math.max(best,sign*src[i*w+x]);
  dst[k]=sign*best;
 }
 const line=new Float32Array(n);
 for(let k=0;k<n;k++){
  if(near[k]<=0||edge[k]<0.985||alpha[k]>0.5)continue;
  const across=shut[k]-luma[k],along=tips[k]>0.01?shutTall[k]-luma[k]-0.06:0,deep=Math.max(across,along);
  // The line of the jaw itself is no strand.
  if(deep<0.025||below&&Math.abs(below(X[k],Y[k]))<3)continue;
  let ok=share[k]>0.01?smooth01(0.25,0.5,flesh[k]/share[k]):tips[k]>0.01?1:0;
  if(Math.abs(X[k])<half+9&&Math.abs(Y[k])<15||Math.abs(X[k])<24&&Y[k]>-42&&Y[k]<0)ok=0;
  // The shade between a collar and the neck is thin and dark as well: there has
  // to be skin, or something as dark as hair, on both sides.
  const x=k%w,side=e=>{const q=k-x+Math.max(0,Math.min(w-1,x+e));return Math.max(skinny[q],hair[q],smooth01(0.5,0.35,luma[q]))};
  if(across>=along&&Math.min(side(-gap-1),side(gap+1))<0.5)continue;
  if(!ok)continue;
  const hairLuma=0.3*toByte(F[k*4])/255+0.59*toByte(F[k*4+1])/255+0.11*toByte(F[k*4+2])/255;
  line[k]=ok*Math.min(1,deep/Math.max(0.12,luma[k]+deep-hairLuma));
 }
 // Only what hangs on to the hair counts.
 const seen=new Uint8Array(n),queue=[];
 for(let k=0;k<n;k++)if(alpha[k]>0.35){seen[k]=1;queue.push(k)}
 for(let i=0;i<queue.length;i++){
  const k=queue[i],x=k%w,y=(k-x)/w;
  for(let j=-2;j<=2;j++)for(let e=-2;e<=2;e++){
   const q=k+j*w+e;
   if(x+e<0||x+e>=w||y+j<0||y+j>=h||seen[q]||line[q]<0.10)continue;
   seen[q]=1;queue.push(q);
  }
 }
 // What the cut-out is made of around its rim.
 yield 0.39;
 const held=meanWH(hair.map((v,k)=>v*cut[k]),w,h,mm(2)),solid=meanWH(cut,w,h,mm(2));
 const stand=new Float32Array(n);
 for(let k=0;k<n;k++){
  let v=alpha[k];
  if(seen[k]&&line[k])v=Math.max(v,line[k]*smooth01(0.06,0.2,line[k]));
  // Next to hair, the rim of the cut-out is made of hair as well.
  if(edge[k]<0.985&&solid[k]>0.001)v=Math.max(v,smooth01(0.985,0.85,edge[k])*smooth01(0.2,0.4,held[k]/solid[k])*smooth01(0.12,0.02,apart[k]));
  // Lids and brows look after the strands around them on their own.
  if(v)for(const [ex,ey] of pupils){v*=Math.max(smooth01(0.8,1.2,Math.hypot((X[k]-ex)/20,(Y[k]-ey+4)/15)),smooth01(9,11.5,(X[k]-ex)*Math.sign(ex))*mix1(smooth01(0.35,0.7,soft[k]),smooth01(0.62,0.85,reach[k]),smooth01(6.5,4,Math.abs(Y[k]-ey)))*(1-(count?tan(k):0)),smooth01(0.45,0.7,soft[k])*smooth01(-9,-12,Y[k]-ey));if(alpha[k]<0.5&&soft[k]<0.3)v*=1-smooth01(28,24,Math.abs(X[k]-ex))*smooth01(-34,-29,Y[k]-ey)*smooth01(18,13,Y[k]-ey)}
  if(byEye&&v)v*=1-smooth01(0.002,0.03,byEye[k])*smooth01(0.3,0.05,soft[k]);
  if(painted){const p=painted(X[k],Y[k]);if(p)v=p>0?Math.max(v,p):v*(1+p)}
  alpha[k]=v;stand[k]=v>0.03?1:0;
 }
 // The old background shines through at the rim of the hair, or is still there.
 // Judged pixel by pixel that leaves a ragged edge. So: a smooth outline first,
 // then how deep the trouble goes, evened out along it, and the hair is trimmed by
 // that much, but never far. What lies deeper takes the colour of the hair, which
 // can not tear a hole.
 yield 0.43;
 const round=meanWH(meanWH(cut,w,h,mm(0.9)),w,h,mm(0.6)),deep=new Float32Array(n),D=mm(12);
 for(let k=0;k<n;k++)deep[k]=round[k]<0.5?0:D;
 for(let y=0,k=0;y<h;y++)for(let x=0;x<w;x++,k++){
  if(x)deep[k]=Math.min(deep[k],deep[k-1]+1);
  if(y){deep[k]=Math.min(deep[k],deep[k-w]+1);if(x)deep[k]=Math.min(deep[k],deep[k-w-1]+1.414);if(x<w-1)deep[k]=Math.min(deep[k],deep[k-w+1]+1.414)}
 }
 for(let y=h-1,k=n-1;y>=0;y--)for(let x=w-1;x>=0;x--,k--){
  if(x<w-1)deep[k]=Math.min(deep[k],deep[k+1]+1);
  if(y<h-1){deep[k]=Math.min(deep[k],deep[k+w]+1);if(x)deep[k]=Math.min(deep[k],deep[k+w-1]+1.414);if(x<w-1)deep[k]=Math.min(deep[k],deep[k+w+1]+1.414)}
 }
 const core=new Float32Array(n);
 for(let k=0;k<n;k++)if(sure[k]&&deep[k]>ppm*4)core[k]=1;
 const hue=[0,0,0];for(let k=0;k<n;k++)if(core[k])for(let j=0;j<3;j++)hue[j]+=lin[k*3+j];
 {const l=0.3*hue[0]+0.59*hue[1]+0.11*hue[2];for(let j=0;j<3;j++)hue[j]=l?0.6+0.4*hue[j]/l:1}
 yield 0.46;
 const inner=spread(lin,core,w,h,3),off=new Float32Array(n),bad=new Float32Array(n),rim=new Float32Array(n),own=new Float32Array(n);
 const ours=meanWH(hair.map((v,k)=>v*cut[k]),w,h,mm(4)),all=meanWH(cut,w,h,mm(4));
 // Face, ears, collar and shoulders are wide; scraps of background are thin.
 yield 0.49;
 const other=hair.map((v,k)=>(1-v)*cut[k]),broad=meanWH(other,w,h,mm(4)).map(v=>v>0.93?1:0),grown=meanWH(broad,w,h,mm(5)),beside=meanWH(broad,w,h,mm(7)),plain=spread(lin,broad,w,h,3);
 // ... and scraps do not have the colour of what they lie beside.
 const alike=k=>{let e=0;for(let j=0;j<3;j++)e+=(Math.sqrt(plain[k*4+j])-Math.sqrt(lin[k*3+j]))**2;return smooth01(0.09,0.04,e)};
 yield 0.53;
 const stout=meanWH(other,w,h,mm(3)),self=meanWH(grown.map((v,k)=>v>0&&hair[k]<0.5?alike(k)*smooth01(0.4,0.5,stout[k]):0),w,h,mm(0.4)),warmth=meanWH(skinny.map((v,k)=>beside[k]>0?v*cut[k]*(1-hair[k]):0),w,h,mm(1.4));
 for(let k=0;k<n;k++){
  if(deep[k]>ppm*9||!(all[k]>0.001))continue;
  // Hair is the matter here; ears, necks and shoulders at the outline are not.
  // What sticks out of the smooth outline goes in any case.
  const mine=smooth01(0.12,0.25,ours[k]/all[k])*(deep[k]>0?smooth01(0.2,0.05,apart[k])*(1-self[k])*smooth01(0.55,0.3,warmth[k]/Math.max(solid[k],0.001)):1);
  const base=(0.3*toByte(inner[k*4])+0.59*toByte(inner[k*4+1])+0.11*toByte(inner[k*4+2]))/255,dark=smooth01(0.6,0.45,base);
  own[k]=mine*dark;
  if(deep[k]>0&&deep[k]<=1.001)rim[k]=own[k];
  if(deep[k]<=0||cut[k]<0.5)continue;
  const more=(luma[k]-base)/Math.max(0.1,0.85-base);
  bad[k]=own[k]*smooth01(0.16,0.45,more);off[k]=own[k]*smooth01(0.03,0.2,more);
 }
 yield 0.56;
 const along=mm(3),even=v=>meanWH(meanWH(v,w,h,along),w,h,along),amount=even(bad),length=even(rim),trim=new Float32Array(n),shade=new Float32Array(n);
 for(let k=0;k<n;k++){
  if(!own[k])continue;
  const depth=Math.min(ppm*1.6,0.35*ppm+1.25*amount[k]/Math.max(length[k],0.002));
  trim[k]=own[k]*smooth01(depth+0.35*ppm,depth-0.25*ppm,deep[k]);
  shade[k]=Math.max(off[k],own[k]*smooth01(depth+1.6*ppm,depth+0.3*ppm,deep[k]));
  // What takes the colour of the hair counts as hair.
  if(shade[k]>0.02){alpha[k]=Math.max(alpha[k],shade[k]);stand[k]=1}
 }
 yield 0.6;
 const fade=meanWH(trim,w,h,1),tint=meanWH(shade,w,h,1);
 // A long thread that starts from the hair and lies on nothing is hair, though the
 // model overlooks it: it keeps its whole length and swings along.
 const close=meanWH(hair,w,h,mm(3)),thread=looseThreads(cut,w,h,ppm,k=>close[k]>1e-4,k=>luma[k]<Math.min(0.62,skinLuma-0.08));
 // Wisps that the cut-out has torn off float in the air, and those it left hanging by
 // a thread end in rags: what is thin fades out with its distance from the bulk.
 {
  const thin=meanWH(meanWH(cut,w,h,mm(1.6)).map(v=>v>0.8?1:0),w,h,mm(1.6)),far_=new Float32Array(n).fill(1e4),queue=[];
  for(let k=0;k<n;k++)if(thin[k]>0){far_[k]=0;queue.push(k)}
  for(let i=0;i<queue.length;i++){const k=queue[i],x=k%w;for(const q of [x?k-1:-1,x<w-1?k+1:-1,k-w,k+w])if(q>=0&&q<n&&cut[q]>0.3&&far_[q]>1e3){far_[q]=far_[k]+1;queue.push(q)}}
  const beside_=meanWH(hair,w,h,mm(12));
  for(let k=0;k<n;k++)if(far_[k]&&cut[k]>0&&(far_[k]>1e3||luma[k]<0.5&&beside_[k]>0.001))fade[k]=Math.max(fade[k],far_[k]>1e3?1:smooth01(1.0*ppm,5.5*ppm,far_[k]));
 }
 // Where a thread leaves the bulk it must not begin with a step.
 {
  const by=meanWH(meanWH(Float32Array.from(thread),w,h,mm(3)),w,h,mm(2.5)),slim=meanWH(cut,w,h,mm(3.5));
  for(let k=0;k<n;k++){
   if(!(by[k]>0)||!cut[k])continue;
   const t=thread[k]?1:smooth01(0,0.05,by[k])*smooth01(0.52,0.44,luma[k])*smooth01(0.95,0.8,slim[k]);
   if(!t)continue;
   fade[k]*=1-t;tint[k]=Math.max(tint[k]*(1-t),0.8*t);
   if(t>0.02){alpha[k]=Math.max(alpha[k],t);stand[k]=1}
  }
 }
 // The photograph is finer than this map, so a thread of its rim lies outside. The
 // trimming goes on a little into the empty space around.
 for(let r=0;r<4;r++){
  const was=fade.slice();
  for(let y=1;y<h-1;y++)for(let x=1,k=y*w+1;x<w-1;x++,k++)if(cut[k]<0.6&&!thread[k])fade[k]=Math.max(was[k],was[k-1],was[k+1],was[k-w],was[k+w]);
 }
 // Keep connected, fine strands whose colour agrees with the nearby hair.
 // The broad rim estimate above also spans those strands. A real wisp has
 // its own fractional source alpha and needs no second hard cut.
 for(let k=0;k<n;k++){
  if(!fade[k]||!cut[k]||!own[k]||inner[k*4+3]<=0)continue;
  const base=(0.3*toByte(inner[k*4])+0.59*toByte(inner[k*4+1])+0.11*toByte(inner[k*4+2]))/255;
  const match=1-smooth01(0.04,0.16,Math.abs(luma[k]-base));
  const fine=(1-smooth01(0.25,0.95,cut[k]))*smooth01(0.08,0.45,solid[k]);
  fade[k]*=1-0.9*match*fine*own[k];
 }
 yield 0.65;
 const fill=meanWH(stand,w,h,mm(1.1)).map(v=>v<0.004?0:v),known=new Float32Array(n),open=new Float32Array(n);
 // shaded: in the shade of the hair, so no sample of what the skin looks like.
 const veiled=new Uint8Array(n),shaded=new Uint8Array(n),edging=fill.slice();
 // A mass of hair darkens the skin beside it for a few millimetres. That is shade of
 // the hair and has to leave with it, or it stays on the skin as a dark line.
 {
  const mass=meanWH(stand,w,h,mm(1.5)).map(v=>v>0.75?1:0),near=meanWH(mass,w,h,mm(8)),close=meanWH(mass,w,h,mm(5));
  // Whether it is skin that lies there is told by all that is around: shade has no colour.
  const seen_=stand.map((v,k)=>v?0:cut[k]),flesh=meanWH(skinny.map((v,k)=>v*seen_[k]),w,h,mm(8)),amount_=meanWH(seen_,w,h,mm(8)),
   // Clothes go on downwards. Where skin comes back a little further down, darkness is
   // only the corner between jaw, neck and hair, however black or tinted by the hair.
   spot=meanWH(skinny.map((v,k)=>v*seen_[k]),w,h,mm(3.5)),room=meanWH(seen_,w,h,mm(3.5)),
   backAt=k=>{
    if(!below)return false;
    for(let t=9;t<=21;t+=4){
     const x=k%w+Math.round(t*c*w),y=(k-k%w)/w-Math.round(t*d*h);
     if(x<0||y<0||x>=w||y>=h)return false;
     const q=y*w+x;if(room[q]>0.15&&spot[q]>0.5*room[q])return true;
    }
    return false;
   },
   garb=meanWH(skinny.map((v,k)=>!stand[k]&&v<0.25&&(isCloth?isCloth[k]>0.5:(luma[k]<0.2||lin[k*3+2]>0.85*lin[k*3])&&!backAt(k))?1:0),w,h,mm(1.6));
  for(let k=0;k<n;k++){
   // On the cheek the light falls off towards the outline by itself: less there.
   const v=below&&below(X[k],Y[k])>0?near[k]:close[k];
   if(v>0.02&&cut[k]>0.95&&Y[k]>-34&&garb[k]<0.55&&(flesh[k]>0.4*amount_[k]||backAt(k))){const f=smooth01(0.02,0.3,v)*smooth01(-34,-20,Y[k]);if(f>0.01){shaded[k]=1;if(f>fill[k]){fill[k]=f;veiled[k]=1}}}
  }
 }
 for(let k=0;k<n;k++)if(fill[k]===0){open[k]=1;if(cut[k]>0.95)known[k]=1}else if(!stand[k]&&!shaded[k]&&cut[k]>0.95&&fill[k]<0.6)known[k]=0.25; // may hold a trace of hair
 // Face and neck differ in light: what lies under the hair takes its colour from
 // its own side of the jawline.
 // Only clean skin is a source: no lashes, brows, strands or their shade.
 yield 0.72;
 const clean=new Float32Array(n),margin=meanWH(stand,w,h,mm(2.2));
 // Which side of the jaw a spot is on. The outline of the mesh holds as long as it
 // can be seen; up beside the ears it turns in over the cheek. Where it passes
 // below the hair, the jaw simply goes on the way it was going.
 const far=new Float32Array(n);
 if(below){
  const reach=[-1,1].map(e=>{
   const line=[],hidden=(x,y)=>{const u=mouth[0]+x*a+y*c,v=mouth[1]+x*b+y*d,i=Math.round(u*w-0.5),j=Math.round((1-v)*h-0.5);return i<0||j<0||i>=w||j>=h||fill[j*w+i]>0||cut[j*w+i]<0.5};
   for(let x=6;x<90;x+=0.5){
    let y=80;while(y>-20&&below(e*x,y)>0)y-=0.5;
    if(y<=-20)break;
    line.push([x,y]);
    if(line.length>16&&(hidden(e*x,y)||hidden(e*x,y+1.5))){
     // The photograph has the last word on where exactly that is: the step from
     // the lit jaw to the shaded neck.
     const at=line.slice(-15,-1).map(([X0,Y0])=>{
      const tone=t=>{let v=0;for(let i=0;i<5;i++){const y1=t+i*0.35,u=mouth[0]+e*X0*a+y1*c,q=mouth[1]+e*X0*b+y1*d,p=Math.round((1-q)*h-0.5)*w+Math.round(u*w-0.5);v+=luma[p]||0}return v/5};
      let best=0.015,off=null;for(let t=-4;t<=4;t+=0.25){const g=tone(Y0+t-1.7)-tone(Y0+t+0.3);if(g>best){best=g;off=t}}
      return off===null?null:[X0,Y0+off];
     }).filter(Boolean);
     if(at.length>6){
      // A straight line through them, without those that lie apart.
      const middle_=v=>v.slice().sort((p,q)=>p-q)[v.length>>1],slopes=[];
      for(let i=0;i<at.length;i++)for(let j=i+4;j<at.length;j++)slopes.push((at[j][1]-at[i][1])/(at[j][0]-at[i][0]));
      const m=Math.max(-2.2,Math.min(-0.25,middle_(slopes))),y0=middle_(at.map(([p,q])=>q-m*p));
      return {x,y:y0+m*x,m};
     }
     const [q,r]=line[line.length-13];return {x,y,m:Math.max(-2.2,Math.min(-0.25,(y-r)/(x-q)))};
    }
   }
   // Never hidden: it ends where it turns up.
   const [x,y]=line[Math.max(0,line.length-4)]||[60,0];return {x,y,m:-2};
  });
  for(let k=0;k<n;k++){
   const e=reach[X[k]<0?0:1],o=Math.abs(X[k])-e.x;
   if(o<=0){far[k]=below(X[k],Y[k]);if(far[k]>0&&Y[k]<e.y-4)far[k]=-far[k];continue}
   const m=e.m-0.02*o;far[k]=(Y[k]-e.y-m*o)/Math.hypot(1,m);
  }
 }
 // Up beside the ears the line of the jaw cuts across the head. All of that is face.
 const side=new Uint8Array(n);if(below)for(let k=0;k<n;k++)side[k]=far[k]>0&&!(skull&&(Y[k]<-8&&skull[k]>0||Y[k]<-34&&Math.abs(X[k])<98&&Y[k]>-105&&cut[k]>0.5))?1:0;
 const far0=k=>side[k]===1;
 {
  const w0=new Float32Array(n);for(let k=0;k<n;k++)if(known[k]&&fill[k]===0)w0[k]=skinny[k]>0.5?1:0;
  const mean=(v,m,R)=>{const a=meanWH(v.map((x,k)=>x*m[k]),w,h,R),b=meanWH(m,w,h,R);return a.map((x,k)=>b[k]>0.01?x/b[k]:0)};
  const first=mean(luma,w0,mm(7)),level=mean(luma,w0.map((v,k)=>v&&luma[k]>0.95*first[k]?1:0),mm(7));
  for(let k=0;k<n;k++){
   if(!known[k]||fill[k]>0)continue;
   let v=margin[k]<0.004?1:0.15;
   if(level[k]>0&&skinny[k]>0.3||hair[k]>0)v*=far0(k)?smooth01(0.28,0.4,luma[k]/Math.max(level[k],1e-3)):smooth01(0.80,0.92,luma[k]/Math.max(level[k],1e-3));
   for(const [ex,ey] of pupils)if(Math.abs(X[k]-ex)<27&&Y[k]>ey-24&&Y[k]<ey+10)v*=Math.max(luma[k]>1.0*level[k]?0.3:0,smooth01(20,27,Math.abs(X[k]-ex)));
   if(Math.abs(X[k])<half+4&&Math.abs(Y[k])<13)v=0;
   clean[k]=v;
  }
 }
 // Under the side hair the photographic jaw estimate can continue
 // beyond the mesh. Start neck colour at the same contour where the
 // cheek loses its normals, without changing the visible chin.
 const middle=0.5*(pupils[0][0]+pupils[1][0]);
 const cheekMask=below&&skull?meanWH(skull,w,h,mm(2.15)):null;
 const neckly=k=>side[k]===1,lower=k=>{
  if(!cheekMask)return side[k];
  return jawFillWeight(far[k],X[k]-middle,Y[k],cheekMask[k]);
 };
 // Tones first, coarsely: they run on from the edge of what is seen, and where the
 // other half of the face shows the same spot, that says how it looks here.
 const mirror=k=>{const p=2*middle-X[k],u=mouth[0]+p*a+Y[k]*c,v=mouth[1]+p*b+Y[k]*d,x=Math.round(u*w-0.5),y=Math.round((1-v)*h-0.5);return x>=0&&y>=0&&x<w&&y<h?y*w+x:-1};
 yield 0.79;
 // First only what lies well away from the hair. Beside a mass of hair skin is in its
 // shade: there only what is no darker than that says anything about the skin.
 const thick=meanWH(stand,w,h,mm(1.5)).map(v=>v>0.7?1:0),byMass=meanWH(thick,w,h,mm(6)),onFace=clean.map((v,k)=>below&&neckly(k)?0:v*smooth01(0.1,0.35,skinny[k])),lumaAt=(tone,k)=>{const c=tone.at(k%w,(k-k%w)/w);return (0.3*toByte(c[0])+0.59*toByte(c[1])+0.11*toByte(c[2]))/255};
 // Lips and nose, eyes, brows: how much of each a spot is, with soft limits.
 // The model shows where they are; without it they are guessed from eyes and mouth.
 const parted=partAt&&[[['nose','lips'],1.5],[['eye'],3.2],[['brow'],1]].map(([names,room])=>{
  // Lashes and lids stand out a little around the eye.
  const wide=meanWH(partAt(names),w,h,mm(room));return meanWH(wide.map(v=>smooth01(0.02,0.2,v)),w,h,mm(0.4));
 });
 // Everything around eyes and brows, going out softly.
 const upper=partAt&&meanWH(meanWH(meanWH(partAt(['eye','brow']),w,h,mm(9)).map(v=>smooth01(0,0.03,v)),w,h,mm(5)),w,h,mm(4));
 const feature=(k,what)=>{
  if(parted)return parted[what-1][k];
  if(what===1){
   const nose=smooth01(21,16,Math.abs(X[k]-middle))*smooth01(-38,-30,Y[k])*smooth01(3,0,Y[k]);
   return Math.max(nose,smooth01(half+8,half+4,Math.abs(X[k]))*smooth01(16,12,Math.abs(Y[k])));
  }
  let v=0;
  for(const [ex,ey] of pupils){
   const x=(X[k]-ex)*Math.sign(ex-middle),y=Y[k]-ey;
   v=Math.max(v,what===2?smooth01(1.25,0.9,Math.hypot(x/20,y/10)):smooth01(-23,-18,x)*smooth01(30,24,x)*smooth01(-28,-22,y)*smooth01(0,-5,y));
  }
  return v;
 },featured=k=>Math.max(feature(k,1),feature(k,2),feature(k,3));
 let source=onFace.map((v,k)=>byMass[k]>0.005?0:v);
 let faceTone=lowFill(lin,onFace.map((v,k)=>byMass[k]>0.005?0:v),w,h,mirror)||lowFill(lin,onFace,w,h,mirror)||lowFill(lin,known,w,h);
 {
  const strand=meanWH(stand,w,h,mm(0.8)),more=onFace.slice();let any=0;
  for(let k=0;k<n;k++){
   if(byMass[k]<=0.005||below&&neckly(k))continue;
   more[k]=0;if(stand[k]||cut[k]<0.98||unseen[k]||strand[k]>0.004||skinny[k]<0.4||featured(k)>0.05)continue;
   if(luma[k]>0.985*lumaAt(faceTone,k)){more[k]=0.6;any++}
  }
  if(any)faceTone=lowFill(lin,more,w,h,mirror)||faceTone;
  source=more;
 }
 const bare_=clean.map((v,k)=>neckly(k)&&(isNeck?isNeck[k]>0.95:skinny[k]>0.4)?v:0),cloth=clean.map((v,k)=>neckly(k)&&(isCloth?isCloth[k]>0.95:Y[k]>20&&skinny[k]<0.15)?v:0);
 yield 0.83;
 const neckTone=below?lowFill(lin,bare_,w,h)||faceTone:null,clothTone=below?lowFill(lin,cloth,w,h):null;
 // Which of the two a hidden spot is follows from what surrounds it.
 const worn=clothTone&&neckTone!==faceTone?lowFill(Float32Array.from({length:n*3},(_,i)=>cloth[(i-i%3)/3]>0?1:0),clean.map((v,k)=>Math.max(bare_[k],cloth[k])),w,h):null;
 // Then the grain of the skin, from the other half or else from the cheek.
 yield 0.86;
 // Measured on skin alone, away from its edge: the outline of the other cheek is not
 // grain, it would come out as a crease.
 const inSkin=clean.map(v=>v>0.9?1:0),mass_=meanWH(inSkin,w,h,mm(0.4)),smoothed=meanWH(luma.map((v,k)=>inSkin[k]*(0.3*lin[k*3]+0.59*lin[k*3+1]+0.11*lin[k*3+2])),w,h,mm(0.4)),inland_=meanWH(inSkin,w,h,mm(1.8));
 const grain=k=>{const m=smoothed[k]/Math.max(mass_[k],1e-4),v=0.3*lin[k*3]+0.59*lin[k*3+1]+0.11*lin[k*3+2];return mix1(1,Math.max(0.96,Math.min(1.04,v/Math.max(m,1e-4))),smooth01(0.93,0.999,inland_[k]))};
 const swatch=[-1,1].map(e=>{const R=6,list=[];let good=0,all=0;for(let y=-R;y<=R;y++)for(let x=-R;x<=R;x++){const p=middle+e*24+x,q=-20+y,X0=Math.round((mouth[0]+p*a+q*c)*w-0.5),Y0=Math.round((1-mouth[1]-p*b-q*d)*h-0.5),k=Y0*w+X0;all++;if(X0>=0&&Y0>=0&&X0<w&&Y0<h&&clean[k]>0.6)good++}return {e,good:good/all}}).sort((p,q)=>q.good-p.good)[0];
 // Skin that is only shaded by the hair has its own pores.
 const bareSkin=stand.map((v,k)=>v||cut[k]<0.95?0:1),bareMass=meanWH(bareSkin,w,h,mm(0.4)),bareRoom=meanWH(bareSkin,w,h,mm(1)),bareTone=meanWH(luma.map((v,k)=>bareSkin[k]*(0.3*lin[k*3]+0.59*lin[k*3+1]+0.11*lin[k*3+2])),w,h,mm(0.4));
 let pores=()=>1;
 if(swatch&&swatch.good>=0.7){
  const size=2*mm(5.5),x0=Math.round((mouth[0]+(middle+swatch.e*24)*a-20*c)*w-0.5)-(size>>1),y0=Math.round((1-mouth[1]-(middle+swatch.e*24)*b+20*d)*h-0.5)-(size>>1),patch=new Float32Array(size*size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){const X0=x0+x,Y0=y0+y,k=Y0*w+X0;if(X0>=0&&Y0>=0&&X0<w&&Y0<h)patch[y*size+x]=clean[k]>0.6?grain(k)-1:0}
  pores=poresOf(patch,size,mm(1.8));
 }
 const weave=k=>{
  if(bareSkin[k])return mix1(1,Math.max(0.94,Math.min(1.06,(0.3*lin[k*3]+0.59*lin[k*3+1]+0.11*lin[k*3+2])*bareMass[k]/Math.max(1e-5,bareTone[k]))),smooth01(0.9,0.999,bareRoom[k]));
  return pores(k%w,(k-k%w)/w);
 };
 yield 0.89;
 const blend=below?meanWH(Float32Array.from(far,(v,k)=>lower(k)),w,h,mm(0.5)):null,blendAt=k=>blend?blend[k]:0;
 const colour=new Float32Array(n*4),under=below?new Float32Array(n*4):null;
 for(let k=0;k<n;k++){
  if(fill[k]===0){for(let j=0;j<3;j++)colour[k*4+j]=lin[k*3+j];if(!under)continue}
  const x=k%w,y=(k-x)/w,one=faceTone.at(x,y),two=neckTone?.at(x,y),t=blend?blend[k]:0,g=fill[k]>0?weave(k):1;
  if(worn){const u=smooth01(0.4,0.6,worn.at(x,y)[0]);if(u){const c=clothTone.at(x,y);for(let j=0;j<3;j++)two[j]=mix1(two[j],c[j],u)}}
  for(let j=0;j<3;j++){
   colour[k*4+j]=fill[k]>0?mix1(one[j],two?two[j]:0,t)*g:lin[k*3+j];
   if(under)under[k*4+j]=fill[k]===0&&t>0.5?lin[k*3+j]:two[j]*g;
  }
 }
 const jawSide=k=>side[k];
 yield 0.96;
 // The face as if there were no hair: wherever hair, a strand or its shade is near, only
 // what looks like plain skin stays of the photograph. The rest is the even tone with
 // the grain of the cheek.
 const plated=new Float32Array(n),kept=new Float32Array(n),shot=new Float32Array(n).fill(1);
 {
  const around_=meanWH(meanWH(stand,w,h,mm(3.5)),w,h,mm(3)),clear=stand.map((v,k)=>v||edging[k]>0.03||cut[k]<0.98?0:1),local=spread(lin,clear,w,h,3),keep=new Float32Array(n),by=meanWH(meanWH(thick,w,h,mm(3)),w,h,mm(2));
  for(let k=0;k<n;k++){
   if(below&&neckly(k)||unseen[k]||cut[k]<0.95&&!stand[k]){keep[k]=1;continue}
   if(!(around_[k]>0.0005)){keep[k]=1;continue}
   const free=1-smooth01(0.004,0.23,edging[k]);
   if(stand[k]){keep[k]=0;continue}
   // Skin: further from the hair more and more of the photograph, where it is not in
   // the shade. Lips, nose and eyes stay; a brow fades out where the hair covers it.
   const plain=mix1(1,free*smooth01(0.935,1,luma[k]/Math.max(0.05,lumaAt(faceTone,k)))*smooth01(0.3,0.02,by[k]),smooth01(0.0005,0.01,around_[k]));
   const eye=free*smooth01(0.44,0.14,by[k]),brow=free*smooth01(0.38,0.02,by[k]);
   let v=plain;v=mix1(v,Math.max(v,brow),feature(k,3));v=mix1(v,Math.max(v,eye),feature(k,2));keep[k]=mix1(v,Math.max(v,free),feature(k,1));
  }
  const soft_=meanWH(meanWH(keep,w,h,mm(0.5)),w,h,mm(0.5)),tight=meanWH(keep,w,h,1);
  for(let k=0;k<n;k++){
   // What can be seen around eyes and brows belongs to the face right up to the hair: in
   // the layer of the hair lashes and brow would leave with it and a gap would open.
   if(upper&&!stand[k]&&cut[k]>0.95)kept[k]=upper[k]*(1-smooth01(0.03,0.2,edging[k]));
   if(keep[k]===1&&soft_[k]>0.999||below&&neckly(k)||unseen[k])continue;
   const t=stand[k]?0:Math.min(keep[k],smooth01(0.15,0.95,soft_[k]),smooth01(0.5,0.95,tight[k])),tone=[...faceTone.at(k%w,(k-k%w)/w)],down=blend?blend[k]:0,g=pores(k%w,(k-k%w)/w);
   // An ear lobe goes over into the neck behind it.
   if(down>0&&neckTone){const c_=neckTone.at(k%w,(k-k%w)/w);for(let j=0;j<3;j++)tone[j]=mix1(tone[j],c_[j],down)}
   // Under a single strand brow and lid simply go on.
   const l=stand[k]||t<1?featured(k)*(1-smooth01(0.05,0.39,by[k])):0;
   shot[k]=Math.max(t,kept[k]);
   for(let j=0;j<3;j++)colour[k*4+j]=mix1(mix1(tone[j]*g,local[k*4+j],l),lin[k*3+j],t);
   if(upper&&!stand[k])for(let j=0;j<3;j++)colour[k*4+j]=mix1(colour[k*4+j],lin[k*3+j],kept[k]);
   if(!stand[k])plated[k]=1-t;
  }
 }
 joinUp(colour,lin,w,h,k=>fill[k]===0&&cut[k]>0.95&&!unseen[k]&&jawSide(k)===1,fill,mm(6),mm(0.7),jawSide,jawSide,weave);
 if(under)joinUp(under,lin,w,h,k=>fill[k]===0&&cut[k]>0.95&&jawSide(k)===1&&!unseen[k],fill,mm(6),mm(0.7),jawSide,()=>1,weave);
 // The outline of cheek and jaw still carries the light of the old background: a thin
 // pale edge without the warmth of the skin it belongs to. It takes the colour inside.
 const paled=new Float32Array(n);
 if(below){
  const inwards=ppm*1.7,skin_=new Float32Array(n*3).map((v,o)=>colour[Math.floor(o/3)*4+o%3]),src=skinny.map((v,k)=>(v>0.5||veiled[k])&&!stand[k]&&deep[k]>inwards&&cut[k]>0.98?1:0),body=cut.map((v,k)=>v>0.9&&!stand[k]&&deep[k]>inwards?1:0);
  const S=spread(skin_,src,w,h,3),mine=meanWH(src,w,h,mm(2.6)),all_=meanWH(body,w,h,mm(2.6)),flat=meanWH(luma,w,h,mm(0.4));
  const warmOf=(v,o)=>(v[o]-v[o+2])/Math.max(1e-5,v[o]+v[o+1]+v[o+2]);
  for(let k=0;k<n;k++){
   if(stand[k]||cut[k]<0.02||deep[k]>inwards*1.35||far[k]<-7||far[k]>3||!(mine[k]>0.004)||mine[k]<0.8*all_[k])continue;
   const l=0.3*toByte(S[k*4])+0.59*toByte(S[k*4+1])+0.11*toByte(S[k*4+2]);
   const t=smooth01(0.97,0.75,warmOf(lin,k*3)/Math.max(0.02,warmOf(S,k*4)))*smooth01(inwards*1.35,inwards*0.7,deep[k])*(deep[k]>1.5?smooth01(0.3,0.18,Math.abs(luma[k]-l/255)):1)*(cut[k]>0.9&&deep[k]>1.5?smooth01(0.16,0.1,Math.abs(luma[k]-flat[k])):1);
   if(!t)continue;
   const shade_=Math.max(0.7,Math.min(1,(luma[k]*255/l)**2.2));
   paled[k]=t;for(let j=0;j<3;j++){colour[k*4+j]=mix1(colour[k*4+j],S[k*4+j]*shade_,t);if(under&&far[k]>0)under[k*4+j]=mix1(under[k*4+j],S[k*4+j]*shade_,t)}
  }
 }
 // The hair parser often misses skin between strands at the ears. Keep
 // the projected shape there and use the nearest visible surface for light.
 const eyeY=(pupils[0][1]+pupils[1][1])*0.5;
 const earAt=k=>smooth01(59,71,Math.abs(X[k]-middle))*smooth01(97,86,Math.abs(X[k]-middle))*smooth01(-21,-4,Y[k]-eyeY)*smooth01(48,28,Y[k]-eyeY);
 if(light&&skull){
  const shape=meanWH(light,w,h,mm(0.62)),weight=meanWH(stand,w,h,mm(6)),shield=meanWH(hair,w,h,mm(6));
  for(let k=0;k<n;k++){
   if((!stand[k]&&!plated[k]&&shield[k]<0.002)||unseen[k]||(painted&&painted(X[k],Y[k])<0))continue;
   const y=Y[k]-eyeY,ear=earAt(k),sign=X[k]<middle?-1:1;
   const [ex,ey]=pupils[sign<0?0:1],dx=(X[k]-ex)*sign,dy=Y[k]-ey;
   const tip=smooth01(5,13,dx)*smooth01(29,18,dx)*smooth01(-32,-25,dy)*smooth01(-5,-11,dy);
   const corner=smooth01(12,18,dx)*smooth01(28,19,dx)*smooth01(-12,-6,dy)*smooth01(12,6,dy);
   const temple=Math.max(tip,corner)*smooth01(0.002,0.24,shield[k])*(1-kept[k]);
   const forehead=smooth01(-22,-34,y)*smooth01(0.002,0.34,shield[k]);
   const t=Math.max(temple,stand[k]?0:Math.max(forehead,ear*smooth01(0.015,0.25,weight[k])));
   if(t>0&&cut[k]>0.1){
    const tone=faceTone.at(k%w,(k-k%w)/w),g=weave(k);
    // Continue a covered brow from its own visible arch. Take only
    // detail darker than skin, narrowing it into the temple.
    let detail=0;
    if(tip>0){
     const shift=Math.max(0,dx-5),u=ex+sign*(dx-0.78*shift),v=ey+dy-0.24*shift;
     const ix=Math.floor(w*(mouth[0]+u*a+v*c)),iy=Math.floor(h*(1-mouth[1]-u*b-v*d));
     if(ix>=0&&ix<w&&iy>=0&&iy<h){
      const q=iy*w+ix;
      const base=(0.3*toByte(tone[0])+0.59*toByte(tone[1])+0.11*toByte(tone[2]))/255;
      if(!stand[q]&&cut[q]>0.95)detail=tip*smooth01(22,10,dx)*Math.max(0,Math.min(0.8,1-(luma[q]/Math.max(0.1,base))**2));
     }
    }
    for(let j=0;j<3;j++)colour[k*4+j]=mix1(colour[k*4+j],tone[j]*g*(1-detail),t);
    plated[k]=Math.max(plated[k],t);
   }
   if(under&&weight[k]>0&&blendAt(k)>0){
    // Match the neck plate beyond the cheek instead of extending cheek light.
    const t=blendAt(k)*smooth01(0.03,0.35,weight[k])*smooth01(34,47,Math.abs(X[k]-middle));
    for(let j=0;j<3;j++)colour[k*4+j]=mix1(colour[k*4+j],under[k*4+j],t);
   }
   const gain=shape[k]*(0.55+0.75*ear)*smooth01(0.04,0.92,weight[k])*(1-blendAt(k));
   for(let j=0;j<3;j++)colour[k*4+j]*=1+gain*(j===0?0.84:1);
  }
 }
 const sheeted=sheet&&sheetTone(sheet,lin,source);
 yield 0.97;
 if(sheeted){
  sheetSkin(sheeted,{w,h,n,mm,ppm,X,middle,lin,colour,plated,shot,cut,deep,far,hair,near,stand,thick,edging,unseen,below,neckly,blendAt,earAt,byEye,partAt,feature,featured,pores,light,skull,sheet});
 }else if(upper){
  // Under the edge of the hair the face goes on in the colour it has there.
  const seen_=kept.map((v,k)=>v>0.9*upper[k]&&upper[k]>0.1?1:0),S=spread(Float32Array.from({length:n*3},(_,o)=>colour[(o-o%3)/3*4+o%3]),seen_,w,h,3),close=meanWH(meanWH(seen_,w,h,mm(4)),w,h,mm(2.5));
  for(let k=0;k<n;k++){
   if(!(close[k]>0)||!(stand[k]||plated[k])||cut[k]<0.1)continue;
   const t=smooth01(0.2,0.45,close[k])*smooth01(0,0.4,upper[k])*(1-kept[k]/Math.max(0.01,upper[k])),g=weave(k);
   if(t>0)for(let j=0;j<3;j++)colour[k*4+j]=mix1(colour[k*4+j],S[k*4+j]*g,t);
  }
 }
 const neck=new Uint8Array(n*4),contact=below?new Uint8Array(n*4):null;
 const ground=spread(cut,open.map((v,k)=>v||(stand[k]?0:0.5)),w,h,1),matte=new Uint8Array(n*4),back=new Uint8Array(n*4);
 // Behind the hair there is the head, and beside what can be seen a little more of the
 // same. Further in nothing is ever uncovered.
 const shown=meanWH(meanWH(cut.map((v,k)=>stand[k]?0:v),w,h,mm(5)),w,h,mm(4)),inside_=meanWH(cut.map((v,k)=>stand[k]?0:v),w,h,mm(2.2)),head_=skull?meanWH(skull,w,h,mm(0.5)).map((v,k)=>stand[k]?v:0):null;
 for(let k=0;k<n;k++){
  if(contact&&alpha[k]>0)jawHairPixel(contact,k*4,px,F,B,alpha[k]);
  // Around the hair only what is darker than bare skin is a trace of it.
  let swap=smooth01(0,0.3,edging[k]);
  if(unseen[k])swap=0; // hair may go on there, the model has not looked
  if(!stand[k]&&(swap||veiled[k]||plated[k])){const own=lin[k*3]+lin[k*3+1]+lin[k*3+2],bare=colour[k*4]+colour[k*4+1]+colour[k*4+2];const share=own/Math.max(bare,1e-6);if(veiled[k])swap=Math.max(swap,fill[k]);if(plated[k])swap=Math.max(swap,smooth01(0,0.08,plated[k]));swap*=smooth01(1.01,0.97,share)}
  swap=Math.max(swap,paled[k]);
  // The plate already includes the transition. Filtering it with the raw
  // photo a second time leaves individual dark pixels along the hairline.
  if(skull&&Y[k]< -8&&!unseen[k]&&(skull[k]||earAt(k)>0&&plated[k]>0.01)){
   if(stand[k]||plated[k]>0.01)swap=1;
  }
  matte[k*4]=Math.round(255*alpha[k]);matte[k*4+1]=Math.round(255*swap);
  matte[k*4+2]=Math.round(255*fade[k]);matte[k*4+3]=Math.round(255*(alpha[k]>0?tint[k]:paled[k]));
  // Behind the outer rim there is nothing; its colour holds that of the hair.
  const bare=smooth01(0.5,0.25,Math.max(ground[k*2],head_?head_[k]:0))*(alpha[k]>0?1:0);
  for(let j=0;j<3;j++)back[k*4+j]=toByte(mix1(colour[k*4+j],inner[k*4+j],bare));
  // What is seen between the strands is there, whatever lies around it. Along the
  // outline there is nothing behind the hair: it would show when the hair swings.
  back[k*4+3]=Math.round(255*Math.max((head_?Math.max(head_[k],ground[k*2]*smooth01(0.002,0.06,shown[k])):ground[k*2])*(stand[k]?Math.max(smooth01(ppm*2.5,ppm*7,deep[k]),smooth01(0.3,0.5,inside_[k])):1),(stand[k]?0.8:1)*cut[k]*smooth01(0.7,0.2,alpha[k])*(1-fade[k])));
  if(skull&&earAt(k)>0&&cut[k]>0.5&&near[k]>0){
   const e=earAt(k)*smooth01(0.55,0.94,solid[k])*Math.max(skull[k],smooth01(0.17,0.5,inside_[k]));
   back[k*4+3]=Math.max(back[k*4+3],Math.round(255*e*cut[k]));
   matte[k*4+2]=Math.round(matte[k*4+2]*(1-e));
  }
  if(contact&&(swap>0||contact[k*4+3]))jawShadePixel(contact,k*4,px,back,matte[k*4+1]/255);
  for(let j=0;j<3;j++)neck[k*4+j]=toByte((under||colour)[k*4+j]);
  neck[k*4+3]=Math.round(255*Math.sqrt(Math.min(1,0.3*inner[k*4]+0.59*inner[k*4+1]+0.11*inner[k*4+2])));
 }
 if(contact)closeShade(contact,far,w,h,mm(1.4),5);
 {
  const even=meanWH(Float32Array.from({length:n},(_,k)=>back[k*4+3]),w,h,mm(0.7));
  for(let k=0;k<n;k++)if(stand[k]&&inside_[k]>0.6)back[k*4+3]=Math.max(back[k*4+3],Math.round(even[k]));
 }
 return {matte,back,neck,contact,w,h,tone:hue,far:below?far:null};
}
function hairMatte(...input){
 const steps=hairMatteSteps(...input);
 for(;;){const {done,value}=steps.next();if(done)return value}
}
const mix1=(a,b,t)=>a+(b-a)*t;
// The photograph taken apart is worth keeping: it takes seconds to work out and
// never changes. One gzipped file: a line of JSON, then every channel by itself as
// differences from pixel to pixel, which is what gzip can make small.
const PARTS=[['matte',4],['back',4],['neck',4],['contact',4]];
function packParts(parts,key){
 const {w,h,far,tone}=parts,n=w*h,head=new TextEncoder().encode(JSON.stringify({key,w,h,tone:[...tone],far:Boolean(far),planes:PARTS.filter(([name])=>parts[name]).map(p=>p[0])})+'\n');
 const out=new Uint8Array(head.length+n*4*PARTS.filter(([name])=>parts[name]).length+(far?2*n:0));
 out.set(head);let o=head.length;
 for(const [name,c] of PARTS){
  const v=parts[name];if(!v)continue;
  for(let j=0;j<c;j++)for(let k=0,last=0;k<n;k++){const x=v[k*c+j];out[o++]=x-last;last=x}
 }
 if(far){
  let last=0;
  for(let k=0;k<n;k++){const x=Math.max(-32768,Math.min(32767,Math.round(far[k]*64))),d=(x-last)&0xffff;out[o+k]=d&255;out[o+n+k]=d>>8;last=x}
 }
 return out;
}
// null unless it was made for exactly this key.
function unpackParts(bytes,key){
 const end=bytes.indexOf(10);
 if(end<0||end>4096)return null;
 let head;try{head=JSON.parse(new TextDecoder().decode(bytes.subarray(0,end)))}catch{return null}
 const {w,h,planes}=head;
 if(head.key!==key||!(w>0&&h>0&&w*h<=16e6)||!Array.isArray(planes)||!Array.isArray(head.tone))return null;
 const n=w*h,parts={w,h,tone:head.tone,far:null,contact:null};let o=end+1;
 if(bytes.length!==o+4*n*planes.length+(head.far?2*n:0))return null;
 for(const [name,c] of PARTS){
  if(!planes.includes(name))continue;
  const v=parts[name]=new Uint8Array(n*c);
  for(let j=0;j<c;j++)for(let k=0,last=0;k<n;k++)v[k*c+j]=last=(last+bytes[o++])&255;
 }
 if(!parts.matte||!parts.back||!parts.neck)return null;
 if(head.far){
  const far=parts.far=new Float32Array(n);let last=0;
  for(let k=0;k<n;k++){last=(last+(bytes[o+k]|bytes[o+n+k]<<8))&0xffff;far[k]=(last<<16>>16)/64}
 }
 return parts;
}
const squeeze=async(bytes,Stream)=>new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new Stream('gzip'))).arrayBuffer());
// What the parts depend on: the picture, the masks, the mesh and the way it is done.
// Any change to the code above makes the stored ones outdated by itself.
let recipe='';
// worn: the glasses that were taken off the picture, see glasses.mjs.
function partsKey(data,mapped,brush,sheeted=0,worn=''){
 const hash=(text,step=1,seed=2166136261)=>{let v=seed;for(let i=0;i<text.length;i+=step)v=Math.imul(v^text.charCodeAt(i),16777619);return v>>>0};
 recipe||=hash([hairMatteSteps,layOut,sheetTone,sheetSkin,jawHairPixel,jawShadePixel,closeShade,lowFill,joinUp,looseThreads,poresOf,skullOf,jawFillWeight,spread,meanWH,jawContour,sampleJaw,partsLimit].join()).toString(36);
 let painted=2166136261;for(let i=0;i<brush.length;i++)if(brush[i])painted=Math.imul(painted^i,16777619)^brush[i];
 let model=2166136261;for(let i=0;i<mapped.data.length;i++)model=Math.imul(model^mapped.data[i],16777619);
 const picture=data.texturePngB64||data.textureWebpB64||'',mesh=data.headMesh?.posB64||'';
 return [recipe,picture.length,hash(picture,7),mesh.length,hash(mesh,7),hash(JSON.stringify([data.points,mapped.box])+(data.hairMask?.labels||'')+(sheeted||'')+worn),model>>>0,painted>>>0].join('.');
}
// Worked out once and kept, so it may have all the pixels there are.
const partsLimit=(w,h)=>Math.min(1600,Math.sqrt(2.1e6/(w*h))*Math.max(w,h));
// The mask of the model and the loose threads found besides it.
function withThreads(found,{matte,back,w,h}){
 const {w:fw,h:fh,box:[l,t,r,m]}=found,data=found.data.slice();
 for(let y=0,k=0;y<h;y++)for(let x=0;x<w;x++,k++){
  if(matte[k*4]<250||matte[k*4+2]>60||back[k*4+3]>20)continue;
  const X=Math.floor(((x+0.5)/w-l)/(r-l)*fw),Y=Math.floor(((y+0.5)/h-t)/(m-t)*fh);
  if(X>=0&&Y>=0&&X<fw&&Y<fh)data[Y*fw+X]=1;
 }
 return {...found,data};
}
// Where the hair can swing: rows from the bottom of the photograph up, r how
// freely (carried on beyond the edge of the hair), g whether it is hair.
const SWING_N=512;
function swingField(found,{mouth,axes}){
 const N=SWING_N,out=new Uint8Array(N*N*4);
 if(!found)return out;
 const [a,b,c,d]=axes,det=a*d-b*c,{w,h,box:[l,t,r,m],data}=found,hair=new Float32Array(N*N),free=new Float32Array(N*N);
 const mm=(x,y)=>{const u=(x+0.5)/N-mouth[0],v=(y+0.5)/N-mouth[1];return [(u*d-v*c)/det,(v*a-u*b)/det]};
 const row=Math.abs(1/(N*d));// mm from one row to the next
 for(let x=0;x<N;x++){
  let below=0;
  for(let y=0;y<N;y++){
   const fx=((x+0.5)/N-l)/(r-l)*w,fy=(1-(y+0.5)/N-t)/(m-t)*h,k=y*N+x;
   if(!(fx>=0&&fy>=0&&fx<w&&fy<h&&data[Math.floor(fy)*w+Math.floor(fx)])){below=0;continue}
   hair[k]=1;below+=row;
   const [X,Y]=mm(x,y);
   // Held at the scalp, free from the ears down, resting on the chest.
   let f=smooth01(-72,95,Y)*(1-0.45*smooth01(95,170,Y));
   // A fringe is short: only its tips give.
   f=Math.max(f,0.30*smooth01(34,2,below)*smooth01(80,62,Math.abs(X))*smooth01(-25,-38,Y)*smooth01(-150,-118,Y));
   free[k]=f;
  }
 }
 // The same reach in mm for every photograph.
 const reach=Math.max(2,Math.round(5/row)),edge=boxMean(boxMean(hair,N,1),N,1);
 let mass=hair,sum=free;
 for(let i=0;i<2;i++){mass=boxMean(mass,N,reach);sum=boxMean(sum,N,reach)}
 for(let k=0;k<N*N;k++){
  // Nothing can be drawn in from past the sides of the picture, and nothing is
  // known about the hair past the part of it the model has seen.
  const u=(k%N+0.5)/N,v=1-(Math.floor(k/N)+0.5)/N,perU=Math.hypot(d,b)/Math.abs(det),low=m<0.995?(m-v)*N*row:1e3;
  const side=Math.min(Math.min(u-l,r-u)*perU,low*0.4);
  out[k*4]=mass[k]>0.0005?Math.round(255*sum[k]/mass[k]*smooth01(0.0005,0.02,mass[k])*smooth01(0,16,side)):0;
  out[k*4+1]=Math.round(255*edge[k]);out[k*4+3]=255;
 }
 return out;
}
// How much of its swing the hair keeps, 0-1, by its distance from face, ears and neck.
// Beside them it is still: whatever parts from the skin there uncovers what no photograph
// shows. The motion sets in at HAIR_STILL mm and is whole at HAIR_FREE mm.
const HAIR_STILL=9,HAIR_FREE=42;
function hairReach(found,{matte,w,h},{axes:[a,b,c,d],mouth}){
 const N=SWING_N,det=a*d-b*c,near=new Float32Array(N*N).fill(1e4),labels=found?.labels;
 for(let y=0,k=0;y<N;y++)for(let x=0;x<N;x++,k++){
  const u=(x+0.5)/N,v=(y+0.5)/N;
  if(labels){
   const [l,t,m,q]=found.box,i=Math.floor((u-l)/(m-l)*found.w),j=Math.floor((1-v-t)/(q-t)*found.h);
   if(i>=0&&j>=0&&i<found.w&&j<found.h){const part=labels[j*found.w+i];if(part>0&&part<15){near[k]=0;continue}}
  }
  // The face as it is under a fringe or a lock, and without any labels at all.
  const X=((u-mouth[0])*d-(v-mouth[1])*c)/det,Y=((v-mouth[1])*a-(u-mouth[0])*b)/det;
  const wide=Y<25?60:60-0.75*(Y-25);
  if(Y>-125&&Y<48&&Math.abs(X)<wide)near[k]=0;
 }
 // One step to the side, up and across, in mm.
 const sx=Math.hypot(d,b)/Math.abs(det)/N,sy=Math.hypot(a,c)/Math.abs(det)/N,sd=Math.hypot(sx,sy);
 const step=(k,o,l)=>{if(near[o]+l<near[k])near[k]=near[o]+l};
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){const k=y*N+x;if(x)step(k,k-1,sx);if(y){step(k,k-N,sy);if(x)step(k,k-N-1,sd);if(x<N-1)step(k,k-N+1,sd)}}
 for(let y=N-1;y>=0;y--)for(let x=N-1;x>=0;x--){const k=y*N+x;if(x<N-1)step(k,k+1,sx);if(y<N-1){step(k,k+N,sy);if(x)step(k,k+N-1,sd);if(x<N-1)step(k,k+N+1,sd)}}
 return near.map(v=>smooth01(HAIR_STILL,HAIR_FREE,v));
}
function hairDepthField(field,{far,w,h,matte},{axes:[a,b,c,d],mouth},found=null){
 // The hair pass composites front and rear coverage together. Anchor the
 // contact band to the cheek so inertia cannot uncover a strip of fake skin.
 const N=SWING_N,det=a*d-b*c;
 const skin=new Float32Array(N*N),lock=new Float32Array(N*N);
 for(let y=0,k=0;y<N;y++)for(let x=0;x<N;x++,k++){
  const u=(x+0.5)/N,v=(y+0.5)/N;
  const i=Math.floor((1-v)*h)*w+Math.floor(u*w);
  lock[k]=matte[i*4];
  const Y=((v-mouth[1])*a-(u-mouth[0])*b)/det;
  // Resample the signed distance at texel centres before quantizing.
  // Nearest-neighbour steps otherwise become notches on a rotated jaw.
  const fx=Math.max(0,u*w-0.5),fy=Math.max(0,(1-v)*h-0.5);
  const ix=Math.floor(fx),iy=Math.floor(fy),q=iy*w+ix,dx=ix+1<w?1:0,dy=iy+1<h?w:0;
  const distance=mix1(mix1(far[q],far[q+dx],fx-ix),mix1(far[q+dy],far[q+dy+dx],fx-ix),fy-iy);
  field[k*4+2]=Math.max(0,Math.min(255,Math.round(128+8*distance)));
  field[k*4+3]=Math.round(255*smooth01(-3,0.5,distance)*smooth01(-38,-15,Y));
  const X=((u-mouth[0])*d-(v-mouth[1])*c)/det;
  skin[k]=(1-matte[i*4]/255)*smooth01(80,62,Math.abs(X))*smooth01(-58,-35,Y)*(1-0.85*smooth01(25,85,Y));
 }
 const r=Math.max(1,Math.round(N*Math.hypot(a,b)*9));
 const contact=boxMean(boxMean(skin,N,r),N,r);
 // In separated mode the green channel is free. Follow a lock up and
 // down the photo to distinguish continuous hair from a spot of shade
 // at the jaw. Keep the horizontal footprint narrow to retain strands.
 const ry=Math.max(1,Math.round(N*Math.hypot(c,d)*8));
 const support=boxMean(boxMean(lock,N,1,ry),N,0,ry);
 for(let k=0;k<N*N;k++)field[4*k+1]=Math.round(support[k]);
 // Beside a brow or an eye as well: what goes on under the hair there nobody knows.
 if(found?.labels){
  const {w:fw,h:fh,box:[l,t,m,q],labels}=found,part=new Float32Array(N*N),collar=new Float32Array(N*N),s=Math.max(1,Math.round(N*Math.hypot(a,b)*11));
  for(let y=0,k=0;y<N;y++)for(let x=0;x<N;x++,k++){
   const i=Math.floor(((x+0.5)/N-l)/(m-l)*fw),j=Math.floor((1-(y+0.5)/N-t)/(q-t)*fh);
   if(i<0||j<0||i>=fw||j>=fh)continue;
   const label=labels[j*fw+i];
   if(label>1&&label<7)part[k]=1;
   if(label===14)collar[k]=1;
   if(label===15||label===16)collar[k]=0.6;
  }
  // Hair resting against the neck or shirt moves with the contact
  // edge. Ease back into free motion across the width of the lock.
  const by=boxMean(boxMean(part,N,s),N,s),rest=boxMean(boxMean(collar,N,s),N,s);
  for(let k=0;k<N*N;k++)contact[k]=Math.max(contact[k],0.3*smooth01(0,0.16,by[k]),rest[k]);
 }
 const away=hairReach(found,{matte,w,h},{axes:[a,b,c,d],mouth});
 for(let k=0;k<N*N;k++)field[4*k]=Math.round(field[4*k]*away[k]*(1-0.98*smooth01(0.01,0.34,contact[k])));
}
// Head movement in, position of the hair out. The tips trail behind the head on
// a soft, lightly damped spring; the middle follows sooner. Millimetres, y down.
function hairSwing(){
 const ends=[{w:9.5,z:0.34,x:0,y:0,vx:0,vy:0},{w:6.4,z:0.25,x:0,y:0,vx:0,vy:0}];
 let last=null,root=null;
 const soft=(v,most)=>most*Math.tanh(v/most);
 return (now,yaw,pitch,roll)=>{
  // Where the roots go when the head turns, and how gravity pulls when it tilts.
  const x=58*Math.sin(yaw)-95*Math.sin(roll),y=30*Math.sin(pitch),sag=-16*Math.sin(roll);
  const gap=last===null?1e9:(now-last)/1000;
  last=now;
  if(!(gap>=0&&gap<0.5)){for(const e of ends){e.x=x;e.y=y;e.vx=e.vy=0}root=[x,y]}
  else if(gap>0){
   const n=Math.max(1,Math.ceil(gap*240)),dt=gap/n,from=root;
   for(let i=1;i<=n;i++){
    const gx=from[0]+(x-from[0])*i/n,gy=from[1]+(y-from[1])*i/n;
    for(const e of ends){
     e.vx+=(e.w*e.w*(gx-e.x)-2*e.z*e.w*e.vx)*dt;e.vy+=(e.w*e.w*(gy-e.y)-2*e.z*e.w*e.vy)*dt;
     e.x+=e.vx*dt;e.y+=e.vy*dt;
    }
   }
   root=[x,y];
  }
  return ends.flatMap(e=>[soft((e.x-x)*0.42+sag,6),soft((e.y-y)*0.25,2)]);
 };
}
// The picture ends where the hair did in the photograph. A narrow rim around it
// leaves room for hair that swings outwards.
function rimOf(pos,uv,tri,map,width=7){
 const edges=new Map(),n=pos.length/3;
 for(let i=0;i<tri.length;i+=3)for(let k=0;k<3;k++){
  const a=tri[i+k],b=tri[i+(k+1)%3],key=Math.min(a,b)*n+Math.max(a,b);
  if(edges.has(key))edges.set(key,null);else edges.set(key,[a,b,tri[i+(k+2)%3]]);
 }
 const out=new Map(),open=[...edges.values()].filter(Boolean);
 for(const [a,b,c] of open){
  let x=pos[b*3+1]-pos[a*3+1],y=pos[a*3]-pos[b*3];const l=Math.hypot(x,y);
  if(l<1e-6)continue;
  if(x*(pos[c*3]-pos[a*3])+y*(pos[c*3+1]-pos[a*3+1])>0){x=-x;y=-y}
  for(const v of [a,b]){const o=out.get(v)||[0,0];o[0]+=x/l;o[1]+=y/l;out.set(v,o)}
 }
 const det=map[0][0]*map[1][1]-map[0][1]*map[1][0],id=new Map(),added=[],index=[];
 const taken=(x,y)=>{
  for(let i=0;i<tri.length;i+=3){
   const a=tri[i]*3,b=tri[i+1]*3,c=tri[i+2]*3;
   if(Math.min(pos[a],pos[b],pos[c])>x||Math.max(pos[a],pos[b],pos[c])<x||Math.min(pos[a+1],pos[b+1],pos[c+1])>y||Math.max(pos[a+1],pos[b+1],pos[c+1])<y)continue;
   const s=(p,q)=>(pos[q]-pos[p])*(y-pos[p+1])-(pos[q+1]-pos[p+1])*(x-pos[p]),d=s(a,b),e=s(b,c),f=s(c,a);
   if(d>0&&e>0&&f>0||d<0&&e<0&&f<0)return true;
  }
  return false;
 };
 for(const [v,[x,y]] of out){
  const l=Math.hypot(x,y);
  if(l<0.2)continue;
  // Across a narrow gap (between a loose strand and the ear) it would draw what lies
  // on the other side a second time, at the wrong depth.
  const nx=x/l*width,ny=y/l*width,far=[1,0.5].find(f=>[f,f/2].every(g=>!taken(pos[v*3]+nx*g,pos[v*3+1]+ny*g)));
  if(!far)continue;
  const dx=nx*far,dy=ny*far,u=uv[v*2]+(dx*map[1][1]-dy*map[0][1])/det,w=uv[v*2+1]+(dy*map[0][0]-dx*map[1][0])/det;
  // Nothing was photographed past the edge of the picture.
  if(u<0.002||w<0.002||u>0.998||w>0.998)continue;
  id.set(v,n+added.length);added.push({from:v,x:pos[v*3]+dx,y:pos[v*3+1]+dy,u,w});
 }
 for(const [a,b] of open){
  const p=id.get(a),q=id.get(b);
  if(p!==undefined&&q!==undefined)index.push(b,a,p,b,p,q);
 }
 return {added,index};
}
function addRim(T,geo,map){
 const {position,uv,aPose,aAlpha}=geo.attributes,old=geo.index.array,{added,index}=rimOf(position.array,uv.array,old,map);
 if(!index.length)return;
 const grow=(attribute,size,of)=>{
  const from=attribute.array,to=new Float32Array(from.length+added.length*size);
  to.set(from);added.forEach((v,i)=>to.set(of(v,from),from.length+i*size));
  return new T.BufferAttribute(to,size);
 };
 geo.setAttribute('position',grow(position,3,(v,f)=>[v.x,v.y,f[v.from*3+2]]));
 geo.setAttribute('uv',grow(uv,2,v=>[v.u,v.w]));
 geo.setAttribute('aPose',grow(aPose,2,(v,f)=>[f[v.from*2],f[v.from*2+1]]));
 if(aAlpha)geo.setAttribute('aAlpha',grow(aAlpha,1,()=>[0]));
 const all=new Uint32Array(old.length+index.length);all.set(old);all.set(index,old.length);
 geo.setIndex(new T.BufferAttribute(all,1));
}
function hairLayer(T,field,value){
 const n=field?HAIR_N:1,data=new Uint8Array(n*n*4),texture=new T.DataTexture(data,n,n,T.RGBAFormat);
 texture.colorSpace=T.SRGBColorSpace;texture.minFilter=texture.magFilter=T.LinearFilter;texture.needsUpdate=true;
 const layer={texture,ready:Boolean(field),auto:field?.auto,cover:field?.auto,
  // light: only the outline, while the brush is moving.
  // The automatic part was found anew; the caller sets the painting afterwards.
  renew(next){if(field&&next){field=next;layer.auto=next.auto}},
  set(mask,light=false){
   if(!field)return;
   layer.cover=hairCover(field.auto,mask);
   if(!light){const plate=hairPlate(field.rgba,layer.cover);for(let k=0;k<data.length;k+=4){data[k]=plate[k];data[k+1]=plate[k+1];data[k+2]=plate[k+2]}}
   for(let k=0;k<layer.cover.length;k++)data[k*4+3]=Math.round(255*layer.cover[k]);
   texture.needsUpdate=true;
  }};
 layer.set(decodeHairMask(value?.mask));
 return layer;
}

// Everything both renderers (desktop and PWA) need for the separated jaw.
function buildJawLayer(T,img,features,{pos,normal,neck,tri,bPos,bUv,uv,data={},maxTextureSize,surfacePixels,skinSheet=null,eyeTex=null,worn=''}){
 const texture=(data,w,h)=>{
  const half=new Uint16Array(data.length);
  for(let i=0;i<data.length;i++)half[i]=T.DataUtils.toHalfFloat(data[i]);
  const t=new T.DataTexture(half,w,h,T.RGBAFormat,T.HalfFloatType);
  t.minFilter=t.magFilter=T.LinearFilter;t.needsUpdate=true;
  return t;
 };
 let pixels=null,surfaceTex=null,hairData=null,seam=new Float32Array(SEAM_N);
 let jaw=null,bare=[null,null],neckLight=null,drawn=null,outline=null,skin=null,shadow=null,span=[-40,40],room=12,slack=null,centre=[0,0],map=null,chinY=null;
 if(features&&typeof document!=='undefined'){
  map=fitUvToHead(bUv,bPos);
  const pick=photoReader(img,map,(px,w,h)=>{pixels={px,w,h}});
  if(pick){
   centre=map.map(m=>m[0]*features.mouth[0]+m[1]*features.mouth[1]+m[2]);
   // The landmark itself, in head-space mm below the mouth.
   const tip=features.chinUv?map.map(m=>m[0]*features.chinUv[0]+m[1]*features.chinUv[1]+m[2]):null;
   const chinR=tip?Math.hypot(tip[0]-centre[0],tip[1]-centre[1]):0;
   const lum=(x,y)=>{const c=pick(x,y);return 0.3*c[0]+0.59*c[1]+0.11*c[2]};
   const parsed=decodeHairMap(data.hairMask);
   const jawLabel=parsed?.labels?hairReader({...parsed,data:parsed.labels},map):null;
   const line=clampOutline(data.face?.outline)?.jaw;
   if(line){
    drawn=outlineRadius(outlineCurve(line.map(p=>onPlane(map,p))),centre,Float32Array.from({length:JAW_N},(_,i)=>JAW_SPAN*(2*i/(JAW_N-1)-1)));
    // It has to pass below the mouth.
    if(!(drawn[(JAW_N-1)/2]>15))drawn=null;
   }
   jaw=jawContour(lum,centre,pos,normal,neck,drawn?drawn[(JAW_N-1)/2]:chinR,pick,jawLabel,drawn);
   chinY=centre[1]-jaw.chinR;
   if(!HAIR_LAYERS){
    const {px,w,h}=pixels,[[a,b,c],[d,e,f]]=map,det=a*e-b*d;
    const solid=(X,Y)=>{
     const x=Math.floor(((X-c)*e-(Y-f)*b)/det*w),y=Math.floor((1-((Y-f)*a-(X-c)*d)/det)*h);
     return x>=0&&y>=0&&x<w&&y<h&&px[(y*w+x)*4+3]>110;
    };
    bare=bareNeck(solid,jaw,centre,jawLabel,lum);
    jaw=freeJaw(jaw,bare,solid,centre,Boolean(drawn));
   }
   repairNeckWeight(pos,neck,chinY);
   if(uv)fitJawMesh(pos,normal,neck,uv,map,jaw,centre,Boolean(drawn));
   outline={...outlinePoints({pos,neck,map,features,jaw,centre}),...clampOutline(data.face?.outline)};
   skin=faceTone(pick,jaw,centre);
   if(jaw){span=neckSpan(lum,jaw,centre);room=neckRoom(lum,jaw,centre);slack=collarSlack(pick,jaw,centre)}
   if(jaw)neckLight=neckTones(pick,jawLabel,jaw,centre,bare,room);
   if(jaw)shadow=neckShadow((x,y)=>pick(x,y).map(v=>Math.pow(v,2.2)),jaw,centre);
  }
 }
 const lut=new Float32Array(JAW_N*4),relief=new Float32Array(RELIEF_N*RELIEF_N*4);
 if(jaw){
  const {px,w,h}=pixels;
  const size=surfaceLimit(img.width,img.height,maxTextureSize,surfacePixels);
  const makeSurface=(rgba,width,height)=>{
   surfaceTex=new T.DataTexture(portraitSurface(rgba,width,height,features),width,height,T.RGBAFormat);
  };
  if(size===Math.max(w,h))makeSurface(px,w,h);
  else if(!photoReader(img,map,makeSurface,size))makeSurface(px,w,h);
  surfaceTex.generateMipmaps=true;
  surfaceTex.minFilter=T.LinearMipmapLinearFilter;
  surfaceTex.magFilter=T.LinearFilter;
  surfaceTex.needsUpdate=true;
  hairData=hairField(px,w,h,features,jaw,centre,map,jaw.skin,decodeHairMap(data.hairMask));
  seam=seamLine(px,w,h,features,lipCurve(img,features));
  const travel=jawTravel(jaw,slack);
  for(let i=0;i<JAW_N;i++){lut[i*4]=jaw.radius[i];lut[i*4+1]=jaw.win[i];lut[i*4+2]=slack[i];lut[i*4+3]=travel[i]}
  const f=reliefField(pos,normal,neck,tri);
  for(let i=0;i<RELIEF_N*RELIEF_N;i++)for(let j=0;j<3;j++)relief[i*4+j]=f[i*3+j];
 }
 const jawTex=texture(lut,JAW_N,1),reliefTex=texture(relief,RELIEF_N,RELIEF_N),
  lidTex=texture(lidField({pos,tri,map,features,delta:map&&data.headMesh?.deltasB64?floats(data.headMesh.deltasB64).subarray(pos.length*2,pos.length*3):null}),LID_COLS,LID_ROWS*2),shadowTex=texture(jawShadowAtlas(shadow),JAW_N,2*SHADOW_ROWS);
 // Fits without a known camera get a mild portrait lens.
 const seen=photoCamera(data,map,pos,features),lens=seen.d<1e5?seen:{d:800,x:0,y:0,z:40};
 const pivot=Array.isArray(data.headPivot)&&data.headPivot.length>=3&&data.headPivot.every(Number.isFinite)?data.headPivot:[0,-18,-25];
 const hair=hairLayer(T,hairData,data.hair);
 const swingTex=new T.DataTexture(features?new Uint8Array(SWING_N*SWING_N*4):new Uint8Array(4),features?SWING_N:1,features?SWING_N:1,T.RGBAFormat);
 swingTex.minFilter=swingTex.magFilter=T.LinearFilter;swingTex.needsUpdate=true;
 const rim=jaw&&uv&&tri&&map?headRim(uv,tri,neck,map,jaw,centre,(known=>known?.labels?hairReader({...known,data:known.labels},map):null)(decodeHairMap(data.hairMask))):null;
 const rimTex=new T.DataTexture(rim?rim.data:new Uint8Array(1),rim?RIM.n:1,rim?RIM.n:1,T.RedFormat);
 rimTex.unpackAlignment=1;rimTex.minFilter=rimTex.magFilter=T.LinearFilter;rimTex.needsUpdate=true;
 const layerTex=srgb=>{const t=new T.DataTexture(new Uint8Array(4),1,1,T.RGBAFormat);if(srgb)t.colorSpace=T.SRGBColorSpace;t.minFilter=t.magFilter=T.LinearFilter;t.needsUpdate=true;return t};
 const matteTex={value:layerTex(false)},backTex={value:layerTex(true)},underTex={value:layerTex(true)},contactTex={value:layerTex(false)},matteOn={value:0},hairTone={value:new T.Vector3(1,1,1)};
 let mapped=HAIR_LAYERS&&features&&jaw?decodeHairMap(data.hairMask):null,brush=decodeHairMask(data.hair?.mask),later=0;
 // Takes the hair off the photograph with what the model found and what was painted.
 // It takes seconds, so the page gets a breath between the steps: onStep hears how
 // far it is, 0 to 1. A newer run or the end of the avatar calls it off.
 let run=0;
 const breath=()=>new Promise(go=>{
  let gone=false;const on=()=>{if(!gone){gone=true;setTimeout(go,0)}};
  requestAnimationFrame(on);setTimeout(on,60); // frames stand still in a hidden window
 });
 // stored: the file that hair.pack() gave earlier, or a promise of it.
 let work=null,latest=null;
 const takeApart=(onStep,stored)=>work=partWith(onStep,stored);
 const partWith=async(onStep,stored)=>{
  if(!mapped)return;
  const mine=++run;let seen=null,sheet=null;
  latest=null;
  try{sheet=await skinSheet}catch{}
  if(run!==mine)return;
  const key=partsKey(data,mapped,brush,sheet?.count,worn);
  if(stored&&typeof DecompressionStream!=='undefined'){
   let parts=null;
   try{const file=await stored;if(file)parts=unpackParts(await squeeze(file,DecompressionStream),key)}catch{}
   if(run!==mine)return;
   if(parts){usePart(parts);latest={parts,key,stored:true};return}
  }
  const {x,y,ppm,stride:N}=HAIR_MASK,any=brush.some(Boolean),painted=any?(X,Y)=>{const i=Math.floor((X-x)*ppm),j=Math.floor((Y-y)*ppm);return i<0||j<0||i>=N||j>=N?0:brush[j*N+i]/32}:null;
  photoReader(img,map,(px,w,h)=>{seen={px,w,h}},partsLimit(img.width,img.height));
  if(!seen)return;
  const {px,w,h}=seen,light=uv&&tri&&normal?new Float32Array(w*h):null;
  const steps=hairMatteSteps(px,w,h,features,mapped,painted,(X,Y)=>{
    const u=features.mouth[0]+X*features.axes[0]+Y*features.axes[2],v=features.mouth[1]+X*features.axes[1]+Y*features.axes[3];
    const {d}=sampleJaw(jaw,centre,map[0][0]*u+map[0][1]*v+map[0][2],map[1][0]*u+map[1][1]*v+map[1][2]);
    return d;
  },uv&&tri?skullOf(uv,tri,neck,w,h,light?{pos,normal,light}:null):null,light,uv&&tri&&sheet?layOut(sheet,uv,tri,pos,w,h):null);
  let parts,since=0;
  for(;;){
   const {done,value}=steps.next();
   if(done){parts=value;break}
   if(performance.now()-since<70)continue;
   onStep?.(value);await breath();since=performance.now();
   if(run!==mine)return;
  }
  usePart(parts);latest={parts,key,stored:false};
 };
 const uBehindHair={value:new T.Vector2(0,0)};
 let geometry=null,material=null,hairMaterial=null,hairGeometry=null,rearLayer=null,strands=null,column3d=null,column=null,curtain=null,throatMesh=null,coreMesh=null;
 const coreTex={value:layerTex(true)};
 const clothTex={value:layerTex(false)},rearTex={value:layerTex(false)};
 const sideHair={value:new T.Vector2()},longHair={value:new T.Vector2()},rearHair={value:new T.Vector2()};
 const wispLines={value:new Float32Array(WISP_LIMIT*4)},wispTones={value:new Float32Array(WISP_LIMIT*4)},wispCount={value:0};
 let hasCore=false;
 const usePart=parts=>{
  const gaps=strandGaps(pixels,parts,map,chinY);
  wispCount.value=gaps.length;
  gaps.forEach(({line,tone},i)=>{wispLines.value.set(line,i*4);wispTones.value.set(tone,i*4)});
  if(eyeTex&&features){
   templeMasks(eyeTex.image.data,features,parts);
   eyeTex.needsUpdate=true;
  }
  const {w,h}=parts;
  for(const [slot,pixels] of [[matteTex,parts.matte],[backTex,parts.back],[underTex,parts.neck],[contactTex,parts.contact]]){
   const t=new T.DataTexture(pixels,w,h,T.RGBAFormat);t.colorSpace=slot.value.colorSpace;t.minFilter=t.magFilter=T.LinearFilter;t.needsUpdate=true;
   slot.value.dispose();slot.value=t;
  }
  const core=hairCore(pixels,parts,map);
  if(core){
   const t=new T.DataTexture(core.data,core.w,core.h,T.RGBAFormat);
   t.colorSpace=T.SRGBColorSpace;t.minFilter=t.magFilter=T.LinearFilter;t.needsUpdate=true;
   // Rows from the top, as in the photograph.
   coreTex.value.dispose();coreTex.value=t;
  }
  hasCore=Boolean(core);if(coreMesh)coreMesh.visible=hasCore;
  const lengths=rearHairRows(parts,map,chinY,neckWidth(mapped,map,chinY,neckJoint(data)[0]));
  sideHair.value.set(...lengths.short);longHair.value.set(...lengths.long);
  // Only hair tied at the back hangs behind the neck. All other hair is one sheet in
  // front, and beside the face it turns with the face: taken behind the jaw it would
  // uncover skin no photograph shows.
  rearHair.value.set(...lengths.rear.map((v,k)=>v*(1-lengths.long[k])));
  rearTex.value.dispose();rearTex.value=texture(lengths.rows,2,HAIR_ROWS);
  if(rearLayer)rearLayer.visible=rearHair.value.lengthSq()>0;
  if(curtain)curtain.visible=longHair.value.lengthSq()+sideHair.value.lengthSq()>0;
  const field=swingTex.image.data;
  // Rebuild the unattenuated motion after every brush edit.
  field.set(swingField(withThreads(mapped,parts),features));
  hairDepthField(field,parts,features,mapped);
  swingTex.needsUpdate=true;
  hairTone.value.set(...parts.tone);matteOn.value=1;column?.();
 };
 const paint=hair.set;
 hair.set=(mask,light=false)=>{
  paint(mask,light);
  if(light||!mapped)return;
  brush=mask.slice();clearTimeout(later);later=setTimeout(()=>takeApart(),250);
 };
 const swing=hairSwing(),swingNow={value:new T.Vector4()},air={value:new T.Vector3()};
 // Hair that swings in one photograph. wide: all hair there is and what was painted, on
 // WIDE_MASK, worked out when it is first needed.
 const swayTex=layerTex(false),besideTex=layerTex(false),swayOn={value:0};
 let wideAuto=null,solid=null,parsed=decodeHairMap(data.hairMask);
 hair.wide=paint=>{
  if(!features||!jaw)return emptyWideMask();
  wideAuto||=wideHair(pixels.px,pixels.w,pixels.h,features,parsed,hairData?.auto);
  return hairCover(wideAuto,paint);
 };
 hair.sway=(paint,wide)=>{
  let field=null;
  if(!HAIR_LAYERS&&features&&jaw&&paint?.some(v=>v>0)){
   const {mouth,axes}=features,across=1/Math.hypot(axes[0],axes[1]),down=1/Math.hypot(axes[2],axes[3]);
   if(!solid){
    const {px,w,h}=pixels;solid=new Float32Array(WIDE_N*WIDE_N);
    for(let k=0;k<solid.length;k++){
     const [X,Y]=wideAt(k),x=Math.floor((mouth[0]+X*axes[0]+Y*axes[2])*w),y=Math.floor((1-mouth[1]-X*axes[1]-Y*axes[3])*h);
     if(x>=0&&y>=0&&x<w&&y<h)solid[k]=px[(y*w+x)*4+3]/255;
    }
   }
   field=swayField(paint,hair.wide(wide),solid,(X,Y)=>{
    const u=mouth[0]+X*axes[0]+Y*axes[2],v=mouth[1]+X*axes[1]+Y*axes[3];
    return Math.min(Math.min(u,1-u)*across,v*down);
   },wideSkin(features,parsed));
  }
  hair.swings=HAIR_LAYERS?hair.swings:Boolean(field);swayOn.value=field?1:0;
  if(!field)return;
  for(const [t,data] of [[swayTex,field.map],[besideTex,field.beside]]){
   if(t.image.width!==WIDE_N)t.dispose();
   t.image={data,width:WIDE_N,height:WIDE_N};t.needsUpdate=true;
  }
 };
 // Call it before the avatar is shown; without it the hair stays on the skin.
 hair.part=takeApart;
 // The result as a file for hair.part() to take up next time. null if there is none
 // or if it came from such a file. Waits for the work in hand.
 hair.pack=async()=>{
  for(let busy;busy!==work;){busy=work;await busy}
  if(!latest||latest.stored||typeof CompressionStream==='undefined')return null;
  const {parts,key}=latest;
  return squeeze(packParts(parts,key),CompressionStream);
 };
 hair.swings=Boolean(HAIR_LAYERS&&features&&jaw&&decodeHairMap(data.hairMask));
 if(data.hair?.sway)hair.sway(decodeWideMask(data.hair.sway),widePaint(data.hair));
 // Once a frame, after the head has its pose. calm: no stir while working on it.
 hair.move=(now,pose,calm=false)=>{
  const m=pose.elements,power=hair.swings?2*hairPower(data.hair):0,at=swing(now,Math.asin(Math.max(-1,Math.min(1,-m[2]))),Math.atan2(m[5],m[8]),Math.atan2(m[1],m[0]));
  // What was painted by hand is meant to be seen moving, up to what can be uncovered.
  const most=(v,to)=>HAIR_LAYERS?v*power:to*Math.tanh(2.5*v*power/to);
  swingNow.value.set(most(at[0],10),most(at[1],3),most(at[2],10),most(at[3],3));
  air.value.set(calm?0:0.34*power,now*0.00121%(2*Math.PI),now*0.00187%(2*Math.PI));
 };
 // Takes the mask of the face parsing model into use without building the avatar again.
 hair.find=value=>{
  const found=decodeHairMap(value);
  if(!found||!jaw)return false;
  if(HAIR_LAYERS){hair.swings=true;mapped=found;clearTimeout(later);later=setTimeout(()=>takeApart(),0)}
  photoReader(img,map,(px,w,h)=>hair.renew(hairField(px,w,h,features,jaw,centre,map,jaw.skin,found)));
  parsed=found;wideAuto=null;regions=null;
  return true;
 };
 const box=features?hairBox(features):[[0,0,-1],[0,0,-1]],wideBox=features?hairBox(features,WIDE_MASK):[[0,0,-1],[0,0,-1]];
 let regions=null;
 const pinned=[];
 const motion={
  regions(){return regions??=motionRegions(features,map,parsed,jaw,centre,pixels)},
  set(mask){
   if(!pinned.length)return;
   const field=mask?.some(Boolean)?motionWeights(mask,this.regions()):null;
   const [[a,b,c],[d,e,f]]=wideBox;
   for(const g of pinned){
    const {uv,aPin}=g.attributes;
    for(let i=0;i<aPin.count;i++){
     const u=uv.getX(i),v=uv.getY(i);
     const x=Math.floor((a*u+b*v+c)*WIDE_N),y=Math.floor((d*u+e*v+f)*WIDE_N);
     const index=y*WIDE_N+x;
     if(field&&x>=0&&x<WIDE_N&&y>=0&&y<WIDE_N)aPin.setXY(i,field.small[index],field.large[index]);
     else aPin.setXY(i,0,0);
    }
    aPin.needsUpdate=true;
   }
  }
 };
 const frame=formFrame(features,map,pos,chinY,neck);
 // Up to the lobe of the ear the neck stands in plain sight once the jaw has turned away.
 const bareSide=i=>{const b=bare[i],lobe=rim?.lobe?.[i];return b?[b.x,b.ear,b.y,Math.max(b.y+8,Math.min(b.y+42,Number.isFinite(lobe)&&lobe?lobe:b.y+22))]:[0,0,0,0]};
 const uniforms={
  uSideHair:sideHair,uLongHair:longHair,uRearHair:rearHair,
  uRimTex:{value:rimTex},uRimOn:{value:rim?1:0},uLobe:{value:new T.Vector4(...(rim?.lobe||[0,0]),chinY||0,0)},
  uSeam:{value:seam},uNeckShape:{value:new T.Vector4(0,0,0,0)},
  uMatteTex:matteTex,uBackTex:backTex,uUnderTex:underTex,uHairTone:hairTone,uMatteOn:matteOn,
  uSwingTex:{value:swingTex},uSwing:swingNow,uAir:air,uMmToUv:{value:new T.Matrix2().fromArray(features?.axes||[0,0,0,0])},
  uHairTex:{value:hair.texture},uHairX:{value:new T.Vector3(...box[0])},uHairY:{value:new T.Vector3(...box[1])},
  uSwayTex:{value:swayTex},uBesideTex:{value:besideTex},uSwayOn:swayOn,uSwayX:{value:new T.Vector3(...wideBox[0])},uSwayY:{value:new T.Vector3(...wideBox[1])},
  uSurfaceTex:{value:surfaceTex},uJawTex:{value:jawTex},uReliefTex:{value:reliefTex},uLidTex:{value:lidTex},
  uHeadX:{value:new T.Vector3(...(map?.[0]||[1,0,0]))},
  uHeadY:{value:new T.Vector3(...(map?.[1]||[0,1,0]))},
  uJawC:{value:new T.Vector2(...centre)},
  uJawOn:{value:jaw?1:0},
  uGlossView:{value:0},uMeshNeck:{value:0},uLash3D:{value:0},
  uLens:{value:new T.Vector4(lens.d,lens.x,lens.y,lens.z)},
  uLensPivot:{value:new T.Vector3(...trueShape(pivot,lens))},
  uWideJaw:{value:new T.Vector2(0,0)},
  uBareL:{value:new T.Vector4(...bareSide(0))},uBareR:{value:new T.Vector4(...bareSide(1))},
  uFormA:{value:new T.Vector4(0,0,0,0)},uFormB:{value:new T.Vector4(0,0,0,0)},uFormC:{value:new T.Vector4(0,0,0,0)},
  uThroatForm:{value:new T.Vector4(0,0,0,0)},
  uFormPlace:{value:new T.Vector4(...(frame?.place||[0,0,1,0]))},uFormRows:{value:new T.Vector3(...(frame?.rows||[-38,-66,-105]))},
  uSkinLum:{value:Math.pow(jaw?.skin||0.7,2.2)}
 };
 // Where the picture ends below, and the joints of the shoulders in it.
 let foot=Infinity,shoulders=null;
 for(let i=1;i<bPos.length;i+=3)foot=Math.min(foot,bPos[i]);
 if(jaw&&pixels&&map){
  const {px,w,h}=pixels,[[a,b,c],[d,e,f]]=map,det=a*e-b*d;
  shoulders=shoulderJoints((X,Y)=>{
   const u=((X-c)*e-(Y-f)*b)/det,v=((Y-f)*a-(X-c)*d)/det,x=Math.floor(u*w),y=Math.floor((1-v)*h);
   return x>=0&&y>=0&&x<w&&y<h&&px[(y*w+x)*4+3]>140;
  },centre[0],chinY,foot);
 }
 // Teeth and tongue come along when the whole face is made deeper.
 const MOUTH_Z=60;let mouthLift=0;
 const setForm=value=>{
  const f=frame?clampForm(value):null,v=k=>(f?.[k]||0)*FORM[k],whole=wholeGain(f,frame);
  uniforms.uFormA.value.set(v('eye'),v('bridge'),v('nose'),v('lips'));uniforms.uFormB.value.set(v('brow'),v('cheek'),v('chin'),v('jaw'));
  uniforms.uFormC.value.set(v('ear'),v('neck'),f||whole?1:0,whole);
  uniforms.uThroatForm.value.set(v('throatDepth'),v('throatHeight'),...(frame?.throat||[0,0]));
  mouthLift=wholeDepth(whole,MOUTH_Z);
  // The shadow of the chin falls from where the chin is.
  for(const m of [material,column3d?.material])if(m?.uniforms.uJawZ)m.uniforms.uJawZ.value=jaw.chinZ+v('chin')+wholeDepth(whole,jaw.chinZ);
  return f;
 };
 setForm(data.face?.form);
 return {
  uniforms,jaw,skin,centre,chinY,map,hair,motion,foot,shoulders,outline,
  get mouthLift(){return mouthLift},
  // Depth set by hand. Returns the photo-plane mesh with it, for the views of the mesh.
  form(value){
   const f=setForm(value),out=Float32Array.from(pos);
   if(frame)for(let i=0;i<out.length;i+=3){
    const x=pos[i],y=pos[i+1],z=pos[i+2];
    out[i+2]+=formDepth(f,frame,x,y,z,1-(neck?.[i/3]||0));
    if(f?.throatHeight)out[i+1]+=f.throatHeight*FORM.throatHeight*throatWeight(frame,x,y,z);
   }
   return out;
  },
  // Inspect the face, all hair, either hair layer separately, or
  // 'gloss' the gloss map of the skin. Anything else shows the whole portrait.
  // others: the materials of head and backdrop. false if there is no hair layer.
  view(mode,others=[]){
   uniforms.uGlossView.value=mode==='gloss'?1:0;uniforms.uLobe.value.w=mode==='face'?1:0;
   const hairOnly=mode==='hair'||mode==='hairFront'||mode==='hairRear';
   for(const m of others)if(m)m.visible=!hairOnly;
   if(material)material.visible=!hairOnly&&mode!=='gloss';
   if(column3d)throatMesh.material.visible=column3d.material.visible=!hairOnly&&mode!=='gloss';
   const behind=mode!=='face'&&mode!=='hairFront'&&mode!=='gloss';
   for(const layer of [coreMesh,curtain,rearLayer])if(layer)layer.material.visible=behind;
   if(strands)strands.material.visible=!hairOnly&&mode!=='gloss';
   if(hairMaterial)hairMaterial.visible=mode!=='face'&&mode!=='hairRear'&&mode!=='gloss';
   const rear=coreMesh&&hasCore||curtain&&(longHair.value.lengthSq()||sideHair.value.lengthSq()||rearHair.value.lengthSq());
   return Boolean(hairMaterial&&matteOn.value&&(mode!=='hairRear'||rear));
  },
  // The photograph laid over the whole mesh, for looking at it from all sides.
  paint(){
   if(!pixels||!features||!uv)return null;
   const at=k=>{const u=features.eyes[k],v=features.eyes[k+1];return map[1][0]*u+map[1][1]*v+map[1][2]},eyes=(at(0)+at(2))/2,parts=matteOn.value?latest?.parts:null;
   let ear=-10,wide=0;for(let i=0;i<pos.length;i+=3)if(Math.abs(pos[i+1]-eyes+12)<14&&Math.abs(pos[i])>wide){wide=Math.abs(pos[i]);ear=pos[i+2]}
   const read=(data,w,h,u,v)=>{
    const X=Math.max(0,Math.min(w-1.001,u*w-0.5)),Y=Math.max(0,Math.min(h-1.001,(1-v)*h-0.5)),x=Math.floor(X),y=Math.floor(Y),a=X-x,b=Y-y,o=[0,0,0,0];
    for(const [i,j,g] of [[0,0,(1-a)*(1-b)],[1,0,a*(1-b)],[0,1,(1-a)*b],[1,1,a*b]])for(let e=0;e<4;e++)o[e]+=g*data[((y+j)*w+x+i)*4+e];
    return o;
   };
   return headPaint({pos,uv,normal,tri,brow:eyes+22,ear,wide},(u,v,scalp)=>{
    const c=read(pixels.px,pixels.w,pixels.h,u,v);let out=[c[0],c[1],c[2]],alpha=c[3]/255,strand=1;
    if(parts){strand=read(parts.matte,parts.w,parts.h,u,v)[1]/255;const m=strand*(1-scalp),b=read(parts.back,parts.w,parts.h,u,v);out=out.map((x,e)=>x+(b[e]-x)*m);alpha+=(b[3]/255-alpha)*m}
    return [...out.map(x=>(x/255)**2.2),smooth01(0.5,0.95,alpha),strand];
   });
  },
  // Pose of the fitted head for the wire view, neck and all.
  wire(pose,pos,neck){return geometry?wirePose(pose,pos,neck,geometry.attributes.position.array,geometry.attributes.aPose.array):pose},
  // Replaces the single pose with the head half and returns the neck mesh.
  split(backGeo,surface,backUniforms,projection=false){
   if(!jaw)return null;
   // Hold the face and the torso; let the hair around them settle smoothly.
   const hold=new Float32Array(bPos.length/3);
   for(let i=0;i<hold.length;i++){
    const f=Math.min(1,surface.cover[i]*1.02);
    hold[i]=Math.max(f*f,smooth01(0.06,0,surface.back[i*2+1]));
   }
   relaxPose(surface.back,backGeo.index.array,hold);
   // One photograph: the cheek turns steeply away beside the hair, and from cell to cell
   // that bends its edge into teeth. Evened out before the neck is parted from it, so
   // that the two stay together.
   if(!HAIR_LAYERS)relaxPose(surface.back,backGeo.index.array,edgeHold(bPos,jaw,centre),35);
   const pose=splitJawPose(surface.back,bPos,jaw,centre);
   if(jaw.open?.some(Boolean))carryRim(pose.head,bPos,jaw,centre);
   // The ear sits behind the cheek. Ease away from the common jaw depth
   // across the side of the face, leaving the original upright photo intact.
   if(bare.some(Boolean))for(let i=0,k=0;i<bPos.length;i+=3,k+=2){
    const dx=bPos[i]-centre[0],edge=bare[dx<0?0:1];
    if(!edge)continue;
    const y=bPos[i+1]-centre[1];
    const temple=smooth01(-12,22,y)*smooth01(115,70,y)*smooth01(34,79,Math.abs(dx));
    const cheek=smooth01(-32,-7,y)*smooth01(32,5,y)*smooth01(25,60,Math.abs(dx));
    pose.head[k]-=10*temple+6*cheek;
   }
   // A step between neck and hair would fold the lower layer over itself.
   for(let i=0;i<hold.length;i++){
    const {d,a,win}=sampleJaw(jaw,centre,bPos[i*3],bPos[i*3+1]);
    // At the buried end of the split, the image-based window can
    // jump from hair to skin within one triangle. Pin only the outer
    // surface here, allowing the hidden part to relax across the cut.
    const joined=Math.max(smooth01(0.06,0,win),smooth01(1.15,1.38,a));
    const centreHold=0.9*jaw.win[(JAW_N-1)/2]*smooth01(0.5,0.15,a)*smooth01(-6,2,d);
    // One photograph: cheek, hair and neck are joined at the ends of the cut, all the way.
    hold[i]=HAIR_LAYERS?Math.max(joined*smooth01(-6,15,d),smooth01(chinY+34,chinY+58,bPos[i*3+1]),smooth01(44,56,d),centreHold)
     :Math.max(joined,smooth01(44,56,d),centreHold);
   }
   relaxPose(pose.neck,backGeo.index.array,hold,160);
   geometry=new T.BufferGeometry();
   // Continue the same skinned surface behind the chin. Its height
   // weight fades to the chest before reaching the shirt.
   if(projection&&bare.every(Boolean)){
    const half=(bare[0].x+bare[1].x)/2;
    const depth=neckJoint(data)[2];
    uniforms.uNeckShape.value.set(half,centre[0],chinY,depth);
    const throat=fitPhotoNeck(pose.neck,bPos,centre[0],chinY,half,depth);
    geometry.setAttribute('aThroat',new T.BufferAttribute(throat,1));
   }
   surface.back.set(pose.head);
   geometry.setIndex(backGeo.index);
   geometry.setAttribute('position',backGeo.attributes.position);
   geometry.setAttribute('uv',backGeo.attributes.uv);
   geometry.setAttribute('aPose',new T.BufferAttribute(pose.neck,2));
   material=new T.ShaderMaterial({
    transparent:true,depthTest:false,depthWrite:false,side:T.DoubleSide,
    uniforms:{...backUniforms,uShadowTex:{value:shadowTex},uJawZ:{value:jaw.chinZ},uBehindZ:{value:0},uBehind:uBehindHair,uClothTex:clothTex,uNeckX:{value:new T.Vector2(...span)},uNeckRoom:{value:room},
     uNeckTones:{value:neckLight?.tones||new Float32Array(39)},uGrainDepth:{value:neckLight?.depth||0}},
    vertexShader:neckVertexShader,fragmentShader:neckFragmentShader
   });
   const mesh=new T.Mesh(geometry,material);
   mesh.renderOrder=0.5;
   coreMesh=new T.Mesh(geometry,new T.ShaderMaterial({
    transparent:true,depthTest:false,depthWrite:false,side:T.DoubleSide,
    uniforms:{...material.uniforms,uCoreTex:coreTex},vertexShader:neckVertexShader,fragmentShader:coreFragmentShader()
   }));
   coreMesh.visible=hasCore;coreMesh.renderOrder=0.1;coreMesh.frustumCulled=false;mesh.add(coreMesh);
   if(features)addRim(T,backGeo,map);
   // The neck itself, if the parts of the picture are known.
   const maps=pixels&&mapped?.labels&&shadow?neckMaps(pixels.px,pixels.w,pixels.h,mapped,(u,v)=>{
    const X=map[0][0]*u+map[0][1]*v+map[0][2]-centre[0],Y=map[1][0]*u+map[1][1]*v+map[1][2]-centre[1];
    const f=Math.max(0,Math.min(JAW_N-1,(Math.atan2(X,-Y)/JAW_SPAN+1)*0.5*(JAW_N-1))),d=Math.hypot(X,Y)-jaw.radius[Math.round(f)],r=Math.max(0,Math.min(SHADOW_ROWS-1,Math.round(d/SHADOW_MM*(SHADOW_ROWS-1)))),o=(r*JAW_N+Math.round(f))*3;
    return d<0?[1,1,1]:[shadow[o],shadow[o+1],shadow[o+2]];
   }):null;
   const joint=neckJoint(data),width=neckWidth(mapped,map,chinY,joint[0]);
   const twist=(g,behind)=>g.setAttribute('aTwist',new T.BufferAttribute(neckTwist(g.attributes.position.array,jaw,centre,chinY,width,behind),4));
   if(maps){
    const plane=(v,srgb,format)=>{const t=new T.DataTexture(v,maps.w,maps.h,format);if(srgb)t.colorSpace=T.SRGBColorSpace;t.minFilter=t.magFilter=T.LinearFilter;t.unpackAlignment=1;t.needsUpdate=true;return t};
    const label=hairReader({...mapped,data:mapped.labels},map);
    const piece=neckPiece(pos,neck,tri,chinY,width,label,normal),sides=neckSides(label,chinY,width);
    const geo=new T.BufferGeometry();
    geo.setIndex(new T.BufferAttribute(piece.index,1));
    geo.setAttribute('position',new T.BufferAttribute(piece.position,3));
    geo.setAttribute('normal',new T.BufferAttribute(meshNormals(trueShape(piece.position,lens),tri),3));
    geo.setAttribute('aNeck',new T.BufferAttribute(neck,1));
    twist(geo,true);
    clothTex.value.dispose();clothTex.value=plane(maps.cloth,false,T.RGFormat);
    column3d=new T.Mesh(geo,new T.ShaderMaterial({transparent:true,depthTest:true,depthWrite:true,side:T.FrontSide,
     uniforms:{...material.uniforms,uClothTex:clothTex,uNeckSides:{value:new T.Vector2(...sides)},uNeckSkin:{value:plane(maps.skin,true,T.RGBAFormat)}},vertexShader:neckMeshVertex,fragmentShader:neckMeshFragment()}));
    column3d.renderOrder=0.3;column3d.frustumCulled=false;mesh.add(column3d);
    // The fitted head has no continuous surface behind the jaw. Carry
    // the throat up underneath it, behind the detailed neck and collar.
    throatMesh=new T.Mesh(new T.PlaneGeometry(1,1,48,32),new T.ShaderMaterial({
     transparent:true,depthTest:false,depthWrite:false,defines:{THROAT:1},
     uniforms:column3d.material.uniforms,vertexShader:neckMeshVertex,fragmentShader:neckMeshFragment()
    }));
    throatMesh.renderOrder=0.25;throatMesh.frustumCulled=false;mesh.add(throatMesh);
    uniforms.uMeshNeck.value=1;
   }
   // A rear lock only needs the edited hair matte. Old portraits may
   // lack the skin and clothing labels required by the 3D neck.
   if(features){
    curtain=new T.Mesh(geometry,new T.ShaderMaterial({transparent:true,depthTest:false,depthWrite:false,side:T.DoubleSide,uniforms:{...material.uniforms,uRearRows:rearTex},defines:{REAR_HAIR:1},vertexShader:neckVertexShader,fragmentShader:curtainFragmentShader}));
    curtain.visible=longHair.value.lengthSq()+sideHair.value.lengthSq()>0;
    curtain.renderOrder=0.2;mesh.add(curtain);
   }
   setForm(data.face?.form);
   // Smooth the continuation of the jaw after adding the border, so
   // the extra hair triangles share the same motion as their neighbours.
   const front=backGeo.attributes.position.array,pins=new Float32Array(front.length/3);
   for(let i=0;i<pins.length;i++){
    const {d,a}=sampleJaw(jaw,centre,front[i*3],front[i*3+1]);
    pins[i]=Math.max(smooth01(9,-5,d),smooth01(1.25,1.55,a),smooth01(44,58,d));
   }
   relaxPose(backGeo.attributes.aPose.array,backGeo.index.array,pins,70);
   // Once the hair is on a layer of its own, the skin below the jaw turns as a neck.
   // The hair stays with the head.
   const hairGeo=backGeo.clone();hairGeo.setAttribute('aBehind',new T.BufferAttribute(new Float32Array(hairGeo.attributes.position.count),1));
   let hairOwn=null;
   column=()=>{
    column=null;
    uniforms.uNeckShape.value.set(width.half,width.x,chinY,joint[2]);
    const reader=hairReader(mapped,map),label=hairReader(mapped?.labels?{...mapped,data:mapped.labels}:null,map);
    const ends=jawTrust(jaw,centre,label,Boolean(throatMesh)),wide=wideJaw(jaw,ends),reach=ends.map(jawReach);
    uniforms.uWideJaw.value.set(...ends);
    const behind=hairBehind(reader,jaw,centre,width).map((v,k)=>v*reach[k]),tied=[rearHair.value.x,rearHair.value.y];
    uBehindHair.value.set(...behind);
    hairGeo.setAttribute('aBehind',new T.BufferAttribute(behindWeights(hairGeo.attributes.position.array,behind,width,chinY,tied,label?clothNear(label,hairGeo.attributes.position.array,jaw,centre):null),1));
    for(const g of [backGeo,geometry]){
     const throat=new Float32Array(g.attributes.position.count);
     const own=g.attributes.aPose.array,at=g.attributes.position.array;
     const pose=neckColumn(g===geometry?freeNeck(own,at,wide,centre):own,at,jaw,centre,width,joint[2],g===geometry,throat,reach);
     if(g===backGeo&&column3d){
      // The narrow band sampled by the jaw mask must not fold back on
      // itself when the head nods. Keep it on a smooth mandibular arch.
      for(let i=0;i<throat.length;i++){
       const x=at[i*3],{d,a}=sampleJaw(jaw,centre,x,at[i*3+1]);
       const weight=smooth01(-12,-3,d)*smooth01(15,3,d)*smooth01(1.65,1.12,a)*reach[x<centre[0]?0:1];
       pose[i*2]+=weight*(jaw.chinZ-0.016*(x-centre[0])**2-pose[i*2]);
      }
     }
     // The cheek turns steeply away beside the hair. Taken from one cell of the sheet to the
     // next as it is, that bends the edge into teeth once the head turns. The hair takes
     // this pose over, so its shade stays where it belongs on the skin.
     if(g===backGeo)relaxPose(pose,g.index.array,edgeHold(at,jaw,centre),35);
     g.setAttribute('aPose',new T.BufferAttribute(pose,2));
     g.setAttribute('aThroat',new T.BufferAttribute(throat,1));
    }
    // Beside the face the hair is part of the head: one pose for both, or they slide apart.
    hairOwn??=hairGeo.attributes.aPose.array.slice();
    const beside=withFace(hairOwn,backGeo.attributes.aPose.array,hairGeo.attributes.position.array,jaw,centre,tied);
    hairGeo.setAttribute('aPose',new T.BufferAttribute(beside,2));
   };
   if(matteOn.value)column();
   if(features){
    hairMaterial=new T.ShaderMaterial({transparent:true,depthTest:false,depthWrite:false,side:T.DoubleSide,premultipliedAlpha:true,uniforms:{...backUniforms,uNeckShape:{value:new T.Vector4(0,0,0,0)},uContactTex:contactTex,uWispLines:wispLines,uWispTones:wispTones,uWispCount:wispCount,uBehindZ:{value:joint[2]}},vertexShader:neckVertexShader,fragmentShader:hairFragmentShader()});
    const layer=new T.Mesh(hairGeo,hairMaterial);hairGeometry=hairGeo;
    layer.renderOrder=6;layer.frustumCulled=false;mesh.add(layer);
    // The visible portion of a lock behind a shoulder keeps its own
    // movement and fine edge, with the hidden lengths underneath it.
    rearLayer=new T.Mesh(hairGeo,new T.ShaderMaterial({
     transparent:true,depthTest:false,depthWrite:false,side:T.DoubleSide,premultipliedAlpha:true,
     defines:{REAR_LOCK:1},uniforms:hairMaterial.uniforms,vertexShader:neckVertexShader,fragmentShader:hairMaterial.fragmentShader
    }));
    rearLayer.visible=rearHair.value.lengthSq()>0;
    rearLayer.renderOrder=0.22;rearLayer.frustumCulled=false;mesh.add(rearLayer);
   }
   if(projection){
    const ears=fitPhotoSupport(pos,tri,neck,backGeo.attributes.position.array,backGeo.attributes.aPose.array,centre,jaw,bare);
    backGeo.setAttribute('aEar',new T.BufferAttribute(ears,2));
   }
   // Pin the two sheets together after rim vertices have been added.
   pinned.push(backGeo,geometry);
   twist(backGeo,false);
   twist(geometry,true);
   for(const g of pinned)g.setAttribute('aPin',new T.BufferAttribute(new Float32Array(2*g.attributes.uv.count),2));
   if(data.face?.motionMask)motion.set(decodeMotionMask(data.face.motionMask));
   strands=lashMesh(T,features,backGeo.attributes.uv.array,backGeo.attributes.aPose.array,backUniforms);
   if(strands){uniforms.uLash3D.value=1;mesh.add(strands)}
   return mesh;
  },
  dispose(){swayTex.dispose();besideTex.dispose();coreMesh?.material.dispose();coreTex.value.dispose();rearLayer?.material.dispose();throatMesh?.geometry.dispose();throatMesh?.material.dispose();rearTex.value.dispose();curtain?.material.dispose();column3d?.geometry.dispose();column3d?.material.uniforms.uNeckSkin.value.dispose();column3d?.material.dispose();clothTex.value.dispose();strands?.geometry.dispose();strands?.material.dispose();hair.texture.dispose();swingTex.dispose();clearTimeout(later);run++;matteTex.value.dispose();backTex.value.dispose();underTex.value.dispose();contactTex.value.dispose();surfaceTex?.dispose();jawTex.dispose();rimTex.dispose();reliefTex.dispose();lidTex.dispose();shadowTex.dispose();hairMaterial?.dispose();geometry?.dispose();hairGeometry?.dispose();material?.dispose()}
 };
}

// The scene behind the portrait: the source photograph with the person taken out.
// cut is the coverage of the person. Around the outline, where fine hair escaped the
// cut-out, the photograph fades into the filling, or it would stay there as a ghost
// when the head turns.
function sceneBehind(px,cut,w,h){
 const n=w*h,lin=new Float32Array(n*3),R=r=>Math.max(1,Math.round(r*Math.max(w,h))),solid=cut.map(v=>v>0.02?1:0);
 for(let k=0;k<n;k++)for(let j=0;j<3;j++)lin[k*3+j]=(px[k*4+j]/255)**2.2;
 const near=meanWH(solid,w,h,R(0.012)),around=meanWH(meanWH(near.map(v=>v>0?1:0),w,h,R(0.012)),w,h,R(0.008));
 const known=new Float32Array(n);let any=false;
 for(let k=0;k<n;k++)if(around[k]<=0.001){known[k]=1;any=true}
 // A person who fills the frame: whatever lies closest outside has to do.
 if(!any)for(let k=0;k<n;k++)if(!solid[k]){known[k]=1;any=true}
 if(!any)return null;
 const full=spread(lin,known,w,h,3),out=new Uint8Array(n*4);
 const soft=[0,1,2].map(j=>{const v=new Float32Array(n);for(let k=0;k<n;k++)v[k]=full[k*4+j];return meanWH(meanWH(v,w,h,R(0.012)),w,h,R(0.012))});
 const veil=meanWH(meanWH(known.map(v=>1-v),w,h,R(0.02)),w,h,R(0.015));
 for(let k=0;k<n;k++){
  const t=known[k]?smooth01(0,0.45,veil[k]):1;
  for(let j=0;j<3;j++)out[k*4+j]=Math.round(255*Math.min(1,mix1(lin[k*3+j],soft[j][k],t))**(1/2.2));
  out[k*4+3]=255;
 }
 return out;
}
// The same as a sheet in the plane of the photograph, behind everything. Past the
// edges of the picture it goes on mirrored, more and more out of focus. null if the
// picture does not belong to this portrait.
function createScene(T,{photo,texture,geometry}){
 if(!photo?.width||!texture?.width||Math.abs(photo.width/photo.height/(texture.width/texture.height)-1)>0.02)return null;
 const k=Math.min(1,1024/Math.max(photo.width,photo.height)),w=Math.round(photo.width*k),h=Math.round(photo.height*k),c=document.createElement('canvas');
 c.width=w;c.height=h;
 const g=c.getContext('2d',{willReadFrequently:true}),read=img=>{g.clearRect(0,0,w,h);g.drawImage(img,0,0,w,h);return g.getImageData(0,0,w,h).data};
 const cover=read(texture),cut=new Float32Array(w*h);for(let i=0;i<cut.length;i++)cut[i]=cover[i*4+3]/255;
 const px=sceneBehind(read(photo),cut,w,h);
 if(!px)return null;
 // Where the picture lies: the sheet of hair and shoulders knows, corner by corner.
 const uv=geometry.attributes.uv.array,pos=geometry.attributes.position.array,fit=axis=>{
  let lo=0,hi=0;for(let i=0;i<uv.length;i+=2){if(uv[i+axis]<uv[lo+axis])lo=i;if(uv[i+axis]>uv[hi+axis])hi=i}
  const p=i=>pos[i/2*3+axis],m=(p(hi)-p(lo))/(uv[hi+axis]-uv[lo+axis]);return [m,p(lo)-m*uv[lo+axis]];
 };
 const [mx,ox]=fit(0),[my,oy]=fit(1),map=new T.DataTexture(px,w,h,T.RGBAFormat);
 map.flipY=true;map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.needsUpdate=true;
 const material=new T.ShaderMaterial({
  depthTest:false,depthWrite:false,side:T.DoubleSide,uniforms:{uMap:{value:map}},
  vertexShader:'varying vec2 vUv;void main(){vUv=uv*9.0-4.0;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader:`uniform sampler2D uMap;varying vec2 vUv;
  vec3 at(vec2 p,float lod){return textureLod(uMap,1.0-abs(mod(p,2.0)-1.0),lod).rgb;}
  void main(){
   vec2 past=max(max(-vUv,vUv-1.0),0.0);float far=min(1.0,length(past)*3.0);
   if(far<=0.0){gl_FragColor=vec4(texture2D(uMap,vUv).rgb,1.0);return;}
   vec3 sum=at(vUv,5.0*far);float all=1.0;
   for(int i=0;i<20;i++){float a=2.39996*float(i),r=0.07*far*sqrt((float(i)+0.5)/20.0);sum+=at(vUv+r*vec2(cos(a),sin(a)),5.0*far);all+=1.0;}
   gl_FragColor=vec4(sum/all,1.0);
  }`
 });
 const plane=new T.PlaneGeometry(1,1),mesh=new T.Mesh(plane,material);
 mesh.scale.set(9*mx,9*my,1);mesh.position.set(ox+0.5*mx,oy+0.5*my,0);
 mesh.renderOrder=-10;mesh.frustumCulled=false;
 mesh.userData.dispose=()=>{map.dispose();plane.dispose();material.dispose()};
 return mesh;
}

// Photo-plane mm <-> real mm at a given depth, through the camera that took the
// photograph. Turning happens on real mm; at rest the two cancel exactly.
// ---------------------------------------------------------------------------
// Depth set by hand
//
// One photograph from the front says little about how far a nose or a chin stands out,
// so the fitted depth is corrected: the whole face by itself (naturalDepth), every part
// by hand, where 0 is the head as it was made and -1 and 1 are the ends of the slider. Seen from the front the picture itself stays as it is; depth shows in
// the light, as the head turns, and in the views of the mesh.
// ---------------------------------------------------------------------------
// Millimetres at full deflection. Height is positive upward.
// whole is the whole face: the share by which it stands out further, not millimetres.
const FORM={whole:0.35,eye:-6,bridge:5,nose:8,lips:5,brow:8,cheek:6,chin:9,jaw:10,ear:14,neck:14,throatDepth:11,throatHeight:9};
function clampForm(value){
 // depth: the whole face as saved before the reconstruction was corrected by itself.
 // Deeper then is what 0 is now, flatter then is flat.
 if(value&&value.depth<0&&value.whole===undefined)value={...value,whole:-1};
 return signed(value,FORM);
}
// A head reconstructed from one photograph comes out too shallow: the corners of the
// eyes lie some 25 mm behind the tip of the nose, 36 on the mean GNM head. The share to
// add so that they agree. Only known for the mesh of GNM, whose vertices these are.
const GNM_COUNT=13002,NOSE_TIP=11438,EYE_ENDS=[10032,4412],EYE_BEHIND=36,NATURAL_MOST=0.65;
function naturalDepth(pos){
 if(pos.length!==GNM_COUNT*3)return 0;
 const z=i=>pos[i*3+2],tip=z(NOSE_TIP),eye=(z(EYE_ENDS[0])+z(EYE_ENDS[1]))/2,gain=(EYE_BEHIND-tip+eye)/(wholeDepth(1,tip)-wholeDepth(1,eye));
 return Number.isFinite(gain)&&tip-eye>5?Math.max(0,Math.min(NATURAL_MOST,gain)):0;
}
// The share for a setting: -1 is the bare reconstruction or flatter, 0 natural.
function wholeGain(value,frame){
 const own=frame?.natural||0,v=value?.whole||0;
 return own+v*(v<0?Math.max(own,FORM.whole):FORM.whole);
}
// Where the parts of a face lie, in a frame between the eyes scaled to eyes 62 mm apart.
function formFrame(features,map,pos,chinY,neck){
 if(!features?.eyes||!features.mouth||!map)return null;
 const at=(u,v)=>map.slice(0,2).map(m=>m[0]*u+m[1]*v+m[2]),e=features.eyes,[a,b]=[at(e[0],e[1]),at(e[2],e[3])].sort((p,q)=>p[0]-q[0]),mouth=at(...features.mouth);
 const x=(a[0]+b[0])/2,y=(a[1]+b[1])/2,span=Math.hypot(b[0]-a[0],b[1]-a[1]);
 if(!(span>20))return null;
 const k=62/span,c=(b[0]-a[0])/span*k,s=(b[1]-a[1])/span*k,own=(X,Y)=>[c*(X-x)+s*(Y-y),-s*(X-x)+c*(Y-y)],m=own(...mouth)[1];
 // The tip of the nose is what stands out most between the eyes and the mouth.
 let nose=0.58*m,top=-Infinity;
 for(let i=0;i<pos.length;i+=3){const q=own(pos[i],pos[i+1]);if(Math.abs(q[0])<8&&q[1]<0.35*m&&q[1]>0.8*m&&pos[i+2]>top){top=pos[i+2];nose=q[1]}}
 // Follow the head-to-neck transition on the midline. The chin tip
 // can project over the notch in the source photo, so depth matters.
 const chin=Number.isFinite(chinY)?Math.min(m-20,own(x,chinY)[1]):1.6*m;
 let total=0,Z=0,H=0;
 if(neck)for(let i=0;i<neck.length;i++){
  if(neck[i]<0.18||neck[i]>0.55)continue;
  const [u,v]=own(pos[i*3],pos[i*3+1]),z=pos[i*3+2];
  if(Math.abs(u)>10||Math.abs(v-chin)>30||z< -15||z>35)continue;
  const weight=smooth01(10,0,Math.abs(u))*smooth01(0.21,0,Math.abs(neck[i]-0.34));
  total+=weight;Z+=weight*z;H+=weight*v;
 }
 return {natural:naturalDepth(pos),place:[x,y,c,s],rows:[nose,m,chin],throat:total?[Z/total,H/total]:[8,chin+10]};
}

// A compact falloff keeps the chin, back of the head and shirt fixed.
// Source coordinates are used on every edit so the two axes commute.
function throatWeight(frame,x,y,z){
 if(!frame?.throat)return 0;
 const [ox,oy,c,s]=frame.place,[depth,height]=frame.throat;
 const X=c*(x-ox)+s*(y-oy),Y=-s*(x-ox)+c*(y-oy);
 return smooth01(42,5,Math.abs(X))*smooth01(38,4,Math.abs(Y-height))
  *smooth01(depth-60,depth-10,z)*smooth01(depth+38,depth+5,z);
}
// The whole face stretched towards the viewer: nose and brow most, the sides little, and
// what lies behind FACE_BACK, as ears and hair at the back, not at all.
// It sets in gently: where the cheek turns away to the side, a steeper surface would
// fold over itself in a turned head.
const FACE_BACK=20,FACE_EASE=40;
const wholeDepth=(gain,z)=>{const s=Math.max(0,z-FACE_BACK);return gain*s*s/(s+FACE_EASE)};
// Depth to add at a point of the head, in mm. w: 1 on the head, 0 on the neck.
function formDepth(value,frame,x,y,z=100,w=1){
 if(!frame||!value&&!frame.natural)return 0;
 const [ox,oy,c,s]=frame.place,[n,m,k]=frame.rows,X=c*(x-ox)+s*(y-oy),Y=-s*(x-ox)+c*(y-oy),A=Math.abs(X),v=key=>(value?.[key]||0)*FORM[key];
 const bell=(a,b,p,q)=>Math.exp(-0.5*((a/p)**2+(b/q)**2)),t=Math.max(0,Math.min(1,Y/n)),fall=Math.min(0,Y-n);
 const face=v('eye')*bell(A-31,Y,15,9)+v('bridge')*bell(X,Y-0.32*n,6.5,9)+v('nose')*bell(X,fall,6.5+4.5*t,4.5)*smooth01(0.05,1,t)
  +v('lips')*bell(X,Y-m,17,8)+v('brow')*bell(X,Y-44,38,18)+v('cheek')*bell(A-42,Y-0.8*n,14,14)
  +v('chin')*bell(X,Y-k-7,17,11)+v('jaw')*bell(A-54,Y-m,15,22);
 return (face*smooth01(-20,10,z)+v('ear')*smooth01(62,73,A)*bell(0,Y+14,1,24)+wholeDepth(wholeGain(value,frame),z))*w+v('neck')*(1-w)
  +(value?.throatDepth?v('throatDepth')*throatWeight(frame,x,y,z):0);
}
// The teeth set by hand: 0 is where they were fitted. Height, side and lower arch in mm
// (up and to the right on the screen), tilt and lean in degrees, the rest as a share.
const TEETH={height:3.5,tilt:8,side:4,lean:10,width:0.15,length:0.22,lower:4,bright:0.35};
const signed=(value,keys)=>{
 if(!value||typeof value!=='object')return null;
 const out={};
 for(const k of Object.keys(keys)){const v=value[k];if(typeof v==='number'&&Number.isFinite(v)){const n=Math.round(Math.max(-1,Math.min(1,v))*100)/100;if(n)out[k]=n}}
 return Object.keys(out).length?out:null;
};
const clampTeeth=value=>signed(value,TEETH);
// base: the pose from fitOralPose.
function tuneOral(base,value){
 const t=clampTeeth(value),v=k=>(t?.[k]||0)*TEETH[k],D=Math.PI/180;
 return {...base,x:base.x+v('side'),y:base.y+v('height'),sx:base.sx*(1+v('width')),sy:base.sy*(1+v('length')),
  roll:(base.roll||0)+v('tilt')*D,pitch:(base.pitch||0)+v('lean')*D,lower:v('lower'),bright:1+v('bright')};
}
const formShader=`
#ifndef HAND_FORM
#define HAND_FORM
 uniform vec4 uFormA,uFormB,uFormC,uFormPlace;
 uniform vec3 uFormRows;
 uniform vec4 uThroatForm; // depth and height adjustments, then fitted centre (Z,Y)
 float throatWeight(vec2 at,float z){
  if(uThroatForm.xy==vec2(0.0))return 0.0;
  vec2 d=at-uFormPlace.xy;
  float x=dot(uFormPlace.zw,d),y=dot(vec2(-uFormPlace.w,uFormPlace.z),d);
  return (1.0-smoothstep(5.0,42.0,abs(x)))*(1.0-smoothstep(4.0,38.0,abs(y-uThroatForm.w)))
   *smoothstep(-60.0,-10.0,z-uThroatForm.z)*(1.0-smoothstep(5.0,38.0,z-uThroatForm.z));
 }
 float formBell(float a,float b,float p,float q){a/=p;b/=q;return exp(-0.5*(a*a+b*b));}
 float formWhole(float s){return s*s/(s+${FACE_EASE.toFixed(1)});}
 float formDepth(vec2 at,float z,float w){
  if(uFormC.z<0.5)return 0.0;
  vec2 d=at-uFormPlace.xy,p=vec2(dot(uFormPlace.zw,d),dot(vec2(-uFormPlace.w,uFormPlace.z),d));
  float a=abs(p.x),n=uFormRows.x,m=uFormRows.y,k=uFormRows.z,t=clamp(p.y/n,0.0,1.0);
  float face=uFormA.x*formBell(a-31.0,p.y,15.0,9.0)+uFormA.y*formBell(p.x,p.y-0.32*n,6.5,9.0)
   +uFormA.z*formBell(p.x,min(0.0,p.y-n),6.5+4.5*t,4.5)*smoothstep(0.05,1.0,t)
   +uFormA.w*formBell(p.x,p.y-m,17.0,8.0)+uFormB.x*formBell(p.x,p.y-44.0,38.0,18.0)
   +uFormB.y*formBell(a-42.0,p.y-0.8*n,14.0,14.0)+uFormB.z*formBell(p.x,p.y-k-7.0,17.0,11.0)
   +uFormB.w*formBell(a-54.0,p.y-m,15.0,22.0);
  return (face*smoothstep(-20.0,10.0,z)+uFormC.x*smoothstep(62.0,73.0,a)*formBell(0.0,p.y+14.0,1.0,24.0)
   +uFormC.w*formWhole(max(0.0,z-${FACE_BACK.toFixed(1)})))*w+uFormC.y*(1.0-w)+uThroatForm.x*throatWeight(at,z);
 }
#endif
`;
const perspectiveShader=formShader+`
 uniform vec4 uLens;
 uniform vec3 uLensPivot;
 vec2 solidXY(vec2 p,float z){return uLens.yz+(p-uLens.yz)*(uLens.x-(z-uLens.w))/uLens.x;}
 vec2 photoXY(vec2 p,float z){return uLens.yz+(p-uLens.yz)*uLens.x/max(60.0,uLens.x-(z-uLens.w));}
`;
// Only the neck and the skin behind the jaw use this elliptical section.
// Rotate its centre along the spine, then twist the surface around that
// centre. Interpolating two rotated positions alone shortens the radius.
const neckMuscleShader=`
 uniform vec3 uNeckAngles; // yaw, pitch and roll scaled by the follow slider
 vec2 neckMuscle(float u,float t,float halfWidth){
  // The sternocleidomastoid on the opposite side of a turn stands out.
  // Taper both ends of its ridge and shade the two slopes together.
  float side=sign(u);
  float effort=clamp(-side*(uNeckAngles.x+0.65*uNeckAngles.z)*2.8+0.6*max(0.0,uNeckAngles.y),0.0,1.0);
  float line=mix(0.22,0.80,t);
  float across=(abs(u)-line)*halfWidth/5.5;
  float ridge=effort*exp(-0.5*across*across)*smoothstep(0.0,0.35,t)
    *(1.0-smoothstep(0.90,1.0,t))*(1.0-smoothstep(0.76,0.98,abs(u)));
  return vec2(ridge,ridge*(0.018-0.065*side*across));
 }
`;
const twistShader=neckMuscleShader+`
 attribute vec4 aTwist; // lateral coordinate, turn fraction, blend, radius
 vec3 twistNeck(vec3 posed,vec3 leaning,out float shade){
  float u=aTwist.x,weight=aTwist.z;
  shade=0.0;
  if(weight<=0.0)return posed;
  // Rotate around the spine. A tangent stays at the silhouette.
  float angle=uNeckAngles.x*aTwist.y*(1.0-smoothstep(0.56,1.02,abs(u)));
  float front=sqrt(max(0.0,1.0-u*u)),c=cos(angle),s=sin(angle);
  vec2 arc=vec2(c*u+s*front,c*front-s*u);
  vec2 ridge=neckMuscle(u,sqrt(2.0*aTwist.y),aTwist.w);
  shade=weight*ridge.y;
  vec2 delta=vec2(aTwist.w,${NECK_DEPTH.toFixed(1)})*(arc-vec2(u,front))+1.1*ridge.x*arc;
  return mix(posed,leaning+uLean*vec3(delta.x,0.0,delta.y),weight);
 }
`;
const neckSurfaceShader=`
 uniform vec4 uNeckShape; // half width, centre x, chin y, spinal depth
 attribute float aThroat;
 attribute vec2 aPin;
 // After perspective, shoulder motion and breathing, return to the
 // unposed photo plane. The separate 3D face can still pass in front.
 vec3 pinPhoto(vec2 posed,vec2 rest,float breath){
  float turn=length(vec3(uPoseMat[2].xy,uPoseMat[0].y));
  float pin=mix(aPin.x,aPin.y,smoothstep(0.09,0.30,turn));
  return vec3(mix(posed+vec2(0.0,breath),rest,pin),0.0);
 }
 varying float vMuscle;
 ${twistShader}
 vec3 poseSurface(vec2 xy,vec2 pose){
  float lift=uThroatForm.y*throatWeight(xy,pose.x);
  pose.x+=formDepth(xy,pose.x,pose.y);
  xy.y+=lift;
  pose.y=rigWeight(xy,pose.y);
  vec3 rest=vec3(solidXY(xy,pose.x),pose.x);
  vec3 shoulder=shoulderShift(xy,pose.y);
  vec3 original=bendNeck(rest,pose.y,1.0)+shoulder;
  vMuscle=0.0;
  if(aTwist.z<=0.0)return original;
  vec3 leaning=leanNeck(rest,pose.y)+shoulder;
  if(uNeckShape.x>0.0&&aThroat>0.0){
   // A fitted column also carries pitch and side bend vertically.
   float t=1.0-smoothstep(-14.0,mix(34.0,64.0,uNeckFollow),uNeckShape.z-xy.y);
   float follow=t*(0.30+0.16*t);
   float z=uNeckShape.w;
   vec3 centre=vec3(solidXY(vec2(uNeckShape.y,xy.y),z),z);
   vec3 curved=rest+(leanNeck(centre,follow)-centre)+shoulder;
   float tilt=atan(uLean[0].y,uLean[1].y),pitch=atan(uLean[1].z,uLean[2].z);
   curved.y+=follow*(tilt*(rest.x-centre.x)-pitch*(rest.z-centre.z));
   leaning=mix(leaning,curved,aThroat);
  }
  return twistNeck(original,leaning,vMuscle);
 }
`;
const neckVertexShader=perspectiveShader+`
 attribute vec2 aPose;
 attribute float aBehind;
 uniform float uBehindZ;
 uniform float uBreath;
${neckPoseShader}
${neckSurfaceShader}
 varying vec2 vUv,vRestXY,vPosed;
 void main(){
  vec3 posed=poseSurface(position.xy,aPose);
  posed.xy=photoXY(posed.xy,posed.z);
  #ifdef REAR_HAIR
  // A continuous sheet at the spinal depth. The sharp depth change from
  // cheek to throat otherwise folds rows of rear hair over one another.
  float follow=smoothstep(-55.0,48.0,position.y-uNeckShape.z);
  vec3 root=bendNeck(vec3(solidXY(position.xy,uNeckShape.w),uNeckShape.w),follow,1.0);
  posed.xy=photoXY(root.xy,root.z);
  #endif
  // Hair behind the neck stays there when the jaw turns away from it. Towards it, the
  // jaw takes it along.
  if(aBehind!=0.0){
   vec3 held=bendNeck(vec3(solidXY(position.xy,uBehindZ),uBehindZ),aPose.y,1.0);
   held.xy=photoXY(held.xy,held.z);
   float away=max(0.0,(held.x-posed.x)*sign(aBehind));
   posed.x+=sign(aBehind)*away*abs(aBehind)*away/(away+1.5);
  }
  float chest=(1.0-aPose.y)*smoothstep(-270.0,-135.0,position.y);
  vec3 pos=pinPhoto(posed.xy,position.xy,1.25*chest*uBreath);
  vUv=uv;vRestXY=position.xy;vPosed=pos.xy;

  gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.0);
 }`;
// The hair on top of everything else, with the shade it throws: whatever has to lie
// over the bare picture to give the photograph again. It turns with the head and
// swings, and nothing the face does can reach it.
const hairFragmentShader=()=>perspectiveShader+`
 uniform sampler2D uPhotoTex,uContactTex;
 uniform vec4 uWispLines[${WISP_LIMIT}],uWispTones[${WISP_LIMIT}];
 uniform int uWispCount;
 uniform float uShowBust,uChinY;
 varying vec2 vUv,vRestXY,vPosed;
 ${featureShader}
 vec3 seen(vec3 c){return mix(1.055*pow(max(c,vec3(0.0)),vec3(1.0/2.4))-0.055,12.92*c,step(c,vec3(0.0031308)));}
 float hairCover(float share,vec3 ratio,float alpha){
  float keep=min(1.0-share,mix(1.0,min(ratio.x,min(ratio.y,ratio.z)),smoothstep(0.02,0.3,alpha)));
  return 1.0-clamp(keep,0.0,1.0);
 }
 void main(){
  if(uMatteOn<0.5)discard;
  float rear=vRestXY.x<uJawC.x?uRearHair.x:uRearHair.y;
  float down=uChinY-vRestXY.y;
  float side=vRestXY.x<uJawC.x?-1.0:1.0;
  float bob=side<0.0?uSideHair.x:uSideHair.y;
  float x=abs(vRestXY.x-uJawC.x);
  float tied=rear*(1.0-(side<0.0?uLongHair.x:uLongHair.y));
  // Complete the split above the jaw hinge, keeping the ear in front.
  // Once the head turns, the mixed pixels along a lock go with it, or they
  // stay behind on the cheek as a dotted line.
  float parting=0.8*smoothstep(0.03,0.09,abs(uPoseMat[2].x));
  vec2 rimX=uMmToUv[0]*parting,rimY=uMmToUv[1]*parting;
  float lock_=max(matteAt(vUv).r,max(max(matteAt(vUv+rimX).r,matteAt(vUv-rimX).r),max(matteAt(vUv+rimY).r,matteAt(vUv-rimY).r)));
  float split=rearShare(vRestXY,lock_);
  vec2 from=vUv-swingAt(vUv),gx=dFdx(vUv),gy=dFdy(vUv);
  vec4 m=matteAt(from);
  float lift=4.5*smoothstep(20.0,44.0,abs(vRestXY.x))*(1.0-smoothstep(56.0,82.0,abs(vRestXY.x)));
  float bust=mix(smoothstep(uChinY-19.0+lift,uChinY-1.0+lift,vRestXY.y),1.0,uShowBust);
  #ifndef REAR_LOCK
  // Use the same UV displacement as the real ends so they move together.
  if(uWispCount>0&&x>60.0){
   vec2 h=headOf(from);
   for(int i=0;i<uWispCount;i++){
    vec4 line=uWispLines[i],tone=uWispTones[i];
    float t=(h.y-line.y)/(line.w-line.y);
    float beyond=max(-t,t-1.0)*(line.y-line.w);
    if(beyond>2.5)continue;
    float distance_=abs(h.x-mix(line.x,line.z,t));
    float opacity=bust*0.88*(1.0-smoothstep(tone.a-0.27,tone.a+0.27,distance_));
    opacity*=1.0-smoothstep(0.9,2.5,beyond);
    if(opacity>0.0&&opacity>textureGrad(uPhotoTex,from,gx,gy).a){gl_FragColor=vec4(tone.rgb*opacity*0.80,opacity);return;}
   }
  }
  #else
  // Extend the photographed lock under the cheek on its own moving
  // surface. A thin wisp or an ear is not a source of backing hair.
  vec4 lining=vec4(0.0);
  float under=tied*(1.0-smoothstep(49.0,57.0,x))*smoothstep(-53.0,-40.0,down)*(1.0-smoothstep(10.0,28.0,down))
    +bob*smoothstep(-80.0,-66.0,down)*(1.0-smoothstep(-10.0,-1.0,down));
  if(under>0.0&&x>23.0){
   float hinge=tied*smoothstep(6.0,32.0,-down);
   float offset=11.0+5.0*smoothstep(-15.0,8.0,down);
   // Sample inside the thick part of a tied lock. A constant offset
   // can cross the outer edge and leave daylight next to the neck.
   float reach=mix(19.0,15.0,hinge);
   offset=mix(offset,min(reach,55.0+0.2*(x-38.0)-x),tied);
   vec2 src=uvOf(headOf(from)+vec2(side*offset,-3.0*tied-7.0*hinge));
   vec4 c=textureGrad(uPhotoTex,src,gx,gy);
   vec2 stepUV=uMmToUv*vec2(3.0,0.0);
   float support=min(matteAt(src-stepUV).r,matteAt(src+stepUV).r);
   float a=bust*under*c.a*smoothstep(0.5,0.90,matteAt(src).r)
    *mix(1.0,smoothstep(0.1,0.65,support),tied);
   lining=vec4(seen(c.rgb*0.74)*a,a);
  }
  if(split<0.001||m.r+m.g<=0.0){
   if(lining.a<0.001)discard;
   gl_FragColor=lining;
   return;
  }
  #endif
  // While the jaw is down its new edge may lie where the photograph has neither hair
  // nor shade; the contact shade below still belongs there.
  bool none=m.r+m.g<=0.0;
  bool blinkNear=false;
  if(none&&max(shutOf(-1.0),shutOf(1.0))>0.0){
   gAt=from;
   blinkNear=min(length(localAt(eyes.xy)),length(localAt(eyes.zw)))<28.0;
  }
  if(none&&!blinkNear&&!(uJawOn>0.5&&expression.x>0.0))discard;
  vec4 raw=textureGrad(uPhotoTex,from,gx,gy),there=cleanAt(raw,from),bare=unveiled(raw,from);
  // Mixed as the screen mixes: in display values.
  vec3 t=seen(there.rgb/max(there.a,0.004)),g=seen(bare.rgb);
  // The light of the old background on the outline of the skin is not put back: only
  // how dark it is there counts, in the colour of the skin.
  float paled=smoothstep(0.0,0.06,m.a)*(1.0-smoothstep(0.0,0.05,m.r));
  if(paled>0.0){vec3 grey=vec3(0.3,0.59,0.11);t=mix(t,g*min(1.0,dot(t,grey)/max(dot(g,grey),0.004)),paled);}
  vec3 r=t/max(g,vec3(0.004));
  float cover=hairCover(m.r,r,bare.a);
  // Where the bare picture thins out (the tip of a collar below the hair) the hair
  // layer has to make up for what is missing, or the background shines through.
  float lack=max(0.0,there.a-bare.a)/max(1.0-bare.a,0.08);
  // Exclude collar tips from the lock wherever the neck is separate.
  float parted=max(neckCover(vRestXY.x-uJawC.x),uMeshNeck*smoothstep(0.01,0.08,length(vec3(uPoseMat[2].xy,uPoseMat[0].y))));
  float gone=parted*(1.0-smoothstep(uChinY+4.0,uChinY+22.0,vRestXY.y))
   *(1.0-smoothstep(58.0,68.0,abs(vRestXY.x-uJawC.x)));
  float strand=mix(1.0,smoothstep(0.35,0.85,m.r),gone),loose=gone*(1.0-smoothstep(0.55,0.95,bare.a));
  float crumb=0.0;
  // Shade on the neck right below the jaw belongs to the neck, not to the hair.
  // farAt is clamped to 15.875 mm. The outer fade below reaches
  // 34 mm and needs the full distance to preserve loose strands.
  float below=jawAt(headOf(from)).x;
  gone*=smoothstep(-2.5,0.5,below)*(1.0-smoothstep(9.0,15.0,below))*(1.0-smoothstep(0.10,0.45,m.r));
  // Around the corner of the jaw the shade lies across skin that parts as the head turns.
  // Only what lies close beside the hair stays with it.
  // Untied hair moves with the cheek, so there the shade fits. Only crumbs over the
  // collar are left to clear away.
  float turned=mix(smoothstep(2.0,14.0,down),1.0,rear)*parted*(1.0-smoothstep(65.0,75.0,x))*smoothstep(-11.0,-4.0,below)*(1.0-smoothstep(20.0,34.0,below))
   *(1.0-smoothstep(uChinY+48.0,uChinY+66.0,vRestXY.y)),even=0.0;
  vec3 near=vec3(0.0);
  if(turned>0.0){
   for(int i=0;i<28;i++){float a=float(i)*2.39996,r=6.0*sqrt((float(i)+0.5)/28.0);vec2 q=from+uMmToUv*(vec2(cos(a),sin(a))*r);float k=matteAt(q).r/28.0;even+=k;near+=k*seen(textureLod(uPhotoTex,q,0.0).rgb);}
   near/=max(even,0.001);
   // Right beside the hair the photograph knows best how it ends.
   turned*=1.0-smoothstep(0.15,0.38,even);
   // A dark spot with no hair around it is not hair either.
   crumb=max(crumb,turned*smoothstep(0.35,0.7,m.r));
   // Much paler than the hair beside it is a crumb of skin, collar or background.
   crumb=max(crumb,turned*smoothstep(0.20,0.36,max(t.r,max(t.g,t.b))-max(near.r,max(near.g,near.b)))*(1.0-smoothstep(0.55,0.75,even)));
   gone=max(gone,turned*(1.0-smoothstep(0.55,0.95,m.r))*(1.0-smoothstep(0.50,0.72,even)));
  }
  // So are loose specks: real tips hang on to more hair.
  if(loose>0.0){float body=0.0;for(int i=0;i<8;i++){float a=float(i)*0.7854;body+=0.125*matteAt(from+uMmToUv*(vec2(cos(a),sin(a))*3.0)).r;}crumb=max(crumb,loose*(1.0-smoothstep(0.24,0.42,body)));}
  cover=max(cover*there.a*(1.0-gone),min(lack,there.a)*strand)*(1.0-crumb);
  vec4 layer=vec4((1.0-crumb)*clamp(t*there.a-(there.a-cover)*g,vec3(0.0),vec3(cover)),cover);
  // The last pixel of hair along the cheek has skin mixed in. It shows as a bright
  // thread once the two part, so it is no lighter than the hair right behind it.
  if(rear*parted>0.0&&m.r>0.05&&x<78.0&&x>24.0){
   float edge=1.0-min(matteAt(from-uMmToUv*vec2(side*1.1,0.0)).r,matteAt(from+uMmToUv*vec2(0.0,1.1)).r);
   vec2 q=from+uMmToUv*vec2(side*1.9,0.0),q2=from+uMmToUv*vec2(side*2.9,0.0);
   edge*=parted*smoothstep(0.7,0.95,min(matteAt(q).r,matteAt(q2).r))*(1.0-smoothstep(66.0,78.0,x))
    *(1.0-smoothstep(uChinY+64.0,uChinY+76.0,vRestXY.y));
   if(edge>0.0){
    vec3 behind=max(seen(textureLod(uPhotoTex,q,0.0).rgb),seen(textureLod(uPhotoTex,q2,0.0).rgb));
    layer.rgb=mix(layer.rgb,min(layer.rgb,behind*layer.a),edge);
   }
  }
  if(none)layer=vec4(0.0);
  float turn=smoothstep(0.0,0.12,length(vec3(uPoseMat[2].xy,uPoseMat[0].y)));
  if(uJawOn>0.5&&(expression.x>0.0||from!=vUv||turn>0.0)){
   float low=farAt(vUv);
   if(low>-9.0&&low<15.5){
    // Only the portion behind the jaw can be hidden by moving skin.
    float behind=textureLod(uSwingTex,from,0.0).a;
    gPhotoUv=vUv;
    if(expression.x>0.0)moving(vec4(1.0));
    // Relative travel is local. A moving chin must not switch the
    // coverage of a stationary cheek or of a strand moving with it.
    float travel=smoothstep(0.0,0.7,length(inverse(uMmToUv)*(from-gPhotoUv)));
    float front=(1.0-smoothstep(-1.05,0.55,farAt(gPhotoUv)))*jawMask(headOf(gPhotoUv))*behind*travel;

    // Rear hair is occluded at the displaced jaw, never at its rest
    // position. Leave foreground strands and the unoccluded lengths alone.
    vec2 p=vec2(gPhotoUv.x,1.0-gPhotoUv.y);
    vec2 u=0.45*uMmToUv[0]*vec2(1.0,-1.0),v=0.45*uMmToUv[1]*vec2(1.0,-1.0);
    vec4 edge=0.2*(textureLod(uContactTex,p,0.0)
      +textureLod(uContactTex,p+u,0.0)+textureLod(uContactTex,p-u,0.0)
      +textureLod(uContactTex,p+v,0.0)+textureLod(uContactTex,p-v,0.0));
    // A head turn also exposes the boundary of the filled neck even
    // when the jaw and the hair swing controls are at rest. The neck of the mesh
    // has no such boundary, and there it would only be a smudge.
    float contact=(1.0-uMeshNeck)*turn*behind*(1.0-smoothstep(2.5,7.5,abs(low)));
    layer=mix(layer,edge*there.a,max(front,contact));
   }
  }
  // Exclude the old cheek shadow at the inner edge of long hair.
  // Apply the same coverage to premultiplied colour and alpha.
  float frontLock=(side<0.0?uLongHair.x:uLongHair.y)*(1.0-rear)*neckCover(side);
  if(frontLock>0.0&&down>-46.0&&down<12.0&&x<75.0){
   float supported=textureLod(uSwingTex,from,0.0).g;
   float band=smoothstep(-46.0,-29.0,down)*(1.0-smoothstep(-5.0,12.0,down))*(1.0-smoothstep(59.0,75.0,x));
   layer*=mix(1.0,smoothstep(0.24,0.80,supported),frontLock*band);
  }
  // Remove liner from the foreground without removing broad hair shade.
  // Composite the latter independently over the moving lid in display space.
  for(int i=0;i<2;i++){
   float side=float(i)*2.0-1.0,shut=shutOf(side);
   if(shut<=0.0||halfLip==0.0)continue;
   gAt=from;
   vec2 q=localAt(i==0?eyes.xy:eyes.zw);vec4 cal=i==0?eyeL:eyeR,corner=i==0?uCornerL:uCornerR,ends=i==0?uEndL:uEndR;
   float past=(q.x-cal.x)*side-max(abs(corner.z-cal.x),abs(ends.z-cal.x));
   // The hair contribution must return to the photograph before the
   // edge of the eye tile, including a hand-adjusted outer corner.
   float wing=(1.0-smoothstep(3.8,7.5,past))*(1.0-smoothstep(20.6,23.8,abs(q.x)));
   float beside=smoothstep(-9.0,-4.0,past)*wing*smoothstep(-14.0,-6.0,q.y)*(1.0-smoothstep(1.0,8.0,q.y));
   if(abs(q.x)>26.0||abs(q.y)>20.0)continue;
   vec3 temple=eyeTile(4.0,float(i),q).rgb;
   float hold=max(m.r,max(temple.b,hairMap(from).a));
   float gone=max(lidBrush(float(i),q).x,beside)*(1.0-smoothstep(0.02,0.45,hold));
   float fade=gone*smoothstep(0.0,0.48,shut);
   float shade=0.30*temple.r*beside;
   layer=mix(layer,vec4(0.0,0.0,0.0,shade),fade);
  }
  #ifdef REAR_LOCK
  if(max(layer.a,lining.a)<0.004)discard;
  #else
  if(layer.a<0.004)discard;
  #endif
  // A rear lock stays behind the neck throughout the turn. Changing
  // depth order near rest would expose both the photo and the posed edge.
  // At the skin boundary the contact shade is already supplied by
  // the turning jaw. Suppress mixed skin in both halves of the split.
  float join=rear*parted*split*(1.0-smoothstep(0.0,16.0,down));
  layer*=bust*mix(1.0,smoothstep(0.08,0.7,m.r),join);
  #ifdef REAR_LOCK
  // Solve front + (1 - front.a) * rear = layer. Splitting opacity
  // linearly twice would leave a translucent stripe across solid hair.
  vec4 original=layer*split/max(0.0001,1.0-layer.a*(1.0-split));
  gl_FragColor=original+(1.0-original.a)*lining;
  #else
  gl_FragColor=layer*(1.0-split);
  #endif
 }`;
const jawShadeShader=`
 vec4 jawShade(float d,float a,float layer){
  float k=clamp(d/${SHADOW_MM.toFixed(1)},0.0,1.0);
  return texture2D(uShadowTex,vec2((a/${JAW_SPAN.toFixed(1)}*${((JAW_N-1)/JAW_N).toFixed(5)}+1.0)*0.5,0.5*(layer+(k*${(SHADOW_ROWS-1).toFixed(1)}+0.5)/${SHADOW_ROWS.toFixed(1)})));
 }`;
// The shadow of the jaw where it is now, on whatever skin lies below it.
const castShadow=`  // Project this pixel back onto the turned jaw to cast its moving shadow.
  // Intersect the camera ray with the posed jaw plane. Using one
  // projected depth for the whole plane displaces the shadow during yaw.
  // The jaw recedes towards the ears, so find the depth along with the place.
  // Where both sides part from the neck, the full arch casts the shadow.
  float chinZ=uJawZ-10.0*(1.0-uMeshNeck)*(1.0-step(0.5,min(uBareL.x,uBareR.x)));
  vec2 h=vec2(0.0);float jawZ=chinZ;
  for(int i=0;i<3;i++){
   vec3 plane=uLensPivot+uPoseShift+uPoseMat[2]*(jawZ-uLensPivot.z);
   vec3 ray=vec3((vPosed-uLens.yz)/uLens.x,-1.0);
   vec3 offset=vec3(solidXY(vPosed,plane.z)-plane.xy,0.0);
   offset+=ray*dot(offset,uPoseMat[2])/max(0.05,-dot(ray,uPoseMat[2]));
   h=photoXY(uLensPivot.xy+vec2(dot(offset,uPoseMat[0]),dot(offset,uPoseMat[1])),jawZ);
   float wide=min(55.0,abs(h.x-uJawC.x));
   jawZ=mix(jawZ,chinZ-0.016*wide*wide,i==0?0.6:0.8);
  }
  if(expression.x>0.0){
   vec2 at=uvOf(h);
   float x=(inverse(uMmToUv)*(at-mouth)).x;
   h=headOf(at-uMmToUv[1]*jawDrop(h,x,expression.x));
  }
  vec3 moved=jawAt(h);
  // Lift the photographed shadow off the neck, then lay it back under the chin
  // where it is now, with a little extra contact depth.
  float d=max(0.0,moved.x-jawOffset(moved.z));
  // Towards the sides the photographed shade stays, to meet the uncut skin.
  // All of it moves from the first moment on: were only the skin next to the chin to give
  // up its old shadow, the rest of that would stand below it as a band.
  float free=max(restore,smoothstep(0.0,0.02,length(uPoseMat[2].xy)+0.6*expression.x))*smoothstep(0.0,0.22,j.y);
  vec4 gainJaw=jawShade(d,moved.z,1.0);
  gainJaw.rgb*=1.0-neckCover(moved.z)*(1.0-gainJaw.a)*vec3(0.30,0.38,0.42);
  tex.rgb*=mix(shade,gainJaw.rgb,free);
  // Turned away, the jaw stands out over the neck: its underside comes into view as a
  // dark band, widest on the side that turns forward.
  float bare=length(uPoseMat[2].xy),near=0.5+0.5*clamp(3.4*sign(moved.z)*uPoseMat[0].z*smoothstep(0.0,0.5,abs(moved.z)),-1.0,1.0);
  float deepen=smoothstep(0.02,0.34,bare)*mix(0.5,1.0,near);
  tex.rgb*=1.0-(0.055*exp(-d/8.0)+0.04*exp(-d/2.8)+deepen*(0.34*exp(-d*d/210.0)+0.22*exp(-d/3.6)))*free*vec3(0.80,1.0,1.08);
`;
// Shared projection for the neck skin, its hidden continuation and the
// fitted mesh in wire view. Anchor the base at the collar. Twist the
// central skin with the skull, but keep the tangent on the moving axis.
const neckRigShader=`
 uniform vec4 uNeckShape;
 uniform vec2 uLongHair,uSideHair,uWideJaw;
 vec3 axisAt(float y){
  float up=y-uNeckShape.z;
  // Keep the yaw lever short where the neck meets the shirt. Reach
  // the full turn at the skull base, even with the collar fixed.
  float follow=smoothstep(-8.0,48.0,up);
  vec3 p=bendNeck(vec3(solidXY(vec2(uNeckShape.y,y),uNeckShape.w),uNeckShape.w),0.63*follow,1.0);
  vec2 projected=photoXY(p.xy,p.z);
  projected.x-=uPoseMat[0].z*mix(9.0,27.0,uNeckFollow)*follow;
  return vec3(projected,p.z);
 }
 vec2 neckProjection(vec3 rest,vec2 posed,float weight,vec3 axis){
  float up=rest.y-uNeckShape.z,x=rest.x-uNeckShape.y;
  bool left=x<0.0;
  float hair=left?uLongHair.x+uSideHair.x:uLongHair.y+uSideHair.y;
  float trust=smoothstep(1.05,1.36,left?uWideJaw.x:uWideJaw.y);
  float f=hair*trust*smoothstep(0.13,0.51,weight)*smoothstep(-32.0,-5.0,up)*(1.0-smoothstep(26.0,44.0,up));
  float edge=smoothstep(0.36,0.95,abs(x)/max(1.0,uNeckShape.x));
  vec2 carried=axis.xy+vec2(x,0.0);
  return mix(posed,carried,f*edge);
 }
`;
const neckMeshVertex=perspectiveShader+neckPoseShader+neckRigShader+twistShader+`
 attribute float aNeck;
 varying float vAxis;
 varying vec2 vUv,vRestXY,vPosed;
 varying vec3 vFacing;
 varying float vBack,vNeck;
 void main(){
  #ifdef THROAT
  float y=uNeckShape.z+position.y*128.0;
  vec3 axis=axisAt(y);
  float u=position.x*2.0,front=sqrt(max(0.0,1.0-u*u));
  vec2 xy=vec2(uNeckShape.y+u*uNeckShape.x*1.36,y);
  vRestXY=xy;vUv=xy;vBack=axis.z;vNeck=1.0;
  vFacing=vec3(u,0.0,front);vAxis=axis.x;
  vPosed=axis.xy+vec2(xy.x-uNeckShape.y,0.0);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vPosed,0.0,1.0);
  #else
  vec3 axis=axisAt(position.y);vAxis=axis.x;
  float w=1.0-aNeck;vBack=position.z;vNeck=aNeck;
  float depth=position.z+formDepth(position.xy,position.z,w);
  vec3 rest=vec3(solidXY(position.xy,depth),depth);
  float shade;
  vec3 p=twistNeck(bendNeck(rest,w,1.0),leanNeck(rest,w),shade);
  p.xy=photoXY(p.xy,p.z);
  p.xy=neckProjection(position,p.xy,aNeck,axis);
  vFacing=bendNeck(normal,w,0.0);
  vRestXY=position.xy;vPosed=p.xy;vUv=position.xy;
  // Depth as the head has it, without moving the point on the screen.
  float far=max(cameraPosition.z,100.0),z=clamp(p.z+40.0,-80.0,160.0),s=(far-z)/far;
  gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(cameraPosition.xy+(p.xy-cameraPosition.xy)*s,z,1.0);
  #endif
 }`;
const neckMeshFragment=()=>perspectiveShader+`
 uniform sampler2D uPhotoTex,uShadowTex,uNeckSkin,uClothTex;
 varying float vAxis;
 uniform float uShowBust,uChinY,uJawZ,uNeckRoom;
 uniform vec4 uNeckShape;
 uniform vec2 mouth,uNeckX,uNeckSides;
 uniform vec4 expression;
 uniform vec3 uPoseShift;
 varying vec2 vUv,vRestXY,vPosed;
 varying vec3 vFacing;
 varying float vBack,vNeck;
 ${jawShader}
 ${jawShadeShader}
 ${neckMuscleShader}
 // Hair here or within a few millimetres.
 float matteNear(vec2 uv){
  if(uMatteOn<0.5)return 0.0;
  float m=matteAt(uv).r;
  for(int i=0;i<8;i++){float a=float(i)*0.7854;m=max(m,matteAt(uv+uMmToUv*(vec2(cos(a),sin(a))*6.0)).r);}
  return m;
 }
 void main(){
  float longLock=vPosed.x<vAxis?uLongHair.x:uLongHair.y;
  float side=vPosed.x<vAxis?uSideHair.x:uSideHair.y;
  float up=vPosed.y-uChinY;
  float exposed=1.0-max(longLock,side);
  float back=max(longLock,side*smoothstep(-33.0,-17.0,up))*jawReach(vPosed.x-vAxis);
  exposed*=jawReach(vPosed.x-vAxis);
  #ifdef THROAT
  back=max(back,exposed);
  #else
  back=max(back,exposed*smoothstep(-9.0,4.0,up));
  #endif
  // The fringe of a bob ends just above the collar. Fill under its
  // tips, then taper back inside the photographed collar at the base.
  float tips=side*(0.055+0.15*(1.0-smoothstep(0.0,22.0,up)));
  // Under long hair, ease into the shoulder over a wider band so the
  // contour stays tangent to the collar as the chin moves past it.
  float flare=mix(1.0-smoothstep(-32.0,6.0,up),1.0-smoothstep(-35.0,18.0,up),longLock);
  float radius=uNeckShape.x*(0.97+tips+0.065*smoothstep(7.0,34.0,up)+0.16*flare);
  // On an exposed side use one smooth silhouette for mesh and throat.
  // It reaches the collar and narrows towards the underside of the jaw.
  float edge=vPosed.x<vAxis?uNeckSides.x:uNeckSides.y;
  float base=uNeckShape.x*(1.0-smoothstep(-29.0,8.0,up));
  radius=mix(radius,edge+1.0-5.0*smoothstep(8.0,42.0,up)-10.0*smoothstep(30.0,59.0,up),exposed);
  float tail=vPosed.x<vAxis?uRearHair.x:uRearHair.y;
  radius+=mix(0.04,0.23,tail*exposed)*base;
  // Keep the base inside the open collar even when the chin lifts.
  float collar=exposed*(1.0-tail)*(1.0-smoothstep(6.0,52.0,up));
  radius=mix(radius,edge+1.3-2.8*smoothstep(9.0,32.0,up),collar);
  float rim=abs(vPosed.x-mix(vAxis,uNeckShape.y,collar))-radius;
  #ifdef THROAT
  if(back<0.005||rim>1.0)discard;
  #endif
  vec2 uv=uvOf(vRestXY),gx=dFdx(uv),gy=dFdy(uv);
  vec4 photo=photoGrad(uv,gx,gy),own=texture2D(uNeckSkin,vec2(uv.x,1.0-uv.y));
  vec3 j=jawAt(vRestXY);
  float hidden=uMatteOn>0.5?matteAt(uv).g:hairAt(uv).a;
  float known=own.a*(1.0-smoothstep(0.02,0.35,hidden))*photo.a;
  vec3 n=normalize(vFacing);
  // Seen edge on, a pixel of the photograph would be drawn out into a streak.
  known*=smoothstep(0.22,0.60,n.z);
  // Pores of the open part of the neck, mirrored over the rest of it.
  float width=uNeckX.y-uNeckX.x,mid=0.5*(uNeckX.x+uNeckX.y);
  vec2 size=vec2(min(18.0,width*0.4),uNeckRoom*0.34),tile=size-abs(mod(vRestXY,2.0*size)-size);
  vec2 grainUv=uvOf(vec2(mid,uChinY-0.65*uNeckRoom)+tile-0.5*size);
  vec3 fine=photoGrad(grainUv,gx,gy).rgb-photoGrad(grainUv,gx*3.0,gy*3.0).rgb;
  // Made-up skin gets its roundness from the mesh.
  // The underside of the chin overlaps the throat. Its grazing normals
  // would draw a second contour across the moving shadow.
  float sideShade=0.26*(1.0-smoothstep(-0.25,0.55,n.z));
  vec3 made=(own.rgb+clamp(fine,-0.015,0.015))*(1.0-mix(0.08,sideShade,smoothstep(0.15,0.85,vNeck)));
  vec4 tex=vec4(mix(made,photo.rgb/jawShade(j.x,j.z,0.0).rgb,known),1.0);
  vec3 shade=vec3(1.0);j.y=1.0;float restore=1.0;
${castShadow}
  float bust=mix(smoothstep(uChinY-19.0,uChinY-1.0,vRestXY.y),1.0,uShowBust);
  vec2 cloth=texture2D(uClothTex,vec2(uv.x,1.0-uv.y)).rg;
  #ifdef THROAT
  // This support surface can extend beyond the photograph on tight crops.
  if(min(uv.x,uv.y)<=0.0||max(uv.x,uv.y)>=1.0)discard;
  float alpha=back*(1.0-smoothstep(-1.2,1.0,rim))*bust*smoothstep(-40.0,-20.0,up)*(1.0-smoothstep(56.0,70.0,up));
  alpha*=1.0-longLock*cloth.g;
  #else
  // The picture ends it at rest; behind the ear it runs out under the hair.
  vec2 frame=step(vec2(0.002),uv)*step(uv,vec2(0.998));
  // Under hair and beside it the mesh has the better outline.
  // Not beside a ponytail: there the outline of the head is in plain sight.
  float under=smoothstep(0.1,0.6,matteNear(uv))*smoothstep(0.3,0.8,max(matteAt(uv+uMmToUv*vec2(0.0,-24.0)).r,matteAt(uv+uMmToUv*vec2(sign(vRestXY.x-uNeckShape.y)*6.0,-24.0)).r));
  float alpha=max(under,smoothstep(0.35,0.75,photo.a))*bust*frame.x*frame.y*(1.0-smoothstep(-0.5,1.5+3.0*under,abs(vRestXY.x-uNeckShape.y)-uNeckShape.x*(1.15+0.10*under+0.7*(1.0-smoothstep(0.15,0.55,vNeck))-0.55*(1.0-0.8*under)*smoothstep(8.0,56.0,vRestXY.y-uChinY)+0.6*(1.0-smoothstep(-48.0,-16.0,vRestXY.y-uChinY)))))
   *(1.0-smoothstep(uChinY+22.0,uChinY+40.0,vRestXY.y)*smoothstep(8.0,30.0,-vBack));
  alpha*=1.0-max(cloth.g,smoothstep(0.9,1.0,cloth.r)*smoothstep(12.0,28.0,-vBack));
  // Beside the cheek, above the corner of the jaw as it stands now, there is no neck.
  // Where the outline of the jaw is not certain, the sides of the neck stay with the face.
  // Overlap the feathered face mask by the jaw, tapering back to the
  // normal neck outline away from contact.
  float reach=jawReach(moved.z),contact=1.0-smoothstep(0.0,12.0,moved.x);
  float corner=mix(0.80,1.24+0.24*contact,reach)+0.65*under;
  alpha*=mix(1.0,smoothstep(-0.04,0.40,n.z),under*smoothstep(2.0,10.0,moved.x)*smoothstep(0.4,0.9,vNeck));
  alpha*=1.0-smoothstep(corner,corner+0.18,abs(moved.z));
  alpha*=1.0-back*smoothstep(-44.0,-22.0,up)*max(1.0-smoothstep(0.08,0.7,vNeck),smoothstep(-9.0,-2.0,rim));
  #endif
  // Soften the turn into the hair. Keep the gradient attached to the
  // same projected outline on both surfaces, including under the chin.
  float roundness=back*smoothstep(-40.0,-18.0,up)*smoothstep(-21.0,0.0,rim);
  tex.rgb*=1.0-roundness*(0.13+0.14*smoothstep(-6.0,0.0,rim));
  // Continue the muscle shading through the hidden part of the throat.
  float t=pow(clamp(1.0+(up-4.0)/50.0,0.0,1.0),0.8);
  vec2 muscle=neckMuscle((vPosed.x-vAxis)/max(1.0,radius),t,radius);
  tex.rgb*=1.0+muscle.y*(1.0-smoothstep(0.0,20.0,up));
  if(alpha<0.01)discard;
  gl_FragColor=vec4(tex.rgb,alpha);
  #include <colorspace_fragment>
 }`;
// Hair hanging behind the neck. It stays with the neck when the hair in front turns away
// with the head, or the background would show between the two.
const coreFragmentShader=()=>`
 uniform sampler2D uCoreTex;
 uniform float uShowBust,uChinY,uMatteOn;
 uniform mat3 uPoseMat;
 varying vec2 vUv,vRestXY;
 void main(){
  vec4 core=texture2D(uCoreTex,vec2(vUv.x,1.0-vUv.y));
  // The outline of the hair travels this far over the neck and the shoulders.
  float clear=2.6+24.0*length(uPoseMat[2].xy)+16.0*abs(uPoseMat[0].y);
  float alpha=uMatteOn*smoothstep(clear-0.9,clear+0.9,core.a*${CORE_MM.toFixed(1)})*mix(smoothstep(uChinY-19.0,uChinY-1.0,vRestXY.y),1.0,uShowBust);
  if(alpha<0.01)discard;
  gl_FragColor=vec4(core.rgb,alpha);
  #include <colorspace_fragment>
 }`;
const curtainFragmentShader=perspectiveShader+`
 uniform sampler2D uPhotoTex;
 uniform float uShowBust,uChinY;
 uniform vec4 uNeckShape;
 uniform sampler2D uRearRows;
 varying vec2 vRestXY;
 ${jawShader}
 void main(){
  if(uMatteOn<0.5||uNeckShape.x<=0.0)discard;
  float u=abs(vRestXY.x-uNeckShape.y)/uNeckShape.x;
  float side=vRestXY.x<uNeckShape.y?-1.0:1.0,down=uChinY-vRestXY.y;
  float longLock=side<0.0?uLongHair.x:uLongHair.y;
  float shortLock=side<0.0?uSideHair.x:uSideHair.y;
  if(longLock+shortLock<0.5)discard;
  // Render behind both the moving neck and the clothing. Reuse real
  // strands along each row, reflecting them into the occluded area.
  // Mirror the vertical coordinate too. Always use the boundaries
  // measured at the sampled height, never those from a different row.
  float height=mix(17.0,42.0,longLock);
  float phase=(down+30.0)/height;
  float sourceY=height*(0.5-0.5*cos(3.141593*phase))-30.0;
  vec4 row=texture2D(uRearRows,vec2(side<0.0?0.25:0.75,(sourceY+${HAIR_TOP.toFixed(1)}+0.5)/${HAIR_ROWS.toFixed(1)}));
  float x=abs(vRestXY.x-uNeckShape.y);
  float below=max(0.0,down-12.0),span=max(1.0,row.w);
  float r=x-0.30*below*longLock;
  float sampleX=row.y-abs(mod(r-row.x,2.0*span)-span);
  sampleX=mix(row.x+0.5*span,sampleX,0.86);
  vec2 src=uvOf(vec2(uNeckShape.y+side*sampleX,uChinY+row.z));
  vec4 strand=texture2D(uPhotoTex,src);
  if(matteAt(src).r<0.65){
   // Do not repeat a rim of skin or an earring in the extension.
   src=uvOf(vec2(uNeckShape.y+side*0.5*(row.x+row.y),uChinY+row.z));
   strand=textureLod(uPhotoTex,src,0.0);
  }
  float inside=smoothstep(0.12,0.43,u)*smoothstep(-81.0,-62.0,down);
  float limit=max(row.y,1.72*uNeckShape.x);
  float outside=1.0-smoothstep(limit-7.0,limit+1.0,r);
  // The original hair owns the outside contour. Keep the hidden layer
  // well inside it even where a row is interrupted by an earring.
  outside*=1.0-smoothstep(1.55,1.84,u-1.3*smoothstep(-22.0,48.0,down));
  float bust=mix(smoothstep(-19.0,-1.0,-down),1.0,uShowBust);
  float alpha=inside*outside*bust*smoothstep(2.0,9.0,span)*strand.a;
  if(shortLock>0.5){
   // Tuck the backing inside the moving tips when the chin rises.
   float lift=clamp(-uPoseMat[1].z*22.0,-5.0,7.0);
   float base=down+lift+6.0+8.0*smoothstep(0.96,1.42,u);
   // The hair goes with the head. On the side it moves out to, it opens towards the
   // collar, and the hair at the back of the neck shows there down to the tips.
   base-=8.0*smoothstep(0.02,0.14,side*uPoseMat[2].x)*(1.0-smoothstep(1.2,1.45,u));
   alpha*=(1.0-smoothstep(-5.0,3.0,base))*(1.0-smoothstep(1.48,1.70,u));
  }
  if(alpha<0.01)discard;
  float shadow=mix(0.58,1.0,smoothstep(row.x-10.0,row.x+3.0,r));
  gl_FragColor=vec4(strand.rgb*shadow,alpha);
  #include <colorspace_fragment>
 }`;
const neckFragmentShader=perspectiveShader+`
 uniform vec3 uNeckTones[13];
 uniform float uGrainDepth;
 uniform sampler2D uPhotoTex;
 uniform float uShowBust,uChinY,uJawZ;
 uniform vec4 uNeckShape;
 uniform vec2 uBehind;
 varying float vMuscle;
 uniform vec2 uNeckX,mouth;
 uniform float uNeckRoom,uBreath;
 uniform sampler2D uClothTex;
 uniform vec4 expression;
 uniform vec3 uPoseShift;
 varying vec2 vUv,vRestXY,vPosed;
 ${jawShader}
 uniform sampler2D uShadowTex;
 // The photograph with skin where hair lies over it.
 vec4 skinAt(vec2 uv,vec2 gx,vec2 gy){
  vec4 c=photoGrad(uv,gx,gy);
  if(uMatteOn>0.5){c.rgb=mix(c.rgb,textureLod(uUnderTex,vec2(uv.x,1.0-uv.y),0.0).rgb,matteAt(uv).g);}
  return c;
 }
 ${jawShadeShader}

 void main(){
  vec3 j=jawAt(vRestXY);
  bool column_=uMatteOn>0.5&&uNeckShape.x>0.0;
  float reach_=column_?jawReach(j.z):0.0;
  vec4 open=j.z<0.0?uBareL:uBareR;
  float cap=open.w+(uGrainDepth>0.0?44.0:9.0);
  if(open.x>0.0?vRestXY.y>cap:abs(j.z)>(reach_>0.5?1.95:1.44)||j.x<-40.0)discard;
  if(column_)j.y=max(j.y,reach_*smoothstep(0.9,1.2,abs(j.z)));
  // Behind the chin the photo shows the chin itself. Continue the neck upward
  // from the skin right below the jaw; beside the neck, continue what is there.
  vec2 uv=vUv,gx=dFdx(vUv),gy=dFdy(vUv);
  // Keep the sampling depth continuous across the neck. The shadow
  // confidence varies sharply near the ears and would leave diagonal bands.
  float lip=mix(1.2,0.5*uNeckRoom,1.0-smoothstep(1.04,1.37,abs(j.z)))
            *(1.0-smoothstep(1.37,1.43,abs(j.z)));
  // Always sample outside the photographed chin. Interpolating the sample
  // position through the jaw edge leaves a second chin at small upward tilts.
  float turn=length(uPoseMat[2].xy)+0.6*expression.x;
  float motion=smoothstep(0.0,0.12,turn);
  // The narrow contact band is covered at every pose. The head never comes back to the
  // photographed place to the hair's breadth, and the rim of the chin in the picture
  // would flash up as a second one each time it passes there. Leave the rest of the neck
  // stable during breathing and small idle movements.
  float contact=(1.0-smoothstep(0.0,5.0,j.x))*(1.0-smoothstep(open.x>0.0?1.2:0.55,open.x>0.0?1.5:0.95,abs(j.z)));
  float restore=mix(motion,1.0,contact);
  float under=lip-j.x,from=uNeckRoom*0.42;
  // Past the corner of the jaw the picture shows cheek and ear, never the neck.
  if(open.x>0.0)under=max(under,12.0*smoothstep(-1.0,3.0,vRestXY.y-open.z));
  // Gradients of the unmirrored UV: the mirror seam must not pick a tiny mip.
  vec4 tex=photoGrad(uv,gx,gy);
  if(uMatteOn>0.5){
   tex.rgb=mix(tex.rgb,textureLod(uUnderTex,vec2(uv.x,1.0-uv.y),0.0).rgb,matteAt(uv).g*smoothstep(0.0,0.65,j.y));
  }else{
   // The hair itself moves with the head; do not leave a second copy down here.
   vec4 hair=hairAt(uv);
   tex.rgb=mix(tex.rgb,hair.rgb,smoothstep(0.0,0.4,hair.a)*j.y*clamp(length(uPoseMat[2].xy)*28.0+expression.x*8.0,0.0,1.0));
  }
  // Both sources lose their photographed shadow first, so only skin is mixed.
  vec3 shade=jawShade(j.x,j.z,0.0).rgb;
  tex.rgb/=shade;
  float patchWeight=0.0;
  if(uGrainDepth>0.0){
   // Replace only the skin exposed by motion. At the old jaw boundary
   // the photograph changes abruptly, so cover that narrow band first.
   float side=smoothstep(0.1,0.55,abs(j.z));
   float room=uGrainDepth;
   float rim=max(side*smoothstep(-min(20.0,room),0.0,vRestXY.y-open.z),1.0-smoothstep(room*0.31,room,j.x));
   // Opening the mouth covers more of the throat. It must not switch
   // the lighting of the whole neck on and off with every syllable.
   float swing=length(vec3(uPoseMat[2].xy,uPoseMat[0].y));
   float reveal=max(smoothstep(0.0,0.012+0.13*smoothstep(0.0,19.0,j.x),swing),1.0-smoothstep(0.0,5.0,j.x));
   patchWeight=max(rim,smoothstep(uJawC.y-14.0,uJawC.y,vRestXY.y))*reveal;
  }else if(under>0.0&&restore>0.0){
   float soft=exp2(min(3.5,1.0+under*0.4)),deep=uNeckRoom*0.28*(1.0-exp(-under/8.0));
   vec2 dir=normalize(vRestXY-uJawC);
   vec4 beside=skinAt(uvOf(vRestXY+dir*(lip+deep-j.x)),gx*soft,gy*soft);
   float width=uNeckX.y-uNeckX.x,mid=0.5*(uNeckX.x+uNeckX.y);
   vec2 p=vec2(mid+clamp(vRestXY.x-mid,-0.5*width+2.0,0.5*width-2.0),vRestXY.y);
   // Beside an open neck: mirrored about the height where it goes in behind the jaw, so
   // that tone and pores run on without a seam.
   float above=max(0.0,vRestXY.y-open.z+3.0);
   if(open.x>0.0&&above>0.0){
    float room=11.0,back=room-abs(mod(above,2.0*room)-room);
    p=vec2(uJawC.x+(vRestXY.x-uJawC.x)*(open.x-1.5)/max(12.0,open.x-0.12*max(above-3.0,0.0)),open.z-3.0-back);
   }
   vec2 down=normalize(vec2((mid-p.x)*0.010,-1.0));
   for(int i=0;i<8;i++){
    float gap=from-jawAt(p).x;
    if(gap>0.0)p+=down*(gap+0.1)/max(0.45,dot(normalize(p-uJawC),down));
   }
   p+=down*deep*(open.x>0.0?1.0-smoothstep(-6.0,0.0,above-0.01):1.0);
   // Tone: a wide average of the neck, so no pore or hair is drawn out into a
   // streak. Sample the grain separately in unwarped neck coordinates.
   vec4 column=vec4(0.0);
   float spread=1.0+1.8*smoothstep(0.0,6.0,under);
   for(int i=-3;i<=3;i++){
    float k=float(i),w=exp(-k*k/4.5);
    column+=w*skinAt(uvOf(p+vec2(k*spread,0.0)),gx*soft,gy*soft);
   }
   column/=3.6944;
   // Mirror a clean central patch at native scale. The colour lookup
   // above converges onto the jaw and would stretch pores into lines.
   vec2 size=vec2(min(18.0,width*0.4),uNeckRoom*0.34);
   vec2 tile=size-abs(mod(vRestXY,2.0*size)-size);
   vec2 q=vec2(mid,uChinY-0.65*uNeckRoom)+tile-0.5*size;
   vec2 grainUv=uvOf(q);
   vec3 fine=photoGrad(grainUv,gx,gy).rgb-photoGrad(grainUv,gx*3.0,gy*3.0).rgb;
   column.rgb+=clamp(fine,-0.015,0.015)*smoothstep(0.0,3.0,under);
   float inside=smoothstep(uNeckX.x-1.6,uNeckX.x+1.2,vRestXY.x)*(1.0-smoothstep(uNeckX.y-1.2,uNeckX.y+1.6,vRestXY.x));
   if(column_)inside=max(inside,reach_*smoothstep(0.7,1.1,abs(j.z)));
   if(open.x>0.0)inside=1.0;
   inside*=smoothstep(0.35,0.75,column.a);
   vec4 fill=mix(beside,column,inside);
   vec3 source=jawAt(p);
   fill.rgb/=jawShade(mix(lip+deep,source.x,inside),mix(j.z,source.z,inside),0.0).rgb;
   // Sampling deeper skin supplies colour only. Its alpha belongs to
   // another part of the portrait, often the wider collar. Keep the
   // neck silhouette and antialiasing at this fragment's original UV.
   tex.rgb=mix(tex.rgb,fill.rgb,restore*smoothstep(0.0,max(0.8,lip*0.62),under));
  }
${castShadow}
  if(patchWeight>0.0){
   float u=clamp((vRestXY.x-uJawC.x)/open.x,-1.0,1.0);
   float x=6.0+6.0*u;
   int i=min(11,int(x));
   vec3 tone=mix(uNeckTones[i],uNeckTones[i+1],x-float(i));
   vec2 size=vec2(22.0,min(13.0,0.45*uGrainDepth));
   // Keep fine texture at native scale even where the hidden sheet stretches.
   vec2 grain=mix(vRestXY,vPosed,0.78);
   grain=mat2(0.8,0.6,-0.6,0.8)*grain;
   vec2 tile=size-abs(mod(grain,2.0*size)-size);
   vec2 at=uvOf(vec2(uJawC.x,uChinY-uGrainDepth+0.5*size.y)+tile-0.5*size);
   vec3 fine=textureLod(uPhotoTex,at,0.0).rgb-textureLod(uPhotoTex,at,1.65).rgb;
   float wideShadow=1.0-smoothstep(0.0,0.24,length(uPoseMat[2].xy));
   float contact=0.30*exp(-d/4.0)+(0.48+0.08*wideShadow)*exp(-d*d/380.0);
   float up=smoothstep(uChinY-20.0,uChinY+36.0,vRestXY.y);
   tone*=1.28-0.15*up-0.47*pow(abs(u),3.0)-0.08*wideShadow;
   vec3 made=(tone+clamp(fine,-0.042,0.042))*(1.0-contact*vec3(0.85,1.0,1.08));
   tex.rgb=mix(tex.rgb,made,patchWeight);
  }
  float collarLift=4.5*smoothstep(20.0,44.0,abs(vRestXY.x))*(1.0-smoothstep(56.0,82.0,abs(vRestXY.x)));
  float bust=mix(smoothstep(uChinY-19.0+collarLift,uChinY-1.0+collarLift,vRestXY.y),1.0,uShowBust);
  tex=swayed(tex,vUv);
  float alpha=tex.a*bust;
  // Behind the jaw the neck goes on up as wide as it is below.
  if(open.x>0.0){
   // Taper into the head behind the ear. The alpha of the original
   // cheek would leave a second silhouette when it turns away.
   float up=vRestXY.y-open.z;
   float far=abs(vRestXY.x-uJawC.x)-open.x+0.9+1.8*smoothstep(-6.0,25.0,up)
             +13.0*smoothstep(open.w-16.0,open.w+43.0,vRestXY.y);
   // Less light reaches in behind the jaw and under the ear.
   tex.rgb*=1.0-0.27*restore*smoothstep(-5.0,28.0,up);
   alpha=mix(alpha,1.0-smoothstep(-0.45,0.45,far),smoothstep(-7.0,0.0,up));
   alpha*=1.0-smoothstep(cap-9.0,cap,vRestXY.y);
   alpha*=mix(tex.a,1.0,restore);
  }
  // Skin made up under the hair belongs to the neck only as far as the neck is wide.
  // Beside it lies what the photograph shows there: the hair behind, or nothing.
  if(uMatteOn>0.5&&uNeckShape.x>0.0){
   float u=(vRestXY.x-uNeckShape.y)/uNeckShape.x,up=vRestXY.y-uNeckShape.z;
   // Wider towards the shoulders, narrower where it goes in behind the ear.
   float flare=0.55*(1.0-smoothstep(-34.0,-6.0,up))-0.38*smoothstep(22.0,52.0,up);
   float beyond=reach_*smoothstep(1.0,1.10,abs(u)-flare),hidden=matteAt(vUv).g;
   float back=u<0.0?uBehind.x:uBehind.y;
   tex.rgb=mix(tex.rgb,photoGrad(vUv,gx,gy).rgb,beyond*hidden*back);
   float corner=mix(1.15,1.34,hidden*back);
   alpha*=1.0-beyond*max(smoothstep(corner,corner+0.14,abs(j.z)),(1.0-back)*hidden);
  }
  // Keep clothing over the fitted neck. A photographed strip of skin
  // on this layer would slide against the projected silhouette.
  if(uMeshNeck>0.5){
   float away=smoothstep(0.004,0.045,length(uPoseMat[2].xy)+0.6*abs(uPoseMat[0].y));
   float keep=texture2D(uClothTex,vec2(vUv.x,1.0-vUv.y)).r;
   // Further down the chest hardly moves with the head and the picture will do.
   keep=max(keep,1.0-smoothstep(uChinY-58.0,uChinY-38.0,vRestXY.y));
   float rear=vRestXY.x<uJawC.x?uRearHair.x:uRearHair.y;
   float separate=neckCover(vRestXY.x-uJawC.x);
   alpha*=mix(1.0,keep,max(away,separate));
   // The original rear lock already supplies these texels. Discard
   // the inpainted collar extending under it on the clothing layer.
   alpha*=1.0-rear*reach_*smoothstep(0.1,0.9,matteAt(vUv).r);
  }
  if(alpha<0.01)discard;
  gl_FragColor=vec4(tex.rgb*(1.0+vMuscle),alpha);
  #include <colorspace_fragment>
 }`;

// ---------------------------------------------------------------------------
// Upper lashes as strands of their own
//
// In the open eye they belong to the photograph. As soon as the lid comes down, thin
// ribbons take over: they are rooted in the edge of the lid, turn with it about the
// eyeball and are seen through the lens of the photograph like the rest of the head.
// Halfway they point at the viewer and look short, but never vanish.
// ---------------------------------------------------------------------------
const LASHES=96,LASH_STEPS=9;
// where: along the lid (0 nose, 1 temple), along the hair, edge of the ribbon, eye (-1, 1)
// hair: length mm, height and side it leans to (rad), how far the root lies from the edge
function lashStrands(){
 const n=LASHES*2*LASH_STEPS*2,where=new Float32Array(n*4),hair=new Float32Array(n*4),index=[];
 let v=0;
 for(const side of [-1,1]){
  let seed=side<0?48271:91813;
  const rand=()=>((seed=(seed*16807)%2147483647)/2147483647);
  // Hairs stand in small bunches whose tips lean together.
  const bunch=Array.from({length:28},()=>[rand()-0.5,rand()-0.5,0.82+0.3*rand()]);
  for(let i=0;i<LASHES;i++){
   const f=(i+0.15+0.7*rand())/LASHES,at=f*27.999,b=bunch[Math.floor(at)],off=at%1-0.5;
   // Short beside the nose, longest outside the middle.
   const length=(6.0+2.6*rand())*b[2]*(0.34+0.78*smooth01(0,0.60,f))*(1-0.22*smooth01(0.86,1,f));
   const up=0.24*b[0]+0.20*(rand()-0.5),aside=0.16*b[1]-0.20*off+0.10*(rand()-0.5),root=0.22*(rand()-0.5);
   for(let k=0;k<LASH_STEPS;k++)for(const edge of [-1,1]){
    where.set([f,k/(LASH_STEPS-1),edge,side],v*4);hair.set([length,up,aside,root],v*4);
    if(k&&edge>0)index.push(v-3,v-2,v-1,v-1,v-2,v);
    v++;
   }
  }
 }
 return {where,hair,index:new Uint16Array(index)};
}
// How far the skin around an eye stands out, as a smooth surface over its own
// millimetres: c0+c1*x+c2*y+c3*xx+c4*yy+c5*xy. pose holds the depth of each vertex.
function lidDepth(uv,pose,centre,axes){
 const [a,b,c,d]=axes,det=a*d-b*c,M=Array.from({length:6},()=>new Float64Array(7));
 if(!(Math.abs(det)>1e-12))return null;
 let count=0;
 for(let i=0;i<uv.length/2;i++){
  const u=uv[i*2]-centre[0],v=uv[i*2+1]-centre[1],x=(d*u-c*v)/det,y=(a*v-b*u)/det;
  if(Math.abs(x)>22||Math.abs(y)>15)continue;
  const q=[1,x,y,x*x,y*y,x*y],z=pose[i*2];count++;
  for(let r=0;r<6;r++){for(let k=0;k<6;k++)M[r][k]+=q[r]*q[k];M[r][6]+=q[r]*z}
 }
 if(count<12)return null;
 for(let r=0;r<6;r++)M[r][r]*=1+1e-6;
 for(let k=0;k<6;k++){
  let m=k;for(let r=k+1;r<6;r++)if(Math.abs(M[r][k])>Math.abs(M[m][k]))m=r;
  [M[k],M[m]]=[M[m],M[k]];
  if(Math.abs(M[k][k])<1e-9)return null;
  for(let r=0;r<6;r++){if(r===k)continue;const f=M[r][k]/M[k][k];for(let q=k;q<7;q++)M[r][q]-=f*M[k][q]}
 }
 return M.map((row,i)=>row[6]/row[i]);
}
const lashVertexShader=()=>perspectiveShader+neckPoseShader+`
 attribute vec4 aWhere,aHair;
 uniform vec4 eyes,axes,expression,eyeL,eyeR,uCornerL,uCornerR,uEndL,uEndR,uMoodMore;
 uniform vec3 uTopL,uBotL,uCloseL,uTopR,uBotR,uCloseR,uHeadX,uHeadY,uLidZL[2],uLidZR[2];
 uniform vec2 gaze,uLashInk;
 uniform vec3 uLidLook;
 uniform sampler2D uEyeAtlas,uLidMask;
 varying vec3 vStrand; // across in mm, along, opacity
 ${lidCurveShader}
 // Where a point beside the root is seen on the plane of the portrait.
 vec2 seenAt(vec2 root,float z,vec3 off,vec2 centre,float size){
  vec3 at=vec3(centre+mat2(axes.xy,axes.zw)*root,1.0);
  vec2 d=mat2(axes.xy,axes.zw)*off.xy;
  z+=formDepth(vec2(dot(uHeadX,at),dot(uHeadY,at)),z,1.0);
  vec3 p=vec3(solidXY(vec2(dot(uHeadX,at),dot(uHeadY,at)),z),z);
  p+=vec3(dot(uHeadX.xy,d),dot(uHeadY.xy,d),off.z*size);
  p=bendNeck(p,1.0,1.0);
  return photoXY(p.xy,p.z);
 }
 void main(){
  float side=aWhere.w,f=aWhere.x,t=aWhere.y;
  bool left=side<0.0;
  vec4 cal=left?eyeL:eyeR,ends=left?uEndL:uEndR,corner=left?uCornerL:uCornerR;
  vec2 centre=left?eyes.xy:eyes.zw;
  float ink=left?uLashInk.x:uLashInk.y;
  float shut=max(expression.z,left?0.0:uMoodMore.y),b=max(shut,clamp(gaze.y*0.32,0.0,0.10));
  vStrand=vec3(0.0);
  float show=smoothstep(0.04,0.18,b);
  if(show<=0.0){gl_Position=vec4(2.0,2.0,2.0,1.0);return;}
  float x=mix(ends.x+side*3.2,ends.z-side*0.2,f);
  show*=smoothstep(-0.02,0.14,f);
  vec4 rims=lidRims(x,side,cal,left?uTopL:uTopR,left?uBotL:uBotR,left?uCloseL:uCloseR,corner,ends);
  vec2 root=vec2(x,mix(rims.w,rims.z,b)+0.10+aHair.w);
  // Hair hanging over the corner, or a place kept by hand, stays in front.
  vec2 cell=clamp((root-vec2(-24.0,-14.0))/vec2(48.0,28.0),vec2(0.002),vec2(0.998));
  float row=left?0.0:1.0,free=texture2D(uEyeAtlas,vec2((3.0+cell.x)/${EYE_COLS}.0,(row+cell.y)*0.5)).a;
  vec2 m=(root-vec2(-26.0,-20.0))/vec2(52.0,36.0),hand=textureLod(uLidMask,vec2((row+clamp(m.x,0.003,0.997))*0.5,m.y),0.0).rg;
  show*=mix(free,1.0,hand.x)*(1.0-hand.y);
  // The lid turns by about sixty degrees until it is shut. The hair itself curls up.
  // It passes the line of sight early, so that half shut they already hang over the iris.
  float curl=0.62,turn=mix(0.40,-0.84,1.0-pow(1.0-b,1.8))+aHair.y*1.15;
  float az=mix(-0.22,0.86,smoothstep(0.0,1.0,f))+aHair.z;
  float len=aHair.x*mix(0.72,1.0,ink)*mix(0.75,1.0,min(1.0,uLidLook.x))*mix(0.80,1.0,smoothstep(0.05,0.30,b));
  vec3 zx=left?uLidZL[0]:uLidZR[0],zq=left?uLidZL[1]:uLidZR[1];
  float z=zx.x+zx.y*root.x+zx.z*root.y+zq.x*root.x*root.x+zq.y*root.y*root.y+zq.z*root.x*root.y;
  float size=length(vec2(dot(uHeadX.xy,axes.xy),dot(uHeadY.xy,axes.xy)));
  vec2 at[2];
  float t0=min(t,0.92);
  for(int i=0;i<2;i++){
   float k=i==0?t0:t0+0.08,fwd=(sin(turn+curl*k)-sin(turn))/curl,up=(cos(turn)-cos(turn+curl*k))/curl;
   at[i]=seenAt(root,z,len*vec3(side*sin(az)*fwd,-up,cos(az)*fwd),centre,size);
  }
  vec2 dir=at[1]-at[0],p=t>0.92?at[1]:at[0];
  float seen=length(dir);
  dir=seen>1e-4?dir/seen:vec2(side,0.0);
  const float ROOM=0.45;
  p+=vec2(-dir.y,dir.x)*aWhere.z*ROOM;
  vStrand=vec3(aWhere.z*ROOM,t,show*mix(0.62,1.0,ink)*min(1.0,uLidLook.x));
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,0.0,1.0);
 }`;
// Thinner than a pixel, a hair turns fainter instead of breaking into dots.
const lashFragmentShader=`
 uniform vec3 uLidLook;
 varying vec3 vStrand;
 void main(){
  float half_=mix(0.092,0.020,smoothstep(0.15,1.0,vStrand.y))*mix(0.85,1.25,clamp(uLidLook.x-0.5,0.0,1.0));
  float px=max(1e-4,fwidth(vStrand.x)),cover=clamp((half_-abs(vStrand.x))/px+0.5,0.0,1.0)*min(1.0,2.0*half_/px);
  float a=cover*vStrand.z*(1.0-0.35*smoothstep(0.55,1.0,vStrand.y));
  if(a<0.004)discard;
  gl_FragColor=vec4(mix(vec3(0.022,0.014,0.012),vec3(0.060,0.036,0.028),vStrand.y),a);
  #include <colorspace_fragment>
 }`;
// The mesh for a portrait, or null if the surface around the eyes is unknown.
function lashMesh(T,features,uv,pose,uniforms){
 if(!features||!(uniforms.uHasEyeAtlas?.value))return null;
 const z=[0,1].map(e=>lidDepth(uv,pose,features.eyes.slice(e*2,e*2+2),features.axes));
 if(!z[0]||!z[1])return null;
 const {where,hair,index}=lashStrands(),geometry=new T.BufferGeometry(),pair=c=>[new T.Vector3(...c.slice(0,3)),new T.Vector3(...c.slice(3))];
 geometry.setIndex(new T.BufferAttribute(index,1));
 // Three.js counts vertices by position; the real one comes from the shader.
 geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(where.length/4*3),3));
 geometry.setAttribute('aWhere',new T.BufferAttribute(where,4));
 geometry.setAttribute('aHair',new T.BufferAttribute(hair,4));
 const material=new T.ShaderMaterial({transparent:true,depthTest:false,depthWrite:false,side:T.DoubleSide,
  uniforms:{...uniforms,uLidZL:{value:pair(z[0])},uLidZR:{value:pair(z[1])}},vertexShader:lashVertexShader(),fragmentShader:lashFragmentShader});
 const mesh=new T.Mesh(geometry,material);
 mesh.renderOrder=5;mesh.frustumCulled=false;
 return mesh;
}

// The edges of the lids. Shared by the picture of the eye and the lashes in front of it.
const lidCurveShader=`
 // A fitted lid curve, led into the real corners of the eye (inner xy, outer xy)
 // and level beyond them. Mirrors meet() in analyzeEye.
 float lidLine(vec3 c,float x,float cx,float side,vec4 corner,bool bow){
  bool nose=(x-cx)*side<0.0;
  vec2 k=nose?corner.xy:corner.zw;
  float reach=abs(k.x-cx),d=min(abs(x-cx),reach),s=sign(x-cx),from=c.z>0.0?6.0:nose?1.5:4.0;
  if(d<=from)return dot(c,vec3(1.0,x-cx,(x-cx)*(x-cx)));
  float span=reach-from,t=(d-from)/span,a=1.0-t,f=s*from;
  float q=dot(c,vec3(1.0,f,f*f)),m=s*(c.y+2.0*c.z*f)*span;
  if(bow){
   // Past the end it runs on for a little in the same direction.
   float past=max(0.0,abs(x-cx)-reach),e=k.y-q;
   return q+m*t+(e-m)*t*t+(2.0*e-m)/span*1.6*(1.0-exp(-past/1.6));
  }
  return q*(1.0+2.0*t)*a*a+m*t*a*a+k.y*t*t*(3.0-2.0*t)-(nose?1.0:0.42)*(k.y-q)*t*t*a;
 }
 float lidLine(vec3 c,float x,float cx,float side,vec4 corner){return lidLine(c,x,cx,side,corner,false);}
 // Edge of the open upper lid, of the lower lid, the line on which they meet, and where
 // the upper lid starts from (mm, y down).
 vec4 lidRims(float x,float side,vec4 eyeCal,vec3 topC,vec3 botC,vec3 closeC,vec4 corner,vec4 ends){
  float xLat=(x-eyeCal.x)*side,outer=xLat-max(abs(corner.z-eyeCal.x),abs(ends.z-eyeCal.x));
  float topRim=lidLine(topC,x,eyeCal.x,side,corner),botRim=lidLine(botC,x,eyeCal.x,side,corner);
  float contactY=lidLine(closeC,x,eyeCal.x,side,ends,true);
  // Past its own ends the closing line settles into the corner of the photograph,
  // or a moved point would leave a step in the skin beside the eye.
  contactY=mix(contactY,clamp(contactY,topRim,max(topRim,botRim)),max(smoothstep(0.0,3.0,-xLat-abs(ends.x-eyeCal.x)),smoothstep(2.0,10.0,xLat-abs(ends.z-eyeCal.x))));
  float wingLift=(1.0-smoothstep(-1.5,2.5,outer))*0.7*smoothstep(eyeCal.z*0.7,eyeCal.z+6.5,xLat);
  return vec4(topRim,botRim,contactY,min(topRim,contactY)-wingLift);
 }
`;
const featureShader=formShader+jawShader+`
 uniform float uGlossView; // 1 shows the gloss map instead of the skin
 vec2 gPhotoUv,gLidUv;
 uniform sampler2D uEyeAtlas,uLidTex,uLidMask;
 uniform float uLowerShift;
 uniform vec4 uMouth,eyes,axes,expression,eyeL,eyeR,uLidSpan,uCornerL,uCornerR,uEndL,uEndR;
 uniform float uLash3D; // 1: the upper lashes are strands of their own
 uniform vec4 uIrisShade; // how the lid shades the iris: depth and reach, left and right
 uniform vec3 uFoldL,uFoldR; // height of the fold over the edge of the open lid
 uniform vec3 uLidLook; // strength of the lash line, of the volume and of the fold (double eyelid)
 uniform int uLidWrinkleCount;
 uniform float uLidWrinkleDepth;
 uniform vec3 uTopL,uBotL,uCloseL,uTopR,uBotR,uCloseR;
 uniform vec2 mouth,gaze;
 uniform vec3 seamCurve;
 uniform float uSeam[33];
 // The line along which the lips touch in the photograph; t from corner to corner.
 float seamAt(float t){
  float k=clamp((t*0.5+0.5)*32.0,0.0,31.999);int i=int(k);
  return dot(seamCurve,vec3(1.0,t,t*t))+mix(uSeam[i],uSeam[i+1],smoothstep(0.0,1.0,k-float(i)));
 }
 mat2 basis(){return mat2(axes.xy,axes.zw);}
 // Where this pixel lies on the face at rest. Expressions bend the picture here
 // first, so lids and lips keep working inside the bent face.
 vec2 gAt;
 uniform float halfLip,chinDist,pupil,uBrow,uHasEyeAtlas;
 uniform float uLidEffort; // closure from the expression, before automatic blinking
${lidCurveShader} vec2 localAt(vec2 center){return inverse(basis())*(gAt-center);}
 uniform vec4 uMoodBrow; // inner end, outer end, drawn together, one up one down
 uniform vec4 uMoodMouth; // corners down, chin up, sneer, stretch
 uniform vec4 uMoodMore; // eyes wide, one eye shut, one corner up (- left, + right), blush
 uniform float uBite; // the lower lip under the upper teeth
 uniform float uDental; // tongue between the incisors
 uniform vec4 uCrease[12]; // the smile fold every 5 mm from 44 mm above the mouth: distance from the middle left and right, depth left and right
 uniform vec4 uSmileMove; // pull of a smile, 1 as usual: corners out, corners up, cheeks up, the fold
 // Signed distance to that fold (cheek positive), its slope and its depth.
 vec3 creaseAt(vec2 m){
  float k=clamp((m.y+44.0)/5.0,0.0,10.999);int i=int(k),j=m.x<0.0?0:1;
  float f=k-float(i),a=uCrease[max(0,i-1)][j],b=uCrease[i][j],c=uCrease[i+1][j],d=uCrease[min(11,i+2)][j];
  float x=b+0.5*f*(c-a+f*(2.0*a-5.0*b+4.0*c-d+f*(3.0*(b-c)+d-a)));
  float slope=0.1*(c-a+f*(2.0*(2.0*a-5.0*b+4.0*c-d)+f*3.0*(3.0*(b-c)+d-a)));
  float ends=smoothstep(-48.0,-43.0,m.y)*(1.0-smoothstep(9.0,13.0,m.y));
  return vec3((abs(m.x)-x)/sqrt(1.0+slope*slope),slope,mix(uCrease[i][j+2],uCrease[i+1][j+2],f)*ends);
 }
 float foldPull(float x){ // the control scales contraction, including the one-sided smirk
  float lift=max(expression.y,0.85*uMoodMouth.z)+0.65*max(0.0,uMoodMore.z*sign(x))*smoothstep(0.0,8.0,abs(x));
  return smoothstep(0.02,0.95,lift+0.42*uMoodMouth.w+0.22*uMoodMouth.x);
 }
 // The cheek is pushed over the fold: a strip of skin on either side goes under.
 vec2 tucked(vec2 m){
  float pull=uSmileMove.w*foldPull(m.x);
  if(pull<=0.0||abs(m.y+18.0)>32.0)return vec2(0.0);
  vec3 c=creaseAt(m);
  if(c.z<=0.0||abs(c.x)>12.0)return vec2(0.0);
  float go=0.75*pull*c.z*(c.x/(1.1+abs(c.x)))*exp(-pow(c.x/5.5,2.0));
  return go*vec2(m.x<0.0?-1.0:1.0,-c.y)/sqrt(1.0+c.y*c.y);
 }
 vec2 moodShift(){
  float cheeks=expression.y*uSmileMove.z;
  if(halfLip==0.0||dot(abs(uMoodBrow),vec4(1.0))+dot(abs(uMoodMouth),vec4(1.0))+abs(uMoodMore.z)+cheeks<0.0005)return vec2(0.0);
  mat2 toLocal=inverse(basis());
  vec2 shift=vec2(0.0); // where the skin goes, mm, y down
  vec2 m=toLocal*(vUv-0.5*(eyes.xy+eyes.zw));
  float x=abs(m.x),side=sign(m.x);
  float band=smoothstep(-6.8,-13.6,m.y)*(1.0-smoothstep(-22.0,-42.0,m.y));
  if(band>0.0&&x<66.0){
   float inner=1.0-smoothstep(12.0,36.0,x),outer=smoothstep(24.0,44.0,x)*(1.0-smoothstep(50.0,65.0,x)),all=1.0-smoothstep(48.0,65.0,x);
   float lift=uMoodBrow.x*(uMoodBrow.x>0.0?4.4:3.2)*inner+uMoodBrow.y*(uMoodBrow.y>0.0?3.6:2.4)*outer;
   lift+=uMoodBrow.w*(side>0.0?3.6:-1.7)*all*smoothstep(0.0,14.0,x);
   shift.y-=lift*band;
   shift.x-=uMoodBrow.z*side*2.5*smoothstep(0.0,13.0,x)*(1.0-smoothstep(16.0,42.0,x))*band;
  }
  // The cheeks are drawn up and stand out a little further.
  if(cheeks>0.0&&m.y>4.0){
   vec2 k=(vec2(x,m.y)-vec2(33.0,32.0))/vec2(15.0,12.0);
   shift+=cheeks*vec2(0.5*side,-1.7)*exp(-dot(k,k))*smoothstep(4.0,14.0,m.y);
  }
  vec2 p=toLocal*(vUv-mouth);
  if(p.y>-36.0&&p.y<44.0&&abs(p.x)<halfLip*2.6){
   float c=clamp(p.x/halfLip,-1.0,1.0);
   vec2 n=vec2(p.x,p.y-dot(seamCurve,vec3(1.0,c,c*c)))/halfLip;
   vec2 k=(vec2(abs(n.x),n.y)-vec2(1.0,0.06))/vec2(0.50,0.46);
   float corner=exp(-dot(k,k)),mid=exp(-n.x*n.x/0.30-n.y*n.y/0.20),s=sign(p.x);
   shift.y+=uMoodMouth.x*(3.7*corner-0.9*mid);
   shift.x+=uMoodMouth.x*0.5*s*corner;
   // The chin muscle pushes the lower lip up from below.
   vec2 q=(n-vec2(0.0,0.42))/vec2(0.70,0.36);
   shift.y-=uMoodMouth.y*2.3*exp(-dot(q,q));
   vec2 l=(vec2(abs(n.x),n.y)-vec2(0.46,-0.24))/vec2(0.40,0.26),w=(vec2(abs(p.x),p.y)-vec2(15.0,-23.0))/vec2(9.0,8.5);
   shift.y-=uMoodMouth.z*(2.6*exp(-dot(l,l))+1.9*exp(-dot(w,w)));
   shift+=uMoodMouth.w*vec2(s*3.4,1.0)*corner;
   shift+=max(0.0,uMoodMore.z*s)*vec2(1.2*s,-3.0)*corner;
  }
  // Nothing may be dragged across the jawline.
  if(uJawOn>0.5)shift*=1.0-smoothstep(-12.0,-2.0,jawAt(headOf(vUv)).x)*step(0.0,p.y);
  return -basis()*shift;
 }
 // How far each eye is shut; a wink adds to one of them.
 float shutOf(float side){return max(expression.z,side>0.0?uMoodMore.y:0.0);}
 // Upper lid drawn back, mm. A lid that closes gives it up.
 float drawnBack(float side,float x,vec4 eyeCal){
  return 1.35*uMoodMore.x*(1.0-smoothstep(0.0,0.22,shutOf(side)))*exp(-pow(x/(eyeCal.z*1.75),4.0));
 }
 vec2 wideOffset(vec2 center,float side,vec4 eyeCal,vec3 topC,vec4 corner){
  if(uMoodMore.x<=0.001||uHasEyeAtlas<0.5)return vec2(0.0);
  vec2 p=localAt(center);
  if(abs(p.x)>22.0||p.y<-16.0||p.y>8.0)return vec2(0.0);
  float w=drawnBack(side,p.x-eyeCal.x,eyeCal),above=lidLine(topC,p.x,eyeCal.x,side,corner)-w-p.y;
  return basis()*vec2(0.0,w*(above>0.0?exp(-above/4.2)*(1.0-smoothstep(8.0,13.0,above)):1.0));
 }
 uniform sampler2D uSurfaceTex;
 uniform float uLipGloss;
 uniform vec4 uSkinParams; // bump, roughness offset, gloss, softness
 // Fixed studio lighting in camera space.
 vec3 keyDir(){return normalize(vec3(-0.45,0.55,0.85));}
 vec3 fillDir(){return normalize(vec3(0.65,0.18,0.75));}
 vec3 halfVector(vec3 L){return normalize(L+vec3(0.0,0.0,1.0));}
 // Dielectric GGX with Schlick Fresnel and Smith visibility. The portrait
 // camera faces +Z.
 float skinGloss(vec3 N,vec3 L,float rough){
  vec3 H=halfVector(L);
  float nl=max(dot(N,L),0.0),nv=max(N.z,0.01),nh=max(dot(N,H),0.0);
  float a=rough*rough,a2=a*a;
  float d=1.0+(a2-1.0)*nh*nh;
  float D=a2/(3.141593*d*d);
  float F=0.028+0.972*pow(1.0-H.z,5.0);
  float k=(rough+1.0)*(rough+1.0)*0.125;
  return D*F*0.25*nl/(mix(nl,1.0,k)*mix(nv,1.0,k));
 }
 uniform float uFold,uPlump,uDimpleSmile,uVeins;
 uniform vec4 uDimples[6];
 // Evens out soft light and shade between two sizes in mm, keeping the pores.
 float levelled(float fine,float coarse){
  float perMm=length(axes.xy*vec2(textureSize(uPhotoTex,0)));
  vec3 luma=vec3(0.3,0.59,0.11);
  float a=dot(photoLod(gPhotoUv,log2(max(1.0,fine*perMm))).rgb,luma);
  float b=dot(photoLod(gPhotoUv,log2(max(1.0,coarse*perMm))).rgb,luma);
  return clamp(b/max(0.02,a),1.0,1.30); // only lifts shade: lips and hair around must not bleed in
 }
 // Smile lines, the soft roll under the eyes and dimples. Everything is placed on
 // the photographed skin, so it moves along with cheeks and lips.
 vec3 facial(vec3 col){
  float shade=0.0,smile=expression.y;
  vec2 m=inverse(basis())*(gPhotoUv-mouth);
  // Neither neutral skin nor a simple jaw opening should acquire a painted crease.
  float muscle=foldPull(m.x),foldStrength=uFold*muscle;
  vec3 crease_=muscle>0.0?creaseAt(m):vec3(99.0,0.0,0.0);
  float d=crease_.x,own=uSmileMove.w*muscle*crease_.z;
  if(own>0.0&&abs(d)<14.0){
   // The fold of the photograph: its own light and shade grow, on its own line, and
   // the cheek throws a little more shade into it.
   vec3 luma=vec3(0.3,0.59,0.11);
   float perMm=length(axes.xy*vec2(textureSize(uPhotoTex,0)));
   float fine=dot(photoLod(gPhotoUv,log2(max(1.0,0.55*perMm))).rgb,luma),wide=dot(photoLod(gPhotoUv,log2(max(1.0,6.5*perMm))).rgb,luma);
   col*=pow(clamp(fine/max(0.02,wide),0.45,1.06),1.05*own*exp(-pow(d/4.2,4.0)));
   float core=smoothstep(-42.0,-24.0,m.y)*(0.85+0.15*sin(m.y*0.9+sin(m.y*0.37+m.x*0.05)));
   shade+=own*(-0.095*core*exp(-pow(d/0.95,2.0))-0.135*exp(-pow((d+1.1)/2.5,2.0))+0.075*exp(-pow((d-4.4)/3.4,2.0)));
  }
  if(foldStrength!=0.0&&halfLip>0.0){
   // From the wing of the nose down and out past the corner of the mouth.
   float t=(m.y+25.0)/31.5,c=clamp(t,0.0,1.0);
   float along=max(crease_.z,smoothstep(-0.12,0.22,t)*(1.0-smoothstep(0.45,1.10,t)));
   if(foldStrength>0.0){
    // A crease with the cheek rolling over it: dark core, shade on the side of
    // the lip, light on the cheek.
    // The crease itself is short and uneven, most of the depth is soft shade.
    float uneven=0.72+0.28*sin(m.y*0.55+0.9*sin(m.y*0.21+sign(m.x)))+0.15*sin(m.y*1.7+m.x*0.1);
    float crease=smoothstep(0.02,0.25,t)*(1.0-smoothstep(0.35,0.80,t))*uneven;
    float line=-0.105*crease*exp(-pow(d/mix(1.0,1.5,c),2.0))-0.165*exp(-pow((d+1.4)/mix(2.4,4.2,c),2.0))+0.070*exp(-pow((d-4.4)/3.8,2.0));
    shade+=foldStrength*1.45*along*line;
   }else col*=mix(1.0,levelled(1.8,8.5),-foldStrength*0.95*along*exp(-pow(abs(d)/5.0,4.0)));
  }
  if(uPlump!=0.0)for(int e=0;e<2;e++){
   vec2 p=localAt(e==0?eyes.xy:eyes.zw);
   if(abs(p.x)>17.0||p.y<0.0||p.y>20.0)continue;
   vec4 cal=e==0?eyeL:eyeR;
   float side=e==0?-1.0:1.0,rim=lidLine(e==0?uBotL:uBotR,p.x,cal.x,side,e==0?uCornerL:uCornerR);
   float d=p.y-rim,span=1.0-smoothstep(5.5,12.5,abs(p.x-cal.x));
   if(uPlump>0.0)shade+=uPlump*(0.85+0.35*smile)*span*(0.085*exp(-pow((d-3.0)/1.4,2.0))-0.135*exp(-pow((d-6.0)/1.0,2.0))-0.050*exp(-pow((d-7.4)/2.2,2.0)));
   else col*=mix(1.0,levelled(1.5,7.0),-uPlump*0.9*span*smoothstep(1.6,3.0,d)*(1.0-smoothstep(8.5,12.0,d)));
  }
  if(uMoodBrow.z>0.001||uMoodMouth.z>0.001||uMoodBrow.x>0.001){
   vec2 f=inverse(basis())*(gPhotoUv-0.5*(eyes.xy+eyes.zw));
   float ax=abs(f.x),tall=smoothstep(-24.0,-17.0,f.y)*(1.0-smoothstep(-9.0,-4.0,f.y));
   // Two folds between the brows, a little uneven, with light on the roll between.
   float lean=ax-5.2-0.10*(f.y+13.0)-0.35*sin(f.y*0.5)*sign(f.x);
   shade+=uMoodBrow.z*tall*(-0.055*exp(-pow(lean/1.0,2.0))-0.115*exp(-pow((lean-0.7)/2.5,2.0))+0.045*exp(-pow(ax/2.6,2.0)));
   // Across the root of the nose.
   float bunny=exp(-pow((f.y+1.0-0.03*ax*ax)/1.7,2.0))-0.5*exp(-pow((f.y-3.0-0.03*ax*ax)/1.7,2.0));
   shade-=uMoodMouth.z*0.050*bunny*(1.0-smoothstep(3.0,9.0,ax));
   // From the wings of the nose down, as the upper lip is drawn up.
   float fold=creaseAt(m).x;
   shade-=uMoodMouth.z*(1.0+min(0.0,uFold))*(0.045*exp(-pow(fold/1.5,2.0))+0.085*exp(-pow((fold+1.6)/3.4,2.0))-0.035*exp(-pow((fold-4.5)/3.5,2.0)))*smoothstep(-26.0,-20.0,m.y)*(1.0-smoothstep(-8.0,0.0,m.y));
  }
  if(uMoodMouth.x>0.001&&halfLip>0.0){
   // The corner drops into its own small shadow.
   vec2 c=vec2(abs(m.x)-halfLip-1.8,m.y-2.2);
   shade-=uMoodMouth.x*0.13*exp(-pow((c.x-0.32*c.y)/1.5,2.0)-pow((c.y-2.0)/4.2,2.0));
  }
  if(uMoodMouth.y>0.001)shade-=uMoodMouth.y*0.09*exp(-pow(m.x/12.0,2.0)-pow((m.y-15.5)/2.4,2.0));
  if(uMoodMore.w>0.001){
   vec2 b=inverse(basis())*(gPhotoUv-0.5*(eyes.xy+eyes.zw));
   vec2 k=(vec2(abs(b.x),b.y)-vec2(33.0,23.0))/vec2(17.0,11.0);
   float skin=smoothstep(0.25,0.55,dot(col,vec3(0.3,0.59,0.11))/uSkinLum);
   col*=mix(vec3(1.0),vec3(1.04,0.76,0.78),uMoodMore.w*0.75*exp(-dot(k,k))*skin);
  }
  float show=mix(0.70+0.30*smile,smoothstep(0.05,0.65,smile),uDimpleSmile);
  for(int i=0;i<6;i++){
   vec4 k=uDimples[i];
   if(k.w<=0.0)continue;
   vec2 q=(m-k.xy)/k.z;
   q.x+=0.22*q.y*sign(k.x);q.y*=0.62; // taller than wide, leaning with the cheek
   float r2=dot(q,q);
   if(r2>9.0)continue;
   // A dent: its wall away from the light catches it, the near wall lies in shade.
   float wall=dot(q,vec2(0.62,0.78));
   shade+=k.w*show*(-0.40*exp(-r2*2.4)-0.13*exp(-r2*0.8)+0.42*wall*exp(-r2*1.15));
  }
  return col*(1.0+clamp(shade,-0.55,0.22)*(shade<0.0?vec3(0.66,1.03,1.0):vec3(1.0,0.98,0.95)));
 }
 vec3 skinRelief(vec3 col){
  // Skin that has come out from under the hair is lit like the skin beside it.
  float bare=1.0-hairAt(gPhotoUv).a;
  col=mix(col,facial(col),bare);
  if(uJawOn<0.5)return uGlossView>0.5?vec3(0.0):col;
  vec2 h=headOf(gPhotoUv);
  // A pale fringe at the inpainted cheek should not travel as a
  // second jaw. Limit isolated highlights across that edge only.
  if(uMatteOn>0.5&&abs(h.x-uJawC.x)>20.0&&h.y<uJawC.y+8.0&&neckCover(h.x-uJawC.x)>0.0){
   vec3 j=jawAt(h);
   if(abs(j.x)<6.0&&abs(j.z)>0.58&&abs(j.z)<1.75){
    vec2 delta=vec2(sin(j.z),-cos(j.z))*1.15;
    vec3 a=photoLod(uvOf(h-delta),0.0).rgb,b=photoLod(uvOf(h+delta),0.0).rgb;
    float weight=(1.0-smoothstep(2.0,6.0,abs(j.x)))*smoothstep(0.58,0.9,abs(j.z));
    float deltaL=dot(abs(a-b),vec3(0.3,0.59,0.11));
    col=mix(col,min(col,0.5*(a+b)),weight*0.85*(1.0-smoothstep(0.10,0.26,deltaL)));
   }
  }
  vec3 f=texture2D(uReliefTex,(h/2.0+64.5)/128.0).xyz;
  vec4 surface=texture2D(uSurfaceTex,gPhotoUv);
  if(f.z<0.05)return uGlossView>0.5?vec3(0.0):col;
  vec3 n=vec3(f.xy/f.z,0.0);
  n.z=sqrt(max(0.04,1.0-dot(n.xy,n.xy)));n=normalize(n);
  if(uFormC.z>0.5){
   float here=formDepth(h,50.0,1.0);
   n=normalize(vec3(n.xy*(1.0+uFormC.w),n.z));
   n=normalize(n-n.z*vec3(formDepth(h+vec2(1.0,0.0),50.0,1.0)-here,formDepth(h+vec2(0.0,1.0),50.0,1.0)-here,0.0));
  }
  vec3 key=keyDir(),fill=fillDir();
  vec3 turned=normalize(uPoseMat*n);
  vec3 originalKey=normalize(vec3(-0.34,0.50,0.80));
  vec3 lighting=mix(originalKey,key,surface.a);
  float rest=dot(n,lighting);
  float form=clamp(0.36*(rest-lighting.z),-0.17,0.045)-0.15*pow(1.0-n.z,1.6);
  float gain=form+clamp(dot(turned-n,1.14*lighting+0.23*fill*surface.a),-0.28,0.17);
  float lum=dot(col,vec3(0.3,0.59,0.11));
  float skin=smoothstep(0.22,0.60,lum/uSkinLum);
  float eye=min(length(localAt(eyes.xy)/vec2(19.0,10.0)),length(localAt(eyes.zw)/vec2(19.0,10.0)));
  float mask=smoothstep(0.35,0.95,f.z)*skin*smoothstep(0.9,1.5,eye)*bare;
  // Map photo slopes to the head frame before posing. Warm shadow falloff
  // approximates skin scattering while preserving the original diffuse light.
  float exposed=uMatteOn>0.5?1.0-matteAt(gPhotoUv).g:1.0;
  float soft=uSkinParams.w;
  vec2 slope=(surface.rg*255.0-128.0)*0.005*uSkinParams.x*exposed*(1.0-0.72*soft);
  vec2 dx=normalize(vec2(uHeadX.x,uHeadY.x)),dy=normalize(vec2(uHeadX.y,uHeadY.y));
  vec3 micro=vec3(dx*slope.x+dy*slope.y,0.0)*surface.a;
  vec3 N=normalize(uPoseMat*(n+micro));
  gain+=0.42*dot(N-turned,key);
  // Suppress only low-contrast pore detail, keeping the current expression,
  // lashes, lips and sharp edges intact. The two mips share photo UVs.
  if(soft>0.0){
   vec2 px=gPhotoUv*vec2(textureSize(uPhotoTex,0));
   float lod=log2(max(1.0,max(length(dFdx(px)),length(dFdy(px)))));
   vec3 detail=textureLod(uPhotoTex,gPhotoUv,lod).rgb-textureLod(uPhotoTex,gPhotoUv,max(lod,1.65)).rgb;
   float contrast=max(abs(detail.r),max(abs(detail.g),abs(detail.b)));
   vec2 lipUV=inverse(basis())*(gPhotoUv-mouth)/vec2(halfLip+6.0,14.0);
   float keep=smoothstep(0.85,1.2,length(lipUV))*(1.0-smoothstep(0.035,0.095,contrast));
   col=max(vec3(0.0),col-0.72*soft*keep*mask*surface.a*exposed*detail);
  }
  vec3 diffuse=col*(1.0+mask*gain*(gain<0.0?vec3(0.82,1.0,1.10):vec3(1.0)));
  // A fine oil film on the bridge and cheekbones reflects the softboxes
  // more narrowly than the underlying skin. Lift the cheeks with a smile.
  vec2 face=inverse(basis())*(gPhotoUv-0.5*(eyes.xy+eyes.zw));
  vec2 cheekUV=(vec2(abs(face.x),face.y)-vec2(34.0,23.0))/vec2(26.0,19.0);
  float cheek=1.0-smoothstep(0.0,1.0,dot(cheekUV,cheekUV));
  float oil=1.0-smoothstep(0.38,0.56,surface.b);
  // Local curvature is lost in the smoothed relief field below the eyes.
  // Roll the normal over each cheekbone before transforming into view space.
  vec3 cheekN=normalize(vec3(sign(face.x)*(0.28+0.48*cheekUV.x),
                            0.16-0.43*cheekUV.y+0.18*expression.y,1.0));
  N=normalize(mix(N,uPoseMat*normalize(cheekN+micro),0.72*cheek));
  // A broad convex forehead catches a moving softbox even where the fitted
  // mesh is nearly flat. Retain pore detail and taper above a raised brow.
  vec2 foreheadUV=(face+vec2(0.0,41.0))/vec2(49.0,24.0);
  float forehead=(1.0-smoothstep(0.06,1.0,dot(foreheadUV,foreheadUV)))
                *(1.0-smoothstep(-29.0,-18.0,face.y+5.0*uBrow));
  vec3 foreheadN=normalize(vec3(0.57*foreheadUV.x,0.23-0.36*foreheadUV.y,1.0)
                          +micro);
  N=normalize(mix(N,uPoseMat*foreheadN,0.85*forehead));
  // Widen the specular lobe on steep microfacets.
  float variance=0.24*length(slope)*surface.a;
  float rough=clamp(surface.b-0.055*oil+0.14*uSkinParams.y+variance,0.30,0.76);
  // White: smooth and shiny. Black: matt, or no gloss is laid on there at all.
  if(uGlossView>0.5)return vec3(pow(mask*surface.a*mix(0.12,1.0,clamp((0.62-rough)/0.295,0.0,1.0))*uSkinParams.z,2.2));
  vec3 gloss=vec3(1.0,0.96,0.91)*skinGloss(N,key,rough)
            +vec3(0.48,0.52,0.58)*skinGloss(N,fill,rough);
  float rim=pow(1.0-clamp(N.z,0.0,1.0),3.0)*max(dot(N,normalize(vec3(0.8,0.4,-0.3))),0.0);
  // Preserve colour in already bright parts of the photograph.
  vec3 light=uSkinParams.z*((0.95+0.52*oil+0.65*forehead)*gloss+vec3(0.055,0.065,0.08)*rim);
  vec3 room=max(vec3(0.0),1.0-diffuse);
  return diffuse+mask*surface.a*room*light/(room+light+0.001);
 }
 // A lock in front of the face is not lit like the skin under it.
 vec3 relief(vec3 col){
  vec3 lit=skinRelief(col);
  return mix(lit,uGlossView>0.5?vec3(0.0):col,gSway);
 }
 vec3 sampleAt(vec2 center,vec2 p){return photoLod(center+basis()*p,0.0).rgb;}
 float lidU(float u){
  float a=abs(u);
  return sign(u)*(a<=9.5?a:9.5+2.8*(1.0-exp(-(a-9.5)/2.8)));
 }
 vec4 eyeTile(float plate,float eyeRow,vec2 p){
  vec2 t=clamp((p-vec2(-24.0,-14.0))/vec2(48.0,28.0),vec2(0.002),vec2(0.998));
  return texture2D(uEyeAtlas,vec2((plate+t.x)/${EYE_COLS}.0,(eyeRow+t.y)*0.5));
 }
 // Continuous 1-to-1 diffeomorphic eyebrow lift in texture space: stretches brow-bone
 // skin smoothly underneath so the eyebrow never splits into two ghosted copies.
 vec2 browOffset(vec2 center,float side){
  if(uBrow<=0.001)return vec2(0.0);
  vec2 p=localAt(center);
  float xLat=p.x*side;
  if(xLat<-20.0||xLat>27.0||p.y>-7.2||p.y<-40.0)return vec2(0.0);
  float hSpan=smoothstep(-19.0,-6.5,xLat)*(1.0-smoothstep(14.0,26.5,xLat));
  float archBias=0.82+0.18*exp(-pow((xLat-3.5)/10.0,2.0));
  float vSpan=smoothstep(-7.5,-13.8,p.y)*(1.0-smoothstep(-23.5,-39.0,p.y));
  float lift=uBrow*6.6*hSpan*archBias*vSpan;
  return basis()*vec2(0.0,lift);
 }
 // GNM-FACS-Rig AU43 continuous periorbital deformation: upper lid + real double-eyelid
 // crease + outer 눈끝 + sub-brow descend (~78%), while lower lid + lower lashes +
 // aegyo-sal rise (~22%) to meet along one gently curved contactY crescent.
 // Hair in front of the temple, as a soft column: a hard one cut the lid off.
 float hairColumn(float x,float row){
  float a=0.0;
  for(int i=-2;i<=2;i++)a+=eyeTile(2.0,row,vec2(x+float(i)*0.9,-13.5)).a;
  return a*0.2;
 }
 // Painted by hand: x covers with lid skin, y keeps the photograph.
 vec2 lidBrush(float eyeRow,vec2 p){
  vec2 t=(p-vec2(-26.0,-20.0))/vec2(52.0,36.0);
  if(t.x<0.0||t.x>1.0||t.y<0.0||t.y>1.0)return vec2(0.0);
  return textureLod(uLidMask,vec2((eyeRow+clamp(t.x,0.003,0.997))*0.5,t.y),0.0).rg;
 }
 // What is kept never holds the eye itself open.
 float lidHold(float keep,float y,float topRim,float botRim,float past){
  float opening=smoothstep(topRim-1.2,topRim-0.4,y)*(1.0-smoothstep(botRim+0.4,botRim+1.2,y))*(1.0-smoothstep(0.0,1.0,past));
  return keep*(1.0-opening);
 }
 vec2 au43Offset(vec2 center,float side,vec4 eyeCal,vec3 topC,vec3 botC,vec3 closeC,vec2 lidSpan,vec4 corner,vec4 ends){
  float b=max(shutOf(side),clamp(gaze.y*0.32,0.0,0.10));
  if(b<=0.001||uHasEyeAtlas<0.5)return vec2(0.0);
  float nook=side*max(-corner.x*side,-ends.x*side);
  if(side>0.0)lidSpan.x=min(lidSpan.x,-nook-7.0);else lidSpan.y=max(lidSpan.y,-nook+7.0);
  vec2 p=localAt(center);
  if(p.x<lidSpan.x-3.8||p.x>lidSpan.y+3.8||p.y<-30.0||p.y>18.0)return vec2(0.0);
  float bLow=shutOf(side);
  float hMask=smoothstep(lidSpan.x-1.0,lidSpan.x+6.5,p.x)*(1.0-smoothstep(lidSpan.y-6.5,lidSpan.y+1.0,p.x));
  // Protect vertical foreground side-hair bangs crossing the outer temple
  vec2 hand=lidBrush(side<0.0?0.0:1.0,p);
  hMask*=mix(hairColumn(p.x,side<0.0?0.0:1.0),1.0,hand.x);
  float u=lidU(p.x-eyeCal.x);
  float xLat=(p.x-eyeCal.x)*side;
  float topPoly=dot(topC,vec3(1.0,u,u*u));
  float botPoly=dot(botC,vec3(1.0,u,u*u));
  // mm past the inner and the outer corner
  float inner=-xLat-max(abs(corner.x-eyeCal.x),abs(ends.x-eyeCal.x)),outer=xLat-max(abs(corner.z-eyeCal.x),abs(ends.z-eyeCal.x));
  vec4 rims_=lidRims(p.x,side,eyeCal,topC,botC,closeC,corner,ends);
  float topRim=rims_.x,botRim=rims_.y,contactY=rims_.z,topEff=rims_.w;
  float lowLift=(1.0-smoothstep(-1.5,2.5,outer))*0.45*smoothstep(eyeCal.z*0.7,eyeCal.z+6.5,xLat);
  float botEff=max(botRim,contactY)+lowLift+1.0*smoothstep(0.45,1.0,shutOf(side))*(1.0-smoothstep(-5.0,0.0,inner))*(1.0-smoothstep(-5.0,0.0,outer));
  float curTop=mix(topEff,contactY,b);
  float curBot=mix(botEff,contactY,bLow);
  float downRim=curTop-topEff;
  float upRim=botEff-curBot;
  hMask*=1.0-smoothstep(-0.6,2.2,inner);
  float shiftY=0.0;
  if(p.y<=curTop){
   float dUp=curTop-p.y;
   float relax=1.05*(0.40+0.60*smoothstep(-8.0,8.0,xLat));
   float downDisp=mix(relax*bLow,downRim,exp(-dUp/8.4));
   // Keep the blink's full travel at the lashes. At the brow retain any
   // deliberate closure (including a wink) and add only 0.10 mm of pull.
   float held=max(uLidEffort,side>0.0?uMoodMore.y:0.0);
   if(bLow>held&&p.y< -6.8){
    float travel=(contactY-topEff)*held;
    float pull=mix(relax*held,travel,exp(-max(0.0,topEff+travel-p.y)/8.4));
    downDisp=mix(downDisp,pull+0.10*(bLow-held),smoothstep(6.8,12.0,-p.y));
   }
   shiftY=-hMask*downDisp*(1.0-smoothstep(20.0,29.0,-p.y));
  }else if(p.y>=curBot){
   float dDn=p.y-curBot;
   float upDisp=upRim*exp(-dDn/5.8)*(1.0-smoothstep(9.5,16.5,dDn));
   shiftY=hMask*upDisp;
  }else{
   // The globe is composited separately. Extend each margin a
   // short way into the opening instead of compressing the photo
   // (including its pupil and lashes) into the last sliver of white.
   float halfGap=0.5*(curBot-curTop);
   float tGap=(p.y-curTop)/max(0.05,2.0*halfGap);
   float rims=mix(-downRim,upRim,tGap);
   float travel=upRim*smoothstep(curBot-min(0.7,halfGap),curBot,p.y)
               -downRim*(1.0-smoothstep(curTop,curTop+min(0.35,halfGap),p.y));
   float release=smoothstep(0.08,0.34,b)*(1.0-smoothstep(-6.0,-2.0,max(inner,outer)));
   shiftY=hMask*mix(rims,travel,release);
  }
  return basis()*vec2(0.0,shiftY*(1.0-lidHold(hand.y,p.y,topRim,botRim,max(inner,outer))));
 }
 vec3 lidNormal(float eyeRow,float x,float dy){
  float v=clamp((min(dy,-0.5)+15.0)/16.0,0.0,1.0);
  return normalize(texture2D(uLidTex,vec2((x+24.0)/48.0,(eyeRow+(v*31.0+0.5)/32.0)*0.5)).xyz);
 }
 // Occlusion and signed slope across a narrow depression. Differentiate
 // the filtered profile so distant grooves lose their highlights smoothly.
 vec2 lidGroove(float distance_,float width_,float pixel){
  float w=sqrt(width_*width_+0.18*pixel*pixel);
  float t=distance_/w,scale=width_/w;
  return exp(-t*t)*scale*vec2(1.0,2.0*t*scale);
 }
 vec2 lidWrinkles(float along,float x,float d,float gap,float pixel,float eyeRow){
  const int count=${LID_WRINKLES.length};
  const vec4 paths[count]=vec4[count](${lidVectors(0)});
  const vec4 traits[count]=vec4[count](${lidVectors(4)});
  vec2 sum=vec2(0.0);
  for(int i=0;i<count;i++){
   if(i>=uLidWrinkleCount)break;
   vec4 path=paths[i],shape=traits[i];
   // Stable in eye space: a blink stretches the arc, never moves its breaks.
   float phase=float(i)*2.4+eyeRow*1.57;
   float t=(along-path.x+0.017*sin(phase))/(path.y-path.x);
   if(t<=0.0||t>=1.0)continue;
   float arc=mix(path.z,path.w,t)+shape.x*4.0*t*(1.0-t);
   // Skip fine detail outside the groove and its filtered edge.
   if(abs(d-gap*arc)>0.72+1.5*pixel)continue;
   float taper=smoothstep(0.0,0.21,t)*smoothstep(0.0,0.16,1.0-t);
   if(shape.y>0.0){
    float cut=shape.y+0.035*sin(phase+1.3);
    taper*=smoothstep(0.012,0.103+0.025*sin(phase-0.8),abs(t-cut));
   }
   float wave=sin(0.52*x+phase+0.51*sin(0.87*x-phase));
   float grain=0.031*sin(3.1*x+phase)+0.016*sin(6.4*x-1.7*phase);
   float distance_=d-gap*arc+0.105*wave+grain;
   float broken=smoothstep(-1.17,0.40,sin(0.76*x+phase)+0.29*sin(1.53*x-phase));
   float width_=shape.z*(0.75+0.25*taper);
   sum+=lidGroove(distance_,width_,pixel)*shape.w*taper*(0.28+0.72*broken);
  }
  return sum;
 }
 vec3 eyelids(vec3 original,vec2 center,float side,vec4 eyeCal,vec3 topC,vec3 botC,vec3 closeC,vec2 lidSpan,vec4 corner,vec4 ends,float eyeRow){
  float nook=side*max(-corner.x*side,-ends.x*side);
  if(side>0.0)lidSpan.x=min(lidSpan.x,-nook-7.0);else lidSpan.y=max(lidSpan.y,-nook+7.0);
  vec2 p=localAt(center);
  float lidPixel=fwidth(p.y);
  vec2 hand=lidBrush(eyeRow,p);
  if((abs(p.x)>24.0||abs(p.y)>15.5)&&hand.x+hand.y<0.004)return original;
  float blink=shutOf(side);
  float gazeLid=clamp(gaze.y*0.32,0.0,0.10);
  float effBlink=max(blink,gazeLid);
  // Shut, the skin has to cover the liner that ran on past the end of the lid.
  float farEnd=smoothstep(0.45,1.0,blink);
  if(side>0.0)lidSpan.y=mix(lidSpan.y,max(lidSpan.y,ends.z+8.0),farEnd);else lidSpan.x=mix(lidSpan.x,min(lidSpan.x,ends.z-8.0),farEnd);
  vec3 col=original;
  float u=lidU(p.x-eyeCal.x);
  float xLat=(p.x-eyeCal.x)*side;
  float topPoly=dot(topC,vec3(1.0,u,u*u));
  float botPoly=dot(botC,vec3(1.0,u,u*u));
  // mm past the inner and the outer corner
  float inner=-xLat-max(abs(corner.x-eyeCal.x),abs(ends.x-eyeCal.x)),outer=xLat-max(abs(corner.z-eyeCal.x),abs(ends.z-eyeCal.x));
  vec4 rims_=lidRims(p.x,side,eyeCal,topC,botC,closeC,corner,ends);
  float topRim=rims_.x,botRim=rims_.y,contactY=rims_.z,topEff=rims_.w;
  float lowLift=(1.0-smoothstep(-1.5,2.5,outer))*0.45*smoothstep(eyeCal.z*0.7,eyeCal.z+6.5,xLat);
  float botEff=max(botRim,contactY)+lowLift+1.0*smoothstep(0.45,1.0,shutOf(side))*(1.0-smoothstep(-5.0,0.0,inner))*(1.0-smoothstep(-5.0,0.0,outer));
  float curTop=mix(topEff,contactY,effBlink);
  float curBot=mix(botEff,contactY,blink);

  if(uHasEyeAtlas>0.5&&blink<0.999){
   vec2 ic=eyeCal.xy;
   float ir=eyeCal.z;
   vec2 q=p-ic;
   float z=sqrt(max(1.0,144.0-dot(q,q)));
   float cx=cos(gaze.x),sx=sin(gaze.x);
   float cy=cos(gaze.y),sy=sin(gaze.y);
   vec3 pr=vec3(q.x*cx-z*sx,q.y,q.x*sx+z*cx);
   pr=vec3(pr.x,pr.y*cy-pr.z*sy,pr.y*sy+pr.z*cy);
   float rho=length(pr.xy);
   float pScale=1.0-pupil*0.34*(1.0-smoothstep(0.18*ir,0.90*ir,rho));
   vec2 irisLocal=ic+pr.xy*pScale;

   vec4 sclSample=eyeTile(0.0,eyeRow,p);
   float pMapY=mix(topPoly,max(topPoly,botPoly),clamp((p.y-curTop)/max(0.25,curBot-curTop),0.0,1.0));
   float liveMask=eyeTile(0.0,eyeRow,vec2(p.x,pMapY)).a;
   if(effBlink>0.001){
    // Clip the uncompressed globe to the actual gap. The sampled
    // aperture includes the photographed lash line and narrows twice
    // when remapped into a nearly shut eye.
    float below=1.0-smoothstep(curBot-0.55,curBot+0.12,p.y);
    // The line where the lids will meet lies a little lower than the edge of the lower
    // lid. Until they do, that edge is where this very spot of the picture has it, or the
    // white would show over the lid.
    vec2 seenAt=p+inverse(basis())*(gLidUv-gAt);
    float edge=eyeTile(0.0,eyeRow,vec2(seenAt.x,max(seenAt.y,min(botRim,botPoly)-1.3))).a;
    below=min(below,mix(edge,1.0,smoothstep(0.90,0.99,blink)));
    float gapMask=smoothstep(curTop-0.20,curTop+0.20,p.y)*below;
    liveMask=mix(liveMask,1.0,smoothstep(0.02,0.26,effBlink)*(1.0-smoothstep(-6.0,-2.0,max(inner,outer))))*gapMask;
   }
   vec4 irisSample=eyeTile(1.0,eyeRow,irisLocal);
   float irisAlpha=irisSample.a*step(0.0,pr.z);
   // The filled part of the plate already carries the light of the photograph.
   float cleared=1.0-smoothstep(ir+1.25,ir+3.0,length(q));
   float closing=smoothstep(0.0,0.12,effBlink);
   float upper=max(0.0,p.y-mix(min(topPoly,topRim),curTop,closing));
   float lower=max(0.0,mix(max(botPoly,botRim),curBot,closing)-p.y);
   vec3 whiteRGB=sclSample.rgb;
   // Soft limbal contact at the moving iris, and a narrow moist lower rim.
   float limb=1.0-smoothstep(ir-0.25,ir+1.3,rho);
   whiteRGB*=1.0-0.41*limb;
   // The lid and the roots of its lashes shade the white right below them. In the filled
   // part the picture has no such line to show.
   whiteRGB*=1.0-0.62*cleared*exp(-pow(upper/0.62,2.0));
   float meniscus=exp(-abs(lower-0.24)*6.0)*smoothstep(1.0,3.0,upper);
   whiteRGB+=vec3(0.030,0.034,0.037)*meniscus*cleared;
   vec2 lidLight=eyeRow<0.5?uIrisShade.xy:uIrisShade.zw;
   vec3 irisRGB=irisSample.rgb*(1.0-lidLight.x*exp(-upper/lidLight.y))*(0.91+0.09*(z/12.0));
   vec3 globe=mix(whiteRGB,irisRGB,irisAlpha),plain=mix(whiteRGB,irisSample.rgb*(1.0-0.48*exp(-upper/0.97)),irisAlpha);
   // Project the fixed softbox onto the corneal dome in head space.
   // Translate the extracted reflection independently of the iris texture.
   vec3 H=halfVector(keyDir());
   vec3 localH=transpose(uPoseMat)*H;
   vec2 slide=7.6*(localH.xy-H.xy)*vec2(1.0,-1.0)+2.8*gaze;
   vec3 caught=eyeTile(2.0,eyeRow,p-slide).rgb;
   float visible=smoothstep(curTop-0.1,curTop+1.05,p.y)*(1.0-smoothstep(curBot-0.8,curBot,p.y));
   vec2 spot=(q-slide-vec2(-1.35,-1.30))/vec2(0.70,0.83);
   vec3 softbox=vec3(0.66,0.70,0.75)*eyeCal.w*exp(-dot(spot,spot));
   vec3 reflected=(caught+softbox)*mix(0.26,1.0,irisAlpha)*visible;
   // Rotate vessels with the eye, independent of pupil dilation. Apply
   // before reflections, through the live lid aperture on both gaze paths.
   vec3 transmission=vec3(1.0);
   if(uVeins>0.0&&irisAlpha<1.0){
    vec2 arc=vec2(12.0*atan(pr.x,max(0.01,pr.z)),pr.y);
    float vessel=eyeTile(4.0,eyeRow,arc).a;
    float white=(1.0-irisAlpha)*smoothstep(ir+0.05,ir+1.0,rho)*visible;
    float depth=uVeins*white*(vessel+0.08*smoothstep(6.0,12.0,rho));
    transmission=exp(-depth*vec3(0.14,0.94,0.77));
   }
   globe=globe*transmission+reflected;
   // Translucent upper-lid & lash cast shadow onto cornea during partial AU43 closure
   if(effBlink>0.01){
    globe*=1.0-(0.14+0.28*effBlink)*exp(-max(0.0,p.y-curTop)/(1.05+0.90*effBlink));
   }

   float opening=mix(sclSample.a,liveMask,smoothstep(0.0,0.08,effBlink));
   // Preserve the photographed lashes until the animated lid takes
   // over. At the lower rim the original iris must be fully covered.
   // Within the opening only the ball is drawn, looking straight ahead as well: changing
   // back to the photographed iris there made the eye jump each time it passed. What the photograph shows
   // there is the old iris and its shade; of that just the edge of the lid may stay, and
   // before a light iris the dark lashes, which can be told from it.
   vec3 grey3=vec3(0.299,0.587,0.114);
   float was=dot(eyeTile(1.0,eyeRow,p).rgb,grey3);
   float lashes=smoothstep(0.045,0.09,was)*(1.0-smoothstep(0.45,0.80,dot(original,grey3)/max(0.004,was)));
   float fringe=smoothstep(mix(-0.20,0.12,lashes),mix(0.30,1.86,lashes),upper);
   // Nothing that is lighter than what belongs there now is a lash.
   fringe=mix(fringe,1.0,smoothstep(0.95,1.5,(dot(original,grey3)+0.002)/(dot(max(globe,plain),grey3)+0.002)));
   // Towards the corners white may lie above the fitted line of the lid. Its neutral
   // colour tells it from skin. In the shade of the lashes it is dark, yet lighter than an
   // iris that has moved there.
   float light=dot(original,grey3);
   float neutral=smoothstep(0.55,0.68,original.b/max(0.01,original.r))*max(smoothstep(0.05,0.13,light),smoothstep(0.012,0.025,light)*smoothstep(1.25,1.9,light/(dot(globe,grey3)+0.002)));
   opening=max(opening,neutral*irisAlpha*(1.0-closing)*smoothstep(curTop-1.5,curTop-0.5,p.y)*(1.0-smoothstep(1.0,3.0,p.y-curTop)));
   opening*=mix(1.0,fringe,(1.0-smoothstep(ir+0.16,ir+2.2,length(q)))*(1.0-closing));
   col=mix(col,globe,opening);
   // Drawn back, the lid uncovers more of the ball; its old edge goes with it.
   float back=drawnBack(side,p.x-eyeCal.x,eyeCal);
   if(back>0.02){
    float rim=lidLine(topC,p.x,eyeCal.x,side,corner),bare=smoothstep(rim-back-0.05,rim-back+0.55,p.y)*(1.0-smoothstep(rim+0.7,rim+2.0,p.y));
    bare*=(1.0-smoothstep(-3.0,-0.8,max(inner,outer)))*smoothstep(0.0,0.35,back);
    vec3 shaded=globe*(1.0-0.34*exp(-max(0.0,p.y-rim+back)/0.9));
    col=mix(col,shaded,bare);
   }
  }
  if(effBlink<=0.001)return col;
  if(uHasEyeAtlas>0.5){
   // Guard foreground side-bang hair strands crossing the outer temple
   float hairGuard=mix(eyeTile(3.0,eyeRow,p).a,1.0,hand.x);
   // Wide 5mm lateral feather eliminates any vertical tone step at the outer eyeshadow edge
   float hSpan=smoothstep(lidSpan.x-1.2,lidSpan.x+4.0,p.x)*(1.0-smoothstep(lidSpan.y-4.0,lidSpan.y+1.2,p.x))*hairGuard;
   float dy_=p.y-curTop;
   hSpan*=1.0-smoothstep(mix(-0.4,-7.0,smoothstep(-2.0,-8.0,dy_)),mix(1.6,2.0,smoothstep(-2.0,-8.0,dy_)),inner);
   // Out there only a narrow strip along the old liner is covered.
   float strip=farEnd*smoothstep(-6.0,-3.0,dy_)*(1.0-smoothstep(2.0,4.0,dy_));
   hSpan*=1.0-smoothstep(-1.5+4.0*strip,3.0+4.5*strip,outer);
   vec4 lidSample=eyeTile(3.0,eyeRow,vec2(p.x,p.y-(curTop-contactY)));
   float dy=p.y-curTop;
   float bulge=exp(-pow((p.x-eyeCal.x)/(eyeCal.z*1.65),2.0));
   // Suppress open-eye upward mascara eyelash spikes above the descending fold (strictly
   // below the eyebrow p.y > -8.2mm) while preserving natural warm outer eyeshadow!
   float deLashX=smoothstep(lidSpan.x+0.5,lidSpan.x+5.5,p.x)*(1.0-smoothstep(lidSpan.y-5.5,lidSpan.y-0.5,p.x))*hairGuard*(1.0-smoothstep(-1.5,1.5,inner));
   float deLashZone=smoothstep(-11.0,-9.0,p.y)*smoothstep(-12.0,-9.0,dy)*(1.0-smoothstep(-0.92,-0.12,dy));
   float lashFloor=mix(0.82,0.93,bulge)+0.04*smoothstep(-7.5,-3.2,dy);
   vec3 deLashed=max(col,lidSample.rgb*lashFloor);
   col=mix(col,deLashed,deLashX*deLashZone*smoothstep(0.04,0.28,effBlink));

   // Unfolded pretarsal & supratarsal lid skin (GNM-FACS-Rig margin.mjs lines 167-185):
   // 3D eyeball dome highlight + anatomical descending double-eyelid crease + pore grain.
   float slack=smoothstep(0.45,1.0,blink);
   // The fold rides down with the lid and ends as a fine line well above the lashes.
   float along_=clamp((p.x-ends.x)/(ends.z-ends.x),-0.3,1.3),arch=2.0*along_-1.0;
   float shutFold=mix(ends.y,ends.w,along_)-2.2-3.6*(1.0-arch*arch);
   float faint=mix(dy+3.0+1.45*bulge,p.y-shutFold,slack);
   float foldTaper=smoothstep(lidSpan.x+3.0,lidSpan.x+8.5,p.x)*(1.0-smoothstep(lidSpan.y-8.5,lidSpan.y-3.0,p.x));
   float single=1.0-min(1.0,uLidLook.z*4.0);
   float creaseShade=single*(mix(-0.17,-0.085,slack)*exp(-pow(faint/mix(0.50,0.36,slack),2.0))-mix(0.06,0.045,slack)*exp(-pow((faint-0.5)/1.5,2.0))+mix(0.045,0.030,slack)*exp(-pow((faint+0.85)/0.85,2.0)));
   float domeShade=(0.085*bulge*exp(-pow((dy+2.3)/1.5,2.0))-0.10*exp(-pow((dy+0.1)/1.1,2.0)))*smoothstep(0.1,0.8,effBlink);
   // The ball under the shut lid: lightest where it stands out most, darker where the skin
   // turns down to the lashes, away to both corners and into the hollow under the brow.
   vec2 ball=vec2((p.x-eyeCal.x-side*0.6)/(eyeCal.z*1.55),(dy+4.6)/4.4);
   float globe_=exp(-dot(ball,ball)*0.9);
   float hollow=exp(-pow((dy+11.0)/2.6,2.0))*(0.55+0.45*bulge);
   float ballShade=slack*uLidLook.y*(0.125*globe_-0.105*(1.0-smoothstep(0.15,1.6,globe_*1.8))*smoothstep(-9.5,-6.0,dy)-0.055*hollow-0.10*exp(-pow((dy+0.2)/1.3,2.0)));
   // The skin itself comes from the cheek of the same photograph: a painted lid
   // without its pores looks like a sticker next to them.
   // Turned back at 8 mm, or the lashes of the lower lid would show up on the upper one.
   vec2 cheek=vec2(eyeCal.x+(p.x-eyeCal.x)*0.8,15.0+abs(dy+8.0));
   // The outer cheek sample can itself cross a fringe. Stay inside the
   // cheek for the high frequencies; the atlas supplies the local tone.
   cheek.x-=side*max(0.0,xLat-7.0)*1.6;
   // Pores only: in a small face the same number of pixels would take in wrinkles, too.
   float perMm_=length(axes.xy*vec2(textureSize(uPhotoTex,0)));
   vec3 grain=clamp(sampleAt(center,cheek)-photoLod(center+basis()*cheek,clamp(log2(0.8*perMm_),0.6,3.2)).rgb,-0.045,0.045);
   grain=dot(grain,vec3(0.3,0.59,0.11))*lidSample.rgb/max(0.15,dot(lidSample.rgb,vec3(0.3,0.59,0.11)));
   grain=mix(grain,clamp(grain,-0.018,0.018),smoothstep(8.0,14.0,xLat));
   vec3 lidCol=lidSample.rgb*(1.0+domeShade*0.35+creaseShade*foldTaper*smoothstep(0.15,0.80,effBlink)*vec3(0.84,1.03,1.12)+ballShade*(ballShade<0.0?vec3(0.78,1.0,1.10):vec3(1.0,0.98,0.94)))+grain;

   // The fold of the open eye travels down with the skin; smooth it out as it is
   // pulled flat, or a second line stays above the first.
   float flat_=hSpan*slack*smoothstep(-13.5,-9.0,dy)*(1.0-smoothstep(-4.0,-1.5,dy));
   vec3 even=photoLod(gLidUv,4.2).rgb;
   col=mix(col,max(col,even*0.985),0.85*flat_);
   // The tips of its lashes come to rest under the brow. Only thin marks on bright skin
   // are lifted, so the brow itself keeps its hairs.
   vec3 grey_=vec3(0.3,0.59,0.11);
   float bright=smoothstep(0.60,0.76,dot(even,grey_)/max(0.02,dot(lidSample.rgb,grey_)));
   float tipsLeft=hSpan*slack*bright*smoothstep(-18.0,-15.5,dy)*(1.0-smoothstep(-8.0,-6.0,dy))*smoothstep(-15.0,-13.0,p.y);
   vec3 clear_=photoLod(gLidUv+basis()*vec2(0.0,-2.2),log2(max(1.0,5.0*perMm_))).rgb;
   col=mix(col,max(col,clear_),tipsLeft);

   // Shut, it has to reach past the lashes of the open eye that came down with the skin.
   float bandTop=curTop-(5.4+1.6*bulge+4.4*slack)*smoothstep(0.0,0.40,effBlink);
   // Feather into the lash root from the skin side only. Once
   // the margins meet, extend the skin across the last subpixel gap.
   float sealPad=mix(-0.46,0.09,slack*(1.0-smoothstep(0.12,1.55,curBot-curTop)));
   float cover=smoothstep(bandTop-4.2,bandTop+1.6,p.y)*(1.0-smoothstep(-0.20-0.7*smoothstep(-4.0,-1.0,inner),0.40+0.6*smoothstep(-4.0,-1.0,inner),p.y-(curTop+sealPad)));
   float wing=slack*smoothstep(-0.5,1.6,xLat-abs(ends.z-eyeCal.x));
   cover=max(cover,wing*smoothstep(bandTop-4.2,bandTop+1.6,p.y)*(1.0-smoothstep(1.6,3.6,dy)));
   col=mix(col,lidCol,hSpan*cover*smoothstep(0.0,0.22,effBlink));

   // Hide the photo-to-fill cut where the moving crease crosses it.
   // Use the same feather for the warped and stationary sides of the cut.
   if(uMatteOn>0.5&&xLat>6.0){
    vec2 sampleP=p+inverse(basis())*(gLidUv-gAt);
    vec3 field=eyeTile(4.0,eyeRow,p).rgb;
    float edge=max(field.g,eyeTile(4.0,eyeRow,sampleP).g);
    float region=smoothstep(6.0,12.0,xLat)*(1.0-smoothstep(18.5,23.8,abs(p.x)))
                 *smoothstep(-14.0,-9.0,p.y)*(1.0-smoothstep(1.0,6.0,dy));
    float closed=smoothstep(0.0,0.48,effBlink);
    float outside=smoothstep(-4.0,0.0,outer);
    col=mix(col,lidCol,edge*region*closed*max(outside,1.0-smoothstep(-0.6,0.0,dy)));
   }

   // A double eyelid. The skin over the fold hangs over the lid below it: it rolls in at
   // the line, catches light where it bulges, and shades the lid under it. Closing draws
   // the lid out from under it, so the fold is plainest in the half shut eye and lies
   // nearly flat, among finer wrinkles, in the shut one.
   float wrinkleSlope=0.0;
   if(uLidLook.z>0.0||uLidWrinkleCount>0){
    vec3 fold=eyeRow<0.5?uFoldL:uFoldR;
    // The photograph gives the line of the open eye; from there it sinks to its rest.
    float reach=eyeCal.z*${FOLD_REACH.toFixed(1)},k_=clamp((p.x-eyeCal.x)/reach,-${FOLD_ENDS.toFixed(1)},${FOLD_ENDS.toFixed(1)}),ux=k_*reach;
    float openFold=dot(topC,vec3(1.0,ux,ux*ux))-max(1.3,fold.x+fold.y*k_+fold.z*k_*k_);
    float restFold=mix(ends.y,ends.w,along_)-mix(2.6,4.1,smoothstep(0.55,1.0,along_))-3.7*(1.0-pow(min(1.0,abs(arch)),2.4));
    // Never closer to the lashes than in the open eye, or it would sink into them.
    float line=min(mix(openFold,restFold,effBlink),curTop-1.5);
    float wave=0.09*sin(p.x*0.47+eyeRow*2.0)+0.02*sin(p.x*1.63+1.3);
    float d=p.y-line-wave*effBlink;
    float run=smoothstep(-0.10,0.32,along_)*(1.0-smoothstep(0.80,1.14,along_));
    float rough=0.88+0.12*sin(p.x*1.7+sin(p.x*0.83)*1.7);
    float under=smoothstep(-0.28,0.16,d);
    // Broad and soft where it runs out, narrow where the skin is folded deepest.
    float thick=mix(0.34,0.58,slack)+0.22*(1.0-run);
    float core=exp(-pow((d-0.08)/(d<0.08?0.75*thick:thick),2.0))*rough;
    float hung=under*exp(-max(0.0,d-0.1)/mix(1.55,2.0,slack));
    float rollIn=exp(-pow((d+0.55)/0.62,2.0))*(1.0-under);
    float bulgeUp=exp(-pow((d+2.1)/1.25,2.0));
    float gap=max(1.2,d-dy);
    float plate=under*exp(-pow((d/gap-0.62)/0.26,2.0));
    float shade=mix(0.36,0.075,slack)*core+mix(0.46,0.13,slack)*hung+mix(0.14,0.06,slack)*rollIn;
    float light=mix(0.075,0.040,slack)*bulgeUp+mix(0.085,0.045,slack)*plate;
    float skin=run*hSpan*(1.0-0.65*hand.x)*(1.0-hand.y);
    float on=(1.0-pow(1.0-min(1.0,uLidLook.z),2.0))*skin*smoothstep(0.0,0.14,effBlink);
    col*=max(vec3(0.0),1.0-on*shade*vec3(0.80,1.04,1.14)+on*light*vec3(1.0,0.97,0.92));

    // The thin folds live on the strip that unrolls between crease and
    // lashes. Both boundaries move. Keep the breaks fixed to the skin.
    float band=smoothstep(0.32,0.94,d)*smoothstep(0.30,0.85,-dy);
    float tension=smoothstep(0.10,0.48,blink)*(1.0-0.42*slack);
    float strength=0.72*skin*band*tension*(1.0+0.38*smoothstep(0.62,0.95,along_));
    if(uLidWrinkleCount>0&&strength>0.0){
     vec2 creases=lidWrinkles(along_,xLat,d,gap,lidPixel,eyeRow);
     // Depth sets the colour of the recess independently of the relief.
     float shadeDepth=strength*rough*creases.x*uLidWrinkleDepth;
     col*=exp(-shadeDepth*vec3(0.29,0.39,0.45));
     float detail=strength*(1.0-0.72*uSkinParams.w);
     wrinkleSlope=clamp(0.32*detail*creases.y*uSkinParams.x,-0.55,0.55);
     col+=detail*grain*0.65;
    }
   }

   // Painted over by hand: the tone of the skin around, without what was on it.
   if(hand.x>0.0){
    // Look around for skin; hair, lashes and the white of the eye do not count.
    vec3 luma=vec3(0.3,0.59,0.11),sum=lidSample.rgb*0.04;
    float tone=max(0.02,dot(lidSample.rgb,luma)),total=0.04;
    for(int i=0;i<20;i++){
     float k=float(i),far=1.2+0.42*k,ang=k*2.39996;
     vec3 c=photoLod(gLidUv+basis()*(far*vec2(cos(ang),sin(ang))),2.0).rgb;
     float l=dot(c,luma)/tone,w=smoothstep(0.62,0.82,l)*(1.0-smoothstep(1.20,1.45,l))*smoothstep(0.10,0.22,(c.r-c.b)/max(0.02,c.r))/(1.0+0.12*far*far);
     sum+=c*w;total+=w;
    }
    vec3 plain=sum/total;
    float band=smoothstep(-9.0,-4.5,dy)*(1.0-smoothstep(0.0,0.8,dy));
    col=mix(col,mix(plain+grain,lidCol,band*0.35),hand.x*smoothstep(0.0,0.45,effBlink));
   }

   // Volume: the shut lid is wrapped over the eyeball. Its surface comes from the
   // closed mesh and turns with the head, so light slides across the dome.
   vec3 dome=lidNormal(eyeRow,p.x,dy),turned=normalize(uPoseMat*dome),lamp=keyDir();
   float wrap_=hSpan*smoothstep(-13.5,-7.5,dy)*(1.0-smoothstep(-0.1,0.5,dy))*smoothstep(0.10,0.85,effBlink)*(1.0-0.75*smoothstep(-8.5,-1.0,inner+0.45*max(0.0,-dy-3.0)));
   wrap_*=uLidLook.y;
   float form=clamp(0.80*(dot(turned,lamp)-0.80),-0.20,0.10);
   col*=1.0+wrap_*form*(form<0.0?vec3(0.80,1.0,1.10):vec3(1.0));
   // Eye y points down in the portrait. Tilt the dome along the opposite
   // direction in head space before posing it. The key and fill now light
   // opposite walls as the head turns, without baking a bright edge in.
   vec3 N=turned;
   if(wrinkleSlope!=0.0){
    vec2 down=normalize(vec2(dot(uHeadX.xy,axes.zw),dot(uHeadY.xy,axes.zw)));
    N=normalize(uPoseMat*(dome-vec3(down*wrinkleSlope,0.0)));
    float bounce=dot(N-turned,0.82*lamp+0.18*fillDir());
    col*=1.0+bounce*(bounce<0.0?vec3(0.82,1.0,1.10):vec3(1.0));
   }
   float lidRough=clamp(0.46+0.14*uSkinParams.y+0.10*abs(wrinkleSlope),0.32,0.76);
   float shine=skinGloss(N,lamp,lidRough)+0.38*skinGloss(N,fillDir(),lidRough);
   col+=wrap_*vec3(1.0,0.95,0.90)*0.55*uSkinParams.z*shine*smoothstep(0.8,2.4,-dy);

   // The portrait's own lashes and liner ride on the lid margin. They point up
   // when open, foreshorten toward the viewer halfway, and rest downward closed.
   float lashSpan=smoothstep(lidSpan.x+0.8,lidSpan.x+4.5,p.x)*(1.0-smoothstep(lidSpan.y-4.5,lidSpan.y-0.8,p.x))*hairGuard;
   float nasal=smoothstep(-eyeCal.z-6.5,-eyeCal.z-2.0,xLat);
   // The closing line thins out into both corners.
   float tips=(1.0-smoothstep(-0.8,0.5,-xLat-abs(ends.x-eyeCal.x)))*(1.0-smoothstep(-1.0,mix(3.6,2.4,farEnd),xLat-abs(ends.z-eyeCal.x)))*mix(0.55,1.0,nasal);
   // The projected length passes through zero. Fade the rising lashes
   // into the roots before the downward fan comes into view.
   float turn=mix(1.0,-0.76,smoothstep(0.04,0.96,effBlink));
   float hair=0.0;
   if(abs(dy)<6.0){
    // A common root-relative fan turns with the lid. Retain the
    // photographed mascara near rest, before its crease compresses.
    float along=dy/max(abs(turn),0.20);
    float fan=eyeTile(2.0,eyeRow,vec2(p.x,max(-1.0,turn<0.0?along:-along))).a;
     // Beyond the longest lash the plate ends; what lies there is not hair.
     hair=(1.0-uLash3D)*min(0.90,1.25*fan)*smoothstep(0.0,0.48,abs(turn))*(1.0-smoothstep(7.5,9.5,abs(along)));
    if(effBlink<0.32&&dy<0.0){
     vec3 pixel=sampleAt(center,vec2(p.x,topEff+along-0.65));
     vec3 grey=vec3(0.3,0.59,0.11);
     float ink=1.12-dot(pixel,grey)/max(0.025,0.74*dot(lidSample.rgb,grey));
     hair=mix(clamp(ink,0.0,1.0)*smoothstep(-4.2,-1.6,along),hair,smoothstep(0.04,0.32,effBlink));
    }
   }
   // One soft root across both rows at closure. Taper at the canthi.
   float thick=mix(0.30,0.52,smoothstep(-4.0,9.0,xLat))*mix(1.0,1.22,slack);
   float offset=(dy+0.09-0.22*slack)/(thick*mix(1.0,1.28,slack));
   float root=mix(0.95,0.88,slack)*exp(-offset*offset)*(1.0-0.14*slack*(0.5+0.5*sin(p.x*5.7+sin(p.x*2.3)*2.0)));
   float lash=max(root*tips,nasal*(1.0-smoothstep(-0.4,3.8,outer))*hair)*lashSpan*smoothstep(0.0,0.12,effBlink);
   if(uMatteOn>0.5)lash*=1.0-smoothstep(-1.4,1.7,outer)*eyeTile(4.0,eyeRow,p).g;
   // Contact shadow under the closed margin and occlusion in the lash roots.
   float below=max(0.0,dy);
   float sulcus=(0.24*exp(-below/0.8)+0.12*exp(-below/2.4))*smoothstep(-0.48,0.18,dy)*smoothstep(0.22,0.76,blink)*lashSpan*tips;
   col*=1.0-sulcus*vec3(0.80,1.0,1.08);
   col=mix(col,vec3(0.030,0.018,0.015),clamp(lash*mix(1.0,uLidLook.x,smoothstep(0.15,0.9,effBlink)),0.0,0.965));
   float keep=lidHold(hand.y,p.y,topRim,botRim,max(inner,outer))*smoothstep(0.0,0.2,effBlink);
   return keep>0.0?mix(col,photoLod(gAt,0.0).rgb,keep):col;
  }
  float x=p.x/16.0;
  float arch=max(0.0,1.0-x*x);
  float line=3.6+2.8*arch-1.1*x*side;
  float upper=mix(line-10.5*arch,line,effBlink);
  float edge=1.0-smoothstep(0.85,1.19,abs(x));
  float y=p.y-upper;
  vec3 skin=sampleAt(center,vec2(p.x,-8.5));
  skin*=0.98-0.16*exp(-0.12*y*y);
  float cover=smoothstep(-9.0,-3.5,p.y)*(1.0-smoothstep(-0.4,0.8,y));
  col=mix(col,skin,edge*cover*smoothstep(0.0,0.32,effBlink));
  float lash=exp(-y*y/0.85)*edge*smoothstep(0.0,0.26,effBlink);
  return mix(col,vec3(0.065,0.038,0.030),lash*0.84);
 }
 float gLipSupport=0.0;
 vec4 moving(vec4 src){
  gAt=vUv+moodShift();
  gPhotoUv=gLidUv=gAt;
  vec2 gradX=dFdx(vUv),gradY=dFdy(vUv);
  if(halfLip==0.0)return src;
  if(gAt!=vUv)src=photoGrad(gAt,gradX,gradY);
  float gazeLid=clamp(gaze.y*0.32,0.0,0.10);
  if(uBrow>0.001||expression.z>0.001||uMoodMore.x+uMoodMore.y>0.001||gazeLid>0.001){
   vec2 uvOff=wideOffset(eyes.xy,-1.0,eyeL,uTopL,uCornerL)+wideOffset(eyes.zw,1.0,eyeR,uTopR,uCornerR)
    +browOffset(eyes.xy,-1.0)+browOffset(eyes.zw,1.0)
    +au43Offset(eyes.xy,-1.0,eyeL,uTopL,uBotL,uCloseL,uLidSpan.xy,uCornerL,uEndL)
    +au43Offset(eyes.zw,1.0,eyeR,uTopR,uBotR,uCloseR,uLidSpan.zw,uCornerR,uEndR);
   // textureLod(..., 0.0) avoids non-uniform control-flow derivative mip spikes at warp bounds
   gLidUv=clamp(gAt+uvOff,vec2(0.001),vec2(0.999));
   if(dot(uvOff,uvOff)>0.0)src=photoLod(gLidUv,0.0);
  }
  src.rgb=eyelids(src.rgb,eyes.xy,-1.0,eyeL,uTopL,uBotL,uCloseL,uLidSpan.xy,uCornerL,uEndL,0.0);
  src.rgb=eyelids(src.rgb,eyes.zw,1.0,eyeR,uTopR,uBotR,uCloseR,uLidSpan.zw,uCornerR,uEndR,1.0);
  vec2 p=localAt(mouth);
  float jaw=expression.x,smile=expression.y,purse=expression.w;
  // Keep the philtrum anchored and let the lower lip lag behind the upper.
  // uMouth holds sideways travel, left/right corner tension and compression.
  float still=1.0-smoothstep(0.01,0.07,jaw);
  bool fidget=still*(dot(abs(uMouth),vec4(1.0))+abs(uLowerShift))>0.0005;
  if(fidget){
   float c=clamp(p.x/halfLip,-1.0,1.0),line=dot(seamCurve,vec3(1.0,c,c*c));
   vec2 n=vec2(p.x,p.y-line)/halfLip;
   float room=still*smoothstep(-19.0,-8.0,p.y)*(1.0-smoothstep(16.0,38.0,p.y));
   if(uJawOn>0.5)room*=1.0-smoothstep(-15.0,-3.0,jawAt(headOf(vUv)).x);
   vec2 a=(n-vec2(-1.0,0.0))/vec2(0.62,0.55),b=(n-vec2(1.0,0.0))/vec2(0.62,0.55);
   float lower=smoothstep(-0.16,0.22,n.y);
   float shift=mix(0.74*uMouth.x,uLowerShift,lower);
   vec2 d=vec2(0.066*shift,-0.012*shift*n.x)*exp(-n.x*n.x/1.35-n.y*n.y/0.32);
   d+=uMouth.y*vec2(-0.042,-0.073)*exp(-dot(a,a))+uMouth.z*vec2(0.042,-0.073)*exp(-dot(b,b));
   float press=uMouth.w*exp(-n.x*n.x/0.95-n.y*n.y/0.24);
   d.y-=press*(0.018+mix(0.12,0.20,lower)*n.y);
   d.x+=0.024*press*n.x;
   p-=d*halfLip*room;
  }
  if(abs(p.x)>max(halfLip+34.0,JAW_WIDTH)||p.y<-19.0||p.y>(uJawOn>0.5?chinDist+64.0:51.0)){
   vec2 under=tucked(p);
   if(under!=vec2(0.0)){gPhotoUv=gAt+basis()*under;src=photoGrad(gPhotoUv,gradX,gradY);}
   return src;
  }
  // Still lips also reflect the lights during a head turn.
  if(!fidget&&jaw+smile+purse==0.0&&(abs(p.x)>halfLip||abs(p.y)>16.0))return src;
  // Rounded vowels draw the corners in and make the opening taller, not flatter.
  float width=halfLip+8.0*uSmileMove.x*smile-min(0.36*halfLip,12.0*purse);
  float u=p.x/width;
  float rim=1.0-smoothstep(width,width+13.0+12.0*purse,abs(p.x));
  float falloff=rim*smoothstep(-19.0,-8.0,p.y);
  float t=clamp(u,-1.0,1.0);
  float seam=seamAt(t);
  float lift=smile*uSmileMove.y*(3.0+7.0*min(1.0,u*u));
  // On rounded vowels the lips touch at the sides. Narrow the opening
  // independently of the outer lip so the corners stay on the skin.
  float funnel=smoothstep(0.06,0.46,purse)*(1.0-smoothstep(0.18,0.45,jaw));
  float innerU=u/(1.0-0.52*funnel);
  float oval=max(0.0,1.0-innerU*innerU);
  // Flatten the centre of the lower lip as the mouth opens wide.
  oval*=1.0+0.52*min(1.0,u*u)*smoothstep(0.45,1.0,jaw);
  float arch=pow(oval,mix(0.90,0.66,smoothstep(0.15,0.75,jaw)));
  // Biting the lip, only the middle is open, where the teeth come down on it.
  float bite=uBite*exp(-pow(abs(u-0.05)/0.62,4.0));
  arch*=mix(1.0,exp(-pow(abs(u-0.05)/0.66,6.0)),uBite);
  // The upper lip hardly drops in speech, so half of the front teeth stay in view.
  float top=seam-lift+0.5*jaw+0.1*jaw*arch+1.4*jaw*(1.0-arch);
  top+=2.2*uDental*arch*smoothstep(0.04,0.12,jaw);
  float pout=purse*smoothstep(0.03,0.12,jaw);
  top-=2.6*pout*arch;
  // The edge of the upper lip is no arc: a small bead hangs in the middle, with a
  // shallow hollow on either side; the lower lip answers with two soft pads.
  float part=0.6*smoothstep(0.05,0.30,jaw)*(1.0-0.5*smile);
  float bottom=top+(jaw*27.5+3.6*pout)*arch-0.25*part*exp(-pow((abs(u)-0.26)/0.17,2.0));
  // The flesh gives way under each tooth and comes up between them.
  if(bite>0.0){float tooth=abs(fract(p.x/(0.34*halfLip)+0.5)-0.5)*2.0;bottom-=bite*0.55*smoothstep(0.55,0.0,tooth);}
  top+=part*(0.62*exp(-pow(u/0.15,2.0))-0.42*exp(-pow((abs(u)-0.36)/0.17,2.0)));
  float gap=min(p.y-top,bottom-p.y);
  // Only the continuous photo surface draws the opening and inner shadow.
  // Feather on opaque lip tissue and keep the turned cheek on the 3D head.
  gLipSupport=smoothstep(0.0,0.05,jaw)*smoothstep(-6.0,-2.0,min(gap,width-abs(p.x)));
  // Past the corner the skin follows by a constant shift that fades out; scaling
  // it would pull hair and background across the jawline.
  vec2 q=vec2(sign(u)*(abs(u)<1.0?abs(u)*halfLip:halfLip+abs(p.x)-width),p.y-top+seam);
  // Neither lip reaches into the opening: what lies there is the dark line itself.
  if(p.y>0.5*(top+bottom))q.y=mix(q.y-(bottom-top),max(q.y-(bottom-top),seam),step(abs(u),1.0));
  else q.y=mix(q.y,min(q.y,seam),step(abs(u),1.0));
  // The wet edge of the bitten lip is rolled in behind the teeth.
  if(bite>0.0&&p.y>bottom){float down=(p.y-bottom)/halfLip;q.y+=halfLip*bite*(0.25*exp(-down/0.42)+0.16*exp(-down*down/0.42));}
  q.y+=clamp(jaw*8.0,0.0,1.0)*sign(q.y-seam)*1.05*exp(-0.18*abs(q.y-seam))*smoothstep(1.12,0.94,abs(innerU));
  // Measure clearance from the *moved* jaw. At full opening the lower
  // lip sits near the old chin and would otherwise fade into bare skin.
  float swing=0.0;
  if(uJawOn>0.5){
   if(jaw>0.0)swing=jawDrop(headOf(vUv),p.x,jaw);
   float distanceToJaw=jawAt(headOf(vUv-basis()[1]*swing)).x;
   falloff*=1.0-smoothstep(-15.0,-3.0,distanceToJaw);
  }
  falloff*=1.0-smoothstep(25.5-15.0*smile*max(0.0,uSmileMove.y-1.0),50.0,p.y-swing);
  vec2 from=mix(p,q,falloff);
  if(uJawOn>0.5&&jaw>0.0){
   // The whole lower jaw swings down with the lip instead of stretching above
   // a fixed chin; the neck is a separate layer, so nothing below is dragged.
   // At large openings the lip corners move much less than the chin.
   // Spread the displacement over enough skin to keep the UVs monotone.
   float extra=max(0.0,swing-(bottom-top));
   float below=smoothstep(0.0,20.0+0.95*extra,p.y-bottom);
   vec2 chinFrom=vec2(mix(q.x,p.x,smoothstep(0.0,14.0,p.y-bottom)),p.y-swing);
   from=mix(from,chinFrom,below*smoothstep(0.0,0.02,jaw));
  }
  // Same mip level as the untouched photo while the mouth is closed, so the skin
  // around it does not sharpen each time a small movement starts.
  from+=tucked(from);
  float fine=1.0-smoothstep(0.0,0.10,jaw);
  float own=dot(src.rgb,vec3(0.3,0.59,0.11));
  gPhotoUv=mouth+basis()*from;
  src=photoGrad(gPhotoUv,gradX*fine,gradY*fine);
  // Skin that comes out from under the hair must not bring the hair along;
  // strands outside the map may follow each other as before.
  vec4 veil=hairAt(gPhotoUv);
  src.rgb=mix(src.rgb,veil.rgb,smoothstep(0.0,0.4,veil.a)*smoothstep(0.05,1.0,length(from-localAt(mouth)))*smoothstep(0.18,0.40,own/uSkinLum));
  float parted=smoothstep(0.0,1.0,bottom-top)*smoothstep(0.04,0.10,jaw);
  // A lip is a roll, not a sheet. Towards the opening it turns inward: the upper
  // one away from the light, the lower one through a wet highlight first. Both
  // get redder where the moist inner lining begins.
  float upper=max(0.0,top-p.y),lowerLip=max(0.0,p.y-bottom),within=smoothstep(1.02,0.80,abs(u))*parted;
  float isUpper=1.0-step(0.5*(top+bottom),p.y);
  float e=mix(lowerLip,upper,isUpper);
  float turn_=mix(0.40*exp(-e/0.45)+0.13*exp(-e/1.5),0.50*exp(-e/0.55)+0.20*exp(-e/1.9),isUpper)*within;
  float moist=exp(-e/1.1)*within;
  src.rgb*=(1.0-turn_*vec3(0.80,1.0,1.0))*mix(vec3(1.0),vec3(1.0,0.90,0.91),moist);
  // Teeth press a groove into it; the skin beyond is drawn tight.
  if(bite>0.0)src.rgb*=1.0+(1.0-isUpper)*bite*parted*(-0.42*exp(-e/0.9)-0.16*exp(-e/2.6)+0.07*exp(-pow(abs(e-3.6)/1.7,2.0)));
  float broken=photoLod(mouth+basis()*vec2(from.x,from.y+2.0),0.0).g-photoLod(mouth+basis()*vec2(from.x,from.y+2.0),3.5).g;
  // The vermilion rolls away from the seam. Its narrow, broken reflection
  // travels around that roll even with the lips closed. Keep it off the teeth.
  float lipWidth=1.0-smoothstep(0.58,0.97,abs(u));
  float depth=mix(7.7,5.2,isUpper)*(1.0-0.48*u*u);
  float band=lipWidth*smoothstep(0.1,1.1,e)*(1.0-smoothstep(0.55,1.0,e/max(0.1,depth)));
  if(band>0.001){
   float roll=mix(0.62-0.16*e,-0.46+0.16*e,isUpper);
   vec3 lipN=normalize(vec3(u*(0.54+0.26*purse)+clamp(1.8*broken,-0.10,0.10),roll+0.08*jaw,1.0));
   vec3 wetN=uPoseMat*lipN;
   float grain=clamp(0.64+10.0*broken,0.12,1.55);
   float wet=skinGloss(wetN,keyDir(),0.285)+0.48*skinGloss(wetN,fillDir(),0.30);
   float shine=band*grain*mix(1.0,0.48,isUpper)*wet;
   // Add only to the existing wet reflection, rolling off near white.
   shine+=uLipGloss*2.5*shine*max(0.0,1.0-shine)/(1.0+2.5*shine);
   src.rgb+=(1.0-src.rgb)*vec3(1.0,0.94,0.92)*shine;
  }
  // The slit is there from the first moment, dark at first: light only reaches
  // the teeth once the lips are a few millimetres apart.
  float slit=bottom-top,ajar=smoothstep(0.0,0.35,slit);
  float aperture=smoothstep(-0.55,0.45,gap)*ajar;
  // Just inside, the lips shade whatever lies behind them.
  float shadeIn=(0.34*exp(-max(0.0,bottom-p.y)/0.8)+0.62*exp(-max(0.0,p.y-top)/1.15))*ajar;
  shadeIn=mix(0.97,shadeIn,smoothstep(1.4,5.0,slit));
  // Protruding lips leave the teeth farther back in shadow.
  shadeIn=mix(shadeIn,1.0,0.55*funnel);
  // The teeth stand at the very front then, in the light.
  if(bite>0.0)shadeIn=mix(shadeIn,(0.12*exp(-max(0.0,bottom-p.y)/0.5)+0.60*exp(-max(0.0,p.y-top)/0.8))*ajar,bite);
  src.rgb=mix(src.rgb,vec3(0.045,0.010,0.012),aperture);
  src.a*=1.0-aperture*(1.0-min(0.97,shadeIn));
  return src;
 }
 vec4 portrait(vec4 src){
  vec4 seen=moving(src);
  if(uMatteOn>0.5){
   float turn=length(vec3(uPoseMat[2].xy,uPoseMat[0].y))+0.6*expression.x;
   vec2 h=headOf(gPhotoUv);
   vec2 side=h-uJawC;
   float tail=side.x<0.0?uRearHair.x*(1.0-uLongHair.x):uRearHair.y*(1.0-uLongHair.y);
   if(tail>0.0&&abs(side.y)<22.0&&abs(side.x)>38.0){
    float weight=tail*(1.0-smoothstep(11.0,22.0,abs(side.y)))*smoothstep(38.0,50.0,abs(side.x));
    float raw=textureLod(uPhotoTex,gPhotoUv,0.0).a;
    // Drop small islands between the cheek and the first tail pixels.
    // Follow the outward slope of the cheek towards the ear.
    vec2 up=uvOf(h+vec2(1.15*sign(side.x),4.0));
    float along=textureLod(uPhotoTex,up,0.0).a;
    raw*=mix(1.0,along,smoothstep(-1.0,2.0,side.y)*(1.0-smoothstep(4.0,9.0,side.y)));
    seen.a=mix(seen.a,min(seen.a,raw),weight);
   }
   // A turn can reveal the patch that was under hair at the side of
   // the jaw. Continue neck colour there even where the cut fades out.
   if(uJawOn>0.5&&turn>0.0&&h.y<uJawC.y){
    vec3 j=jawAt(h);
    float side=smoothstep(0.40,0.78,abs(j.z))*(1.0-smoothstep(1.22,1.42,abs(j.z)));
    float reveal=side*smoothstep(-1.25,3.5,j.x)*(1.0-smoothstep(22.0,38.0,j.x))*smoothstep(0.0,0.08,turn);
    if(reveal>0.0){
     vec3 neck=textureLod(uUnderTex,vec2(gPhotoUv.x,1.0-gPhotoUv.y),0.0).rgb;
     seen.rgb=mix(seen.rgb,neck,matteAt(gPhotoUv).g*reveal);
    }
   }
   return seen;
  }
  vec2 side=headOf(gPhotoUv)-uJawC;
  vec4 open=side.x<0.0?uBareL:uBareR;
  if(open.x>0.0&&abs(side.x)>32.0&&side.y<84.0&&side.y>-40.0){
   float reveal=smoothstep(0.0,0.12,length(uPoseMat[2].xy));
   // Keep the pale background fringe outside the newly exposed jaw.
   vec2 inside=uvOf(uJawC+side+vec2(-sign(side.x),0.85)*1.15);
   vec4 next=textureLod(uPhotoTex,inside,0.0);
   float edge=1.0-smoothstep(0.80,1.0,seen.a);
   #ifndef PHOTO_HEAD
   float across=sign(side.x)*uPoseMat[2].x;
   if(open.y>0.0&&across>0.0){
    // Only the exposed ear turns behind the cheek. Compress its full
    // profile toward the root, keeping the lobe round until it disappears.
    float y=side.y-22.0;
    float root=open.y-1.9+0.21*y;
    float shrink=smoothstep(0.012,0.31,across)*smoothstep(-11.0,-1.0,y)*(1.0-smoothstep(45.0,60.0,y));
    float beyond=abs(side.x)-root;
    if(beyond>0.0&&shrink>0.0){
     float shift=beyond*(1.0/(1.0-0.965*shrink)-1.0);
     vec2 from=uvOf(uJawC+side+vec2(sign(side.x)*shift,0.0));
     seen=textureLod(uPhotoTex,from,0.65*shrink);
     seen.a*=1.0-smoothstep(26.0,30.0,shift);
     seen.a*=1.0-smoothstep(0.9,1.0,shrink)*smoothstep(0.0,0.55,beyond);
    }
   }
   #endif
   edge=max(edge,1.0-smoothstep(0.95,1.0,textureLod(uPhotoTex,uvOf(uJawC+side+vec2(sign(side.x),-0.85)*0.65),0.0).a));
   seen.rgb=mix(seen.rgb,next.rgb,reveal*edge*next.a);
  }
  float hair=hairAt(vUv).a;
  if(hair>0.5)gPhotoUv=vUv;
  seen=swayed(mix(seen,src,hair),vUv);
  if(gSway>0.5)gPhotoUv=vUv;
  return seen;
 }
`;

// ---------------------------------------------------------------------------
// Performance: one place that decides how the face and head move over time.
//
// Nothing here is switched on or off. Every value chases its target through a
// critically damped spring, so position and speed are both continuous when the
// avatar starts to talk, changes emotion, is interrupted or goes back to idle.
// ---------------------------------------------------------------------------
function spring(value=0){
 let x=value,v=0;
 return {
  get value(){return x},
  // rate: about 5/rate seconds to settle. Exact for any frame time.
  to(goal,rate,dt){
   const a=x-goal,b=v+a*rate,e=Math.exp(-rate*dt);
   x=goal+(a+b*dt)*e;v=(v-b*rate*dt)*e;
   if(Math.abs(x-goal)<1e-5&&Math.abs(v)<1e-5){x=goal;v=0}
   return x;
  },
  set(value){x=value;v=0}
 };
}

// Each gesture has its own timing, in fractions of its duration. Take up
// tension quickly and let it dissipate more slowly. Sample variation only
// once per gesture so that motion stays continuous at different frame rates.
const pulse=(t,start,peak,release,end)=>
 smooth01(start,peak,t)*(1-smooth01(release,end,t));
const FIDGETS=[
 // Shift, then a smaller correction. The trailing corner stays at rest.
 {time:1.36,at:(t,dir,r)=>{
  const shift=dir*(pulse(t,0,0.22,0.26,0.58)-(0.34+0.28*r)*pulse(t,0.36,0.59,0.62,1));
  return [shift,0.36*Math.max(0,-shift),0.36*Math.max(0,shift),0,0,0.045*pulse(t,0,0.3,0.38,0.86)];
 }},
 // Two impulses on the same side, with a variable gap and a weaker echo.
 {time:1.06,at:(t,dir,r)=>{
  const delay=0.35+0.14*r;
  const k=pulse(t,0,0.16,0.18,0.51)+(0.52-0.22*r)*pulse(t,delay,delay+0.16,delay+0.18,1);
  return [0.12*dir*k,dir<0?k:0,dir>0?k:0,0,0,0];
 }},
 // A short seal. Avoid pursing the lips as they press together.
 {time:1.14,at:(t,dir,r)=>{
  const k=pulse(t,0,0.26,0.35+0.2*r,1);
  return [0.045*dir*k,0,0,k,0,0];
 }},
 // Gather first, shift a little later, release the pressure before relaxing.
 {time:1.42,at:(t,dir,r)=>[
  0.53*dir*pulse(t,0.14,0.41,0.48+0.1*r,0.94),0,0,
  0.25*pulse(t,0,0.24,0.29,0.68),0,0.17*pulse(t,0,0.31,0.44,1)
 ]},
 // One corner starts a smile, the other catches up and releases first.
 {time:1.85,at:(t,dir,r)=>{
  const lead=0.56*pulse(t,0,0.31,0.42+0.1*r,1);
  const follow=0.30*pulse(t,0.07+0.06*r,0.41,0.46,0.88);
  return [0,dir<0?lead:follow,dir>0?lead:follow,0,0.085*pulse(t,0.06,0.37,0.50,1),0];
 }}
];

const MOOD=['jaw','smile','blink','purse','brow','inner','outer','knit','skew','frown','chin','sneer','stretch','wide','wink','smirk','blush','press','lean','cock','lookX','lookY','twitch','bite'];
// The bare pair [smile, brow] is an expression too, with a fitting head pose.
const moodOf=e=>!Array.isArray(e)?e||{}:{smile:e[0],brow:e[1],
 lean:e[1]>0.6?-0.16:e[1]>0.2&&e[0]<0.2?0.12:-0.10*e[0],cock:e[0]>0.3?0.20:e[1]>0.2&&e[1]<0.6?-0.16:0};
// An expression at part of its strength.
const scaledMood=(e,k)=>e?Object.fromEntries(Object.entries(e).map(([n,v])=>[n,v*k])):null;

// The build's constants (config.go), handed over in the page's app-config meta tag.
function buildInfo(text=document.querySelector('meta[name="app-config"]')?.content){
 let info={};
 try{info=JSON.parse(text)||{}}catch{}
 const limit=k=>{const v=Math.round(info.pose?.[k]);return v>=1&&v<=100?v:100};
 return {version:String(info.version||'dev'),pose:{yaw:limit('yaw'),pitch:limit('pitch'),roll:limit('roll')}};
}

// Scale the spring response, never the audio clock or the destination.
// 50% gives a head turn about 0.7 s to settle. The eyes lead the head.
const cueRate=(rate,speed)=>speed==null?rate:rate*(0.2+0.008*speed);
const poseAxes=['pYaw','pPitch','pRoll'];
function performer(random=Math.random){
 const smooth=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t)};
 const springs=n=>Array.from({length:n},()=>spring());
 const life=spring(),talk=spring(),free=spring(1),pupil=spring();
 const base=springs(5),mood=springs(MOOD.length),gesture=springs(4),look=springs(2),pose=springs(3),carry=springs(3);
 const mouth=springs(6),lowerShift=spring();
 const restTime=()=>2.5+4.5*random();
 let act=null,previous=-1,due=null,shown=null,since=0,jerk=0,jerked=0;
 const jolt=(t,at,long)=>t>at&&t<at+long?Math.sin(Math.PI*(t-at)/long)**2:0;
 const phase=Array.from({length:8},()=>random()*6.283);
 const wave=(k,speed)=>Math.sin(speed*clock+phase[k])*0.62+Math.sin(speed*1.73*clock+phase[(k+3)%8])*0.38;
 let last=null,clock=0,next=1.3,start=-10,hold=0,gx=0,gy=0,source=null,lips=[0,0,0];

 return function perform(now,o){
  const first=last===null,dt=first?0:Math.max(0,Math.min(0.1,(now-last)/1000));
  last=now;clock+=dt;
  if(first){
   o.base.forEach((x,i)=>base[i].set(x));
   (o.pose||[0,0,0]).forEach((x,i)=>pose[i].set(x));
  }
  // At rate 4 the damped spring covers 95% of the return in 1.2 seconds.
  // New manual targets still respond immediately during the return.
  const speeds=o.cueSpeeds;
  const rateFor=(target,rate,speed)=>o.returning&&!target?4:cueRate(rate,speed);
  const alive=life.to(o.idle?1:0,o.idle?2.6:6,dt);
  const talking=talk.to(o.talk?1:0,o.talk?5:2.6,dt);

  // Glances: the eyes lead and the head follows. While talking they are
  // shorter, smaller and rarer, because a speaker mostly holds eye contact.
  if(clock>=next){
   start=clock;
   hold=(0.85+random()*1.6)*(o.talk?0.5:1);
   next=start+hold+(3.1+random()*4.2)*(o.talk?1.25:1);
   const size=o.talk?0.55:1;
   gx=(random()<0.5?-1:1)*(0.58+0.42*random())*size;
   gy=(random()*1.5-0.75)*size;
  }
  const t=clock-start;
  const glance=smooth(t/0.24)*(1-smooth((t-hold)/0.35));
  const follow=smooth((t-0.12)/0.87)*(1-smooth((t-hold-0.13)/1.25));
  const breath=Math.sin(1.39*clock+0.27*Math.sin(0.51*clock));

  // Speech gestures: nods, turns and brows that land on stressed syllables.
  // They are requested a little early to make up for the spring's delay.
  const g=o.clip?.gesture?.(o.sec+0.14)||[0,0,0,0];
  const [nod,turn,tilt,accent]=gesture.map((s,i)=>s.to(g[i],13,dt));

  // Mood arrives quickly and leaves slowly, like a real smile.
  const want=moodOf(o.emotion),winks=Boolean(want.wink);
  if(winks!==shown){shown=winks;since=clock}
  const wink=o.cueWink??((clock-since)%5.2>0.62?0:want.wink||0);
  // The corner of the mouth jerks up twice or three times and rests for a while.
  const side=Math.sign(want.twitch||0);
  if(side!==jerk){jerk=side;jerked=clock}
  const beat=(clock-jerked)%4.4,twitch=(want.twitch||0)*Math.min(1,jolt(beat,0.02,0.34)+0.8*jolt(beat,0.34,0.30)+0.45*jolt(beat,0.74,0.36));
  const m={};
  MOOD.forEach((k,i)=>{
   const head=k==='lean'||k==='cock';
   // A wink is over in a moment and comes back now and then.
   const goal=k==='wink'?wink:k==='twitch'?twitch:want[k]||0;
   // A scripted direction can last only a word. Keep the slower conversational
   // release for ordinary chat, but let short cues reach their intended weight.
   const rate=k==='wink'?16:k==='twitch'?34:o.scripted?(head?7:12):head?2.3:Math.abs(goal)>Math.abs(mood[i].value)?5.2:2.3;
   m[k]=mood[i].to(goal,k==='twitch'?rate:k==='wink'?Math.max(9,cueRate(rate,speeds?.wink??speeds?.face)):rateFor(goal,rate,speeds?.face),dt);
  });

  // Lips follow the voice exactly. When the source changes or is cut off, the
  // difference is carried over and melts away instead of jumping.
  const shape=mouthSize(o.clip?o.clip.motion(o.sec):[0,0,0],o.mouthSize);
  if(source!==(o.clip||null)){
   shape.forEach((x,i)=>carry[i].set(lips[i]-x));
   source=o.clip||null;
  }
  lips=shape.map((x,i)=>Math.max(0,x+carry[i].to(0,18,dt)));

  // Start a fresh rest after speech or manual posing. Never queue up
  // gestures while the animator is suspended.
  const resting=o.idle&&!o.talk&&!o.clip&&!o.liveMic&&o.base[0]<0.03&&o.base[1]<0.08&&o.base[3]<0.08;
  if(!resting){act=null;due=null}
  else if(due===null)due=clock+restTime();
  else if(clock>=due){
   // Draw from the other four gestures without retrying a random draw.
   const count=FIDGETS.length-(previous>=0?1:0);
   let index=Math.min(count-1,Math.floor(random()*count));
   if(previous>=0&&index>=previous)index++;
   previous=index;
   const {time,at}=FIDGETS[index];
   const duration=time*(0.83+0.39*random());
   act={at,duration,start:clock,dir:random()<0.5?-1:1,size:0.47+0.42*random(),variation:random()};
   due=clock+duration+restTime();
  }
  if(act&&clock-act.start>=act.duration)act=null;
  const small=act?.at((clock-act.start)/act.duration,act.dir,act.variation);
  const lip=mouth.map((s,i)=>s.to(small?small[i]*act.size:0,!resting?28:i===0?22:16,dt));
  const lower=lowerShift.to(lip[0],resting?32:40,dt);

  const v=base.map((s,i)=>s.to(o.base[i],rateFor(o.base[i],11,speeds?.face),dt));
  v[1]=Math.min(1,v[1]+lip[4]);v[3]=Math.min(1,v[3]+lip[5]);
  // Speech owns the jaw and the lips; the mood only colours them.
  const quiet=1-talking;
  v[0]=Math.min(1,v[0]+m.jaw*quiet);v[3]=Math.min(1,v[3]+m.purse*quiet);
  applySpeech(v,lips,[m.smile,m.brow],talking);
  v[2]=Math.max(v[2],m.blink);
  lip[3]=Math.max(lip[3],m.press*quiet);
  v[4]=Math.min(1,v[4]+alive*(0.30*accent+0.05*Math.max(0,wave(5,0.43))));

  // Gaze sliders take over from the glances through one weight.
  const gazeRate=o.follow?18:speeds?.lookX==null?9:cueRate(15,speeds.lookX);
  const own=free.to(o.look?0:1,speeds?.lookX==null?7:gazeRate,dt);
  const sight=look.map((s,i)=>s.to(o.look?o.look[i]:0,rateFor(o.look,gazeRate),dt));
  const calm=1-0.35*talking;
  // A stressed syllable must not reverse a small explicit turn or tilt.
  const direction=pose.map((s,i)=>s.to(o.pose?o.pose[i]:0,o.drag?30:rateFor(o.pose?.[i],12,speeds?.[poseAxes[i]]),dt));
  const automatic=i=>1-0.93*smooth(Math.abs(direction[i])/0.16);
  return {
   v,tongue:o.clip?.tongue?.(o.sec)??null,moodBrow:[m.inner,m.outer,m.knit,m.skew],
   moodMouth:[m.frown*(1-0.35*talking),m.chin*(1-0.8*talking),m.sneer*(1-0.4*talking),m.stretch*(1-0.6*talking)],
   moodMore:[m.wide,m.wink,m.smirk+1.7*m.twitch,m.blush],bite:Math.max(0,m.bite)*quiet,
   mouth:lip.slice(0,4),lowerShift:lower,breath:alive*breath,talking,free:own,
   pupil:pupil.to(o.pupil||0,rateFor(o.pupil,8),dt),
   look:[sight[0]+own*m.lookX+own*alive*gx*glance*0.105,sight[1]+own*m.lookY+own*alive*gy*glance*0.065],
   yaw:automatic(0)*alive*(0.105*calm*wave(0,0.47)+0.35*gx*follow+talking*(0.20*wave(1,0.83)+0.22*turn)),
   pitch:automatic(1)*alive*(0.105*breath+0.062*calm*wave(2,0.41)+0.19*gy*follow+talking*(0.09*wave(3,0.97)+0.27*nod)+m.lean),
   roll:automatic(2)*alive*(0.055*wave(4,0.39)+0.045*gx*follow+talking*(0.10*wave(6,0.61)+0.16*tilt)+0.55*m.cock),
   pose:direction
  };
 };
}

return {neckJoint,RIG,NECK_FOLLOW,clampRig,OUTLINE,clampOutline,outlineCurve,outlineRadius,fitCrown,outlinePoints,shoulderJoints,createHeadMotion,neckPoseShader,portraitPose,hairDome,fitPhotoSupport,fitPhotoNeck,portraitFeatures,lipCurve,SEAM_N,seamLine,estimateChinY,EYE_PATCH,analyzeEye,scleraVessels,templeMasks,lidFold,autoFold,foldLine,eyeAtlas,autoEyelids,clampEyelids,LID_MASK,emptyLidMask,encodeLidMask,decodeLidMask,dabLidMask,paintLidTexture,lidMaskTexture,eyelidShape,closedLineAt,DEFAULT_SKIN,MAX_DIMPLES,CREASE_TOP,plainCrease,findCreases,creaseLines,creasePoints,creaseThrough,SMILE,clampGlasses,clampFace,faceUniforms,setFaceUniforms,buildEyeAtlas,normalizeOralGeometry,fitOralPose,preparePhotoHeadMesh,RIM,JAW_SPAN,JAW_N,fitUvToHead,photoCamera,trueShape,meshNormals,photoReader,earEnds,fitLens,closeSockets,fitReport,alignFace,roundJaw,chinEdge,jawContour,fitJawMesh,SHADOW_ROWS,neckShadow,jawShadowAtlas,neckSpan,neckRoom,collarSlack,jawTravel,faceTone,sampleJaw,earRoot,bareNeck,neckTones,freeJaw,carryRim,splitJawPose,jawTrust,wideJaw,freeNeck,hairReader,hairBehind,hairCore,rearHairRows,behindWeights,clothTops,clothNear,edgeHold,headPaint,neckMaps,neckPiece,neckWidth,neckSides,NECK_DEPTH,neckTwist,withFace,neckColumn,repairNeckWeight,wirePose,relaxPose,reliefField,LID_COLS,lidField,surfaceLimit,portraitSurface,HAIR_MASK,WIDE_MASK,emptyWideMask,decodeWideMask,decodeMotionMask,motionRegions,motionWeights,widePaint,wideHair,wideSkin,swayField,emptyHairMask,decodeHairMask,HAIR_LAYERS,hairPower,clampHair,decodeHairMap,FACE_PARTS,decodeLabels,hairField,hairCover,hairPlate,readSkinSheet,loadSkinSheet,layOut,spread,poresOf,jawFillWeight,skullOf,headRim,jawHairPixel,jawShadePixel,closeShade,strandGaps,looseThreads,hairMatteSteps,hairMatte,packParts,unpackParts,withThreads,SWING_N,swingField,HAIR_STILL,hairReach,hairDepthField,hairSwing,rimOf,buildJawLayer,sceneBehind,createScene,FORM,clampForm,naturalDepth,wholeGain,formFrame,throatWeight,wholeDepth,formDepth,TEETH,clampTeeth,tuneOral,perspectiveShader,neckSurfaceShader,neckRigShader,LASHES,lashStrands,lidDepth,lashMesh,lidCurveShader,featureShader,spring,scaledMood,buildInfo,performer};
})();
const module5=(()=>{
const {EMOTIONS,POSE_PRESETS}=module2;


// ---------------------------------------------------------------------------
// Motions (.dkm): what an avatar says and does over time, for any avatar.
//
// A motion is one track of clips. A clip holds the voice, sentence by sentence, the script
// and the directions of that script with their times: no key frames, and no avatar. The lips
// follow the voice again wherever it is played.
//
// {type:'dkst-motion', version:1, limit:{yaw,pitch,roll}, clips:[{
//   start, length,                      seconds
//   script,                             as typed, with its {directions}
//   begin:{mood,power,face,pose,look},  what was set before it began; left out if nothing was
//   cues:[{time,name,power,speed}],     seconds from the start of the clip
//   lines:[{at,length,text,sound}]      sound: an MP3 in base64
// }]}
// limit: how far the sliders of the head went, in percent; directions are shares of it.
// ---------------------------------------------------------------------------
const MOTION_TYPE='dkst-motion',MOTION_VERSION=1;
const AXES=['pYaw','pPitch','pRoll'];
const num=(v,lo,hi,or=lo)=>Number.isFinite(+v)?Math.max(lo,Math.min(hi,+v)):or;
const list=v=>Array.isArray(v)?v:[];
const round=v=>Math.round(v*1000)/1000;

function toBase64(bytes){
 let s='';
 for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));
 return btoa(s);
}
function fromBase64(text){
 const s=atob(text),out=new Uint8Array(s.length);
 for(let i=0;i<s.length;i++)out[i]=s.charCodeAt(i);
 return out;
}
const known=name=>name==='무표정'||Object.hasOwn(EMOTIONS,name)||Object.hasOwn(POSE_PRESETS,name);
const readLimit=l=>({yaw:num(l?.yaw,1,100,35),pitch:num(l?.pitch,1,100,35),roll:num(l?.roll,1,100,100)});
function readBegin(b){
 if(!b||typeof b!=='object')return null;
 return {mood:Object.hasOwn(EMOTIONS,b.mood)?b.mood:'',power:num(b.power,0,100,100),
  face:[0,1,2,3,4].map(i=>num(b.face?.[i],0,100)),pose:[0,1,2].map(i=>num(b.pose?.[i],-100,100,0)),look:[0,1].map(i=>num(b.look?.[i],-100,100,0))};
}

// The content of a file, checked: sounds as bytes, clips in order and apart from each other.
function readMotion(data){
 if(typeof data==='string')try{data=JSON.parse(data)}catch{data=null}
 if(data?.type!==MOTION_TYPE)throw Error('모션 파일(.dkm)이 아닙니다.');
 if(!(data.version<=MOTION_VERSION))throw Error('더 새로운 버전에서 만든 모션 파일입니다. 앱을 업데이트하세요.');
 let end=0;
 const clips=list(data.clips).map(c=>{
  const length=num(c?.length,0.05,36000,0.05);
  return {start:num(c?.start,0,360000),length,script:String(c?.script??''),begin:readBegin(c?.begin),
   cues:list(c?.cues).filter(q=>known(q?.name)).map(q=>({time:num(q.time,0,length),name:q.name,power:num(q.power,0,100,100),speed:num(q.speed,10,100,50)})).sort((a,b)=>a.time-b.time),
   lines:list(c?.lines).map(l=>{
    let sound;
    try{sound=fromBase64(l.sound)}catch{}
    if(!sound?.length)throw Error('모션 파일의 음성이 손상되었습니다.');
    return {at:num(l.at,0,length),length:num(l.length,0,length),text:String(l.text??''),sound};
   }).sort((a,b)=>a.at-b.at)};
 }).sort((a,b)=>a.start-b.start);
 for(const c of clips){c.start=Math.max(c.start,end);end=c.start+c.length}
 return {limit:readLimit(data.limit),clips};
}
function writeMotion(clips,limit){
 return JSON.stringify({type:MOTION_TYPE,version:MOTION_VERSION,limit:readLimit(limit),
  clips:[...clips].sort((a,b)=>a.start-b.start).map(({start,length,script,begin,cues,lines})=>({
   start:round(start),length:round(length),script,...(begin?{begin}:{}),
   cues:cues.map(({time,name,power,speed})=>({time:round(time),name,power,speed})),
   lines:lines.map(({at,length,text,sound})=>({at:round(at),length:round(length),text,sound:toBase64(sound)}))
  }))});
}
const motionLength=clips=>clips.reduce((n,c)=>Math.max(n,c.start+c.length),0);

// What happens when, in order: a clip begins, gives a direction, ends. One that ends just
// where the next begins comes first.
function motionEvents(clips){
 return clips.map((clip,index)=>({clip,index})).sort((a,b)=>a.clip.start-b.clip.start).flatMap(({clip,index})=>[
  {time:clip.start,begin:clip,index},...clip.cues.map(cue=>({time:clip.start+cue.time,cue})),{time:clip.start+clip.length,end:clip}
 ]).sort((a,b)=>a.time-b.time);
}

// The directions as the studio follows them, without its sliders. now: seconds.
function createDirector(limit){
 const far=readLimit(limit),reach={pYaw:far.yaw,pPitch:far.pitch,pRoll:far.roll},blank=()=>({mood:'',power:100,face:[0,0,0,0,0],pose:[0,0,0],look:[0,0],speeds:{},wink:null});
 let state=blank();
 return {
  get state(){return state},
  begin(b){state=blank();if(b)Object.assign(state,{mood:b.mood,power:b.power,face:[...b.face],pose:b.pose.map((v,i)=>num(v,-reach[AXES[i]],reach[AXES[i]],0)),look:[...b.look]})},
  end(){state=blank()},
  cue({name,power,speed},now){
   const s=state,preset=POSE_PRESETS[name];
   if(preset){
    for(const [id,target] of Object.entries(preset)){
     const [values,i]=id==='lookX'?[s.look,0]:id==='lookY'?[s.look,1]:[s.pose,AXES.indexOf(id)];
     s.speeds[id]=speed;
     values[i]=Math.round(name==='자세 초기화'?values[i]*(1-power/100):target/100*(reach[id]??100)*power/100);
    }
    return;
   }
   if(name==='윙크'){s.wink={until:now+0.62,amount:power/100};s.speeds.wink=speed}
   s.speeds.face=speed;
   if(name==='무표정'||name==='중립'){
    const keep=1-power/100;
    s.face=s.face.map(v=>Math.round(v*keep));
    if(!keep)s.mood='';
    s.power=keep?Math.round(s.power*keep):100;
   }else{s.mood=name;s.power=power}
  }
 };
}

return {MOTION_TYPE,toBase64,fromBase64,readMotion,writeMotion,motionLength,motionEvents,createDirector};
})();
const module6=(()=>{
const {decodeHairMap,decodeMotionMask,WIDE_MASK,neckPoseShader,perspectiveShader}=module4;


// ---------------------------------------------------------------------------
// Glasses in the photograph. Left on the skin they would bend with every brow and lid. So
// they are taken off the face before anything else is made of it, and put back on as a
// sheet of their own in front of it, that turns with the skull and with nothing else.
//
// Where they are comes from the face parsing model (hairMask.glasses) and from the brush
// (face.glasses, see clampGlasses(); its mask lies on WIDE_MASK).
// ---------------------------------------------------------------------------
const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t)};

// Mean over a square, in place of a Gauss.
function blur(v,w,h,r){
 r=Math.max(0,Math.round(r));
 if(!r)return v;
 let from=v;
 for(const [n,m,step,next] of [[h,w,1,w],[w,h,w,1]]){
  const to=new Float32Array(v.length);
  for(let j=0;j<n;j++){
   const o=j*next;let sum=0;
   for(let i=-r;i<m+r;i++){
    if(i+r<m)sum+=from[o+(i+r)*step];
    if(i-r-1>=0)sum-=from[o+(i-r-1)*step];
    if(i>=0&&i<m)to[o+i*step]=sum/(Math.min(m-1,i+r)-Math.max(0,i-r)+1);
   }
  }
  from=to;
 }
 return from;
}
const grow=(v,w,h,r)=>blur(blur(v,w,h,r),w,h,1).map(q=>q>0.002?1:0);

// Fills what is not known with an even passage from one side to the other, as a skin of soap
// would lie in a ring of wire: a brow that shows above and below the frame goes on behind it.
// v: one value a pixel, changed in place where known is 0.
function fillIn(v,known,w,h){
 // Coarse to fine: half the size first, that is the start for this one.
 if(Math.min(w,h)>12){
  const W=Math.ceil(w/2),H=Math.ceil(h/2),small=new Float32Array(W*H),had=new Uint8Array(W*H);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
   let sum=0,m=0;
   for(let b=0;b<2;b++)for(let a=0;a<2;a++){const q=Math.min(h-1,2*y+b)*w+Math.min(w-1,2*x+a);if(known[q]){sum+=v[q];m++}}
   if(m){small[y*W+x]=sum/m;had[y*W+x]=1}
  }
  if(had.some(Boolean)){
   if(!had.every(Boolean))fillIn(small,had,W,H);
   for(let k=0;k<w*h;k++){
    if(known[k])continue;
    const x=clamp((k%w-0.5)/2,0,W-1),y=clamp(((k/w|0)-0.5)/2,0,H-1),i=x|0,j=y|0,I=Math.min(W-1,i+1),J=Math.min(H-1,j+1),a=x-i,b=y-j;
    v[k]=(small[j*W+i]*(1-a)+small[j*W+I]*a)*(1-b)+(small[J*W+i]*(1-a)+small[J*W+I]*a)*b;
   }
  }
 }
 const open=[];
 for(let k=0;k<w*h;k++)if(!known[k])open.push(k);
 for(let round=0;round<24;round++)for(const k of open){
  const x=k%w,y=k/w|0,mean=((x?v[k-1]:v[k])+(x<w-1?v[k+1]:v[k])+(y?v[k-w]:v[k])+(y<h-1?v[k+w]:v[k]))/4;
  v[k]+=1.5*(mean-v[k]);
 }
 return v;
}

// What the model has missed of a frame: places that touch it and have its colour. room: how
// far from what was found, in pixels. mask: 0 or 1, changed in place.
function followFrame(mask,rgba,w,h,room,mm){
 const n=w*h,r=2.5*mm,share=blur(Float32Array.from(mask),w,h,r),all=blur(new Float32Array(n).fill(1),w,h,r);
 const inside=[],outside=[];
 for(let c=0;c<3;c++){
  const own=blur(Float32Array.from(mask,(m,k)=>m*rgba[k*4+c]/255),w,h,r),both=blur(Float32Array.from(mask,(_,k)=>rgba[k*4+c]/255),w,h,r);
  inside.push(own.map((v,k)=>v/Math.max(1e-6,share[k])));outside.push(both.map((v,k)=>(v-own[k])/Math.max(1e-6,all[k]-share[k])));
 }
 const apart=(k,q,j)=>Math.max(...[0,1,2].map(c=>Math.abs(rgba[k*4+c]/255-q[c][j])));
 // More like the frame than like what lies beside it.
 const like=(k,j)=>apart(k,inside,j)<0.6*apart(k,outside,j);
 const far=new Float32Array(n).fill(Infinity),from=new Int32Array(n);
 let edge=[];
 for(let k=0;k<n;k++)if(mask[k]){far[k]=0;from[k]=k;if(like(k,k))edge.push(k)}
 while(edge.length){
  const next=[];
  for(const k of edge){
   const x=k%w,y=k/w|0,seed=from[k];
   for(const [a,b] of [[1,0],[-1,0],[0,1],[0,-1]]){
    const X=x+a,Y=y+b,o=Y*w+X;
    if(X<0||Y<0||X>=w||Y>=h||far[o]<=far[k]+1||far[k]+1>room||rgba[o*4+3]<128)continue;
    let d=0;for(let c=0;c<3;c++)d=Math.max(d,Math.abs(rgba[o*4+c]-rgba[seed*4+c])/255);
    if(d>0.085||!like(o,seed))continue;
    far[o]=far[k]+1;from[o]=seed;mask[o]=1;next.push(o);
   }
  }
  edge=next;
 }
}

// Parts a piece of the photograph (RGBA, w x h) into the face without the glasses and the
// glasses without the face; one laid over the other they are the photograph again.
// found, painted: a value for every pixel, 0 or 1 and -1 to 1. mm: pixels in one.
// keep: 1 where the face has to stay as it is, because dark glass hides an eye there.
function takeOff(rgba,w,h,{found,painted=null,mm,keep=null}){
 const n=w*h;
 followFrame(found,rgba,w,h,3.5*mm,mm);
 const core=blur(blur(Float32Array.from(found),w,h,0.35*mm),w,h,0.35*mm),near=new Float32Array(n);
 for(let k=0;k<n;k++){
  const p=painted?painted[k]:0;
  if(p<0)core[k]*=1+p;
  near[k]=core[k]>0.5||p>0.3?1:0;
 }
 // The model is a little narrow, and a frame has a soft edge and a shadow. Much further out
 // begin the brows, which are no glasses.
 const wide=grow(near,w,h,0.8*mm),zone=blur(blur(grow(wide,w,h,0.25*mm),w,h,0.25*mm),w,h,0.2*mm),known=new Uint8Array(n);
 for(let k=0;k<n;k++){
  if(painted&&painted[k]<0){wide[k]*=1+painted[k];zone[k]*=1+painted[k]}
  known[k]=!wide[k]&&rgba[k*4+3]>200?1:0;
 }
 // Even colour first, from the mean along the edge, not from single hairs and pores.
 const weight=blur(Float32Array.from(known),w,h,0.5*mm),even=[0,1,2].map(c=>{
  const v=blur(Float32Array.from(known,(m,k)=>m*rgba[k*4+c]/255),w,h,0.5*mm);
  for(let k=0;k<n;k++)v[k]=weight[k]>1e-3?v[k]/weight[k]:0;
  return v;
 }),bare=even.map(v=>fillIn(v.slice(),known,w,h));
 // Then the pores or hairs of a place above or below that has the same colour.
 const steps=[];for(let v=2;v<14;v+=0.5)steps.push(Math.round(v*mm)*w,-Math.round(v*mm)*w);
 for(let k=0;k<n;k++){
  if(known[k])continue;
  let best=0.06,from=-1;
  for(const step of steps){
   const o=k+step;if(o<0||o>=n||!known[o]||weight[o]<0.6)continue;
   const d=Math.max(Math.abs(bare[0][k]-even[0][o]),Math.abs(bare[1][k]-even[1][o]),Math.abs(bare[2][k]-even[2][o]));
   if(d<best){best=d;from=o;if(d<0.025)break}
  }
  if(from>=0)for(let c=0;c<3;c++)bare[c][k]+=clamp(rgba[from*4+c]/255-even[c][from],-0.04,0.04);
 }
 const face=new Uint8ClampedArray(rgba),glass=new Uint8ClampedArray(n*4);
 for(let k=0;k<n;k++){
  if(zone[k]<0.004&&!near[k])continue;
  const o=k*4,gone=(known[k]?0:zone[k])*(keep?1-keep[k]:1);
  // Solid where the frame is; around it just enough to make the picture whole again.
  let a=zone[k]*Math.max(smooth(0.3,0.62,core[k]),painted&&painted[k]>0.3?1:0);
  const left=[0,0,0];
  for(let c=0;c<3;c++){
   const seen=rgba[o+c]/255;face[o+c]=255*(seen+(clamp(bare[c][k])-seen)*gone);left[c]=face[o+c]/255;
   a=Math.max(a,seen<left[c]?(left[c]-seen)/left[c]:(seen-left[c])/Math.max(1e-6,1-left[c]));
  }
  glass[o+3]=Math.ceil(255*Math.min(1,a));a=glass[o+3]/255;
  for(let c=0;c<3;c++)glass[o+c]=255*(a?clamp((rgba[o+c]/255-(1-a)*left[c])/a):rgba[o+c]/255);
 }
 return {face,glass};
}

// How far in front the frame is at every distance from the middle of the nose. In front of
// the eyes it is almost flat, from the hinge on the arms run back to the ears.
function frameDepth(pos,neck,eyes,hinge){
 const mid=[0,1].map(i=>(eyes[0][i]+eyes[1][i])/2),top=(x,y,rx,ry)=>{
  let z=-Infinity;
  for(let i=0;i<pos.length;i+=3)if(neck[i/3]<0.3&&Math.abs(pos[i]-x)<rx&&Math.abs(pos[i+1]-y)<ry&&pos[i+2]>z)z=pos[i+2];
  return z;
 };
 const nose=top(mid[0],mid[1]-3,7,7),front=Number.isFinite(nose)?nose+2:60;
 const skin=[-1,1].map(s=>Array.from({length:12},(_,i)=>top(mid[0]+s*(40+5*i),mid[1],5,9)));
 return (x,lift=1)=>{
  const dx=x-mid[0],far=Math.abs(dx),flat=front+10*(lift-1)-4*(far/55)**2;
  if(far<=hinge)return flat;
  const at=clamp((far-40)/5,0,11),row=skin[dx<0?0:1],i=Math.floor(at),a=row[i],b=row[Math.min(11,i+1)],z=Number.isFinite(a)&&Number.isFinite(b)?a+(b-a)*(at-i):-Infinity;
  return Math.min(flat,Math.max(z+2,flat-3*(far-hinge)));
 };
}

// A change to the way it is done is another picture, too.
const RECIPE=[...[takeOff,followFrame,fillIn].join('')].reduce((v,c)=>Math.imul(v^c.charCodeAt(0),16777619)>>>0,2166136261);

const vertexShader=`
 ${perspectiveShader}
 ${neckPoseShader}
 varying vec2 vUv;
 void main(){
  vUv=uv;
  vec3 p=bendNeck(vec3(solidXY(position.xy,position.z),position.z),1.0,1.0);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(photoXY(p.xy,p.z),0.0,1.0);
 }`;
const fragmentShader=`
 uniform sampler2D uGlass;
 varying vec2 vUv;
 void main(){
  gl_FragColor=texture2D(uGlass,vUv);
  if(gl_FragColor.a<0.004)discard;
  #include <colorspace_fragment>
 }`;

// The glasses of one avatar. photo: its picture. features, map: where the face lies in it
// and on the mesh. Without glasses `photo` stays the picture given and there is no mesh.
function createGlasses(T,{photo,features,map,pos,neck,found}){
 const w=photo.width,h=photo.height;
 let seen=decodeHairMap(found),worn=null;
 const [[a,b,c],[d,e,f]]=map,head=(u,v)=>[a*u+b*v+c,d*u+e*v+f];
 const {mouth,axes,eyes:[lx,ly,rx,ry]}=features,det=axes[0]*axes[3]-axes[1]*axes[2];
 const eyes=[head(lx,ly),head(rx,ry)],gap=Math.hypot((rx-lx)*w,(ry-ly)*h),mm=gap/Math.max(30,Math.hypot(eyes[1][0]-eyes[0][0],eyes[1][1]-eyes[0][1]));
 const inFace=(x,y)=>{const u=(x+0.5)/w-mouth[0],v=1-(y+0.5)/h-mouth[1];return [(u*axes[3]-v*axes[2])/det,(v*axes[0]-u*axes[1])/det]};
 const geometry=new T.BufferGeometry(),canvas=typeof document==='undefined'?null:document.createElement('canvas');
 let texture=null,mesh=null,hinge=60,depth=null,box=null;
 const at=(mask,box_,w_,h_,x,y)=>{
  const i=Math.floor(((x+0.5)/w-box_[0])/(box_[2]-box_[0])*w_),j=Math.floor(((y+0.5)/h-box_[1])/(box_[3]-box_[1])*h_);
  return i<0||j<0||i>=w_||j>=h_?0:mask[j*w_+i];
 };
 const brushAt=(paint,x,y)=>{
  const [X,Y]=inFace(x,y),i=Math.floor((X-WIDE_MASK.x)*WIDE_MASK.ppm),j=Math.floor((Y-WIDE_MASK.y)*WIDE_MASK.ppm);
  return i<0||j<0||i>=WIDE_MASK.stride||j>=WIDE_MASK.stride?0:paint[j*WIDE_MASK.stride+i]/32;
 };
 const isFound=(x,y)=>Boolean(seen)&&at(seen.data,seen.box,seen.w,seen.h,x,y)>0;
 // The part of the picture that has glasses, with some skin around it.
 function around(paint){
  let x0=w,y0=h,x1=-1,y1=-1;
  const step=Math.max(1,Math.floor(mm/2));
  const reach=1.6*gap,cx=(lx+rx)/2*w,cy=(1-(ly+ry)/2)*h;
  const [fx,tx]=paint?[0,w]:[cx-reach,cx+reach].map(v=>clamp(v,0,w)),[fy,ty]=paint?[0,h]:[cy-reach,cy+reach].map(v=>clamp(v,0,h));
  for(let y=Math.floor(fy);y<ty;y+=step)for(let x=Math.floor(fx);x<tx;x+=step){
   const p=paint?brushAt(paint,x,y):0;
   if(!(p>0.3||p>-0.5&&isFound(x,y)))continue;
   x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
  }
  if(x1<0)return null;
  const room=Math.ceil(9*mm);
  x0=Math.max(0,x0-room);y0=Math.max(0,y0-room);x1=Math.min(w,x1+room);y1=Math.min(h,y1+room);
  return {x:x0,y:y0,w:x1-x0,h:y1-y0};
 }
 function shape(lift){
  // A grid fine enough for the bend at the hinges.
  const cols=64,rows=6,position=new Float32Array((cols+1)*(rows+1)*3),uv=new Float32Array((cols+1)*(rows+1)*2),index=[];
  for(let j=0,k=0;j<=rows;j++)for(let i=0;i<=cols;i++,k++){
   const p=head((box.x+box.w*i/cols)/w,1-(box.y+box.h*j/rows)/h);
   position.set([p[0],p[1],depth(p[0],lift)],k*3);uv.set([i/cols,j/rows],k*2);
   if(i<cols&&j<rows)index.push(k,k+cols+1,k+1,k+1,k+cols+1,k+cols+2);
  }
  geometry.setAttribute('position',new T.BufferAttribute(position,3));geometry.setAttribute('uv',new T.BufferAttribute(uv,2));geometry.setIndex(index);
 }
 const made={
  // The face without glasses, once there are any.
  photo,
  // Which glasses the picture is without, '' for none. What is made from it depends on that.
  key:'',
  // Whether the model has looked for glasses, and whether it has found some.
  get looked(){return Boolean(seen)},get found(){return Boolean(seen?.data.some(Boolean))},
  // What the model has found, once it has looked again. Takes effect with set().
  find(value){found=value;seen=decodeHairMap(value);worn=null},
  // 1 where the model has found glasses, on WIDE_MASK.
  regions(){
   const {stride,ppm,x:X,y:Y}=WIDE_MASK,out=new Uint8Array(stride*stride);
   if(seen)for(let k=0;k<out.length;k++)for(let s=0;s<9&&!out[k];s++){
    const a=X+(k%stride+(s%3+0.5)/3)/ppm,b=Y+((k/stride|0)+((s/3|0)+0.5)/3)/ppm;
    if(isFound((mouth[0]+a*axes[0]+b*axes[2])*w-0.5,(1-mouth[1]-a*axes[1]-b*axes[3])*h-0.5))out[k]=1;
   }
   return out;
  },
  get on(){return Boolean(mesh?.visible)},
  // value: face.glasses. Returns whether the picture of the face is another one now.
  set(value){
   const now=value?.off?'off':'on'+(value?.mask||'');
   if(now===worn){made.lift(value?.lift);return false}
   worn=now;
   const paint=value?.mask?decodeMotionMask(value.mask):null,before=box;
   box=value?.off||!canvas?null:around(paint);
   if(!box){if(mesh)mesh.visible=false;made.photo=photo;made.key='';return Boolean(before)}
   canvas.width=w;canvas.height=h;
   const g=canvas.getContext('2d',{willReadFrequently:true});
   g.drawImage(photo,0,0);
   const part=g.getImageData(box.x,box.y,box.w,box.h),n=box.w*box.h,mask=new Uint8Array(n),strokes=paint?new Float32Array(n):null,keep=new Float32Array(n);
   const pupils=[[lx*w,(1-ly)*h],[rx*w,(1-ry)*h]],dark=pupils.some(([x,y])=>isFound(x,y)&&!(paint&&brushAt(paint,x,y)<-0.5)||(paint&&brushAt(paint,x,y)>0.3));
   for(let k=0;k<n;k++){
    const x=box.x+k%box.w,y=box.y+Math.floor(k/box.w);
    mask[k]=isFound(x,y)?1:0;
    if(strokes)strokes[k]=brushAt(paint,x,y);
    if(dark)for(const [px,py] of pupils)keep[k]=Math.max(keep[k],1-smooth(0.8,1.15,Math.hypot((x-px)/(19*mm),(y-py)/(11*mm))));
   }
   const {face,glass}=takeOff(part.data,box.w,box.h,{found:mask,painted:strokes,mm,keep:dark?keep:null});
   part.data.set(face);g.putImageData(part,box.x,box.y);made.photo=canvas;
   made.key=JSON.stringify([RECIPE,found,value?.mask]);
   // The hinge: as far out as there is more of the frame than an arm.
   const mid=(eyes[0][0]+eyes[1][0])/2;hinge=30;
   for(let x=0;x<box.w;x++){
    let top=-1,end=-1;
    for(let y=0;y<box.h;y++)if(glass[(y*box.w+x)*4+3]>128){if(top<0)top=y;end=y}
    if(top>=0&&end-top>13*mm)hinge=Math.max(hinge,Math.abs(head((box.x+x)/w,1-(ly+ry)/2)[0]-mid));
   }
   depth=frameDepth(pos,neck,eyes,Math.min(hinge+2,78));
   texture?.dispose();
   texture=new T.DataTexture(glass,box.w,box.h,T.RGBAFormat);
   texture.colorSpace=T.SRGBColorSpace;texture.generateMipmaps=true;texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter;texture.needsUpdate=true;
   shape(value?.lift??1);
   if(mesh){mesh.material.uniforms.uGlass.value=texture;mesh.visible=true}
   return true;
  },
  lift(v){if(box)shape(v??1)},
  // uniforms: those of the head, by which it turns.
  build(uniforms){
   if(mesh)return mesh;
   mesh=new T.Mesh(geometry,new T.ShaderMaterial({transparent:true,depthTest:false,depthWrite:false,side:T.DoubleSide,uniforms:{...uniforms,uGlass:{value:texture}},vertexShader,fragmentShader}));
   mesh.frustumCulled=false;mesh.renderOrder=40;mesh.visible=Boolean(box);
   return mesh;
  },
  dispose(){geometry.dispose();texture?.dispose();mesh?.material.dispose()}
 };
 return made;
}

return {fillIn,followFrame,takeOff,frameDepth,createGlasses};
})();
const module7=(()=>{

// ---------------------------------------------------------------------------
// The file of an avatar (.dka): what the studio keeps of it, in little room.
//
//   'DKA1', then gzip over: the length of the head (uint32, little endian), the head
//   (JSON: the avatar without its large parts, and a list of these), the large parts.
//
// The photograph is a lossless WebP. Numbers are whole multiples of the largest one, which
// is fine enough that no eye can tell (positions: about a thousandth of a millimetre), and
// are kept as the difference to the one before, lowest bytes first, as that packs well.
// Teeth and tongue are not in here: they are the same for all, see oral-model.mjs.
// ---------------------------------------------------------------------------
const MAGIC=[0x44,0x4b,0x41,0x31];
const WRONG='아바타 파일(.dka)이 아닙니다.';

// Large parts of an avatar: [mesh, field, values that belong together, bits]. 0 bits are
// whole numbers.
const PARTS=[
 ['headMesh','posB64',3,17],['headMesh','uvB64',2,18],['headMesh','normalB64',3,12],['headMesh','lipMaskB64',1,16],
 ['headMesh','eyeLidMaskB64',1,16],['headMesh','neckWeightB64',1,14],['headMesh','deltasB64',3,16],['headMesh','triB64',1,0],
 ['backdropMesh','posB64',3,17],['backdropMesh','uvB64',2,18],['backdropMesh','alphaB64',1,12],['backdropMesh','headWeightB64',1,14],['backdropMesh','triB64',1,0]
];

function toBase64(bytes){
 let text='';
 for(let i=0;i<bytes.length;i+=0x8000)text+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
 return btoa(text);
}
function fromBase64(text){
 const raw=atob(text),out=new Uint8Array(raw.length);
 for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);
 return out;
}
async function through(Stream,bytes){
 const stream=new globalThis[Stream]('gzip');
 return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

// values: Float32Array or Uint32Array. Returns {bytes,top}; top: the value of the largest.
function squeeze(values,size,bits){
 const n=values.length,bytes=new Uint8Array(n*3),rows=n/size,most=bits?2**bits-1:1;
 let top=0;
 if(bits){for(const v of values)top=Math.max(top,Math.abs(v));if(!Number.isFinite(top))throw Error('메쉬에 숫자가 아닌 값이 있습니다.')}
 const scale=bits?(top?most/top:0):1;
 for(let c=0,k=0;c<size;c++)for(let r=0,last=0;r<rows;r++,k++){
  const q=Math.round(values[r*size+c]*scale),d=q-last,z=d<0?-2*d-1:2*d;
  last=q;
  if(z>0xffffff)throw Error('메쉬가 너무 큽니다.');
  bytes[k]=z;bytes[k+n]=z>>8;bytes[k+2*n]=z>>16;
 }
 return {bytes,top};
}
function unsqueeze(bytes,size,bits,top){
 const n=bytes.length/3,out=bits?new Float32Array(n):new Uint32Array(n),rows=n/size,unit=bits?top/(2**bits-1):1;
 for(let c=0,k=0;c<size;c++)for(let r=0,last=0;r<rows;r++,k++){
  const z=bytes[k]|bytes[k+n]<<8|bytes[k+2*n]<<16;
  last+=z&1?-(z+1)/2:z/2;
  out[r*size+c]=last*unit;
 }
 return out;
}

// head: anything that fits into JSON. parts: [{bytes,...what to know about it}].
async function packParts(head,parts){
 const text=new TextEncoder().encode(JSON.stringify({...head,parts:parts.map(({bytes,...about})=>({...about,length:bytes.length}))}));
 const all=new Uint8Array(4+text.length+parts.reduce((n,p)=>n+p.bytes.length,0));
 new DataView(all.buffer).setUint32(0,text.length,true);all.set(text,4);
 let at=4+text.length;
 for(const {bytes} of parts){all.set(bytes,at);at+=bytes.length}
 return through('CompressionStream',all);
}
async function unpackParts(packed){
 const all=await through('DecompressionStream',packed);
 const length=new DataView(all.buffer).getUint32(0,true),{parts,...head}=JSON.parse(new TextDecoder().decode(all.subarray(4,4+length)));
 let at=4+length;
 return {head,parts:parts.map(p=>({...p,bytes:all.subarray(at,at+=p.length)}))};
}

// data: an avatar as the studio keeps it, with the photograph as textureWebpB64.
async function packAvatar(data){
 if(!data?.textureWebpB64||!data.headMesh?.posB64||!data.backdropMesh?.posB64)throw Error('사진으로 만든 아바타만 내보낼 수 있습니다.');
 const {textureWebpB64,texturePngB64,mouth,...head}=data,parts=[{field:'textureWebpB64',bytes:fromBase64(textureWebpB64)}];
 for(const name of ['headMesh','backdropMesh'])head[name]={...data[name]};
 for(const [mesh,field,size,bits] of PARTS){
  if(!head[mesh][field])continue;
  const raw=fromBase64(head[mesh][field]),{bytes,top}=squeeze(bits?new Float32Array(raw.buffer):new Uint32Array(raw.buffer),size,bits);
  delete head[mesh][field];
  parts.push({mesh,field,size,bits,top,bytes});
 }
 const packed=await packParts(head,parts),file=new Uint8Array(4+packed.length);
 file.set(MAGIC);file.set(packed,4);
 return file;
}

// bytes: a .dka file. The avatar as it was handed to packAvatar().
async function unpackAvatar(bytes){
 if(MAGIC.some((v,i)=>bytes[i]!==v))throw Error(WRONG);
 if(!globalThis.DecompressionStream)throw Error('이 브라우저는 오래되어 아바타 파일을 풀지 못합니다. 새 버전에서 여세요.');
 const {head,parts}=await unpackParts(bytes.subarray(4)).catch(()=>{throw Error('아바타 파일(.dka)이 손상되었습니다.')});
 for(const {mesh,field,size,bits,top,bytes} of parts){
  if(mesh)head[mesh][field]=toBase64(new Uint8Array(unsqueeze(bytes,size,bits,top).buffer));
  else head[field]=toBase64(bytes);
 }
 return head;
}

return {toBase64,fromBase64,squeeze,unsqueeze,packParts,unpackParts,packAvatar,unpackAvatar};
})();
const module8=(()=>{
const {squeeze,unsqueeze,packParts,unpackParts,fromBase64,toBase64}=module7;


// ---------------------------------------------------------------------------
// Teeth and tongue for the player, which has no studio to ask for them. They are the same
// for every avatar, so they are part of the player and not of each file (.dka).
// Written by tools/build-oral.mjs.
// ---------------------------------------------------------------------------
const MODEL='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';

// The lists of a mouth as the studio makes it: [name, values that belong together, bits].
const LISTS=[['v',3,18],['rgb',3,16],['jaw',3,18],['tri',1,0],['tongue',1,0]];

async function packMouth(mouth){
 const parts=LISTS.map(([name,size,bits])=>{
  const flat=mouth[name].flat();
  return {name,size,bits,...squeeze(bits?Float32Array.from(flat):Uint32Array.from(flat),size,bits)};
 });
 const pca=new Float32Array(fromBase64(mouth.tonguePcaB64).buffer);
 parts.push({name:'tonguePcaB64',size:3,bits:14,...squeeze(pca,3,14)});
 const known=new Set(parts.map(p=>p.name)),more=Object.keys(mouth).filter(k=>!known.has(k));
 if(more.length)throw Error('oral-model.mjs does not know '+more);
 return packParts({},parts);
}
async function unpackMouth(packed){
 const mouth={};
 for(const {name,size,bits,top,bytes} of (await unpackParts(packed)).parts){
  const flat=unsqueeze(bytes,size,bits,top);
  if(name==='tonguePcaB64')mouth[name]=toBase64(new Uint8Array(flat.buffer));
  else mouth[name]=size===1?[...flat]:Array.from({length:flat.length/size},(_,i)=>[...flat.subarray(i*size,i*size+size)]);
 }
 return mouth;
}
let made=null;
const mouthModel=()=>made??=unpackMouth(fromBase64(MODEL));

return {packMouth,unpackMouth,mouthModel};
})();
const module9=(()=>{
const {closeSockets,hairDome,creaseLines,loadSkinSheet,portraitPose,portraitFeatures,lipCurve,buildEyeAtlas,eyelidShape,foldLine,lidMaskTexture,clampOutline,fitCrown,tuneOral,faceUniforms,normalizeOralGeometry,fitOralPose,preparePhotoHeadMesh,estimateChinY,buildJawLayer,createHeadMotion,neckPoseShader,neckSurfaceShader,neckRigShader,perspectiveShader,featureShader,photoCamera,trueShape,meshNormals,alignFace,fitUvToHead,fitLens,photoReader}=module4;
const {createGlasses}=module6;
const {buildOral,mouthPoseShader}=module3;




// ---------------------------------------------------------------------------
// The avatar as a thing of three.js: built from a model file, posed and expressed by
// whoever holds it. It knows no page, no buttons and no server; the studio, the phone
// and the player (avatar-engine.mjs) all use this one.
//
// T is three.js itself, handed in so that a page never ends up with two of them.
// ---------------------------------------------------------------------------
function ease01(t){
 const x=Math.max(0,Math.min(1,t));
 return x*x*(3-2*x);
}
function b64ToBytes(b64){
 const bin=atob(b64),out=new Uint8Array(bin.length);
 for(let i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i);
 return out;
}
function b64ToF32(b64){const b=b64ToBytes(b64);return new Float32Array(b.buffer,b.byteOffset,b.byteLength>>2)}
function b64ToU32(b64){const b=b64ToBytes(b64);return new Uint32Array(b.buffer,b.byteOffset,b.byteLength>>2)}

// Keep the five expressions independent while sharing a finite mouth range.
function blendPose([jaw,smile,blink,purse,brow]){
 const conflict=Math.min(smile,purse);
 return [
  .53*jaw*(1-.22*smile-.18*purse),
  .68*smile*(1-.58*conflict)*(1-.18*jaw),
  blink,
  .56*purse*(1-.74*conflict)*(1-.22*jaw),
  .64*brow*(1-.4*blink)
 ];
}
function computeFaceFade(T,pos,tri,lipMask,neckWeight,vertCount){
 const edgeCount=new Map();
 const adj=Array.from({length:vertCount},()=>[]);
 const addEdge=(a,b)=>{
  const k=a<b?a*vertCount+b:b*vertCount+a;
  edgeCount.set(k,(edgeCount.get(k)||0)+1);
  adj[a].push(b);adj[b].push(a);
 };
 for(let i=0;i<tri.length;i+=3){
  const a=tri[i],b=tri[i+1],c=tri[i+2];
  addEdge(a,b);addEdge(b,c);addEdge(c,a);
 }
 const dist=new Int8Array(vertCount).fill(-1);
 const lipEdge=new Float32Array(vertCount);
 const q=[];
 const hasLipMask=lipMask.some(value=>Math.abs(value)>0.05);
 const isLipBoundary=v=>{
  if(hasLipMask)return Math.abs(lipMask[v])>0.05;
  const x=pos[v*3],y=pos[v*3+1],z=pos[v*3+2];
  return Math.abs(x)<34&&y>-70&&y<-24&&z>18;
 };
 for(const [k,cnt] of edgeCount){
  if(cnt!==1)continue;
  const a=Math.floor(k/vertCount),b=k-a*vertCount;
  for(const v of [a,b]){
   if(isLipBoundary(v)){
    lipEdge[v]=1;
   }else if(dist[v]===-1){
    dist[v]=0;q.push(v);
   }
  }
 }
 for(let headIdx=0;headIdx<q.length;headIdx++){
  const u=q[headIdx],d=dist[u];
  if(d>=5)continue;
  for(const w of adj[u]){
   if(dist[w]===-1){dist[w]=d+1;q.push(w)}
  }
 }
 const fade=new Float32Array(vertCount);
 for(let v=0;v<vertCount;v++){
  const d=dist[v];
  let f=d===0?0:d===1?0.25:d===2?0.55:d===3?0.82:d===4?0.96:1;
  const nw=neckWeight[v];
  if(nw>0.35)f*=1-0.88*T.MathUtils.smoothstep(nw,0.35,0.95);
  fade[v]=f;
 }
 return {fade,lipEdge};
}
// Time in milliseconds. Sample each interval once, independent of frame rate.
function blinkClock(random=Math.random){
 const between=(a,b)=>a+(b-a)*random();
 const curve=x=>x*x*(3-2*x);
 let due=0,start=-Infinity,close=80,hold=30,release=138,wasSpeaking=false;
 function reset(now){
  start=-Infinity;wasSpeaking=false;due=now+between(2100,5000);
 }
 reset(0);
 return {reset, value(now,speaking){
  if(speaking!==wasSpeaking){
   if(speaking)due=Math.min(due,now+between(1350,3250));
   else if(now-start>1450)due=Math.min(due,now+between(70,310));
   wasSpeaking=speaking;
  }
  if(now>=due){
   start=now;
   close=between(65,90);hold=between(28,42);release=between(115,155);
   due=now+(speaking?between(1350,3250):between(2100,5000));
  }
  const t=now-start;
  if(t<0||t>=close+hold+release)return 0;
  if(t<close)return curve(t/close);
  if(t<close+hold)return 1;
  return 1-curve((t-close-hold)/release);
 }};
}

// How far the head may turn, in radians, for a pose of 1.
const TURN=0.36,NOD=0.24,TILT=0.166;

// The frame of an avatar: the part of the picture that is meant to be seen, in
// millimetres on the plane of the photograph. null if there is none.
const FRAME_LIMIT=500,FRAME_MIN=20;
function readFrame(value){
 if(!value||typeof value!=='object')return null;
 const {left,right,top,bottom}=value;
 if(![left,right,top,bottom].every(v=>Number.isFinite(v)&&Math.abs(v)<=FRAME_LIMIT)||right-left<FRAME_MIN||top-bottom<FRAME_MIN)return null;
 return {version:1,left,right,top,bottom};
}
// Puts a perspective camera where the avatar fits. With a frame the view is exactly as
// high as the frame, however wide it is, and never shows more above or below it: zoom
// only goes closer. Without one the whole avatar is shown. bottom: state.photoBottom.
// drop: millimetres to move the avatar up. The avatar is flat, so distance alone sets the size.
function aimCamera(camera,{bottom=null,bust=true,zoom=1,frame=null,drop=0}={}){
 const slope=Math.tan(camera.fov*Math.PI/360);
 let x=0,y=(bust?-35:0)+drop,z=(bust?810:690)*Math.tan(Math.PI/12)/slope/Math.min(1,camera.aspect)/zoom;
 if(frame){
  x=(frame.left+frame.right)/2;y=(frame.top+frame.bottom)/2;z=(frame.top-frame.bottom)/2/slope/Math.max(1,zoom);
 }else if(bust&&bottom!==null){
  const half=(145-bottom)*0.49;
  y=bottom+half+10+drop;z=half/slope/zoom;
 }
 camera.position.set(x,y,z);
}

// ---------------------------------------------------------------------------
// Depth of field: the face is in focus, and what lies further from it - ears, hair,
// neck, shoulders and the background - goes softly out of it. The edge of a cut-out is
// the first thing a lens would lose, so a rough matte melts into what is behind it.
//
// The layers of an avatar are pictures without a usable depth, and half transparent. So
// the distance comes from the shape of a head that turns with the avatar, and colour and
// opacity are blurred together. Use render() in place of renderer.render(); it draws on
// the canvas only.
// ---------------------------------------------------------------------------
// true is the usual amount, a number any other: 1 is strong, 2 the most. Anything else is off.
const focusAmount=v=>v===true?0.5:Number.isFinite(v)?Math.max(0,Math.min(2,v)):0;
// Radius of the blur at strength 1, in millimetres at the head.
const FOCUS_RADIUS=9;
const FOCUS_COMMON=`
 precision highp float;
 uniform vec2 uSize;
 uniform float uStep;
 varying vec2 vUv;
 // Light instead of screen values, with the brightest drawn apart: they make the discs.
 vec4 toLight(vec4 c){
  if(c.a<=0.0)return vec4(0.0);
  vec3 v=min(c.rgb/c.a,1.0);v=mix(v/12.92,pow((v+0.055)/1.055,vec3(2.4)),step(0.04045,v));
  return vec4(v/(1.0-0.6*max(v.r,max(v.g,v.b)))*c.a,c.a);
 }
 vec4 toScreen(vec4 c){
  if(c.a<=0.0)return vec4(0.0);
  vec3 v=c.rgb/c.a;v/=1.0+0.6*max(v.r,max(v.g,v.b));
  v=mix(v*12.92,1.055*pow(max(v,1e-5),vec3(1.0/2.4))-0.055,step(0.0031308,v));
  return vec4(v*c.a,c.a);
 }`;
const FOCUS_DISTANCE=`
 uniform mat3 uPage,uTurn;
 uniform vec4 uLens;
 uniform vec3 uPivot,uShift;
 uniform float uChin,uRadius;
 // Radius of the blur in pixels: 0 on the face, then growing with the distance.
 float blurAt(vec2 uv){
  vec3 page=uPage*vec3(uv*2.0-1.0,1.0);
  vec2 at=page.xy/page.z;
  // From the photograph's camera through this point, seen by the head itself.
  vec3 eye=vec3(uLens.yz,uLens.x+uLens.w),from=vec3(uLens.yz+(at-uLens.yz)*(uLens.x+uLens.w)/uLens.x,0.0);
  vec3 dir=normalize(from-eye);
  from=(from-uPivot-uShift)*uTurn+uPivot;dir=dir*uTurn;
  const vec3 SKULL=vec3(84.0,124.0,95.0);
  vec3 o=(from-vec3(0.0,8.0,-10.0))/SKULL,d=normalize(dir/SKULL);
  o-=d*dot(o,d);
  float off=length(o);
  if(off<1.0)o-=d*sqrt(1.0-off*off);
  vec2 p=o.xy*SKULL.xy+vec2(0.0,8.0);
  // Fuller than an ellipse at the corners of the jaw.
  vec2 far=pow(abs(p)/vec2(72.0,p.y>0.0?90.0:uChin)+1e-4,vec2(2.6));
  float r=pow(far.x+far.y,1.0/2.6)+1.5*max(0.0,off-1.0);
  return uRadius*(0.65*smoothstep(0.88,1.22,r)+0.35*smoothstep(1.2,2.2,r));
 }`;
function createFocus(T,{renderer,rig}){
 let amount=0,made=null;
 const size=new T.Vector2(),matrix=new T.Matrix4(),corner=new T.Vector2();
 const old=+T.REVISION<165;
 function make(){
  const shared={uSize:{value:new T.Vector2(1,1)},uStep:{value:2}};
  const place={uPage:{value:new T.Matrix3()},uTurn:{value:rig.motion.poseMat},uLens:rig.motion.uniforms.uOralLens,uPivot:rig.motion.uniforms.uHeadPivot,uShift:rig.motion.uniforms.uPoseShift,uChin:{value:100},uRadius:{value:0}};
  const vertexShader='varying vec2 vUv;void main(){vUv=position.xy*0.5+0.5;gl_Position=vec4(position.xy,0.0,1.0);}';
  const pass=(uniforms,fragmentShader)=>new T.ShaderMaterial({uniforms:{...shared,...uniforms},vertexShader,fragmentShader:FOCUS_COMMON+fragmentShader,depthTest:false,depthWrite:false,blending:T.NoBlending});
  const target=()=>new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false,minFilter:T.LinearFilter,magFilter:T.LinearFilter,generateMipmaps:false});
  const small=target(),soft=target();
  // Fewer pixels, each the mean of those it stands for.
  const shrink=pass({uSharp:{value:null}},`
   uniform sampler2D uSharp;
   void main(){
    vec4 sum=vec4(0.0);
    for(int y=0;y<4;y++)for(int x=0;x<4;x++)sum+=toLight(texture2D(uSharp,vUv+(vec2(x,y)-1.5)*0.25*uStep/uSize));
    gl_FragColor=sum/16.0;
   }`);
  // A round opening. What is sharper than here keeps to itself, so the face does not
  // spill into the hair.
  const open=pass({...place,uSmall:{value:small.texture}},FOCUS_DISTANCE+`
   uniform sampler2D uSmall;
   void main(){
    float radius=blurAt(vUv);
    vec4 sum=texture2D(uSmall,vUv);
    if(radius<0.2*uStep){gl_FragColor=sum;return;}
    vec2 slope=vec2(blurAt(vUv+vec2(uStep,0.0)/uSize)-radius,blurAt(vUv+vec2(0.0,uStep)/uSize)-radius)/uStep;
    float all=1.0;
    for(int i=0;i<56;i++){
     float turn=float(i)*2.39996323,far=radius*sqrt((float(i)+0.5)/56.0);
     vec2 by=far*vec2(cos(turn),sin(turn));
     float w=clamp((radius+dot(slope,by)-far)/uStep+1.0,0.0,1.0);
     sum+=w*texture2D(uSmall,vUv+by/uSize);all+=w;
    }
    gl_FragColor=sum/all;
   }`);
  const lay=pass({...place,uSharp:{value:null},uSoft:{value:soft.texture}},FOCUS_DISTANCE+`
   uniform sampler2D uSharp,uSoft;
   void main(){
    float k=smoothstep(0.3,1.5,blurAt(vUv)/uStep);
    if(k<=0.0)discard;
    vec2 h=0.6*uStep/uSize;
    vec4 c=toScreen(0.25*(texture2D(uSoft,vUv+h)+texture2D(uSoft,vUv-h)+texture2D(uSoft,vUv+vec2(h.x,-h.y))+texture2D(uSoft,vUv+vec2(-h.x,h.y))));
    // Smooth tones would show the steps of eight bits.
    c.rgb+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))))-0.5)/255.0*c.a;
    gl_FragColor=clamp(mix(texture2D(uSharp,vUv),c,k),0.0,1.0);
   }`);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),3));
  const sheet=new T.Mesh(geometry,shrink);sheet.frustumCulled=false;
  const scene=new T.Scene();scene.add(sheet);
  return {shared,place,small,soft,shrink,open,lay,sheet,scene,camera:new T.Camera(),sharp:null};
 }
 function fit(w,h,step){
  const m=made;
  if(m.sharp?.image.width!==w||m.sharp.image.height!==h){
   m.sharp?.dispose();
   m.sharp=new T.FramebufferTexture(w,h);
   m.sharp.minFilter=m.sharp.magFilter=T.LinearFilter;m.sharp.generateMipmaps=false;
   m.shrink.uniforms.uSharp.value=m.lay.uniforms.uSharp.value=m.sharp;
  }
  const a=Math.max(1,Math.ceil(w/step)),b=Math.max(1,Math.ceil(h/step));
  for(const t of [m.small,m.soft])if(t.width!==a||t.height!==b)t.setSize(a,b);
  m.shared.uSize.value.set(w,h);m.shared.uStep.value=step;
 }
 function draw(material,target){
  made.sheet.material=material;renderer.setRenderTarget(target);renderer.render(made.scene,made.camera);
 }
 function blur(camera){
  renderer.getDrawingBufferSize(size);
  const w=size.x,h=size.y;
  if(w<8||h<8)return;
  rig.root.updateWorldMatrix(true,false);
  const e=matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(rig.root.matrixWorld).elements;
  // How large a millimetre of the head is on the canvas.
  const at=(x,y,to)=>{const k=e[3]*x+e[7]*y+e[15];return to.set((e[0]*x+e[4]*y+e[12])/k*w/2,(e[1]*x+e[5]*y+e[13])/k*h/2)};
  const {x,y}=at(0,0,corner),scale=at(0,10,corner).sub({x,y}).length()/10,radius=amount*FOCUS_RADIUS*scale;
  if(!(e[15]>0)||!(radius>=0.8))return;
  made||=make();
  made.place.uPage.value.set(e[0],e[4],e[12],e[1],e[5],e[13],e[3],e[7],e[15]).invert();
  made.place.uRadius.value=radius;
  // From the chin with the mouth open to the line of the hair.
  made.place.uChin.value=Math.max(80,14-rig.motion.uniforms.uBend.value.y);
  fit(w,h,Math.max(1.5,radius/9));
  const clear=renderer.autoClear,shadows=renderer.shadowMap?.autoUpdate;
  if(old)renderer.copyFramebufferToTexture(new T.Vector2(),made.sharp);else renderer.copyFramebufferToTexture(made.sharp);
  renderer.autoClear=false;if(shadows)renderer.shadowMap.autoUpdate=false;
  try{draw(made.shrink,made.small);draw(made.open,made.soft);draw(made.lay,null)}
  finally{renderer.setRenderTarget(null);renderer.autoClear=clear;if(shadows)renderer.shadowMap.autoUpdate=true}
 }
 return {
  get amount(){return amount},
  set amount(v){amount=focusAmount(v)},
  // sharp: without the blur this once, whatever is set.
  render(scene,camera,sharp=false){
   renderer.render(scene,camera);
   if(amount&&!sharp&&rig.state&&!renderer.getRenderTarget())blur(camera);
  },
  dispose(){
   if(!made)return;
   for(const k of ['small','soft','shrink','open','lay','sharp'])made[k]?.dispose();
   made.sheet.geometry.dispose();made=null;
  }
 };
}

// The same for a picture behind the avatar: every point becomes a disc, bright ones the
// most. photo: a loaded image. Gives a canvas; small, as nothing sharp is left in it.
function softPicture(photo,amount){
 const k=Math.min(1,1000/Math.max(1,amount)/Math.max(photo.naturalWidth||photo.width,photo.naturalHeight||photo.height));
 const w=Math.max(1,Math.round((photo.naturalWidth||photo.width)*k)),h=Math.max(1,Math.round((photo.naturalHeight||photo.height)*k));
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 const g=canvas.getContext('2d',{willReadFrequently:true});g.drawImage(photo,0,0,w,h);
 const r=Math.round(0.045*amount*Math.min(h,w*1.2));
 if(r<1)return canvas;
 const image=g.getImageData(0,0,w,h),px=image.data,light=Float32Array.from({length:256},(_,i)=>{const v=i/255;return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4});
 // Running sums along the rows make a disc as cheap as its height.
 const row=(w+2*r+1)*3,sums=new Float64Array(row*h);
 for(let y=0;y<h;y++)for(let i=1;i<=w+2*r;i++){
  const p=(y*w+Math.max(0,Math.min(w-1,i-1-r)))*4,a=light[px[p]],b=light[px[p+1]],c=light[px[p+2]],up=1/(1-0.6*Math.max(a,b,c)),o=y*row+i*3;
  sums[o]=sums[o-3]+a*up;sums[o+1]=sums[o-2]+b*up;sums[o+2]=sums[o-1]+c*up;
 }
 const line=new Float64Array(w*3),reach=[];let area=0;
 for(let d=-r;d<=r;d++){const half=Math.floor(Math.sqrt(r*r-d*d));reach.push(half);area+=2*half+1}
 for(let y=0;y<h;y++){
  line.fill(0);
  for(let d=-r;d<=r;d++){
   const half=reach[d+r],from=Math.max(0,Math.min(h-1,y+d))*row;
   for(let x=0,o=0,lo=from+(r-half)*3,hi=from+(r+half+1)*3;x<w;x++,o+=3,lo+=3,hi+=3){
    line[o]+=sums[hi]-sums[lo];line[o+1]+=sums[hi+1]-sums[lo+1];line[o+2]+=sums[hi+2]-sums[lo+2];
   }
  }
  for(let x=0,o=0,p=y*w*4;x<w;x++,o+=3,p+=4){
   const a=line[o]/area,b=line[o+1]/area,c=line[o+2]/area,down=1/(1+0.6*Math.max(a,b,c));
   for(let i=0;i<3;i++){const v=(i?i>1?c:b:a)*down;px[p+i]=255*(v<=0.0031308?v*12.92:1.055*v**(1/2.4)-0.055)+Math.random()}
  }
 }
 g.putImageData(image,0,0);
 return canvas;
}
// Keeps an <img> behind the avatar at a source and a blur. '' hides it.
function createBackdrop(img){
 let src='',amount=0,serial=0,url='';
 const put=next=>{const last=url;url=next.startsWith('blob:')?next:'';if(img.getAttribute('src')!==next)img.src=next;if(last)URL.revokeObjectURL(last)};
 async function apply(){
  const turn=++serial;
  img.hidden=!src;
  if(!src){put('');img.removeAttribute('src');return}
  if(!amount){put(src);return}
  try{
   const photo=new Image();photo.src=src;await photo.decode();
   if(turn!==serial)return;
   const soft=await new Promise(done=>softPicture(photo,amount).toBlob(done,'image/jpeg',0.92));
   if(turn===serial)put(URL.createObjectURL(soft));
  }catch{if(turn===serial)put(src)}
 }
 return {
  show(next=''){if(next!==src){src=next;apply()}},
  blur(v){v=focusAmount(v);if(v!==amount){amount=v;apply()}}
 };
}

// skinSheet(path): fetches the layout of the skin for avatars whose hair is taken off the
// photograph; may be left out. surfacePixels: memory budget for the fine surface.
// tongue(jaw): how the tongue lies, if someone moves it. mouthHidden(): no mouth, as in
// the views of the bare mesh.
function createRig(T,{renderer,skinSheet=null,surfacePixels,tongue=()=>undefined,mouthHidden=()=>false}){
 const root=new T.Group(),head=new T.Group(),motion=createHeadMotion(T),weights=[0,0,0,0,0];
 root.add(head);
 let state=null,serial=0,bust=true,facing=0,oral=null,oralRig=null,oralData=null,backing=null,held=[[0,0,0],null,false];

 // The teeth, gums and tongue, the same for every avatar.
 function setMouth(data){
  if(oral)return oralData;
  oralData=normalizeOralGeometry(data);
  if(oralData.tonguePcaB64)oralData.pca=b64ToF32(oralData.tonguePcaB64);
  oralRig=buildOral(T,oralData,motion.uniforms);oral=oralRig.mesh;
  backing=new T.Mesh(new T.CircleGeometry(1,48),new T.ShaderMaterial({
   uniforms:{
    uColor:{value:new T.Color().setRGB(0.27,0.060,0.085,T.SRGBColorSpace)},
    uFlatProj:{value:0},
    uOpen:{value:0},
    ...motion.uniforms
   },
   vertexShader:`
     uniform float uFlatProj;
     ${mouthPoseShader}
     varying vec2 vLocalUv;
     varying float vTurn;
     void main(){
       vLocalUv=position.xy;
       // Turned to one side the cheek there gets narrow. The dark of the mouth may not
       // stand out behind it, so it reaches no further than the corner of the lips.
       vTurn=uFlatProj*smoothstep(0.06,0.24,abs(uPoseMat[2].x));
       vec3 at=position;
       if(at.x*uPoseMat[2].x>0.0)at.x*=1.0-0.36*vTurn;
       vec4 worldPos=modelMatrix*vec4(at,1.0);
       worldPos.xyz=poseMouth(worldPos.xyz);
       if(uFlatProj>0.5){
         worldPos.z=0.0;
       }
       gl_Position=projectionMatrix*viewMatrix*worldPos;
     }`,
   fragmentShader:`
     uniform vec3 uColor;
     uniform float uFlatProj;
     uniform float uOpen;
     varying vec2 vLocalUv;
     varying float vTurn;
     void main(){
       float r=length(vLocalUv);
       float rimAlpha=uFlatProj>0.5?(1.0-smoothstep(mix(0.55,0.88,vTurn),1.0,r))*smoothstep(0.04,0.14,uOpen):1.0;
       if(rimAlpha<0.01)discard;
       vec3 col=uColor*mix(1.0,0.16,smoothstep(0.05,0.62,length(vLocalUv*vec2(1.25,0.9))));
       gl_FragColor=vec4(col,rimAlpha);
       #include <colorspace_fragment>
     }`
  }));
  backing.renderOrder=2;oral.renderOrder=2;
  head.add(backing);head.add(oral);setJaw(0);
  return oralData;
 }
 let speechTongue=null;
 function setJaw(j){
  if(!oral)return;
  const mouthOpen=j>0.04&&!mouthHidden();
  oral.visible=mouthOpen;
  // A manual pose wins over speech. With no PCA data, the tongue
  // continues to follow the jaw as part of the original mesh.
  const drive=mouthOpen&&oralRig.refined.pca?(tongue(j)||speechTongue):null;
  oralRig.setJaw(j,weights[1]||0,drive);
  // Only a dental th advances component 351 this far. Let the lips
  // follow its tip without shifting the teeth or affecting manual poses.
  const dental=state?.backMat?.uniforms.uDental;
  if(dental)dental.value=drive&&drive===speechTongue?ease01((drive[1]-0.20)/0.55):0;
  backing.visible=mouthOpen;
  if(backing.material?.uniforms?.uOpen)backing.material.uniforms.uOpen.value=mouthOpen?j:0;
  backing.position.z=46;
  if(state&&!state.isBase){
   const smile=weights[1]||0,purse=weights[3]||0,drawn=smile*(state.backMat?.uniforms.uSmileMove?.value.x??1);
   const ob=state.oralBase||{x:0,y:-49,sx:1,sy:1,roll:0,yaw:0,pitch:0,pivotZ:58.5};
   if(state.features){
    const lift=state.jawLayer?.mouthLift||0,sr=Math.sin(ob.roll||0),cr=Math.cos(ob.roll||0);
    const tb=state.teeth||ob,wide=1+0.055*drawn-0.050*purse,sxDyn=ob.sx*wide;
    oral.scale.set(tb.sx*wide,tb.sy,1);
    oral.rotation.set(tb.pitch||0,tb.yaw||0,tb.roll||0,'ZYX');
    const piv=new T.Vector3(0,0,tb.pivotZ).applyEuler(oral.rotation);
    const lipOffset=(-4.65-0.25*j+0.35*smile)*tb.sy;
    oral.position.set(tb.x-sr*lipOffset-piv.x,tb.y+cr*lipOffset-piv.y,tb.pivotZ-piv.z+lift);

    const dy=-10*j+3*smile;
    backing.rotation.set(0,0,ob.roll||0);
    backing.position.set(ob.x-sr*dy,ob.y+cr*dy,46+lift);
    backing.scale.set(44*sxDyn,14+19*j,1);
    return;
   }
   backing.rotation.set(0,0,0);
   backing.position.set(ob.x,ob.y-(2.2+16.0*j)*ob.sy+smile*0.8*ob.sy,46);
   backing.scale.set((18.5+3.5*j+5.0*drawn)*ob.sx,(2.2+14.0*j)*ob.sy,1);
  }else{
   backing.rotation.set(0,0,0);
   backing.position.y=oral.position.y-j*10*oral.scale.y;
   backing.scale.set((20+3*j)*oral.scale.x,(3+14*j)*oral.scale.y,1);
  }
 }

 // pose: yaw, pitch and roll from -1 to 1 (right, down, right). drift: what the idle
 // movement adds. inspect: the bare mesh turns much further than the photograph.
 function setPose(pose,drift=null,inspect=false){
  held=[pose,drift,inspect];
  const reqYaw=T.MathUtils.clamp(pose[0]+0.55*(drift?.yaw||0),-1,1);
  const reqPitch=T.MathUtils.clamp(pose[1]+0.62*(drift?.pitch||0),-1,1);
  const reqRoll=T.MathUtils.clamp(pose[2]+(drift?.roll||0),-1,1);
  // A face photographed half from the side has less left to turn on that side.
  const yaw=inspect?1.15*reqYaw:TURN*reqYaw*(1-0.46*ease01((facing*Math.sign(reqYaw)-0.05)/0.34));
  motion.update(yaw,(inspect?0.55:NOD)*reqPitch,-TILT*reqRoll);
 }

 // act: a moment from performer(). v: its five expressions, perhaps changed since.
 // openJaw: how far the jaw is open at least.
 function express(act,v=act.v,openJaw=0,autoBlink=0){
  // Blend the intended expression first. A spontaneous blink closes the
  // lids without relaxing a raised brow or overwriting a held expression.
  const pose=blendPose(v);
  pose[2]=Math.max(pose[2],autoBlink);
  if(state?.features){
   pose[0]=Math.max(pose[0],openJaw);
   const u=state.backMat.uniforms;
   u.expression.value.set(pose[0],pose[1],pose[2],pose[3]);
   u.uLidEffort.value=v[2];
   u.uBrow.value=pose[4];
   u.uMouth.value.fromArray(act.mouth);
   u.uLowerShift.value=act.lowerShift;
   u.uBreath.value=act.breath;
   if(u.uBite)u.uBite.value=act.bite||0;
   u.uMoodBrow.value.fromArray(act.moodBrow);u.uMoodMouth.value.fromArray(act.moodMouth);u.uMoodMore.value.fromArray(act.moodMore);
   // GNM-FACS-Rig AU43 coupled downward eyeball pursuit during eyelid descent
   const lidFollow=act.free*0.186*ease01(pose[2]/0.72);
   u.gaze.value.set(act.look[0],act.look[1]+lidFollow);
   u.pupil.value=act.pupil;
  }
  let changed=false;
  for(let i=0;i<5;i++)if(weights[i]!==pose[i]){weights[i]=pose[i];changed=true}
  if(state){
   const hu=state.headMat.uniforms;
   hu.uW0.value=pose[0];hu.uW1.value=pose[1];hu.uW2.value=pose[2];hu.uW3.value=pose[3];hu.uW4.value=pose[4];
  }
  // A tongue contact can begin or end with the jaw held still.
  const previous=speechTongue;
  speechTongue=act.tongue??null;
  if(changed||previous||speechTongue)setJaw(pose[0]);
 }

 // The hair and shoulders of the photograph below the chin, or the head alone.
 function showBust(on){
  bust=on;
  for(const m of [state?.backMat,state?.headMat])if(m?.uniforms.uShowBust)m.uniforms.uShowBust.value=on?1:0;
 }

 async function build(data,stale,onProgress,layers){
  if(!data?.headMesh?.posB64||!data?.headMesh?.triB64)throw Error('GNM 메쉬 데이터 오류');
  // The studio keeps a PNG, the file of an avatar holds a WebP.
  const picture=data.textureWebpB64?'data:image/webp;base64,'+data.textureWebpB64:data.texturePngB64?'data:image/png;base64,'+data.texturePngB64:'';
  const isBase=Boolean(data.isBase||!picture);

  const features=isBase?null:portraitFeatures(data);
  const hm=data.headMesh,vc=hm.vertCount;
  const hPos=b64ToF32(hm.posB64);
  const hNorm=b64ToF32(hm.normalB64);
  const hLip=hm.lipMaskB64?b64ToF32(hm.lipMaskB64):new Float32Array(vc);
  const hLid=hm.eyeLidMaskB64?b64ToF32(hm.eyeLidMaskB64):new Float32Array(vc);
  const hNeck=hm.neckWeightB64?b64ToF32(hm.neckWeightB64):new Float32Array(vc);
  const hDeltas=b64ToF32(hm.deltasB64);
  const hTriRaw=b64ToU32(hm.triB64);
  const fullHead=!isBase&&Number.isInteger(hm.photoTriCount)&&hm.photoTriCount>0&&hm.photoTriCount*3<hTriRaw.length;
  const rawPhotoCount=fullHead?hm.photoTriCount*3:hTriRaw.length;
  const meshPrep=isBase?null:preparePhotoHeadMesh(hPos,hNorm,hNeck,hLip,hTriRaw,rawPhotoCount,vc);
  const hTri=meshPrep?meshPrep.tri:hTriRaw;
  const photoCount=meshPrep?meshPrep.photoCount:rawPhotoCount;
  const {fade:hFade,lipEdge:hLipEdge}=meshPrep?meshPrep:computeFaceFade(T,hPos,hTri.subarray(0,photoCount),hLip,hNeck,vc);
  const jawPoly=meshPrep?meshPrep.jawPoly:[-86,0,22,4];

  const headGeo=new T.BufferGeometry();
  headGeo.setIndex(new T.BufferAttribute(hTri,1));
  headGeo.setDrawRange(0,photoCount);
  headGeo.setAttribute('position',new T.BufferAttribute(hPos,3));
  headGeo.setAttribute('normal',new T.BufferAttribute(hNorm,3));
  headGeo.setAttribute('aLipMask',new T.BufferAttribute(hLip,1));
  headGeo.setAttribute('aEyeLidMask',new T.BufferAttribute(hLid,1));
  headGeo.setAttribute('aNeckWeight',new T.BufferAttribute(hNeck,1));
  headGeo.setAttribute('aFaceFade',new T.BufferAttribute(hFade,1));
  headGeo.setAttribute('aLipEdge',new T.BufferAttribute(hLipEdge,1));
  const block=vc*3;
  for(let i=0;i<5;i++){
   headGeo.setAttribute('aD'+i,new T.BufferAttribute(hDeltas.subarray(i*block,(i+1)*block),3));
  }

  let headMat,tex=null,eyeTex=null,glasses=null,backGeo=null,backMat=null,backdropMesh=null,jawLayer=null,inspect=null,lidAtlas=null,bottom=null,box=null,socket=null;
  const chinY=estimateChinY(hPos,hNeck);

  if(isBase){
   headMat=new T.ShaderMaterial({
    transparent:true,
    depthTest:true,
    depthWrite:true,
    side:T.FrontSide,
    uniforms:{
     uW0:{value:weights[0]},
     uW1:{value:weights[1]},
     uW2:{value:weights[2]},
     uW3:{value:weights[3]},
     uW4:{value:weights[4]},
     uShowBust:{value:bust?1:0},
     uChinY:{value:chinY},
     ...motion.uniforms
    },
    vertexShader:`
     attribute vec3 aD0,aD1,aD2,aD3,aD4;
     attribute float aLipMask,aEyeLidMask,aNeckWeight,aLipEdge;
     uniform float uW0,uW1,uW2,uW3,uW4;
     ${neckPoseShader}
     varying vec3 vNormDef,vViewDir,vLocalPos;
     varying float vLipMask,vEyeLidMask,vNeckWeight,vLipEdge;
     void main(){
      vec3 disp=aD0*uW0+aD1*uW1+aD2*uW2+aD3*uW3+aD4*uW4;
      vec3 pos=position+disp;
      vec3 nRest=normalize(normal);
      vec3 nDef=normalize(nRest+vec3(-disp.x*0.009,disp.y*0.011,disp.z*0.007));
      float cervicalEase=smoothstep(-207.0,-101.0,position.y);
      float poseW=clamp((1.0-aNeckWeight)+0.87*aNeckWeight*cervicalEase,0.0,1.0);
      pos=bendNeck(pos,poseW,1.0);
      nDef=normalize(bendNeck(nDef,poseW,0.0));
      vLocalPos=pos;
      vNormDef=normalize(mat3(modelMatrix)*nDef);
      vLipMask=aLipMask;
      vEyeLidMask=aEyeLidMask;
      vNeckWeight=aNeckWeight;
      vLipEdge=aLipEdge;
      vec4 worldPos=modelMatrix*vec4(pos,1.0);
      vViewDir=normalize(cameraPosition-worldPos.xyz);
      gl_Position=projectionMatrix*viewMatrix*worldPos;
     }`,
    fragmentShader:`
     uniform float uW0,uW1,uW2,uW3,uW4,uShowBust;
     varying vec3 vNormDef,vViewDir,vLocalPos;
     varying float vLipMask,vEyeLidMask,vNeckWeight,vLipEdge;
     void main(){
      float bustMask=mix(1.0-smoothstep(0.45,0.92,vNeckWeight),1.0,uShowBust);
      if(bustMask<0.02)discard;
      vec3 N=normalize(vNormDef);
      vec3 V=normalize(vViewDir);
      if(dot(N,V)<0.0)N=-N;
      vec3 Lkey=normalize(vec3(-2.6,3.8,5.8));
      vec3 Lfill=normalize(vec3(3.4,1.6,3.8));
      vec3 H=normalize(Lkey+V);
      float ndl=dot(N,Lkey);
      float ndv=clamp(dot(N,V),0.02,1.0);
      float ndh=max(dot(N,H),0.0);
      float wrap=clamp((ndl+0.55)/1.55,0.0,1.0);
      float fill=max(dot(N,Lfill),0.0)*0.24;
      float hemi=mix(0.76,1.06,0.5+0.5*N.y);

      vec3 skinBase=vec3(0.84,0.68,0.59);
      vec3 lipColor=vec3(0.74,0.44,0.42);
      float isLip=smoothstep(0.15,0.65,abs(vLipMask));
      vec3 albedo=mix(skinBase,lipColor,isLip*0.62);

      float sss=pow(clamp(1.0-abs(ndl),0.0,1.0),2.0)*(1.0-0.4*ndv);
      vec3 sssTint=vec3(0.08,0.025,0.015)*sss;
      float spec=pow(ndh,mix(26.0,44.0,isLip))*mix(0.09,0.16,isLip);
      float rim=pow(1.0-ndv,3.2)*0.11;

      vec3 col=albedo*(0.28+0.72*wrap+fill)*hemi+sssTint+vec3(1.0,0.96,0.93)*spec+vec3(0.72,0.82,0.96)*rim;

      float mouthAct=clamp(uW0+0.6*uW1,0.0,1.0);
      if(isLip>0.1&&mouthAct>0.01){
       float corner=smoothstep(14.0,24.0,abs(vLocalPos.x));
       col*=1.0-corner*0.12*mouthAct;
      }
      float openAmt=uW0>0.005?smoothstep(0.03,0.16,uW0):0.0;
      if(openAmt>0.001&&vLipEdge>0.15){
       col*=1.0-0.24*smoothstep(0.2,0.95,vLipEdge)*openAmt;
      }
      float isLid=step(0.2,abs(vEyeLidMask));
      if(isLid>0.5&&uW2>0.05){
       float crease=smoothstep(0.15,0.9,uW2)*0.16*max(vEyeLidMask,0.0);
       col*=1.0-crease;
      }

      gl_FragColor=vec4(clamp(col,0.0,1.0),bustMask);
      #include <colorspace_fragment>
     }`
   });
  }else{
   if(!data.backdropMesh?.posB64||!data.backdropMesh?.triB64)throw Error('GNM 배경 메쉬 데이터 오류');
   const photo=new Image();
   photo.src=picture;
   await photo.decode();
   if(stale()){headGeo.dispose();return null}
   const bm=data.backdropMesh;
   const bPos=b64ToF32(bm.posB64),bUv=b64ToF32(bm.uvB64);
   const photoMap=fitUvToHead(bUv,bPos);
   // Everything below is made from the face as it is without glasses.
   if(features&&photoMap){
    glasses=createGlasses(T,{photo,features,map:photoMap,pos:hPos,neck:hNeck,found:data.hairMask?.glasses});
    glasses.set(data.face?.glasses);
   }
   const img=glasses?.photo||photo;
   tex=new T.Texture(img);
   tex.colorSpace=T.SRGBColorSpace;
   tex.flipY=true;
   tex.generateMipmaps=true;
   tex.minFilter=T.LinearMipmapLinearFilter;
   tex.magFilter=T.LinearFilter;
   tex.anisotropy=renderer.capabilities.getMaxAnisotropy();
   tex.needsUpdate=true;

   const atlas=buildEyeAtlas(img,features,data.hairMask);
   eyeTex=new T.DataTexture(atlas.data,atlas.width,atlas.height,T.RGBAFormat);
   eyeTex.colorSpace=T.SRGBColorSpace;
   eyeTex.minFilter=T.LinearFilter;
   eyeTex.magFilter=T.LinearFilter;
   eyeTex.wrapS=T.ClampToEdgeWrapping;
   eyeTex.wrapT=T.ClampToEdgeWrapping;
   eyeTex.needsUpdate=true;
   const seamArr=features?lipCurve(img,features):[0,0,0];
   const hUv=b64ToF32(hm.uvB64);
   const top=clampOutline(data.face?.outline)?.top;
   let pixels=null;
   const ears=fitLens({pick:photoReader(img,photoMap,(px,w,h)=>{pixels={px,w,h}}),data,pos:hPos,uv:hUv,map:photoMap,features});
   const fit={...alignFace({pos:hPos,uv:hUv,normal:hNorm,tri:hTri,lid:hLid,lip:hLip,map:photoMap,features,irises:atlas.params,seam:seamArr}),ears};
   if(top&&features)fitCrown(hPos,hNeck,hUv,photoMap,features,top);
   jawLayer=buildJawLayer(T,img,features,{uv:hUv,pos:hPos,normal:hNorm,neck:hNeck,tri:hTri,bPos,bUv,data,eyeTex,worn:glasses?.key||'',skinSheet:skinSheet?loadSkinSheet(skinSheet):null,maxTextureSize:renderer.capabilities.maxTextureSize,surfacePixels});
   await jawLayer.hair.part(p=>{if(!stale())onProgress?.(p)},layers);
   if(stale()){
    jawLayer.dispose();tex.dispose();eyeTex.dispose();headGeo.dispose();glasses?.dispose();
    return null;
   }
   // Real 3D shape for the solid view; the photo and its wire overlay keep the
   // photo-plane coordinates they are textured with.
   const cam=photoCamera(data,jawLayer.map,hPos,features);
   const truePos=trueShape(hPos,cam);
   inspect={
    cam:new T.Vector4(cam.d,cam.x,cam.y,cam.z),
    position:new T.BufferAttribute(truePos,3),
    normal:new T.BufferAttribute(meshNormals(truePos,hTri),3),
    photo:{position:headGeo.attributes.position,normal:headGeo.attributes.normal},
    report:fit
   };
   if(features){
    const at=e=>jawLayer.map.slice(0,2).map(m=>m[0]*features.eyes[e*2]+m[1]*features.eyes[e*2+1]+m[2]);
    const {pos,share}=closeSockets(hPos,hTri,[at(0),at(1)]);
    inspect.photo.position=new T.BufferAttribute(pos,3);
    headGeo.setAttribute('position',inspect.photo.position);
    socket=share;
   }
   lidAtlas=features&&atlas.hasAtlas?atlas:null;
   const lidShape=eyelidShape(atlas,data.eyelids);
   const featureUniforms={
    ...jawLayer.uniforms,
    uEyeAtlas:{value:eyeTex},
    uHasEyeAtlas:{value:atlas.hasAtlas},
    seamCurve:{value:new T.Vector3(...seamArr)},
    eyes:{value:new T.Vector4(...(features?.eyes||[0,0,0,0]))},
    axes:{value:new T.Vector4(...(features?.axes||[1,0,0,1]))},
    mouth:{value:new T.Vector2(...(features?.mouth||[0,0]))},
    eyeL:{value:new T.Vector4(...atlas.params[0])},
    eyeR:{value:new T.Vector4(...atlas.params[1])},
    uTopL:{value:new T.Vector3(...atlas.lids[0].top)},
    uBotL:{value:new T.Vector3(...atlas.lids[0].bot)},
    uCloseL:{value:new T.Vector3(...lidShape.close[0])},
    uEndL:{value:new T.Vector4(...lidShape.ends[0])},
    uTopR:{value:new T.Vector3(...atlas.lids[1].top)},
    uBotR:{value:new T.Vector3(...atlas.lids[1].bot)},
    uCloseR:{value:new T.Vector3(...lidShape.close[1])},
    uEndR:{value:new T.Vector4(...lidShape.ends[1])},
    ...faceUniforms(T,data.face,creaseLines(pixels,features)),
    uLidMask:{value:lidMaskTexture(T,data.eyelids?.mask)},
    uFoldL:{value:new T.Vector3(...foldLine(atlas.lids[0]))},
    uFoldR:{value:new T.Vector3(...foldLine(atlas.lids[1]))},
    uLidLook:{value:new T.Vector3(...lidShape.look)},
    uLidWrinkleCount:{value:lidShape.wrinkleCount},
    uLidWrinkleDepth:{value:lidShape.wrinkleDepth},
    uIrisShade:{value:new T.Vector4(...atlas.lids.flatMap(l=>l.shade||[0.48,0.97]))},
    uLashInk:{value:new T.Vector2(...atlas.lids.map(l=>l.lash??0.7))},
    uCornerL:{value:new T.Vector4(...atlas.lids[0].canthus.flat())},
    uCornerR:{value:new T.Vector4(...atlas.lids[1].canthus.flat())},
    uLidSpan:{value:new T.Vector4(...atlas.spans)},
    halfLip:{value:features?.half||0},
    chinDist:{value:features?.chin||34},
    expression:{value:new T.Vector4(0,0,0,0)},
    uMouth:{value:new T.Vector4(0,0,0,0)},uLowerShift:{value:0},uDental:{value:0},
    uBrow:{value:0},uLidEffort:{value:0},
    uMoodBrow:{value:new T.Vector4(0,0,0,0)},uMoodMouth:{value:new T.Vector4(0,0,0,0)},uMoodMore:{value:new T.Vector4(0,0,0,0)},uBite:{value:0},
    gaze:{value:new T.Vector2()},pupil:{value:0}
   };
   headGeo.setAttribute('uv',new T.BufferAttribute(hUv,2));
   // Together, as a shader takes no more than sixteen of these.
   headGeo.setAttribute('aEyeLidMask',new T.BufferAttribute(Float32Array.from({length:2*vc},(_,i)=>i%2?socket?.[i>>1]||0:hLid[i>>1]),2));
   // A complete fitted head carries the photograph even when all expression
   // weights are zero. Legacy face-only assets retain the overlay shader.
   const projection=fullHead&&jawLayer.jaw&&jawLayer.paint();
   if(projection){
    headGeo.setAttribute('aPaint',new T.BufferAttribute(projection.paint,4));
    headGeo.setAttribute('aScalp',new T.BufferAttribute(projection.scalp,1));
    headGeo.setDrawRange(0,Infinity);
   }

   headMat=new T.ShaderMaterial({
    transparent:true,
    depthTest:true,
    depthWrite:true,
    side:T.FrontSide,
    defines:projection?{PHOTO_HEAD:1}:{},
    uniforms:{
     ...featureUniforms,
     uInspect:{value:0},uSide:{value:0},
     uCamera:{value:inspect.cam},
     uPhotoTex:{value:tex},
     uW0:{value:weights[0]},
     uW1:{value:weights[1]},
     uW2:{value:weights[2]},
     uW3:{value:weights[3]},
     uW4:{value:weights[4]},
     uShowBust:{value:bust?1:0},
     uChinY:{value:jawLayer.chinY??chinY},
     uJawPoly:{value:new T.Vector4(...jawPoly)},
     ...motion.uniforms
    },
    vertexShader:`
     attribute vec3 aD0,aD1,aD2,aD3,aD4;
     uniform float uInspect,uSide,halfLip;
     uniform vec4 uCamera;
     attribute float aNeckWeight;
     attribute vec2 aPose;
${perspectiveShader}
     attribute float aLipMask,aFaceFade,aLipEdge;
     attribute vec2 aEyeLidMask; // the lid, and how much of the sheet around the eye

     uniform float uW0,uW1,uW2,uW3,uW4;
     ${neckPoseShader}
     #ifdef FIT_WIRE
     ${neckRigShader}
     #endif
     varying vec2 vUv,vRestXY;
     varying vec3 vNormRestLocal,vNormDefLocal,vViewDir,vLocalPos;
     varying float vLipMask,vEyeLidMask,vFaceFade,vLipEdge,vDispLen,vNeckWeight;
     varying vec2 vShift;
     attribute vec4 aPaint;
     attribute float aScalp;
     varying vec3 vFill;
     varying vec2 vPaint;
     varying float vRestZ,vSocket;
     void main(){
      vRestZ=position.z;vFill=aPaint.rgb;vPaint=vec2(aPaint.w,aScalp);vSocket=aEyeLidMask.y;
      float wEyeBrow=(uInspect>0.0||halfLip==0.0)?1.0:0.0;
      vec3 disp=aD0*uW0+aD1*uW1+aD2*(uW2*wEyeBrow)+aD3*uW3+aD4*(uW4*wEyeBrow);
      vec3 pos=position+disp;
      vec3 nRest=normalize(normal);
      vec3 nDef=normalize(nRest+vec3(-disp.x*0.009,disp.y*0.011,disp.z*0.007));
      #ifdef PHOTO_HEAD
      float poseW=rigWeight(position.xy,1.0-aNeckWeight);
      float restZ=position.z;
      if(uInspect==0.0){
       restZ+=formDepth(position.xy,position.z,1.0-aNeckWeight);
       // Lids and lips already move in the expression sampler. Keep the
       // out-of-plane component without moving the same feature twice.
       disp=vec3(0.0,0.0,disp.z*(1.0-aEyeLidMask.y));
      }
      #else
      float poseW=rigWeight(position.xy,uInspect>0.0?1.0-aNeckWeight:aPose.y);
      float restZ=uInspect>0.0?position.z:aPose.x+formDepth(position.xy,aPose.x,aPose.y);
      #endif
      vec2 restXY=position.xy;
      #ifdef PHOTO_HEAD
      restXY.y+=uThroatForm.y*throatWeight(position.xy,position.z);
      #endif
      vec3 posed=bendNeck(vec3(solidXY(restXY,restZ)+disp.xy,restZ+disp.z),poseW,1.0)+shoulderShift(position.xy,poseW);
      posed.xy=photoXY(posed.xy,posed.z);
      #ifdef FIT_WIRE
      posed.xy=neckProjection(position,posed.xy,aNeckWeight,axisAt(position.y));
      #endif
      #ifdef PHOTO_HEAD
      pos=posed;
      #else
      pos=vec3(posed.xy,pos.z+posed.z-restZ-disp.z);
      #endif
      if(uInspect>0.0){
       // Turn the real head, then look at it through the photo's own camera, so
       // the unturned mesh lies exactly on the photograph.
       pos=bendNeck(position+disp,poseW,1.0)+shoulderShift(position.xy,poseW);
       // From the side every millimetre of depth is one across the screen.
       if(uSide>0.5)pos=vec3(pos.z,pos.y,-pos.x);
       else pos.xy=uCamera.yz+(pos.xy-uCamera.yz)*uCamera.x/max(60.0,uCamera.x-(pos.z-uCamera.w));
      }
      nRest=normalize(bendNeck(nRest,poseW,0.0));
      nDef=normalize(bendNeck(nDef,poseW,0.0));
      if(uSide>0.5)nDef=vec3(nDef.z,nDef.y,-nDef.x);
      vUv=uv;
      vRestXY=position.xy;
      vLocalPos=pos;
      vNormRestLocal=nRest;
      vNormDefLocal=nDef;
      vLipMask=aLipMask;
      vEyeLidMask=aEyeLidMask.x;
      vFaceFade=aFaceFade;
      vLipEdge=aLipEdge;
      vDispLen=length(disp);vShift=disp.xy;
      vNeckWeight=aNeckWeight;
      float camZ=max(cameraPosition.z,100.0);
      float zDepth=uInspect>0.0?pos.z:clamp(pos.z+40.0,-80.0,160.0);
      float s=(camZ-zDepth)/camZ;
      vec2 seen=pos.xy;
      vec3 compPos=vec3(cameraPosition.x+(seen.x-cameraPosition.x)*s,cameraPosition.y+(seen.y-cameraPosition.y)*s,zDepth);
      vec4 worldPos=modelMatrix*vec4(compPos,1.0);
      vViewDir=normalize(cameraPosition-worldPos.xyz);
      gl_Position=projectionMatrix*viewMatrix*worldPos;
     }`,
    fragmentShader:`
     uniform float uInspect;
     uniform sampler2D uPhotoTex;
     uniform float uW0,uW1,uW2,uW3,uW4,uShowBust,uChinY;
     uniform vec4 uJawPoly;
     varying vec2 vUv,vRestXY;
     varying vec3 vNormRestLocal,vNormDefLocal,vViewDir,vLocalPos;
     varying float vLipMask,vEyeLidMask,vFaceFade,vLipEdge,vDispLen,vNeckWeight;
     varying vec2 vShift;
     varying vec3 vFill;
     varying vec2 vPaint;
     varying float vRestZ,vSocket;
     ${featureShader}
     void main(){
      gAt=vUv;
      if(uInspect>0.0){
       vec3 n=normalize(vNormDefLocal);
       float key=max(dot(n,normalize(vec3(-0.45,0.7,0.9))),0.0);
       if(uInspect>1.5){
        // The light is in the photograph already. Only what it does not show is shaded.
        vec4 raw=texture2D(uPhotoTex,vUv),bare=unveiled(raw,vUv),seen=mix(bare,raw,vPaint.y);
        float known=smoothstep(0.15,0.75,vPaint.x)*smoothstep(0.5,0.95,seen.a);
        gl_FragColor=vec4(mix(vFill*(0.62+0.46*key),seen.rgb,known),1.0);
        #include <colorspace_fragment>
        return;
       }
       vec3 clay=vec3(0.64,0.71,0.77)*(0.21+0.78*key);
       gl_FragColor=vec4(clay,1.0);
       #include <colorspace_fragment>
       return;
      }
      vec4 tex=unveiled(texture2D(uPhotoTex,vUv),vUv);
      #ifdef PHOTO_HEAD
      // Evaluate blink, gaze, lip opening and speech on the projected skin.
      // The support layer retains the hair, collar and unsupported rim.
      // The fitted mouth has a physical slit at the old lip seam. Let
      // the continuous surface below it own the entire moving aperture
      // and its lip shadow, including the seam, exactly once.
      tex=moving(tex);
      // What the lids of the mesh hide of its balls is plainly seen in the photograph.
      vec2 paint=vec2(max(vPaint.x,smoothstep(0.75,0.98,vSocket)),vPaint.y*(1.0-smoothstep(0.75,0.98,vSocket)));
      if(gLipSupport>=1.0)discard;
      vec2 at=headOf(vUv);
      vec2 delta=at-uJawC;
      float across=abs(delta.x);
      vec3 edge=jawAt(at);
      vec4 ear=delta.x<0.0?uBareL:uBareR;
      float open=step(0.5,ear.y);
      float temple=smoothstep(8.0,46.0,delta.y)*smoothstep(46.0,61.0,across);
      float rim=1.0-smoothstep(1.0,1.42,abs(edge.z));
      float mask=(1.0-smoothstep(0.06,0.4,vNeckWeight))*smoothstep(-10.0,20.0,vRestZ);
      float farSide=smoothstep(0.0,0.075,sign(delta.x)*uPoseMat[2].x)*open*smoothstep(6.0,25.0,across);
      mask*=1.0-temple*(1.0-farSide);
      mask*=1.0-rim*smoothstep(-10.0,-2.0,edge.x)*(1.0-farSide);
      mask*=mix(smoothstep(0.04,0.46,paint.x),1.0,smoothstep(4.0,20.0,delta.y)*open);
      mask*=1.0-smoothstep(28.0,46.0,across)*(1.0-smoothstep(-12.0,14.0,delta.y))*(1.0-farSide);
      mask*=1.0-(1.0-open)*rim*smoothstep(-17.0,-6.0,edge.x);
      mask*=mix(1.0-smoothstep(40.0,57.0,across),1.0,open);
      mask*=1.0-smoothstep(0.03,0.45,paint.y);
      mask*=clearOfHair(vUv,vec2(0.0));
      float known=smoothstep(0.02,0.65,paint.x);
      float side=smoothstep(0.0,0.14,length(uPoseMat[2].xy));
      float hole=(1.0-known)*side*smoothstep(26.0,43.0,across);
      // A grazing texel can be technically visible but stretched across
      // the newly exposed surface. Restrict replacement to that flank.
      float grazing=1.0-smoothstep(45.0,60.0,vRestZ);
      hole=max(hole,side*smoothstep(40.0,56.0,across)*(1.0-smoothstep(20.0,46.0,delta.y))*grazing);
      hole*=1.0-farSide;
      mask*=mix(tex.a,1.0,hole);
      mask*=mix(jawMask(headOf(gPhotoUv)),1.0,farSide*(1.0-smoothstep(-4.0,0.0,edge.x)));
      mask*=1.0-gLipSupport;
      if(mask<0.01)discard;
      vec3 skin=relief(tex.rgb);
      vec3 n=normalize(vNormDefLocal);
      vec3 shade=vFill;
      if(hole>0.0){
       // Mirror the detail band of the same cheek in surface millimetres.
       // Colour comes from the visibility flood and the local skin tone.
       vec2 p=vec2(vRestZ,delta.y);
       vec2 size=vec2(14.0,17.0);
       vec2 tile=size-abs(mod(p,2.0*size)-size);
       vec2 pick=uvOf(uJawC+vec2(sign(delta.x)*(31.0+tile.x),4.0+tile.y));
       vec3 c=textureLod(uPhotoTex,pick,0.0).rgb;
       vec3 detail=c-textureLod(uPhotoTex,pick,2.0).rgb;
       shade=mix(vFill,textureLod(uPhotoTex,pick,4.0).rgb,0.68);
       shade=shade*(0.62+0.38*n.z)+clamp(detail,-0.045,0.045);
      }
      gl_FragColor=vec4(mix(skin,shade,hole),mask);
      #include <colorspace_fragment>
      #else
      float openAmt=uW0>0.005?smoothstep(0.03,0.16,uW0):0.0;
      float lipFeather=1.0-smoothstep(0.68,1.0,vLipEdge)*openAmt*0.85;
      float coverage=max(smoothstep(0.0,0.45,vDispLen),openAmt*(1.0-smoothstep(-38.0,-22.0,vLocalPos.y)));
      float lipShadeMask=1.0;
      if(halfLip>0.0){
       vec2 m=localAt(mouth);
       float lowerT=smoothstep(2.0,12.0,m.y);
       float lipX=mix(halfLip+9.0,halfLip+3.5,lowerT);
       float lipY=mix(26.0,16.6,lowerT);
       float lips=length(m/vec2(lipX,lipY));
       float eye=min(length(localAt(eyes.xy)/vec2(24.0,14.0)),length(localAt(eyes.zw)/vec2(24.0,14.0)));
       coverage*=smoothstep(1.00,1.58,lips)*smoothstep(0.95,1.36,eye);
       lipShadeMask=smoothstep(1.30,2.15,lips);
      }
      float uJ=vRestXY.x/50.0;
      float jawEdgeY=uJawPoly.x+uJawPoly.y*uJ+uJawPoly.z*uJ*uJ+uJawPoly.w*uJ*uJ*uJ*uJ;
      float analyticJaw=smoothstep(jawEdgeY-0.3,jawEdgeY+4.8,vRestXY.y)*smoothstep(0.0,0.10,vFaceFade);
      float isJaw=smoothstep(-48.0,-62.0,vRestXY.y)*(1.0-smoothstep(38.0,52.0,abs(vRestXY.x)))*(1.0-smoothstep(0.18,0.40,vNeckWeight));
      float jawSolid=smoothstep(0.04,0.30,uW0)*isJaw;
      float faceFade=mix(vFaceFade,analyticJaw,jawSolid);
      float bustHead=mix(1.0-smoothstep(0.28,0.62,vNeckWeight),1.0,uShowBust);
      float alpha=smoothstep(0.45,0.92,tex.a)*faceFade*lipFeather*coverage*bustHead;
      if(uJawOn>0.5){
       gPhotoUv=vUv;
       float lower=smoothstep(-6.0,10.0,localAt(mouth).y)*smoothstep(0.0,0.02,uW0);
       alpha*=jawInner(headOf(vUv))*(1.0-lower)*clearOfHair(vUv,vShift);
       // A lock in front of the face lies on the sheet below.
       swayed(vec4(0.0),vUv);alpha*=1.0-gSway;
      }
      if(alpha<0.01)discard;
      vec3 col=relief(tex.rgb);
      float exprAmt=clamp(uW0+uW1+uW2+uW3+uW4,0.0,1.0);
      if(exprAmt>0.001){
       vec3 Nr=normalize(vNormRestLocal);
       vec3 Nd=normalize(vNormDefLocal);
       vec3 L=normalize(vec3(-3.0,4.0,6.0));
       vec3 V=normalize(vViewDir);
       vec3 H=normalize(L+V);
       float foldDelta=vDispLen>1e-3?clamp((max(dot(Nd,L),0.0)-max(dot(Nr,L),0.0))*0.22,-0.08,0.06):0.0;
       col*=(1.0+foldDelta*lipShadeMask);
       float isLip=step(0.2,abs(vLipMask));
       float mouthAct=clamp(uW0+0.6*uW1,0.0,1.0);
       if(isLip>0.5&&mouthAct>0.001){
        float corner=smoothstep(14.0,24.0,abs(vLocalPos.x));
        col*=1.0-corner*0.10*mouthAct;
        float wetSpec=pow(max(dot(Nd,H),0.0),32.0)*0.045*mouthAct;
        col+=vec3(1.0,0.97,0.95)*wetSpec;
       }
       if(openAmt>0.001&&vLipEdge>0.15){
        col*=1.0-0.24*smoothstep(0.2,0.95,vLipEdge)*openAmt;
       }
       if(uW2>0.55&&vEyeLidMask>0.15){
        float closeT=smoothstep(0.55,0.92,uW2)*smoothstep(0.15,0.55,vEyeLidMask);
        vec2 lidUv=clamp(vUv+vec2(0.0,0.018*uW2),vec2(0.002),vec2(0.998));
        vec3 lidSkin=unveiled(texture2D(uPhotoTex,lidUv),lidUv).rgb;
        col=mix(col,lidSkin,closeT*0.92);
        float lashBand=smoothstep(0.58,0.84,vEyeLidMask)*(1.0-smoothstep(0.88,1.0,vEyeLidMask));
        col*=1.0-0.26*lashBand*smoothstep(0.60,0.95,uW2);
       }
       float isLid=step(0.2,abs(vEyeLidMask));
       if(isLid>0.5&&uW2>0.05){
        float crease=smoothstep(0.15,0.9,uW2)*0.12*max(vEyeLidMask,0.0);
        col*=1.0-crease;
       }
      }
      gl_FragColor=vec4(clamp(col,0.0,1.0),alpha);
      #include <colorspace_fragment>
      #endif
     }`
   });

   const bAlpha=b64ToF32(bm.alphaB64),bHeadW=b64ToF32(bm.headWeightB64),bTri=b64ToU32(bm.triB64);

   const surface=portraitPose(hPos,bPos,bHeadW,fullHead?hTri:null,hNeck);
   if(projection&&pixels&&photoMap){
    const {px,w,h}=pixels,[[a,b,c],[d,e,f]]=photoMap,det=a*e-b*d;
    const cover=(x,y)=>{const X=x-c,Y=y-f,u=Math.floor((X*e-Y*b)/det*w),v=Math.floor((1-(Y*a-X*d)/det)*h);return u<0||v<0||u>=w||v>=h?-1:px[(v*w+u)*4+3]/255};
    hairDome(bPos,surface.back,hPos,hTri,hNeck,cover).forEach((v,i)=>{surface.cover[i]=Math.max(surface.cover[i],v)});
   }
   headGeo.setAttribute('aPose',new T.BufferAttribute(surface.head,2));
   backGeo=new T.BufferGeometry();
   backGeo.setIndex(new T.BufferAttribute(bTri,1));
   backGeo.setAttribute('position',new T.BufferAttribute(bPos,3));
   backGeo.setAttribute('uv',new T.BufferAttribute(bUv,2));
   backGeo.setAttribute('aAlpha',new T.BufferAttribute(bAlpha,1));
   backGeo.setAttribute('aPose',new T.BufferAttribute(surface.back,2));

   backMat=new T.ShaderMaterial({
    defines:projection?{PHOTO_HEAD:1}:{},
    transparent:true,
    depthTest:false,
    depthWrite:false,
    side:T.DoubleSide,
    uniforms:{
     ...featureUniforms,
     uBreath:{value:0},
     uPhotoTex:{value:tex},
     uShowBust:{value:bust?1:0},
     uChinY:{value:jawLayer.chinY??chinY},
     ...motion.uniforms
    },
    vertexShader:`
     attribute vec2 aPose;
     #ifdef PHOTO_HEAD
     attribute vec2 aEar;
     uniform vec2 uJawC;
     #endif
${perspectiveShader}
     uniform float uBreath;
     ${neckPoseShader}
     ${neckSurfaceShader}
     varying vec2 vUv;
     varying vec2 vRestXY;
     varying float vHeadW;
     void main(){
      vec2 support=aPose;
      #ifdef PHOTO_HEAD
      // Around the far ear the camera sees the back of the pinna.
      // Put those texels at the fitted ear depth before the shared
      // rotation so the projected cheek can pass in front of them.
      float turn=sign(position.x-uJawC.x)*uPoseMat[2].x;
      support.x=mix(support.x,aEar.y,aEar.x*smoothstep(0.0,0.15,turn));
      #endif
      vec3 posed=poseSurface(position.xy,support);
      posed.xy=photoXY(posed.xy,posed.z);
      float chest=(1.0-aPose.y)*smoothstep(-270.0,-135.0,position.y);
      vec3 pos=pinPhoto(posed.xy,position.xy,1.25*chest*uBreath);
      vUv=uv;
      vRestXY=position.xy;
      vHeadW=aPose.y;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.0);
     }`,
    fragmentShader:`
     uniform sampler2D uPhotoTex;
     uniform float uShowBust,uChinY;
     varying vec2 vUv;
     varying vec2 vRestXY;
     varying float vHeadW,vMuscle;
     ${featureShader}
     void main(){
      gAt=vUv;
      vec4 tex=unveiled(texture2D(uPhotoTex,vUv),vUv);
      tex=portrait(tex);
      float collarLift=4.5*smoothstep(20.0,44.0,abs(vRestXY.x))*(1.0-smoothstep(56.0,82.0,abs(vRestXY.x)));
      float cutTop=uChinY-1.0+collarLift;
      float cutBot=uChinY-19.0+collarLift;
      float bustMask=mix(smoothstep(cutBot,cutTop,vRestXY.y),1.0,uShowBust);
      float alpha=tex.a*bustMask*jawMask(headOf(gPhotoUv));
      #ifdef PHOTO_HEAD
      vec2 delta=vRestXY-uJawC;
      float farSide=smoothstep(0.0,0.12,sign(delta.x)*uPoseMat[2].x);
      vec4 ear=delta.x<0.0?uBareL:uBareR;
      if(ear.y>0.0){
       vec3 j=jawAt(vRestXY);
       // Stop the original flat jaw from protruding past the far cheek.
       float edge=smoothstep(9.0,30.0,abs(delta.x));
       float cheek=smoothstep(22.0,39.0,abs(delta.x))*(1.0-smoothstep(4.0,14.0,delta.y));
       // Retract the boundary rather than fading the entire visible cheek.
       float inset=farSide*max(cheek,edge*(1.0-smoothstep(-12.0,5.0,delta.y)));
       alpha*=1.0-smoothstep(0.0,0.08,inset)*smoothstep(-0.55,0.2,j.x+inset*12.0-1.2)*(1.0-smoothstep(0.0,12.0,delta.y));
       float turn=smoothstep(0.0,0.22,length(uPoseMat[2].xy));
       float corner=smoothstep(0.70,1.04,abs(j.z))*(1.0-smoothstep(1.45,1.65,abs(j.z)));
       alpha*=1.0-corner*turn*smoothstep(-1.8,-0.4,j.x);
      }
      #endif
      if(alpha<0.01)discard;
      gl_FragColor=vec4(relief(tex.rgb)*(1.0+vMuscle),alpha);
      #include <colorspace_fragment>
     }`
   });
   backdropMesh=new T.Mesh(backGeo,backMat);
   backdropMesh.renderOrder=features?3:1;
   const neckMesh=jawLayer.split(backGeo,surface,backMat.uniforms,Boolean(projection));
   if(neckMesh)backdropMesh.add(neckMesh);
   if(glasses)backdropMesh.add(glasses.build(backMat.uniforms));

   box={left:0,right:0,top:0,bottom:0};
   for(let i=0;i<bPos.length;i+=3){
    box.left=Math.min(box.left,bPos[i]);box.right=Math.max(box.right,bPos[i]);
    box.bottom=Math.min(box.bottom,bPos[i+1]);box.top=Math.max(box.top,bPos[i+1]);
   }
   const minY=box.bottom;
   bottom=minY<-120?T.MathUtils.clamp(minY,-310,-160):null;
  }

  const headMesh=new T.Mesh(headGeo,headMat);
  headMesh.renderOrder=4;

  let oralPose=null;
  if(!isBase&&features&&backGeo){
   oralPose=fitOralPose(
    features,
    backMat.uniforms.seamCurve.value.toArray(),
    backGeo.attributes.uv.array,
    backGeo.attributes.position.array,
    data.facing,
    data.oral,
    data.points
   );
  }else{
   const [ox,oy,sx,sy]=Array.isArray(data.oral)&&data.oral.length>=4?data.oral:[0,-49,1,1];
   oralPose={x:ox,y:oy,sx,sy,roll:0,yaw:0,pitch:0,pivotZ:58.5};
  }
  return {isBase,fullHead,vertCount:vc,features,photoCount,photoBottom:bottom,photoBox:box,oralBase:oralPose,teeth:isBase?oralPose:tuneOral(oralPose,data.face?.teeth),headMesh,backdropMesh,texture:tex,eyeTex,headGeo,headMat,backGeo,backMat,jawLayer,glasses,inspect,lids:lidAtlas};
 }

 function clear(){
  if(!state)return;
  head.remove(state.headMesh);
  if(state.backdropMesh)root.remove(state.backdropMesh);
  state.headGeo.dispose();
  state.headMat.dispose();
  state.backGeo?.dispose();
  state.jawLayer?.dispose();
  state.glasses?.dispose();
  state.backMat?.dispose();
  state.texture?.dispose();
  state.eyeTex?.dispose();
  state.backMat?.uniforms?.uLidMask?.value?.dispose();
  state=null;
 }

 // Shows an avatar. The one on stage stays until the new one is complete; release(old)
 // is the last chance to take things off it, commit(new) makes the new one current.
 // Returns it, or null if another avatar was chosen meanwhile. layers: see hair.pack().
 async function load(data,{onProgress,layers,release,commit}={}){
  const token=++serial,made=await build(data,()=>token!==serial,onProgress,layers);
  if(!made)return null;
  if(state)release?.(state);
  clear();
  state=made;
  const {isBase,features,jawLayer}=state;
  applyForm(data.face?.form);
  commit?.(state);
  head.add(state.headMesh);
  if(state.backdropMesh)root.add(state.backdropMesh);
  showBust(bust);
  facing=Number.isFinite(data.facing)?data.facing:0;
  motion.bind(data,jawLayer?.uniforms,jawLayer);
  setPose(...held);

  if(isBase){
   if(oral){
    oral.renderOrder=2;
    oral.material.transparent=false;
    oral.material.depthTest=true;
    oral.material.depthWrite=true;
    if(oral.material?.uniforms?.uFlatProj)oral.material.uniforms.uFlatProj.value=0;
   }
   if(backing){
    backing.renderOrder=2;
    backing.material.transparent=false;
    backing.material.depthTest=true;
    backing.material.depthWrite=true;
    if(backing.material?.uniforms?.uFlatProj)backing.material.uniforms.uFlatProj.value=0;
   }
  }else{
   if(oral){
    oral.renderOrder=features?2:3;
    oral.material.transparent=true;
    oral.material.depthTest=true;
    oral.material.depthWrite=true;
    if(oral.material?.uniforms?.uFlatProj)oral.material.uniforms.uFlatProj.value=1;
   }
   if(backing){
    backing.renderOrder=features?1:2;
    backing.material.transparent=true;
    backing.material.depthTest=false;
    backing.material.depthWrite=false;
    if(backing.material?.uniforms?.uFlatProj)backing.material.uniforms.uFlatProj.value=1;
   }
  }

  const ob=state.oralBase,tb=state.teeth;
  if(oral){
   oral.scale.set(tb.sx,tb.sy,1);
   oral.rotation.set(tb.pitch||0,tb.yaw||0,tb.roll||0,'ZYX');
   const piv=new T.Vector3(0,0,tb.pivotZ).applyEuler(oral.rotation);
   const targetY=isBase?tb.y:tb.y-4.65*tb.sy;
   oral.position.set(tb.x-piv.x,targetY-piv.y,tb.pivotZ-piv.z);
   oralRig.setTeeth(tb);
   oralRig.setSkin(jawLayer?.skin);
  }
  if(backing){
   backing.rotation.set(0,0,ob.roll);
   backing.position.set(ob.x,ob.y,46);
   backing.scale.set(ob.sx,ob.sy,1);
  }

  setJaw(weights[0]);
  return state;
 }

 // The mesh of the solid views wears the same depth as the portrait.
 function applyForm(value){
  const {inspect,jawLayer,headGeo}=state||{};
  if(!inspect||!jawLayer?.form)return;
  const {x,y,z,w}=inspect.cam,shape=trueShape(jawLayer.form(value),{d:x,x:y,y:z,z:w});
  inspect.position.array.set(shape);inspect.position.needsUpdate=true;
  inspect.normal.array.set(meshNormals(shape,headGeo.index.array));inspect.normal.needsUpdate=true;
 }

 function dispose(){
  serial++;clear();
  for(const m of [oral,backing])if(m){head.remove(m);m.geometry.dispose();m.material.dispose()}
  oral=backing=oralRig=null;root.removeFromParent();
 }

 return {
  root,head,motion,weights,setMouth,setJaw,setPose,express,showBust,load,clear,applyForm,dispose,
  get state(){return state},
  get mouth(){return oralRig},
  get mouthData(){return oralData}
 };
}

// Eyes on the pointer. The eyes go there at once, the head comes after them and takes
// over part of the turn, as when somebody looks up at a movement.
// canvas: where the avatar is drawn; the pointer counts anywhere on the page.
function createPointerGaze(T,{rig,canvas}){
 const FAR=330,SHARE=0.62,LAG=0.30,EYES=0.46; // mm to the page, part of the head, s, rad at full gaze
 const spot=new T.Vector3(),clamp=(v,m=1)=>Math.max(-m,Math.min(m,v)),page=globalThis.document,view=globalThis.window;
 let on=false,at=null,head=[0,0],last=null;
 const see=e=>{at=[e.clientX,e.clientY]},lose=()=>{at=null},lift=e=>{if(e.pointerType!=='mouse')lose()};
 const events=[[view,'pointermove',see],[view,'pointerdown',see],[view,'pointerup',lift],[view,'pointercancel',lift],[page?.documentElement,'pointerleave',lose],[view,'blur',lose]];
 // Between the eyes, on the mesh.
 function eyes(){
  const f=rig.state?.features,m=rig.state?.jawLayer?.map;
  if(!f||!m)return [0,21];
  const u=(f.eyes[0]+f.eyes[2])/2,v=(f.eyes[1]+f.eyes[3])/2;
  return [m[0][0]*u+m[0][1]*v+m[0][2],m[1][0]*u+m[1][1]*v+m[1][2]];
 }
 return {
  get on(){return on},
  set on(want){
   want=Boolean(want);
   if(want===on||!view?.addEventListener)return;
   on=want;at=null;
   for(const [target,name,fn] of events)target?.[on?'addEventListener':'removeEventListener'](name,fn,{passive:true});
  },
  // Keeps head and eyes where they are, while the head is being dragged.
  held:false,
  // null: nothing to add. look: for performer(), null while there is no pointer to look
  // at; pose: what the head adds to its own yaw, pitch and roll. base: that pose; limit:
  // how far yaw and pitch may go to either side, both together. The eyes do the rest.
  update(now,camera,{base=[0,0,0],limit=[1,1]}={}){
   const own=[base[0],-base[1]],room=(i,w)=>w>0?Math.max(0,limit[i]-own[i]):Math.max(0,limit[i]+own[i]);
   const dt=last===null?0:Math.max(0,Math.min(0.1,(now-last)/1000));last=now;
   let want=[0,0],aim=null;
   const box=on&&at&&camera?canvas.getBoundingClientRect():null;
   if(box?.width>0&&box.height>0){
    // From the pointer on the page to the plane of the photograph.
    spot.set((at[0]-box.left)/box.width*2-1,1-(at[1]-box.top)/box.height*2,0.5).unproject(camera).sub(camera.position);
    const k=-camera.position.z/spot.z,[x,y]=eyes();
    aim=[Math.atan2(camera.position.x+spot.x*k-x,FAR),Math.atan2(camera.position.y+spot.y*k-y,FAR)];
    // It slows down towards its limit instead of running into it.
    want=[SHARE*aim[0]/TURN,SHARE*aim[1]/NOD].map((w,i)=>{const r=room(i,w);return r>0?r*Math.tanh(w/r):0});
   }
   if(!this.held){const step=1-Math.exp(-dt/LAG);head=head.map((v,i)=>v+(want[i]-v)*step)}
   if(!aim&&Math.hypot(...head)<0.002){head=[0,0];return null}
   const turn=head.map((v,i)=>Math.sign(v)*Math.min(Math.abs(v),room(i,v)));
   // What the head has not turned is left to the eyes.
   const look=aim&&[0.32*clamp((aim[0]-(own[0]+turn[0])*TURN)/EYES),-0.21*clamp((aim[1]-(own[1]+turn[1])*NOD)/EYES)];
   return {look,pose:[turn[0],-turn[1],0]};
  }
 };
}

return {blinkClock,readFrame,aimCamera,focusAmount,createFocus,softPicture,createBackdrop,createRig,createPointerGaze};
})();
const module10=(()=>{
const {performer,scaledMood,clampFace}=module4;
const {createLipSync,EMOTIONS}=module2;
const {readMotion,motionEvents,motionLength,createDirector}=module5;
const {unpackAvatar}=module7;
const {mouthModel}=module8;
const {createRig,createFocus,createPointerGaze,blinkClock,readFrame,aimCamera}=module9;








// ---------------------------------------------------------------------------
// The player: shows an avatar made in the studio in any page that has three.js.
//
// It takes sound, a mood, a pose and a gaze, and makes the face from them. Where they come
// from is up to the page: it knows no voices, no language models and no server.
// Directions are those of the screen: x and yaw to the right, y and pitch upwards, all
// from -1 to 1.
// ---------------------------------------------------------------------------
const ENGINE_VERSION='1.17.2';

// Moods by English name; the Korean ones of the studio work as well.
const MOODS={
 neutral:'중립',smile:'미소',laugh:'웃음',surprise:'놀람',sad:'슬픔',angry:'화남',fear:'공포',worry:'걱정',disgust:'싫음',
 embarrassed:'당황',shy:'부끄러움',doubt:'의심',think:'생각',tired:'피곤',wink:'윙크',
 twitchLeft:'왼쪽 입꼬리 씰룩',twitchRight:'오른쪽 입꼬리 씰룩',biteLip:'입술 깨물기'
};
const FACE=['jaw','smile','blink','pucker','brow'];
const unit=(v,lo=-1)=>Number.isFinite(+v)?Math.max(lo,Math.min(1,+v)):0;
// The limits above hold for what the page asks for, for motions and for the mouse.
const FAR=[PoseYawLimit,PosePitchLimit,PoseRollLimit].map(v=>Math.max(0.01,unit(v/100,0)));
const within=head=>head.map((v,i)=>Math.max(-FAR[i],Math.min(FAR[i],v)));

// onProgress: how much of a URL has arrived, 0 to 1, if the server says how much there is.
async function readBytes(source,what,onProgress){
 if(typeof source==='string'||source instanceof URL){
  const res=await fetch(source);
  if(!res.ok)throw Error(`${what} 불러오지 못했습니다 (HTTP ${res.status})`);
  const total=+res.headers.get('Content-Length');
  if(!onProgress||!total||!res.body)return new Uint8Array(await res.arrayBuffer());
  const parts=[],reader=res.body.getReader();
  let got=0;
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   parts.push(value);got+=value.length;onProgress(Math.min(1,got/total));
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
 }
 if(typeof Blob!=='undefined'&&source instanceof Blob)return new Uint8Array(await source.arrayBuffer());
 if(source instanceof ArrayBuffer)return new Uint8Array(source);
 if(ArrayBuffer.isView(source))return new Uint8Array(source.buffer,source.byteOffset,source.byteLength);
 return null; // read already
}

// The avatar for a scene of your own. T: your three.js. renderer: the one that will draw it.
// Add player.object to the scene, call player.update() once a frame before rendering, and
// let player.frame(camera) find the distance.
// depthOfField: true, or a strength from 0 to 2, keeps the face sharp and blurs what lies
// further from it. It is drawn by player.render(scene,camera), which takes the place of
// renderer.render(scene,camera).
// followPointer: true lets the avatar look after the mouse, or a finger, on the page.
// followLimit: how far the head goes for that, 0 to 1, and never past the limits at the
// top of this file; the eyes do the rest.
function createPlayer(T,{renderer,audioContext=null,output=null,surfacePixels,lockFrame=true,depthOfField=false,followPointer=false,followLimit=1}={}){
 if(!renderer)throw Error('createPlayer: renderer가 필요합니다.');
 const rig=createRig(T,{renderer,surfacePixels}),perform=performer(),blink=blinkClock(),focus=createFocus(T,{renderer,rig});
 const gaze=createPointerGaze(T,{rig,canvas:renderer.domElement});
 let seenBy=null,reach=unit(followLimit,0); // the camera of the last picture
 focus.amount=depthOfField;gaze.on=followPointer;
 let ctx=audioContext,mood=null,look=null,pose=[0,0,0],face=[0,0,0,0,0],clips=[],closed=false,safe=null,talkSize=1,locked=Boolean(lockFrame);
 const audio=()=>ctx??=new (globalThis.AudioContext||globalThis.webkitAudioContext)();

 // What an app may hand over as sound: {samples, sampleRate}, an AudioBuffer, or anything
 // the browser can decode (a URL, a Blob, the bytes of a file).
 async function decode(sound){
  if(sound?.samples)return {samples:sound.samples,rate:sound.sampleRate};
  if(typeof sound==='string'||sound instanceof URL){
   const res=await fetch(sound);
   if(!res.ok)throw Error(`소리를 불러오지 못했습니다 (HTTP ${res.status})`);
   sound=await res.arrayBuffer();
  }else if(typeof Blob!=='undefined'&&sound instanceof Blob)sound=await sound.arrayBuffer();
  else if(ArrayBuffer.isView(sound))sound=sound.buffer.slice(sound.byteOffset,sound.byteOffset+sound.byteLength);
  const buffer=sound instanceof ArrayBuffer?await audio().decodeAudioData(sound).catch(()=>{throw Error('소리 파일이 아니거나 브라우저가 읽지 못하는 형식입니다.')}):sound;
  if(!buffer?.getChannelData)throw Error('소리 형식을 알 수 없습니다.');
  return {samples:buffer.getChannelData(0),rate:buffer.sampleRate,buffer};
 }
 const track=({samples,rate},text)=>{
  if(!(rate>0)||!samples.length)throw Error('소리가 비어 있습니다.');
  const {motion,gesture,tongue}=createLipSync(samples,rate,text);
  return {motion,gesture,tongue,length:samples.length/rate};
 };
 const drop=clip=>{clips=clips.filter(c=>c!==clip)};
 // What is said: {text}, or just the text.
 const words=said=>(typeof said==='string'?said:said?.text)||'';

 // Plays a sound and moves the lips to it. text: what is being said, for exact shapes;
 // without it the voice alone is followed. Sounds given one after the other are played
 // without a gap, so the pieces of a streaming voice can be passed on as they come.
 // Resolves when it has been heard: true, or false if it was stopped.
 let line=Promise.resolve(),serial=0;
 function speak(sound,said){
  const text=words(said),turn=serial,ready=decode(sound);
  ready.catch(()=>{});
  const queued=line.then(async()=>{
   const heard=await ready;
   if(closed||turn!==serial)return null;
   const c=audio();
   let {buffer}=heard;
   if(!buffer){buffer=c.createBuffer(1,heard.samples.length,heard.rate);buffer.getChannelData(0).set(heard.samples)}
   c.resume?.();
   const free=Math.max(0,...clips.filter(k=>k.node).map(k=>k.start+k.length)),node=c.createBufferSource();
   const clip={...track(heard,text),node,start:Math.max(c.currentTime+0.05,free)};
   clip.time=()=>c.currentTime-clip.start-(c.outputLatency||0);
   node.buffer=buffer;node.connect(output||c.destination);
   clip.done=new Promise(done=>{clip.end=done;node.onended=()=>{drop(clip);done(true)}});
   node.start(clip.start);clips.push(clip);
   return clip;
  });
  line=queued.catch(()=>{});
  return queued.then(clip=>clip?clip.done:false);
 }
 // Moves the lips to a sound that the page plays itself. time(): seconds since it began.
 // Returns a function that ends it.
 async function follow(sound,time,said){
  const text=words(said),heard=await decode(sound),clip={...track(heard,text),time};
  clips.push(clip);
  return ()=>drop(clip);
 }
 // A motion made in the studio (.dkm): a URL, a Blob, the bytes or the parsed content. It is
 // the same for every avatar. Read and decoded once, it starts at once whenever it is played.
 async function loadMotion(source){
  if(source?.scenes)return source;
  const bytes=await readBytes(source,'모션을');
  let content=source;
  if(bytes)try{content=JSON.parse(new TextDecoder().decode(bytes))}catch{throw Error('모션 파일(.dkm)이 아닙니다.')}
  const {limit,clips}=readMotion(content);
  const scenes=await Promise.all(clips.map(async clip=>({...clip,lines:await Promise.all(clip.lines.map(async line=>{
   const heard=await decode(line.sound);
   return {at:line.at,text:line.text,buffer:heard.buffer,...track(heard,line.text)};
  }))})));
  return {length:motionLength(clips),clips:clips.map(({start,length,script,lines})=>({start,length,script,text:lines.map(l=>l.text).join(' ')})),limit,scenes};
 }
 // Plays it with its voices, expressions and poses. from: seconds into it. clip: only the one
 // with this number, from 0. What the page has set itself is back when it is over.
 // Resolves true at the end, false if it was stopped.
 let motion=null,leaving=0;
 async function playMotion(source,{from=0,clip:only=null}={}){
  stop();
  const turn=serial,loaded=await loadMotion(source);
  if(closed||turn!==serial)return false;
  let scenes=loaded.scenes,length=loaded.length;
  if(only!==null){
   if(!scenes[only])throw Error('모션에 없는 클립입니다: '+only);
   scenes=[{...scenes[only],start:0,number:only}];length=scenes[0].length;
  }
  const c=audio();
  c.resume?.();
  from=Math.max(0,Math.min(length,+from||0));
  const zero=c.currentTime+0.08-from,nodes=[];
  for(const scene of scenes)for(const l of scene.lines){
   const at=scene.start+l.at;
   if(at+l.length<=from)continue;
   const node=c.createBufferSource(),part={...l,node,start:zero+at,motionPart:true,end(){}};
   part.time=()=>c.currentTime-part.start-(c.outputLatency||0);
   node.buffer=l.buffer;node.connect(output||c.destination);
   node.onended=()=>drop(part);
   node.start(zero+Math.max(at,from),Math.max(0,from-at));
   clips.push(part);
  }
  // Silent; ends with the motion, also while no pictures are drawn.
  const last=c.createConstantSource();
  last.offset.value=0;last.connect(c.destination);last.start(zero+from);last.stop(zero+Math.max(length,from+0.05));
  return new Promise(done=>{
   const m=motion={length,events:motionEvents(scenes),next:0,director:createDirector(loaded.limit),scene:null,index:-1,
    time:()=>c.currentTime-zero-(c.outputLatency||0),
    end(whole){
     if(motion!==m)return;
     motion=null;leaving=whole?performance.now()+1700:0;
     last.onended=null;try{last.stop()}catch{}
     done(whole);
    }};
   last.onended=()=>m.end(true);
  });
 }
 // The directions up to now.
 function direct(now){
  const m=motion;
  if(!m)return null;
  const sec=m.time();
  while(m.next<m.events.length&&m.events[m.next].time<=sec){
   const e=m.events[m.next++];
   if(e.cue)m.director.cue(e.cue,sec);
   else if(e.begin){m.scene=e.begin;m.index=e.begin.number??e.index;m.director.begin(e.begin.begin)}
   else{m.scene=null;m.index=-1;m.director.end();leaving=now+1700}
  }
  return m.scene?{...m.director.state,sec}:null;
 }
 function stop(){
  serial++;
  motion?.end(false);
  for(const c of clips)if(c.node){c.node.onended=null;try{c.node.stop()}catch{}c.end(false)}
  clips=[];
 }

 const player={
  object:rig.root,
  // Turned off, the avatar is still between what it is told to do.
  idle:true,blink:true,
  // How large the mouth moves in speech, times what was set in the studio.
  mouthSize:1,
  // source: a URL, a Blob or the bytes of a .dka file. The avatar on
  // stage stays until the new one is ready. False if another avatar was loaded meanwhile.
  // onProgress: 0 to 1; most of it is the way of the file, the rest is taking the
  // photograph apart.
  async load(source,{onProgress}={}){
   const bytes=await readBytes(source,'아바타를',onProgress&&(v=>onProgress(v*0.8))),data=bytes?await unpackAvatar(bytes):source;
   onProgress?.(0.8);
   if(!rig.mouth){const mouth=await mouthModel();if(!rig.mouth)rig.setMouth(mouth)}
   if(!await rig.load(data,{onProgress:onProgress&&(v=>onProgress(0.8+0.2*v))}))return false;
   onProgress?.(1);
   safe=readFrame(data.frame);talkSize=clampFace(data.face)?.talk||1;
   blink.reset(performance.now());
   return true;
  },
  // now: milliseconds, as requestAnimationFrame hands them over.
  update(now=performance.now()){
   for(const c of clips)if(!c.node&&c.time()>c.length+0.2)drop(c);
   const told=direct(now);
   const clip=clips.find(c=>{const t=c.time();return t>-0.1&&t<c.length+0.1})||null,talk=clips.some(c=>!c.motionPart||c===clip);
   // A motion comes before what the page has set, and that before the mouse.
   const [eyeX,eyeY]=told?.look||[0,0],eyes=eyeX||eyeY?[eyeX*0.0032,-eyeY*0.0021]:look,head=told?within(told.pose.map(v=>v/100)):pose;
   const after=eyes?null:gaze.update(now,seenBy,{base:head,limit:[Math.min(reach,FAR[0]),Math.min(reach,FAR[1])]});
   const act=perform(now,{idle:player.idle,talk,clip,mouthSize:talkSize*unit(player.mouthSize/4,0)*4,sec:clip?clip.time():0,
    emotion:told?told.mood?scaledMood(EMOTIONS[told.mood],told.power/100):null:mood,base:told?told.face.map(v=>v/100):face,
    scripted:Boolean(told),cueSpeeds:told?.speeds,cueWink:told?.wink?(told.sec<told.wink.until?told.wink.amount:0):undefined,returning:!told&&now<leaving,
    follow:Boolean(after?.look),look:eyes||after?.look||null,pose:after?head.map((v,i)=>Math.max(-1,Math.min(1,v+after.pose[i]))):head});
   rig.setPose(act.pose,act);
   rig.state?.jawLayer?.hair.move(now,rig.motion.poseMat);
   const autoBlink=player.blink&&act.moodMore[1]<0.02?blink.value(now,talk):0;
   rig.express(act,act.v,0,autoBlink);
  },
  speak,follow,stop,loadMotion,playMotion,
  get speaking(){return clips.length>0},
  // While a motion plays: {time,length,clip,text}, clip and text being those of the moment;
  // clip is -1 between two of them. Otherwise null.
  get motion(){
   if(!motion)return null;
   const time=Math.max(0,Math.min(motion.length,motion.time())),part=clips.find(c=>c.motionPart&&c.time()>=0&&c.time()<c.length);
   return {time,length:motion.length,clip:motion.index,text:part?.text||''};
  },
  // name: see MOODS; null for none. strength: 0 to 1.
  emotion(name,strength=1){
   if(!name){mood=null;return}
   const found=EMOTIONS[MOODS[name]||name];
   if(!found)throw Error('모르는 표정입니다: '+name);
   mood=scaledMood(found,unit(strength,0));
  },
  // Where the head points; what is left out stays as it is.
  pose({yaw=pose[0],pitch=-pose[1],roll=pose[2]}={}){pose=within([unit(yaw),-unit(pitch),unit(roll)])},
  // Where the eyes look. Without arguments they wander by themselves again.
  look(x,y=0){look=x===undefined||x===null?null:[0.32*unit(x),-0.21*unit(y)]},
  // Single movements of the face, 0 to 1: jaw, smile, blink, pucker, brow.
  face(values={}){face=FACE.map((k,i)=>k in values?unit(values[k],0):face[i])},
  // Depth of field: true, false or a strength from 0 to 2. Reads as the strength, 0 is off.
  get depthOfField(){return focus.amount},
  set depthOfField(on){focus.amount=on},
  // Whether the eyes, and the head after them, follow the mouse. look(x,y) comes first.
  get followPointer(){return gaze.on},
  set followPointer(on){gaze.on=on},
  get followLimit(){return reach},
  set followLimit(v){reach=unit(v,0)},
  // Draws on the canvas of the renderer, with the depth of field if it is on.
  render(scene,camera){seenBy=camera;focus.render(scene,camera)},
  // The photograph with neck and shoulders, or the head alone.
  bust(on){rig.showBust(Boolean(on))},
  // The frame set in the studio, in millimetres, or null. While it is locked, frame()
  // shows nothing above or below it; see aimCamera().
  get safeFrame(){return safe&&{...safe}},
  get frameLocked(){return locked},
  lockFrame(on=true){locked=Boolean(on)},
  // Puts a perspective camera where the avatar fits. lock: this once, other than set.
  frame(camera,{zoom=1,bust=true,lock=locked}={}){
   seenBy=camera;
   aimCamera(camera,{bottom:rig.state?.photoBottom??null,bust,zoom,frame:lock?safe:null});
   camera.rotation.set(0,0,0);
   camera.near=Math.min(camera.near,1);camera.far=Math.max(camera.far,3000);
   camera.updateProjectionMatrix();
  },
  // Browsers keep sound off until the page has been touched: call this in a click.
  // createAvatar() does it at the first touch of the page.
  unlock(){return audio().resume()},
  get audioContext(){return audio()},
  dispose(){closed=true;stop();gaze.on=false;focus.dispose();rig.dispose();if(!audioContext)ctx?.close?.()}
 };
 return player;
}

// The short way: a canvas (or an element to put one into) and a file. three: your three.js.
// The result is the player above, drawn by itself, with canvas, camera, scene and renderer.
async function createAvatar(target,source,{three:T,zoom=1,bust=true,pixelRatio,onProgress,...options}={}){
 if(!T)throw Error('createAvatar: three 옵션에 three.js 모듈을 넘겨주세요.');
 const own=target instanceof HTMLCanvasElement,renderer=new T.WebGLRenderer({canvas:own?target:undefined,alpha:true,antialias:true}),canvas=renderer.domElement;
 if(!own){canvas.style.cssText='display:block;width:100%;height:100%';target.append(canvas)}
 renderer.setPixelRatio(pixelRatio||Math.min(globalThis.devicePixelRatio||1,2));
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(30,1,1,3000),player=createPlayer(T,{renderer,...options});
 scene.add(player.object);player.bust(bust);
 const fit=()=>{
  const box=own?canvas:target,w=Math.max(1,box.clientWidth),h=Math.max(1,box.clientHeight);
  camera.aspect=w/h;renderer.setSize(w,h,false);player.frame(camera,{zoom,bust});
 };
 const watch=new ResizeObserver(fit);
 // The first click, touch or key anywhere on the page turns the sound on.
 const touches=['pointerup','touchend','keydown'],wake=()=>{
  asleep();player.unlock()?.catch?.(()=>{});
 },asleep=()=>{for(const name of touches)globalThis.removeEventListener(name,wake,true)};
 if(!options.audioContext)for(const name of touches)globalThis.addEventListener(name,wake,true);
 const {load,dispose,lockFrame}=player;
 Object.assign(player,{
  canvas,camera,scene,renderer,
  async load(...args){const shown=await load(...args);fit();return shown},
  lockFrame(on){lockFrame(on);fit()},
  view(next={}){({zoom=zoom,bust=bust}=next);player.bust(bust);fit()},
  dispose(){watch.disconnect();asleep();renderer.setAnimationLoop(null);dispose();renderer.dispose();if(!own)canvas.remove()}
 });
 try{await player.load(source,{onProgress})}catch(e){player.dispose();throw e}
 watch.observe(own?canvas:target);
 renderer.setAnimationLoop(now=>{player.update(now);player.render(scene,camera)});
 return player;
}

return {ENGINE_VERSION,MOODS,createPlayer,createAvatar};
})();
const module11=(()=>{
const {createAvatar,MOODS}=module10;



// ---------------------------------------------------------------------------
// The avatar as a tag, for pages that want no more than that:
//
//   <dkst-avatar id="me" src="avatar.dka"></dkst-avatar>
//   <button onclick="me.speak('hello.wav')">
//
// It loads, sizes and draws itself, says so when it cannot, and takes orders at any time:
// what comes before the avatar is ready is done as soon as it is. Everything else the
// player can do is found in `await me.ready`; see avatar-engine.mjs.
// ---------------------------------------------------------------------------
const STYLE=`
 :host{display:block;position:relative;height:480px;overflow:hidden}
 :host([hidden]){display:none}
 div,p{position:absolute;inset:0;margin:0}
 p{display:grid;place-content:center;padding:1em;text-align:center;white-space:pre-line;pointer-events:none}
 p:empty{display:none}`;
const known=name=>Object.hasOwn(MOODS,name)||Object.values(MOODS).includes(name);

// three: the three.js of the page. The standalone file does this by itself.
function defineAvatar(three,tag='dkst-avatar'){
 if(!globalThis.customElements||customElements.get(tag))return;
 customElements.define(tag,class extends HTMLElement{
  static observedAttributes=['src','emotion','depth-of-field','follow-pointer'];
  #stage;#note;#player=null;#making=null;#source=null;#loads=0;#talks=0;#wait=null;
  // Orders that stay in force, for the time when there is an avatar to take them.
  #kept={};

  constructor(){
   super();
   const root=this.attachShadow({mode:'open'});
   root.innerHTML=`<style>${STYLE}</style><div></div><p part="message" role="status"></p>`;
   this.#stage=root.querySelector('div');this.#note=root.querySelector('p');
   this.#renew();
  }
  connectedCallback(){if(this.#source!==null&&!this.#player)this.#show()}
  disconnectedCallback(){
   // Moved to another place it is back at once and goes on.
   queueMicrotask(()=>{if(!this.isConnected){this.#loads++;this.#player?.dispose();if(this.#player)this.#renew();this.#player=null}});
  }
  attributeChangedCallback(name,_,value){
   if(name==='src'){if(value)this.src=value}
   else if(name==='emotion')this.emotion(value||null);
   else if(this.#player)this.#look(this.#player);
  }

  // A URL, a File or the bytes of a .dka file.
  get src(){return this.#source}
  set src(source){this.#source=source||null;if(this.#source&&this.isConnected)this.#show()}
  // The player, once there is an avatar. Rejects if it cannot be shown.
  get ready(){return this.#wait.promise}
  get speaking(){return !!this.#player?.speaking}
  get motion(){return this.#player?.motion||null}
  get depthOfField(){const v=this.getAttribute('depth-of-field');return v===null||v==='false'?0:v===''||v==='true'?true:+v||0}
  set depthOfField(v){v?this.setAttribute('depth-of-field',v===true?'':v):this.removeAttribute('depth-of-field')}
  get followPointer(){const v=this.getAttribute('follow-pointer');return v!==null&&v!=='false'}
  set followPointer(on){this.toggleAttribute('follow-pointer',Boolean(on))}

  // Both resolve true when it has been heard to the end, false if it was stopped.
  speak(sound,text){return this.#talk(p=>p.speak(sound,text))}
  playMotion(motion,options){return this.#talk(p=>p.playMotion(motion,options))}
  stop(){this.#talks++;this.#player?.stop()}
  emotion(name,strength){
   if(name&&!known(name))throw Error('모르는 표정입니다: '+name);
   this.#keep('emotion',name,strength);
  }
  pose(to){this.#keep('pose',{...this.#kept.pose?.[0],...to})}
  look(...to){this.#keep('look',...to)}
  face(values){this.#keep('face',{...this.#kept.face?.[0],...values})}

  #keep(order,...values){this.#kept[order]=values;this.#player?.[order](...values)}
  #talk(act){
   const turn=this.#talks;
   return this.#player?act(this.#player):this.ready.then(p=>turn===this.#talks?act(p):false);
  }
  #look(player){player.depthOfField=this.depthOfField;player.followPointer=this.followPointer}
  #renew(){
   const wait=this.#wait={};
   wait.promise=new Promise((done,fail)=>{wait.done=done;wait.fail=fail});
   wait.promise.catch(()=>{});
  }
  async #show(){
   const turn=++this.#loads,source=this.#source,late=()=>turn!==this.#loads;
   const onProgress=v=>{if(!late())this.#note.textContent=v<1?`불러오는 중 ${Math.round(v*100)}%`:''};
   onProgress(0);
   try{
    // The first avatar makes the player, those after it are shown by the same one.
    await this.#making?.catch(()=>{});
    if(late())return;
    if(this.#player)await this.#player.load(source,{onProgress});
    else{
     const made=await (this.#making=createAvatar(this.#stage,source,{three,onProgress}));
     if(!this.isConnected)return made.dispose();
     this.#player=made;
     this.#look(made);
     for(const [order,values] of Object.entries(this.#kept))made[order](...values);
    }
    if(late())return;
    this.#note.textContent='';
    this.#wait.done(this.#player);
    this.dispatchEvent(new Event('load'));
   }catch(error){
    if(late())return;
    const note=this.#note.textContent=typeof source==='string'&&globalThis.location?.protocol==='file:'?
     '이 페이지는 웹 서버에서 열어야 합니다.\n더블클릭으로 열면 브라우저가 아바타 파일을 읽지 못합니다.':error.message;
    this.#wait.fail(error);
    // Over the avatar that is still there it only stays for a while.
    if(this.#player)setTimeout(()=>{if(this.#note.textContent===note)this.#note.textContent=''},5000);
    else this.#renew();
    this.dispatchEvent(new ErrorEvent('error',{error,message:error.message}));
   }
  }
 });
}

return {createAvatar:module10.createAvatar,createPlayer:module10.createPlayer,MOODS:module10.MOODS,ENGINE_VERSION:module10.ENGINE_VERSION,defineAvatar};
})();
export const {createAvatar,createPlayer,defineAvatar,MOODS,ENGINE_VERSION}=module11;
