import { SessionBoundary } from "@/components/dev/session-boundary";
import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ToastProvider } from "@/contexts/toast.context";
import { Toaster } from "@/components/ui/sonner";
import { QueryProvider } from "@/contexts/QueryProvider";
import { ConfirmProvider } from "@/components/patterns/ConfirmProvider";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Gemba PMS",
  description: "Precision Engine Employee Management System",
  manifest: "/manifest.json",
  applicationName: "Gemba PMS",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Gemba PMS",
  },
  icons: [
    {
      rel: "icon",
      url: "/icon-192.png",
      sizes: "192x192",
      type: "image/png",
    },
    {
      rel: "icon",
      url: "/icon-512.png",
      sizes: "512x512",
      type: "image/png",
    },
    {
      rel: "apple-touch-icon",
      url: "/apple-touch-icon.png",
      sizes: "180x180",
    },
  ],
};

export const viewport: Viewport = {
  themeColor: "#0f172a",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${inter.className} bg-muted text-foreground`}>
        <QueryProvider>
          <SessionBoundary>
            <ToastProvider>
              <ConfirmProvider>
                {children}
                <Toaster />
              </ConfirmProvider>
            </ToastProvider>
          </SessionBoundary>
        </QueryProvider>
      </body>
    </html>
  );
}
