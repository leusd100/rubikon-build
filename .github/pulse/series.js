export function repetitions(n = 3) {
  if (![1, 3, 5].includes(n))
    throw Error("Дозволено 1, 3 або 5 прогонів на профіль.");
  return n;
}
export function plan(count) {
  return {
    method: 3,
    count: repetitions(count),
    profiles: [
      ["mobile", 390, 844, 2],
      ["desktop", 1440, 900, 1],
    ],
    delay: 1800,
    locale: "uk-UA",
    network: "native",
    cpu: "native",
    resources: "origin-get",
    cache: "new-context",
  };
}
