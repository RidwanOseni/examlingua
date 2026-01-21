// config/env.ts
import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const envSchema = z.object({
  // Google Gemini API Key (replacing OpenAI)
  GOOGLE_API_KEY: z.string().min(1, "Google Gemini API Key required"),
  GEMINI_MAIN_MODEL: z.string().default("gemini-2.5-flash-lite"),
  GEMINI_JUDGE_MODEL: z.string().default("gemini-3-flash"),
  OPIK_API_KEY: z.string().min(1, "Opik API Key required"),
  OPIK_URL_OVERRIDE: z.string().url().optional(),
  
  // Opik Configuration
  OPIK_WORKSPACE: z.string().default("default"),
  OPIK_PROJECT_NAME: z.string().default("ExamLingua-A1"),
  
  // Professional Best Practice: Dataset and Prompt Configuration
  OPIK_GOLDEN_DATASET: z.string().default("A1_Russian_Grammar_Gold"),
  OPIK_GRAMMAR_PROMPT: z.string().default("grammar-expert-a1"),
  
  // Database
  DATABASE_URL: z.string().default("examlingua.db"),
  
  // Application Configuration
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DEMO_MODE: z.enum(['true', 'false']).default('false').transform(val => val === 'true'),
});

export const ENV = envSchema.parse({
  GOOGLE_API_KEY: process.env.GOOGLE_API_KEY,
  GEMINI_MAIN_MODEL: process.env.GEMINI_MAIN_MODEL || "gemini-2.5-flash-lite",
  GEMINI_JUDGE_MODEL: process.env.GEMINI_JUDGE_MODEL || "gemini-3-flash",
  OPIK_API_KEY: process.env.OPIK_API_KEY,
  OPIK_URL_OVERRIDE: process.env.OPIK_URL_OVERRIDE,
  OPIK_WORKSPACE: process.env.OPIK_WORKSPACE,
  OPIK_PROJECT_NAME: process.env.OPIK_PROJECT_NAME,
  OPIK_GOLDEN_DATASET: process.env.OPIK_GOLDEN_DATASET || "A1_Russian_Grammar_Gold",
  OPIK_GRAMMAR_PROMPT: process.env.OPIK_GRAMMAR_PROMPT || "grammar-expert-a1",
  DATABASE_URL: process.env.DATABASE_URL,
  NODE_ENV: process.env.NODE_ENV,
  DEMO_MODE: process.env.DEMO_MODE,
});