'use strict';
const SB='https://edrmkiqrxwzypqyjwulz.supabase.co',KEY='sb_publishable_vc6fogeRzTHfh3h5xpewLw_rAjbFHRW';
const FREE_UNTIL='2027-04-30';
const LS={get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
let DB=LS.get('zad_db',{items:{},last:null,owner:null});
let AU=LS.get('zad_auth',null);
const saveDB=()=>LS.set('zad_db',DB),saveAU=()=>LS.set('zad_auth',AU);
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const pd=s=>{const[a,b,c]=s.split('-').map(Number);return new Date(a,b-1,c)};
const today=()=>ymd(new Date());
const addDays=(s,n)=>{const d=pd(s);d.setDate(d.getDate()+n);return ymd(d)};
const nowISO=()=>new Date().toISOString();
let onChange=()=>{};
function list(kind){return Object.values(DB.items).filter(i=>i.kind===kind&&!i.deleted)}
function get(id){const i=DB.items[id];return i&&!i.deleted?i:null}
function add(kind,data,id){id=id||uid();DB.items[id]={id,kind,data,deleted:false,updated_at:nowISO(),dirty:true};saveDB();touched();return id}
function upd(id,patch){const i=DB.items[id];if(!i)return;i.data=Object.assign({},i.data,patch);i.updated_at=nowISO();i.dirty=true;saveDB();touched()}
function del(id){const i=DB.items[id];if(!i)return;i.deleted=true;i.updated_at=nowISO();i.dirty=true;saveDB();touched()}
let tT=null;function touched(){clearTimeout(tT);tT=setTimeout(()=>{sync();rescheduleAll()},1500)}
const PREF_DEF={theme:'auto',method:'jordan',asr:1,city:'amman',lat:31.95,lng:35.91,cityName:'عمّان',pr:{fajr:1,dhuhr:1,asr:1,maghrib:1,isha:1},before:10,home:['prayer','tasks','quran','study','goals','groups'],hide:[],tawjihi:false,examDate:'',cats:[]};
function pref(){const i=DB.items.pref,p=Object.assign({},PREF_DEF,i&&!i.deleted?i.data:{});p.home=p.home.filter(k=>k!=='progress');return p}
function setPref(p){if(DB.items.pref)upd('pref',p);else add('pref',p,'pref')}
/* ---------- auth / api ---------- */
async function raw(path,o={}){const r=await fetch(SB+path,{method:o.method||'GET',headers:Object.assign({apikey:KEY,'Content-Type':'application/json'},o.headers||{}),body:o.body?JSON.stringify(o.body):undefined});let j=null;const t=await r.text();try{j=t?JSON.parse(t):null}catch(e){}return{ok:r.ok,status:r.status,json:j}}
async function ensureToken(){if(!AU)throw new Error('AUTH');if(AU.exp-Date.now()>60000)return;const r=await raw('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:AU.refresh}});if(!r.ok){if(r.status===400||r.status===401){AU=null;saveAU()}throw new Error('AUTH')}setSession(r.json)}
function setSession(j){AU={id:j.user.id,email:j.user.email,name:(j.user.user_metadata&&j.user.user_metadata.name)||(AU&&AU.name)||'',token:j.access_token,refresh:j.refresh_token,exp:Date.now()+(j.expires_in||3600)*1000};saveAU()}
async function api(path,o={}){await ensureToken();const h=Object.assign({Authorization:'Bearer '+AU.token},o.headers||{});const r=await raw(path,Object.assign({},o,{headers:h}));if(!r.ok){const m=(r.json&&(r.json.message||r.json.msg||r.json.error_description))||('HTTP '+r.status);const e=new Error(m);e.status=r.status;throw e}return r.json}
async function login(email,password){const r=await raw('/auth/v1/token?grant_type=password',{method:'POST',body:{email:email.trim().toLowerCase(),password}});if(!r.ok)throw new Error('BAD_LOGIN');if(DB.owner&&DB.owner!==r.json.user.id){DB.items={};DB.last=null}DB.owner=r.json.user.id;saveDB();setSession(r.json);try{const p=await api('/rest/v1/profiles?select=name&id=eq.'+AU.id);if(p&&p[0]){AU.name=p[0].name;saveAU()}}catch(e){}sync()}
async function signup(name,email,password){const r=await raw('/functions/v1/signup',{method:'POST',body:{name,email,password},headers:{Authorization:'Bearer '+KEY}});if(!r.ok)throw new Error((r.json&&r.json.error)||'failed');await login(email,password)}
async function logout(){if(AU){try{await sync()}catch(e){}const dirty=Object.values(DB.items).some(i=>i.dirty);if(dirty&&!confirm('توجد بيانات لم تتم مزامنتها وستُفقد عند الخروج. هل تريد الخروج؟'))return false}AU=null;saveAU();DB={items:{},last:null,owner:null};saveDB();return true}
async function deleteAccount(){await api('/rest/v1/rpc/zad_delete_me',{method:'POST',body:{}});AU=null;saveAU();DB={items:{},last:null,owner:null};saveDB()}
/* ---------- sync ---------- */
let syncing=false,syncState={at:null,err:null};
async function sync(){if(!AU||syncing||!navigator.onLine)return;syncing=true;try{
  const dirty=Object.values(DB.items).filter(i=>i.dirty);
  for(let k=0;k<dirty.length;k+=200){const ch=dirty.slice(k,k+200);
    await api('/rest/v1/user_items?on_conflict=user_id,id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:ch.map(i=>({user_id:AU.id,id:i.id,kind:i.kind,data:i.data,deleted:!!i.deleted,updated_at:i.updated_at}))});
    ch.forEach(i=>{const c=DB.items[i.id];if(c&&c.updated_at===i.updated_at)c.dirty=false})}
  let guard=0;while(guard++<20){
    const q='/rest/v1/user_items?select=id,kind,data,deleted,updated_at,server_ts&order=server_ts.asc&limit=1000'+(DB.last?'&server_ts=gt.'+encodeURIComponent(DB.last):'');
    const rows=await api(q);if(!rows.length)break;
    for(const r of rows){const l=DB.items[r.id];if(!l||(!l.dirty&&l.updated_at<r.updated_at)||(!l.dirty&&!l)){DB.items[r.id]={id:r.id,kind:r.kind,data:r.data,deleted:r.deleted,updated_at:r.updated_at,dirty:false}}DB.last=r.server_ts}
    if(rows.length<1000)break}
  saveDB();syncState={at:Date.now(),err:null};onChange()
}catch(e){syncState={at:syncState.at,err:e.message}}finally{syncing=false}}
/* ---------- prayer times (standard solar algorithm) ---------- */
const D2R=Math.PI/180,sin=d=>Math.sin(d*D2R),cos=d=>Math.cos(d*D2R),tan=d=>Math.tan(d*D2R),asin=x=>Math.asin(x)/D2R,acos=x=>Math.acos(x)/D2R,atan2=(y,x)=>Math.atan2(y,x)/D2R,acot=x=>Math.atan(1/x)/D2R;
const fixA=a=>{a=a-360*Math.floor(a/360);return a},fixH=a=>{a=a-24*Math.floor(a/24);return a};
const METHODS={jordan:{n:'وزارة الأوقاف الأردنية',f:18,i:18},mwl:{n:'رابطة العالم الإسلامي',f:18,i:17},makkah:{n:'أم القرى (مكة)',f:18.5,i:'90'},egypt:{n:'الهيئة المصرية العامة للمساحة',f:19.5,i:17.5},karachi:{n:'جامعة العلوم الإسلامية - كراتشي',f:18,i:18},isna:{n:'أمريكا الشمالية (ISNA)',f:15,i:15}};
function julian(y,m,d){if(m<=2){y-=1;m+=12}const A=Math.floor(y/100),B=2-A+Math.floor(A/4);return Math.floor(365.25*(y+4716))+Math.floor(30.6001*(m+1))+d+B-1524.5}
function sunPos(jd){const D=jd-2451545,g=fixA(357.529+0.98560028*D),q=fixA(280.459+0.98564736*D),L=fixA(q+1.915*sin(g)+0.020*sin(2*g)),e=23.439-0.00000036*D,RA=fixH(atan2(cos(e)*sin(L),cos(L))/15);return{decl:asin(sin(e)*sin(L)),eq:q/15-RA}}
function prayerTimes(date,lat,lng,method,asrF){const m=METHODS[method]||METHODS.jordan,tz=-date.getTimezoneOffset()/60,jd=julian(date.getFullYear(),date.getMonth()+1,date.getDate())-lng/360;
  const mid=t=>fixH(12-sunPos(jd+t).eq);
  const ang=(a,t,ccw)=>{const dc=sunPos(jd+t).decl,x=(-sin(a)-sin(dc)*sin(lat))/(cos(dc)*cos(lat));if(x<-1||x>1)return NaN;const v=acos(x)/15;return mid(t)+(ccw?-v:v)};
  const asr=t=>{const dc=sunPos(jd+t).decl;return ang(-acot(asrF+tan(Math.abs(lat-dc))),t,false)};
  let T={fajr:5,sunrise:6,dhuhr:12,asr:13,maghrib:18,isha:18};
  for(let k=0;k<2;k++){const t=x=>T[x]/24;T={fajr:ang(m.f,t('fajr'),true),sunrise:ang(0.833,t('sunrise'),true),dhuhr:mid(t('dhuhr')),asr:asr(t('asr')),maghrib:ang(0.833,t('maghrib'),false),isha:m.i==='90'?0:ang(m.i,t('isha'),false)};if(m.i==='90')T.isha=T.maghrib+1.5}
  const out={},base=new Date(date.getFullYear(),date.getMonth(),date.getDate()).getTime();
  for(const k in T){let h=T[k]+tz-lng/15;if(k==='dhuhr')h+=1/60;out[k]=isNaN(h)?null:new Date(base+Math.round(fixH(h)*3600000))}
  return out}
const PN={fajr:'الفجر',sunrise:'الشروق',dhuhr:'الظهر',asr:'العصر',maghrib:'المغرب',isha:'العشاء'};
const hm=d=>d?pad(d.getHours())+':'+pad(d.getMinutes()):'--:--';
function nextPrayer(p){const now=new Date();const mk=(dt)=>prayerTimes(dt,p.lat,p.lng,p.method,+p.asr);let a=mk(now);for(const k of['fajr','dhuhr','asr','maghrib','isha'])if(a[k]&&a[k]>now)return{k,t:a[k]};const t2=new Date(now.getTime()+86400000);a=mk(t2);return{k:'fajr',t:a.fajr}}
/* ---------- notifications ---------- */
const LN=(()=>{try{const C=window.Capacitor;if(!C||!C.isNativePlatform||!C.isNativePlatform())return null;return C.Plugins&&C.Plugins.LocalNotifications||C.registerPlugin('LocalNotifications')}catch(e){return null}})();
const nid=s=>{let h=7;for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))|0;return Math.abs(h)%2000000000+1};
async function askNotif(){if(!LN)return false;try{const r=await LN.requestPermissions();return r.display==='granted'}catch(e){return false}}
let rsT=null;function rescheduleAll(){clearTimeout(rsT);rsT=setTimeout(doReschedule,800)}
async function doReschedule(){if(!LN)return;try{
  const perm=await LN.checkPermissions();if(perm.display!=='granted')return;
  const pend=await LN.getPending();if(pend.notifications&&pend.notifications.length)await LN.cancel({notifications:pend.notifications.map(n=>({id:n.id}))});
  const now=Date.now(),P=pref(),N=[];
  for(let d=0;d<7;d++){const dt=new Date(now+d*86400000),pt=prayerTimes(dt,P.lat,P.lng,P.method,+P.asr);
    for(const k of['fajr','dhuhr','asr','maghrib','isha']){if(!P.pr[k]||!pt[k])continue;
      if(P.before>0){const b=new Date(pt[k].getTime()-P.before*60000);if(b.getTime()>now)N.push({id:nid('pb'+ymd(dt)+k),title:'اقتربت صلاة '+PN[k],body:'بعد '+P.before+' دقيقة ('+hm(pt[k])+')',schedule:{at:b,allowWhileIdle:true}})}
      if(pt[k].getTime()>now)N.push({id:nid('p'+ymd(dt)+k),title:'حان وقت صلاة '+PN[k],body:hm(pt[k]),schedule:{at:pt[k],allowWhileIdle:true}})}}
  const at=(date,time)=>{const[a,b,c]=date.split('-').map(Number),[h,m]=(time||'08:00').split(':').map(Number);return new Date(a,b-1,c,h,m)};
  const rem=(id,title,date,time,mins,label)=>{if(!date||mins===''||mins==null)return;let w=new Date(at(date,time).getTime()-(+mins)*60000);if(w.getTime()>now&&w.getTime()<now+60*86400000)N.push({id:nid(id),title:label,body:title,schedule:{at:w,allowWhileIdle:true}})};
  list('task').forEach(t=>{if(!t.data.done)rem('t'+t.id,t.data.title,t.data.date,t.data.time,t.data.remind,'تذكير بمهمة')});
  list('quran').forEach(q=>{if(q.data.status==='todo')rem('q'+q.id,(q.data.type==='review'?'مراجعة ':'حفظ ')+surahName(q.data),q.data.date,q.data.time,0,'جلسة حفظ')});
  list('study').forEach(s=>{if(!s.data.done)rem('s'+s.id,s.data.title,s.data.date,s.data.time,s.data.kind==='exam'?'1440':'0',s.data.kind==='exam'?'امتحان غداً':'موعد دراسة')});
  N.sort((a,b)=>a.schedule.at-b.schedule.at);await LN.schedule({notifications:N.slice(0,450)})
}catch(e){console.warn('notif',e)}}
const SURAH=['الفاتحة','البقرة','آل عمران','النساء','المائدة','الأنعام','الأعراف','الأنفال','التوبة','يونس','هود','يوسف','الرعد','إبراهيم','الحجر','النحل','الإسراء','الكهف','مريم','طه','الأنبياء','الحج','المؤمنون','النور','الفرقان','الشعراء','النمل','القصص','العنكبوت','الروم','لقمان','السجدة','الأحزاب','سبأ','فاطر','يس','الصافات','ص','الزمر','غافر','فصلت','الشورى','الزخرف','الدخان','الجاثية','الأحقاف','محمد','الفتح','الحجرات','ق','الذاريات','الطور','النجم','القمر','الرحمن','الواقعة','الحديد','المجادلة','الحشر','الممتحنة','الصف','الجمعة','المنافقون','التغابن','الطلاق','التحريم','الملك','القلم','الحاقة','المعارج','نوح','الجن','المزمل','المدثر','القيامة','الإنسان','المرسلات','النبأ','النازعات','عبس','التكوير','الانفطار','المطففين','الانشقاق','البروج','الطارق','الأعلى','الغاشية','الفجر','البلد','الشمس','الليل','الضحى','الشرح','التين','العلق','القدر','البينة','الزلزلة','العاديات','القارعة','التكاثر','العصر','الهمزة','الفيل','قريش','الماعون','الكوثر','الكافرون','النصر','المسد','الإخلاص','الفلق','الناس'];
const AYAH=[7,286,200,176,120,165,206,75,129,109,123,111,43,52,99,128,111,110,98,135,112,78,118,64,77,227,93,88,69,60,34,30,73,54,45,83,182,88,75,85,54,53,89,59,37,35,38,29,18,45,60,49,62,55,78,96,29,22,24,13,14,11,11,18,12,12,30,52,52,44,28,28,20,56,40,31,50,40,46,42,29,19,36,25,22,17,19,26,30,20,15,21,11,8,8,19,5,8,8,11,11,8,3,9,5,4,7,3,6,3,5,4,5,6];
const surahName=q=>'سورة '+SURAH[(q.surah||1)-1]+' ('+q.from+'–'+q.to+')';
const CITIES=[['amman','عمّان',31.95,35.91],['irbid','إربد',32.55,35.85],['zarqa','الزرقاء',32.07,36.09],['aqaba','العقبة',29.53,35.0],['salt','السلط',32.04,35.73],['madaba','مادبا',31.72,35.79],['karak','الكرك',31.18,35.7],['jerash','جرش',32.27,35.9],['ajloun','عجلون',32.33,35.75],['mafraq','المفرق',32.34,36.2],['maan','معان',30.19,35.73],['quds','القدس',31.77,35.21],['makkah','مكة المكرمة',21.42,39.83],['madinah','المدينة المنورة',24.47,39.61],['riyadh','الرياض',24.71,46.68],['dubai','دبي',25.2,55.27],['cairo','القاهرة',30.04,31.24],['damascus','دمشق',33.51,36.29],['beirut','بيروت',33.89,35.5],['baghdad','بغداد',33.31,44.37],['istanbul','إسطنبول',41.01,28.98]];
