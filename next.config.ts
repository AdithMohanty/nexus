import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Sample COBOL programs are read from disk at request time; ship them with the functions.
  outputFileTracingIncludes: {
    "/verify": ["./cobol/samples/**/*"],
  },
};

export default nextConfig;
