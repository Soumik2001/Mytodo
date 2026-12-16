import { ErrorBanner } from "@/components/error-banner";
import { Sidebar } from "@/components/sidebar";
import { TopBar } from "@/components/top-bar";
import { StoreProvider } from "@/lib/store";

// Layout for the signed-in pages. StoreProvider sends the visitor to /login if they are not signed in.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <StoreProvider>
      <Sidebar />
      <div className="md:pl-60">
        <TopBar />
        <ErrorBanner />
        <main className="mx-auto max-w-[1640px] px-4 pt-6 pb-24 md:px-8 md:pb-10">{children}</main>
      </div>
    </StoreProvider>
  );
}
