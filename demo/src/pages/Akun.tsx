import { useState } from 'react';
import { Page, Peg, StatusBanner, Tag } from '../components/ui';
import { useAsyncAction } from '../components/useAsyncAction';
import { PLATFORMS, accountNote, modeLabel } from '../lib/platforms';
import type { ReminderMode, Rules } from '../lib/types';
import { useApp } from '../state/store';

const TILTS = ['a', 'b', 'c', 'd', 'e'] as const;
const SPANS = ['narrow', 'wide', 'mid'] as const;

export function AkunPage() {
  const { state, dispatch } = useApp();
  const action = useAsyncAction();
  const [rules, setRules] = useState<Rules>(state.rules);
  const [error, setError] = useState('');

  function saveRules(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(() => {
      if (rules.minGapHours < 1 || rules.repeatDays < 1) {
        setError('Jeda jam dan jeda hari harus minimal 1.');
        return { ok: false, message: 'Jeda jam dan jeda hari harus minimal 1.' };
      }
      setError('');
      dispatch({ type: 'set-rules', rules });
      return { ok: true, message: 'Aturan anti-spam tersimpan. Penjadwal memakai angka ini.' };
    });
  }

  return (
    <Page title="Akun platform" intro="Sembilan akun contoh. Menghubungkan di sini hanya mengubah status di papan, tanpa OAuth sungguhan.">
      <div className="slips">
        {PLATFORMS.map((platform, index) => {
          const account = state.accounts.find((item) => item.platform === platform.key);
          const connected = account?.connected ?? false;
          return (
            <article
              key={platform.key}
              className="peg slip"
              data-tilt={TILTS[index % TILTS.length]}
              data-span={SPANS[index % SPANS.length]}
              data-accent={platform.mode === 'auto' ? 'white' : platform.mode === 'conditional' ? 'lilac' : 'paper'}
            >
              <div className="row-actions">
                <h2>{platform.label}</h2>
                <Tag kind={platform.mode === 'auto' ? 'auto' : platform.mode === 'conditional' ? 'conditional' : 'manual'}>
                  {modeLabel(platform.mode)}
                </Tag>
              </div>
              <p>{accountNote(platform.mode)}</p>
              <div className="row-actions">
                {platform.mode === 'auto' && connected ? (
                  <>
                    <span className="tag" data-kind="ok">Terhubung (contoh)</span>
                    <button type="button" className="btn btn-white" onClick={() => dispatch({ type: 'set-account', account: { platform: platform.key, connected: false } })}>
                      Putuskan
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => dispatch({ type: 'set-account', account: { platform: platform.key, connected: platform.mode === 'auto' } })}
                  >
                    Atur
                  </button>
                )}
              </div>
              {platform.mode !== 'auto' ? <p className="hint">Atur menandai bahwa posting tetap manual berbantu.</p> : null}
              {platform.mode === 'auto' && !connected ? <p className="hint">Putus. Posting otomatis jatuh ke manual berbantu sampai dihubungkan lagi.</p> : null}
            </article>
          );
        })}
      </div>
      <Peg tilt="e" accent="yellow" className="after prose-peg">
        <h2>Aturan anti-spam (keputusan default, bisa diubah)</h2>
        <form onSubmit={saveRules} noValidate aria-busy={action.busy}>
          <fieldset disabled={action.busy} className="stack">
            <div className="rule-grid">
              <div className="field">
                <label htmlFor="r1">Tahap aktif</label>
                <select id="r1" value={String(rules.stage)} onChange={(event) => setRules({ ...rules, stage: Number(event.target.value) as 1 | 2 | 3 })}>
                  <option value="1">Tahap 1: 1 posting/hari/platform</option>
                  <option value="2">Tahap 2: 2 posting/hari</option>
                  <option value="3">Tahap 3: 3 posting/hari</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="r2">Jeda minimal antar posting (jam)</label>
                <input id="r2" type="number" min={1} value={rules.minGapHours} onChange={(event) => setRules({ ...rules, minGapHours: Number(event.target.value) })} />
              </div>
              <div className="field">
                <label htmlFor="r3">Jeda ulang produk per akun (hari)</label>
                <input id="r3" type="number" min={1} value={rules.repeatDays} onChange={(event) => setRules({ ...rules, repeatDays: Number(event.target.value) })} />
              </div>
            </div>
            <label className="choice">
              <input type="checkbox" checked={rules.blockIdentical} onChange={(event) => setRules({ ...rules, blockIdentical: event.target.checked })} />
              Tolak caption identik antar platform
            </label>
            <div className="field">
              <label htmlFor="tg">Pengingat posting manual</label>
              <select id="tg" value={rules.reminder} onChange={(event) => setRules({ ...rules, reminder: event.target.value as ReminderMode })}>
                <option value="telegram_browser">Telegram bot + notifikasi browser</option>
                <option value="browser">Hanya notifikasi browser</option>
              </select>
            </div>
            {error ? <p className="field-error">{error}</p> : null}
            <button type="submit" className="btn" disabled={action.busy}>{action.busy ? 'Menyimpan…' : 'Simpan aturan'}</button>
          </fieldset>
        </form>
        <StatusBanner phase={action.phase} message={action.message} onRetry={() => document.getElementById('r1')?.focus()} />
      </Peg>
    </Page>
  );
}
