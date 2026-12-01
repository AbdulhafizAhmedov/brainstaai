export type CEFRLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

export interface User {
  id: string;
  email: string;
  name?: string;
  timezone: string;
  createdAt: string;
}

export interface Word {
  id: string;
  userId: string;
  word: string;
  meaning: string;
  example?: string;
  cefr?: CEFRLevel;
  synonyms?: string[];
  antonyms?: string[];
  collocations?: string[];
  mnemonic?: string;
  stage: number; // 0, 1, 2, 3, 4, 5 (Mastered)
  nextReviewAt: string;
  lastReviewed?: string;
  createdAt: string;
}

export interface SpellCheckResponse {
  corrected: string;
  hasError: boolean;
}

export interface AutofillResponse {
  word?: string;
  meaning: string;
  example: string;
}

export interface AnalyzeResponse {
  word: string;
  cefr: CEFRLevel;
  meaning: string;
  synonyms: string;
  antonyms: string;
  collocations: string;
  mnemonic: string;
}

export interface QuizQuestion {
  targetWord: string;
  questionText: string;
  options: string[];
  correctAnswer: string;
}

export interface StoryResponse {
  title: string;
  story: string;
  usedWords: string[];
}