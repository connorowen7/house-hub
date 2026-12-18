import { byName, choreState } from '../lib/chores';
import { eventLabel, greeting, localNow, relativeDays, timeAgo, todayStr, upcoming } from '../lib/dates';
import { balances, fmtMoney, settle } from '../lib/money';
import { pickupReminder, pickupsFor } from '../lib/pickup';
import { useHouse } from '../lib/store';
import { alpha, onColor } from '../lib/util';
import { useMe } from './MobileApp';
import { Card, Empty, PersonDot } from './ui';

type Tab = 'home' | 'chores' | 'money' | 'dates' | 'fun' | 'more';

export default function Home({ go }: { go: (tab: Tab) => void }) {
  const { t, tz, house, insert, remove } = useHouse();
  const { me } = useMe();
  const now = localNow(tz);
  const today = todayStr(tz);

  const state = choreState(t.chore_done, tz);
  const mine = t.chore.filter((c) => c.assignee_id === me.id).sort((a, b) => (a.frequency === b.frequency ? byName(a, b) : a.frequency === 'weekly' ? -1 : 1));
  const minePending = mine.filter((c) => !state.doneRow(c));

  const bal = balances(t.expense, t.person.map((p) => p.id));
  const debts = settle(bal).filter((d) => d.from === me.id || d.to === me.id);
  const name = (id: string) => t.person.find((p) => p.id === id)?.name || 'Someone';

  const dates = upcoming(t.event, today).slice(0, 3);
  const dinner = t.dinner_pick.find((d) => d.date === today);
  const latest = t.announcement
    .filter((a) => !a.expires_at || new Date(a.expires_at) > new Date())
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];

  const pickup = pickupReminder(pickupsFor(house), tz);

  const toggle = async (choreId: string) => {
    const c = t.chore.find((x) => x.id === choreId)!;
    const row = state.doneRow(c);
    if (row) await remove('chore_done', [row.id]);
    else await insert('chore_done', { chore_id: c.id, period_key: state.keys[c.frequency], done_by: me.id, done_at: new Date().toISOString() });
  };

  return (
    <div className="space-y-4">
      <header className="flex items-center gap-3">
        <PersonDot person={me} size={48} />
        <div>
          <p className="text-sm font-bold text-orange-600 dark:text-orange-400">{house?.name}</p>
          <h1 className="font-display text-3xl font-semibold leading-tight">{greeting(now.hour)}, {me.name}</h1>
        </div>
      </header>

      {pickup && (
        <div className="rounded-3xl p-4" style={{ background: alpha('#f97316', 0.15) }}>
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">🏠 The House</p>
          <p className="mt-1 font-semibold">{pickup.text}</p>
        </div>
      )}

      {latest && (
        <div className="rounded-3xl p-4" style={{ background: alpha(t.person.find((p) => p.id === latest.author_id)?.color || '#f97316', 0.15) }}>
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">📣 {latest.author_id ? name(latest.author_id) : 'The House'} · {timeAgo(latest.created_at)}</p>
          <p className="mt-1 font-semibold">{latest.text}</p>
        </div>
      )}

      <Card title="My chores" action={<button className="min-h-[44px] px-2 text-sm font-bold text-orange-600" onClick={() => go('chores')}>All chores →</button>}>
        {mine.length === 0 ? (
          <Empty>Nothing assigned to you.</Empty>
        ) : minePending.length === 0 ? (
          <Empty>All done. Legend. 🏆</Empty>
        ) : (
          <ul className="space-y-1">
            {minePending.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => toggle(c.id)} className="flex min-h-[48px] w-full items-center gap-3 rounded-2xl px-2 text-left hover:bg-slate-50 dark:hover:bg-slate-700">
                  <span className="h-7 w-7 shrink-0 rounded-full border-[3px]" style={{ borderColor: me.color, background: alpha(me.color, 0.08) }} />
                  <span className="flex-1 font-semibold">{c.name}</span>
                  <span className="text-xs font-bold uppercase text-slate-400">{c.frequency === 'weekly' ? 'this week' : 'this month'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Money" action={<button className="min-h-[44px] px-2 text-sm font-bold text-orange-600" onClick={() => go('money')}>Details →</button>}>
        {debts.length === 0 ? (
          <Empty>You're all square 🎉</Empty>
        ) : (
          <ul className="space-y-2">
            {debts.map((d) => (
              <li key={d.from + d.to} className="flex items-center justify-between rounded-2xl bg-slate-50 px-3 py-2 dark:bg-slate-900">
                <span className="font-semibold">{d.from === me.id ? `You owe ${name(d.to)}` : `${name(d.from)} owes you`}</span>
                <span className={`font-display text-xl font-semibold ${d.from === me.id ? 'text-red-600' : 'text-emerald-600'}`}>{fmtMoney(d.cents)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Coming up" action={<button className="min-h-[44px] px-2 text-sm font-bold text-orange-600" onClick={() => go('dates')}>All dates →</button>}>
        {dates.length === 0 ? (
          <Empty>Nothing on the calendar.</Empty>
        ) : (
          <ul className="space-y-2">
            {dates.map((o) => (
              <li key={o.event.id} className="flex items-center gap-3">
                <span className="text-2xl" aria-hidden>{o.event.kind === 'birthday' ? '🎂' : '📅'}</span>
                <span className="flex-1 font-semibold">{eventLabel(o.event)}{o.turns ? ` (${o.turns})` : ''}</span>
                <span className="text-sm font-bold text-slate-500">{relativeDays(o.days)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <button type="button" onClick={() => go('more')} className="block w-full text-left">
        {dinner ? (
          <div className="rounded-3xl p-4 shadow-sm" style={{ background: '#f97316', color: onColor('#f97316') }}>
            <p className="text-sm font-bold opacity-90">🍽️ Tonight's dinner</p>
            <p className="font-display text-2xl font-semibold">{dinner.meal}</p>
          </div>
        ) : (
          <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
            <p className="font-bold">🍽️ No dinner picked yet</p>
            <p className="text-sm text-slate-500">Tap to get a suggestion</p>
          </div>
        )}
      </button>
    </div>
  );
}
