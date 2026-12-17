import MobileApp from './mobile/MobileApp';
import TvApp from './tv/TvApp';

/** One codebase, two views: /tv is the hands-off TV display, everything else is the phone app. */
export default function App() {
  return location.pathname.replace(/\/+$/, '').startsWith('/tv') ? <TvApp /> : <MobileApp />;
}
