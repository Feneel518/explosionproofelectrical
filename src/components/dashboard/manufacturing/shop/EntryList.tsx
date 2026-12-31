import { describeEntry, type BookEntry } from "@/lib/shopfloor/book";
import { fmtDay } from "@/lib/shopfloor/format";
import { Empty } from "./Layout";
import { UndoButton } from "./ui";

export function EntryList({ entries, canWrite }: { entries: BookEntry[]; canWrite: boolean }) {
  if (!entries.length) return <Empty>No entries yet.</Empty>;
  return (
    <ul className="divide-y">
      {entries.map((entry) => {
        const { title, detail } = describeEntry(entry);
        return (
          <li key={entry.id} className="flex items-center gap-4 px-5 py-3.5 text-sm">
            <span className="w-12 shrink-0 text-muted-foreground">{fmtDay(entry.date)}</span>
            <div className={`min-w-0 flex-1 break-words ${entry.undoneAt ? "text-muted-foreground line-through" : ""}`}><p className="font-medium">{title}</p>{detail && <p className="mt-0.5 text-muted-foreground">{detail}</p>}</div>
            {entry.undoneAt ? <span className="text-muted-foreground">Undone</span> : canWrite && <UndoButton entryId={entry.id} label={title} />}
          </li>
        );
      })}
    </ul>
  );
}
