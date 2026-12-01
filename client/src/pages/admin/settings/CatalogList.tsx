import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '../../../components/Button';
import { ConfirmDialog, Modal } from '../../../components/Modal';
import { TextInput } from '../../../components/Form';
import { Alert, EmptyState, QueryBoundary } from '../../../components/Feedback';
import { useToast } from '../../../context/ToastContext';
import { adminApi } from '../../../services/endpoints';
import { toApiError } from '../../../services/api';
import { cn } from '../../../utils/cn';

export type CatalogKind = 'buildings' | 'floors' | 'rooms' | 'categories' | 'units';
export interface CatalogField { key: string; label: string; type?: 'text' | 'number' | 'email'; required?: boolean; max?: number }
export interface CatalogItem { id: string; name: string; isActive: boolean; [k: string]: unknown }

interface Props {
  kind: CatalogKind;
  noun: string;
  title: string;
  items: CatalogItem[] | undefined;
  isLoading: boolean; isError: boolean; error: unknown; refetch: () => void;
  fields: CatalogField[];
  /** Extra values sent on create (e.g. the parent building/floor id). */
  createExtra?: Record<string, string>;
  canAdd?: boolean;
  addHint?: string;
  selectedId?: string;
  onSelect?: (id: string) => void;
  /** Called after any change so the parent can reset dependent selections. */
  onRemoved?: (id: string) => void;
  subtitle?: (i: CatalogItem) => string | undefined;
}

const blank = (fields: CatalogField[], item?: CatalogItem) => Object.fromEntries(fields.map((f) => [f.key, item?.[f.key] === null || item?.[f.key] === undefined ? '' : String(item[f.key])]));

/** Generic add / rename / deactivate / delete list used for buildings, floors, rooms, categories, and responsible units. */
export function CatalogList({ kind, noun, title, items, isLoading, isError, error, refetch, fields, createExtra, canAdd = true, addHint, selectedId, onSelect, onRemoved, subtitle }: Props) {
  const qc = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState<CatalogItem | 'new' | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState<CatalogItem | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ['lookup'] });
  const body = () => {
    const out: Record<string, unknown> = {};
    for (const f of fields) {
      const v = (values[f.key] ?? '').trim();
      if (v === '') continue;
      out[f.key] = f.type === 'number' ? Number(v) : v;
    }
    return out;
  };

  const save = useMutation({
    mutationFn: async () => (editing === 'new' ? adminApi.create(kind, { ...createExtra, ...body() }) : adminApi.update(kind, (editing as CatalogItem).id, body())),
    onSuccess: async () => { toast.success(editing === 'new' ? `${noun} added.` : `${noun} updated.`); setEditing(null); await refresh(); },
    onError: (e) => setFormError(toApiError(e).message),
  });
  const toggle = useMutation({
    mutationFn: (i: CatalogItem) => adminApi.update(kind, i.id, { isActive: !i.isActive }),
    onSuccess: async (_d, i) => { toast.success(`${noun} ${i.isActive ? 'deactivated' : 'activated'}.`); await refresh(); },
    onError: (e) => toast.error(toApiError(e).message),
  });
  const remove = useMutation({
    mutationFn: (i: CatalogItem) => adminApi.remove(kind, i.id),
    onSuccess: async (_d, i) => { toast.success(`${noun} deleted.`); setDeleting(null); onRemoved?.(i.id); await refresh(); },
    onError: (e) => { toast.error(toApiError(e).message); setDeleting(null); },
  });

  const open = (target: CatalogItem | 'new') => { setEditing(target); setValues(blank(fields, target === 'new' ? undefined : target)); setFormError(''); };
  const submit = () => {
    const missing = fields.find((f) => f.required && !(values[f.key] ?? '').trim());
    if (missing) { setFormError(`${missing.label} is required.`); return; }
    setFormError('');
    save.mutate();
  };

  return (
    <div className="glass-strong p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">{title}</h3>
        <Button size="sm" onClick={() => open('new')} disabled={!canAdd}><Plus className="h-3.5 w-3.5" aria-hidden /> Add</Button>
      </div>
      {!canAdd && addHint && <p className="mb-3 text-xs text-ink-muted">{addHint}</p>}
      <QueryBoundary isLoading={isLoading && canAdd} isError={isError} error={error} refetch={refetch} isEmpty={canAdd && items?.length === 0} empty={<EmptyState title={`No ${noun.toLowerCase()}s yet`} description={`Use “Add” to create the first ${noun.toLowerCase()}.`} />}>
        <ul className="space-y-1.5">
          {(items ?? []).map((i) => {
            const selected = selectedId === i.id;
            return (
              <li key={i.id} className={cn('flex items-center gap-2 rounded-xl px-3 py-2 ring-1', selected ? 'bg-brand-soft ring-brand/40' : 'bg-white/70 ring-black/5', !i.isActive && 'opacity-70')}>
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onSelect?.(i.id)} disabled={!onSelect} aria-pressed={onSelect ? selected : undefined}>
                  <span className="block truncate text-sm font-medium text-ink">{i.name}</span>
                  {(subtitle?.(i) || !i.isActive) && <span className="block truncate text-xs text-ink-muted">{[subtitle?.(i), !i.isActive ? 'Inactive' : ''].filter(Boolean).join(' · ')}</span>}
                </button>
                <button type="button" onClick={() => toggle.mutate(i)} disabled={toggle.isPending} aria-label={`${i.isActive ? 'Deactivate' : 'Activate'} ${i.name}`} title={i.isActive ? 'Deactivate' : 'Activate'}
                  className={cn('relative h-5 w-9 shrink-0 rounded-full transition', i.isActive ? 'bg-brand' : 'bg-ink/25')} role="switch" aria-checked={i.isActive}><span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition', i.isActive ? 'left-[18px]' : 'left-0.5')} /></button>
                <button type="button" onClick={() => open(i)} aria-label={`Edit ${i.name}`} className="rounded-lg p-1.5 text-ink-muted hover:bg-ink/5 hover:text-ink"><Pencil className="h-4 w-4" /></button>
                <button type="button" onClick={() => setDeleting(i)} aria-label={`Delete ${i.name}`} className="rounded-lg p-1.5 text-ink-muted hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
              </li>
            );
          })}
        </ul>
      </QueryBoundary>

      <Modal open={editing !== null} onClose={() => !save.isPending && setEditing(null)} title={editing === 'new' ? `Add ${noun.toLowerCase()}` : `Edit ${noun.toLowerCase()}`}
        footer={<><Button variant="secondary" onClick={() => setEditing(null)} disabled={save.isPending}>Cancel</Button><Button onClick={submit} loading={save.isPending}>Save</Button></>}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
          {fields.map((f) => <TextInput key={f.key} label={f.label} type={f.type ?? 'text'} required={f.required} maxLength={f.max} value={values[f.key] ?? ''} onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} disabled={save.isPending} />)}
          {formError && <Alert kind="error">{formError}</Alert>}
          <button type="submit" className="sr-only">Save</button>
        </form>
      </Modal>
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={() => deleting && remove.mutate(deleting)} loading={remove.isPending} variant="danger" confirmLabel="Delete" title={`Delete ${noun.toLowerCase()}?`}
        message={<>“{deleting?.name}” will be permanently removed. If it is used by reports, deletion is blocked and you should deactivate it instead.</>} />
    </div>
  );
}
