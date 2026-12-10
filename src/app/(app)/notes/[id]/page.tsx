import { NoteEditorFromRoute } from "@/components/notes/note-editor";
import { ClientOnly } from "@/components/ui/client-only";
import { Skeleton } from "@/components/ui/misc";

export default function NotePage() {
  return (
    <ClientOnly
      fallback={
        <div className="mx-auto w-full max-w-[760px] space-y-4 px-4 pt-8 sm:px-8">
          <Skeleton className="h-9 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-4/6" />
        </div>
      }
    >
      <NoteEditorFromRoute />
    </ClientOnly>
  );
}
