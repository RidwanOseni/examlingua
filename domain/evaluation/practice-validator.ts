// domain/evaluation/practice-validator.ts
import { analyzeMorphology } from './hybrid-engine';
import { PracticeItem, AcceptableAnswer } from '../practice/validation.types';
import { withOpikTrace } from '@/agents/llm.base';
import { TraceMetadata } from '@/domain/evaluation/error.types';

export interface ValidationResult {
  isCorrect: boolean;
  confidence: number; // 0-1
  explanation: string;
  opik_feedback?: {
    severity_assignment: 'HIGH' | 'MEDIUM' | 'LOW' | 'CORRECT';
    error_type_detected?: string; // e.g., "CASE_MISMATCH"
    structured_output_compliance: 'VALID' | 'INVALID';
    cognitive_load?: number; // 1-5
    pedagogical_clarity?: number; // 1-5
    exam_alignment?: number; // 1-5
    hallucination?: 'YES' | 'NO';
  };
  morphological_insights?: {
    user_case?: string;
    user_gender?: string;
    user_number?: string;
    expected_case?: string;
    expected_gender?: string;
    expected_number?: string;
  };
}

export class PracticeValidator {
  
  async validate(
    userAnswer: string,
    item: PracticeItem,
    userId: string,
    threadId?: string,
    trace?: any
  ): Promise<ValidationResult> {
    
    const validationSpan = trace?.span({
      name: "answer_validation",
      type: "tool",
      input: {
        user_id: userId,
        question_type: item.practice_type,
        error_type: item.validation_metadata?.error_type,
        has_validation_metadata: !!item.validation_metadata
      }
    });

    try {
      const normalizedUser = this.normalizeAnswer(userAnswer);
      
      // 1. FAST PATH: Check acceptable answers
      const exactMatchResult = this.checkAcceptableAnswers(normalizedUser, item);
      if (exactMatchResult.isCorrect) {
        validationSpan?.update({
          output: {
            validation_method: "exact_match",
            is_correct: true,
            confidence: 1.0,
            match_type: exactMatchResult.matchType,
            severity_assignment: "CORRECT",
            structured_output_compliance: "VALID"
          }
        });
        validationSpan?.end();
        return exactMatchResult;
      }

      // 2. MORPHOLOGICAL VALIDATION PATH
      const morphResult = await this.validateWithMorphology(
        normalizedUser,
        item,
        userId,
        threadId,
        validationSpan
      );

      validationSpan?.update({
        output: {
          validation_method: "morphological_analysis",
          is_correct: morphResult.isCorrect,
          confidence: morphResult.confidence,
          severity_assignment: morphResult.isCorrect ? "CORRECT" : this.mapSeverity(item),
          error_type_detected: item.validation_metadata?.error_type || "UNKNOWN",
          structured_output_compliance: "VALID",
          morphological_insights: morphResult.morphological_insights,
          cognitive_load: this.calculateCognitiveLoad(item, morphResult),
          pedagogical_clarity: this.calculatePedagogicalClarity(item, morphResult),
          exam_alignment: this.calculateExamAlignment(item)
        }
      });

      validationSpan?.end();
      return morphResult;

    } catch (error) {
      validationSpan?.update({
        output: {
          error: error instanceof Error ? error.message : "Unknown error",
          is_correct: false,
          severity_assignment: "HIGH",
          structured_output_compliance: "INVALID",
          hallucination: "YES"
        }
      });
      validationSpan?.end();
      
      return this.createFallbackResult(userAnswer, item);
    }
  }

  private checkAcceptableAnswers(
    normalizedUser: string,
    item: PracticeItem
  ): ValidationResult & { matchType: string } {
    
    if (!item.validation_metadata?.acceptable_answers?.length) {
      return {
        isCorrect: false,
        confidence: 0,
        explanation: item.explanation,
        matchType: "no_acceptable_answers"
      };
    }

    // Check all acceptable answer types
    for (const acceptable of item.validation_metadata.acceptable_answers) {
      const normalizedAcceptable = this.normalizeAnswer(acceptable.value);
      
      // Exact match
      if (normalizedUser === normalizedAcceptable) {
        return {
          isCorrect: true,
          confidence: 1.0,
          explanation: this.enhanceExplanation(item.explanation, acceptable.type),
          matchType: acceptable.type,
          opik_feedback: {
            severity_assignment: "CORRECT",
            structured_output_compliance: "VALID",
            cognitive_load: 1,
            pedagogical_clarity: 5,
            exam_alignment: 5
          }
        };
      }
      
      // For ending_only matches, check if user provided just the ending
      if (acceptable.type === 'ending_only') {
        const userEnding = normalizedUser.slice(-acceptable.value.length);
        if (userEnding === normalizedAcceptable) {
          return {
            isCorrect: true,
            confidence: 0.9,
            explanation: this.generateEndingExplanation(item, acceptable.value),
            matchType: "ending_match",
            opik_feedback: {
              severity_assignment: "CORRECT",
              structured_output_compliance: "VALID",
              cognitive_load: 2,
              pedagogical_clarity: 4,
              exam_alignment: 4
            }
          };
        }
      }
    }

    return {
      isCorrect: false,
      confidence: 0,
      explanation: item.explanation,
      matchType: "no_match"
    };
  }

