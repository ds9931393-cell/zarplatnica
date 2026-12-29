const $ = id => document.getElementById(id);
const money = n => new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(Number(n)||0)+' ₽';
const iso = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const parseDate = s => {const [y,m,d]=String(s||'').split('-').map(Number);return new Date(y,m-1,d)};
const addDays = (s,n) => {const d=parseDate(s);d.setDate(d.getDate()+n);return iso(d)};
const startOfWeek = d => {const x=new Date(d);x.setDate(x.getDate()-((x.getDay()+6)%7));return x};

const STORAGE_KEY='zarplatnica.v2';

// Версия приложения и адрес резервной сборки.
const APP_VERSION='1.0.0';
const ROLLBACK_URL='';

const freshState={settings:{workDays:2,restDays:2,cycleStart:'',taxRate:6,theme:'light',payoutMode:'weekday',payoutWeekday:4,payoutMonthDay:'last',periodMode:'previous_week',vacationStart:'',vacationEntitlement:90},categories:[],days:{},payments:[],vacations:[]};
let state=JSON.parse(localStorage.getItem(STORAGE_KEY)||'null')||JSON.parse(JSON.stringify(freshState));
state.settings={...freshState.settings,...(state.settings||{})};state.categories=state.categories||[];state.days=state.days||{};state.payments=state.payments||[];state.vacations=state.vacations||[];
let shown=new Date();shown.setDate(1);let selected=iso(new Date());let editingCategory=null,editingPayment=null;

