const entries = `
  collection { name }
  entries(first: 250, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id
      ... on ReplayEntryHttp { request { id } }
      ... on ReplayEntryWs { http { request { id } } }
      ... on ReplayEntryHttpOnePipeline { httpEntries { request { id } } }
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
  replay: `query ExportReplay($id: ID!, $after: String) {
    replaySession(id: $id) {
      ... on ReplaySessionHttp { ${entries} }
      ... on ReplaySessionWs { ${entries} }
      ... on ReplaySessionHttpOnePipeline { ${entries} }
    }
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
