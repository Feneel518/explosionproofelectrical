# Manufacturing

Everything is under **Manufacturing** in the menu. The Overview shows where all material is. Wrong entries are undone from the **Shop book**.

| Page | Use it for |
| --- | --- |
| Board | Drag castings between stock, machining, drilling, painting and assembly. Open a card for bad pieces and counting |
| Metal godown | Ingot and scrap stock, jalan %, bill weight checks |
| Foundry & die holders | Give metal, receive castings, metal balance, monthly bill |
| Assembly | What can be made, what is in assembly by product and wattage, short parts |
| Castings | Photos, weight of each lot, products that share a casting |
| Shop book | All entries |
| Workers' phones | A link for each worker, what each one did today, and the full history of each |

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
- **Machining, drilling and painting** can be done in any order. A casting is ready to assemble once every step it needs is done.
- **Machined last:** for a casting that is drilled and painted first, choose **Castings → ⋯ → Hindi name, photo, work order and weight → When is it machined? → Last**. After drilling, the phone offers Painting first; machining workers see these at the end of their list, marked with what must be done first. Work can still be entered in any order. It is kept as a `Work order: machining last` line in the casting's description.
- **A new casting is not on the phones** until its pieces are entered: with **Castings came**, or **Castings → Count many**. Castings never counted are pointed out on the Castings page. Count them as New castings, or Drilled and painted if only machining is left. Opening stock on the casting's own page means all work is done, so no section sees those pieces.
- **Board:** dropping a card on a stage starts that work. Nothing is ticked until **Done** is pressed. Completed pieces stay in that stage, marked completed, until they are moved on; after the last stage they go to Ready to assemble. Dropping a card on Ready to assemble marks all its remaining work done. Dropping a ready casting on a product in assembly adds it to those pieces.
- **Done by mistake:** press **Undo** on the completed card, or open any card and undo a stage. It works for some of the pieces, and also from Ready to assemble.
- **Counting** on the Castings page covers pieces lying in stock only. Pieces in a stage are counted from their card on the board.
- **Many castings:** search finds a casting by its name, code, drawing number or the product it is used in. **Castings → Count many** sets the stock of up to 100 castings in one save.
- **Workers' phones:** add each worker with their section and send the link. Opening it once signs that phone in at `/work`; there is no password, and nothing else can be opened with it. They see only their section in Hindi and English, type how many are done, and can undo their own entries of the same day. Pieces sent to the section are under **My work** and are used up first. **More items** has the pieces lying ready that nobody is working on, also when the worker already has some of that casting under My work. Pieces with different work done are listed separately, marked with what is done, so new pieces are never mixed up with drilled and painted ones. After **Done** they choose where the pieces go: a section that still has work on them, or **Keep here**. Pieces kept can be sent later the same day from **Done today**. One undo takes back both the work and the sending. Entries show in the Shop book with the worker's name. **Edit or stop** or **New link** signs the phone out at once.
- **Bad pieces from a worker's phone:** the worker types how many, presses the red **Reject** and chooses what is wrong. In assembly they first choose which part is bad; it is taken from stock, like its replacement. The pieces leave the floor at once and are counted apart from the good ones in **Done today** and **History**. They wait under **Bad pieces** (also shown on Overview and Board) until the office says where they go: back to the foundry (his bill, dated the day it is decided), our scrap metal, or **They are good**, which puts them back. The worker can undo it the same day until the office has decided. Undoing the office's answer in the Shop book only makes the pieces wait again.
- **Several people in one section** share the same list. Each enters only what they did; **Done today** is their own.
- **History:** a worker sees all their own work by date under **History** on the phone, a month at a time. The office sees the same under **Workers' phones → History**, and can print it. It holds what was entered from the worker's phone; entries taken back are left out, and entries typed in by the office are in the Shop book. Days follow Indian time.
- **Photos** are large on the phones, and a tap on the number screen fills the screen with one. A casting photo is made small in the browser before it is uploaded (`src/lib/uploadthing/shrinkImage.ts`, at most 1000 pixels). The file is kept by UploadThing; the database holds only its address.
- **Updating by itself:** workers' phones and the manufacturing pages ask every few seconds if something changed and show it. The board waits while a card is being dragged.
- **Hindi names** are filled in by themselves from the English name (`src/lib/shopfloor/hindiName.ts`). Words it does not know stay in English. Change one under **Castings → ⋯ → Hindi name**; it is kept as a `Hindi name:` line in the casting's description.
- **Weight alert:** a lot more than 5% from the usual weight is marked.
- **Inventory → Stock** lists every casting by place (machining and drilling, painting, in stock, in assembly) from the moment it is received. On Hand and Available below it count only pieces ready for assembly.
- **Assembly** is by product and wattage. It is on the Assembly page and in the Assembly column of the Board. **Start** takes the ticked parts that are ready out of stock and shows the pieces as in assembly. It needs one casting for every piece; parts left unticked or still short are listed under the product. Add them from the Board as they get ready; whatever is still missing at the finish is taken from stock. **Finished** adds them to finished products, and can be entered in parts. **Put back** returns the parts, for example to make another wattage. **⋯ → Already assembled** does both steps at once.
- **A part goes bad in assembly:** enter it as bad from stock (Board → its card in Ready to assemble → Bad pieces, Damaged part on the Assembly page, or **Reject** on the assembly worker's phone), because its replacement comes from there.
- **Invoice** takes finished products first. Then it finishes the ones in assembly. Parts are deducted only for pieces that were not entered in Assembly. An invoice is never refused for short parts; their stock goes below zero and needs a count.
- A part on a parts list cannot be issued for internal use in **Material issues**, because it would be deducted twice.

- **Limited stock counting** (Superadmin → Inventory tracking): a metal is counted once it is added in Metal godown, and a casting from its first shop entry. Other parts not being counted never hold up assembly and are not deducted.

The Sections list is not in the menu, as the Board covers it. It still opens at `/dashboard/manufacturing/sections`.

The older casting jobs, casting workers, material ledger and casting payroll are not in the menu. Open them from **Old records** at the bottom of **Foundry & die holders**. Use one system for each foundry man, because casting jobs feed payroll and this bill does not.

## Rollout

Apply `20261230100000_shop_floor`, `20261231090000_in_assembly` and `20270101120000_shop_board` from `prisma/migrations` before deploying. They add three tables, optional columns and new types. Existing rows are not changed.
