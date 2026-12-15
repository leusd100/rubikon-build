import { company } from './company';

export const [serhiiName, dmytroName] = company.founders;
export const serhiiGenitive = 'Леуса Сергія Івановича';

/** Who leads the work, one wording for every page that names them (HOME «Хто веде роботу», the /angary route stamp).
 *  Before 2026-10 /angary carried a third version of the roles. */
export const leadership = [
  { name: serhiiName, role: 'Будівельний напрям, організація виконання' },
  { name: dmytroName, role: 'Робота з клієнтами, розвиток RUBIKON' },
] as const;
