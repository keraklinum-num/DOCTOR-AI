import { notFound } from "next/navigation";
import { features } from "@/lib/features";
import MapContent from "./MapContent";

export default function MapPage() {
  if (!features.map) notFound();
  return <MapContent />;
}
