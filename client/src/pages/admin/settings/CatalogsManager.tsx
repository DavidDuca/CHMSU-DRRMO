import { useQuery } from '@tanstack/react-query';
import { CatalogItem, CatalogList } from './CatalogList';
import { lookupApi } from '../../../services/endpoints';

export function CategoriesManager() {
  const q = useQuery({ queryKey: ['lookup', 'categories', true], queryFn: () => lookupApi.categories(true) });
  return (
    <CatalogList kind="categories" noun="Category" title="Hazard categories" items={q.data as CatalogItem[] | undefined} isLoading={q.isLoading} isError={q.isError} error={q.error} refetch={() => void q.refetch()}
      fields={[{ key: 'name', label: 'Category name', required: true, max: 100 }, { key: 'description', label: 'Description (optional)', max: 500 }]} subtitle={(i) => (i.description as string | null) ?? undefined} />
  );
}

export function UnitsManager() {
  const q = useQuery({ queryKey: ['lookup', 'units', true], queryFn: () => lookupApi.units(true) });
  return (
    <CatalogList kind="units" noun="Responsible unit" title="Responsible units" items={q.data as CatalogItem[] | undefined} isLoading={q.isLoading} isError={q.isError} error={q.error} refetch={() => void q.refetch()}
      fields={[{ key: 'name', label: 'Unit name', required: true, max: 150 }, { key: 'description', label: 'Description (optional)', max: 500 }, { key: 'contactEmail', label: 'Contact email (optional)', type: 'email' }]}
      subtitle={(i) => (i.contactEmail as string | null) ?? (i.description as string | null) ?? undefined} />
  );
}
