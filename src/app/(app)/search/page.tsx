import type { Metadata } from "next";
import { SearchScreen } from "@/components/search/search-screen";
import { ClientOnly } from "@/components/ui/client-only";
import { PageSkeleton } from "@/components/ui/page";

export const metadata: Metadata = { title: "Search" };

export default function SearchPage() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <SearchScreen />
    </ClientOnly>
  );
}
