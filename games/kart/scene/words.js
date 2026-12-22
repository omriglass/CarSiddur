// What the scenes beside the road have to say about this very race.
import { nameOf } from "../net/director.js";
import { ahead } from "../race/rules.js";

/** The name that burns at the gate of the camp. */
export const fireName = (race) => nameOf(race.leader);

/** Four boards, one after the other. The writers know who leads, who follows and what they think of it. */
const BOARDS = {
  behind: [
    ({ leader, time }) => [`${leader}|היה כאן`, `לפני|${time} שניות`, "עם חלון פתוח", "ושר בקול|(לא יפה)"],
    ({ leader }) => ["רואה את הגב|שלפניך?", `זה הגב|של ${leader}`, "יש לו דלק", "ואין לו בושה"],
    ({ next }) => ["רק עוד קצת", `${next}|כבר מזיע`, "אפשר לעקוף", "אבל בנימוס"],
  ],
  first: [
    ({ next }) => ["מקום ראשון!", "אין אף אחד|לפניך", `${next}|קצת מאחור`, "לא להסתכל|במראה"],
    () => ["כביש ריק", "אור יפה", "איזה שקט", "חשוד מאוד"],
  ],
  any: [
    () => ["תזכורת", "הרכב הזה|מוזמן ב־16:00", "לרופא שיניים", "נא להחזיר|עם דלק"],
    ({ last }) => ["מי שמגיע|אחרון", "שוטף את|כל הרכבים", `${last}`, "הדלי מחכה"],
    () => ["עגבניות", "מלפפונים", "גבינה 5%", "סליחה, זאת|רשימת קניות"],
    () => ["ילדים", "מתי מגיעים?", "עוד מעט", "מתי מגיעים?"],
  ],
};
export function boardLines(race, me, q) {
  const cars = race.rank?.map((i) => race.cars[i]) || race.cars;
  const place = cars.indexOf(cars.find((c) => c.spec === me.spec));
  const { leader } = race;
  const v = {
    leader: nameOf(leader),
    next: nameOf(cars[place === 0 ? 1 : Math.max(0, place - 1)] || leader),
    last: nameOf(cars.at(-1)),
    time: Math.max(1, Math.round(Math.max(0, ahead(race.T, me.s, leader.s)) / 28)),
  };
  const list = [...(place === 0 ? BOARDS.first : BOARDS.behind), ...BOARDS.any];
  return list[(q.id * 5 + Math.abs(race.seed)) % list.length](v);
}
