import type { Metadata } from "next";
import { EB_Garamond, Poppins } from "next/font/google";
import "@/app/globals.css";
import "@/app/public-theme.css";
import "@/app/site-theme.css";
import { siteFontVariables } from "@/components/site/fonts";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import FrontendVisitTracker from "@/components/analytics/FrontendVisitTracker";
import NextTopLoader from "nextjs-toploader";
import { SITE_DESCRIPTION, SITE_TITLE_DEFAULT, SITE_URL } from "@/lib/seo/site";
import { JsonLd } from "@/components/seo/JsonLd";
import { organizationSchema } from "@/lib/seo/site";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["100", "200", "300", "400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
  preload: false, // dashboard only; public pages use the self-hosted site fonts
});

const garamond = EB_Garamond({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-serif",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SITE_TITLE_DEFAULT,
    template: "%s | ExEC",
  },
  description: SITE_DESCRIPTION,
  verification: { google: process.env.GOOGLE_SITE_VERIFICATION || undefined },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${poppins.variable} ${garamond.variable} ${siteFontVariables} antialiased font-sans no-scrollbar`}>
        <NextTopLoader
          color="#1f7aec"
          height={3}
          zIndex={2147483647}
          showSpinner={false}
          initialPosition={0.1}
          crawlSpeed={180}
          easing="ease"
          speed={220}
          shadow={false}
        />
        <NuqsAdapter>
          <TooltipProvider>
            <FrontendVisitTracker />
            <JsonLd data={organizationSchema()} />
            {children}
          </TooltipProvider>
        </NuqsAdapter>
        <Toaster richColors position="top-right" />
      </body>
    </html>
  );
}
