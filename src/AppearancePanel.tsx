import { language, tr } from './domain/i18n.ts';
import { useState } from 'react';
import { Check, Paintbrush, RotateCcw, ChevronDown } from 'lucide-react';
import { useApp } from './store';
import { accentStyle, accents, getPremiumTheme, patterns, patternStyle, premiumThemes, safeInk } from './domain/appearance';

const themeName = (theme: (typeof premiumThemes)[number]) => language === 'en' ? theme.english : theme.name;
const themeMaterials = (theme: (typeof premiumThemes)[number]) => language === 'en' ? theme.englishMaterials : theme.materials;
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
  const selectedTheme = getPremiumTheme(accent);
  const savedTheme = getPremiumTheme(state.appAccent);
  const selectAccent = (value: string) => {
    A(value);
    if (getPremiumTheme(value)) {
      M('theme');
      T('auto');
      if (!opacity) O(12);
    } else if (motif === 'theme') {
      M('run');
    }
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
        <span>{tr('Темы и фон чата')}</span>
        {savedTheme && <small className="saved-theme-name">{themeName(savedTheme)}</small>}
        <ChevronDown size={16} />
      </summary>
      <div className="style-options">
        <fieldset>
          <legend>{tr('Премиальные темы')}</legend>
          <div className="premium-themes">
            {premiumThemes.map(theme => (
              <button
                key={theme.id}
                type="button"
                className="premium-theme-card"
                style={accentStyle(theme.id, dark)}
                aria-pressed={accent === theme.id}
                aria-label={themeName(theme)}
                title={themeMaterials(theme)}
                onClick={() => selectAccent(theme.id)}
              >
                <span className="premium-theme-sample" aria-hidden="true">
                  <b>{language === 'en' ? '7.5' : '7,5'} <small>{tr('км')}</small></b>
                  <span className="premium-theme-chart">
                    {[35, 65, 45, 85, 60, 100, 52].map((height, i) =>
                      <i key={i} style={{ height: height + '%' }} />
                    )}
                  </span>
                  {accent === theme.id && <span className="premium-theme-check"><Check size={15}/></span>}
                </span>
                <span className="premium-theme-messages" aria-hidden="true"><i/><i/></span>
                <span className="premium-theme-caption">
                  <b>{themeName(theme)}</b>
                  <small>{themeMaterials(theme)}</small>
                </span>
              </button>
            ))}
          </div>
        </fieldset>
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
                onClick={() => selectAccent(v)}
              >
                {accent === v && <Check size={18} />}
              </button>
            ))}
            <label className="custom-color">
              {tr('Свой цвет')}
              <input
                type="color"
                aria-label={tr('Свой цвет приложения')}
                value={selectedTheme ? (dark ? selectedTheme.night.accent : selectedTheme.day.accent) : accent === 'brand' ? '#3043c5' : accent}
                onChange={(e) => selectAccent(e.target.value)}
              />
            </label>
          </div>
        </fieldset>
        <fieldset>
          <legend>{tr('Фон чата')}</legend>
          <div className="pattern-choices">
            {patterns.filter(([key]) => key !== 'theme' || !!selectedTheme).map(([k, name]) => (
              <button type="button" key={k} aria-pressed={motif === k} onClick={() => M(k)}>
                <i
                  style={{
                    ...accentStyle(accent, dark),
                    ...patternStyle({
                      theme: state.theme,
                      appAccent: accent,
                      chatMotif: k,
                      chatColor: ink,
                      chatTint: tint,
                      chatOpacity: 24,
                    }),
                  }}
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
          {motif !== 'plain' && motif !== 'theme' && (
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
          data-premium-preview={selectedTheme ? 'true' : undefined}
          aria-label={tr('Предпросмотр оформления')}
          style={{ ...accentStyle(accent, dark), ...patternStyle({ ...prefs, theme: state.theme }) }}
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
