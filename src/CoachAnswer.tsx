import { tr } from './domain/i18n.ts';
import {memo} from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const plugins=[remarkGfm];
export const CoachAnswer=memo(function CoachAnswer({text}:{text:string}) {
  return <div className="coach-answer"><Markdown remarkPlugins={plugins} skipHtml components={{
    h1:({children})=><h2>{children}</h2>,
    a:({href,children})=>href&&/^https?:\/\//i.test(href)?<a href={href} target="_blank" rel="noopener noreferrer">{children}</a>:<>{children}</>,
    img:({alt})=>alt?<span>{alt}</span>:null,
    table:({children})=><div className="coach-table" role="region" aria-label={tr('Таблица ответа')} tabIndex={0}><table>{children}</table></div>,
  }}>{text}</Markdown></div>;
});
