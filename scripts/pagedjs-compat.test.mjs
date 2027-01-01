import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { jscellsRemeasureListingOverflow, patchPagedJS } from "./pagedjs-compat.mjs";

test("the pinned Paged.js receives the shared overflow fixes without exposing source text", () => {
    const source = readFileSync(new URL("../node_modules/pagedjs/dist/paged.polyfill.js", import.meta.url), "utf8");
    const patched = patchPagedJS(source);
    assert.match(patched, /jscellsPaginationError\(error, rangeStart, false\)/);
    assert.match(patched, /jscellsTextNodePosition\(container, parent, hyphen, offset, priorBreakToken\?\.overflow\)/);
    assert.match(patched, /newPreviousElement\.nodeType === 1/);
    assert.throws(() => patchPagedJS(""), /compatibility patch/);
});

test("listing remeasurement temporarily clears and restores overflow tags even on failure", () => {
    const first = { dataset: { overflowTagged: "a" } };
    const second = { dataset: { rangeStartOverflow: "b" } };
    const root = { ...first, querySelectorAll: () => [second] };
    const bounds = {};
    const range = {};
    const layout = {
        findOverflow(rendered, receivedBounds) {
            assert.equal(rendered, root);
            assert.equal(receivedBounds, bounds);
            assert.deepEqual(root.dataset, {});
            assert.deepEqual(second.dataset, {});
            return range;
        },
    };
    assert.equal(jscellsRemeasureListingOverflow(layout, root, bounds), range);
    assert.deepEqual(root.dataset, { overflowTagged: "a" });
    assert.deepEqual(second.dataset, { rangeStartOverflow: "b" });
    assert.throws(
        () =>
            jscellsRemeasureListingOverflow(
                {
                    findOverflow: () => {
                        throw new Error("measurement failed");
                    },
                },
                root,
                bounds,
            ),
        /measurement failed/,
    );
    assert.equal(root.dataset.overflowTagged, "a");
    assert.equal(second.dataset.rangeStartOverflow, "b");
});
