import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, Info, Sparkles, UserRound } from 'lucide-react';
import { Card, PageHeader } from '../../components/Cards';
import { Button } from '../../components/Button';
import { SelectInput, TextArea, TextInput } from '../../components/Form';
import { LocationSelect } from '../../components/LocationSelect';
import { ImageUploader } from '../../components/ImageUploader';
import { Alert, ErrorState, Spinner } from '../../components/Feedback';
import { useCategories, useUploadConfig } from '../../hooks/useLookups';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { reportApi } from '../../services/endpoints';
import { ApiClientError, toApiError } from '../../services/api';

export const hazardSchema = z.object({
  title: z.string().trim().min(5, 'Title must be at least 5 characters').max(150, 'Title must be at most 150 characters'),
  categoryId: z.string().min(1, 'Choose a hazard category'),
  description: z.string().trim().min(10, 'Describe the hazard in at least 10 characters').max(3000, 'Description must be at most 3000 characters'),
  buildingId: z.string().min(1, 'Choose a building'),
  floorId: z.string().min(1, 'Choose a floor'),
  roomId: z.string().min(1, 'Choose a room'),
});
type Form = z.infer<typeof hazardSchema>;
const FIELDS: (keyof Form)[] = ['title', 'categoryId', 'description', 'buildingId', 'floorId', 'roomId'];

