import { tv } from "@/i18n/he";

interface SiddurCar {
  name: string;
  access_code?: string | null;
  is_replaced?: boolean;
  replacement_code?: string | null;
  replacement_plate?: string | null;
}

/** The label's parts: the name, whether the car shows as replaced, the code to type and (replaced only) the plate. */
export interface CarLabelParts {
  name: string;
  replaced: boolean;
  code: string | null;
  plate: string | null;
}

/** The label's parts, for a narrow grid header that keeps the code on its own line (owner 2026-11-23). */
export function siddurCarParts(car: SiddurCar): CarLabelParts {
  return {
    name: car.name,
    replaced: !!car.is_replaced,
    code: (car.is_replaced ? car.replacement_code : car.access_code) ?? null,
    plate: car.is_replaced ? car.replacement_plate ?? null : null,
  };
}

/** Published car labels always use the currently active car's code; a car without one shows its name only (owner 2026-10-21). */
export function siddurCarName(car: SiddurCar | null | undefined): string {
  if (!car) return "";
  const { code } = siddurCarParts(car);
  const name = car.is_replaced ? tv("siddurCar.replacementName", { name: car.name }) : car.name;
  return code ? tv("siddurCar.withCode", { name, code: `⁦${code}⁩` }) : name;
}

/** RC2: the key of `useCarReplacedDays`' map. */
export function carReplacedKey(carId: string, day: string): string {
  return `${carId}|${day}`;
}

/**
 * RC2 (owner 2026-11-26 / 2026-12-04): the car as it reads on `day` - "(חלופי)" when the replacement was on at any
 * point that day (`car_replaced_days`, inclusive; every later day while it is on). The replacement code only on today
 * and later days while the replacement is on now (a past replacement's code is irrelevant); otherwise a replaced day
 * shows no code, and a day that is not replaced shows the car's own code. Without the day data (still loading, no
 * day) the live switch decides, as before.
 */
export function carOnDay<C extends SiddurCar & { id: string }>(
  car: C,
  replacedDays: ReadonlyMap<string, string | null> | undefined,
  day: string | null | undefined,
  today: string,
): C {
  if (!replacedDays || !day) return car;
  const key = carReplacedKey(car.id, day);
  if (!replacedDays.has(key)) return { ...car, is_replaced: false, replacement_code: null, replacement_plate: null };
  const liveCode = car.is_replaced && day >= today ? car.replacement_code ?? null : null;
  return { ...car, is_replaced: true, replacement_code: liveCode, replacement_plate: replacedDays.get(key) ?? (car.is_replaced ? car.replacement_plate ?? null : null) };
}
