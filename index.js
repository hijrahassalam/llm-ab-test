/**
 * llm-ab-test - A/B test LLM models with statistical significance
 *
 * @module llm-ab-test
 */

export { createExperiment } from './lib/experiment.js';
export {
  chiSquareCDF,
  chiSquarePValue,
  chiSquareTest,
  normalInverseCDF,
  wilsonCI,
  meanCI,
  standardError,
  welchTTest,
  cohensH
} from './lib/stats.js';
export { createBlindEvaluator, defaultJudge } from './lib/evaluator.js';
