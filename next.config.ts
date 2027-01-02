import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Share cards read these at runtime, so they must ship with the function.
  outputFileTracingIncludes: {
    "/og/[kind]/[slug]": ["./assets/fonts/*.woff"],
  },
  images: {
    unoptimized: true,
    // `domains` is deprecated and matches a whole host without a path, which is
    // the looser of the two checks. Every host below is expressed as an
    // explicit remote pattern instead.
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.sanity.io",
      },
      {
        protocol: "https",
        hostname: "**.sanity.io",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
      {
        protocol: "https",
        hostname: "picsum.photos",
      },
      {
        protocol: "https",
        hostname: "fastly.picsum.photos",
      },
    ],
  },
  // A listing as Markdown for AI assistants: /properties/<slug>.md (see app/md/properties/[slug]/route.ts).
  async rewrites() {
    return [{ source: "/properties/:slug.md", destination: "/md/properties/:slug" }];
  },
  async redirects() {
    return [
      {
        // One article was published with a "/blog/" prefix in its address.
        source: '/market-insights/blog/:slug',
        destination: '/market-insights/:slug',
        permanent: true,
      },
      {
        // The neighbourhood pages were retired. Anything that still points at
        // them lands on the Buy collection rather than a 404.
        source: '/neighborhoods',
        destination: '/buy',
        permanent: true,
      },
      {
        source: '/neighborhoods/:slug',
        destination: '/buy',
        permanent: true,
      },
      {
        source: '/webmail',
        destination: 'https://webmail.kaararealtygroup.com', // This will redirect to the cPanel webmail.  
        permanent: true,
      },
      {
        source: '/cpanel',
        destination: 'https://cpanel.kaararealtygroup.com', // This will redirect to cPanel.
        permanent: true,
      }
    ];
  },
};

export default nextConfig;
