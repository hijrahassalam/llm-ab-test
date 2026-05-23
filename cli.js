#!/usr/bin/env node

/**
 * CLI for llm-ab-test
 */

import { createExperiment } from './lib/experiment.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const command = args[0];

function usage() {
  console.log(`
llm-ab-test — A/B test LLM models with statistical significance

Usage:
  llm-ab-test run --config <file>         Run experiment from config
  llm-ab-test report <results.json>       Display report from results file
  llm-ab-test quick <model-a> <model-b>   Quick test two models
    --prompt <text>                         Test prompt (required)
    --judge <file>                          Judge function module
    --output <file>                         Save results to file
    --iterations <n>                        Iterations per prompt (default: 1)

Examples:
  llm-ab-test run --config ab-test.json
  llm-ab-test report results.json
  llm-ab-test quick gpt-4 mimo --prompt "Explain quantum computing"
`);
}

if (!command || command === '--help' || command === '-h') {
  usage();
  process.exit(0);
}

async function loadModule(path) {
  const mod = await import(resolve(path));
  return mod.default || mod;
}

async function runConfig(configPath) {
  const config = JSON.parse(readFileSync(resolve(configPath), 'utf-8'));
  const experiment = createExperiment({
    iterations: config.iterations || 1,
    verbose: true
  });
  // Register models
  for (const model of config.models) {
    if (model.handlerPath) {
      const handler = (await loadModule(model.handlerPath)).default || (await loadModule(model.handlerPath));
      experiment.addModel(model.name, typeof handler === 'function' ? handler : handler.handler);
    } else if (model.handler) {
      // Inline handler from config (must be a function string or module path)
      const handler = (await loadModule(model.handler));
      experiment.addModel(model.name, typeof handler === 'function' ? handler : handler.default || handler.handler);
    }
  }
  // Load judge
  let judge;
  if (config.judgePath) {
    const mod = await loadModule(config.judgePath);
    judge = typeof mod === 'function' ? mod : mod.default || mod.judge;
  } else if (config.judge) {
    const mod = await loadModule(config.judge);
    judge = typeof mod === 'function' ? mod : mod.default || mod.judge;
  }
  console.log(`Running experiment with ${experiment.getModelNames().length} models on ${config.prompts.length} prompts...`);
  const results = await experiment.run(config.prompts, { judge });
  const analysis = experiment.analyze(results);
  console.log('\n' + experiment.report(analysis));
  // Save results
  const outputFile = config.output || 'results.json';
  writeFileSync(outputFile, JSON.stringify(experiment.toJSON(results), null, 2));
  console.log(`\nResults saved to ${outputFile}`);
}

async function quickTest() {
  const modelA = args[1];
  const modelB = args[2];
  if (!modelA || !modelB) {
    console.error('Error: Two model names required');
    usage();
    process.exit(1);
  }
  const promptIdx = args.indexOf('--prompt');
  const prompt = promptIdx !== -1 ? args[promptIdx + 1] : null;
  if (!prompt) {
    console.error('Error: --prompt is required');
    usage();
    process.exit(1);
  }
  const iterIdx = args.indexOf('--iterations');
  const iterations = iterIdx !== -1 ? parseInt(args[iterIdx + 1]) : 3;
  const outputIdx = args.indexOf('--output');
  const outputFile = outputIdx !== -1 ? args[outputIdx + 1] : null;
  const experiment = createExperiment({ iterations, verbose: true });
  // For quick mode, use simple echo handlers (users should provide real handlers)
  experiment.addModel(modelA, async (p) => ({
    response: `[${modelA}] Response to: ${p}`,
    tokens: 100,
    cost: 0.01,
    latency: 500
  }));
  experiment.addModel(modelB, async (p) => ({
    response: `[${modelB}] Response to: ${p}`,
    tokens: 80,
    cost: 0.005,
    latency: 300
  }));
  const results = await experiment.run([prompt]);
  const analysis = experiment.analyze(results);
  console.log('\n' + experiment.report(analysis));
  if (outputFile) {
    writeFileSync(outputFile, JSON.stringify(experiment.toJSON(results), null, 2));
    console.log(`\nResults saved to ${outputFile}`);
  }
}

async function showReport(filePath) {
  const data = JSON.parse(readFileSync(resolve(filePath), 'utf-8'));
  const experiment = createExperiment();
  // If we have raw results, re-analyze
  if (data.raw && data.analysis) {
    console.log(experiment.report(data.analysis));
  } else {
    console.log('No valid analysis data found in file.');
    process.exit(1);
  }
}

switch (command) {
  case 'run':
    if (!args.includes('--config')) {
      console.error('Error: --config <file> required');
      usage();
      process.exit(1);
    }
    runConfig(args[args.indexOf('--config') + 1]).catch(err => {
      console.error('Error:', err.message);
      process.exit(1);
    });
    break;
  case 'report':
    if (!args[1]) {
      console.error('Error: Results file path required');
      usage();
      process.exit(1);
    }
    showReport(args[1]).catch(err => {
      console.error('Error:', err.message);
      process.exit(1);
    });
    break;
  case 'quick':
    quickTest().catch(err => {
      console.error('Error:', err.message);
      process.exit(1);
    });
    break;
  default:
    console.error(`Unknown command: ${command}`);
    usage();
    process.exit(1);
}
