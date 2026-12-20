import AppShell from "@/components/AppShell";
import { Loading } from "@/components/console/kit";

// Shown as soon as something is tapped, until the page it leads to is there.
export default function Waiting() {
  return <AppShell nav={false}><Loading /></AppShell>;
}
