import { ask, askJson } from "./llm";
import { fetchRepoFile, scoutRepo, type RepoFacts } from "./github";
import { checkOutdated, queryOsv } from "./osv";

/** Everything the pipeline needs from the outside world. Tests swap these for fakes. */
export type Deps = {
  askJson: typeof askJson;
  ask: typeof ask;
  scoutRepo: typeof scoutRepo;
  fetchFile: (facts: RepoFacts, path: string) => Promise<string | null>;
  queryOsv: typeof queryOsv;
  checkOutdated: typeof checkOutdated;
};

export const liveDeps: Deps = {
  askJson,
  ask,
  scoutRepo,
  fetchFile: (facts, path) => fetchRepoFile(facts, path),
  queryOsv,
  checkOutdated,
};
