import type { PeopleStore } from '../../src/lib/auth/peopleStore';
import type { Person } from '../../src/lib/types';

/** In-memory PeopleStore for tests, the same idea as budget.test.ts's memory() SettingsStore. */
export function memoryPeople(seed: Person[] = []): PeopleStore {
  const rows = new Map<string, Person>(seed.map((p) => [p.id, { ...p }]));
  const clone = (p: Person): Person => ({ ...p, locations: [...p.locations] });
  return {
    async list() {
      return [...rows.values()].map(clone).sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.id.localeCompare(b.id));
    },
    async get(id) {
      const p = rows.get(id);
      return p ? clone(p) : null;
    },
    async getByEmail(email) {
      const e = email.trim().toLowerCase();
      const p = [...rows.values()].find((x) => x.email.toLowerCase() === e);
      return p ? clone(p) : null;
    },
    async put(p) {
      rows.set(p.id, clone(p));
    },
    async remove(id) {
      rows.delete(id);
    },
    async markLogin() {
      /* no-op in tests */
    },
  };
}
