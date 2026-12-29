import type { Metadata } from "next";
import { Suspense } from "react";
import rides from "@/content/rides.json";
import { getAreas, getModels } from "@/components/site/data";
import { parseTrip } from "@/components/site/format";
import { RidesFlow } from "@/components/site/rides/RidesFlow";

export const metadata: Metadata = {
  title: rides.metaTitle,
  description: rides.metaDescription,
};

// /rides?type=&from=&to=&delivery=&area=&qty= : choose your ride, then your details.
// The shell (steps, heading, empty trip bar) is prerendered; areas, models and the visitor's trip
// stream in at request time, then the browser asks /api/availability for live stock.
export default function RidesPage({ searchParams }: PageProps<"/rides">) {
  return (
    <main className="p-rides">
      <Suspense fallback={<RidesFlow areas={[]} models={[]} initial={{}} hasQuery={false} live={false} />}>
        <LiveRides searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function LiveRides({ searchParams }: { searchParams: PageProps<"/rides">["searchParams"] }) {
  const [query, areas, models] = await Promise.all([searchParams, getAreas(), getModels()]);
  const initial = parseTrip(query);
  return <RidesFlow areas={areas} models={models} initial={initial} hasQuery={Object.keys(initial).length > 0} />;
}
