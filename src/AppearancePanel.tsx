import { tr } from './domain/i18n.ts';
import { useState } from 'react';
import { Check, Paintbrush, RotateCcw, ChevronDown } from 'lucide-react';
import { useApp } from './store';
import { accentStyle, accents, patterns, patternStyle, safeInk } from './domain/appearance';
export function ChatAppearance() {
  const { state, commit, notify, account } = useApp(),
    [accent, A] = useState(state.appAccent ?? 'brand'),
    [motif, M] = useState(state.chatPattern ? (state.chatMotif ?? 'run') : 'plain'),
    [ink, I] = useState(safeInk(state.chatColor)),
    [tint, T] = useState(state.chatTint ?? 'auto'),
    [opacity, O] = useState(state.chatOpacity ?? 12),
    [saving, S] = useState(false);
  const dark =
    state.theme === 'dark' ||
    (state.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  const prefs = {
    appAccent: accent,
    chatMotif: motif,
    chatColor: ink,
    chatTint: tint,
    chatOpacity: opacity,
    chatPattern: motif !== 'plain',
  };
  async function save() {
    if (saving) return;
    S(true);
    try {
      if (
        await commit(
          {
            type: 'appearance.save',
            accent,
            motif,
            ink,
            tint,
            opacity,
            enabled: prefs.chatPattern,
          },
          (s) => ({ ...s, ...prefs }),
        )
      )
        notify(tr('Твоё оформление сохранено'));
    } finally {
      S(false);
    }
  }
  return (
    <details className="appearance card">
      <summary>
        <Paintbrush size={18} />
        <span>{tr('Цвета и фон чата')}</span>
        <ChevronDown size={16} />
      </summary>
      <div className="style-options">
        <fieldset>
          <legend>{tr('Цвет приложения')}</legend>
          <div className="accent-swatches">
            {accents.map(([v, n]) => (
              <button
                key={v}
                type="button"
                title={tr(n)}
                aria-label={tr('Палитра «') + tr(n) + '»'}
                aria-pressed={accent === v}
                style={{ backgroundColor: v === 'brand' ? '#3043c5' : v }}
                onClick={() => A(v)}
              >
                {accent === v && <Check size={18} />}
              </button>
            ))}
            <label className="custom-color">
              {tr('Свой цвет')}
              <input
                type="color"
                aria-label={tr('Свой цвет приложения')}
                value={accent === 'brand' ? '#3043c5' : accent}
                onChange={(e) => A(e.target.value)}
              />
            </label>
          </div>
        </fieldset>
        <fieldset>
          <legend>{tr('Фон чата')}</legend>
          <div className="pattern-choices">
            {patterns.map(([k, name]) => (
              <button type="button" key={k} aria-pressed={motif === k} onClick={() => M(k)}>
                <i
                  style={patternStyle({
                    chatMotif: k,
                    chatColor: ink,
                    chatTint: tint,
                    chatOpacity: 36,
                  })}
                />
                <span>{tr(name)}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <div className="appearance-controls">
          <label className="custom-color">
            {tr('Оттенок фона')}
            <input
              type="color"
              aria-label={tr('Оттенок фона')}
              value={tint === 'auto' ? '#dcece4' : tint}
              onChange={(e) => T(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="text-button"
            aria-pressed={tint === 'auto'}
            onClick={() => T('auto')}
          >
            {tr('Из темы')}
          </button>
          {motif !== 'plain' && (
            <label className="custom-color">
              {tr('Цвет узора')}
              <input
                type="color"
                aria-label={tr('Цвет узора')}
                value={ink}
                onChange={(e) => I(e.target.value)}
              />
            </label>
          )}
        </div>
        {motif !== 'plain' && (
          <label className="density">
            {tr('Яркость узора · ')}{opacity}%
            <input
              aria-label={tr('Яркость узора')}
              type="range"
              min={0}
              max={40}
              value={opacity}
              onChange={(e) => O(+e.target.value)}
            />
          </label>
        )}
        <div
          className="chat-style-preview"
          aria-label={tr('Предпросмотр оформления')}
          style={{ ...accentStyle(accent, dark), ...patternStyle(prefs) }}
        >
          <span>{tr('Встречаемся у старта?')}</span>
          <b>{tr('Уже бегу! 🏃')}</b>
        </div>
        <div className="appearance-actions">
          <button
            type="button"
            className="button button-primary"
            disabled={saving || account?.saving}
            onClick={() => void save()}
          >
            {tr('Сохранить оформление')}
          </button>
          <button
            className="text-button"
            type="button"
            title={tr('Вернуть исходные настройки в предпросмотр')}
            onClick={() => {
              A('brand');
              M('run');
              I('#338663');
              T('auto');
              O(12);
            }}
          >
            <RotateCcw size={15} />{tr(' Сбросить')}
          </button>
        </div>
      </div>
    </details>
  );
}
