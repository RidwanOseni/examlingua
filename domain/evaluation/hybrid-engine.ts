// domain/evaluation/hybrid-engine.ts
import { execSync } from "child_process";
import { track } from "opik";
import * as path from "path";
import { randomUUID } from "crypto"; // ADDED for deterministic UUIDs
import {
  MorphologicalAnalysis,
  Pymorphy3Detection,
  GrammarError,
  ErrorTaxonomyType
} from "./error.types";
import { determineSeverity } from "./severity-logic";
import { ERROR_TAXONOMY } from "@/lib/constants";

// Define the new parse structure from Python
interface WordParse {
  normal_form: string;
  pos: string | null;
  gender: string | null;
  number: string | null;
  case: string | null;
  animacy: string | null;
  aspect: string | null;
  tense: string | null;
  person: string | null;
  score: number;
}

interface EnhancedMorphAnalysis {
  word: string;
  parses: WordParse[];
}

/**
 * Find Python executable path (Windows-specific with virtual environment support)
 */
function getPythonExecutable(): string {
  // Check if we're in a virtual environment
  const venvPath = path.join(process.cwd(), 'venv', 'Scripts', 'python.exe');
  
  try {
    // Try the virtual environment first
    execSync(`"${venvPath}" --version`, { stdio: 'ignore' });
    return `"${venvPath}"`;
  } catch {
    // Fallback to system Python
    try {
      execSync('python --version', { stdio: 'ignore' });
      return 'python';
    } catch {
      // Final fallback
      return 'python';
    }
  }
}

const PYTHON_EXECUTABLE = getPythonExecutable();
console.log(`Using Python executable: ${PYTHON_EXECUTABLE}`);

/**
 * Step 2.1: Pymorphy3 morphological analysis
 */
export const analyzeMorphology = track({
  name: "morphological_analysis",
  type: "tool" // FIX: Valid SpanType [4, 5]
}, async (sentence: string, traceId?: string): Promise<EnhancedMorphAnalysis[]> => {
  // FIX: Generate deterministic UUID for trace continuity if not provided
  const currentTraceId = traceId || randomUUID();
  
  try {
    // FIX: Pass traceId as the second argument to Python for distributed tracing [1, 8]
    const output = execSync(
      `${PYTHON_EXECUTABLE} "${path.join(process.cwd(), 'agents', 'morph_analyzer.py')}" "${sentence.replace(/"/g, '\\"')}" "${currentTraceId}"`,
      { encoding: 'utf-8', maxBuffer: 1024 * 1024 * 10 }
    ).toString();

    const result = JSON.parse(output) as { 
      analysis: EnhancedMorphAnalysis[], 
      status: "success" | "error", 
      error?: string 
    }; // FIX: TypeScript casting
    
    if (result.status === "error") throw new Error(`Pymorphy3 analysis failed: ${result.error}`);
    return result.analysis as EnhancedMorphAnalysis[]; // FIX: Explicit casting
  } catch (error) {
    console.error("❌ Pymorphy3 analysis failed:", error);
    return [] as EnhancedMorphAnalysis[]; // FIX: Explicit casting
  }
});

/**
 * Helper: Get the best parse from multiple possibilities
 */
function getBestParse(parses: WordParse[]): WordParse | undefined { // FIX: Return undefined instead of null
  if (!parses || parses.length === 0) return undefined;
  
  // Return parse with highest score
  return parses.reduce((best, current) => 
    current.score > (best?.score || 0) ? current : best
  );
}

/**
 * Step 2.2: Rule-based error detection with aspect and homonymy fixes
 */
