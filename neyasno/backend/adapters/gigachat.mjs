// Optional server-side integration point. Receives only approved labels and directions.
// Return a list of {key, direction, phrase} in original order. phrase is "a" or "b".
// Arbitrary generated text is never rendered. No network calls in this version.
export async function planExplanation(factors, {signal}) {
  return null
}
