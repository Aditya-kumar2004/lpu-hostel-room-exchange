import { createFileRoute } from "@tanstack/react-router";
import { ContactUs } from "@/components/landing/ContactUs";
import { Hero } from "@/components/landing/Hero";
import { SiteNavbar } from "@/components/landing/SiteNavbar";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { FAQ, Features, HowItWorks, Roles, Stats } from "@/components/landing/Sections";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "LPU Hostel Exchange – Official Room Swap Platform" },
      {
        name: "description",
        content:
          "Change your LPU hostel room the official way with policy-checked direct and multi-party swaps.",
      },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <div className="min-h-screen bg-background">
      <SiteNavbar />
      <main>
        <Hero />
        <HowItWorks />
        <Features />
        <Roles />
        <Stats />
        <FAQ />
        <ContactUs />
      </main>
      <SiteFooter />
    </div>
  );
}
