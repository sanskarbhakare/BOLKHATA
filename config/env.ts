import dotenv from 'dotenv';

dotenv.config();

export const ENV_PLACEHOLDERS = {
  SARVAM_API_KEY: 'PASTE_YOUR_SARVAM_API_KEY_HERE',
  SUPABASE_URL: 'PASTE_YOUR_SUPABASE_URL_HERE',
  SUPABASE_ANON_KEY: 'PASTE_YOUR_SUPABASE_ANON_KEY_HERE',
  SUPABASE_SERVICE_ROLE_KEY: 'PASTE_YOUR_SUPABASE_SERVICE_ROLE_KEY_HERE',
} as const;

function readEnv(key: keyof typeof ENV_PLACEHOLDERS): string {
  return (process.env[key] ?? '').trim();
}

function isConfiguredValue(value: string, placeholder: string): boolean {
  if (!value) return false;
  if (value === placeholder) return false;
  if (value.startsWith('PASTE_YOUR_')) return false;
  return true;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export interface ServerConfig {
  port: number;
  nodeEnv: string;
  sarvamApiKey: string;
  sarvamSttModel: string;
  sarvamLlmModel: string;
  sarvamTtsModel: string;
  sarvamTtsSpeaker: string;
  sarvamTranslateModel: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
}

/**
 * Reads all backend secrets and model names strictly from environment variables.
 * Never imported in frontend code.
 */
export function getServerConfig(): ServerConfig {
  const rawPort = Number.parseInt(process.env.PORT ?? '3000', 10);
  const port = Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 3000;

  return {
    port,
    nodeEnv: process.env.NODE_ENV ?? 'development',
    sarvamApiKey: readEnv('SARVAM_API_KEY'),
    sarvamSttModel: (process.env.SARVAM_STT_MODEL ?? '').trim() || 'saaras:v4',
    sarvamLlmModel: (process.env.SARVAM_LLM_MODEL ?? '').trim() || 'sarvam-105b',
    sarvamTtsModel: (process.env.SARVAM_TTS_MODEL ?? '').trim() || 'bulbul:v3',
    sarvamTtsSpeaker: (process.env.SARVAM_TTS_SPEAKER ?? '').trim() || 'shubh',
    sarvamTranslateModel:
      (process.env.SARVAM_TRANSLATE_MODEL ?? '').trim() || 'sarvam-translate:v1',
    supabaseUrl: readEnv('SUPABASE_URL'),
    supabaseAnonKey: readEnv('SUPABASE_ANON_KEY'),
    supabaseServiceRoleKey: readEnv('SUPABASE_SERVICE_ROLE_KEY'),
  };
}

export interface PublicConfigStatus {
  sarvamConfigured: boolean;
  supabaseUrlConfigured: boolean;
  supabaseAnonKeyConfigured: boolean;
  supabaseServiceRoleConfigured: boolean;
  supabaseReady: boolean;
  environment: string;
}

/**
 * Returns only safe boolean readiness flags for the frontend.
 * Raw API keys and credentials are never serialized or transmitted.
 */
export function getPublicConfigStatus(): PublicConfigStatus {
  const cfg = getServerConfig();

  const sarvamConfigured = isConfiguredValue(
    cfg.sarvamApiKey,
    ENV_PLACEHOLDERS.SARVAM_API_KEY
  );
  const supabaseUrlConfigured =
    isConfiguredValue(cfg.supabaseUrl, ENV_PLACEHOLDERS.SUPABASE_URL) &&
    isValidHttpUrl(cfg.supabaseUrl);
  const supabaseAnonKeyConfigured = isConfiguredValue(
    cfg.supabaseAnonKey,
    ENV_PLACEHOLDERS.SUPABASE_ANON_KEY
  );
  const supabaseServiceRoleConfigured = isConfiguredValue(
    cfg.supabaseServiceRoleKey,
    ENV_PLACEHOLDERS.SUPABASE_SERVICE_ROLE_KEY
  );

  return {
    sarvamConfigured,
    supabaseUrlConfigured,
    supabaseAnonKeyConfigured,
    supabaseServiceRoleConfigured,
    supabaseReady:
      supabaseUrlConfigured &&
      supabaseAnonKeyConfigured &&
      supabaseServiceRoleConfigured,
    environment: cfg.nodeEnv,
  };
}
