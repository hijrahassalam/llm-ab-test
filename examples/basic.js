/**
 * Basic example: Compare two LLM models
 * 
 * Run: node examples/basic.js
 */

import { createExperiment, defaultJudge } from '../index.js';

// Mock model handlers (replace with real API calls)
async function gpt4Handler(prompt) {
  // Simulate GPT-4: slower, more expensive, higher quality
  await new Promise(r => setTimeout(r, 100));
  return {
    response: `GPT-4: Here's a comprehensive answer to "${prompt}". ` +
      `This response demonstrates deep understanding and nuance. ` +
      `The key points are: 1) Context matters, 2) Details are important, ` +
      `3) A structured approach yields better results.`,
    tokens: 150,
    cost: 0.03,
    latency: 1200
  };
}

async function mimoHandler(prompt) {
  // Simulate MiMo: faster, cheaper, competitive quality
  await new Promise(r => setTimeout(r, 50));
  return {
    response: `MiMo: Great answer to "${prompt}". ` +
      `Key insights: context is crucial, details matter, and structure helps. ` +
      `Here are the main takeaways in a clear format.`,
    tokens: 100,
    cost: 0.003,
    latency: 400
  };
}

async function main() {
  console.log('🚀 LLM A/B Test - Basic Example\n');

  const experiment = createExperiment({
    iterations: 5,
    verbose: true
  });

  // Register models
  experiment.addModel('gpt-4', gpt4Handler);
  experiment.addModel('mimo', mimoHandler);

  // Test prompts
  const prompts = [
    'Explain quantum computing in simple terms',
    'What are the best practices for API design?',
    'How does machine learning work?',
    'Write a function to sort an array',
    'Explain the difference between REST and GraphQL'
  ];

  console.log(`Testing ${experiment.getModelNames().length} models on ${prompts.length} prompts...\n`);

  // Run experiment
  const results = await experiment.run(prompts);

  // Analyze and report
  const analysis = experiment.analyze(results);
  console.log('\n' + experiment.report(analysis));

  // Export
  const json = experiment.toJSON(results);
  console.log(`\n📊 Full results exported (${json.raw.length} test cases)`);
  
  // Show cost comparison
  const gpt4Stats = analysis.modelStats['gpt-4'];
  const mimoStats = analysis.modelStats['mimo'];
  console.log(`\n💰 Cost Comparison:`);
  console.log(`   GPT-4: $${gpt4Stats.avgCost.toFixed(4)}/request`);
  console.log(`   MiMo:  $${mimoStats.avgCost.toFixed(4)}/request`);
  console.log(`   Savings: ${((1 - mimoStats.avgCost / gpt4Stats.avgCost) * 100).toFixed(0)}%`);
}

main().catch(console.error);
