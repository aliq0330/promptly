import { Suspense } from "react";
import { PromptCompareView } from "@/features/prompt-compare/prompt-compare-view";

export default function PromptComparePage() {
  // `useSearchParams` (sekme, seçili promptlar adreste) statik dışa aktarımda Suspense ister.
  return (
    <Suspense fallback={null}>
      <PromptCompareView />
    </Suspense>
  );
}
