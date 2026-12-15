import type { Links, Traffic } from "./burp";
import type { Result } from "./result";

export type Snapshot = {
  projectId: string;
  lastId: number;
  count: number;
  links: [string, Links][];
};

export type Page = {
  items: Traffic[];
  after?: string;
};

export type API = {
  prepareExport: (includeFindings: boolean) => Promise<Result<Snapshot>>;
  readTraffic: (projectId: string, after?: string) => Promise<Result<Page>>;
};
