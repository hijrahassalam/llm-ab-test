/**
 * Blind evaluation system for LLM A/B testing.
 * Judges score responses without knowing which model produced them.
 */

/**
 * Create a blind evaluator that shuffles and anonymizes responses
 */
export function createBlindEvaluator(judgeFn) {
  if (typeof judgeFn !== 'function') {
    throw new Error('Judge function is required');
  }
  return {
    /**
     * Evaluate responses blindly. Responses are shuffled so the judge
     * cannot know which model produced which response.
     * @param {string} prompt - The original prompt
     * @param {Object[]} responses - Array of { model, response, metadata }
     * @returns {Object[]} Array of { model, score, reasoning }
     */
    async evaluate(prompt, responses) {
      // Shuffle responses to remove positional bias
      const shuffled = responses.map((r, i) => ({ ...r, originalIndex: i }));
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      // Create anonymous entries
      const anonymous = shuffled.map((r, i) => ({
        id: `response_${i}`,
        response: r.response,
        prompt
      }));
      // Score each response
      const scores = [];
      for (const entry of anonymous) {
        try {
          const result = await judgeFn(prompt, entry.response);
          scores.push({
            id: entry.id,
            score: typeof result === 'number' ? result : result.score,
            reasoning: typeof result === 'number' ? '' : (result.reasoning || '')
          });
        } catch {
          scores.push({ id: entry.id, score: 0, reasoning: 'Evaluation failed' });
        }
      }
      // Map back to models
      return shuffled.map((r, i) => ({
        model: r.model,
        score: scores[i].score,
        reasoning: scores[i].reasoning,
        response: r.response
      }));
    },

    /**
     * Pairwise comparison: judge picks the better of two responses
     */
    async compare(prompt, responseA, responseB) {
      // Randomize order to avoid positional bias
      const flip = Math.random() > 0.5;
      const first = flip ? responseA : responseB;
      const second = flip ? responseB : responseA;
      const firstLabel = flip ? 'A' : 'B';
      const secondLabel = flip ? 'B' : 'A';
      try {
        const result = await judgeFn(prompt, [first, second]);
        if (typeof result === 'object' && result.winner) {
          const winnerLabel = result.winner;
          return {
            winner: winnerLabel === firstLabel
              ? (flip ? 'A' : 'B')
              : (flip ? 'B' : 'A'),
            reasoning: result.reasoning || '',
            confidence: result.confidence || 0.5
          };
        }
        return result;
      } catch {
        return { winner: 'tie', reasoning: 'Evaluation failed', confidence: 0 };
      }
    }
  };
}

/**
 * Default quality judge that uses heuristic scoring
 * (useful for testing and demos)
 */
export function defaultJudge(prompt, response) {
  const text = typeof response === 'string' ? response : String(response);
  let score = 50;
  // Length heuristic
  const words = text.split(/\s+/).filter(Boolean).length;
  if (words > 50) score += 10;
  if (words > 100) score += 5;
  if (words < 10) score -= 15;
  // Structure heuristic
  if (text.includes('\n')) score += 5;
  if (/\d+\./.test(text) || /[-•]/.test(text)) score += 5;
  // Code blocks
  if (text.includes('```')) score += 5;
  // Avoid repetition
  const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 0);
  if (sentences.length > 1) {
    const unique = new Set(sentences.map(s => s.trim().toLowerCase()));
    if (unique.size / sentences.length > 0.8) score += 5;
  }
  return {
    score: Math.max(0, Math.min(100, score)),
    reasoning: 'Heuristic quality score'
  };
}
