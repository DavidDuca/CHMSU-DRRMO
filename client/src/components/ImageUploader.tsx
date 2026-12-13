import { DragEvent, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Camera, ImagePlus, X } from 'lucide-react';
import { formatBytes } from '../utils/format';
import { cn } from '../utils/cn';

export interface UploadRules { maxFiles: number; maxSizeMb: number; allowedTypes: string[] }

/** Pure validation, exported for tests: returns accepted files plus human-readable rejection messages. */
export function validateImages(existing: File[], incoming: File[], rules: UploadRules): { accepted: File[]; errors: string[] } {
  const errors: string[] = [];
  const accepted: File[] = [];
  const key = (f: File) => `${f.name}:${f.size}:${f.lastModified}`;
  const seen = new Set(existing.map(key));
  for (const f of incoming) {
    if (!rules.allowedTypes.includes(f.type)) errors.push(`"${f.name}" is not a supported image (use JPEG, PNG, or WebP).`);
    else if (f.size > rules.maxSizeMb * 1024 * 1024) errors.push(`"${f.name}" is ${formatBytes(f.size)}; the limit is ${rules.maxSizeMb} MB per photo.`);
    else if (seen.has(key(f))) errors.push(`"${f.name}" was already added.`);
    else if (existing.length + accepted.length >= rules.maxFiles) { errors.push(`You can attach at most ${rules.maxFiles} photos.`); break; }
    else { accepted.push(f); seen.add(key(f)); }
  }
  return { accepted, errors: [...new Set(errors)] };
}

interface Props { files: File[]; onChange: (f: File[]) => void; rules: UploadRules; disabled?: boolean; error?: string; label?: string; required?: boolean }

export function ImageUploader({ files, onChange, rules, disabled, error, label = 'Photo evidence', required }: Props) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);

  const previews = useMemo(() => files.map((f) => ({ file: f, url: URL.createObjectURL(f) })), [files]);
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.url)), [previews]);

  const add = (list: FileList | File[] | null) => {
    if (!list) return;
    const { accepted, errors } = validateImages(files, Array.from(list), rules);
    setProblems(errors);
    if (accepted.length) onChange([...files, ...accepted]);
    if (input.current) input.current.value = '';
    if (cameraInput.current) cameraInput.current.value = '';
  };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDragging(false); if (!disabled) add(e.dataTransfer.files); };
  const full = files.length >= rules.maxFiles;

  return (
    <div>
      <label htmlFor={inputId} className="label">{label}{required && <span className="ml-0.5 text-red-600" aria-hidden> *</span>}</label>
      <div onDragOver={(e) => { e.preventDefault(); if (!disabled) setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}
        className={cn('rounded-2xl border-2 border-dashed p-4 text-center transition', dragging ? 'border-brand bg-brand-soft' : 'border-ink/20 bg-white/60', error && 'border-red-400', disabled && 'opacity-60')}>
        <input ref={input} id={inputId} type="file" multiple accept={rules.allowedTypes.join(',')} className="sr-only" disabled={disabled || full} onChange={(e) => add(e.target.files)} aria-describedby={`${inputId}-help`} />
        <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="sr-only" disabled={disabled || full} onChange={(e) => add(e.target.files)} aria-label="Take a photo" />
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" disabled={disabled || full} onClick={() => input.current?.click()} className="flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium text-brand hover:bg-brand-soft disabled:cursor-not-allowed disabled:text-ink-muted">
            <ImagePlus className="h-5 w-5" aria-hidden />
            {full ? 'Photo limit reached' : 'Upload a photo'}
          </button>
          <button type="button" disabled={disabled || full} onClick={() => cameraInput.current?.click()} className="flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium text-brand hover:bg-brand-soft disabled:cursor-not-allowed disabled:text-ink-muted">
            <Camera className="h-5 w-5" aria-hidden />
            {full ? 'Photo limit reached' : 'Take a photo'}
          </button>
        </div>
        <p id={`${inputId}-help`} className="mt-1 text-xs text-ink-muted">JPEG, PNG, or WebP · up to {rules.maxFiles} photos · {rules.maxSizeMb} MB each · {files.length}/{rules.maxFiles} added</p>
      </div>

      {(error || problems.length > 0) && (
        <ul role="alert" className="mt-2 space-y-1 text-xs font-medium text-red-600">
          {error && <li>{error}</li>}
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}

      {previews.length > 0 && (
        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4" aria-label="Selected photos">
          {previews.map(({ file, url }, i) => (
            <li key={`${file.name}-${i}`} className="group relative overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-black/10">
              <img src={url} alt={`Preview of ${file.name}`} className="aspect-square w-full object-cover" />
              <div className="truncate px-2 py-1 text-[11px] text-ink-muted">{file.name} · {formatBytes(file.size)}</div>
              <button type="button" disabled={disabled} onClick={() => onChange(files.filter((_, idx) => idx !== i))} aria-label={`Remove ${file.name}`}
                className="absolute right-1.5 top-1.5 rounded-full bg-black/65 p-1 text-white hover:bg-red-600 focus-visible:bg-red-600"><X className="h-3.5 w-3.5" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
