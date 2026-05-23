/**
 * Built-in statistical analysis for A/B testing LLM models.
 * No external dependencies — chi-square, p-value, confidence intervals.
 */

// Gamma function approximation (Lanczos)
function gamma(z) {
  if (z < 0.5) {
    return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
  }
  z -= 1;
  const g = 7;
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7
  ];
  let x = c[0];
  for (let i = 1; i < g + 2; i++) {
    x += c[i] / (z + i);
  }
  const t = z + g + 0.5;
  return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
}

// Log gamma for large values
function logGamma(z) {
  if (z < 0.5) {
    return Math.log(Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z)));
  }
  z -= 1;
  const g = 7;
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7
  ];
  let x = c[0];
  for (let i = 1; i < g + 2; i++) {
    x += c[i] / (z + i);
  }
  const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

/**
 * Regularized lower incomplete gamma function: P(a, x)
 */
function gammaCDF(x, a) {
  if (x <= 0) return 0;
  if (x < a + 1) {
    // Series expansion for P(a,x)
    let sum = 1 / a;
    let term = 1 / a;
    for (let n = 1; n < 300; n++) {
      term *= x / (a + n);
      sum += term;
      if (Math.abs(term) < 1e-14) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
  } else {
    // Continued fraction for Q(a,x) = 1 - P(a,x)
    // Using modified Lentz method (Numerical Recipes)
    const FPMIN = 1e-300;
    let b = x + 1 - a;
    let c = 1e30;
    let d = 1 / b;
    let h = d;
    for (let i = 1; i <= 300; i++) {
      const an = -i * (i - a);
      b += 2;
      d = an * d + b;
      if (Math.abs(d) < FPMIN) d = FPMIN;
      c = b + an / c;
      if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d;
      const delta = d * c;
      h *= delta;
      if (Math.abs(delta - 1) < 1e-14) break;
    }
    return 1 - h * Math.exp(-x + a * Math.log(x) - logGamma(a));
  }
}

/**
 * Chi-square CDF: P(X ≤ x) for given degrees of freedom
 */
export function chiSquareCDF(x, df) {
  if (x <= 0) return 0;
  return gammaCDF(x / 2, df / 2);
}

/**
 * Chi-square p-value: P(X ≥ x) = 1 - CDF
 */
export function chiSquarePValue(x, df) {
  return 1 - chiSquareCDF(x, df);
}

/**
 * Chi-square test for 2x2 contingency table
 * [a, b]   model A wins, model B wins
 * [c, d]   model A losses, model B losses
 */
export function chiSquareTest(a, b, c, d) {
  const n = a + b + c + d;
  if (n === 0) return { chiSquare: 0, pValue: 1, df: 1 };
  const rowTotals = [a + b, c + d];
  const colTotals = [a + c, b + d];
  let chiSq = 0;
  const observed = [[a, b], [c, d]];
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 2; j++) {
      const expected = (rowTotals[i] * colTotals[j]) / n;
      if (expected > 0) {
        chiSq += Math.pow(observed[i][j] - expected, 2) / expected;
      }
    }
  }
  // Yates' correction for 2x2
  let yatesChiSq = 0;
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 2; j++) {
      const expected = (rowTotals[i] * colTotals[j]) / n;
      if (expected > 0) {
        yatesChiSq += Math.pow(Math.abs(observed[i][j] - expected) - 0.5, 2) / expected;
      }
    }
  }
  const pValue = chiSquarePValue(yatesChiSq, 1);
  return { chiSquare: yatesChiSq, pValue, df: 1 };
}

/**
 * Normal inverse CDF (probit function) using rational approximation
 */
export function normalInverseCDF(p) {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  if (p === 0.5) return 0;
  if (p < 0.5) return -normalInverseCDF(1 - p);
  const t = Math.sqrt(-2 * Math.log(1 - p));
  const c0 = 2.515517;
  const c1 = 0.802853;
  const c2 = 0.010328;
  const d1 = 1.432788;
  const d2 = 0.189269;
  const d3 = 0.001308;
  return t - (c0 + c1 * t + c2 * t * t) / (1 + d1 * t + d2 * t * t + d3 * t * t * t);
}

/**
 * Wilson score confidence interval for a proportion
 */
export function wilsonCI(wins, total, confidence = 0.95) {
  if (total === 0) return { lower: 0, upper: 1, point: 0 };
  const z = normalInverseCDF(1 - (1 - confidence) / 2);
  const p = wins / total;
  const denom = 1 + z * z / total;
  const center = (p + z * z / (2 * total)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p) + z * z / (4 * total)) / total)) / denom;
  return {
    lower: Math.max(0, center - margin),
    upper: Math.min(1, center + margin),
    point: p
  };
}

/**
 * Standard error of the mean
 */
export function standardError(values) {
  if (values.length <= 1) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) / (values.length - 1);
  return Math.sqrt(variance / values.length);
}

/**
 * Confidence interval for the mean using t-distribution approximation
 */
export function meanCI(values, confidence = 0.95) {
  if (values.length <= 1) {
    const val = values.length === 1 ? values[0] : 0;
    return { lower: val, upper: val, mean: val, se: 0 };
  }
  const n = values.length;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const se = standardError(values);
  // Use normal approximation for large n, t-approximation for small n
  const df = n - 1;
  // Approximate t-value using normal for n > 30, otherwise use rough t-approx
  let tVal;
  if (df > 30) {
    tVal = normalInverseCDF(1 - (1 - confidence) / 2);
  } else {
    // Rough t-value approximation (good enough for practical use)
    const z = normalInverseCDF(1 - (1 - confidence) / 2);
    const g = (z * z * z + z) / (4 * df);
    tVal = z + g;
  }
  return {
    lower: mean - tVal * se,
    upper: mean + tVal * se,
    mean,
    se
  };
}

/**
 * Two-sample t-test (Welch's) for comparing means
 */
export function welchTTest(sample1, sample2) {
  const n1 = sample1.length;
  const n2 = sample2.length;
  if (n1 < 2 || n2 < 2) return { t: 0, pValue: 1, df: 0 };
  const mean1 = sample1.reduce((a, b) => a + b, 0) / n1;
  const mean2 = sample2.reduce((a, b) => a + b, 0) / n2;
  const var1 = sample1.reduce((s, v) => s + Math.pow(v - mean1, 2), 0) / (n1 - 1);
  const var2 = sample2.reduce((s, v) => s + Math.pow(v - mean2, 2), 0) / (n2 - 1);
  const se = Math.sqrt(var1 / n1 + var2 / n2);
  if (se === 0) return { t: 0, pValue: 1, df: 0 };
  const t = (mean1 - mean2) / se;
  // Welch–Satterthwaite degrees of freedom
  const df = Math.pow(var1 / n1 + var2 / n2, 2) /
    (Math.pow(var1 / n1, 2) / (n1 - 1) + Math.pow(var2 / n2, 2) / (n2 - 1));
  // Approximate p-value using normal for large df
  const pValue = 2 * (1 - normalCDF(Math.abs(t)));
  return { t, pValue, df };
}

function normalCDF(x) {
  return 0.5 * (1 + erf(x / Math.sqrt(2)));
}

function erf(x) {
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const p = 0.3275911;
  const sign = x >= 0 ? 1 : -1;
  x = Math.abs(x);
  const t = 1 / (1 + p * x);
  const y = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
  return sign * y;
}

/**
 * Effect size (Cohen's h) for comparing two proportions
 */
export function cohensH(p1, p2) {
  return 2 * Math.asin(Math.sqrt(p1)) - 2 * Math.asin(Math.sqrt(p2));
}
