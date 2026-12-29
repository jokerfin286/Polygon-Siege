import { useEffect, useRef, useState, type FormEvent } from 'react';
import { request, codeOf } from '../account/api';
import { readProgress, type Progress } from '../account/progress';
import { readCoreCollection, CORE_CASE_TABLE } from '../game/cores';
import { COLORS, THEMES, SHOP, REROLL_MAX, RESET_REWARDS } from '../game/meta';
import { PRESTIGE } from '../game/prestige';
import { colorName, shapeName, shopName, themeName, type Lang } from '../i18n';
import './player-management.css';

type Row = { id: string; login: string; revision: number; updated_at: number; banned: boolean };
type Tab = 'overview'|'economy'|'collection'|'moderation'|'journal';
type Filter = 'all'|'active'|'banned';
type Detail = { id: string; login: string; revision: number; progress: Progress; worldScore: number|null;
  archiveScore: number|null; testScore: number|null; runs: number; winterRuns: number; freeCases: number; beta: boolean; bot: boolean; owner: boolean; betaTitle: boolean; ban: {banned_at:number;reason:string}|null };
type Action = { kind: string; item?: string; value?: number|boolean|string; reason?:string };
type Entry = { target_login: string; action: Action; at: number; after_revision: number };
type Option = { id: string; label: string };
const destructive = new Set(['reset','records','quests','ban','unban','delete','bot']);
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

