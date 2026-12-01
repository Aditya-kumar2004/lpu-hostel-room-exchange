import { createFileRoute } from "@tanstack/react-router";
import { ContactUs } from "@/components/landing/ContactUs";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteNavbar } from "@/components/landing/SiteNavbar";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact Us – LPU Hostel Exchange" },
      {
        name: "description",
        content: "Send a support query directly to LPU Chief Warden and Hostel Administration.",
      },
    ],
  }),
  component: ContactPage,
});

function ContactPage() {
  return (
    <div className="min-h-screen bg-background">
      <SiteNavbar />
      <main>
        <ContactUs standalone />
      </main>
      <SiteFooter />
    </div>
  );
}
