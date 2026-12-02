import { Suspense } from "react";

import { FleetPage } from "@/components/fleet/FleetPage";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <FleetPage />
    </Suspense>
  );
}