function save(){localStorage.setItem(STORAGE_KEY,JSON.stringify(state));render();}
function dateLabel(s){return parseDate(s).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'});}
function getDay(s){return state.days[s]||{work:false,extra:false,planned:false,absence:false,vacationPay:0,earnings:{},note:''};}
function dayTotal(s){const d=getDay(s);return Object.values(d.earnings||{}).reduce((a,v)=>a+(v.checked?Number(v.amount||0):0),0)+Number(d.vacationPay||0);}
function isScheduled(s){const c=state.settings;if(!c.cycleStart)return false;const diff=Math.round((parseDate(s)-parseDate(c.cycleStart))/86400000),cycle=Number(c.workDays)+Number(c.restDays);return diff>=0&&((diff%cycle)+cycle)%cycle<Number(c.workDays);}
function isVacationDate(s){return state.vacations.some(v=>s>=v.start&&s<=v.end);}
function accruedDayTotal(s){const d=getDay(s);if(s>iso(new Date())||d.planned||d.absence)return 0;if(isVacationDate(s))return Number(d.vacationPay||0);return dayTotal(s);}
function actualWorked(s){if(s>iso(new Date()))return false;const d=getDay(s),hasEarning=Object.values(d.earnings||{}).some(v=>v?.checked);return !d.planned&&!d.absence&&!isVacationDate(s)&&(!!d.work||!!d.extra||(isScheduled(s)&&hasEarning));}
function payoutPeriod(date){const mode=state.settings.periodMode||'previous_week';const dayBefore=addDays(date,-1);if(mode==='previous_week'){const monday=startOfWeek(parseDate(date));monday.setDate(monday.getDate()-7);return {start:iso(monday),end:addDays(iso(monday),6)};}if(mode==='last_14_days')return {start:addDays(date,-14),end:dayBefore};if(mode==='previous_month'){const d=parseDate(date);const first=new Date(d.getFullYear(),d.getMonth()-1,1);const last=new Date(d.getFullYear(),d.getMonth(),0);return {start:iso(first),end:iso(last)};}return {start:addDays(date,-7),end:dayBefore};}
function periodAccrued(start,end){if(!start||!end)return 0;let total=0;const today=iso(new Date());for(let s=start;s<=end;s=addDays(s,1)){const d=getDay(s);if(s<=today)total+=accruedDayTotal(s);}return total;}
function expectedPayoutDate(fromDate=iso(new Date())){const mode=state.settings.payoutMode||'weekday';const base=parseDate(fromDate);if(mode==='weekday'){const target=Number(state.settings.payoutWeekday??4),delta=(target-base.getDay()+7)%7;return addDays(fromDate,delta);}const rule=state.settings.payoutMonthDay||'last';let y=base.getFullYear(),m=base.getMonth();let candidate=monthDate(y,m,rule);if(candidate<fromDate){m++;if(m>11){m=0;y++;}candidate=monthDate(y,m,rule);}return candidate;}
function monthDate(y,m,rule){const last=new Date(y,m+1,0).getDate();return iso(new Date(y,m,rule==='last'?last:Math.min(Number(rule)||1,last)));}
function isPayoutDate(s){return state.payments.some(p=>p.date===s);}
function isPayoutRuleDate(s){const d=parseDate(s);if((state.settings.payoutMode||'weekday')==='weekday')return d.getDay()===Number(state.settings.payoutWeekday??4);return s===monthDate(d.getFullYear(),d.getMonth(),state.settings.payoutMonthDay||'last');}
function isExpectedPayoutDate(s){return s>=iso(new Date())&&isPayoutRuleDate(s)&&!isPayoutDate(s);}
function escapeHtml(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}

function renderCalendar(){
 $('monthTitle').textContent=shown.toLocaleDateString('ru-RU',{month:'long',year:'numeric'});$('monthSubtitle').textContent='Нажми на день, чтобы отметить заработок';
 const first=new Date(shown.getFullYear(),shown.getMonth(),1),offset=(first.getDay()+6)%7,count=new Date(shown.getFullYear(),shown.getMonth()+1,0).getDate(),grid=$('calendar');grid.innerHTML='';
 for(let i=0;i<offset;i++){const e=document.createElement('div');e.className='cal-cell empty';grid.append(e);}
 for(let n=1;n<=count;n++){const key=iso(new Date(shown.getFullYear(),shown.getMonth(),n)),rec=getDay(key),total=dayTotal(key),cell=document.createElement('button');cell.className='cal-cell'+(key===selected?' selected':'')+(key===iso(new Date())?' today':'');const marks=[];
  if(rec.absence)marks.push('<i class="dot absence"></i>');else if(rec.planned)marks.push('<i class="dot planned"></i>');else if(rec.work||isScheduled(key))marks.push('<i class="dot work"></i>');
  if(rec.extra)marks.push('<i class="dot extra"></i>');if(rec.vacationPay>0)marks.push('<i class="dot vacation"></i>');if(isPayoutDate(key))marks.push('<i class="dot paid"></i>');else if(isExpectedPayoutDate(key))marks.push('<i class="dot expected"></i>');
  cell.innerHTML=`<span class="day-num">${n}</span><span class="cell-marks">${marks.join('')}</span><span class="cell-total">${total?money(total):''}</span>`;cell.addEventListener('click',()=>{selected=key;renderCalendar();renderDay();});grid.append(cell);
 }
}
function renderDay(){const d=getDay(selected),total=dayTotal(selected);$('selectedDate').textContent=dateLabel(selected);const rows=state.categories.filter(c=>d.earnings?.[c.id]?.checked).map(c=>`<div class="row"><span>${escapeHtml(c.name)}${c.active?'':' <small class=\"muted\">(архив)</small>'}</span><strong class="amount">${money(d.earnings[c.id].amount)}</strong></div>`).join('');const extra=d.vacationPay?`<div class="row"><span>Отпускные</span><strong class="amount">${money(d.vacationPay)}</strong></div>`:'';const status=d.absence?'Неявка':d.planned?'Запланированная смена':d.work?'Отработанная смена':d.extra?'Подработка':isScheduled(selected)?'По графику':'Нет отметки о смене';const payment=state.payments.find(p=>p.date===selected);let payoutInfo='';if(payment){payoutInfo=`<div class="payout-preview"><div class="row"><span>Выплата внесена</span><strong>${money(payment.gross)}</strong></div>${payment.periodStart?`<div class="muted">Расчётный период: ${dateLabel(payment.periodStart)} – ${dateLabel(payment.periodEnd||addDays(payment.periodStart,6))}</div>`:''}</div>`;}else if(isExpectedPayoutDate(selected)){const period=payoutPeriod(selected),expected=periodAccrued(period.start,period.end);payoutInfo=`<div class="payout-preview"><div class="row"><span>Ожидаемая выплата</span><strong>${money(expected)}</strong></div><div class="muted">Начисления до налога · период: ${dateLabel(period.start)} – ${dateLabel(period.end)}</div></div>`;}$('dayDetails').innerHTML=`<div class="row"><span>${status}</span><strong>${total?money(total):'—'}</strong></div>${rows||extra?`<div class="stack">${rows}${extra}</div>`:''}${payoutInfo}${d.note?`<p class="muted" style="margin-top:10px">${escapeHtml(d.note)}</p>`:''}`;}
function openDay(){const d=getDay(selected);$('dialogDate').textContent=dateLabel(selected);$('isWork').checked=!!d.work;$('isExtra').checked=!!d.extra;$('isPlanned').checked=!!d.planned;$('isAbsence').checked=!!d.absence;$('vacationPay').value=d.vacationPay||'';$('dayNote').value=d.note||'';const planned=d.planned;
 $('earningChecks').innerHTML=state.categories.map(c=>{const old=d.earnings?.[c.id];if(!c.active)return old?.checked?`<div class="earning-option archived-option"><label><input type="checkbox" checked disabled><span>${escapeHtml(c.name)} <small class="muted">(архив, сохранено)</small></span></label><small>${money(old.amount)}</small></div>`:'';return `<div class="earning-option"><label><input type="checkbox" data-earning="${c.id}" ${old?.checked?'checked':''}><span>${escapeHtml(c.name)}</span></label><small>${money(old?.amount??c.rate)}</small></div>`}).join('')||'<p class="muted">Добавь категории в настройках.</p>';$('dayDialog').showModal();}
function renderSettings(){const c=state.settings;$('workDays').value=c.workDays;$('restDays').value=c.restDays;$('cycleStart').value=c.cycleStart;$('taxRate').value=c.taxRate;$('themeSelect').value=c.theme||'light';$('payoutMode').value=c.payoutMode||'weekday';$('payoutWeekday').value=String(c.payoutWeekday??4);$('payoutMonthDay').value=c.payoutMonthDay||'last';$('periodMode').value=c.periodMode||'previous_week';$('vacationStart').value=c.vacationStart||'';$('vacationEntitlement').value=c.vacationEntitlement||90;syncPayoutSettings();
 $('categoryEditor').innerHTML=state.categories.map(cat=>`<div class="category-row"><div><strong>${escapeHtml(cat.name)}</strong><div class="muted">${money(cat.rate)} · ${cat.active?'активна':'архив'}</div></div><div class="category-actions"><button type="button" data-editcat="${cat.id}">Изменить</button><button type="button" class="danger" data-delcat="${cat.id}">Удалить</button></div></div>`).join('')||'<p class="muted">Категорий пока нет. Добавь первую ниже.</p>';
 document.querySelectorAll('[data-editcat]').forEach(b=>b.onclick=()=>editCategory(b.dataset.editcat));document.querySelectorAll('[data-delcat]').forEach(b=>b.onclick=()=>deleteCategory(b.dataset.delcat));renderVacationList();}
function syncPayoutSettings(){const monthly=$('payoutMode').value==='month';$('weekdayRule').classList.toggle('hidden',monthly);$('monthdayRule').classList.toggle('hidden',!monthly);}
function renderVacationList(){$('vacationList').innerHTML=state.vacations.map((v,i)=>`<div class="row category-row"><span>${dateLabel(v.start)} – ${dateLabel(v.end)}</span><button type="button" class="danger" data-delvac="${i}">Удалить</button></div>`).join('')||'<p class="muted">Фактические отпуска пока не добавлены.</p>';document.querySelectorAll('[data-delvac]').forEach(b=>b.onclick=()=>{const i=Number(b.dataset.delvac);if(confirm('Удалить запись об отпуске?')){state.vacations.splice(i,1);save();renderSettings();}});}
function deleteCategory(id){const c=state.categories.find(x=>x.id===id);if(!c)return;const used=Object.values(state.days).some(d=>d.earnings&&d.earnings[id]);if(used){if(!confirm(`Категория «${c.name}» уже встречается в истории. Переместить её в архив?`))return;c.active=false;}else{if(!confirm(`Удалить категорию «${c.name}»?`))return;state.categories=state.categories.filter(x=>x.id!==id);}save();renderSettings();}
function editCategory(id){const c=state.categories.find(x=>x.id===id);editingCategory=id;$('editCategoryName').value=c.name;$('editCategoryRate').value=c.rate;$('categoryDialog').showModal();}
function renderPayments(){const list=$('paymentsList');list.innerHTML='';if(!state.payments.length){list.innerHTML='<div class="empty-state">Пока нет выплат. Добавь первую запись.</div>';return;}[...state.payments].sort((a,b)=>b.date.localeCompare(a.date)).forEach(p=>{const end=p.periodEnd||addDays(p.periodStart,6),accrued=p.accrued??periodAccrued(p.periodStart,end),card=document.createElement('article');card.className='list-card';card.innerHTML=`<div class="row"><strong>${dateLabel(p.date)}</strong><strong class="amount">${money(p.gross)}</strong></div><p class="muted">Выплата за ${dateLabel(p.periodStart)} – ${dateLabel(end)}</p><div class="row"><span class="muted">Начислено по отметкам</span><strong>${money(accrued)}</strong></div><div class="row"><span class="muted">Фактически получено</span><strong>${money(p.gross)}</strong></div><div class="row" style="margin-top:12px"><span class="muted">${p.tax==null?'Налог не указан':`Налог ${money(p.tax)}`}</span><strong class="positive">${p.tax==null?'На руки —':`На руки ${money(p.gross-p.tax)}`}</strong></div>${p.note?`<p class="muted">Комментарий: ${escapeHtml(p.note)}</p>`:''}<div class="row payment-actions"><button type="button" class="text-btn" data-edit-payment="${escapeHtml(p.id)}">Изменить</button><button type="button" class="text-btn danger" data-delete-payment="${escapeHtml(p.id)}">Удалить выплату</button></div>`;list.append(card);});list.querySelectorAll('[data-edit-payment]').forEach(b=>b.onclick=()=>openPaymentEdit(b.dataset.editPayment));list.querySelectorAll('[data-delete-payment]').forEach(b=>b.onclick=()=>{const id=b.dataset.deletePayment,p=state.payments.find(x=>x.id===id);if(p&&confirm(`Удалить выплату ${money(p.gross)} от ${dateLabel(p.date)}?`)){state.payments=state.payments.filter(x=>x.id!==id);save();}});}
function vacationStats(){const start=state.settings.vacationStart,goal=Math.max(1,Number(state.settings.vacationEntitlement)||90);if(!start)return {progress:0,nextDate:null,ready:false,configured:false};const today=iso(new Date()),through=today>=start?today:addDays(start,-1),leaves=[...state.vacations].sort((a,b)=>a.start.localeCompare(b.start));let bank=0;const milestones=[];for(let s=start;s<=through;s=addDays(s,1)){if(actualWorked(s)){bank++;if(bank%goal===0)milestones.push(s);}for(const v of leaves.filter(x=>x.start===s)){if(bank>=goal){bank-=goal;milestones.shift();}}}let nextDate=milestones[0]||null;if(!nextDate){let projectedBank=bank,s=addDays(through,1);const horizon=parseDate(s);horizon.setFullYear(horizon.getFullYear()+10);const limit=iso(horizon);for(;s<=limit;s=addDays(s,1)){const d=getDay(s),projected=!d.absence&&!isVacationDate(s)&&(d.work||d.extra||d.planned||isScheduled(s));if(projected){projectedBank++;if(projectedBank%goal===0){nextDate=s;break;}}}}return {progress:bank,nextDate,ready:bank>=goal,configured:true};}
function monthStats(){const prefix=iso(shown).slice(0,7),todayKey=iso(new Date()),records=Object.entries(state.days).filter(([k])=>k.startsWith(prefix)),accrued=records.reduce((a,[k])=>a+accruedDayTotal(k),0),monthPayments=state.payments.filter(p=>p.date.startsWith(prefix)),paid=monthPayments.reduce((a,p)=>a+Number(p.gross||0),0),unknown=monthPayments.some(p=>p.tax==null),tax=monthPayments.reduce((a,p)=>a+(p.tax==null?0:Number(p.tax)||0),0),planned=records.reduce((a,[k,d])=>a+(d.planned?dayTotal(k):0),0);let forecast=accrued;const today=new Date(),last=new Date(shown.getFullYear(),shown.getMonth()+1,0).getDate();if(shown.getFullYear()===today.getFullYear()&&shown.getMonth()===today.getMonth()){for(let n=today.getDate()+1;n<=last;n++){const key=iso(new Date(shown.getFullYear(),shown.getMonth(),n)),d=getDay(key);if(d.planned)forecast+=dayTotal(key);}}
 const cats=state.categories.map(c=>({name:c.name,total:records.reduce((a,[k,d])=>a+(!d.planned&&!d.absence&&!isVacationDate(k)&&k<=todayKey&&d.earnings?.[c.id]?.checked?Number(d.earnings[c.id].amount||0):0),0)}));$('summaryTitle').textContent=shown.toLocaleDateString('ru-RU',{month:'long',year:'numeric'});$('statsGrid').innerHTML=[['Начислено',money(accrued)],['Получено',money(paid)],['Налог по выплатам',unknown?'не указан полностью':money(tax)],['После налога',unknown?'—':money(paid-tax)]].map(([l,v])=>`<div class="stat"><small>${l}</small><strong>${v}</strong></div>`).join('');$('forecastTotal').textContent=money(forecast);$('forecastText').textContent=`Фактические отметки и запланированные смены. Отдельно запланировано: ${money(planned)}.`;$('plannedTotal').textContent=money(planned);$('categoryTotals').innerHTML=cats.map(c=>`<div class="row"><span>${escapeHtml(c.name)}</span><strong>${money(c.total)}</strong></div>`).join('')||'<p class="muted">Нет категорий.</p>';const vs=vacationStats();$('vacationProgress').textContent=vs.configured?`${vs.progress} / ${Number(state.settings.vacationEntitlement)||90} смен`:'Укажи начало учёта';$('vacationNext').textContent=vs.nextDate?`Ожидаемая дата права на отпуск: ${dateLabel(vs.nextDate)}`:vs.ready?'Право на отпуск уже накоплено':'Настрой начало учёта смен';$('vacationProgressBar').style.width=Math.min(100,vs.progress/(Number(state.settings.vacationEntitlement)||90)*100)+'%';}
function render(){document.documentElement.dataset.theme=state.settings.theme||'light';const mode=state.settings.payoutMode||'weekday',weekday=['воскресенье','понедельник','вторник','среда','четверг','пятница','суббота'][Number(state.settings.payoutWeekday??4)],monthday=state.settings.payoutMonthDay==='last'?'последний день месяца':`${state.settings.payoutMonthDay}-е число`;const periodLabels={previous_week:'предыдущую календарную неделю (пн–вс)',last_14_days:'последние 14 дней до выплаты',previous_month:'предыдущий календарный месяц'};$('payoutHeading').textContent=mode==='weekday'?`ВЫПЛАТА: ${weekday.toUpperCase()}`:`ВЫПЛАТА: ${monthday.toUpperCase()}`;$('payoutDescription').textContent=`Расчётный период: ${periodLabels[state.settings.periodMode]||periodLabels.previous_week}. День выплаты и период настраиваются отдельно.`;renderCalendar();renderDay();renderPayments();monthStats();}

$('summaryPrev').onclick=()=>{shown.setMonth(shown.getMonth()-1);monthStats();};$('summaryNext').onclick=()=>{shown.setMonth(shown.getMonth()+1);monthStats();};
document.querySelectorAll('.tab').forEach(t=>t.addEventListener('click',()=>{document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x===t));['calendar','payments','summary'].forEach(v=>$(v+'View').classList.toggle('hidden',v!==t.dataset.tab));if(t.dataset.tab==='summary')monthStats();}));
$('prevMonth').onclick=()=>{shown.setMonth(shown.getMonth()-1);render();};$('nextMonth').onclick=()=>{shown.setMonth(shown.getMonth()+1);render();};$('editDayBtn').onclick=openDay;
$('dayForm').addEventListener('submit',e=>{e.preventDefault();const earnings={};state.categories.filter(c=>!c.active).forEach(c=>{const old=getDay(selected).earnings?.[c.id];if(old)earnings[c.id]=old;});document.querySelectorAll('[data-earning]').forEach(ch=>{const id=ch.dataset.earning,c=state.categories.find(x=>x.id===id),old=getDay(selected).earnings?.[id];if(ch.checked&&c)earnings[id]={checked:true,amount:old?.amount??Number(c.rate)};});let planned=$('isPlanned').checked,absence=$('isAbsence').checked;if(planned&&absence){planned=false;}state.days[selected]={work:$('isWork').checked&&!planned&&!absence,extra:$('isExtra').checked&&!planned&&!absence,planned,absence,vacationPay:Math.max(0,Number($('vacationPay').value)||0),earnings,note:$('dayNote').value};$('dayDialog').close();save();});
$('clearDayBtn').onclick=()=>{delete state.days[selected];$('dayDialog').close();save();};
$('settingsBtn').onclick=()=>{renderSettings();$('settingsDialog').showModal();};$('payoutMode').onchange=syncPayoutSettings;
$('addCategoryBtn').onclick=()=>{const name=$('newCategoryName').value.trim(),rate=Number($('newCategoryRate').value);if(!name||!Number.isFinite(rate)||rate<0)return;state.categories.push({id:'c_'+Date.now(),name,rate,active:true,history:[{from:iso(new Date()),rate}]});$('newCategoryName').value='';$('newCategoryRate').value='';save();renderSettings();};
$('settingsForm').addEventListener('submit',e=>{if(e.submitter?.id!=='saveSettingsBtn')return;state.settings={...state.settings,workDays:Number($('workDays').value),restDays:Number($('restDays').value),cycleStart:$('cycleStart').value,taxRate:Number($('taxRate').value),theme:$('themeSelect').value,payoutMode:$('payoutMode').value,payoutWeekday:Number($('payoutWeekday').value),payoutMonthDay:$('payoutMonthDay').value,periodMode:$('periodMode').value,vacationStart:$('vacationStart').value,vacationEntitlement:Number($('vacationEntitlement').value)||90};save();});
$('saveCategoryEdit').onclick=()=>{const c=state.categories.find(x=>x.id===editingCategory);if(!c)return;const rate=Number($('editCategoryRate').value);c.name=$('editCategoryName').value.trim()||c.name;c.rate=rate;c.history=c.history||[];c.history.push({from:iso(new Date()),rate});save();};
$('addVacationBtn').onclick=()=>{const start=$('vacationRecordStart').value,end=$('vacationRecordEnd').value;if(!start||!end||end<start){alert('Укажи корректные даты отпуска.');return;}if(state.vacations.some(v=>start<=v.end&&end>=v.start)){alert('Этот период пересекается с уже добавленным отпуском.');return;}state.vacations.push({start,end});$('vacationRecordStart').value='';$('vacationRecordEnd').value='';save();renderSettings();};

