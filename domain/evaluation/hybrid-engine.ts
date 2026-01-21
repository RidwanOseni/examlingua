// domain/evaluation/hybrid-engine.ts
import { execSync } from "child_process";
import { track } from "opik";
import * as path from "path";
import {
  MorphologicalAnalysis,
  Pymorphy3Detection,
  GrammarError,
  ErrorTaxonomyType
} from "./error.types";
import { determineSeverity } from "./severity-logic";
import { ERROR_TAXONOMY } from "@/lib/constants";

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
  name: "morphological_analysis"
}, async (sentence: string): Promise<MorphologicalAnalysis[]> => {
  try {
    const output = execSync(
      `${PYTHON_EXECUTABLE} "${path.join(process.cwd(), 'agents', 'morph_analyzer.py')}" "${sentence.replace(/"/g, '\\"')}"`,
      { encoding: 'utf-8', maxBuffer: 1024 * 1024 * 10 }
    ).toString();

    const result = JSON.parse(output);
    if (result.status === "error") throw new Error(`Pymorphy3 analysis failed: ${result.error}`);
    return result.analysis;
  } catch (error) {
    console.error("❌ Pymorphy3 analysis failed:", error);
    return [];
  }
});

/**
 * Step 2.2: Rule-based error detection
 */
export const detectGrammarErrors = track({
  name: "rule_based_detection"
}, async (analysis: MorphologicalAnalysis[], sentence: string): Promise<Pymorphy3Detection[]> => {
  const detections: Pymorphy3Detection[] = [];
  const toolsUsed = new Set<string>();

  const PREP_GOVERNMENT: Record<string, string> = {
    "в": "accs",
    "на": "loct",
    "без": "gent",
    "к": "datv",
    "о": "loct"
  };

  for (let i = 0; i < analysis.length - 1; i++) {
    const current = analysis[i];
    const next = analysis[i + 1];

    if (current.pos === "PREP" && PREP_GOVERNMENT[current.word.toLowerCase()]) {
      toolsUsed.add("preposition_government");
      const requiredCase = PREP_GOVERNMENT[current.word.toLowerCase()];
      if (next.case && next.case !== requiredCase) {
        detections.push({
          type: "WRONG_CASE_AFTER_PREP",
          word: `${current.word} ${next.word}`,
          expected: `Case: ${requiredCase}`,
          actual: `Case: ${next.case}`,
          position: i,
          confidence: 0.98
        });
      }
    }

    if (current.pos === "ADJF" && next.pos === "NOUN") {
      toolsUsed.add("morphology");
      
      if (current.gender && next.gender && current.gender !== next.gender) {
        detections.push({
          type: "GENDER_MISMATCH",
          word: `${current.word} ${next.word}`,
          expected: `Noun gender: ${next.gender}`,
          actual: `Adjective gender: ${current.gender}`,
          position: i,
          confidence: 0.95
        });
      }
      
      if (current.case && next.case && current.case !== next.case) {
        detections.push({
          type: "CASE_MISMATCH",
          word: `${current.word} ${next.word}`,
          expected: `Noun case: ${next.case}`,
          actual: `Adjective case: ${current.case}`,
          position: i,
          confidence: 0.95
        });
      }
      
      if (current.number && next.number && current.number !== next.number) {
        detections.push({
          type: "NUMBER_MISMATCH",
          word: `${current.word} ${next.word}`,
          expected: `Noun number: ${next.number}`,
          actual: `Adjective number: ${current.number}`,
          position: i,
          confidence: 0.95
        });
      }
    }

    if (current.pos === "VERB") {
      toolsUsed.add("morphology");
      if (current.person && !["1per", "2per", "3per"].includes(current.person)) {
        detections.push({
          type: "VERB_CONJUGATION",
          word: current.word,
          expected: "Proper verb person (1st, 2nd, 3rd)",
          actual: `Verb person: ${current.person}`,
          position: i,
          confidence: 0.85
        });
      }
    }
  }

  console.log(`Rule engine used tools: ${Array.from(toolsUsed).join(', ')}`);
  return detections;
});

/**
 * Calculate confidence based on detection quality and coverage
 */
export const calculateConfidence = track({
  name: "confidence_calculation"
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

    const taxonomyEntry = foundCategory ? (ERROR_TAXONOMY[foundCategory] as any)[errorType] : null;
    const points = taxonomyEntry?.points || 1;
    const description = taxonomyEntry?.description || "Unknown error";
    const severity = determineSeverity(errorType, sentence);

    return {
      type: errorType,
      description,
      incorrect_text: detection.word,
      suggested_correction: `[Rule-based correction for ${detection.expected}]`,
      rule_explanation: `Expected ${detection.expected}, but found ${detection.actual}`,
      severity,
      points_deducted: points,
      position: {
        start: detection.position,
        end: detection.position + detection.word.length
      }
    };
  });
}