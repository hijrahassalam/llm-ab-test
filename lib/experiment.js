/**
 * Core experiment engine for LLM A/B testing.
 */

import { chiSquareTest, wilsonCI, meanCI, cohensH } from './stats.js';
import { createBlindEvaluator, defaultJudge } from './evaluator.js';

/**
 * Create a new A/B test experiment
 */
export function createExperiment(options = {}) {
  const models = new Map();
  const results = [];
  const {
    iterations = 1,
    concurrency = 1,
    verbose = false
  } = options;

  return {
    /**
     * Register a model with a handler function
     * @param {string} name - Model name
     * @param {Function} handler - async (prompt) => { response, tokens, cost, latency }
     */
    addModel(name, handler) {
      if (typeof handler !== 'function') {
        throw new Error(`Handler for model "${name}" must be a function`);
      }
      models.set(name, { name, handler });
      return this;
    },

    /**
     * Get registered model names
     */
    getModelNames() {
      return [...models.keys()];
    },

    /**
     * Run the experiment
     * @param {string[]} prompts - Array of prompts to test
     * @param {Object} opts - Run options
     * @param {Function} opts.judge - Judge function for blind evaluation
     * @param {number} opts.iterations - Override iterations per prompt
     * @returns {Object[]} Raw results
     */
    async run(prompts, opts = {}) {
      const judge = opts.judge || options.judge || defaultJudge;
      const iter = opts.iterations || iterations;
      const modelList = [...models.values()];
      if (modelList.length < 2) {
        throw new Error('At least 2 models are required');
      }
      if (!prompts || prompts.length === 0) {
        throw new Error('At least 1 prompt is required');
      }
      const evaluator = createBlindEvaluator(judge);
      const experimentResults = [];
      let completed = 0;
      const total = prompts.length * iter;
      for (const prompt of prompts) {
        for (let i = 0; i < iter; i++) {
          // Run all models on this prompt
          const responses = [];
          for (const model of modelList) {
            const start = performance.now();
            try {
              const result = await model.handler(prompt);
              const latency = result.latency || (performance.now() - start);
              responses.push({
                model: model.name,
                response: result.response,
                tokens: result.tokens || 0,
                cost: result.cost || 0,
                latency
              });
            } catch (err) {
              responses.push({
                model: model.name,
                response: `ERROR: ${err.message}`,
                tokens: 0,
                cost: 0,
                latency: performance.now() - start,
                error: true
              });
            }
          }
          // Blind evaluation
          const evaluations = await evaluator.evaluate(prompt, responses);
          const resultEntry = {
            prompt,
            iteration: i,
            timestamp: Date.now(),
            responses: responses.map((r, idx) => ({
              ...r,
              score: evaluations[idx].score,
              reasoning: evaluations[idx].reasoning
            }))
          };
          experimentResults.push(resultEntry);
          results.push(resultEntry);
          completed++;
          if (verbose) {
            process.stderr.write(`\r  Progress: ${completed}/${total} (${Math.round(completed / total * 100)}%)`);
          }
        }
      }
      if (verbose) process.stderr.write('\n');
      return experimentResults;
    },

    /**
     * Analyze results with statistical tests
     */
    analyze(runResults) {
      const data = runResults || results;
      const modelNames = [...models.keys()];
      const modelStats = {};
      for (const name of modelNames) {
        const modelResults = data.flatMap(r =>
          r.responses.filter(resp => resp.model === name && !resp.error)
        );
        const scores = modelResults.map(r => r.score);
        const latencies = modelResults.map(r => r.latency);
        const costs = modelResults.map(r => r.cost);
        const tokens = modelResults.map(r => r.tokens);
        const wins = data.filter(r => {
          const validResponses = r.responses.filter(resp => !resp.error);
          if (validResponses.length === 0) return false;
          const maxScore = Math.max(...validResponses.map(resp => resp.score));
          return r.responses.find(resp => resp.model === name)?.score === maxScore;
        }).length;
        const total = data.length;
        const winRate = total > 0 ? wins / total : 0;
        const avg = arr => arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
        const qualityScore = avg(scores);
        const avgCost = avg(costs);
        modelStats[name] = {
          wins,
          total,
          winRate,
          winRateCI: wilsonCI(wins, total),
          qualityScore,
          qualityCI: meanCI(scores),
          avgLatency: avg(latencies),
          latencyCI: meanCI(latencies),
          avgCost,
          costCI: meanCI(costs),
          avgTokens: avg(tokens),
          costPerQuality: avgCost > 0 && qualityScore > 0 ? avgCost / qualityScore : 0,
          scores,
          latencies,
          costs,
          tokens,
          errors: data.flatMap(r => r.responses).filter(r => r.model === name && r.error).length
        };
      }
      // Pairwise comparisons
      const comparisons = {};
      for (let i = 0; i < modelNames.length; i++) {
        for (let j = i + 1; j < modelNames.length; j++) {
          const a = modelNames[i];
          const b = modelNames[j];
          const aWins = modelStats[a].wins;
          const bWins = modelStats[b].wins;
          const ties = data.length - aWins - bWins;
          // Chi-square test (exclude ties for 2x2 table)
          const aLosses = data.length - aWins;
          const bLosses = data.length - bWins;
          const chi = chiSquareTest(aWins, bWins, aLosses, bLosses);
          // Welch's t-test on scores
          const aScores = modelStats[a].scores;
          const bScores = modelStats[b].scores;
          let tTest = { t: 0, pValue: 1, df: 0 };
          if (aScores.length > 1 && bScores.length > 1) {
            tTest = welchTTest(aScores, bScores);
          }
          comparisons[`${a}_vs_${b}`] = {
            modelA: a,
            modelB: b,
            aWins,
            bWins,
            ties: Math.max(0, ties),
            chiSquare: chi,
            tTest,
            effectSize: cohensH(modelStats[a].winRate, modelStats[b].winRate),
            significant: chi.pValue < 0.05,
            winner: aWins > bWins ? a : bWins > aWins ? b : 'tie'
          };
        }
      }
      // Rankings
      const ranked = modelNames
        .map(name => ({ name, ...modelStats[name] }))
        .sort((a, b) => b.qualityScore - a.qualityScore);
      return {
        summary: {
          totalTests: data.length,
          models: modelNames,
          modelCount: modelNames.length,
          prompts: [...new Set(data.map(r => r.prompt))],
          timestamp: Date.now()
        },
        modelStats,
        comparisons,
        ranking: ranked.map((m, i) => ({
          rank: i + 1,
          model: m.name,
          qualityScore: Math.round(m.qualityScore * 100) / 100,
          winRate: Math.round(m.winRate * 10000) / 100,
          avgCost: Math.round(m.avgCost * 10000) / 10000,
          avgLatency: Math.round(m.avgLatency)
        }))
      };
    },

    /**
     * Generate a formatted report
     */
    report(analysis) {
      const data = analysis || this.analyze();
      const lines = [];
      lines.push('╔══════════════════════════════════════════════════════════╗');
      lines.push('║              LLM A/B Test Results Report                ║');
      lines.push('╚══════════════════════════════════════════════════════════╝');
      lines.push('');
      lines.push(`Total tests: ${data.summary.totalTests}`);
      lines.push(`Models tested: ${data.summary.modelCount}`);
      lines.push(`Timestamp: ${new Date(data.summary.timestamp).toISOString()}`);
      lines.push('');
      lines.push('── Rankings ──────────────────────────────────────────────');
      for (const r of data.ranking) {
        const medal = r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : '  ';
        lines.push(`${medal} #${r.rank} ${r.model}`);
        lines.push(`   Quality: ${r.qualityScore}/100 | Win Rate: ${r.winRate}% | Avg Cost: $${r.avgCost} | Avg Latency: ${r.avgLatency}ms`);
      }
      lines.push('');
      lines.push('── Detailed Stats ────────────────────────────────────────');
      for (const [name, stats] of Object.entries(data.modelStats)) {
        lines.push(`\n📊 ${name}`);
        lines.push(`   Win Rate:     ${(stats.winRate * 100).toFixed(1)}% [${(stats.winRateCI.lower * 100).toFixed(1)}% - ${(stats.winRateCI.upper * 100).toFixed(1)}%]`);
        lines.push(`   Quality:      ${stats.qualityScore.toFixed(1)}/100 ±${stats.qualityCI.se.toFixed(1)}`);
        lines.push(`   Avg Latency:  ${stats.avgLatency.toFixed(0)}ms ±${stats.latencyCI.se.toFixed(0)}ms`);
        lines.push(`   Avg Cost:     $${stats.avgCost.toFixed(4)} ±${stats.costCI.se.toFixed(4)}`);
        lines.push(`   Avg Tokens:   ${stats.avgTokens.toFixed(0)}`);
        lines.push(`   Cost/Quality: $${stats.costPerQuality.toFixed(6)}`);
        lines.push(`   Errors:       ${stats.errors}`);
      }
      lines.push('');
      lines.push('── Statistical Comparisons ──────────────────────────────');
      for (const [key, comp] of Object.entries(data.comparisons)) {
        lines.push(`\n⚔️  ${comp.modelA} vs ${comp.modelB}`);
        lines.push(`   Wins: ${comp.aWins} vs ${comp.bWins} (ties: ${comp.ties})`);
        lines.push(`   Winner: ${comp.winner}`);
        lines.push(`   Chi-square: χ²=${comp.chiSquare.chiSquare.toFixed(3)}, p=${comp.chiSquare.pValue.toFixed(4)}`);
        lines.push(`   Significant: ${comp.significant ? '✅ YES (p < 0.05)' : '❌ NO (p ≥ 0.05)'}`);
        lines.push(`   Effect size (Cohen's h): ${comp.effectSize.toFixed(3)}`);
      }
      return lines.join('\n');
    },

    /**
     * Export results as JSON
     */
    toJSON(runResults) {
      const data = runResults || results;
      return {
        raw: data,
        analysis: this.analyze(data)
      };
    },

    /**
     * Clear stored results
     */
    clear() {
      results.length = 0;
      return this;
    },

    /**
     * Get raw results
     */
    getResults() {
      return [...results];
    }
  };
}

// Import for t-test (used in analyze)
import { welchTTest } from './stats.js';
