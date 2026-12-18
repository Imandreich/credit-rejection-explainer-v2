export function toSummary({ id, number, createdAt, status, answers }) {
  return {
    id,
    number,
    createdAt,
    status,
    amount: answers.amount,
    ...('term' in answers
      ? { term: answers.term }
      : { name_contract_type: answers.name_contract_type })
  };
}
