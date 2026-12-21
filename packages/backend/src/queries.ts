// Caido 0.60 renamed the pipelined Replay types from HttpOnePipeline to
// HttpPipeline, and Caido refuses a query that names a type it does not have.
const pipelines = ["HttpPipeline", "HttpOnePipeline"] as const;
type Pipeline = (typeof pipelines)[number];

const entries = (pipeline: Pipeline) => `
  collection { name }
  entries(first: 250, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id
      ... on ReplayEntryHttp { request { id } }
      ... on ReplayEntryWs { http { request { id } } }
      ... on ReplayEntry${pipeline} { httpEntries { request { id } } }
    }
  }`;

export const queries = {
  start: `query ExportStart {
    requests(first: 1, order: { by: ID, ordering: DESC }) {
      count { value }
      nodes { id }
    }
    sitemapRootEntries { nodes { id request { id } } }
  }`,
  sitemap: `query ExportSitemap($id: ID!) {
    sitemapDescendantEntries(parentId: $id, depth: ALL) { nodes { request { id } } }
  }`,
  findings: `query ExportFindings($after: String) {
    findings(first: 250, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes { request { id } title reporter description hidden }
    }
  }`,
  sessions: `query ExportSessions($after: String) {
    replaySessions(first: 250, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes { id name }
    }
  }`,
  replayTypes: `query ExportReplayTypes {
    __type(name: "ReplaySession") { possibleTypes { name } }
  }`,
  automate: `query ExportAutomate($after: String) {
    automateSessions(first: 100, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes { name entries { id name } }
    }
  }`,
  sequences: `query ExportSequences($id: ID!, $after: String) {
    automateEntry(id: $id) {
      requests(first: 500, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes { sequenceId request { id } }
      }
    }
  }`,
  traffic: `query ExportRequests($after: String) {
    requests(first: 25, after: $after, order: { by: ID, ordering: ASC }) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id createdAt source method host isTls port path query fileExtension
        alteration edited metadata { color } length raw
        response { statusCode length roundtripTime raw }
      }
    }
  }`,
};

export function replayQuery(types: string[]) {
  const pipeline =
    pipelines.find((name) => types.includes(`ReplaySession${name}`)) ??
    pipelines[0];
  const selection = entries(pipeline);
  return `query ExportReplay($id: ID!, $after: String) {
    replaySession(id: $id) {
      ... on ReplaySessionHttp { ${selection} }
      ... on ReplaySessionWs { ${selection} }
      ... on ReplaySession${pipeline} { ${selection} }
    }
  }`;
}
