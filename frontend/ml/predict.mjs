import legacyParams from './legacy-weights.mjs'
import currentParams from './weights.mjs'
import { features, legacyFeatures } from '../lib/features.mjs'

// The UI shows the largest contributions to the linear predictor, never an
// approval probability. The feature vector is kept with each example for reuse.
export function predict(answers) {
  const legacy = 'term' in answers
  const params = legacy ? legacyParams : currentParams
  const vector = legacy ? legacyFeatures(answers) : features(answers)
  const factors = Object.entries(vector).map(([key,v])=>({
    key, contribution: +(params.weights[key] * v).toFixed(6)
  })).sort((a,b)=>b.contribution-a.contribution)
  const logit = factors.reduce((sum,f)=>sum+f.contribution,params.intercept)
  return {
    model: params.version, training:params.training,
    features: vector, factors, score: +(1/(1+Math.exp(-logit))).toFixed(6),
    level: logit >= 0 ? 'high' : logit >= -1.6 ? 'medium' : 'low'
  }
}
