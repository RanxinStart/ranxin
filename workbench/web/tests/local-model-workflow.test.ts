import { expect, test } from "bun:test";
import { LOCAL_MODELS } from "../../shared/local-models.ts";
import { workflowFor } from "../src/lib/localModelWorkflow.ts";

test("the UI reads the same fixed endpoint contract as the model service", () => {
  const model = LOCAL_MODELS.find(({ runtime }) => runtime === "wd-tagger");
  if (!model) throw new Error("WD model missing");
  const workflow = workflowFor(model);
  expect(workflow.paths).toEqual({
    view: "/workflow",
    submit: "/workflow/jobs",
    result: "/workflow/jobs/{id}",
  });
  expect(workflow.stages.map(({ id }) => id)).toEqual(["file", "model", "output"]);
  expect(workflow.stages[2]?.name).toBe("中文标签转换");
  expect(workflow.formats).toEqual(["json", "tags", "csv"]);
});

test.each(["galtransl-v4", "sakura-v2-beta1"])(
  "%s uses Japanese text and a plain Chinese output by default",
  (profile) => {
    const model = LOCAL_MODELS.find((entry) => entry.translationProfile === profile);
    if (!model) throw new Error("Missing translation model");
    expect(workflowFor(model).formats).toEqual(["text", "json"]);
    expect(workflowFor(model).inputTypes).toEqual(["text/plain"]);
    expect(workflowFor(model).stages[0]?.name).toBe("日文原文");
  },
);
