'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Card } from '@/components/design';

export type Task = { type: 'Approve' | 'Reply' | 'Lead' | 'LinkedIn' | 'Research'; title: string; sub: string; cta: string; href: string; primary?: boolean; external?: boolean };
const T: Record<Task['type'], [string, string]> = { Approve: ['#eef0ff', '#2530b0'], Reply: ['#eaf8f1', '#156b42'], LinkedIn: ['#f4f5f8', '#4f566b'], Lead: ['#fff6e5', '#945b00'], Research: ['#f4f5f8', '#4f566b'] };

/** Task queue from design/screens/Home-Campaign.dc.html, with working tab filters. */
export function TaskQueue({ tasks }: { tasks: Task[] }) {
  const [tab, setTab] = useState<'all' | Task['type']>('all');
  const shown = tab === 'all' ? tasks : tasks.filter((t) => t.type === tab);
  const tabs: [typeof tab, string][] = [['all', `All ${tasks.length}`], ['Approve', 'Approve'], ['Reply', 'Replies'], ['LinkedIn', 'LinkedIn']];
  return (
    <Card>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <h2 style={{ font: '600 17px Montserrat,Inter,sans-serif', color: '#1a1f36', margin: 0 }}>Task queue</h2>
        <div role="tablist" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {tabs.map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              style={{ border: 0, borderRadius: 5, minHeight: 36, padding: '0 12px', font: '600 13px Inter,sans-serif', cursor: 'pointer', background: tab === k ? '#eef0ff' : '#f4f5f8', color: tab === k ? '#2530b0' : '#4f566b' }}>{l}</button>
          ))}
        </div>
      </div>
      <ul style={{ listStyle: 'none', margin: '12px 0 0', padding: 0 }}>
        {shown.map((x, i) => (
          <li key={i} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 0', borderTop: '1px solid rgba(60,66,87,.08)' }}>
            <span style={{ fontSize: 12, fontWeight: 600, padding: '2px 8px', borderRadius: 999, background: T[x.type][0], color: T[x.type][1], minWidth: 72, textAlign: 'center', whiteSpace: 'nowrap' }}>{x.type}</span>
            <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 14, fontWeight: 600, color: '#1a1f36' }}>{x.title}</div><div style={{ fontSize: 12, color: '#68737d' }}>{x.sub}</div></div>
            <Link href={x.href} target={x.external ? '_blank' : undefined} rel={x.external ? 'noopener noreferrer' : undefined}
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: 36, padding: '0 14px', borderRadius: 5, font: '600 13px Inter,sans-serif', background: x.primary ? '#505cfd' : '#eaecef', color: x.primary ? '#fff' : '#1a1f36', whiteSpace: 'nowrap' }}>{x.cta}</Link>
          </li>
        ))}
        {!shown.length && <li style={{ padding: '12px 0', fontSize: 13, color: '#68737d' }}>Nothing here.</li>}
      </ul>
    </Card>
  );
}
