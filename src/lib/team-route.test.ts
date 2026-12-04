import assert from "node:assert/strict";
import test from "node:test";
import { resolveTeamRoute, teamRouteParams } from "./team-route.ts";

const from = (query: string) => {
  const params = new URLSearchParams(query);
  return (key: string) => params.get(key);
};

test("proje yoksa ekran yok (ekip genel bakışı)", () => {
  assert.equal(resolveTeamRoute(from("id=T&tab=projects")).view, null);
});

test("açık view kazanır", () => {
  assert.equal(resolveTeamRoute(from("project=P&view=file&file=F")).view, "file");
  assert.equal(resolveTeamRoute(from("project=P&view=board&board=B")).view, "board");
  assert.equal(resolveTeamRoute(from("project=P&view=review")).view, "review");
  assert.equal(resolveTeamRoute(from("project=P&view=project")).view, "project");
  assert.equal(resolveTeamRoute(from("project=P&view=area&board=B")).view, "area");
});

test("eski adresler aynı ekrana çözülür (bildirim/SQL bağlantıları)", () => {
  assert.equal(resolveTeamRoute(from("project=P")).view, "project");
  assert.equal(resolveTeamRoute(from("project=P&file=F")).view, "file");
  assert.equal(resolveTeamRoute(from("project=P&board=B")).view, "area");
  assert.equal(resolveTeamRoute(from("project=P&board=B&sub=board")).view, "board");
  assert.equal(resolveTeamRoute(from("project=P&file=F&sub=board")).view, "board");
  assert.equal(resolveTeamRoute(from("project=P&review=1")).view, "review");
  assert.equal(resolveTeamRoute(from("project=P&review=1&file=F&sub=board")).view, "review", "onay kuyruğu pano kipinden önce gelir");
});

test("pano tuvali + öğe çekmecesi liste ekranıdır", () => {
  assert.equal(resolveTeamRoute(from("project=P&file=F&sub=board&item=I")).view, "file");
  assert.equal(resolveTeamRoute(from("project=P&view=board&board=B&item=I")).view, "area");
  assert.equal(resolveTeamRoute(from("project=P&view=board&item=I")).view, "project");
});

test("kimliği olmayan ekran proje ana ekranına düşer", () => {
  assert.equal(resolveTeamRoute(from("project=P&view=file")).view, "project");
  assert.equal(resolveTeamRoute(from("project=P&view=area")).view, "project");
  assert.equal(resolveTeamRoute(from("project=P&view=bilinmiyor&file=F")).view, "file");
});

test("diğer parametreler olduğu gibi taşınır", () => {
  const route = resolveTeamRoute(from("project=P&file=F&item=I&focus=X&comment=C&group=G&add=1"));
  assert.deepEqual({ item: route.item, focus: route.focus, comment: route.comment, group: route.group, add: route.add }, { item: "I", focus: "X", comment: "C", group: "G", add: true });
});

test("teamRouteParams: view her zaman yazılır; çözümleyiciyle gidiş-dönüş tutarlı", () => {
  const cases = [
    { project: "P", input: {} },
    { project: "P", input: { file: "F" } },
    { project: "P", input: { board: "B" } },
    { project: "P", input: { view: "board" as const, board: "B", file: "F" } },
    { project: "P", input: { view: "review" as const } },
  ];
  for (const { project, input } of cases) {
    const params = teamRouteParams(project, input);
    const route = resolveTeamRoute((key) => params[key] ?? null);
    assert.equal(route.view, params.view);
    assert.equal(route.project, project);
  }
  assert.equal(teamRouteParams(null, { file: "F" }).view, null);
});
