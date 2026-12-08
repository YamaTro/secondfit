import catalogData from "@/data/catalog.json";
import { SecondFitStudio } from "@/components/SecondFitStudio";
import { resolveClothsyMode } from "@/lib/clothsy";
import type { CatalogItem } from "@/types/secondfit";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const mode = resolveClothsyMode();
  const catalog = catalogData as CatalogItem[];

  return <SecondFitStudio catalog={catalog} initialMode={mode} />;
}
