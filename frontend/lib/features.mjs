// Derived quantities for an educational model. No real bank data or policies.
export function features(a) {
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