  private async validateWithMorphology(
    userAnswer: string,
    item: PracticeItem,
    userId: string,
    threadId?: string,
    parentSpan?: any
  ): Promise<ValidationResult> {
    
    const morphSpan = parentSpan?.span({
      name: "morphological_validation",
      type: "tool",
      input: {
        practice_type: item.practice_type,
        has_expected_features: !!item.validation_metadata?.expected_features
      }
    });

    try {
      // 1. Reconstruct phrase for analysis based on question type
      const testPhrase = this.reconstructPhraseForAnalysis(userAnswer, item);
      
      // 2. Use your existing morph_analyzer.py
      const analysis = await analyzeMorphology(
        testPhrase,
        undefined, // traceId will be handled by analyzeMorphology
        threadId
      );

      // 3. Find the target word in analysis
      const targetWord = this.findTargetWordInAnalysis(userAnswer, analysis, item);
      
      if (!targetWord) {
        morphSpan?.update({
          output: {
            morphological_analysis: "target_word_not_found",
            is_correct: false
          }
        });
        morphSpan?.end();
        
        return {
          isCorrect: false,
          confidence: 0.3,
          explanation: this.generateNotFoundExplanation(userAnswer, item)
        };
      }

      // 4. Check against expected features
      const expectedFeatures = item.validation_metadata?.expected_features;
      if (!expectedFeatures) {
        morphSpan?.update({
          output: {
            morphological_analysis: "no_expected_features",
            is_correct: false
          }
        });
        morphSpan?.end();
        
        return {
          isCorrect: false,
          confidence: 0.4,
          explanation: "Cannot validate: No expected features defined."
        };
      }

      // 5. Validate morphological features
      const validation = this.validateMorphologicalFeatures(
        targetWord,
        expectedFeatures,
        item
      );

      const explanation = validation.isCorrect
        ? this.generateMorphologicalExplanation(targetWord, expectedFeatures, item)
        : this.generateMorphologicalErrorExplanation(targetWord, expectedFeatures, item);

      morphSpan?.update({
        output: {
          morphological_analysis: "complete",
          is_correct: validation.isCorrect,
          confidence: validation.confidence,
          user_features: validation.userFeatures,
          expected_features: expectedFeatures,
          match_score: validation.matchScore
        }
      });
      morphSpan?.end();

      return {
        isCorrect: validation.isCorrect,
        confidence: validation.confidence,
        explanation,
        morphological_insights: {
          user_case: validation.userFeatures?.case,
          user_gender: validation.userFeatures?.gender,
          user_number: validation.userFeatures?.number,
          expected_case: expectedFeatures.case,
          expected_gender: expectedFeatures.gender,
          expected_number: expectedFeatures.number
        },
        opik_feedback: {
          severity_assignment: validation.isCorrect ? "CORRECT" : this.mapSeverity(item),
          error_type_detected: item.validation_metadata?.error_type,
          structured_output_compliance: "VALID",
          cognitive_load: this.calculateCognitiveLoadFromFeatures(validation),
          pedagogical_clarity: this.calculatePedagogicalClarityFromExplanation(explanation),
          exam_alignment: this.calculateExamAlignmentFromErrorType(item.validation_metadata?.error_type),
          hallucination: validation.confidence < 0.7 ? "YES" : "NO"
        }
      };

    } catch (error) {
      morphSpan?.update({
        output: {
          error: error instanceof Error ? error.message : "Morphological analysis failed",
          is_correct: false
        }
      });
      morphSpan?.end();
      
      return {
        isCorrect: false,
        confidence: 0.2,
        explanation: "System validation error. Please try again."
      };
    }
  }

