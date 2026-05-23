/**
 * Comprehensive tests for llm-ab-test
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createExperiment,
  chiSquareCDF,
  chiSquarePValue,
  chiSquareTest,
  normalInverseCDF,
  wilsonCI,
  meanCI,
  standardError,
  welchTTest,
  cohensH,
  createBlindEvaluator,
  defaultJudge
} from './index.js';

// ============== Stats Tests ==============

describe('Statistical Functions', () => {
  it('chiSquareCDF returns 0 for x <= 0', () => {
    assert.equal(chiSquareCDF(0, 1), 0);
    assert.equal(chiSquareCDF(-1, 1), 0);
  });

  it('chiSquareCDF returns value between 0 and 1', () => {
    const result = chiSquareCDF(3.841, 1);
    assert.ok(result > 0.94 && result < 0.96, `Expected ~0.95, got ${result}`);
  });

  it('chiSquareCDF approaches 1 for large x', () => {
    assert.ok(chiSquareCDF(100, 1) > 0.999);
  });

  it('chiSquarePValue is complementary to CDF', () => {
    const x = 5.0;
    const df = 2;
    const cdf = chiSquareCDF(x, df);
    const pval = chiSquarePValue(x, df);
    assert.ok(Math.abs(cdf + pval - 1) < 1e-10);
  });

  it('chiSquarePValue returns near 0 for large x', () => {
    assert.ok(chiSquarePValue(100, 1) < 0.001);
  });

  it('chiSquarePValue returns near 1 for x near 0', () => {
    assert.ok(chiSquarePValue(0.001, 1) > 0.9);
  });

  it('chiSquareTest handles equal distributions', () => {
    const result = chiSquareTest(50, 50, 50, 50);
    assert.ok(result.pValue > 0.5, 'Equal distributions should not be significant');
  });

  it('chiSquareTest detects significant difference', () => {
    const result = chiSquareTest(80, 20, 20, 80);
    assert.ok(result.pValue < 0.05, 'Large difference should be significant');
    assert.equal(result.df, 1);
  });

  it('chiSquareTest handles zero values', () => {
    const result = chiSquareTest(0, 0, 0, 0);
    assert.equal(result.chiSquare, 0);
    assert.equal(result.pValue, 1);
  });

  it('normalInverseCDF returns 0 for p=0.5', () => {
    assert.ok(Math.abs(normalInverseCDF(0.5)) < 1e-6);
  });

  it('normalInverseCDF returns ~1.96 for p=0.975', () => {
    const result = normalInverseCDF(0.975);
    assert.ok(Math.abs(result - 1.96) < 0.01, `Expected ~1.96, got ${result}`);
  });

  it('normalInverseCDF returns ~-1.96 for p=0.025', () => {
    const result = normalInverseCDF(0.025);
    assert.ok(Math.abs(result + 1.96) < 0.01, `Expected ~-1.96, got ${result}`);
  });

  it('normalInverseCDF returns -Infinity for p=0', () => {
    assert.equal(normalInverseCDF(0), -Infinity);
  });

  it('normalInverseCDF returns Infinity for p=1', () => {
    assert.equal(normalInverseCDF(1), Infinity);
  });

  it('wilsonCI returns correct interval for known data', () => {
    const ci = wilsonCI(600, 1000, 0.95);
    assert.ok(ci.lower > 0.56 && ci.lower < 0.65);
    assert.ok(ci.upper > 0.60 && ci.upper < 0.70);
    assert.ok(Math.abs(ci.point - 0.6) < 1e-10);
  });

  it('wilsonCI handles zero total', () => {
    const ci = wilsonCI(0, 0);
    assert.equal(ci.lower, 0);
    assert.equal(ci.upper, 1);
    assert.equal(ci.point, 0);
  });

  it('wilsonCI handles all wins', () => {
    const ci = wilsonCI(100, 100);
    assert.ok(ci.lower > 0.9);
    assert.ok(Math.abs(ci.upper - 1) < 1e-6);
  });

  it('standardError returns 0 for single value', () => {
    assert.equal(standardError([5]), 0);
  });

  it('standardError returns 0 for empty array', () => {
    assert.equal(standardError([]), 0);
  });

  it('standardError computes correctly', () => {
    const se = standardError([1, 2, 3, 4, 5]);
    assert.ok(se > 0 && se < 1);
  });

  it('meanCI returns correct interval', () => {
    const ci = meanCI([10, 12, 14, 16, 18], 0.95);
    assert.ok(ci.lower < 14);
    assert.ok(ci.upper > 14);
    assert.ok(Math.abs(ci.mean - 14) < 1e-10);
  });

  it('meanCI handles single value', () => {
    const ci = meanCI([5]);
    assert.equal(ci.mean, 5);
    assert.equal(ci.lower, 5);
    assert.equal(ci.upper, 5);
  });

  it('welchTTest detects different means', () => {
    const s1 = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
    const s2 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const result = welchTTest(s1, s2);
    assert.ok(result.t > 2, `Expected t > 2, got ${result.t}`);
    assert.ok(result.pValue < 0.05, `Expected pValue < 0.05, got ${result.pValue}`);
  });

  it('welchTTest returns 1 for identical samples', () => {
    const s = [5, 5, 5, 5, 5];
    const result = welchTTest(s, s);
    assert.equal(result.t, 0);
    assert.equal(result.pValue, 1);
  });

  it('cohensH returns 0 for equal proportions', () => {
    assert.ok(Math.abs(cohensH(0.5, 0.5)) < 1e-10);
  });

  it('cohensH returns positive when p1 > p2', () => {
    assert.ok(cohensH(0.8, 0.2) > 0);
  });
});

// ============== Evaluator Tests ==============

describe('Evaluator', () => {
  it('createBlindEvaluator requires a function', () => {
    assert.throws(() => createBlindEvaluator('not a function'), /Judge function is required/);
  });

  it('createBlindEvaluator creates evaluator with evaluate method', () => {
    const evaluator = createBlindEvaluator((prompt, response) => ({
      score: response.length,
      reasoning: 'length-based'
    }));
    assert.equal(typeof evaluator.evaluate, 'function');
  });

  it('blind evaluator scores responses', async () => {
    const evaluator = createBlindEvaluator((prompt, response) => ({
      score: response.length > 10 ? 80 : 40,
      reasoning: 'quality check'
    }));
    const results = await evaluator.evaluate('test prompt', [
      { model: 'a', response: 'This is a longer response' },
      { model: 'b', response: 'short' }
    ]);
    assert.equal(results.length, 2);
    assert.equal(typeof results[0].score, 'number');
    assert.equal(typeof results[0].model, 'string');
  });

  it('blind evaluator preserves model mapping', async () => {
    const evaluator = createBlindEvaluator((prompt, response) => ({
      score: response.includes('model-a-marker') ? 90 : 50,
      reasoning: ''
    }));
    const results = await evaluator.evaluate('test', [
      { model: 'model-a', response: 'model-a-marker response' },
      { model: 'model-b', response: 'model-b-marker response' }
    ]);
    const aResult = results.find(r => r.model === 'model-a');
    const bResult = results.find(r => r.model === 'model-b');
    assert.equal(aResult.score, 90);
    assert.equal(bResult.score, 50);
  });

  it('defaultJudge returns score between 0 and 100', () => {
    const result = defaultJudge('test prompt', 'This is a good response with enough words to be considered reasonable quality.');
    assert.ok(result.score >= 0 && result.score <= 100);
    assert.ok(typeof result.reasoning === 'string');
  });

  it('defaultJudge penalizes very short responses', () => {
    const short = defaultJudge('test', 'hi');
    const long = defaultJudge('test', 'This is a much longer response that provides detailed information about the topic at hand and covers multiple aspects.');
    assert.ok(short.score < long.score);
  });

  it('defaultJudge handles empty response', () => {
    const result = defaultJudge('test', '');
    assert.ok(result.score >= 0 && result.score <= 100);
  });
});

// ============== Experiment Tests ==============

describe('Experiment', () => {
  function createMockHandler(name, quality) {
    return async (prompt) => ({
      response: `[${name}] Response to: ${prompt}. ${'Good quality. '.repeat(quality)}`,
      tokens: 50 + quality * 20,
      cost: 0.001 * quality,
      latency: 100 + quality * 50
    });
  }

  it('createExperiment returns experiment object', () => {
    const exp = createExperiment();
    assert.equal(typeof exp.addModel, 'function');
    assert.equal(typeof exp.run, 'function');
    assert.equal(typeof exp.analyze, 'function');
    assert.equal(typeof exp.report, 'function');
    assert.equal(typeof exp.toJSON, 'function');
  });

  it('addModel registers a model', () => {
    const exp = createExperiment();
    exp.addModel('test', async () => ({}));
    assert.deepEqual(exp.getModelNames(), ['test']);
  });

  it('addModel requires a function handler', () => {
    const exp = createExperiment();
    assert.throws(() => exp.addModel('test', 'not-fn'), /must be a function/);
  });

  it('addModel is chainable', () => {
    const exp = createExperiment();
    const result = exp.addModel('a', async () => ({})).addModel('b', async () => ({}));
    assert.deepEqual(result.getModelNames(), ['a', 'b']);
  });

  it('run requires at least 2 models', async () => {
    const exp = createExperiment();
    exp.addModel('a', async () => ({}));
    await assert.rejects(() => exp.run(['test']), /At least 2 models/);
  });

  it('run requires at least 1 prompt', async () => {
    const exp = createExperiment();
    exp.addModel('a', async () => ({}));
    exp.addModel('b', async () => ({}));
    await assert.rejects(() => exp.run([]), /At least 1 prompt/);
  });

  it('run executes all models on all prompts', async () => {
    const exp = createExperiment();
    exp.addModel('fast', createMockHandler('fast', 2));
    exp.addModel('slow', createMockHandler('slow', 5));
    const results = await exp.run(['What is AI?', 'Explain ML']);
    assert.equal(results.length, 2);
    assert.equal(results[0].responses.length, 2);
    assert.equal(results[1].responses.length, 2);
  });

  it('run handles model errors gracefully', async () => {
    const exp = createExperiment();
    exp.addModel('good', createMockHandler('good', 3));
    exp.addModel('bad', async () => { throw new Error('API failure'); });
    const results = await exp.run(['test prompt']);
    assert.equal(results.length, 1);
    const badResp = results[0].responses.find(r => r.model === 'bad');
    assert.ok(badResp.error);
    assert.ok(badResp.response.includes('API failure'));
  });

  it('run with custom judge', async () => {
    const exp = createExperiment();
    exp.addModel('a', createMockHandler('a', 2));
    exp.addModel('b', createMockHandler('b', 4));
    const customJudge = (prompt, response) => ({
      score: response.includes('b') ? 90 : 50,
      reasoning: 'custom'
    });
    const results = await exp.run(['test'], { judge: customJudge });
    assert.equal(results.length, 1);
  });

  it('run with multiple iterations', async () => {
    const exp = createExperiment({ iterations: 3 });
    exp.addModel('a', createMockHandler('a', 2));
    exp.addModel('b', createMockHandler('b', 4));
    const results = await exp.run(['test prompt']);
    assert.equal(results.length, 3);
  });

  it('analyze returns statistical breakdown', async () => {
    const exp = createExperiment();
    exp.addModel('model-a', createMockHandler('model-a', 3));
    exp.addModel('model-b', createMockHandler('model-b', 5));
    const results = await exp.run(['prompt1', 'prompt2', 'prompt3']);
    const analysis = exp.analyze(results);
    assert.ok(analysis.summary);
    assert.ok(analysis.modelStats);
    assert.ok(analysis.comparisons);
    assert.ok(analysis.ranking);
    assert.equal(analysis.summary.totalTests, 3);
    assert.equal(analysis.summary.modelCount, 2);
  });

  it('analyze includes confidence intervals', async () => {
    const exp = createExperiment();
    exp.addModel('a', createMockHandler('a', 2));
    exp.addModel('b', createMockHandler('b', 4));
    const results = await exp.run(['p1', 'p2']);
    const analysis = exp.analyze(results);
    const statsA = analysis.modelStats['a'];
    assert.ok(statsA.winRateCI);
    assert.ok(typeof statsA.winRateCI.lower === 'number');
    assert.ok(typeof statsA.winRateCI.upper === 'number');
    assert.ok(statsA.qualityCI);
  });

  it('analyze includes pairwise comparisons', async () => {
    const exp = createExperiment();
    exp.addModel('gpt4', createMockHandler('gpt4', 4));
    exp.addModel('mimo', createMockHandler('mimo', 6));
    const results = await exp.run(['test1', 'test2', 'test3']);
    const analysis = exp.analyze(results);
    const key = Object.keys(analysis.comparisons)[0];
    const comp = analysis.comparisons[key];
    assert.ok(comp.chiSquare);
    assert.ok(typeof comp.significant === 'boolean');
    assert.ok(comp.effectSize !== undefined);
  });

  it('report generates formatted string', async () => {
    const exp = createExperiment();
    exp.addModel('a', createMockHandler('a', 3));
    exp.addModel('b', createMockHandler('b', 5));
    await exp.run(['test']);
    const report = exp.report();
    assert.ok(typeof report === 'string');
    assert.ok(report.includes('LLM A/B Test Results'));
    assert.ok(report.includes('Rankings'));
    assert.ok(report.includes('Detailed Stats'));
  });

  it('toJSON exports full data', async () => {
    const exp = createExperiment();
    exp.addModel('a', createMockHandler('a', 2));
    exp.addModel('b', createMockHandler('b', 4));
    const results = await exp.run(['test']);
    const json = exp.toJSON(results);
    assert.ok(json.raw);
    assert.ok(json.analysis);
    assert.ok(Array.isArray(json.raw));
  });

  it('clear removes stored results', async () => {
    const exp = createExperiment();
    exp.addModel('a', createMockHandler('a', 2));
    exp.addModel('b', createMockHandler('b', 4));
    await exp.run(['test']);
    assert.equal(exp.getResults().length, 1);
    exp.clear();
    assert.equal(exp.getResults().length, 0);
  });

  it('works with 3 models', async () => {
    const exp = createExperiment();
    exp.addModel('cheap', createMockHandler('cheap', 1));
    exp.addModel('mid', createMockHandler('mid', 3));
    exp.addModel('expensive', createMockHandler('expensive', 6));
    const results = await exp.run(['test prompt']);
    const analysis = exp.analyze(results);
    assert.equal(analysis.ranking.length, 3);
    assert.equal(Object.keys(analysis.comparisons).length, 3);
  });

  it('handles custom judge returning number', async () => {
    const exp = createExperiment();
    exp.addModel('a', createMockHandler('a', 2));
    exp.addModel('b', createMockHandler('b', 4));
    const results = await exp.run(['test'], {
      judge: (prompt, response) => 75
    });
    assert.equal(results.length, 1);
  });
});

// ============== CLI Tests ==============

describe('CLI', () => {
  it('exports all expected functions', () => {
    assert.equal(typeof createExperiment, 'function');
    assert.equal(typeof chiSquareCDF, 'function');
    assert.equal(typeof chiSquarePValue, 'function');
    assert.equal(typeof chiSquareTest, 'function');
    assert.equal(typeof normalInverseCDF, 'function');
    assert.equal(typeof wilsonCI, 'function');
    assert.equal(typeof meanCI, 'function');
    assert.equal(typeof standardError, 'function');
    assert.equal(typeof welchTTest, 'function');
    assert.equal(typeof cohensH, 'function');
    assert.equal(typeof createBlindEvaluator, 'function');
    assert.equal(typeof defaultJudge, 'function');
  });
});
