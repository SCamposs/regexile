export type Passage = "default" | "nothing";

export type RemnantStep<Id extends string, Rune> = { id: Id; rune: Rune };

export function traceRemnants<Id extends string, Rune>(steps: readonly RemnantStep<Id, Rune>[], passage: Passage) {
  return steps.map((step, index) => ({
    step,
    received: passage === "default" ? steps.slice(0, index) : [],
    passesTo: passage === "default" ? steps.slice(index + 1) : [],
  }));
}

// An excavation modifier starts with the blast at its origin.
export function blastCoverage(origin: number, blastCount: number) {
  return Array.from({ length: blastCount }, (_, index) => index < origin ? "earlier" :
    index === origin ? "origin" : "later");
}
