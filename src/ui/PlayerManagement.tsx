import { useEffect, useRef, useState, type FormEvent } from 'react';
import { request, codeOf } from '../account/api';
import { readProgress, type Progress } from '../account/progress';
import { readCoreCollection, CORE_CASE_TABLE } from '../game/cores';
import { COLORS, THEMES, SHOP, REROLL_MAX, RESET_REWARDS } from '../game/meta';
import { PRESTIGE } from '../game/prestige';
import { colorName, shapeName, shopName, themeName, type Lang } from '../i18n';
import './player-management.css';

type Row = { id: string; login: string; revision: number; updated_at: number };
type Detail = { id: string; login: string; revision: number; progress: Progress; worldScore: number|null;
  archiveScore: number|null; testScore: number|null; runs: number; winterRuns: number; freeCases: number; beta: boolean; owner: boolean; betaTitle: boolean };
type Action = { kind: string; item?: string; value?: number|boolean|string };
type Entry = { target_login: string; action: Action; at: number; after_revision: number };
type Option = { id: string; label: string };
const destructive = new Set(['reset','records','quests']);
const winterItems = [
  {id:'medal',ru:'Медаль и титул',en:'Medal and title',field:'winter2026'},
  {id:'skin',ru:'Морозное свечение',en:'Frostglow',field:'winterColor2026'},
  {id:'arena',ru:'Полярная ночь',en:'Polar Night',field:'winterArena2026'},
  {id:'trail',ru:'Зимний след',en:'Winter trail',field:'winterTrail2026'},
] as const;
const tierNames = ['Обычная','Редкая','Эпическая','Легендарная'];
function readDetail(raw: Detail): Detail {
  const progress=readProgress(raw?.progress);
  if(!progress || typeof raw?.id!=='string' || typeof raw?.login!=='string' || !Number.isSafeInteger(raw.revision))
    throw new Error('Invalid player');
  return {...raw,progress};
}

