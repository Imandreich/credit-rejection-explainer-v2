// Compare the bank's monthly payment and the requested amount with declared income.
// The product type determines the wording of the question, not the risk score.
export function features(a) {
  const scale = Math.max(a.income, 1)
  return {
    payment: Math.min(1.5, a.payment / scale),
    amount: Math.min(3, a.amount / (12 * scale)),
    tenure: Math.exp(-a.tenure / 9)
  }
}

// Only for retries of saved v1 applications.
export function legacyFeatures(a) {
  const scale = Math.max(a.income, 1)
  return {
    principal: Math.min(1.5, (a.amount / a.term) / scale),
    expenses: Math.min(1.5, a.expenses / scale),
    loans: Math.min(1.5, a.loans / scale),
    cards: Math.min(4, a.cards / scale),
    late: a.late === 'yes' ? Math.min(1, Math.log1p(a.days) / Math.log(91)) : 0,
    tenure: Math.exp(-a.tenure / 9)
  }
}
