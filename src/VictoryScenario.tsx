import { useState } from 'react';
import { Target, TrendingUp, UsersRound } from 'lucide-react';
import { numberRu } from './domain/analytics';
import { contestForecast } from './domain/contest-forecast';
import { victoryScenario } from './domain/victory-scenario';
import { tr } from './domain/i18n';
import type { Competition } from './domain/types';

export function VictoryScenario({c, report, teamId}: {c:Competition; report:ReturnType<typeof contestForecast>; teamId:string}) {
  const [extra, setExtra] = useState(0);
  const scenario = victoryScenario(c, report, teamId, extra);
  if (!scenario) return null;
  const {team,rival,runners,days,needed,projected,margin,rank,divisor,fixedActive,currentGap} = scenario;
  const remaining=Math.max(0,needed-extra);
  const steps = c.metric === 'distance' ? [1000,5000,10000,15000] : c.metric === 'duration' ? [900,1800,3600,7200] : [1,2,3,5];
  const amount = (n:number, roundUp=false) => {
    if (c.metric === 'distance') {
      const km = roundUp ? Math.ceil(n / 100) / 10 : n / 1000;
      return numberRu(km, roundUp ? 1 : km>0&&km<.1?3:2) + tr(' км');
    }
    if (c.metric === 'duration') return !roundUp&&n>0&&n<60?numberRu(n,1)+tr(' с'):numberRu(roundUp ? Math.ceil(n / 60) : n / 60,1) + tr(' мин');
    return numberRu(roundUp ? Math.ceil(n * 10) / 10 : n,roundUp?1:3) + tr(' пробежек');
  };
  const best = Math.max(rival.finish!, projected, 1);
  return <section className="card victory-scenario" aria-label={tr('Сценарий победы')}>
    <header><div><h3><Target size={19}/>{tr('Сценарий победы')}</h3><span className="muted small">{team.name} · {tr('Осталось дней')} {days}</span></div><span className="scenario-rank"><TrendingUp size={17}/>{tr('Место')} {rank}</span></header>
    <div className="scenario-goal">
      <div><small>{remaining ? extra?tr('Осталось добавить до победы'):tr('Сверх текущего темпа до победы') : tr('Ожидаемое лидерство')}</small><strong>{remaining ? amount(remaining, true) : amount(Math.max(0, margin))}</strong></div>
      {!!remaining && <div><small>{tr('В день на команду')}</small><b>{amount(remaining/days,true)}</b></div>}
      {!!remaining && runners>1 && <div><small><UsersRound size={14}/>{tr('В день на человека')}</small><b>{amount(remaining/days/runners,true)}</b></div>}
    </div>
    {currentGap>0&&<small className="muted">{tr('Чтобы ликвидировать текущий разрыв, нужно ежедневно набирать больше соперника на')} {amount(currentGap/days,true)}.</small>}
    <div className="scenario-choice">
      <span>{tr('Если добавить к прогнозу')}</span>
      <div role="group" aria-label={tr('Дополнительная нагрузка')}>
        <button type="button" aria-pressed={extra===0} onClick={()=>setExtra(0)}>0</button>
        {steps.map(step=><button key={step} type="button" aria-pressed={extra===step} onClick={()=>setExtra(step)}>+{amount(step)}</button>)}
      </div>
    </div>
    <div className="scenario-comparison" aria-live="polite">
      <div><span>{team.name}</span><strong>{amount(projected)}</strong><i><b style={{width:100*projected/best+'%'}}/></i></div>
      <div><span>{rival.name}</span><strong>{amount(rival.finish!)}</strong><i><b style={{width:100*rival.finish!/best+'%'}}/></i></div>
      <b className="scenario-result">{Math.abs(margin)<1e-8 ? tr('При таком сценарии ожидается ничья') : margin>0 ? tr('Прогнозируемый отрыв')+' '+amount(margin) : tr('Ожидаемое отставание')+' '+amount(-margin)}</b>
    </div>
    <p className="muted small">{tr('Прогноз линейный. Дополнительную нагрузку прибавляем один раз к ожидаемому результату.')}
      {divisor>1 && ' '+tr('В рейтинге вклад делится на число зачётных участников.')}
      {fixedActive && ' '+tr('Число активных участников считаем неизменным.')}</p>
  </section>;
}
