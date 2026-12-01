import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import { Button } from './Button';
import { TextInput, SelectInput } from './Form';
import { LocationSelect } from './LocationSelect';
import { useCategories, useUnits } from '../hooks/useLookups';
import { useDebounce } from '../hooks/useDebounce';
import { REPORT_STATUSES, SEVERITIES, SEVERITY_LABEL, SORT_OPTIONS_STAFF, SORT_OPTIONS_STUDENT, STATUS_LABEL } from '../utils/constants';
import { cn } from '../utils/cn';

export type FilterVariant = 'student' | 'staff' | 'public';

export const FILTER_KEYS: Record<FilterVariant, readonly string[]> = {
  student: ['q', 'categoryId', 'severity', 'status', 'buildingId', 'floorId', 'roomId', 'submittedFrom', 'submittedTo', 'sort'],
  public: ['q', 'categoryId', 'severity', 'status', 'buildingId', 'floorId', 'roomId', 'verifiedFrom', 'verifiedTo', 'sort'],
  staff: ['q', 'categoryId', 'severity', 'status', 'reviewOutcome', 'buildingId', 'floorId', 'roomId', 'reporterQ', 'responsibleUnitId', 'submittedFrom', 'submittedTo', 'verifiedFrom', 'verifiedTo', 'updatedFrom', 'updatedTo', 'sort'],
};

interface Props {
  variant: FilterVariant;
  filters: Record<string, string>;
  onChange: (patch: Record<string, string>) => void;
  onReset: () => void;
  activeCount: number;
  /** Hide the status filter when the page itself is already scoped to a status (e.g. "In Progress"). */
  hideStatus?: boolean;
}

export function ReportFilters({ variant, filters, onChange, onReset, activeCount, hideStatus }: Props) {
  const categories = useCategories();
  const units = useUnits();
  const [more, setMore] = useState(false);

  // Debounced keyword box, kept in sync with the URL. Refs avoid re-running the effects when the parent re-renders.
  const [q, setQ] = useState(filters.q ?? '');
  const debounced = useDebounce(q, 350);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const urlQ = useRef(filters.q ?? '');
  urlQ.current = filters.q ?? '';
  const typed = useRef(q);
  typed.current = q;
  useEffect(() => { if (debounced.trim() !== urlQ.current) onChangeRef.current({ q: debounced.trim() }); }, [debounced]);
  // "Clear filters" empties the URL: also empty the box
  useEffect(() => { if ((filters.q ?? '') === '' && typed.current.trim() !== '' && debounced.trim() === '') setQ(''); }, [filters.q, debounced]);

  const statusValues = variant === 'public' ? (['verified', 'in_progress', 'resolved'] as const) : REPORT_STATUSES;
  const statusOptions = [
    ...statusValues.map((s) => ({ value: s, label: STATUS_LABEL[s] })),
    ...(variant === 'staff' ? [{ value: 'rejected', label: 'Rejected' }] : []),
  ];
  const statusValue = filters.reviewOutcome === 'rejected' ? 'rejected' : filters.status ?? '';
  const sortOptions = variant === 'staff' ? SORT_OPTIONS_STAFF : SORT_OPTIONS_STUDENT;
  const dateFrom = variant === 'public' ? 'verifiedFrom' : 'submittedFrom';
  const dateTo = variant === 'public' ? 'verifiedTo' : 'submittedTo';
  const dateLabel = variant === 'public' ? 'Verified' : 'Submitted';

  return (
    <section className="glass p-4 sm:p-5" aria-label="Search and filter">
      <div className="grid gap-4 md:grid-cols-[1fr_14rem]">
        <div className="relative">
          <TextInput label="Search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Keyword, title, description, or reference no." className="pl-10" />
          <Search className="pointer-events-none absolute left-3.5 top-[2.45rem] h-4 w-4 text-ink-muted" aria-hidden />
        </div>
        <SelectInput label="Sort by" value={filters.sort || 'newest'} options={sortOptions} onChange={(e) => onChange({ sort: e.target.value === 'newest' ? '' : e.target.value })} />
      </div>

      <div className={cn('mt-4 grid gap-4 sm:grid-cols-2', hideStatus ? 'lg:grid-cols-2' : 'lg:grid-cols-3')}>
        <SelectInput label="Category" value={filters.categoryId} placeholder="All categories" options={(categories.data ?? []).map((c) => ({ value: c.id, label: c.name }))} onChange={(e) => onChange({ categoryId: e.target.value })} />
        <SelectInput label="Severity" value={filters.severity} placeholder="All severities" options={SEVERITIES.map((s) => ({ value: s, label: SEVERITY_LABEL[s] }))} onChange={(e) => onChange({ severity: e.target.value })} />
        {!hideStatus && (
          <SelectInput label="Status" value={statusValue} placeholder="All statuses" options={statusOptions}
            onChange={(e) => (e.target.value === 'rejected' ? onChange({ status: '', reviewOutcome: 'rejected' }) : onChange({ status: e.target.value, reviewOutcome: '' }))} />
        )}
      </div>

      <LocationSelect filterMode className="mt-4" value={{ buildingId: filters.buildingId ?? '', floorId: filters.floorId ?? '', roomId: filters.roomId ?? '' }} onChange={(v) => onChange({ ...v })} />

      <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-dark">
        <ChevronDown className={cn('h-4 w-4 transition', more && 'rotate-180')} aria-hidden /> {more ? 'Fewer filters' : 'More filters'}
      </button>

      {more && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <TextInput label={`${dateLabel} from`} type="date" value={filters[dateFrom] ?? ''} max={filters[dateTo] || undefined} onChange={(e) => onChange({ [dateFrom]: e.target.value })} />
          <TextInput label={`${dateLabel} to`} type="date" value={filters[dateTo] ?? ''} min={filters[dateFrom] || undefined} onChange={(e) => onChange({ [dateTo]: e.target.value })} />
          {variant === 'staff' && (
            <>
              <TextInput label="Reporter" placeholder="Name, email, or Student ID" value={filters.reporterQ ?? ''} onChange={(e) => onChange({ reporterQ: e.target.value })} />
              <SelectInput label="Responsible unit" value={filters.responsibleUnitId} placeholder="All units" options={(units.data ?? []).map((u) => ({ value: u.id, label: u.name }))} onChange={(e) => onChange({ responsibleUnitId: e.target.value })} />
              <TextInput label="Verified from" type="date" value={filters.verifiedFrom ?? ''} onChange={(e) => onChange({ verifiedFrom: e.target.value })} />
              <TextInput label="Verified to" type="date" value={filters.verifiedTo ?? ''} onChange={(e) => onChange({ verifiedTo: e.target.value })} />
              <TextInput label="Last updated from" type="date" value={filters.updatedFrom ?? ''} onChange={(e) => onChange({ updatedFrom: e.target.value })} />
              <TextInput label="Last updated to" type="date" value={filters.updatedTo ?? ''} onChange={(e) => onChange({ updatedTo: e.target.value })} />
            </>
          )}
        </div>
      )}

      {activeCount > 0 && (
        <div className="mt-4 flex justify-end">
          <Button variant="ghost" size="sm" onClick={() => { setQ(''); onReset(); }}><X className="h-3.5 w-3.5" aria-hidden /> Clear {activeCount} filter{activeCount === 1 ? '' : 's'}</Button>
        </div>
      )}
    </section>
  );
}
