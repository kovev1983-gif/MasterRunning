import './android-compat';
import { redirectOldBrowser } from './domain-move';
import React, { useLayoutEffect, useSyncExternalStore } from 'react';
import { getLanguage, subscribeLanguage, tr } from './domain/i18n';
import {WinterFavicon} from './WinterBrand';
import './native-run';
import ReactDOM from 'react-dom/client';
import App from './AccountEntry';
import './styles.css';
import './screens.css';
import './refinements.css';
import './forms.css';
import './overview.css';
import './updates.css';
import './sport-art.css';
import './atlas.css';
import './controls.css';
import './community-update.css';
import './running-tools.css';
import './competition-board.css';
import './dashboard-charts.css';
import './map-community.css';
import './planned-starts.css';
import './map-run-update.css';
import './locale.css';
import './group-activity.css';
import './contest-explorer.css';
import './run-highlights.css';
import './club-leagues.css';
import './premium-themes.css';
const BeaconViewer=React.lazy(()=>import('./BeaconViewer'));
const Stickers=React.lazy(()=>import('./StickerGallery'));


function LocalizedApp() {
  useSyncExternalStore(subscribeLanguage, getLanguage, getLanguage);
  useLayoutEffect(() => {
    document.getElementById('mr-boot')?.remove();
    window.dispatchEvent(new Event('mr:boot-ready'));
  }, []);
  return (
  <React.StrictMode><WinterFavicon/>
    {new URL(location.href).searchParams.has('watch')?<React.Suspense fallback={<p>{tr('Открываем геопозицию…')}</p>}><BeaconViewer/></React.Suspense>:/^\/stickers\/?$/.test(location.pathname)?<React.Suspense fallback={<p>{tr('Открываем стикеры…')}</p>}><Stickers/></React.Suspense>:<App/>}
  </React.StrictMode>
  );
}

void redirectOldBrowser().then((redirected) => {
  if (!redirected) ReactDOM.createRoot(document.getElementById('root')!).render(<LocalizedApp/>);
});
