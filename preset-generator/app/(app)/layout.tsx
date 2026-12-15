import Nav from "@/components/Nav";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-ground text-ink">
      <Nav />
      <main className="mx-auto max-w-5xl px-4 pb-20 pt-6">{children}</main>
    </div>
  );
}