function updateAccruedPreview(){const start=$('periodStart').value,end=$('periodEnd').value;$('paymentAccrued').value=start&&end?periodAccrued(start,end).toFixed(2):'';}
function syncPeriodFromPaymentDate(){const date=$('paymentDate').value;if(!date)return;const p=payoutPeriod(date);$('periodStart').value=p.start;$('periodEnd').value=p.end;updateAccruedPreview();}
function openPaymentEdit(id){const p=state.payments.find(x=>x.id===id);if(!p)return;editingPayment=id;$('paymentDialogTitle').textContent='Изменить выплату';$('paymentDate').value=p.date;$('periodStart').value=p.periodStart;$('periodEnd').value=p.periodEnd||addDays(p.periodStart,6);$('paymentGross').value=p.gross;$('paymentTax').value=p.tax==null?'':p.tax;updateAccruedPreview();updatePaymentPreview();$('paymentDialog').showModal();}
$('addPaymentBtn').onclick=()=>{editingPayment=null;$('paymentDialogTitle').textContent='Новая выплата';const date=expectedPayoutDate();$('paymentDate').value=date;syncPeriodFromPaymentDate();$('paymentGross').value='';$('paymentTax').value='';$('paymentCalc').textContent='На руки: —';$('paymentDialog').showModal();};
$('cancelPaymentBtn').onclick=()=>$('paymentDialog').close();
$('paymentDate').onchange=syncPeriodFromPaymentDate;$('periodStart').onchange=updateAccruedPreview;$('periodEnd').onchange=updateAccruedPreview;
function updatePaymentPreview(){const gross=Number($('paymentGross').value)||0,rate=Number(state.settings.taxRate)||0,tax=$('paymentTax').value===''?gross*rate/100:Number($('paymentTax').value);$('paymentCalc').textContent=`Налог: ${money(tax)} · На руки: ${money(gross-tax)}`;}
$('paymentGross').oninput=updatePaymentPreview;$('paymentTax').oninput=updatePaymentPreview;
$('paymentForm').addEventListener('submit',e=>{e.preventDefault();if(!$('periodStart').value||!$('periodEnd').value||$('periodEnd').value<$('periodStart').value){alert('Проверь даты расчётного периода.');return;}const gross=Number($('paymentGross').value),rate=Number(state.settings.taxRate)||0,tax=$('paymentTax').value===''?gross*rate/100:Number($('paymentTax').value),record={id:editingPayment||'p_'+Date.now(),date:$('paymentDate').value,periodStart:$('periodStart').value,periodEnd:$('periodEnd').value,accrued:periodAccrued($('periodStart').value,$('periodEnd').value),gross,tax};if(editingPayment){const i=state.payments.findIndex(p=>p.id===editingPayment);if(i>=0)state.payments[i]={...state.payments[i],...record};}else state.payments.push(record);editingPayment=null;$('paymentDialog').close();save();});

