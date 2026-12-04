import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  applyLlmCategorizationSettings,
  type GlobalPrefsApi,
  type LlmCategorizationSettingsFile,
} from '../llm-settings.js';
import { logger } from '../logger.js';

vi.mock('node:fs/promises', () => ({
  readFile: vi.fn(),
}));

vi.mock('../logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

const { readFile } = await import('node:fs/promises');
const mockedReadFile = vi.mocked(readFile);

const fakeApi: GlobalPrefsApi = {
  send: vi.fn<
    (name: 'save-global-prefs', args?: LlmCategorizationSettingsFile) => Promise<unknown>
  >(),
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('applyLlmCategorizationSettings', () => {
  it('sends every recognized key from the file as global preferences', async () => {
    mockedReadFile.mockResolvedValueOnce(
      JSON.stringify({
        llmCategorizationEnabled: true,
        llmCategorizeOnIngest: true,
        llmCategorizationModel: 'google/gemini-3.5-flash-lite',
        llmCategorizationEmbeddingModel: 'openai/text-embedding-3-small',
        llmCategorizationTemperature: null,
        llmCategorizationMaxTokens: 2000,
        llmCategorizationMinConfidence: 0.8,
      }),
    );

    await applyLlmCategorizationSettings(fakeApi, '/app/settings.json');

    expect(fakeApi.send).toHaveBeenCalledWith('save-global-prefs', {
      llmCategorizationEnabled: true,
      llmCategorizeOnIngest: true,
      llmCategorizationModel: 'google/gemini-3.5-flash-lite',
      llmCategorizationEmbeddingModel: 'openai/text-embedding-3-small',
      llmCategorizationTemperature: null,
      llmCategorizationMaxTokens: 2000,
      llmCategorizationMinConfidence: 0.8,
    });
    expect(logger.info).toHaveBeenCalledWith(
      'Applied LLM categorization settings from /app/settings.json.',
    );
  });

  it('applies a partial file with only the keys it sets', async () => {
    mockedReadFile.mockResolvedValueOnce(JSON.stringify({ llmCategorizationMinConfidence: 0.8 }));

    await applyLlmCategorizationSettings(fakeApi, '/app/settings.json');

    expect(fakeApi.send).toHaveBeenCalledWith('save-global-prefs', {
      llmCategorizationMinConfidence: 0.8,
    });
  });

  it('drops unknown keys with a warning instead of sending them', async () => {
    mockedReadFile.mockResolvedValueOnce(
      JSON.stringify({
        llmCategorizationMinConfidence: 0.8,
        llmCategorizationApiKey: 'never-sent',
        someFutureSetting: true,
      }),
    );

    await applyLlmCategorizationSettings(fakeApi, '/app/settings.json');

    expect(fakeApi.send).toHaveBeenCalledWith('save-global-prefs', {
      llmCategorizationMinConfidence: 0.8,
    });
    expect(logger.warn).toHaveBeenCalledWith(
      {
        unknownKeys: ['llmCategorizationApiKey', 'someFutureSetting'],
      },
      expect.stringContaining('unknown LLM categorization settings keys'),
    );
  });

  it('sends nothing when the file holds no recognized key', async () => {
    mockedReadFile.mockResolvedValueOnce(JSON.stringify({ someFutureSetting: 1 }));

    await applyLlmCategorizationSettings(fakeApi, '/app/settings.json');

    expect(fakeApi.send).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      { settingsPath: '/app/settings.json' },
      expect.stringContaining('No recognized LLM categorization settings'),
    );
  });

  it('fails loudly on invalid JSON', async () => {
    mockedReadFile.mockResolvedValueOnce('{not json');

    await expect(applyLlmCategorizationSettings(fakeApi, '/app/settings.json')).rejects.toThrow();

    expect(fakeApi.send).not.toHaveBeenCalled();
  });

  it('fails loudly when the file is not a JSON object', async () => {
    mockedReadFile.mockResolvedValueOnce(JSON.stringify([1, 2]));

    await expect(applyLlmCategorizationSettings(fakeApi, '/app/settings.json')).rejects.toThrow(
      'must be a JSON object of global preferences',
    );

    expect(fakeApi.send).not.toHaveBeenCalled();
  });
});
