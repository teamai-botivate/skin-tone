// Photo Analysis Service
// -----------------------
// Calls the backend's /api/analyze-photo route (GPT-4o vision) to judge whether
// an uploaded photo is usable for styling colour analysis, and if so, estimate
// skin tone / undertone / contrast / confidence.

import type { PhotoStatus } from '@/types';

export type PhotoAnalysisResult = {
  status: PhotoStatus;
  skinTone: string;
  undertone: string;
  contrast: string;
  confidence: number;
};

export const analyzePhoto = async (photoUrl: string): Promise<PhotoAnalysisResult> => {
  const res = await fetch('/api/analyze-photo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ photoUrl }),
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => null);
    const msg =
      errData?.error ||
      errData?.message ||
      `Photo analysis service returned HTTP ${res.status}.`;
    throw new Error(msg);
  }

  const rawJson = await res.json();
  const data = (rawJson?.data || rawJson) as Partial<PhotoAnalysisResult>;
  if (!data || !data.status) throw new Error('Empty photo analysis response');
  // A reading without a tone is no reading: never fill in "Medium / Warm" for the person
  if (!data.skinTone || !data.undertone) {
    throw new Error("We couldn't read your skin tone from this photo. Please retry, or retake your face selfie in good, even light with your whole face visible.");
  }

  return {
    status: data.status,
    skinTone: data.skinTone,
    undertone: data.undertone,
    contrast: data.contrast || 'Medium',
    confidence: typeof data.confidence === 'number' ? data.confidence : 85,
  };
};