const BACKUP_FORMAT='zarplatnica-backup';
function downloadJson(data,filename){const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function downloadBackup(reason='manual'){const now=new Date(),stamp=now.toISOString().replace(/[:.]/g,'-'),backup={app:'Зарплатница',format:BACKUP_FORMAT,version:2,createdAt:now.toISOString(),origin:location.origin,reason,data:JSON.parse(JSON.stringify(state))};downloadJson(backup,`zarplatnica_backup_${stamp}.json`);}
function isValidData(d){return d&&typeof d==='object'&&!Array.isArray(d)&&d.settings&&typeof d.settings==='object'&&Array.isArray(d.categories)&&d.days&&typeof d.days==='object'&&!Array.isArray(d.days)&&Array.isArray(d.payments);}
function readBackupData(b){if(b?.app!=='Зарплатница')throw new Error('Это не резервная копия Зарплатницы.');if(b.format===BACKUP_FORMAT&&(b.version===1||b.version===2)&&isValidData(b.data))return b.data;const raw=b.localStorage?.['zarplatnica.v1']||b.localStorage?.['zarplatnica.v2'];if(typeof raw==='string'){const d=JSON.parse(raw);if(isValidData(d))return d;}throw new Error('Файл не похож на резервную копию Зарплатницы или имеет неподдерживаемый формат.');}
$('exportBackupBtn').onclick=()=>downloadBackup('manual');
$('restoreBackupBtn').onclick=()=>$('restoreBackupFile').click();
$('restoreBackupFile').addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;try{const backup=JSON.parse(await file.text()),d=readBackupData(backup),created=backup.createdAt||backup.created,dateText=created?new Date(created).toLocaleString('ru-RU'):'дата неизвестна';if(!confirm(`Восстановить резервную копию от ${dateText}?\n\nТекущие записи, выплаты, категории и настройки будут заменены содержимым копии.`))return;const copy=JSON.parse(JSON.stringify(d));copy.settings={...freshState.settings,...(copy.settings||{})};copy.vacations=copy.vacations||[];for(const key of Object.keys(state))delete state[key];Object.assign(state,copy);save();renderSettings();$('settingsDialog').close();alert('Резервная копия восстановлена.');}catch(err){alert('Не удалось восстановить копию: '+err.message);}finally{e.target.value='';}});

