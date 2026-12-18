// Stock and Bitcoin prices for the ticker. TradingView's free widget is made for showing prices on a screen and
// needs no key, unlike most price feeds, whose terms don't allow display. Keep its logo and credit visible.
import type { CSSProperties } from 'react';

// The free widget doesn't include the Dow index itself (DJ:DJI), so this is a feed that closely follows it.
const SYMBOLS = [
  { proName: 'NYSE:CAVA', title: 'CAVA' },
  { proName: 'BITSTAMP:BTCUSD', title: 'Bitcoin' },
  { proName: 'AMEX:SPY', title: 'SPY' },
  { proName: 'NASDAQ:QQQ', title: 'QQQ' },
  { proName: 'FOREXCOM:DJI', title: 'Dow' },
];
const SRC = `https://www.tradingview-widget.com/embed-widget/tickers/?locale=en#${encodeURIComponent(JSON.stringify({
  symbols: SYMBOLS, colorTheme: 'dark', isTransparent: true, showSymbolLogo: true,
}))}`;

// The widget's own size, enlarged to be readable from the couch. TOP trims its empty top margin.
const WIDTH = 1130; // any narrower and it drops the last symbol
const HEIGHT = 56;
const TOP = 10;
const SCALE = 1.6;

// The widget needs a fairly recent browser (about Chrome 92). Older TVs leave the prices out rather than show a gap.
const SUPPORTED = 'at' in Array.prototype && 'replaceAll' in String.prototype;

export function Markets({ ready, onLoad }: { ready: boolean; onLoad: () => void }) {
  if (!SUPPORTED) return null;
  const box: CSSProperties = { display: 'inline-block', position: 'relative', verticalAlign: 'top', height: 72, overflow: 'hidden', width: ready ? WIDTH * SCALE : 0 };
  const scale = `scale(${SCALE})`;
  return (
    <span>
      {ready && <span style={{ background: '#7c3aed', padding: '8px 22px', marginRight: 14, borderRadius: 10, fontSize: 30, fontWeight: 900, letterSpacing: 2 }}>MARKETS</span>}
      <span style={box}>
        {/* Clicks pass through, so clicking the TV still goes to the next slide. */}
        <iframe
          title="Market prices from TradingView"
          src={SRC}
          onLoad={onLoad}
          scrolling="no"
          frameBorder="0"
          style={{ position: 'absolute', left: 0, top: -TOP * SCALE, width: WIDTH, height: HEIGHT, border: 0, pointerEvents: 'none', transform: scale, WebkitTransform: scale, transformOrigin: '0 0', WebkitTransformOrigin: '0 0' } as CSSProperties}
        />
      </span>
      {ready && (
        <>
          <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} style={{ opacity: 0.65, fontSize: 30, marginLeft: 20 }}>TradingView</a>
          <span style={{ opacity: 0.4, margin: '0 34px' }}>•</span>
        </>
      )}
    </span>
  );
}
