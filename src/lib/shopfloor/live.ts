import "server-only";
import { prisma } from "@/lib/prisma/db";
import { istToday } from "./format";
import { REJECT_WAITING } from "./rules";

/** Changes whenever something on the shop screens does, so an open screen can ask cheaply if it is out of date. */
export async function liveVersion(): Promise<string> {
  const [row] = await prisma.$queryRaw<{ version: string }[]>`
    SELECT concat_ws('|',
      (SELECT concat(count(*), ',', count("undoneAt")) FROM shop_entries),
      -- Workers can still send pieces on after saving them, which changes the move and not the entry.
      (SELECT sum(hashtext(m.id || coalesce(m."toWork"::text, ''))) FROM shop_moves m JOIN shop_entries e ON e.id = m."entryId" WHERE e.kind = 'WORK' AND e."createdAt" > (now() AT TIME ZONE 'utc') - interval '26 hours'),
      -- Deciding about bad pieces changes the entry and adds none.
      (SELECT count(*) FROM shop_entries WHERE kind = 'REJECT' AND notes = ${REJECT_WAITING}),
      (SELECT concat(count(*), ',', sum("qtyOnHand"), ',', max("updatedAt")) FROM stock_balances),
      (SELECT concat(count(*), ',', max("updatedAt")) FROM casting_masters),
      (SELECT concat(count(*), ',', max("updatedAt")) FROM variant_bom_items)
    ) AS version`;
  // At midnight "done today" starts again.
  return `${istToday()}|${row.version}`;
}