export function PlayerManagement({lang, actorId, onChanged, onClose, onExit}:{
  lang:Lang; actorId:string; onChanged:(target:string)=>void; onClose:()=>void; onExit:()=>void;
}) {
  const ru=lang==='ru', t=(r:string,e:string)=>ru?r:e;
  const [query,setQuery]=useState(''), [rows,setRows]=useState<Row[]>([]);
  const [tab,setTab]=useState<Tab>('overview'), [filter,setFilter]=useState<Filter>('all');
  const [appliedQuery,setAppliedQuery]=useState(''), [total,setTotal]=useState(0), [banned,setBanned]=useState(0), [matches,setMatches]=useState(0);
  const [listBusy,setListBusy]=useState(false), [reason,setReason]=useState('');
  const [offset,setOffset]=useState(0), [more,setMore]=useState(false), [journal,setJournal]=useState<Entry[]>([]);
  const [target,setTarget]=useState<Detail|null>(null), [kind,setKind]=useState('balance'), [item,setItem]=useState('');
  const [value,setValue]=useState(''), [confirm,setConfirm]=useState(''), [review,setReview]=useState<Action|null>(null);
  const [busy,setBusy]=useState(false), [message,setMessage]=useState(''), [failed,setFailed]=useState(false);
  const [pending,setPending]=useState<{targetId:string;login:string;revision:number;requestId:string;action:Action;confirm?:string}|null>(null);
  const listSeq=useRef(0), detailSeq=useRef(0), confirmBox=useRef<HTMLDivElement>(null), detailBox=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(review)confirmBox.current?.scrollIntoView({block:'nearest',behavior:'smooth'});},[review]);
  const labels:Record<string,string>={
    balance:t('Баланс монет','Coin balance'),rerolls:t('Перебросы','Rerolls'),upgrade:t('Улучшения арсенала','Armory upgrades'),
    core:t('Количество копий ядра','Core copies'),equipCore:t('Выбранное ядро','Equipped core'),
    skin:t('Скины','Skins'),arena:t('Арены','Arenas'),prestige:t('Награды перезапуска','Reset collection'),
    resetMedal:t('Медали перезапуска','Reset medals'),winter:t('Зимние награды','Winter rewards'),
    bot:t('Жетон БОТ','BOT badge'),
    beta:t('Медаль бета-тестера','Beta medal'),betaTitle:t('Титул бета-тестера','Beta title'),
    records:t('Удалить все рекорды','Clear all records'),quests:t('Сбросить личные квесты','Clear personal quests'),
    reset:t('Обнулить прогресс','Reset progress'), ban:t('Заблокировать аккаунт','Ban account'),
    unban:t('Разблокировать аккаунт','Unban account'), delete:t('Удалить аккаунт навсегда','Delete account permanently'),
  };
  function error(e:unknown) {
    const code=codeOf(e);
    setFailed(true);
    setMessage(code==='playerChanged'?t('Аккаунт изменился. Обнови данные и повтори.','Account changed. Refresh and retry.'):
      code==='forbidden'?t('Нет доступа или админка выключена.','Access denied or admin panel disabled.'):
      code==='ownerProtected'?t('Аккаунт создателя защищён от бана и удаления.','The creator account cannot be banned or deleted.'):
      code==='playerMissing'?t('Аккаунт не найден.','Account not found.'):
      code==='confirmPlayer'?t('Ник не совпадает. Повтори подтверждение.','Username does not match. Confirm again.'):
      code==='expired'?t('Сессия истекла. Войди снова.','Session expired. Sign in again.'):
      code==='rate'?t('Слишком много запросов. Подожди минуту.','Too many requests. Wait a minute.'):
      code==='badAdminAction'?t('Некорректное значение. Проверь параметры.','Invalid value. Check parameters.'):
      t('Не удалось подтвердить действие. Проверь данные и журнал или повтори тот же запрос.','Could not confirm. Check data and journal or retry the same request.'));
  }
  async function loadList(q:string,from:number,f:Filter=filter) {
    const seq=++listSeq.current; setListBusy(true);
    try {
      const result=await request('profile/admin/players',{userId:actorId,query:q,offset:from,filter:f});
      if(seq!==listSeq.current)return;
      if(!Array.isArray(result.players)||!Array.isArray(result.journal)) throw new Error('Invalid response');
      setRows(result.players);setMore(result.next===true);setOffset(Number.isSafeInteger(result.offset)&&result.offset>=0?result.offset:from);setJournal(result.journal);
      setAppliedQuery(q);setTotal(result.total);setBanned(result.banned);setMatches(result.matches);
    } catch(e) {if(seq===listSeq.current)error(e);}
    finally{if(seq===listSeq.current)setListBusy(false);}
  }
  useEffect(()=>{void loadList('',0,'all');return()=>{++listSeq.current;++detailSeq.current;};},[actorId]);
  async function choose(id:string,keepTab=false) {
    if(busy||pending)return;
    const seq=++detailSeq.current; setBusy(true);setReview(null);setTarget(null);setConfirm('');setMessage('');setFailed(false);setReason('');if(!keepTab)setTab('overview');
    try {
      const result=await request('profile/admin/players/get',{userId:actorId,targetId:id});
      if(seq!==detailSeq.current)return;
      const player=readDetail(result.player);setTarget(player);
      const nextKind=keepTab&&tab==='collection'?'core':keepTab&&tab==='moderation'?(player.owner?'records':player.ban?'unban':'ban'):'balance';
      setKind(nextKind);setItem(nextKind==='core'?'circle':'');setValue(nextKind==='balance'?String(player.progress.meta.coins):nextKind==='core'?String(readCoreCollection(player.progress.meta.coreCollection).copies.circle):'');
      if(!keepTab&&window.innerWidth<760)requestAnimationFrame(()=>detailBox.current?.scrollIntoView({block:'start',behavior:'smooth'}));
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
    if(k==='bot')return target?.bot?'yes':'no';
    if(k==='beta')return target?.beta?'yes':'no';
    if(k==='betaTitle')return target?.betaTitle?'yes':'no';
    return '';
  }
  function selectKind(k:string){setKind(k);setReason('');const i=options(k)[0]?.id??'';setItem(i);setValue(defaultValue(k,i));setConfirm('');setReview(null);}
  const currentOptions=options(kind);
  const numeric=['balance','rerolls','upgrade','core','resetMedal'].includes(kind);
  const max=kind==='rerolls'?REROLL_MAX:kind==='upgrade'?SHOP.find(x=>x.id===item)?.max??0:kind==='core'?4:kind==='resetMedal'?1_000_000:Number.MAX_SAFE_INTEGER;
  const min=kind==='core'&&item==='circle'?1:0;
  const valid=!numeric||/^\d+$/.test(value)&&Number.isSafeInteger(Number(value))&&Number(value)>=min&&Number(value)<=max;
  function preview(e:FormEvent) {
    e.preventDefault();if(!target||!valid||busy||pending)return;
    const action:Action={kind};
    if(currentOptions.length)action.item=item;
    if(kind==='ban'&&reason.trim())action.reason=reason.trim();
    if(numeric||kind==='prestige')action.value=Number(value);
    else if(kind==='bot')action.value=value==='yes';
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
      if(result.deleted===true&&job.action.kind==='delete'&&result.targetId===job.targetId) {
        setTarget(null);setPending(null);setReview(null);setConfirm('');setFailed(false);
        setMessage(t('Аккаунт '+job.login+' удалён.','Account '+job.login+' deleted.'));onChanged(job.targetId);void loadList(appliedQuery,0,filter);return;
      }
      const p=readDetail(result.player);
      if(p.id!==job.targetId||p.login!==job.login)throw new Error('Unexpected account');
      setPending(null);setTarget(p);setReview(null);setConfirm('');setFailed(false);
      setMessage(job.action.kind==='ban'?t('Аккаунт заблокирован.','Account banned.'):job.action.kind==='unban'?t('Аккаунт разблокирован.','Account unbanned.'):t('Изменения сохранены.','Changes saved.'));
      const nextKind=tab==='moderation'?(p.ban?'unban':'ban'):tab==='collection'?'core':'balance';
      const nextItem=nextKind==='core'?'circle':'';
      setKind(nextKind==='ban'&&p.owner?'records':nextKind);setItem(nextItem);setReason('');
      setValue(nextKind==='balance'?String(p.progress.meta.coins):nextKind==='core'?String(readCoreCollection(p.progress.meta.coreCollection).copies.circle):'');
      onChanged(p.id);void loadList(appliedQuery,offset,filter);
    } catch(e) {
      error(e); if(['playerChanged','playerMissing','badAdminAction','confirmPlayer','forbidden','expired','rate','ownerProtected'].includes(codeOf(e)))setPending(null);
    } finally {setBusy(false);}
  }
  function checkPendingJournal() {
    // Response may have been lost after the server committed. Never infer success
    // or issue a second mutation. Invalidate the stale account snapshot and read the log.
    setPending(null);setReview(null);setConfirm('');setTarget(null);setTab('journal');setReason('');
    setFailed(false);setMessage(t('Результат не подтверждён. Проверь журнал; перед новым изменением заново выбери аккаунт.','Outcome unconfirmed. Check the log; select the account again before another change.'));
    void loadList(appliedQuery,offset,filter);
  }
  const actionText=(a:Action)=>[labels[a.kind]??a.kind,a.item,a.value===undefined?undefined:a.value===true?t('выдать','grant'):a.value===false?t('отозвать','revoke'):a.value==='equip'?t('выдать и экипировать','grant & equip'):String(a.value)].filter(x=>x!==undefined).join(' · ');
  const tabs: {id:Tab; label:string;icon:string}[]=[
    {id:'overview',label:t('Обзор','Overview'),icon:'◈'},{id:'economy',label:t('Экономика','Economy'),icon:'◉'},
    {id:'collection',label:t('Коллекция','Collection'),icon:'◇'},{id:'moderation',label:t('Модерация','Moderation'),icon:'⚑'},
    {id:'journal',label:t('Журнал','Log'),icon:'≡'},
  ];
  function selectTab(next:Tab) {
    setTab(next);setReview(null);setConfirm('');setReason('');
    if(next==='economy')selectKind('balance');
    if(next==='collection')selectKind('core');
    if(next==='moderation')selectKind(target?.owner?'records':target?.ban?'unban':'ban');
  }
  const actionGroups:Record<string,string[]>={economy:['balance','rerolls','upgrade'],collection:['core','equipCore','skin','arena','prestige','resetMedal','winter','beta','betaTitle'],
    moderation:[target?.ban?'unban':'ban','bot','records','quests','reset','delete']};
  const actionNote:Record<string,string>={
    balance:t('Установить точный баланс','Set exact balance'),rerolls:t('От 0 до 5 жетонов','0–5 tokens'),upgrade:t('Установить уровень покупки','Set purchased rank'),
    core:t('Выдать или забрать копии','Grant or revoke copies'),equipCore:t('Выбрать открытое ядро','Select unlocked core'),
    skin:t('Открыть, отозвать, надеть','Grant, revoke, equip'),arena:t('Открыть, отозвать, выбрать','Grant, revoke, select'),
    prestige:t('Коллекция после перезапуска','Reset collection'),resetMedal:t('Количество медалей','Medal count'),
    winter:t('Медаль, титул, визуал','Medal, title, appearance'),beta:t('Выдать или отозвать медаль','Grant or revoke medal'),
    bot:t('Маркировка и политика наград','Label and reward policy'),
    betaTitle:t('Изменить отображаемый титул','Change displayed title'),
    ban:t('Запретить вход, скрыть рекорды','Block sign-in, hide scores'),unban:t('Вернуть доступ и рекорды','Restore access and scores'),
    records:t('Без удаления покупок','Keep purchases'),quests:t('Только личные задания','Personal quests only'),
    reset:t('Сохранить логин и пароль','Keep login and password'),delete:t('Удалить логин и всё связанное','Delete login and data'),
  };
  const warnings:Record<string,string>={
    reset:t('Все монеты, покупки, ядра, личные награды, забеги и квесты будут сброшены без награды за перезапуск. Логин и пароль останутся.','Currency, purchases, cores, awards, runs and personal quests are reset with no reward. Login and password remain.'),
    records:t('Личные и мировые рекорды будут удалены; покупки и коллекция останутся.','Personal and world records are cleared; purchases and collection stay.'),
    quests:t('Личные задания будут сброшены; мировой квест не изменится.','Personal quests reset; the world quest is unchanged.'),
    bot:t('Жетон БОТ применяет ограничение наград до 10% за новые обычные забеги. Сессии и активные забеги завершатся; при отзыве обычная выдача восстановится.','BOT limits new ordinary-run rewards to 10%. Sessions and open runs end; revoking restores normal rewards.'),
    ban:t('Все сессии аккаунта завершатся. Вход и сохранение станут недоступны, рекорды будут скрыты. Прогресс хранится до разбана.','All sessions end. Sign-in and saving are blocked; scores are hidden. Progress stays until unban.'),
    unban:t('Вход будет доступен снова, сохранённые рекорды вернутся в рейтинг.','Sign-in is restored and saved scores return to the leaderboard.'),
    delete:t('Необратимое удаление логина, пароля и игрового прогресса. Игрок исчезнет из рейтинга и списка. Сохранится только закрытая резервная копия игровых данных и журнал операции.','Permanently remove login, password and progress. The account disappears from the leaderboard and list. Only a private game-data backup and audit remain.'),
  };
  return <section className="ps-player-manager" aria-label={t('Управление игроками','Player management')}>
    <header className="ps-player-heading"><div><p className="ps-player-eyebrow">{t('POLYGON SIEGE · ЦЕНТР УПРАВЛЕНИЯ','POLYGON SIEGE · CONTROL CENTER')}</p><h2>{t('Управление игроками','Player management')}</h2></div>
      <div className="ps-player-header-tools"><button type="button" onClick={onClose} disabled={busy||!!pending}>{t('Личные инструменты','My tools')}</button><button type="button" className="ps-admin-menu-close" aria-label={t('Закрыть админку','Close admin panel')} onClick={onExit} disabled={busy||!!pending}>×</button></div></header>
    <div className="ps-player-layout">
      <aside className="ps-player-sidebar">
        <div className="ps-player-sidebar-head"><h3>{t('Игроки','Players')}</h3><span>{total}</span></div>
        <div className="ps-player-filters">{(['all','active','banned'] as Filter[]).map(f=><button type="button" key={f} aria-pressed={filter===f} disabled={busy||!!pending} onClick={()=>{setFilter(f);void loadList(query,0,f);}}>{f==='all'?t('Все','All'):f==='active'?t('Активные','Active'):t('Бан','Banned')}{f==='banned'?' '+banned:''}</button>)}</div>
        <form className="ps-player-search" onSubmit={e=>{e.preventDefault();void loadList(query,0,filter);}}>
          <label>{t('Поиск по нику','Search username')}<input value={query} onChange={e=>setQuery(e.currentTarget.value)} maxLength={40} placeholder={t('Ник игрока','Username')} disabled={busy||!!pending}/></label>
          <button type="submit" disabled={busy||!!pending||listBusy}>{t('Найти','Search')}</button>
        </form>
        <div className="ps-player-list" aria-label={t('Список аккаунтов','Accounts')}>
          {rows.map(r=><button type="button" className={target?.id===r.id?'selected':''} key={r.id} disabled={busy||!!pending} onClick={()=>void choose(r.id)}><span className={'ps-player-dot'+(r.banned?' banned':'')} aria-label={r.banned?t('Заблокирован','Banned'):t('Активен','Active')}/><span className="ps-player-login">{r.login}</span>{r.banned&&<small>{t('БАН','BAN')}</small>}</button>)}
          {!rows.length&&<p className="ps-admin-menu-help">{listBusy?t('Загрузка…','Loading…'):t('Нет аккаунтов','No accounts')}</p>}
        </div>
        <div className="ps-player-pagination"><button type="button" aria-label={t('Предыдущая страница','Previous page')} disabled={!offset||busy||!!pending||listBusy} onClick={()=>void loadList(appliedQuery,Math.max(0,offset-30),filter)}>‹</button><span>{rows.length?offset+1:0}–{rows.length?offset+rows.length:0} / {matches}</span><button type="button" aria-label={t('Следующая страница','Next page')} disabled={!more||busy||!!pending||listBusy} onClick={()=>void loadList(appliedQuery,offset+30,filter)}>›</button></div>
      </aside>
      <main className="ps-player-workspace" ref={detailBox}>
        <nav className="ps-player-tabs" aria-label={t('Разделы управления','Management sections')}>{tabs.map(x=><button type="button" key={x.id} aria-pressed={tab===x.id} disabled={busy||!!pending||(!target&&x.id!=='journal')} onClick={()=>selectTab(x.id)}><span aria-hidden="true">{x.icon}</span><span>{x.label}</span></button>)}</nav>
        {target&&<header className="ps-player-profile"><div className={'ps-player-avatar'+(target.ban?' banned':'')}>{target.login.slice(0,2).toUpperCase()}</div><div className="ps-player-profile-name"><h3>{target.login}</h3><span className={'ps-player-status'+(target.ban?' banned':'')}>{target.owner?t('Создатель · защищён','Creator · protected'):target.ban?t('Заблокирован','Banned'):t('Активный аккаунт','Active account')}</span></div><button type="button" disabled={busy||!!pending} onClick={()=>void choose(target.id,true)}>{t('↻ Обновить','↻ Refresh')}</button></header>}
        {target?.bot&&<div className="ps-player-ban-info">{t('БОТ · ограничение наград активно','BOT · reward policy active')}</div>}
        {target?.ban&&<div className="ps-player-ban-info">{t('Бан с ','Banned since ')}{new Date(target.ban.banned_at).toLocaleString(lang)}{target.ban.reason?' · '+target.ban.reason:''}</div>}
        {tab==='journal'?<section className="ps-player-journal"><div className="ps-player-journal-heading"><div><h3>{t('История операций','Management log')}</h3><p>{t('Последние 20 операций · все аккаунты','Last 20 operations · all accounts')}</p></div><button type="button" disabled={listBusy||busy||!!pending} onClick={()=>void loadList(appliedQuery,offset,filter)}>{t('↻ Обновить журнал','↻ Refresh log')}</button></div>{journal.length?<ol className="ps-admin-menu-journal">{journal.map((r,i)=><li key={i}><span><b>{r.target_login}</b> · {actionText(r.action)}{r.action.reason?' · '+r.action.reason:''}</span><time>{new Date(r.at).toLocaleString(lang)}</time></li>)}</ol>:<p className="ps-admin-menu-help">{t('Пока нет действий','No actions yet')}</p>}</section>:target?<div className="ps-player-detail">
        {tab==='overview'?<>
              <div className="ps-player-stats">{[
        [t('Монеты','Coins'),m?.coins??0],[t('Рекорд','Best'),target.progress.best],
        [t('Мировой рейтинг','World'),target.worldScore??'—'],[t('Архив','Archive'),target.archiveScore??'—'],
        [t('Забеги','Runs'),target.runs],[t('Зимние забеги','Winter runs'),target.winterRuns],
        [t('Бесплатные кейсы','Free cases'),target.freeCases],[t('Ядра','Cores'),Object.keys(core.copies).length],
      ].map(([label,n])=><div key={label}><span>{label}</span><strong>{typeof n==='number'?n.toLocaleString(lang):n}</strong></div>)}</div>

        <div className="ps-player-quick"><button type="button" onClick={()=>selectTab('economy')}>{t('Изменить баланс','Edit balance')} ›</button><button type="button" onClick={()=>selectTab('collection')}>{t('Управлять предметами','Manage items')} ›</button><button type="button" onClick={()=>selectTab('moderation')}>{t('Модерация','Moderation')} ›</button></div>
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

        </>:<>
        <div className="ps-player-action-grid">{(actionGroups[tab]??[]).filter(k=>!target.owner||!['beta','betaTitle','ban','unban','delete','bot'].includes(k)).map(k=><button type="button" key={k} aria-pressed={kind===k} className={destructive.has(k)?'danger':''} disabled={busy||!!pending} onClick={()=>selectKind(k)}><strong>{labels[k]}</strong><small>{actionNote[k]}</small></button>)}</div>
        {!review&&<form className="ps-player-edit" onSubmit={preview}>
          <div className="ps-player-edit-title"><h3>{labels[kind]}</h3><p>{actionNote[kind]}</p></div>
                  {!!currentOptions.length&&<label>{t('Предмет','Item')}<select value={item} disabled={busy||!!pending} onChange={e=>{const i=e.currentTarget.value;setItem(i);setValue(defaultValue(kind,i));setReview(null);}}>{currentOptions.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label>}
        {numeric&&<label>{t('Новое значение','New value')} ({min}–{max.toLocaleString(lang)})<input type="text" inputMode="numeric" value={value} onChange={e=>{setValue(e.currentTarget.value);setReview(null);}} disabled={busy||!!pending} /></label>}
        {kind==='prestige'&&<label>{t('Статус','Status')}<select value={value} onChange={e=>{setValue(e.currentTarget.value);setReview(null);}} disabled={busy||!!pending}><option value="0">{t('Закрыть','Lock')}</option><option value="1">{t('Открыть доступ','Unlock')}</option><option value="2">{t('Выдать','Grant')}</option>{PRESTIGE.find(x=>x.id===item)?.kind!=='upgrade'&&<option value="3">{t('Выдать и экипировать','Grant and equip')}</option>}</select></label>}
        {['skin','arena','winter','beta','betaTitle','bot'].includes(kind)&&<label>{t('Изменение','Change')}<select value={value} onChange={e=>{setValue(e.currentTarget.value);setReview(null);}} disabled={busy||!!pending}><option value="yes">{t('Выдать','Grant')}</option><option value="no">{t('Отозвать','Revoke')}</option>{['skin','arena','winter'].includes(kind)&&<option value="equip">{t('Выдать и экипировать','Grant and equip')}</option>}</select></label>}

          {kind==='ban'&&<label>{t('Причина (необязательно)','Reason (optional)')}<input value={reason} maxLength={160} onChange={e=>{setReason(e.currentTarget.value);setReview(null);}} placeholder={t('Например: нарушение правил','e.g. rule violation')} disabled={busy||!!pending}/></label>}
          {destructive.has(kind)&&<p className="ps-player-warning">{warnings[kind]}</p>}
          <button type="submit" className={destructive.has(kind)?'ps-admin-menu-danger':'ps-player-primary'} disabled={busy||!!pending||!valid||currentOptions.length>0&&!item}>{t('Проверить изменение','Review change')}</button>
        </form>}
        </>}
        {review&&<div ref={confirmBox} className="ps-player-confirm" role="group" aria-label={t('Подтверждение','Confirmation')}>
          <strong>{target.login}: {actionText(review)}</strong>
          <p>{destructive.has(review.kind)?warnings[review.kind]:t('Активные забеги этого аккаунта будут отменены для защиты сохранения.','Active runs for this account are cancelled to protect the save.')}</p>
          {destructive.has(review.kind)&&<label>{t('Введи точный ник для подтверждения','Type exact username to confirm')}<input value={confirm} onChange={e=>setConfirm(e.currentTarget.value)} autoComplete="off" disabled={busy||!!pending}/></label>}
          <div><button type="button" disabled={busy||!!pending} onClick={()=>setReview(null)}>{t('Отмена','Cancel')}</button><button type="button" className={destructive.has(review.kind)?'ps-admin-menu-danger':'ps-player-primary'} disabled={busy||!!pending||destructive.has(review.kind)&&confirm!==target.login} onClick={()=>void apply()}>{review.kind==='delete'?t('Удалить навсегда','Delete permanently'):review.kind==='ban'?t('Заблокировать','Ban'):review.kind==='unban'?t('Разблокировать','Unban'):t('Применить','Apply')}</button></div>
        </div>}
        {pending&&!busy&&<div className="ps-player-confirm"><button type="button" onClick={()=>void apply(true)}>{t('Повторить тот же запрос','Retry same request')}</button><button type="button" onClick={checkPendingJournal}>{t('Закрыть и проверить журнал','Dismiss and check log')}</button></div>}
      </div>:<div className="ps-player-empty"><span aria-hidden="true">◇</span><h3>{t('Выбери игрока','Select a player')}</h3><p>{t('Найди аккаунт в списке слева, чтобы открыть его данные и доступные действия.','Choose an account from the list to view its data and actions.')}</p></div>}
      <p role="status" className="ps-admin-menu-status" data-error={failed||undefined}>{busy?t('Выполняется…','Working…'):message}</p>
      </main>
    </div>
  </section>;
}