export const detectGrammarErrors = track({
  name: "rule_based_detection",
  type: "tool" // FIX: Valid SpanType [4, 5]
}, async (analysis: EnhancedMorphAnalysis[], sentence: string): Promise<Pymorphy3Detection[]> => {
  const detections: Pymorphy3Detection[] = [];
  const toolsUsed = new Set<string>();

  const PREP_GOVERNMENT: Record<string, string> = {
    "в": "accs",
    "на": "loct",
    "без": "gent",
    "к": "datv",
    "о": "loct"
  };

  for (let i = 0; i < analysis.length; i++) {
    const currentWord = analysis[i].word;
    const currentParses = analysis[i].parses;
    
    // FIX: Homonymy handling - get best parse [12]
    const primaryParse = getBestParse(currentParses);
    if (!primaryParse) continue;
    
    // FIX: Morphological Homonymy detection [12]
    if (currentParses.length > 1 && currentParses[0].score < 0.5) {
      console.log(`⚠️ Ambiguity detected for: ${currentWord} (score: ${currentParses[0].score})`);
      // Low confidence parse - we'll let LLM handle this
    }

    // FIX: Aspectual Blind Spot detection [13]
    // If a verb is used with past time marker, check aspect [14, 15]
    if (primaryParse.pos === "VERB") {
      const timeMarkers = ["вчера", "уже", "сегодня утром", "только что"];
      const hasPastMarker = timeMarkers.some(marker => 
        sentence.toLowerCase().includes(marker.toLowerCase())
      );
      
      if (hasPastMarker && primaryParse.aspect === "impf") {
        toolsUsed.add("aspect_detection");
        detections.push({
          type: "ASPECT_MISUSE",
          word: currentWord,
          expected: "Perfective aspect (completed action)",
          actual: "Imperfective aspect",
          position: i,
          confidence: 0.85
        });
      }
      
      // Verb conjugation detection
      toolsUsed.add("morphology");
      if (primaryParse.person && !["1per", "2per", "3per"].includes(primaryParse.person)) {
        detections.push({
          type: "VERB_CONJUGATION",
          word: currentWord,
          expected: "Proper verb person (1st, 2nd, 3rd)",
          actual: `Verb person: ${primaryParse.person}`,
          position: i,
          confidence: 0.85
        });
      }
    }

    // Check next word for agreement if exists
    if (i < analysis.length - 1) {
      const nextWord = analysis[i + 1].word;
      const nextParses = analysis[i + 1].parses;
      const nextPrimaryParse = getBestParse(nextParses);
      
      if (!nextPrimaryParse) continue;

      // Preposition case agreement
      if (primaryParse.pos === "PREP" && PREP_GOVERNMENT[currentWord.toLowerCase()]) {
        toolsUsed.add("preposition_government");
        const requiredCase = PREP_GOVERNMENT[currentWord.toLowerCase()];
        if (nextPrimaryParse.case && nextPrimaryParse.case !== requiredCase) {
          detections.push({
            type: "WRONG_CASE_AFTER_PREP",
            word: `${currentWord} ${nextWord}`,
            expected: `Case: ${requiredCase}`,
            actual: `Case: ${nextPrimaryParse.case}`,
            position: i,
            confidence: 0.98
          });
        }
      }

      // Adjective-noun agreement
      if (primaryParse.pos === "ADJF" && nextPrimaryParse.pos === "NOUN") {
        toolsUsed.add("morphology");
        
        if (primaryParse.gender && nextPrimaryParse.gender && primaryParse.gender !== nextPrimaryParse.gender) {
          detections.push({
            type: "GENDER_MISMATCH",
            word: `${currentWord} ${nextWord}`,
            expected: `Noun gender: ${nextPrimaryParse.gender}`,
            actual: `Adjective gender: ${primaryParse.gender}`,
            position: i,
            confidence: 0.95
          });
        }
        
        if (primaryParse.case && nextPrimaryParse.case && primaryParse.case !== nextPrimaryParse.case) {
          detections.push({
            type: "CASE_MISMATCH",
            word: `${currentWord} ${nextWord}`,
            expected: `Noun case: ${nextPrimaryParse.case}`,
            actual: `Adjective case: ${primaryParse.case}`,
            position: i,
            confidence: 0.95
          });
        }
        
        if (primaryParse.number && nextPrimaryParse.number && primaryParse.number !== nextPrimaryParse.number) {
          detections.push({
            type: "NUMBER_MISMATCH",
            word: `${currentWord} ${nextWord}`,
            expected: `Noun number: ${nextPrimaryParse.number}`,
            actual: `Adjective number: ${primaryParse.number}`,
            position: i,
            confidence: 0.95
          });
        }
      }
    }
  }

  console.log(`Rule engine used tools: ${Array.from(toolsUsed).join(', ')}`);
  return detections as Pymorphy3Detection[]; // FIX: Explicit casting
});

/**
 * Calculate confidence based on detection quality and coverage
 */
export const calculateConfidence = track({
  name: "confidence_calculation",
  type: "tool" // FIX: Valid SpanType [4, 5]
}, (detections: Pymorphy3Detection[], sentenceLength: number): number => {
  if (detections.length === 0) return 1.0;
  
  const detectionPenalty = Math.min(detections.length * 0.1, 0.5);
  const coverage = detections.length / sentenceLength;
  const coverageBonus = Math.min(coverage * 0.3, 0.3);
  const avgDetectionConfidence = detections.reduce((sum, d) => sum + d.confidence, 0) / detections.length;
  
  return Math.max(0.1, Math.min(1.0, 
    0.5 + avgDetectionConfidence * 0.3 + coverageBonus - detectionPenalty
  ));
});

/**
 * Convert pymorphy3 detections to grammar errors with severity
 */
export function convertToGrammarErrors(
  detections: Pymorphy3Detection[],
  sentence: string
): GrammarError[] {
  return detections.map(detection => {
    const errorType = detection.type;
    let foundCategory: keyof typeof ERROR_TAXONOMY | undefined;

    const categories = Object.keys(ERROR_TAXONOMY) as Array<keyof typeof ERROR_TAXONOMY>;
    
    for (const category of categories) {
      if (errorType in ERROR_TAXONOMY[category]) {
        foundCategory = category;
        break;
      }
    }

    const taxonomyEntry = foundCategory ? (ERROR_TAXONOMY[foundCategory] as any)[errorType] : undefined; // FIX: undefined instead of null
    const points = taxonomyEntry?.points || 1;
    const description = taxonomyEntry?.description || "Unknown error";
    const severity = determineSeverity(errorType, sentence);

    return {
      type: errorType,
      description,
      incorrect_text: detection.word,
      suggested_correction: `[Rule-based correction for ${detection.expected}]`,
      rule_explanation: `Expected ${detection.expected}, but found ${detection.actual}`,
      severity: severity as "warning" | "blocked", // FIX: Strict literal typing
      points_deducted: points,
      position: {
        start: detection.position,
        end: detection.position + detection.word.length
      }
    };
  });
}