// --------------------
// Система обновлений
// --------------------

let updateRegistration=null;
let updateDismissedVersion=null;
let updateCheckRunning=false;
let latestRemoteVersion=null;

function compareVersions(a,b){
  const aa=String(a).split('.').map(Number);
  const bb=String(b).split('.').map(Number);
  for(let i=0;i<3;i++){
    const x=aa[i]||0,y=bb[i]||0;
    if(x>y)return 1;
    if(x<y)return -1;
  }
  return 0;
}

function showUpdateNotice(version){
  if(!version||updateDismissedVersion===version)return;

  $('updateVersion').textContent=version;
  $('updateNotice').classList.remove('hidden');

  if(ROLLBACK_URL){
    $('rollbackLink').href=ROLLBACK_URL;
    $('updateBackupLinkRow').classList.remove('hidden');
  }else{
    $('updateBackupLinkRow').classList.add('hidden');
  }
}

function hideUpdateNotice(){
  $('updateNotice').classList.add('hidden');
}

function watchServiceWorker(registration){
  if(registration.__zarplatnicaWatching)return;
  registration.__zarplatnicaWatching=true;

  registration.addEventListener('updatefound',()=>{
    const installing=registration.installing;
    if(!installing)return;

    installing.addEventListener('statechange',()=>{
      if(
        installing.state==='installed' &&
        navigator.serviceWorker.controller &&
        registration.waiting &&
        latestRemoteVersion &&
        compareVersions(latestRemoteVersion,APP_VERSION)>0
      ){
        showUpdateNotice(latestRemoteVersion);
      }
    });
  });
}

