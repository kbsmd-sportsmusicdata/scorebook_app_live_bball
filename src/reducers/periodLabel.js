import { RULES } from '../rules/ncaa.js';

// 1–4 → Q1–Q4; 5 → OT; 6 → 2OT; …
export function periodLabel(period) {
  if (period == null || Number.isNaN(Number(period)) || period < 1) return '';
  if (period <= RULES.periods) return `Q${period}`;
  const otNumber = period - RULES.periods;
  return otNumber === 1 ? 'OT' : `${otNumber}OT`;
}
