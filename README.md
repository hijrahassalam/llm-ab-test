# llm-ab-test

> *"I thought GPT-4 was better than MiMo. After 1,000 blind tests, MiMo won 62% of the time at 10x lower cost. You cannot optimize what you do not measure."*

[![npm](https://img.shields.io/npm/v/llm-ab-test)](https://www.npmjs.com/package/llm-ab-test)
[![license](https://img.shields.io/npm/l/llm-ab-test)](https://github.com/hijrahassalam/llm-ab-test/blob/main/LICENSE)
[![zero-deps](https://img.shields.io/badge/dependencies-0-brightgreen)]()
[![node](https://img.shields.io/badge/node-%3E%3D18-blue)]()

A/B test LLM models (OpenAI, Anthropic, Xiaomi MiMo, or any model) with **built-in statistical significance testing**. Zero dependencies. Blind evaluation. Real numbers.

## ✨ Features

- 🧪 **Blind evaluation** — judges score responses without knowing which model produced them
- 📊 **Statistical significance** — chi-square tests, p-values, confidence intervals (all built-in)
- 🔬 **Comprehensive metrics** — win rate, quality score, latency, cost, tokens, cost-per-quality
- 📈 **Confidence intervals** — Wilson score for proportions, t-intervals for means
- ⚡ **Zero dependencies** — pure ESM, no external stats libraries
- 🖥️ **CLI + Library** — use from command line or import as a module
- 🤖 **Model agnostic** — works with OpenAI, Anthropic, Xiaomi MiMo, local models, or anything

## 🚀 Quick Start

```bash
npm install llm-ab-test
```

### Library API

```js
import { createExperiment } from 'llm-ab-test';

const experiment = createExperiment({ iterations: 50 });

// Add models with handler functions
experiment.addModel('gpt-4', async (prompt) => {
  const res = await callOpenAI(prompt);
  return { response: res.text, tokens: res.usage.total, cost: 0.03, latency: 1200 };
});

experiment.addModel('mimo', async (prompt) => {
  const res = await callMiMo(prompt);
  return { response: res.text, tokens: res.usage.total, cost: 0.003, latency: 400 };
});

// Run with blind evaluation
const results = await experiment.run([
  'Explain quantum computing',
  'Write a sorting algorithm',
  'What is dependency injection?'
], {
  judge: async (prompt, response) => {
    // Your judge function — scores WITHOUT knowing which model
    return { score: scoreResponse(response), reasoning: '...' };
  }
});

// Get statistical analysis
const analysis = experiment.analyze(results);
console.log(experiment.report(analysis));
```

### CLI

```bash
# Run from config file
llm-ab-test run --config ab-test.json

# View results
llm-ab-test report results.json

# Quick test (uses mock handlers)
llm-ab-test quick gpt-4 mimo --prompt "Explain AI" --iterations 10
```

## 📖 API Reference

### `createExperiment(options)`

Create a new experiment instance.

- `iterations` (number, default: 1) — Iterations per prompt
- `verbose` (boolean, default: false) — Log progress to stderr

### `experiment.addModel(name, handler)`

Register a model. Handler signature:

```js
async (prompt) => ({
  response: string,  // Model's response
  tokens: number,    // Token count
  cost: number,      // Cost in dollars
  latency: number    // Latency in ms
})
```

### `experiment.run(prompts, options)`

Run the experiment. Returns raw results.

- `prompts` (string[]) — Array of test prompts
- `options.judge` (function) — Blind judge function
- `options.iterations` (number) — Override iterations

### `experiment.analyze(results?)`

Returns statistical analysis with:
- `summary` — Total tests, model count, prompts
- `modelStats` — Per-model: win rate, quality, latency, cost, CIs
- `comparisons` — Pairwise: chi-square, p-value, effect size, significance
- `ranking` — Models ranked by quality score

### `experiment.report(analysis?)`

Generate formatted text report.

### `experiment.toJSON(results?)`

Export full results as JSON with raw data and analysis.

## 📊 Statistical Methods

| Method | Use Case |
|--------|----------|
| Chi-square test | Win rate significance (2×2 contingency) |
| Wilson score CI | Confidence interval for proportions |
| Welch's t-test | Comparing mean scores between models |
| Cohen's h | Effect size for proportion differences |
| Mean CI | Confidence interval for continuous metrics |

All implemented from scratch — no external stats libraries.

## 🧠 Blind Evaluation

The key differentiator. Your judge function scores responses **without knowing which model produced them**:

```js
const judge = async (prompt, response) => {
  // You only see the prompt and response — model identity is hidden
  const score = await rateQuality(response);
  return { score: 0-100, reasoning: '...' };
};
```

Responses are shuffled before evaluation to eliminate positional bias.

## ⚙️ Example Config

```json
{
  "models": [
    { "name": "gpt-4", "handler": "./handlers/openai.js" },
    { "name": "mimo", "handler": "./handlers/mimo.js" }
  ],
  "prompts": [
    "Explain quantum computing",
    "Write a sorting algorithm"
  ],
  "judge": "./judges/quality.js",
  "iterations": 10
}
```

## 📄 CLI Reference

```bash
llm-ab-test run --config <file>       Run experiment from JSON config
llm-ab-test report <results.json>     Display formatted report
llm-ab-test quick <a> <b> --prompt <text> [--iterations N] [--output file]
```

## 🤖 Supported Models

Works with any LLM — just provide a handler function:

- **OpenAI**: GPT-4, GPT-4o, GPT-3.5-turbo
- **Anthropic**: Claude 3 Opus, Sonnet, Haiku
- **Xiaomi**: MiMo-7B, MiMo-7B-RL and other MiMo models
- **Google**: Gemini Pro, Gemini Ultra
- **Meta**: Llama 3, Llama 2
- **Local**: Ollama, vLLM, llama.cpp, any OpenAI-compatible API

## 📜 License

MIT
