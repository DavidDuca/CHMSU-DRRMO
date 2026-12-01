import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './Button';
import type { Photo } from '../types/api';
import { formatDateTime } from '../utils/format';

const KIND: Record<Photo['kind'], string> = { report: 'Original report', info_update: 'Added after information request', response: 'Response evidence' };

export function PhotoGallery({ photos, purged }: { photos: Photo[]; purged?: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  if (photos.length === 0) return <p className="text-sm text-ink-muted">{purged ? 'The photos for this report were deleted after the retention period. The report details and history are kept.' : 'No photos attached.'}</p>;
  const current = open !== null ? photos[open] : null;
  return (
    <>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {photos.map((p, i) => (
          <li key={p.id}>
            <button type="button" onClick={() => setOpen(i)} className="group block w-full overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-black/10" aria-label={`Open photo ${i + 1} of ${photos.length}`}>
              <img src={p.url} alt={`Hazard photo ${i + 1}`} loading="lazy" className="aspect-square w-full object-cover transition group-hover:scale-105" />
            </button>
          </li>
        ))}
      </ul>
      <Modal open={open !== null} onClose={() => setOpen(null)} title={current ? `Photo ${open! + 1} of ${photos.length}` : ''} description={current ? `${KIND[current.kind]} · ${formatDateTime(current.uploadedAt)}` : undefined} size="xl"
        footer={<>
          <Button variant="secondary" size="sm" disabled={open === 0} onClick={() => setOpen((o) => (o ?? 1) - 1)}><ChevronLeft className="h-4 w-4" />Previous</Button>
          <Button variant="secondary" size="sm" disabled={open === photos.length - 1} onClick={() => setOpen((o) => (o ?? 0) + 1)}>Next<ChevronRight className="h-4 w-4" /></Button>
          {current && <a className="btn btn-secondary btn-sm" href={current.url} target="_blank" rel="noreferrer noopener">Open original</a>}
        </>}>
        {current && <img src={current.url} alt={`Hazard photo ${open! + 1}`} className="mx-auto max-h-[65vh] w-auto rounded-xl object-contain" />}
      </Modal>
    </>
  );
}
