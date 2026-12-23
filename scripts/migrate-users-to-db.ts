/**
 * One-time migration: copy user accounts from the JSON store (config/people.json, local or GitHub)
 * into Postgres (public.users_wbr). Safe to re-run: each person is upserted by id.
 *
 *   DATABASE_URL=... npm run migrate:users           # migrate
 *   DATABASE_URL=... npm run migrate:users -- --dry   # show what would happen, write nothing
 *
 * Reads the same storage the app uses (GitHub when GITHUB_* is set, otherwise ./.data), so run it
 * with the deployment's env. Passwords are copied as-is (salt + hash, and the sealed copy if present);
 * nothing is re-hashed, so every existing login keeps working.
 */
import { createStorage } from '../src/lib/storage';
import { pgPeopleStore } from '../src/lib/auth/peopleStore';
import { isLocationScoped, roleForMigratedEmail } from '../src/lib/auth/roles';
import type { Person } from '../src/lib/types';

const dry = process.argv.includes('--dry');
// The single Kutlerri Admin; everyone else is migrated as Super Admin.
const KUTLERRI_ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@kutlerri.ai';

async function main() {
  const storage = createStorage();
  const people = (await storage.get<Person[]>('config/people.json')) ?? [];
  if (!people.length) {
    console.log('No people found in config/people.json - nothing to migrate.');
    return;
  }
  console.log(`Found ${people.length} account(s) in the JSON store.`);

  let written = 0;
  for (const p of people) {
    const sealed = p.pw ? ' (+ sealed password)' : '';
    // Re-map to the five-role scheme: the one Kutlerri Admin email -> Kutlerri Admin, everyone else -> Super Admin.
    const role = roleForMigratedEmail(p.email, KUTLERRI_ADMIN_EMAIL);
    const locations = isLocationScoped(role) ? (p.locations ?? []) : []; // super/kutlerri are not location-scoped
    if (dry) {
      console.log(`  would upsert  ${p.email.padEnd(32)} ${String((p as { role?: string }).role)} -> ${role}${sealed}`);
      continue;
    }
    await pgPeopleStore.put({
      id: p.id,
      email: p.email,
      name: p.name,
      role,
      locations,
      salt: p.salt,
      hash: p.hash,
      pw: p.pw,
    });
    written++;
    console.log(`  upserted      ${p.email.padEnd(32)} ${role}${sealed}`);
  }

  if (dry) console.log('\nDry run: nothing was written.');
  else console.log(`\nDone. ${written} account(s) are now in public.users_wbr.`);
}

main().then(
  () => process.exit(0),
  (e) => { console.error('Migration failed:', e); process.exit(1); },
);
