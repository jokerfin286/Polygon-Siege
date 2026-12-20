import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Coop } from './ui/Coop';
import type { Lang } from './i18n';
import './index.css';
import './preview.css';

function Preview() {
  const [lang,setLang] = useState<Lang>(() => navigator.language.toLowerCase().startsWith('en') ? 'en' : 'ru');
  const [open,setOpen] = useState(false);
  return <main className="preview">
    <article>
      <p className="eyebrow">POLYGON SIEGE · TEST</p>
      <h1>{lang==='ru'?'Кооп на двоих':'Two-player co-op'}</h1>
      <p>{lang==='ru'?'Лёд и молния на одной арене. Создай комнату и отправь код другу.':'Ice and Lightning share one arena. Create a room and send the code to your friend.'}</p>
      <button type="button" className="preview-play" onClick={()=>setOpen(true)}>{lang==='ru'?'Играть в кооп':'Play co-op'}</button>
      <p className="preview-note">{lang==='ru'?'Тестовый сервер. Вход в аккаунт не нужен. Рейтинг и награды не затрагиваются.':'Test server. No sign-in. Main game scores and rewards are unaffected.'}</p>
      <div className="preview-language" aria-label="Language"><button type="button" aria-pressed={lang==='ru'} onClick={()=>setLang('ru')}>RU</button><button type="button" aria-pressed={lang==='en'} onClick={()=>setLang('en')}>EN</button></div>
    </article>
    {open&&<Coop lang={lang} onClose={()=>setOpen(false)} />}
  </main>;
}
createRoot(document.getElementById('root')!).render(<Preview/>);
