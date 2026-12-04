import { readFile } from 'node:fs/promises';

import { logger } from './logger.js';

/**
 * The global preferences that configure the LLM categorization stack inside
 * loot-core. These are the same keys the Actual settings page saves as global
 * preferences (`GlobalPrefs`); they configure the process that calls the
 * models, so the sync container applies them to each API session it opens.
 *
 * The OpenRouter API key is deliberately absent: it is read from this
 * process's environment (`ACTUAL__OPENROUTER_API_KEY`) and is never stored in
 * a settings file.
 */
export const LLM_CATEGORIZATION_SETTING_KEYS = [
  'llmCategorizationEnabled',
  'llmCategorizeOnIngest',
  'llmCategorizationModel',
  'llmCategorizationEmbeddingModel',
  'llmCategorizationTemperature',
  'llmCategorizationMaxTokens',
  'llmCategorizationMinConfidence',
] as const;

export type LlmCategorizationSettingKey = (typeof LLM_CATEGORIZATION_SETTING_KEYS)[number];

export type LlmCategorizationSettingsFile = Partial<{
  llmCategorizationEnabled: boolean;
  llmCategorizeOnIngest: boolean;
  llmCategorizationModel: string;
  llmCategorizationEmbeddingModel: string;
  llmCategorizationTemperature: number | null;
  llmCategorizationMaxTokens: number | null;
  llmCategorizationMinConfidence: number | null;
}>;

/** The slice of the Actual API handle that applies global preferences. */
export interface GlobalPrefsApi {
  send(name: 'save-global-prefs', args?: LlmCategorizationSettingsFile): Promise<unknown>;
}

/**
 * Read one settings file and apply it as the running process's global LLM
 * categorization preferences.
 *
 * Unrecognized keys are ignored with a warning (they may belong to a newer
 * Actual version) while recognized keys are passed through untouched — a type
 * or range error on a value surfaces later from the stack's own resolution,
 * which is also how the settings page behaves. Anything wrong with the file
 * itself (unreadable, not JSON, not an object) throws: a broken settings file
 * is a real misconfiguration and must not be silently skipped.
 *
 * The API handler that applies the preferences also rebuilds the running
 * categorization stack, so the settings take effect for the sync run without
 * a restart.
 */
export async function applyLlmCategorizationSettings(
  api: GlobalPrefsApi,
  settingsPath: string,
): Promise<void> {
  const contents = await readFile(settingsPath, 'utf8');
  const parsed: unknown = JSON.parse(contents);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Settings file ${settingsPath} must be a JSON object of global preferences.`);
  }

  const settings = parsed as Record<string, unknown>;
  const unknownKeys = Object.keys(settings).filter(
    (key) => !LLM_CATEGORIZATION_SETTING_KEYS.includes(key as LlmCategorizationSettingKey),
  );
  if (unknownKeys.length > 0) {
    logger.warn(
      { unknownKeys },
      `Ignoring unknown LLM categorization settings keys in ${settingsPath}.`,
    );
  }

  const prefs: Record<string, unknown> = {};
  for (const key of LLM_CATEGORIZATION_SETTING_KEYS) {
    if (key in settings) {
      prefs[key] = settings[key];
    }
  }

  if (Object.keys(prefs).length === 0) {
    logger.warn(
      { settingsPath },
      'No recognized LLM categorization settings found; nothing to apply.',
    );
    return;
  }

  await api.send('save-global-prefs', prefs as LlmCategorizationSettingsFile);
  logger.info(`Applied LLM categorization settings from ${settingsPath}.`);
}
