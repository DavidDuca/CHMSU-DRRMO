import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../utils/ApiError';
import { generateHazardSuggestions } from '../services/hazardAnalysis';

const categories = [{ id: 'category-1', name: 'Electrical Hazard' }];
const suggestions = { title: 'Exposed wiring', description: 'Electrical wires are visibly exposed near the doorway.', categoryId: 'category-1' };

function providerResponse(output: unknown, status = 200) {
  return new Response(JSON.stringify(output), { status, headers: { 'Content-Type': 'application/json' } });
}

afterEach(() => vi.unstubAllGlobals());

describe('Gemini hazard analysis', () => {
  it('sends one inline image without interaction storage and validates the structured suggestions', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(providerResponse({
      steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(suggestions) }] }],
    }));
    vi.stubGlobal('fetch', request);
    const image = Buffer.from('fake-png-data');

    await expect(generateHazardSuggestions(image, 'image/png', categories, 'test-key')).resolves.toEqual(suggestions);

    const [url, options] = request.mock.calls[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/interactions');
    expect(options?.headers).toMatchObject({ 'x-goog-api-key': 'test-key' });
    const body = JSON.parse(String(options?.body));
    expect(body).toMatchObject({ model: 'gemini-3.5-flash-lite', store: false });
    expect(body.input[1]).toEqual({ type: 'image', data: image.toString('base64'), mime_type: 'image/png' });
    expect(body.response_format.schema.properties.categoryId.enum).toEqual(['category-1', '']);
  });

  it('rejects category IDs that were not supplied to the model', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(providerResponse({
      output_text: JSON.stringify({ ...suggestions, categoryId: 'unknown-category' }),
    }));
    vi.stubGlobal('fetch', request);

    await expect(generateHazardSuggestions(Buffer.from('image'), 'image/jpeg', categories, 'test-key'))
      .rejects.toMatchObject({ statusCode: 502, code: 'AI_INVALID_RESPONSE' });
  });

  it('surfaces provider rate limits as a retryable service-unavailable error', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(providerResponse({ error: 'rate limited' }, 429));
    vi.stubGlobal('fetch', request);

    await expect(generateHazardSuggestions(Buffer.from('image'), 'image/jpeg', categories, 'test-key'))
      .rejects.toMatchObject({ statusCode: 503, code: 'AI_PROVIDER_ERROR' });
  });

  it('does not make provider calls when no key is configured', async () => {
    const request = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', request);

    await expect(generateHazardSuggestions(Buffer.from('image'), 'image/jpeg', categories, ''))
      .rejects.toBeInstanceOf(ApiError);
    expect(request).not.toHaveBeenCalled();
  });
});
