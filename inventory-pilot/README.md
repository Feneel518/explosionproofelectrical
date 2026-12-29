# Inventory pilot

Run this from the repository folder using Node.js 24 or later.

```powershell
node inventory-pilot/server.mjs
```

Open [the local pilot](http://127.0.0.1:4137) on the same computer. The server binds to loopback and stores its journal in `inventory-pilot/.data/inventory.sqlite`. Keep the server running while using the browser. To move the pilot database to another folder, set `PILOT_DB` to an absolute path before starting the server. Set `PILOT_PORT` if port 4137 is in use.

The pilot has its own web server and database. It has no route inside the live dashboard and its server does not load the dashboard's credentials. **Trial** and **Demo** have separate stock and journals inside the pilot database. Demo contains the worked example. Use Trial for actual entries.

## Material register

Open [Material register](http://127.0.0.1:4137/materials) for the kilogram balance with the foundry. Confirm the opening date and agreed balance. Use one entry per inward weight, outward scrap or outward ladi. The latest workbook starts scrap at 6% jalan and ladi at 3%. Check the rate when posting. Each entry keeps its own rate.

Outward weight after jalan increases the balance. Inward weight and reject deductions reduce it. Use an adjustment with a reason to correct the balance in either direction. Save invoice references and any billed weight as separate entries. They carry zero balance change. The **Period** filter shows the month's opening and closing balances and can export its entries to CSV. All weights are in kilograms.

The workbook archive retains displayed values and formulas from the original rows. Use **Workbook history** to look up a row or invoice and see the reconciliation notes. The last reported balance is shown as a suggested opening for review. The live balance starts with the opening you confirm. The register and archive are included in the pilot's SQLite backup. The register has its own postings and does not change the production stock journal.

To archive the source workbook in a fresh pilot database, run:

```powershell
node inventory-pilot/import-material-register.mjs "C:\path\to\Rajesh Pandey.xlsx"
```

## Start with a physical count

1. In **Masters & BOMs**, add stock locations, foundries, die holders, and departments or vendors involved in the trial. Confirm casting routes and set the expected jalan for each ingot grade.
2. Enter physical opening stock for the trial start date in **Stock**. Keep raw and processed castings on their actual stages. Include components and finished stock. For metal or castings already with a vendor at the trial start, enter the opening quantity at the store and issue it to the vendor with a reference to the original challan. This creates an outstanding job without a second receipt.
3. In **Purchasing**, enter the PO and post the GRN using the actual quantity. A short receipt keeps the balance open until another receipt or a documented closure. An excess receipt requires a reason.
4. In **Casting & processing**, issue by lot. Post partial receipts as they arrive. For castings, enter accepted pieces and actual weight, plus any unused ingot, recoverable scrap, and jalan. The job closes once all issued weight is accounted for. Expected jalan uses charged weight, excluding unused ingot returned. For processing, received pieces go to the next stage, back to the previous stage for rework, or into quarantine.
5. Save a BOM for each fitting with the exact stage of each casting and the quantity of every component. **Assembly & dispatch** consumes inputs once at assembly. When manufacturing against a delivery, choose **Assemble against BOM and dispatch** on that fitting line. Mixed spare and finished-item dispatches post together.

Use **Stock → Transfer stock** to bring back scrap kept by a foundry, and **Adjust stock** for a physical-count correction. The latest active posting can be reversed from its journal detail. A reversal requires a reason and records offsetting stock movements.

## Dashboard catalog snapshot

The optional one-time exporter reads the dashboard's active item definitions and populated active BOMs in a read-only transaction. It exports no stock quantities, purchases, sales, or customer data. It writes a new file under the ignored `.data` directory by default.

```powershell
node inventory-pilot/export-dashboard-catalog.mjs
```

In a new trial database, open **Masters & BOMs → Import catalog** and select `inventory-pilot/.data/dashboard-catalog.json`. Imports use source identifiers and reject duplicate item codes. Imported BOMs require review before assembly. The dashboard BOM has no casting stage, so the exporter suggests Painted for casting inputs. Confirm or change it when reviewing the BOM. Ingot is inferred from a kg unit and an item name containing “ingot.” Check the inferred ingot list before issuing metal.

## During the month

Download a **backup** from the sidebar and keep it with your trial records. The SQLite backup includes all workspaces, item masters, and postings. To verify or restore one, save the backup under a new filename and start the pilot with `PILOT_DB` pointing at that file. Use **Export journal CSV** for movement review or reconciliation. The CSV is a report and the SQLite backup is the restoration file.

The pilot runs on one computer. Vendor balances, product availability, and stock deductions are based on postings entered in this workspace. No sales invoices, accounts, payroll entries, or live dashboard transactions are generated by these forms.

```powershell
node --test inventory-pilot/ledger.test.mjs
```
