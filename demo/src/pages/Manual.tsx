import { useState, type FormEvent } from 'react';
import { CopyButton, Field, Page, Peg, StatusBanner, Tag } from '../components/ui';
import { useAsyncAction } from '../components/useAsyncAction';
import { formatWib } from '../lib/format';
import { platformByKey } from '../lib/platforms';
import { useApp } from '../state/store';
import type { Schedule } from '../lib/types';

const TILTS = ['a', 'c', 'e', 'b', 'd'] as const;
const ACCENTS = ['pink', 'white', 'orange'] as const;

function urlError(input: string): string | null {
  const value = input.trim();
  if (!value) return 'Isi URL postingan dulu.';
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'URL postingan harus http atau https.';
    return null;
  } catch {
    return 'URL postingan belum valid.';
  }
}

function Kit({
  item,
  tilt,
  accent,
  onDone,
}: {
  item: Schedule;
  tilt: (typeof TILTS)[number];
  accent: (typeof ACCENTS)[number];
  onDone: (message: string) => void;
}) {
  const { state, dispatch } = useApp();
  const action = useAsyncAction();
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const product = state.products.find((row) => row.id === item.productId);
  const platform = platformByKey(item.platform);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = urlError(url);
    setError(problem ?? undefined);
    void action.run(() => {
      if (problem) return { ok: false, message: problem };
      dispatch({ type: 'mark-posted', id: item.id, url: url.trim(), at: Date.now() });
      onDone('Ditandai sudah diposting.');
      return { ok: true, message: 'Ditandai sudah diposting.' };
    });
  }

  return (
    <Peg tilt={tilt} accent={accent}>
      <p className="eyebrow">Menunggu posting manual</p>
      <h2>{product?.title ?? 'Produk'}</h2>
      <p>
        <Tag kind="manual">{platform?.label ?? item.platform}</Tag>{' '}
        <time dateTime={new Date(item.runAt).toISOString()}>{formatWib(item.runAt)}</time>
      </p>
      <p className="eyebrow">Caption</p>
      <pre className="output">{item.caption}</pre>
      <p className="eyebrow">Tautan</p>
      <p className="output mono">{item.link}</p>
      <div className="row-actions">
        <CopyButton text={item.caption} label="Salin caption" />
        <CopyButton text={item.link} label="Salin tautan" />
      </div>
      <form onSubmit={save} noValidate aria-busy={action.busy}>
        <fieldset disabled={action.busy} className="stack">
          <Field id={`url-${item.id}`} label="URL postingan" error={error} hint="Tempel URL setelah kamu menempel caption di aplikasi.">
            <input type="url" value={url} onChange={(event) => setUrl(event.target.value)} required />
          </Field>
          <button type="submit" className="btn" disabled={action.busy}>
            {action.busy ? 'Menyimpan…' : 'Tandai sudah diposting'}
          </button>
        </fieldset>
      </form>
      <StatusBanner phase={action.phase} message={action.message} onRetry={() => document.getElementById(`url-${item.id}`)?.focus()} />
    </Peg>
  );
}

export function ManualPage() {
  const { state } = useApp();
  const [note, setNote] = useState('');
  const due = state.schedules
    .filter((item) => item.status === 'due_manual')
    .sort((a, b) => a.runAt - b.runAt);
  const posted = state.schedules
    .filter((item) => item.status === 'posted_manual')
    .sort((a, b) => (b.postedAt ?? 0) - (a.postedAt ?? 0));

  return (
    <Page
      title="Posting manual"
      intro="Salin caption dan tautan, tempel di aplikasi, lalu tandai sudah diposting beserta URL-nya."
    >
      {note ? (
        <p className="banner banner-ok" role="status">
          {note}
        </p>
      ) : null}
      {due.length === 0 ? (
        <Peg tilt="a" accent="paper">
          <h2>Antrian kosong</h2>
          <p>Tidak ada posting manual yang menunggu.</p>
        </Peg>
      ) : (
        <div className="stack-loose">
          {due.map((item, index) => (
            <Kit
              key={item.id}
              item={item}
              tilt={TILTS[index % TILTS.length] ?? 'a'}
              accent={ACCENTS[index % ACCENTS.length] ?? 'white'}
              onDone={setNote}
            />
          ))}
        </div>
      )}
      <Peg tilt="c" accent="green">
        <h2>Sudah ditandai</h2>
        {posted.length === 0 ? <p>Belum ada yang ditandai pada papan ini.</p> : null}
        <ul className="log">
          {posted.map((item) => {
            const platform = platformByKey(item.platform);
            const product = state.products.find((row) => row.id === item.productId);
            return (
              <li key={item.id}>
                <strong>{product?.title ?? item.productId}</strong>
                <Tag kind="ok">{platform?.label ?? item.platform}</Tag>
                {item.postedUrl ? (
                  <a href={item.postedUrl} rel="noopener noreferrer">
                    {item.postedUrl}
                  </a>
                ) : null}
              </li>
            );
          })}
        </ul>
      </Peg>
    </Page>
  );
}