  private reconstructPhraseForAnalysis(userAnswer: string, item: PracticeItem): string {
    // Check if this is a Gold Tier narrative (has multiple blanks in context)
    const isGoldNarrative = item.context?.includes('___') && 
                           item.validation_metadata?.category === 'narrative';
    
    if (isGoldNarrative) {
      // For Gold Tier: reconstruct the entire narrative with user answer
      const narrativeWithAnswer = item.context.replace('___', userAnswer);
      return `${narrativeWithAnswer} ${item.prompt || ''}`.trim();
    }
    
    // Original logic for Bronze/Silver Tiers
    switch (item.practice_type) {
      case 'fill_blank':
        if (item.prompt.includes('___')) {
          return item.prompt.replace('___', userAnswer);
        }
        if (item.context && item.prompt) {
          return `${item.context} ${item.prompt.replace('___', userAnswer)}`;
        }
        return userAnswer;
  
      case 'sentence_correction':
      case 'rewrite':
        return userAnswer;
  
      case 'dialogue_completion':
        return item.context 
          ? `${item.context}\n${userAnswer}`
          : userAnswer;
  
      case 'paragraph_correction':
        return userAnswer;
  
      case 'multiple_choice':
        if (item.options && Array.isArray(item.options)) {
          const index = parseInt(userAnswer);
          if (!isNaN(index) && index >= 0 && index < item.options.length) {
            return item.options[index];
          }
        }
        return userAnswer;
  
      default:
        return `${item.context || ''} ${userAnswer}`.trim();
    }
  }
  
  // Add this new method to detect Gold Tier narratives:
  private isGoldTierNarrative(item: PracticeItem): boolean {
    return item.validation_metadata?.category === 'narrative' && 
           item.context?.includes('___') && 
           item.validation_metadata?.question_type === 'narrative_word_bank';
  }

  private findTargetWordInAnalysis(
    userAnswer: string,
    analysis: any[],
    item: PracticeItem
  ): any | null {
    // Try exact match first
    let target = analysis.find(w => 
      this.normalizeAnswer(w.word) === this.normalizeAnswer(userAnswer)
    );
    
    if (target) return target;

    // For fill_blank questions, find the word that was in the blank position
    if (item.practice_type === 'fill_blank' && item.validation_metadata?.blank_position) {
      const { tested_word_index } = item.validation_metadata.blank_position;
      if (tested_word_index >= 0 && tested_word_index < analysis.length) {
        return analysis[tested_word_index];
      }
    }

    // Try partial match (for adjective endings)
    if (userAnswer.length <= 3) { // Likely an ending like "ую", "ый"
      const wordWithEnding = analysis.find(w => 
        w.word.toLowerCase().endsWith(userAnswer.toLowerCase())
      );
      if (wordWithEnding) return wordWithEnding;
    }

    return null;
  }

  private validateMorphologicalFeatures(
    targetWord: any,
    expectedFeatures: any,
    item: PracticeItem
  ): {
    isCorrect: boolean;
    confidence: number;
    matchScore: number;
    userFeatures?: any;
  } {
    const bestParse = targetWord.parses?.[0];
    if (!bestParse) {
      return { isCorrect: false, confidence: 0.1, matchScore: 0 };
    }

    const userFeatures = {
      case: bestParse.case,
      gender: bestParse.gender,
      number: bestParse.number,
      aspect: bestParse.aspect,
      animacy: bestParse.animacy
    };

    let matchScore = 0;
    let totalPossible = 0;

    // Check each expected feature
    if (expectedFeatures.case) {
      totalPossible++;
      if (userFeatures.case === expectedFeatures.case) matchScore++;
    }
    
    if (expectedFeatures.gender) {
      totalPossible++;
      if (userFeatures.gender === expectedFeatures.gender) matchScore++;
    }
    
    if (expectedFeatures.number) {
      totalPossible++;
      if (userFeatures.number === expectedFeatures.number) matchScore++;
    }
    
    if (expectedFeatures.aspect) {
      totalPossible++;
      if (userFeatures.aspect === expectedFeatures.aspect) matchScore++;
    }

    const confidence = totalPossible > 0 ? matchScore / totalPossible : 0.5;
    const isCorrect = confidence >= 0.7; // 70% match threshold

    return {
      isCorrect,
      confidence,
      matchScore,
      userFeatures
    };
  }