export default function SubmitHazardPage() {
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const categories = useCategories();
  const config = useUploadConfig();
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoError, setPhotoError] = useState('');
  const [progress, setProgress] = useState(0);
  const [formError, setFormError] = useState('');
  const [aiError, setAiError] = useState('');
  const [aiSuggestionsAdded, setAiSuggestionsAdded] = useState(false);
  const [done, setDone] = useState<{ id: string; referenceNumber: string } | null>(null);

  const { register, control, handleSubmit, reset, setError, watch, setValue, formState: { errors } } = useForm<Form>({
    resolver: zodResolver(hazardSchema), defaultValues: { title: '', categoryId: '', description: '', buildingId: '', floorId: '', roomId: '' },
  });
  const description = watch('description') ?? '';

  const analyzePhoto = useMutation({
    mutationFn: (photo: File) => reportApi.analyzePhoto(photo),
    onSuccess: (suggestions) => {
      if (suggestions.title) setValue('title', suggestions.title, { shouldDirty: true });
      if (suggestions.categoryId) setValue('categoryId', suggestions.categoryId, { shouldDirty: true });
      if (suggestions.description) setValue('description', suggestions.description, { shouldDirty: true });
      setAiSuggestionsAdded(true);
      setAiError('');
    },
    onError: (e) => {
      setAiError(toApiError(e).message);
      setAiSuggestionsAdded(false);
    },
  });

  const submit = useMutation({
    mutationFn: (v: Form) => reportApi.submit({ ...v, photos }, setProgress),
    onSuccess: (r) => {
      setDone({ id: r.id, referenceNumber: r.referenceNumber });
      void qc.invalidateQueries({ queryKey: ['student-dashboard'] });
      void qc.invalidateQueries({ queryKey: ['my-reports'] });
    },
    onError: (e) => {
      const err = toApiError(e);
      setFormError(err.message);
      // Surface server-side field problems next to the field
      Object.entries(err.fieldErrors).forEach(([k, m]) => { if ((FIELDS as string[]).includes(k)) setError(k as keyof Form, { message: m }); });
      toast.error(err.message);
    },
  });

  const photoProblem = () => (photos.length === 0 ? 'Add at least one photo as evidence.' : '');
  const onSubmit = handleSubmit(
    (v) => {
      setFormError('');
      const problem = photoProblem();
      setPhotoError(problem);
      if (problem) return;
      setProgress(0);
      submit.mutate(v);
    },
    // Show every problem at once (including the photo) instead of revealing it only after the other fields are fixed
    () => setPhotoError(photoProblem()),
  );

  if (config.isLoading || categories.isLoading) return <><PageHeader title="Report a hazard" /><Spinner /></>;
  if (config.isError || categories.isError) return <><PageHeader title="Report a hazard" /><Card><ErrorState error={config.error ?? categories.error} onRetry={() => { void config.refetch(); void categories.refetch(); }} /></Card></>;

  if (done) {
    return (
      <>
        <PageHeader title="Report submitted" />
        <Card strong className="mx-auto max-w-xl text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-brand-soft text-brand"><CheckCircle2 className="h-9 w-9" aria-hidden /></div>
          <h2 className="mt-4 text-xl font-bold text-ink">Thank you for reporting this hazard</h2>
          <p className="mt-2 text-sm text-ink-muted">DRRMO has received your report. Keep your reference number to follow its progress.</p>
          <p className="mx-auto mt-4 w-fit rounded-xl bg-brand-soft px-5 py-3 font-mono text-lg font-bold tracking-wide text-brand-dark" data-testid="reference-number">{done.referenceNumber}</p>
          <p className="mt-3 text-xs text-ink-muted">A confirmation was also sent to {user?.email}.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Link to={`/student/reports/${done.id}`} className="btn btn-primary">Track this report</Link>
            <Button variant="secondary" onClick={() => { setDone(null); setPhotos([]); setProgress(0); reset(); }}>Submit another</Button>
          </div>
        </Card>
      </>
    );
  }

  const rules = { maxFiles: config.data!.maxImages, maxSizeMb: config.data!.maxImageSizeMb, allowedTypes: config.data!.allowedTypes };
  const busy = submit.isPending;
  const locked = busy || analyzePhoto.isPending;

  return (
    <>
      <PageHeader title="Report a hazard" subtitle="Tell DRRMO what you found and where. Verified hazards are shared with the campus." />
      <form onSubmit={(e) => void onSubmit(e)} noValidate className="grid gap-5 lg:grid-cols-[1fr_18rem]">
        <Card strong className="space-y-5">
          <ImageUploader required files={photos} onChange={(f) => {
            setPhotos(f);
            setAiError('');
            setAiSuggestionsAdded(false);
            if (f.length) setPhotoError('');
          }} rules={rules} disabled={locked} error={photoError} />

          <section className="space-y-3 rounded-2xl border border-brand/20 bg-brand-soft/40 p-4" aria-labelledby="ai-analysis-heading">
            <h2 id="ai-analysis-heading" className="flex items-center gap-2 text-sm font-semibold text-ink"><Sparkles className="h-4 w-4 text-brand" aria-hidden />Analyze with AI</h2>
            <p className="text-xs leading-relaxed text-ink-muted">
              Optional: when you click the button, only the first selected photo is sent to Google Gemini (free tier) for suggestions. Google may use free-tier submissions to improve its services. Review and edit suggestions before submitting; AI will not fill in your location.
            </p>
            <Button type="button" variant="secondary" loading={analyzePhoto.isPending}
              disabled={!photos.length || !config.data!.aiAnalysisEnabled || busy}
              onClick={() => {
                setAiError('');
                setAiSuggestionsAdded(false);
                if (photos[0]) analyzePhoto.mutate(photos[0]);
              }}>
              Analyze with AI
            </Button>
            {!config.data!.aiAnalysisEnabled && <p className="text-xs text-ink-muted">AI analysis is not configured on this server. You can still submit your report normally.</p>}
            {aiError && <Alert kind="error" title="AI analysis failed">{aiError}</Alert>}
            {aiSuggestionsAdded && <Alert kind="success">Suggestions were added to the title, category, and description where available. Review and edit them before submitting.</Alert>}
          </section>

          <TextInput label="Hazard title" required maxLength={150} placeholder="e.g. Exposed wiring near the entrance" disabled={locked} error={errors.title?.message} {...register('title')} />
          <SelectInput label="Hazard category" required disabled={locked} placeholder="Select a category" error={errors.categoryId?.message} options={(categories.data ?? []).map((c) => ({ value: c.id, label: c.name }))} {...register('categoryId')} />
          <TextArea label="Description" required rows={5} maxLength={3000} disabled={locked} placeholder="What is the hazard, how severe does it look, and has anyone been affected?" error={errors.description?.message} hint={`${description.length}/3000`} {...register('description')} />

          <fieldset className="space-y-3" disabled={locked}>
            <legend className="text-sm font-semibold text-ink">Location</legend>
            <Controller control={control} name="buildingId" render={() => (
              <LocationSelect required disabled={locked} value={{ buildingId: watch('buildingId'), floorId: watch('floorId'), roomId: watch('roomId') }}
                errors={{ buildingId: errors.buildingId?.message, floorId: errors.floorId?.message, roomId: errors.roomId?.message }}
                onChange={(v) => { (['buildingId', 'floorId', 'roomId'] as const).forEach((k) => setValue(k, v[k], { shouldValidate: !!errors[k] })); }} />
            )} />
          </fieldset>

          {busy && (
            <div role="status" aria-live="polite">
              <div className="mb-1 flex justify-between text-xs font-medium text-ink-muted"><span>{progress < 100 ? 'Uploading photos…' : 'Saving your report…'}</span><span>{progress}%</span></div>
              <div className="h-2 overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${progress}%` }} /></div>
            </div>
          )}
          {formError && !busy && <Alert kind="error" title="Your report was not submitted">{formError}</Alert>}

          <div className="flex flex-wrap justify-end gap-2">
            <Link to="/student/reports" className="btn btn-secondary" aria-disabled={locked}>Cancel</Link>
            <Button type="submit" loading={busy} disabled={analyzePhoto.isPending}>Submit report</Button>
          </div>
        </Card>

        <aside className="space-y-4" aria-label="Submission details">
          <Card>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink"><UserRound className="h-4 w-4 text-brand" aria-hidden /> Reporter</h2>
            <p className="text-sm font-medium text-ink">{user?.fullName}</p>
            <p className="text-xs text-ink-muted">{user?.email}</p>
            {user?.studentId && <p className="mt-1 font-mono text-xs text-ink-muted">{user.studentId}</p>}
            <p className="mt-3 text-xs text-ink-muted">Filled in automatically from your account.</p>
          </Card>
          <Card>
            <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink"><Clock className="h-4 w-4 text-brand" aria-hidden /> Date and time</h2>
            <p className="text-xs leading-relaxed text-ink-muted">Recorded automatically when you submit. You do not need to enter it.</p>
          </Card>
          <Alert kind="info"><span className="flex gap-2"><Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />In an emergency, contact campus security or emergency services first. This form is not monitored around the clock.</span></Alert>
        </aside>
      </form>
    </>
  );
}

export type { ApiClientError };
