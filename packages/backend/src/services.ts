import { automateNote, findingNote, replayNote } from "shared";
import type { Links, Page, Snapshot, Traffic } from "shared";

import { queries, replayQuery } from "./queries";
import type { BackendSDK } from "./types";

type Connection<T> = {
  nodes: T[];
  pageInfo: { hasNextPage: boolean; endCursor?: string };
};

type Ref = { id: string };
type Linked = { request?: Ref };
type Start = {
  requests: { nodes: Ref[]; count: { value: number } };
  sitemapRootEntries: { nodes: (Linked & Ref)[] };
};
type Finding = {
  request: Ref;
  title: string;
  reporter: string;
  description?: string;
  hidden: boolean;
};
type Session = Ref & { name: string };
type Entry = Ref & Linked & { http?: Linked; httpEntries?: Linked[] };
type SessionPage = { collection: { name: string }; entries: Connection<Entry> };
type AutomateSession = { name: string; entries: Session[] };
type Sequence = { sequenceId: string; request: Ref };
type ReplayTypes = { __type?: { possibleTypes?: { name: string }[] } };

async function query<T>(
  sdk: BackendSDK,
  document: string,
  variables: Record<string, string | undefined> = {},
) {
  const { data, errors } = await sdk.graphql.execute<T>(document, variables);
  if (data === undefined || data === null || (errors?.length ?? 0) > 0) {
    throw new Error(errors?.[0]?.message ?? "Caido returned no data");
  }
  return data;
}

function next<T>(page: Connection<T>, after?: string) {
  if (!page.pageInfo.hasNextPage) return undefined;
  const cursor = page.pageInfo.endCursor;
  if ((cursor ?? "") === "" || cursor === after || page.nodes.length === 0)
    throw new Error("Caido returned an invalid page cursor");
  return cursor;
}

async function* pages<T>(
  fetchPage: (after?: string) => Promise<Connection<T>>,
) {
  let after: string | undefined;
  do {
    const page = await fetchPage(after);
    yield* page.nodes;
    after = next(page, after);
  } while (after !== undefined);
}

async function currentProject(sdk: BackendSDK, expected?: string) {
  const project = await sdk.projects.getCurrent();
  if (project?.getStatus() !== "ready")
    throw new Error("Open a ready Caido project first.");
  const id = project.getId();
  if (expected !== undefined && id !== expected)
    throw new Error("Project changed. Start a new export.");
  return id;
}

export async function snapshot(
  sdk: BackendSDK,
  includeFindings: boolean,
): Promise<Snapshot> {
  const projectId = await currentProject(sdk);
  const { requests, sitemapRootEntries } = await query<Start>(
    sdk,
    queries.start,
  );
  const links = new Map<string, Links>();
  function get(id: string) {
    const link = links.get(id) ?? {};
    links.set(id, link);
    return link;
  }
  for (const root of sitemapRootEntries.nodes) {
    if (root.request) get(root.request.id).sitemap = true;
    const { sitemapDescendantEntries } = await query<{
      sitemapDescendantEntries: { nodes: Linked[] };
    }>(sdk, queries.sitemap, { id: root.id });
    for (const node of sitemapDescendantEntries.nodes) {
      if (node.request) get(node.request.id).sitemap = true;
    }
  }

  if (includeFindings) {
    const findings = pages<Finding>(
      async (after) =>
        (
          await query<{ findings: Connection<Finding> }>(
            sdk,
            queries.findings,
            { after },
          )
        ).findings,
    );
    for await (const f of findings) {
      (get(f.request.id).findings ??= []).push(
        findingNote(f.title, f.reporter, f.description, f.hidden),
      );
    }
  }

  const sessions = pages<Session>(
    async (after) =>
      (
        await query<{ replaySessions: Connection<Session> }>(
          sdk,
          queries.sessions,
          { after },
        )
      ).replaySessions,
  );
  const { __type } = await query<ReplayTypes>(sdk, queries.replayTypes);
  const types: { name: string }[] = __type?.possibleTypes ?? [];
  const replay = replayQuery(types.map((type) => type.name));
  for await (const session of sessions) {
    let after: string | undefined;
    do {
      const { replaySession } = await query<{ replaySession?: SessionPage }>(
        sdk,
        replay,
        { id: session.id, after },
      );
      if (!replaySession)
        throw new Error("Replay session changed. Start a new export.");
      const entries = replaySession.entries;
      for (const entry of entries.nodes) {
        for (const item of entry.httpEntries ?? [entry.http ?? entry]) {
          if (item.request) {
            (get(item.request.id).replay ??= []).push(
              replayNote(replaySession.collection.name, session.name, entry.id),
            );
          }
        }
      }
      after = next(entries, after);
    } while (after !== undefined);
  }

  const automate = pages<AutomateSession>(async (after) => {
    const result = await query<{
      automateSessions: Connection<AutomateSession>;
    }>(sdk, queries.automate, { after });
    return result.automateSessions;
  });
  for await (const session of automate) {
    for (const entry of session.entries) {
      const sequences = pages<Sequence>(async (after) => {
        const result = await query<{
          automateEntry?: { requests: Connection<Sequence> };
        }>(sdk, queries.sequences, { id: entry.id, after });
        if (!result.automateEntry)
          throw new Error("Automate session changed. Start a new export.");
        return result.automateEntry.requests;
      });
      for await (const sequence of sequences) {
        (get(sequence.request.id).automate ??= []).push(
          automateNote(session.name, entry.name, sequence.sequenceId),
        );
      }
    }
  }

  await currentProject(sdk, projectId);
  return {
    projectId,
    count: requests.count.value,
    lastId: Number(requests.nodes[0]?.id ?? 0),
    links: [...links],
  };
}

export async function traffic(
  sdk: BackendSDK,
  projectId: string,
  after?: string,
): Promise<Page> {
  await currentProject(sdk, projectId);
  const { requests } = await query<{ requests: Connection<Traffic> }>(
    sdk,
    queries.traffic,
    { after },
  );
  await currentProject(sdk, projectId);
  return { items: requests.nodes, after: next(requests, after) };
}