  private generateMorphologicalExplanation(
    targetWord: any,
    expectedFeatures: any,
    item: PracticeItem
  ): string {
    const bestParse = targetWord.parses?.[0];
    if (!bestParse) return item.explanation;

    const caseNames: Record<string, string> = {
      'nomn': 'именительный',
      'gent': 'родительный',
      'datv': 'дательный',
      'accs': 'винительный',
      'ablt': 'творительный',
      'loct': 'предложный'
    };

    const genderNames: Record<string, string> = {
      'masc': 'мужской',
      'femn': 'женский',
      'neut': 'средний'
    };

    const numberNames: Record<string, string> = {
      'sing': 'единственное',
      'plur': 'множественное'
    };

    const caseName = caseNames[bestParse.case] || bestParse.case;
    const genderName = genderNames[bestParse.gender] || bestParse.gender;
    const numberName = numberNames[bestParse.number] || bestParse.number;

    // Generate specific ending explanation
    let endingExplanation = '';
    if (item.validation_metadata?.type === 'adjective_ending') {
      const ending = targetWord.word.slice(-2);
      endingExplanation = `Окончание "${ending}" правильно, потому что это ${genderName} род, ${caseName} падеж, ${numberName} число.`;
    } else if (item.validation_metadata?.type === 'noun_case') {
      endingExplanation = `Форма "${targetWord.word}" правильная, потому что требуется ${caseName} падеж.`;
    }

    return `${item.explanation}\n\n${endingExplanation}`.trim();
  }

  private generateMorphologicalErrorExplanation(
    targetWord: any,
    expectedFeatures: any,
    item: PracticeItem
  ): string {
    const bestParse = targetWord.parses?.[0];
    if (!bestParse) return item.explanation;

    const caseNames: Record<string, string> = {
      'nomn': 'именительный',
      'gent': 'родительный',
      'datv': 'дательный',
      'accs': 'винительный',
      'ablt': 'творительный',
      'loct': 'предложный'
    };

    const genderNames: Record<string, string> = {
      'masc': 'мужской',
      'femn': 'женский',
      'neut': 'средний'
    };

    const errors: string[] = [];

    if (expectedFeatures.case && bestParse.case !== expectedFeatures.case) {
      errors.push(`ожидался ${caseNames[expectedFeatures.case]} падеж, но использован ${caseNames[bestParse.case] || bestParse.case}`);
    }

    if (expectedFeatures.gender && bestParse.gender !== expectedFeatures.gender) {
      errors.push(`ожидался ${genderNames[expectedFeatures.gender]} род, но использован ${genderNames[bestParse.gender] || bestParse.gender}`);
    }

    if (expectedFeatures.number && bestParse.number !== expectedFeatures.number) {
      errors.push(`ожидалось ${expectedFeatures.number === 'sing' ? 'единственное' : 'множественное'} число`);
    }

    const errorText = errors.length > 0 
      ? `Ошибка: ${errors.join('; ')}.`
      : 'Неправильная форма.';

    return `${item.explanation}\n\n${errorText}`;
  }

  private mapSeverity(item: PracticeItem): 'HIGH' | 'MEDIUM' | 'LOW' {
    const severity = item.validation_metadata?.severity;
    if (severity === 'HIGH' || severity === 'MEDIUM' || severity === 'LOW') {
      return severity;
    }
    
    // Default mapping based on error type
    const highSeverityTypes = [
      'CASE_MISMATCH', 'VERB_CONJUGATION', 'ASPECT_MISUSE',
      'VERBS_OF_MOTION_CONFUSION', 'NEGATION_GENITIVE'
    ];
    
    if (highSeverityTypes.includes(item.validation_metadata?.error_type || '')) {
      return 'HIGH';
    }
    
    return 'MEDIUM';
  }

  private calculateCognitiveLoad(item: PracticeItem, result: ValidationResult): number {
    // 1 = Easy, 5 = Hard
    if (result.isCorrect) {
      return item.difficulty === 'HARD' ? 3 : 
             item.difficulty === 'MEDIUM' ? 2 : 1;
    }
    
    // Incorrect answers are cognitively harder
    return item.difficulty === 'HARD' ? 5 : 
           item.difficulty === 'MEDIUM' ? 4 : 3;
  }

  private calculatePedagogicalClarity(item: PracticeItem, result: ValidationResult): number {
    // 1 = Unclear, 5 = Very clear
    const explanation = result.explanation || item.explanation;
    
    // Check if explanation mentions specific endings
    const hasSpecificEnding = /[-уюыйоеоме]/.test(explanation);
    const hasCaseReference = /падеж|case/i.test(explanation);
    const hasGenderReference = /род|gender/i.test(explanation);
    
    let score = 3; // Base score
    
    if (hasSpecificEnding) score += 1;
    if (hasCaseReference) score += 1;
    if (hasGenderReference) score += 1;
    
    return Math.min(5, Math.max(1, score));
  }

