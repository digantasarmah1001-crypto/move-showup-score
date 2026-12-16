import type { Metadata } from "next";

// What a link preview shows for a shared plan: just that it's a plan, not the whole app's pitch.
export const metadata: Metadata = {
  title: "A plan on MOVE!",
  description: "Open to see the time, the place and who's going.",
};

export default function PlanLayout({ children }: { children: React.ReactNode }) {
  return children;
}