export function PlayerManagement({lang, actorId, onChanged, onClose}:{
  lang:Lang; actorId:string; onChanged:(target:string)=>void; onClose:()=>void;
}) {
  const ru=lang==='ru', t=(r:string,e:string)=>ru?r:e;
  const [query,setQuery]=useState(''), [rows,setRows]=useState<Row[]>([]);
  const [offset,setOffset]=useState(0), [more,setMore]=useState(false), [journal,setJournal]=useState<Entry[]>([]);
  const [target,setTarget]=useState<Detail|null>(null), [kind,setKind]=useState('balance'), [item,setItem]=useState('');
  const [value,setValue]=useState(''), [confirm,setConfirm]=useState(''), [review,setReview]=useState<Action|null>(null);
  const [busy,setBusy]=useState(false), [message,setMessage]=useState(''), [failed,setFailed]=useState(false);
  const [pending,setPending]=useState<{targetId:string;login:string;revision:number;requestId:string;action:Action;confirm?:string}|null>(null);
  const listSeq=useRef(0), detailSeq=useRef(0);
  const labels:Record<string,string>={
    balance:t('Баланс монет','Coin balance'),rerolls:t('Перебросы','Rerolls'),upgrade:t('Улучшения арсенала','Armory upgrades'),
    core:t('Количество копий ядра','Core copies'),equipCore:t('Выбранное ядро','Equipped core'),
    skin:t('Скины','Skins'),arena:t('Арены','Arenas'),prestige:t('Награды перезапуска','Reset collection'),
    resetMedal:t('Медали перезапуска','Reset medals'),winter:t('Зимние награды','Winter rewards'),
    beta:t('Медаль бета-тестера','Beta medal'),betaTitle:t('Титул бета-тестера','Beta title'),
    records:t('Удалить все рекорды','Clear all records'),quests:t('Сбросить личные квесты','Clear personal quests'),
    reset:t('Полное обнуление','Full reset'),
  };
  function error(e:unknown) {
    const code=codeOf(e);
    setFailed(true);
    setMessage(code==='playerChanged'?t('Аккаунт изменился. Обнови данные и повтори.','Account changed. Refresh and retry.'):
      code==='forbidden'?t('Нет доступа или админка выключена.','Access denied or admin panel disabled.'):
      code==='playerMissing'?t('Аккаунт не найден.','Account not found.'):
      code==='rate'?t('Слишком много запросов. Подожди минуту.','Too many requests. Wait a minute.'):
      code==='badAdminAction'?t('Некорректное значение. Проверь параметры.','Invalid value. Check parameters.'):
      t('Не удалось подтвердить действие. Проверь данные и журнал или повтори тот же запрос.','Could not confirm. Check data and journal or retry the same request.'));
  }
  async function loadList(q:string,from:number) {
    const seq=++listSeq.current;
    try {
      const result=await request('profile/admin/players',{userId:actorId,query:q,offset:from});
      if(seq!==listSeq.current)return;
      if(!Array.isArray(result.players)||!Array.isArray(result.journal)) throw new Error('Invalid response');
      setRows(result.players);setMore(result.next===true);setOffset(from);setJournal(result.journal);
    } catch(e) {if(seq===listSeq.current)error(e);}
  }
  useEffect(()=>{void loadList('',0);return()=>{++listSeq.current;++detailSeq.current;};},[actorId]);
  async function choose(id:string) {
    if(busy||pending)return;
    const seq=++detailSeq.current; setBusy(true);setReview(null);setTarget(null);setConfirm('');setMessage('');
    try {
      const result=await request('profile/admin/players/get',{userId:actorId,targetId:id});
      if(seq!==detailSeq.current)return;
      const player=readDetail(result.player);setTarget(player);setKind('balance');setItem('');setValue(String(player.progress.meta.coins));
    } catch(e){if(seq===detailSeq.current)error(e);}
    finally{if(seq===detailSeq.current)setBusy(false);}
  }
  const m=target?.progress.meta, core=readCoreCollection(m?.coreCollection);
  function options(k:string):Option[] {
    if(k==='upgrade')return SHOP.map(x=>({id:x.id,label:shopName(lang,x.id,x.name)}));
    if(k==='core'||k==='equipCore')return CORE_CASE_TABLE.filter(x=>k!=='equipCore'||!!core.copies[x.id]).map(x=>({id:x.id,label:shapeName(lang,x.id,x.id)}));
    if(k==='skin')return COLORS.map(x=>({id:x.id,label:colorName(lang,x.id,x.name)}));
    if(k==='arena')return THEMES.map(x=>({id:x.id,label:themeName(lang,x.id,x.name)}));
    if(k==='prestige')return PRESTIGE.map(x=>({id:x.id,label:x[lang]}));
    if(k==='resetMedal')return RESET_REWARDS.map((x,i)=>({id:x,label:ru?tierNames[i]:x}));
    if(k==='winter')return winterItems.map(x=>({id:x.id,label:x[lang]}));
    return [];
  }
  function defaultValue(k:string,i:string) {
    if(k==='balance')return String(m?.coins??0);
    if(k==='rerolls')return String(m?.rerollStock??0);
    if(k==='upgrade')return String(m?.upgrades[i]??0);
    if(k==='core')return String(core.copies[i]??0);
    if(k==='skin')return m?.unlockedColors.includes(i)?'yes':'no';
    if(k==='arena')return m?.unlockedThemes.includes(i)?'yes':'no';
    if(k==='prestige')return m?.resetOwned?.includes(i)?'2':m?.resetUnlocks?.includes(i)?'1':'0';
    if(k==='resetMedal')return String(m?.resetRewards?.[i as keyof typeof m.resetRewards]??0);
    if(k==='winter'){const field=winterItems.find(x=>x.id===i)?.field;return field&&m?.[field]?'yes':'no';}
    if(k==='beta')return target?.beta?'yes':'no';
    if(k==='betaTitle')return target?.betaTitle?'yes':'no';
    return '';
  }
  function selectKind(k:string){setKind(k);const i=options(k)[0]?.id??'';setItem(i);setValue(defaultValue(k,i));setConfirm('');setReview(null);}
  const currentOptions=options(kind);
  const numeric=['balance','rerolls','upgrade','core','resetMedal'].includes(kind);
  const max=kind==='rerolls'?REROLL_MAX:kind==='upgrade'?SHOP.find(x=>x.id===item)?.max??0:kind==='core'?4:kind==='resetMedal'?1_000_000:Number.MAX_SAFE_INTEGER;
  const min=kind==='core'&&item==='circle'?1:0;
  const valid=!numeric||/^\d+$/.test(value)&&Number.isSafeInteger(Number(value))&&Number(value)>=min&&Number(value)<=max;
  function preview(e:FormEvent) {
    e.preventDefault();if(!target||!valid||busy||pending)return;
    const action:Action={kind};
    if(currentOptions.length)action.item=item;
    if(numeric||kind==='prestige')action.value=Number(value);
    else if(!destructive.has(kind)&&kind!=='equipCore')action.value=value==='equip'?'equip':value==='yes';
    setConfirm('');setReview(action);setMessage('');
  }
  async function apply(retry=false) {
    if(!target||busy)return;
    if(!retry&&(!review||destructive.has(review.kind)&&confirm!==target.login))return;
    const job=retry?pending:{targetId:target.id,login:target.login,revision:target.revision,requestId:crypto.randomUUID(),action:review!,...(destructive.has(review!.kind)?{confirm}: {})};
    if(!job)return;
    setPending(job);setBusy(true);setMessage('');
    try {
      const result=await request('profile/admin/players/edit',{userId:actorId,...job});
      const p=readDetail(result.player);setPending(null);setTarget(p);setReview(null);setConfirm('');setFailed(false);
      setMessage(t('Изменения сохранены.','Changes saved.'));
      setKind('balance');setItem('');setValue(String(p.progress.meta.coins));
      onChanged(p.id);void loadList(query,offset);
    } catch(e) {
      error(e); if(['playerChanged','playerMissing','badAdminAction','confirmPlayer','forbidden','expired','rate'].includes(codeOf(e)))setPending(null);
    } finally {setBusy(false);}
  }
  const actionText=(a:Action)=>[labels[a.kind]??a.kind,a.item,a.value===undefined?undefined:a.value===true?t('выдать','grant'):a.value===false?t('отозвать','revoke'):a.value==='equip'?t('выдать и экипировать','grant & equip'):String(a.value)].filter(x=>x!==undefined).join(' · ');
  return <section className="ps-player-manager" aria-label={t('Управление игроками','Player management')}>
    <header className="ps-admin-menu-head ps-player-heading"><h2>{t('Управление игроками','Player management')}</h2><button type="button" onClick={onClose} disabled={busy}>{t('Назад','Back')}</button></header>
    <p className="ps-admin-menu-help">{t('Доступ только создателю. Изменения действуют на выбранный аккаунт. Рекорды можно удалить, но не подделать.','Creator only. Changes affect the selected account. Records can be cleared, not forged.')}</p>
    <form className="ps-player-search" onSubmit={e=>{e.preventDefault();void loadList(query,0);}}>
      <label>{t('Поиск по нику','Search username')}<input value={query} onChange={e=>setQuery(e.currentTarget.value)} maxLength={40} placeholder={t('Например: nya','e.g. nya')} disabled={busy||!!pending}/></label>
      <button type="submit" disabled={busy||!!pending}>{t('Найти','Search')}</button>
    </form>
    <div className="ps-player-list" aria-label={t('Список аккаунтов','Accounts')}>
      {rows.map(r=><button type="button" className={target?.id===r.id?'selected':''} key={r.id} disabled={busy||!!pending} onClick={()=>void choose(r.id)}>{r.login}</button>)}
      {!rows.length&&<p className="ps-admin-menu-help">{t('Нет аккаунтов','No accounts')}</p>}
    </div>
    <div className="ps-player-pagination"><button type="button" disabled={!offset||busy||!!pending} onClick={()=>void loadList(query,Math.max(0,offset-30))}>‹</button><span>{offset+1}–{offset+rows.length}</span><button type="button" disabled={!more||busy||!!pending} onClick={()=>void loadList(query,offset+30)}>›</button></div>
    {target&&<div className="ps-player-detail">
      <header className="ps-admin-menu-head"><h3>{target.login} {target.owner?' ★':''}</h3><button type="button" disabled={busy||!!pending} onClick={()=>void choose(target.id)}>{t('Обновить','Refresh')}</button></header>
      <div className="ps-player-stats">{[
        [t('Монеты','Coins'),m?.coins??0],[t('Рекорд','Best'),target.progress.best],
        [t('Мировой рейтинг','World'),target.worldScore??'—'],[t('Архив','Archive'),target.archiveScore??'—'],
        [t('Забеги','Runs'),target.runs],[t('Зимние забеги','Winter runs'),target.winterRuns],
        [t('Бесплатные кейсы','Free cases'),target.freeCases],[t('Ядра','Cores'),Object.keys(core.copies).length],
      ].map(([label,n])=><div key={label}><span>{label}</span><strong>{typeof n==='number'?n.toLocaleString(lang):n}</strong></div>)}</div>
      <details className="ps-player-inventory">
        <summary>{t('Вся коллекция и улучшения','Collection and upgrades')}</summary>
        <dl>
          <dt>{t('Ядра (копии)','Cores (copies)')}</dt><dd>{CORE_CASE_TABLE.filter(x=>core.copies[x.id]).map(x=>shapeName(lang,x.id,x.id)+' ×'+core.copies[x.id]+(core.equipped===x.id?' ★':'')).join(', ')}</dd>
          <dt>{t('Улучшения','Upgrades')}</dt><dd>{SHOP.filter(x=>m?.upgrades[x.id]).map(x=>shopName(lang,x.id,x.name)+' '+m?.upgrades[x.id]+'/'+x.max).join(', ')||'—'}</dd>
          <dt>{t('Скины','Skins')}</dt><dd>{COLORS.filter(x=>m?.unlockedColors.includes(x.id)).map(x=>colorName(lang,x.id,x.name)+(m?.colorId===x.id?' ★':'')).join(', ')}</dd>
          <dt>{t('Арены','Arenas')}</dt><dd>{THEMES.filter(x=>m?.unlockedThemes.includes(x.id)).map(x=>themeName(lang,x.id,x.name)+(m?.themeId===x.id?' ★':'')).join(', ')}</dd>
          <dt>{t('Перезапуск (получено / открыто)','Reset (owned / unlocked)')}</dt><dd>{PRESTIGE.filter(x=>m?.resetUnlocks?.includes(x.id)).map(x=>x[lang]+(m?.resetOwned?.includes(x.id)?' ✓':'')).join(', ')||'—'}</dd>
          <dt>{t('Медали','Medals')}</dt><dd>{[...RESET_REWARDS.filter(x=>m?.resetRewards?.[x]).map(x=>(ru?tierNames[RESET_REWARDS.indexOf(x)]:x)+' ×'+m?.resetRewards?.[x]),...(target.beta?[t('Бета-тестер','Beta tester')]:[])].join(', ')||'—'}</dd>
          <dt>{t('Зимнее событие','Winter event')}</dt><dd>{winterItems.filter(x=>m?.[x.field]).map(x=>x[lang]).join(', ')||'—'}</dd>
        </dl>
      </details>
      <form className="ps-player-edit" onSubmit={preview}>
        <label>{t('Действие','Action')}<select value={kind} onChange={e=>selectKind(e.currentTarget.value)} disabled={busy||!!pending}>
          {Object.entries(labels).filter(([k])=>!target.owner||!['beta','betaTitle'].includes(k)).map(([k,label])=><option key={k} value={k}>{label}</option>)}
        </select></label>
        {!!currentOptions.length&&<label>{t('Предмет','Item')}<select value={item} disabled={busy||!!pending} onChange={e=>{const i=e.currentTarget.value;setItem(i);setValue(defaultValue(kind,i));setReview(null);}}>{currentOptions.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label>}
        {numeric&&<label>{t('Новое значение','New value')} ({min}–{max.toLocaleString(lang)})<input type="text" inputMode="numeric" value={value} onChange={e=>{setValue(e.currentTarget.value);setReview(null);}} disabled={busy||!!pending} /></label>}
        {kind==='prestige'&&<label>{t('Статус','Status')}<select value={value} onChange={e=>{setValue(e.currentTarget.value);setReview(null);}} disabled={busy||!!pending}><option value="0">{t('Закрыть','Lock')}</option><option value="1">{t('Открыть доступ','Unlock')}</option><option value="2">{t('Выдать','Grant')}</option>{PRESTIGE.find(x=>x.id===item)?.kind!=='upgrade'&&<option value="3">{t('Выдать и экипировать','Grant and equip')}</option>}</select></label>}
        {['skin','arena','winter','beta','betaTitle'].includes(kind)&&<label>{t('Изменение','Change')}<select value={value} onChange={e=>{setValue(e.currentTarget.value);setReview(null);}} disabled={busy||!!pending}><option value="yes">{t('Выдать','Grant')}</option><option value="no">{t('Отозвать','Revoke')}</option>{['skin','arena','winter'].includes(kind)&&<option value="equip">{t('Выдать и экипировать','Grant and equip')}</option>}</select></label>}
        {destructive.has(kind)&&<p className="ps-player-warning">{kind==='reset'?t('Все покупки, монеты, рекорды, ядра, личные награды и квесты будут удалены без случайной награды за сброс. Логин и пароль сохранятся.','All currency, purchases, scores, cores, awards, and personal quests will be cleared without a reset reward. The login and password remain.'):kind==='records'?t('Удаляются личные и мировые рекорды, не покупки.','Personal and world records are cleared; purchases remain.'):t('Удаляется только личный прогресс заданий. Мировой квест не меняется.','Personal quest progress only. The world quest stays unchanged.')}</p>}
        <button type="submit" disabled={busy||!!pending||!valid||currentOptions.length>0&&!item}>{t('Проверить изменение','Review change')}</button>
      </form>
      {review&&<div className="ps-player-confirm" role="group" aria-label={t('Подтверждение','Confirmation')}>
        <strong>{target.login}: {actionText(review)}</strong>
        <p>{t('Активные забеги этого аккаунта будут отменены для защиты сохранения.','Active runs for this account are cancelled to protect the save.')}</p>
        {destructive.has(review.kind)&&<label>{t('Введи точный ник для подтверждения','Type exact username to confirm')}<input value={confirm} onChange={e=>setConfirm(e.currentTarget.value)} autoComplete="off" disabled={busy||!!pending}/></label>}
        <div><button type="button" disabled={busy||!!pending} onClick={()=>setReview(null)}>{t('Отмена','Cancel')}</button><button type="button" className={destructive.has(review.kind)?'ps-admin-menu-danger':''} disabled={busy||!!pending||destructive.has(review.kind)&&confirm!==target.login} onClick={()=>void apply()}>{t('Применить','Apply')}</button></div>
      </div>}
      {pending&&!busy&&<div className="ps-player-confirm"><button type="button" onClick={()=>void apply(true)}>{t('Повторить тот же запрос','Retry same request')}</button><button type="button" onClick={()=>{setPending(null);setReview(null);void loadList(query,offset);}}>{t('Закрыть и проверить журнал','Dismiss and check log')}</button></div>}
    </div>}
    <p role="status" className="ps-admin-menu-status" data-error={failed||undefined}>{busy?t('Выполняется…','Working…'):message}</p>
    <section className="ps-admin-menu-section"><h3>{t('Журнал управления','Management log')}</h3>{journal.length?<ol className="ps-admin-menu-journal">{journal.map((r,i)=><li key={i}><span><b>{r.target_login}</b> · {actionText(r.action)}</span><time>{new Date(r.at).toLocaleString(lang)}</time></li>)}</ol>:<p className="ps-admin-menu-help">{t('Пока нет действий','No actions yet')}</p>}</section>
  </section>;
}
