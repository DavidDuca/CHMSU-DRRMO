import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InstallAppButton } from '../components/InstallAppButton';

const originalUserAgent = navigator.userAgent;
afterEach(() => {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: originalUserAgent });
});

describe('InstallAppButton', () => {
  it('explains how iOS users add the app to their home screen', async () => {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' });
    const user = userEvent.setup();
    render(<InstallAppButton />);

    await user.click(screen.getByRole('button', { name: /install app/i }));

    expect(screen.getByRole('status')).toHaveTextContent(/Safari.*Share.*Add to Home Screen/i);
  });

  it('uses the browser install prompt when available', async () => {
    const user = userEvent.setup();
    const prompt = vi.fn().mockResolvedValue(undefined);
    const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: 'accepted'; platform: string }>;
    };
    Object.assign(event, { prompt, userChoice: Promise.resolve({ outcome: 'accepted' as const, platform: 'web' }) });
    render(<InstallAppButton />);
    await act(async () => { window.dispatchEvent(event); });

    await user.click(screen.getByRole('button', { name: /install app/i }));

    expect(prompt).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: /install app/i })).not.toBeInTheDocument();
  });
});