async function checkForUpdates(){
  if(
    updateCheckRunning ||
    !navigator.onLine ||
    !('serviceWorker' in navigator)
  )return;

  updateCheckRunning=true;

  try{
    const response=await fetch('./version.json?check='+Date.now(),{
      cache:'no-store'
    });

    if(!response.ok)throw new Error('Не удалось проверить версию.');

    const info=await response.json();
    const remoteVersion=String(info.version||'');

    if(!/^\d+\.\d+\.\d+$/.test(remoteVersion))return;

    latestRemoteVersion=remoteVersion;

    if(compareVersions(remoteVersion,APP_VERSION)<=0){
      hideUpdateNotice();
      return;
    }

    const registration=updateRegistration||
      await navigator.serviceWorker.getRegistration();

    if(!registration)return;

    updateRegistration=registration;
    
    if(registration.waiting){
      showUpdateNotice(remoteVersion);
      return;
    }

    await registration.update();

    if(registration.waiting){
      showUpdateNotice(remoteVersion);
    }
  }catch(error){
    // Нет сети или сервер недоступен — приложение продолжает работать.
  }finally{
    updateCheckRunning=false;
  }
}

$('updateBackupBtn').onclick=()=>{
  downloadBackup('before-update');
};

$('dismissUpdateBtn').onclick=()=>{
  updateDismissedVersion=latestRemoteVersion;
  hideUpdateNotice();
};

