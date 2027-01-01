# Manufacturing

Everything is under **Manufacturing** in the menu. The Overview shows where all material is. Wrong entries are undone from the **Shop book**.

| Page | Use it for |
| --- | --- |
| Metal godown | Ingot and scrap stock, jalan %, bill weight checks |
| Foundry & die holders | Give metal, receive castings, metal balance, monthly bill |
| Sections | Machining, drilling and painting done, bad pieces |
| Assembly | What can be made, what is in assembly by product and wattage, short parts |
| Castings | Photos, weight of each lot, products that share a casting |
| Shop book | All entries |

## First setup

1. **Metal godown → Add a metal** for ingot and scrap. The raw material must be in Kg. Then **Count** what is in the godown.
2. **Foundry → Add person or vendor**. On his account, use **Set balance** for the metal he already has.
3. **Castings**: add photos and the usual weight. Untick work a casting does not need. Use **Count pieces** for castings already on the floor.
4. **Parts lists (BOM)**: one per product. **Castings → Use in products** adds a shared casting to many products at once. **Copy parts from a similar product** starts a new list from an existing one.

## Rules

- **Bill weight:** goods receipt compares the bill weight with ours. Outside the allowed difference, Remarks must say why it was accepted.
- **Foundry balance** = metal given − jalan − good castings received. Unused metal that comes back is taken off with its jalan.
- **Bad at the gate:** the pieces go straight back. They are not paid for and stay on his balance.
- **Bad later, sent back to him:** the weight returns to his balance and his payment is deducted at his last rate for that casting.
- **Spoiled in our shop:** the weight goes to our scrap. The foundry man is still paid.
- **His own metal:** his balance does not change. The bill adds his metal price. Outside vendors are always on their own metal.
- **Machining and drilling** can be done in either order. Both are needed before painting, unless switched off for that casting.
- **Weight alert:** a lot more than 5% from the usual weight is marked.
- **Inventory → Stock** lists every casting by place (machining and drilling, painting, in stock, in assembly) from the moment it is received. On Hand and Available below it count only pieces ready for assembly.
- **Assembly** is by product and wattage. It is on the Assembly page and as the last tab in Sections. **Start** takes the ticked parts that are ready out of stock and shows the pieces as in assembly. It needs one casting for every piece; parts left unticked or still short are listed under the product and are taken from stock at the finish. **Finished** adds them to finished products, and can be entered in parts. **Put back** returns the parts, for example to make another wattage. **⋯ → Already assembled** does both steps at once.
- **A part goes bad in assembly:** enter it as bad from stock (Sections → Stock → Bad pieces, or Damaged part), because its replacement comes from there.
- **Invoice** takes finished products first. Then it finishes the ones in assembly. Parts are deducted only for pieces that were not entered in Assembly. An invoice is never refused for short parts; their stock goes below zero and needs a count.
- A part on a parts list cannot be issued for internal use in **Material issues**, because it would be deducted twice.

- **Limited stock counting** (Superadmin → Inventory tracking): a metal is counted once it is added in Metal godown, and a casting from its first shop entry. Other parts not being counted never hold up assembly and are not deducted.

The older casting jobs remain at `/dashboard/manufacturing/casting-jobs`. Use one system for each foundry man, because casting jobs feed payroll and this bill does not.

## Rollout

Apply `prisma/migrations/20261230100000_shop_floor/migration.sql` and `prisma/migrations/20261231090000_in_assembly/migration.sql` before deploying. They add three tables, optional columns and new types. Existing rows are not changed.
