import type { NextConfig } from "next";

/**
 * The product has three screens: Projects (/app), Workbench (/app/:project/workbench) and
 * Verify (/app/:project/verify). Older per-object pages redirect into them so existing links
 * (including ones the agent wrote into chat history) keep working.
 */
const nextConfig: NextConfig = {
  // Sample COBOL programs are read from disk at request time; ship them with the functions.
  outputFileTracingIncludes: {
    "/api/verify": ["./cobol/samples/**/*"],
    "/report/[id]": ["./cobol/samples/**/*"],
  },
  async redirects() {
    const wb = (from: string, query = "") => ({ source: `/app/:project/${from}`, destination: `/app/:project/workbench${query}`, permanent: false });
    const vf = (from: string, query = "") => ({ source: `/app/:project/${from}`, destination: `/app/:project/verify${query}`, permanent: false });
    return [
      { source: "/app/:project", destination: "/app/:project/workbench", permanent: false },
      wb("programs"), wb("programs/:name", "?open=:name"),
      wb("jobs"), wb("jobs/:name", "?open=:name"),
      wb("output"), wb("output/:jobid", "?job=:jobid"),
      wb("datasets"), wb("datasets/:dsn", "?ds=:dsn"),
      vf("suites"), vf("suites/:sid", "?suite=:sid"),
      vf("changes"), vf("changes/:cid", "?change=:cid"),
      { source: "/verify", destination: "/app/carddemo/verify", permanent: false },
    ];
  },
};

export default nextConfig;