$('applyUpdateBtn').onclick=async()=>{
  const button=$('applyUpdateBtn');

  button.disabled=true;
  button.textContent='Проверяем…';

  try{
    if(!updateRegistration){
      updateRegistration=await navigator.serviceWorker.getRegistration();
    }

    if(!updateRegistration){
      throw new Error('Регистрация Service Worker не найдена.');
    }

    let waiting=updateRegistration.waiting;

    if(!waiting){
      await updateRegistration.update();

      waiting=updateRegistration.waiting;

      if(!waiting&&updateRegistration.installing){
        const installing=updateRegistration.installing;

        await new Promise(resolve=>{
          const finish=()=>{
            if(
              updateRegistration.waiting||
              installing.state==='installed'||
              installing.state==='redundant'
            ){
              clearTimeout(timeout);
              installing.removeEventListener('statechange',finish);
              resolve();
            }
          };

          const timeout=setTimeout(()=>{
            installing.removeEventListener('statechange',finish);
            resolve();
          },30000);

          installing.addEventListener('statechange',finish);
          finish();
        });

        waiting=updateRegistration.waiting;
      }
    }

    if(!waiting){
      alert('Обновление пока не готово. Попробуй немного позже.');
      return;
    }

    button.textContent='Устанавливаем…';

    navigator.serviceWorker.addEventListener('controllerchange',()=>{
      location.reload();
    },{once:true});

    waiting.postMessage({type:'SKIP_WAITING'});

  }catch(error){
    alert('Не удалось подготовить обновление. Проверь подключение к интернету и попробуй позже.');
  }finally{
    if(button.textContent!=='Устанавливаем…'){
      button.disabled=false;
      button.textContent='Обновить';
    }
  }
};

async function initServiceWorkerUpdates(){
  if(!('serviceWorker' in navigator)||!location.protocol.startsWith('http'))return;

  try{
    updateRegistration=await navigator.serviceWorker.register('./sw.js');
    watchServiceWorker(updateRegistration);

    await checkForUpdates();

    // Периодическая проверка, пока приложение открыто.
    setInterval(checkForUpdates,6*60*60*1000);

    // Проверяем при возвращении приложения на экран.
    document.addEventListener('visibilitychange',()=>{
      if(document.visibilityState==='visible')checkForUpdates();
    });

    // Проверяем после восстановления соединения.
    window.addEventListener('online',checkForUpdates);
  }catch(error){
    // Ошибка регистрации не должна мешать работе приложения.
  }
}

document.documentElement.dataset.theme=state.settings.theme||'light';
$('themeSelect').addEventListener('change',()=>{
  document.documentElement.dataset.theme=$('themeSelect').value;
});

render();
initServiceWorkerUpdates();
