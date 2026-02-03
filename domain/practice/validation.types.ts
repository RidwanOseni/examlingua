// domain/practice/validation.types.ts
import { Severity } from "@/domain/evaluation/error.types";

export interface AcceptableAnswer {
  type: 'full_sentence' | 'target_word' | 'ending_only' | 
        'phonetic_variant' | 'option_index' | 'partial_match';
  value: string;
  normalized_value: string; // For case-insensitive comparison
  confidence_weight: number; // 0-1, for partial matches
}

// Define MorphologicalFeatures interface
export interface MorphologicalFeatures {
  case?: 'nomn' | 'gent' | 'datv' | 'accs' | 'ablt' | 'loct';
  gender?: 'masc' | 'femn' | 'neut';
  number?: 'sing' | 'plur';
  aspect?: 'perf' | 'impf';
  animacy?: 'anim' | 'inan';
}

export interface ValidationMetadata {
  // Error type from your golden dataset
  error_type: string; // e.g., "CASE_MISMATCH", "VERB_CONJUGATION"
  severity: Severity; // "HIGH" | "MEDIUM" | "LOW" - FROM GOLDEN DATASET
  
  // Explicitly allow arrays to support sequential Gold narratives
  expected_features: MorphologicalFeatures | MorphologicalFeatures[]; 
  
  // Maintain for Bronze/Silver items (single-blank)
  acceptable_answers?: AcceptableAnswer[]; 
  
  // ADD THIS: For Gold Tier sequential narratives (multi-blank)
  acceptable_answers_by_blank?: AcceptableAnswer[][]; 
  
  // Category from your golden dataset
  category?: 'Pronouns' | 'Word Order' | 'Adjective Agreement' | 
             'Final Mastery' | 'Spelling' | 'Verbs' | 'Nouns' | 'Prepositions' | 'Numerals';
  
  // Context from your golden dataset
  aspect_context?: 'Habitual' | 'Duration' | 'One-time' | 'Regular' | 'Specific';
  exam_format?: string; // e.g., "Writing Prompt Hobbies" - FROM YOUR GOLDEN DATASET
  common_error?: string; // e.g., "Preposition 'под' with wrong case" - FROM YOUR GOLDEN DATASET
  
  // For fill_blank specific
  blank_position?: {
    start: number;
    end: number;
    tested_word_index: number; // For multi-blank, this becomes a reference for the first blank
  };
  
  // For your golden dataset's additional fields
  note?: string; // e.g., "Correct example for comparison" - FROM YOUR GOLDEN DATASET
  question_type?: string; // e.g., "Possession" - FROM YOUR GOLDEN DATASET
  time_category?: string; // e.g., "Durations" - FROM YOUR GOLDEN DATASET
  possession_type?: string; // e.g., "Property" - FROM YOUR GOLDEN DATASET
}

export interface PracticeItem {
  id: string;
  
  // REQUIRED BY YOUR PROMPT:
  practice_type: 'fill_blank' | 'multiple_choice' | 'dialogue_completion' | 
                 'paragraph_correction' | 'rewrite' | 'sentence_correction';
  instructions: string; // From your prompt: "Clear, simple instruction"
  context_type: 'dialogue' | 'narrative' | 'description' | 'letter' | 'daily_routine';
  
  // Question content
  context?: string;
  prompt: string;
  hint?: string;
  
  // REQUIRED FOR MULTIPLE_CHOICE:
  options?: string[]; // From your prompt: "options": ["Option1", "Option2"]
  
  // Primary reference answer
  correct_answer: string;
  explanation: string; // MUST justify specific morphological endings
  
  // Timing and difficulty
  estimated_time_minutes: number; // From your prompt: "estimated_time_minutes": 5-15
  difficulty: 'EASY' | 'MEDIUM' | 'HARD'; // From your prompt
  
  // VALIDATION METADATA (Enhanced for your golden dataset)
  validation_metadata: ValidationMetadata;
  