  private calculateExamAlignment(item: PracticeItem): number {
    // 1 = Low alignment, 5 = High alignment
    const errorType = item.validation_metadata?.error_type;
    
    // High alignment with A1 exam
    const highAlignmentTypes = [
      'CASE_MISMATCH', 'VERB_CONJUGATION', 'ASPECT_MISUSE',
      'NEGATION_GENITIVE', 'NUMERAL_GOVERNMENT', 'POSSESSION_CONSTRUCTION'
    ];
    
    if (highAlignmentTypes.includes(errorType || '')) {
      return 5;
    }
    
    // Medium alignment
    const mediumAlignmentTypes = [
      'GENDER_MISMATCH', 'NUMBER_MISMATCH', 'PREPOSITION_MISUSE',
      'WRONG_CASE_AFTER_PREP', 'PRONOUN_DECLENSION'
    ];
    
    if (mediumAlignmentTypes.includes(errorType || '')) {
      return 3;
    }
    
    return 2; // Default
  }

  private normalizeAnswer(answer: string): string {
    return answer
      .trim()
      .toLowerCase()
      .replace(/[.,!?;:]/g, '') // Remove punctuation
      .normalize('NFD').replace(/[\u0300-\u036f]/g, ''); // Remove diacritics
  }

  private enhanceExplanation(baseExplanation: string, matchType: string): string {
    if (matchType === 'ending_only') {
      return `${baseExplanation} (Вы ввели только правильное окончание)`;
    }
    if (matchType === 'target_word') {
      return `${baseExplanation} (Вы ввели правильное слово)`;
    }
    return baseExplanation;
  }

  private generateEndingExplanation(item: PracticeItem, correctEnding: string): string {
    const caseNames: Record<string, string> = {
      'accs': 'винительный',
      'gent': 'родительный',
      'datv': 'дательный',
      'loct': 'предложный'
    };
    
    const caseName = caseNames[item.validation_metadata?.expected_features?.case || ''] || 'правильный';
    
    return `Правильно! Окончание "${correctEnding}" показывает ${caseName} падеж. ${item.explanation}`;
  }

  private generateNotFoundExplanation(userAnswer: string, item: PracticeItem): string {
    return `Не могу проанализировать "${userAnswer}". ${item.explanation}`;
  }

  private createFallbackResult(userAnswer: string, item: PracticeItem): ValidationResult {
    return {
      isCorrect: false,
      confidence: 0.1,
      explanation: `Системная ошибка валидации. ${item.explanation}`,
      opik_feedback: {
        severity_assignment: "HIGH",
        structured_output_compliance: "INVALID",
        hallucination: "YES"
      }
    };
  }

  private calculateCognitiveLoadFromFeatures(validation: any): number {
    // More features to check = higher cognitive load
    const featureCount = [
      validation.userFeatures?.case,
      validation.userFeatures?.gender,
      validation.userFeatures?.number,
      validation.userFeatures?.aspect
    ].filter(Boolean).length;
    
    return Math.min(5, Math.max(1, featureCount));
  }

  private calculatePedagogicalClarityFromExplanation(explanation: string): number {
    // Longer, more detailed explanations are clearer
    const wordCount = explanation.split(/\s+/).length;
    const hasExamples = /например|пример|example/i.test(explanation);
    const hasRuleStatement = /правило|rule|нужно|должен/i.test(explanation);
    
    let score = 3;
    if (wordCount > 15) score += 1;
    if (hasExamples) score += 1;
    if (hasRuleStatement) score += 1;
    
    return Math.min(5, Math.max(1, score));
  }

  private calculateExamAlignmentFromErrorType(errorType?: string): number {
    if (!errorType) return 3;
    
    // Map error types to A1 exam relevance
    const alignmentMap: Record<string, number> = {
      'CASE_MISMATCH': 5,
      'VERB_CONJUGATION': 5,
      'ASPECT_MISUSE': 4,
      'VERBS_OF_MOTION_CONFUSION': 4,
      'NEGATION_GENITIVE': 5,
      'NUMERAL_GOVERNMENT': 4,
      'POSSESSION_CONSTRUCTION': 4,
      'PREPOSITION_MISUSE': 3,
      'WRONG_CASE_AFTER_PREP': 3,
      'PRONOUN_DECLENSION': 3,
      'GENDER_MISMATCH': 2,
      'NUMBER_MISMATCH': 2,
      'WORD_ORDER': 1,
      'SOFT_SIGN_MISSING': 1,
      'TIME_EXPRESSION_ERROR': 3,
      'PREPOSITION_TIME': 3,
      'QUESTION_FORMATION': 3
    };
    
    return alignmentMap[errorType] || 3;
  }
}