// builds a case off the main thread (a hard case is a few seconds of search on a phone)
import { makeCase } from "./logic.js";
onmessage = (e) => {
  const { day, home, cars, level, seed } = e.data;
  const c = makeCase(day, home, cars, level, seed);
  postMessage(c ? { k: c.k, idx: c.idx } : null);
};