  // Pedagogical enhancements
  grammar_rule: string;
  common_mistakes: string[];
  learning_objective: string;
  
  // Traceability
  generated_by?: string;
  prompt_version?: string;
  golden_dataset_id?: string; // Reference to your 320 items
}

// Zod schema to validate LLM output
import { z } from 'zod';

export const AcceptableAnswerSchema = z.object({
  type: z.enum(['full_sentence', 'target_word', 'ending_only', 'phonetic_variant', 'option_index', 'partial_match']),
  value: z.string(),
  normalized_value: z.string(),
  confidence_weight: z.number().min(0).max(1)
});

export const MorphologicalFeaturesSchema = z.object({
  case: z.enum(['nomn', 'gent', 'datv', 'accs', 'ablt', 'loct']).optional(),
  gender: z.enum(['masc', 'femn', 'neut']).optional(),
  number: z.enum(['sing', 'plur']).optional(),
  aspect: z.enum(['perf', 'impf']).optional(),
  animacy: z.enum(['anim', 'inan']).optional()
});

export const ValidationMetadataSchema = z.object({
  error_type: z.string(),
  severity: z.enum(['HIGH', 'MEDIUM', 'LOW']),
  category: z.enum(['Pronouns', 'Word Order', 'Adjective Agreement', 'Final Mastery', 'Spelling', 'Verbs', 'Nouns', 'Prepositions', 'Numerals']).optional(),
  aspect_context: z.enum(['Habitual', 'Duration', 'One-time', 'Regular', 'Specific']).optional(),
  exam_format: z.string().optional(),
  common_error: z.string().optional(),
  
  // Support both single and array expected features
  expected_features: z.union([
    MorphologicalFeaturesSchema,
    z.array(MorphologicalFeaturesSchema)
  ]),
  
  // Optional single-blank acceptable answers (for Bronze/Silver)
  acceptable_answers: z.array(AcceptableAnswerSchema).optional(),
  
  // Optional multi-blank acceptable answers (for Gold Tier)
  acceptable_answers_by_blank: z.array(z.array(AcceptableAnswerSchema)).optional(),
  
  blank_position: z.object({
    start: z.number(),
    end: z.number(),
    tested_word_index: z.number()
  }).optional(),
  note: z.string().optional(),
  question_type: z.string().optional(),
  time_category: z.string().optional(),
  possession_type: z.string().optional()
});

export const PracticeItemSchema = z.object({
  id: z.string().optional(),
  practice_type: z.enum(['fill_blank', 'multiple_choice', 'dialogue_completion', 'paragraph_correction', 'rewrite', 'sentence_correction']),
  instructions: z.string().max(100),
  context_type: z.enum(['dialogue', 'narrative', 'description', 'letter', 'daily_routine']),
  context: z.string().optional(),
  prompt: z.string(),
  hint: z.string().optional(),
  options: z.array(z.string()).optional(),
  correct_answer: z.string(),
  explanation: z.string(),
  estimated_time_minutes: z.number().min(1).max(30),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']),
  validation_metadata: ValidationMetadataSchema,
  grammar_rule: z.string().optional(),
  common_mistakes: z.array(z.string()).optional(),
  learning_objective: z.string().optional(),
  generated_by: z.string().optional(),
  prompt_version: z.string().optional(),
  golden_dataset_id: z.string().optional()
});

export const PracticeResponseSchema = z.object({
  practice_type: z.enum(['fill_blank', 'multiple_choice', 'dialogue_completion', 'paragraph_correction', 'rewrite', 'sentence_correction']),
  instructions: z.string(),
  context_type: z.enum(['dialogue', 'narrative', 'description', 'letter', 'daily_routine']),
  items: z.array(PracticeItemSchema).min(1).max(5),
  estimated_time_minutes: z.number().min(4).max(15),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD'])
});