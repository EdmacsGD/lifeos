import { NotesIndex } from "@/components/notes/notes-shell";
import { ClientOnly } from "@/components/ui/client-only";

export default function NotesPage() {
  return (
    <ClientOnly fallback={null}>
      <NotesIndex />
    </ClientOnly>
  );
}
