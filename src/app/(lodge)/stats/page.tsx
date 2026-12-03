import { requireUser } from "../../../identity/session.ts";
import { loadStats } from "../../../lodge/store.ts";
import type { StatsSnapshot, StatsTotals } from "../../../lodge/stats.ts";

function Totals({ title, totals }: { title: string; totals: StatsTotals }) {
  const rows: { label: string; count: number }[] = [
    { label: "Submitted", count: totals.submitted },
    { label: "OA", count: totals.oa },
    ...totals.rounds.map((round) => ({
      label: `Round ${round.round}`,
      count: round.count,
    })),
    { label: "Onsite", count: totals.onsite },
    { label: "Superday", count: totals.superday },
    { label: "Final", count: totals.final },
    { label: "Official offer", count: totals.offer },
  ];
  return (
    <section className="stat-block" aria-label={title}>
      <h2>{title}</h2>
      <dl>
        {rows.map((row) => (
          <div key={row.label}>
            <dt>{row.label}</dt>
            <dd>{row.count}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default async function StatsPage() {
  const user = await requireUser();
  const stats: StatsSnapshot = await loadStats(user.id);
  const empty =
    stats.overall.submitted === 0 && stats.cycles.length === 0;

  return (
    <div className="stats">
      <h1>Stats</h1>
      {empty ? (
        <p className="empty">No applications yet.</p>
      ) : (
        <>
          <Totals title="Everything" totals={stats.overall} />
          {stats.cycles.map((cycle) => (
            <Totals key={cycle.cycle} title={cycle.cycle} totals={cycle.totals} />
          ))}
        </>
      )}
      <style>{`
        .stats { display: flex; flex-direction: column; align-items: flex-start; gap: 16px; max-width: 32rem; }
        .stats h1 { margin: 0; color: var(--espresso); font-size: 22px; font-weight: 600; line-height: 29px; }
        .stat-block {
          display: flex;
          flex-direction: column;
          gap: 8px;
          box-sizing: border-box;
          width: 100%;
          padding: 16px;
          border-radius: 4px;
          background: var(--travertine);
        }
        .stat-block h2 { margin: 0; color: var(--espresso); font-size: 16px; font-weight: 600; line-height: 21px; }
        .stat-block dl { display: flex; flex-direction: column; gap: 8px; margin: 0; }
        .stat-block div { display: flex; justify-content: space-between; gap: 16px; }
        .stat-block dt, .stat-block dd { margin: 0; color: var(--espresso); font-size: 16px; line-height: 21px; }
        .stat-block dt { font-weight: 500; }
        .stat-block dd { font-variant-numeric: tabular-nums; }
        .empty {
          margin: 0;
          color: var(--espresso);
          font-size: 16px;
          line-height: 21px;
        }
      `}</style>
    </div>
  );
}
