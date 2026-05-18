import { v4 as uuid } from "uuid";
import { db } from "./index";
import { scripts } from "./schema";
import { SEED_SCRIPTS } from "../scripts";

const existing = db.select().from(scripts).all();
if (existing.length > 0) {
  console.log(`scripts already seeded (${existing.length} rows). skipping.`);
  process.exit(0);
}

for (const s of SEED_SCRIPTS) {
  db.insert(scripts).values({ id: uuid(), ...s }).run();
  console.log(`seeded ${s.language}: ${s.title}`);
}
