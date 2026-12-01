import { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../context/ToastContext';
import type { User } from '../types/api';

export function renderWithProviders(ui: ReactElement, { route = '/' }: { route?: string } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

export const makeUser = (o: Partial<User> = {}): User => ({
  id: 'u1', fullName: 'Juan Dela Cruz', email: 'juan@example.com', profileImage: null, studentId: '2023-0001', role: 'student', verificationStatus: 'verified',
  verificationNote: null, accountStatus: 'active', canSubmitReports: false, permissions: ['report:submit'], lastLogin: null, createdAt: null, ...o,
});

export const png = (name = 'photo.png', size = 1024) => new File([new Uint8Array(size)], name, { type: 'image/png', lastModified: 1 });
